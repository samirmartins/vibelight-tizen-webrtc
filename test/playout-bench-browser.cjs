'use strict';
// Loopback playout bench: the production gateway tracks and WebRtcMediaSender
// send paced 60 fps H.264 and 10 ms Opus to the real WebRtcMedia client in a
// local Chromium. Reports receive-to-present latency, jitter-buffer delay and
// cadence as bounded JSON under local-data/evidence. This is a PC loopback
// measurement, not TV, host-capture or network evidence.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),workspace=path.resolve(root,'..');
const evidence=path.join(workspace,'local-data/evidence/playout-bench');
const env=process.env;
const config={
  sender:env.VIBELIGHT_BENCH_SENDER||path.join(workspace,'local-data/build/native-tests/bin/PlayoutBenchSender'),
  chrome:env.MOONLIGHT_TEST_CHROME||(fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':'/usr/bin/chromium'),
  label:(env.VIBELIGHT_BENCH_LABEL||'baseline').replace(/[^A-Za-z0-9_.-]/g,'_'),
  videoKbps:Number(env.VIBELIGHT_BENCH_VIDEO_KBPS||12000),splitThreads:!!env.VIBELIGHT_BENCH_SPLIT_THREADS,
  // Temporal noise makes frames incompressible, so keyframes approach the VBV size like busy game content.
  noise:Number(env.VIBELIGHT_BENCH_NOISE||0),
  // Headed Chrome uses the real compositor at the display refresh, where frames can be dropped at vsync (headless cannot).
  headed:!!env.VIBELIGHT_BENCH_HEADED,hints:env.VIBELIGHT_BENCH_HINTS!=='0',
  paceMbps:Number(env.VIBELIGHT_BENCH_PACE_MBPS||0),paceIntervalMs:Number(env.VIBELIGHT_BENCH_PACE_INTERVAL_MS||1),playoutMaxMs:Number(env.VIBELIGHT_BENCH_PLAYOUT_MAX_MS||0),
  jitter:Number(env.VIBELIGHT_BENCH_JITTER_MS||0),
  // Optional bottleneck link shared by audio and video (bench model, not a real network).
  linkMbps:Number(env.VIBELIGHT_BENCH_LINK_MBPS||0),linkLoss:Number(env.VIBELIGHT_BENCH_LINK_LOSS_PCT||0),linkQueueMs:Number(env.VIBELIGHT_BENCH_LINK_QUEUE_MS||0),
  runs:Number(env.VIBELIGHT_BENCH_RUNS||3),warmup:Number(env.VIBELIGHT_BENCH_WARMUP||3),window:Number(env.VIBELIGHT_BENCH_WINDOW||10),
};
const files={'/':['test/playout-bench.fixture.html','text/html'],
  '/client/gateway/src/webrtc-media.mjs':['client/gateway/src/webrtc-media.mjs','text/javascript'],
  '/client/gateway/src/media-negotiation.mjs':['client/gateway/src/media-negotiation.mjs','text/javascript'],
  '/client/gateway/src/media-facts.mjs':['client/gateway/src/media-facts.mjs','text/javascript'],
  '/client/gateway/src/preferences.mjs':['client/gateway/src/preferences.mjs','text/javascript']};
function fixtures(dir){
  const video=path.join(dir,'clip.h264'),audio=path.join(dir,'clip.opus');
  const run=args=>cp.execFileSync('ffmpeg',['-y','-v','error',...args],{stdio:'ignore'});
  run(['-f','lavfi','-i','testsrc2=size=1280x720:rate=60',...(config.noise>0?['-vf',`noise=alls=${config.noise}:allf=t+u`]:[]),'-frames:v','120','-c:v','libx264','-profile:v','high','-preset','veryfast',
    '-bf','0','-g','120','-keyint_min','120','-sc_threshold','0','-b:v',`${config.videoKbps}k`,'-maxrate',`${config.videoKbps}k`,'-bufsize',`${Math.round(config.videoKbps/12)}k`,
    '-x264-params','aud=1:repeat-headers=1','-pix_fmt','yuv420p','-f','h264',video]);
  run(['-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','3','-ac','2','-c:a','libopus','-b:a','128k','-frame_duration','10','-f','ogg',audio]);
  return {video,audio,source:clipStatistics(video)};
}
// Encoded size of the bench clip as ffprobe reports it, so a burst result states how big the keyframe really was.
function clipStatistics(video){
  const rows=cp.execFileSync('ffprobe',['-v','error','-show_entries','packet=size,flags','-of','csv=p=0',video],{encoding:'utf8'})
    .split('\n').filter(Boolean).map(line=>line.split(','));
  const sizes=rows.map(row=>Number(row[0])),keyframes=rows.filter(row=>row[1].includes('K')).map(row=>Number(row[0]));
  return {frames:sizes.length,keyframeBytes:Math.max(0,...keyframes),largestFrameBytes:Math.max(...sizes),
    meanFrameBytes:Math.round(sizes.reduce((a,b)=>a+b,0)/sizes.length)};
}
async function once(dir,clip){
  const profile=fs.mkdtempSync(path.join(dir,'chrome-'));
  let child,sender,timer,done,linkStats=null,sendTiming=null,frameDelivery=null;const outbox=[];
  const completed=new Promise(resolve=>{done=resolve;});
  const server=http.createServer((req,res)=>{
    if(req.method==='POST'){
      let body='';req.on('data',chunk=>{body+=chunk;if(body.length>262144)req.destroy();});
      req.on('end',()=>{
        try{
          const message=JSON.parse(body);
          if(req.url==='/result')done(message);
          else if(req.url==='/send'&&sender&&sender.stdin.writable)sender.stdin.write(JSON.stringify(message)+'\n');
        }catch(_){done({status:'FAIL',code:'INVALID_FIXTURE_RESULT'});}
        res.end('OK');
      });return;
    }
    if(req.url==='/poll'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(outbox.splice(0)));return;}
    const file=files[req.url.split('?')[0]];if(!file){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':file[1],'Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,file[0])));
  });
  let result;
  try{
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    sender=cp.spawn(config.sender,['--video',clip.video,'--audio',clip.audio,'--seconds',String(config.warmup+config.window+2),'--jitter-ms',String(config.jitter),...(config.linkMbps>0?['--link-mbps',String(config.linkMbps),'--link-loss-pct',String(config.linkLoss),'--link-queue-ms',String(config.linkQueueMs)]:[]),...(env.VIBELIGHT_BENCH_NO_PLAYOUT_DELAY?['--no-playout-delay']:[]),...(config.splitThreads?['--split-threads']:[]),...(config.paceMbps>0?['--pace-mbps',String(config.paceMbps),'--pace-interval-ms',String(config.paceIntervalMs)]:[]),...(config.playoutMaxMs>0?['--playout-max-ms',String(config.playoutMaxMs)]:[])],{stdio:['pipe','pipe','inherit']});
    let pending='';
    sender.stdout.on('data',chunk=>{pending+=chunk;let index;while((index=pending.indexOf('\n'))>=0){
      const line=pending.slice(0,index);pending=pending.slice(index+1);
      try{const parsed=JSON.parse(line);if(parsed.type==='link')linkStats=parsed;if(parsed.type==='send-timing')sendTiming=parsed;if(parsed.type==='frame-delivery')frameDelivery=parsed;outbox.push(parsed);}catch(_){}}});
    sender.on('error',()=>done({status:'FAIL',code:'SENDER_UNAVAILABLE'}));
    sender.on('exit',code=>{if(code)done({status:'FAIL',code:'SENDER_EXIT_'+code});});
    child=cp.spawn(config.chrome,[...(config.headed?[]:['--headless=new']),'--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--no-default-browser-check',
      '--disable-background-networking','--disable-extensions','--disable-component-update','--disable-sync','--no-proxy-server',
      '--autoplay-policy=no-user-gesture-required','--disable-features=WebRtcHideLocalIpsWithMdns',
      '--user-data-dir='+profile,`http://127.0.0.1:${server.address().port}/?warmup=${config.warmup}&window=${config.window}&hints=${config.hints?1:0}`],{stdio:'ignore',detached:true});
    child.on('error',()=>done({status:'FAIL',code:'CHROMIUM_UNAVAILABLE'}));
    timer=setTimeout(()=>done({status:'FAIL',code:'BROWSER_TIMEOUT'}),(config.warmup+config.window+30)*1000);
    result=await completed;
    if(result.status==='PASS'&&(config.linkMbps>0||config.splitThreads)&&sender&&sender.stdin.writable){
      sender.stdin.write('{"type":"bench-stats"}\n');
      for(let i=0;i<40&&!((config.linkMbps<=0||(linkStats&&frameDelivery))&&(!config.splitThreads||sendTiming));i++)await new Promise(resolve=>setTimeout(resolve,50));
    }
    if(result.status==='PASS'&&frameDelivery){const {type,...delivery}=frameDelivery;result.frameDelivery=delivery;}
    if(result.status==='PASS'&&sendTiming){const {type,...timing}=sendTiming;result.sendTiming=timing;}
    if(result.status==='PASS'&&linkStats){const {type,...link}=linkStats;result.link=link;}
  }catch(_){result={status:'FAIL',code:'LOCAL_BROWSER_ENVIRONMENT'};}
  finally{
    clearTimeout(timer);
    try{if(sender&&sender.stdin.writable)sender.stdin.write('{"type":"quit"}\n');}catch(_){}
    for(const proc of [sender]){try{if(proc&&proc.exitCode===null)proc.kill('SIGTERM');}catch(_){}}
    if(child&&child.pid){try{process.kill(-child.pid,'SIGKILL');}catch(_){}}
    if(server.listening)await new Promise(resolve=>server.close(resolve));
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:20,retryDelay:100});
  }
  return result;
}
const median=values=>{const s=values.filter(v=>typeof v==='number').sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:null;};
function aggregate(runs){
  const out={};
  const pick=(name,get)=>{out[name]=median(runs.map(get));};
  pick('receiveToPresentP50Ms',r=>r.receiveToPresentMs.p50);pick('receiveToPresentP95Ms',r=>r.receiveToPresentMs.p95);
  pick('receiveToPresentMeanMs',r=>r.receiveToPresentMs.mean);pick('presentIntervalStddevMs',r=>r.presentIntervalMs.stddev);
  // Estimate only: audio jitter-buffer delay minus mean video receive-to-present. Positive = picture ahead of
  // sound; excludes audio device output latency. Chrome's estimatedPlayoutTimestamp is absent without A/V sync.
  pick('videoAheadOfAudioEstimateMs',r=>r.audio.jitterBufferDelayMsPerSample-r.receiveToPresentMs.mean);
  pick('videoJitterBufferDelayMs',r=>r.video.jitterBufferDelayMsPerFrame);pick('videoJitterBufferTargetMs',r=>r.video.jitterBufferTargetMsPerFrame);
  pick('videoDecodeMs',r=>r.video.decodeMsPerFrame);pick('audioJitterBufferDelayMs',r=>r.audio.jitterBufferDelayMsPerSample);
  pick('audioJitterBufferTargetMs',r=>r.audio.jitterBufferTargetMsPerSample);pick('videoFramesDropped',r=>r.video.framesDropped);
  pick('framesPresented',r=>r.frames);pick('playbackDroppedFrames',r=>r.video.droppedVideoFrames);pick('playbackTotalFrames',r=>r.video.totalVideoFrames);pick('framesDecoded',r=>r.video.framesDecoded);pick('videoFreezeCount',r=>r.video.freezeCount);pick('audioConcealedSamples',r=>r.audio.concealedSamples);
  // Audio stutter and recovery under a shaped link: NetEq stretch, RTP interarrival jitter (RFC 3550) and loss/repair counters.
  pick('audioInsertedSamples',r=>r.audio.insertedSamplesForDeceleration);pick('audioRemovedSamples',r=>r.audio.removedSamplesForAcceleration);
  pick('audioRtpJitterMs',r=>r.audio.rtpJitterMs);pick('videoRtpJitterMs',r=>r.video.rtpJitterMs);pick('audioPacketsLost',r=>r.audio.packetsLost);
  pick('videoPacketsLost',r=>r.video.packetsLost);pick('videoNackCount',r=>r.video.nackCount);pick('videoPliCount',r=>r.video.pliCount);
  pick('audioSendP99Us',r=>r.sendTiming?.audio.p99Us);pick('audioSendMaxUs',r=>r.sendTiming?.audio.maxUs);
  pick('videoSendP50Us',r=>r.sendTiming?.video.p50Us);pick('videoSendP99Us',r=>r.sendTiming?.video.p99Us);pick('videoSendMaxUs',r=>r.sendTiming?.video.maxUs);
  pick('frameDeliveryP50Us',r=>r.frameDelivery?.p50Us);pick('frameDeliveryP99Us',r=>r.frameDelivery?.p99Us);pick('frameDeliveryMaxUs',r=>r.frameDelivery?.maxUs);
  pick('linkMaxQueueMs',r=>r.link?.maxQueueMs);pick('linkDroppedPackets',r=>r.link?.dropped);
  return out;
}
(async()=>{
  fs.mkdirSync(evidence,{recursive:true});
  const dir=fs.mkdtempSync(path.join(evidence,'work-'));
  let report;
  try{
    const clip=fixtures(dir),runs=[];
    for(let i=0;i<config.runs;i++){
      const result=await once(dir,clip);
      if(result.status!=='PASS'){report={status:'FAIL',code:result.code,detail:result.detail,completedRuns:runs.length};break;}
      runs.push(result);
    }
    if(!report){
      const revision=cp.spawnSync('git',['-C',root,'rev-parse','--short','HEAD'],{encoding:'utf8'}).stdout.trim();
      report={status:'PASS',label:config.label,videoSendJitterMs:config.jitter,headed:config.headed,receiverHints:config.hints,pacing:config.paceMbps>0?{mbps:config.paceMbps,intervalMs:config.paceIntervalMs}:null,playoutMaxMs:config.playoutMaxMs||null,clip:clip.source,sourceVideoKbps:config.videoKbps,link:config.linkMbps>0?{mbps:config.linkMbps,lossPercent:config.linkLoss,queueLimitMs:config.linkQueueMs}:null,sourceRevision:revision,warmupSeconds:config.warmup,windowSeconds:config.window,
        userAgent:runs[0].userAgent,summary:aggregate(runs),sdp:runs[0].sdp,
        runs:runs.map(({userAgent,sdp,...rest})=>rest)};
    }
  }catch(error){report={status:'FAIL',code:'PLAYOUT_BENCH_SETUP',detail:String(error&&error.message||error).slice(0,200)};}
  finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:20,retryDelay:100});}
  fs.writeFileSync(path.join(evidence,`playout-${config.label}.json`),JSON.stringify(report,null,2)+'\n');
  process.stdout.write(JSON.stringify(report.status==='PASS'?{status:'PASS',label:report.label,summary:report.summary}:report)+'\n');
  if(report.status!=='PASS')process.exitCode=1;
})();
