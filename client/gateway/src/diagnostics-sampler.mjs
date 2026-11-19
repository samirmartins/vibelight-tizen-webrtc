// Opt-in WebRTC diagnostics sampler. Adapted from the approved prototype's
// client/src/diagnostics.mjs (26fbbbe): same getStats selection, allowlisted
// counters and interval math. OFF means no getStats, timer, video or quality read.
// RTT, jitter-buffer and decode values are engine observations, never
// input-to-photon latency. Composition/RTP windows have separate source labels.
import {PresentationDiagnostics,EncodedDiagnostics} from './diagnostic-frames.mjs';
import {DiagnosticTrend} from './diagnostic-trend.mjs';
import {auditDecoderCapabilities} from './decoder-capabilities.mjs';
const KINDS=['framesReceived','framesDecoded','bytesReceived','packetsReceived','packetsLost','freezeCount',
  'totalFreezesDuration','jitterBufferDelay','jitterBufferEmittedCount','totalDecodeTime',
  'totalSamplesReceived','concealedSamples'];
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const delta=(now,before,name)=>finite(now?.[name])&&finite(before?.[name])&&now[name]>=before[name]
  ?now[name]-before[name]:null;
const field=(value,unit,coverage)=>({value,unit,coverage});
const dimension=value=>Number.isInteger(value)&&value>0&&value<=16384;

export class WebRtcDiagnosticsSampler {
  constructor({peer=null,getPeer=null,getStats=null,video=null,clock=globalThis,interval=1000,fps=60,
    decoderSettings=null,auditDecoder=auditDecoderCapabilities,navigator=globalThis.navigator}={}){
    this.clock=clock;this.interval=interval;this.video=video;
    this.getPeer=getPeer??(peer?()=>peer:null);this.fps=fps;
    this.getStats=getStats??(typeof peer?.getStats==='function'?()=>peer.getStats():null);
    this.decoderSettings=decoderSettings;this.auditDecoder=auditDecoder;this.navigator=navigator;this.decoder=null;
    this.decoderPending=null;
    this.active=false;this.epoch=0;this.timer=null;this.samples=0;this.failures=0;
    this.totals=null;this.present=null;this.previous=null;this.previousQuality=null;
    this.channels=null;this.lastTimestamp=null;
  }
  isActive(){return this.active;}
  start(){
    if(this.active)return false;
    this.active=true;this.suspended=false;++this.epoch;this.samples=0;this.failures=0;
    this.decoder=null;this.decoderPending?.cancel?.();this.decoderPending=null;
    this.live={};this.lastTimestamp=null;this.previous=new Map();this.previousQuality=null;this.channels=new Map();
    this.present=new Set();
    this.totals={duration:0,decoded:0,rendered:0,dropped:0,freezes:0,freezeSeconds:0,bytes:0,
      received:0,lost:0,videoDelay:0,videoEmitted:0,audioDelay:0,audioEmitted:0,decodeSeconds:0,
      audioSamples:0,concealed:0,audioLost:0,messages:0,rttSum:0,rttN:0,jitterSum:0,jitterN:0,
      width:null,height:null};
    this.rateSeconds={decoded:0,bytes:0,presented:0};this.trend=new DiagnosticTrend();
    this.heap={first:null,last:null,max:null};this.timerDelayMax=null;this.rttMin=null;this.rttMax=null;
    this.presentation=new PresentationDiagnostics(this.video,this.fps);
    this.encoded=new EncodedDiagnostics({getPeer:this.getPeer,scope:this.clock,fps:this.fps});
    this.presentation.start();this.encoded.start();this.queryDecoder(this.epoch);
    this.schedule();
    return true;
  }
  queryDecoder(epoch){
    if(!this.decoderSettings||typeof this.auditDecoder!=='function')return;
    let pending;
    try{
      pending=this.auditDecoder(this.decoderSettings,{navigator:this.navigator,clock:this.clock});
    }catch(_){
      this.decoder={status:'unknown',reason:'query-failed'};return;
    }
    this.decoderPending=pending;
    Promise.resolve(pending).then(result=>{
      if(this.decoderPending===pending)this.decoderPending=null;
      if(this.active&&epoch===this.epoch)
        this.decoder=result&&typeof result==='object'?result:{status:'unknown',reason:'invalid-result'};
    },()=>{
      if(this.decoderPending===pending)this.decoderPending=null;
      if(this.active&&epoch===this.epoch)this.decoder={status:'unknown',reason:'query-failed'};
    });
  }
  schedule(){
    if(!this.active||this.suspended)return;
    this.due=this.clock.performance?.now?.()+this.interval;
    const epoch=this.epoch;
    this.timer=this.clock.setTimeout(()=>{if(epoch===this.epoch)return this.tick();},this.interval);
  }
  resetTransport(paused){
    if(!this.active)return false;
    ++this.epoch;this.suspended=paused;
    this.clock.clearTimeout(this.timer);this.timer=null;
    this.live={};this.previous=new Map();this.previousQuality=null;this.channels=new Map();this.lastTimestamp=null;
    this.presentation.pause();this.encoded.stop();
    if(!paused){this.presentation.start();this.encoded.start();this.schedule();}
    return true;
  }
  async tick(){
    this.timer=null;
    const epoch=this.epoch;
    if(!this.active||this.suspended)return;
    const delay=this.clock.performance?.now?.()-this.due;
    if(finite(delay))this.timerDelayMax=Math.max(this.timerDelayMax??0,delay,0);
    this.presentation.flush();this.encoded.sample();this.readHeap();
    let stats;
    try{
      if(!this.getStats)throw new Error('No WebRTC stats source');
      stats=await this.getStats();
    }catch(_){
      if(!this.active||epoch!==this.epoch)return;
      this.failures++;this.schedule();
      return;
    }
    if(!this.active||epoch!==this.epoch)return;
    this.consume(stats);
    this.samples++;
    this.schedule();
    this.onSample?.();
  }
  reports(stats){
    try{
      if(stats instanceof Map)return [...stats.values()];
      if(Array.isArray(stats))return stats;
      if(typeof stats?.values==='function')return [...stats.values()];
    }catch(_){/* Malformed report: no sample is recorded. */}
    return [];
  }
  consume(stats){
    const reports=this.reports(stats);
    const videoStats=reports.find(row=>row?.type==='inbound-rtp'&&(row.kind??row.mediaType)==='video'&&!row.isRemote);
    const audioStats=reports.find(row=>row?.type==='inbound-rtp'&&(row.kind??row.mediaType)==='audio'&&!row.isRemote);
    const estimatedPlayoutOffsetMs=finite(videoStats?.estimatedPlayoutTimestamp)
      &&finite(audioStats?.estimatedPlayoutTimestamp)
      ?audioStats.estimatedPlayoutTimestamp-videoStats.estimatedPlayoutTimestamp:null;
    const transport=reports.find(row=>row?.type==='transport'&&row.selectedCandidatePairId);
    const pair=transport?reports.find(row=>row.id===transport.selectedCandidatePairId):
      reports.find(row=>row?.type==='candidate-pair'&&row.nominated&&row.state==='succeeded');
    const beforeVideo=videoStats?this.previous.get(videoStats.id):null;
    const beforeAudio=audioStats?this.previous.get(audioStats.id):null;
    const quality=this.quality();
    const add=(name,value)=>{if(!finite(value))return;this.totals[name]+=value;this.present.add(name);};
    let elapsed=null;
    if(finite(videoStats?.timestamp)&&finite(this.lastTimestamp)&&videoStats.timestamp>this.lastTimestamp)
      elapsed=(videoStats.timestamp-this.lastTimestamp)/1000;
    if(finite(videoStats?.timestamp))this.lastTimestamp=videoStats.timestamp;
    if(elapsed!==null){this.totals.duration+=elapsed;this.present.add('duration');}
    const decoded=delta(videoStats,beforeVideo,'framesDecoded'),bytes=delta(videoStats,beforeVideo,'bytesReceived');
    this.encoded.checkFlow(decoded>0);
    if(elapsed!==null){
      add('decoded',decoded);add('bytes',bytes);
      if(decoded!==null)this.rateSeconds.decoded+=elapsed;
      if(bytes!==null)this.rateSeconds.bytes+=elapsed;
    }
    const received=delta(videoStats,beforeVideo,'packetsReceived');
    const lost=delta(videoStats,beforeVideo,'packetsLost');
    add('received',received);
    add('lost',lost);
    add('freezes',delta(videoStats,beforeVideo,'freezeCount'));
    add('freezeSeconds',delta(videoStats,beforeVideo,'totalFreezesDuration'));
    const decodeSeconds=delta(videoStats,beforeVideo,'totalDecodeTime');
    add('decodeSeconds',decodeSeconds);
    const videoEmitted=delta(videoStats,beforeVideo,'jitterBufferEmittedCount');
    const videoDelay=delta(videoStats,beforeVideo,'jitterBufferDelay');
    if(finite(videoEmitted)&&videoEmitted>0&&finite(videoDelay)){
      add('videoEmitted',videoEmitted);add('videoDelay',videoDelay);
    }
    const audioSamples=delta(audioStats,beforeAudio,'totalSamplesReceived');
    const concealed=delta(audioStats,beforeAudio,'concealedSamples');
    add('audioSamples',audioSamples);
    add('concealed',concealed);
    add('audioLost',delta(audioStats,beforeAudio,'packetsLost'));
    const audioEmitted=delta(audioStats,beforeAudio,'jitterBufferEmittedCount');
    const audioDelay=delta(audioStats,beforeAudio,'jitterBufferDelay');
    if(finite(audioEmitted)&&audioEmitted>0&&finite(audioDelay)){
      add('audioEmitted',audioEmitted);add('audioDelay',audioDelay);
    }
    if(elapsed!==null){
      if(finite(pair?.currentRoundTripTime)&&pair.currentRoundTripTime>=0){
        this.totals.rttSum+=pair.currentRoundTripTime;this.totals.rttN++;
        this.rttMin=Math.min(this.rttMin??Infinity,pair.currentRoundTripTime);
        this.rttMax=Math.max(this.rttMax??0,pair.currentRoundTripTime);
      }
      if(finite(audioStats?.jitter)){this.totals.jitterSum+=audioStats.jitter;this.totals.jitterN++;}
    }
    let presentedFps=null;
    if(quality&&this.previousQuality&&elapsed!==null){
      const rendered=delta(quality,this.previousQuality,'totalVideoFrames'),dropped=delta(quality,this.previousQuality,'droppedVideoFrames');
      if(rendered!==null&&dropped!==null&&rendered>=dropped){
        add('rendered',rendered);add('dropped',dropped);this.rateSeconds.presented+=elapsed;
        presentedFps=(rendered-dropped)/elapsed;
      }
    }
    const receivedFrames=delta(videoStats,beforeVideo,'framesReceived');
    const ratio=(num,den)=>num!==null&&den>0?num/den:null;
    this.live={
      receivedFps:ratio(receivedFrames,elapsed),
      decodedFps:ratio(decoded,elapsed),
      presentedFps,
      bitrateMbps:ratio(bytes===null?null:8*bytes/1e6,elapsed),
      rttMs:finite(pair?.currentRoundTripTime)&&pair.currentRoundTripTime>=0?1000*pair.currentRoundTripTime:null,
      lossPercent:received!==null&&lost!==null?ratio(100*lost,received+lost):null,
      decodeMs:ratio(decodeSeconds===null?null:1000*decodeSeconds,decoded),
      videoBufferMs:ratio(videoDelay===null?null:1000*videoDelay,videoEmitted),
      audioBufferMs:ratio(audioDelay===null?null:1000*audioDelay,audioEmitted),
      concealPercent:ratio(concealed===null?null:100*concealed,audioSamples),
      estimatedPlayoutOffsetMs,
    };
    if(elapsed!==null)this.trend.add(elapsed,{
      decodedFps:this.live.decodedFps,bitrateMbps:this.live.bitrateMbps,presentedFps,
    });
    this.previousQuality=quality;
    const width=this.readDimension('videoWidth')??(dimension(videoStats?.frameWidth)?videoStats.frameWidth:null);
    const height=this.readDimension('videoHeight')??(dimension(videoStats?.frameHeight)?videoStats.frameHeight:null);
    if(width!==null){this.totals.width=width;this.present.add('width');}
    if(height!==null){this.totals.height=height;this.present.add('height');}
    for(const row of reports)if(row?.type==='data-channel'&&finite(row.messagesSent)){
      const id=String(row.id??'');
      const before=this.channels.get(id);
      if(finite(before)&&row.messagesSent>=before)add('messages',row.messagesSent-before);
      this.channels.set(id,row.messagesSent);
    }
    this.previous.clear();
    for(const report of [videoStats,audioStats]){
      if(!report)continue;
      const copy={};
      for(const name of KINDS)if(finite(report[name]))copy[name]=report[name];
      this.previous.set(report.id,copy);
    }
  }
  readDimension(name){
    try{const value=this.video?.[name];return dimension(value)?value:null;}catch(_){return null;}
  }
  readHeap(){
    try{
      const bytes=this.clock.performance?.memory?.usedJSHeapSize;
      if(!finite(bytes)||bytes<0)return;
      const mib=bytes/1048576;this.heap.first??=mib;this.heap.last=mib;this.heap.max=Math.max(this.heap.max??0,mib);
    }catch(_){/* Optional nonstandard source. Never query TV RAM/CPU instead. */}
  }
  quality(){
    try{
      const value=this.video?.getVideoPlaybackQuality?.();
      if(!value)return null;
      return {totalVideoFrames:value.totalVideoFrames,droppedVideoFrames:value.droppedVideoFrames};
    }catch(_){return null;}
  }
  groups(){
    const totals=this.totals,has=name=>this.present.has(name),seconds=totals?.duration??0;
    return {
      Video:{
        decodedFps:field(this.rateSeconds.decoded>0?totals.decoded/this.rateSeconds.decoded:null,'fps','valid counter intervals'),
        presentedFps:field(this.rateSeconds.presented>0?(totals.rendered-totals.dropped)/this.rateSeconds.presented:null,'fps','valid quality intervals'),
        droppedFrames:field(has('dropped')?totals.dropped:null,'frames','session'),
        renderedFrames:field(has('rendered')?totals.rendered:null,'frames','session'),
        freezes:field(has('freezes')?totals.freezes:null,'count','session'),
        freezeMs:field(has('freezeSeconds')?totals.freezeSeconds*1000:null,'ms','session'),
        decodeMsPerFrame:field(has('decodeSeconds')&&totals.decoded>0?1000*totals.decodeSeconds/totals.decoded:null,'ms','session'),
        bufferMs:field(totals&&totals.videoEmitted>0?1000*totals.videoDelay/totals.videoEmitted:null,'ms','session'),
        width:field(has('width')?totals.width:null,'px','sample'),
        height:field(has('height')?totals.height:null,'px','sample'),
        dropsPerMinute:field(this.rateSeconds.presented>0?60*totals.dropped/this.rateSeconds.presented:null,'frames/min','valid quality intervals'),
      },
      Network:{
        bitrateMbps:field(this.rateSeconds.bytes>0?8*totals.bytes/this.rateSeconds.bytes/1e6:null,'Mbps','valid counter intervals'),
        lossPercent:field(has('received')&&has('lost')&&totals.received+totals.lost>0
          ?100*totals.lost/(totals.received+totals.lost):null,'%','session'),
        rttMs:field(totals&&totals.rttN>0?1000*totals.rttSum/totals.rttN:null,'ms','sample'),
        rttRangeMs:field(this.rttMax!==null?1000*(this.rttMax-this.rttMin):null,'ms','sample range'),
        packetsReceived:field(has('received')?totals.received:null,'packets','session'),
        packetsLost:field(has('lost')?totals.lost:null,'packets','session'),
      },
      Audio:{
        bufferMs:field(totals&&totals.audioEmitted>0?1000*totals.audioDelay/totals.audioEmitted:null,'ms','session'),
        jitterMs:field(totals&&totals.jitterN>0?1000*totals.jitterSum/totals.jitterN:null,'ms','sample'),
        concealPercent:field(has('concealed')&&has('audioSamples')&&totals.audioSamples>0
          ?100*totals.concealed/totals.audioSamples:null,'%','session'),
        estimatedPlayoutOffsetMs:field(finite(this.live?.estimatedPlayoutOffsetMs)
          ?this.live.estimatedPlayoutOffsetMs:null,'ms','engine NTP playout estimate'),
        packetsLost:field(has('audioLost')?totals.audioLost:null,'packets','session'),
        samplesReceived:field(has('audioSamples')?totals.audioSamples:null,'samples','session'),
        concealedSamples:field(has('concealed')?totals.concealed:null,'samples','session'),
      },
      Input:{
        messagesSent:field(has('messages')?totals.messages:null,'messages','session'),
      },
      Coverage:{
        durationMs:field(Math.round(seconds*1000),'ms','session'),
        samples:field(this.samples,'count','session'),
        decodedSeconds:field(this.rateSeconds.decoded,'s','valid counter intervals'),
        bitrateSeconds:field(this.rateSeconds.bytes,'s','valid counter intervals'),
        presentedSeconds:field(this.rateSeconds.presented,'s','valid quality intervals'),
      },
      Composition:this.presentation.groups(),CompositionRtp:this.presentation.rtp.fields('ms'),
      ...(this.decoderSettings?{Decoder:{
        status:field(this.decoder?.status??null,'state','opt-in MediaCapabilities query'),
        smooth:field(this.decoder?.smooth??null,'boolean','opt-in MediaCapabilities query'),
        powerEfficient:field(this.decoder?.powerEfficient??null,'boolean','opt-in MediaCapabilities query'),
        reason:field(this.decoder?.reason??null,'text','opt-in MediaCapabilities query'),
      }}:{}),
      ...this.encoded.groups(),Trend:this.trend.fields(),
      JavaScript:{heapStartMiB:field(this.heap.first,'MiB','JS heap estimate'),
        heapEndMiB:field(this.heap.last,'MiB','JS heap estimate'),heapMaxMiB:field(this.heap.max,'MiB','JS heap estimate'),
        timerDelayMaxMs:field(this.timerDelayMax,'ms','sampler timer')},
    };
  }
  snapshot(){
    if(!this.active)return null;
    return {groups:this.groups(),live:this.live,samples:this.samples,failures:this.failures,
      durationMs:Math.round((this.totals?.duration??0)*1000)};
  }
  notes(){
    const notes=['WebRTC engine stats; RTT and jitter buffer are not input-to-photon latency.',
      'Decoded width/height describe received pixels, not the TV panel.',
      'WASM player windows (assembly, submit, lead, clock) are not available in the WebRTC route.'];
    notes.push('Composition: rVFC submission to compositor, not the physical panel. Missed callbacks excluded from interval percentiles.',
      'Cadence p95: upper bin bound (0.25 ms); frame load p95: 1 KiB. Worst window is not session p95. Overflow windows are counted.',
      'HostRtp: received 90 kHz RTP intervals, not host capture/processing. Missing frames can enlarge intervals.',
      'CompositionRtp: RTP intervals only for adjacent compositor callbacks, not all received/captured frames.',
      'EncodedFrames: depacketized encoded access units, not network bytes or packets/frame. Last worker window may be incomplete.',
      'JavaScript heap is a nonstandard estimate, not TV RAM, decoder memory or CPU. Timer delay is main-thread scheduling.',
      'Trend: first/last 10 measured seconds; coverage excludes gaps, recovery downtime and invalid counter intervals.',
      'Audio estimated playout offset is engine NTP audio minus video, not physical A/V sync.');
    if(!this.presentation.available)notes.push('Composition callbacks unavailable on this browser.');
    if(!this.encoded.host.n)notes.push('Encoded frame source unavailable or no complete observation window.');
    if(this.encoded.failed)notes.push('Encoded observation failed; browser passthrough restored.');
    if(!this.samples)notes.push('No WebRTC stats sample was collected.');
    if(this.failures)notes.push(this.failures+' stats sample(s) unavailable; the previous summary was retained.');
    if(this.decoderSettings){
      const decoder=this.decoder;
      if(!decoder)notes.push('Decoder capability query has not completed.');
      else if(decoder.status==='unsupported')
        notes.push('MediaCapabilities reports the selected decoder unsupported; the negotiated SDP remains authoritative.');
      else if(decoder.status==='unknown')
        notes.push('Decoder capability is unknown ('+(decoder.reason??'no reason')+'); the negotiated SDP remains authoritative.');
      else if(decoder.powerEfficient===false)
        notes.push('MediaCapabilities does not confirm power-efficient decoding; decode time may be higher.');
    }
    return notes;
  }
  stop(){
    if(!this.active)return null;
    this.active=false;++this.epoch;
    this.decoderPending?.cancel?.();this.decoderPending=null;
    if(this.timer!==null)this.clock.clearTimeout(this.timer);
    this.timer=null;
    this.presentation.pause();this.encoded.stop();
    const summary={groups:this.groups(),notes:this.notes()};
    this.previous=null;this.previousQuality=null;this.channels=null;
    return summary;
  }
}
