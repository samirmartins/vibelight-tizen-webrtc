// Saved diagnosis in the WASM 4.0.4 shape (summary rows, technical details, finding, footnote) built from the
// opt-in WebRTC counters. Row names, order and wording are the WASM ones; a value with no WebRTC source is
// printed as "--", never as zero (pact: missing is not zero). Formatting follows wasm/platform/diagnostics.js.
const number=value=>typeof value==='number'&&Number.isFinite(value);
const fmt=(value,digits=1)=>number(value)?value.toFixed(digits):'--';
const seconds=ms=>fmt(ms/1000,0)+'s';
const value=(groups,group,name)=>{const v=groups?.[group]?.[name]?.value;return number(v)?v:null;};
const CODECS={h264:'H264',hevc:'HEVC',av1:'AV1'};
export const FOOT='Clock ≠ input latency. Browser observations ≠ physical panel measurement. Window p95 ≠ session p95. -- = no data.';
const AUDIO={2:'Stereo',6:'51Surround',8:'71Surround'};

export function streamText(settings={}){
  const codec=CODECS[settings.codec]??'';
  return settings.width&&settings.height&&codec?`${settings.width}×${settings.height} ${codec}${settings.hdr?'10':''} ${settings.fps}fps`:'';
}

// WASM metric names, each from one named WebRTC counter.
export function metricsFromGroups(groups,{notes={}}={}){
  const hostMean=value(groups,'HostRtp','mean');
  return {
    fpsHost:hostMean>0?1000/hostMean:null,
    fpsReceived:value(groups,'Video','receivedFps'),
    fpsSubmitted:value(groups,'Video','decodedFps'),
    fpsPresented:value(groups,'Video','presentedFps'),
    bitrate:value(groups,'Network','bitrateMbps'),
    presentP95:value(groups,'Composition','worstWindowP95'),
    presentMax:value(groups,'Composition','max'),
    rtt:value(groups,'Network','rttMs'),rttVariation:null,
    lossPercent:value(groups,'Network','lossPercent'),
    clientRejects:null,browserDrops:value(groups,'Video','droppedFrames'),
    hostProcessing:null,hostProcessingMax:null,assembly:null,append:null,
    audioQueue:value(groups,'Audio','bufferMs'),audioTarget:null,audioUnderruns:null,audioOverruns:null,
    recoveries:value(groups,'Network','pliCount'),waits:value(groups,'Video','freezes'),
    warnings:notes.warnings??0,errors:notes.errors??0,
    coalesced:value(groups,'Composition','missedCallbacks'),
  };
}

export function summaryRows(config,m,events={}){
  const f=fmt;
  return [
    ['Transmission',`${config.stream||'Waiting for stream'} · ${f(config.bitrate)}/${f(m.bitrate)} Mbps cfg/rx`],
    ['FPS','PC/Rx/Player/Browser '+[m.fpsHost,m.fpsReceived,m.fpsSubmitted,m.fpsPresented].map(v=>f(v)).join('/')],
    ['Smoothness',`Browser interval p95/max (recorded) ${f(m.presentP95)}/${f(m.presentMax)} ms`],
    ['Network',`RTT ${f(m.rtt)} ms · variation ${f(m.rttVariation)} ms`],
    ['Frames',`gaps ${f(m.lossPercent,2)}% · reject ${f(m.clientRejects,0)} · browser drop ${f(m.browserDrops,0)}`],
    ['PC',`processing mean/max ${f(m.hostProcessing)}/${f(m.hostProcessingMax)} ms`],
    ['TV work',`assembly ${f(m.assembly,2)} ms · submit ${f(m.append,2)} ms`],
    ['Audio',`buffer/target ${f(m.audioQueue)}/${f(m.audioTarget)} ms · U/O ${f(m.audioUnderruns,0)}/${f(m.audioOverruns,0)}`],
    ['Events',`recover ${f(m.recoveries,0)} · waits ${events.waits??f(m.waits,0)} · warnings ${events.warnings??m.warnings??0} · errors ${events.errors??m.errors??0}`],
  ];
}

const trend=(groups,first,last,digits=1)=>fmt(value(groups,'Trend',first),digits)+'→'+fmt(value(groups,'Trend',last),digits);
export function detailRows(groups,m){
  const g=(group,name)=>value(groups,group,name);
  const mem=groups?.Resources;
  return [
    ['Clock*','lead start→end --→-- ms · |max| -- · target -- · age max -- ms · step --'],
    ['Host cadence',`mean ${fmt(g('HostRtp','mean'))} · worst window p95 ${fmt(g('HostRtp','worstWindowP95'))} ms · window deviation mean ${fmt(g('HostRtp','windowDeviation'))} ms · late ${fmt(g('HostRtp','latePercent'))}%`],
    ['Player cadence',`p95 start→end ${fmt(g('Composition','firstWindowP95'))}→${fmt(g('Composition','lastWindowP95'))} ms · worst p95/max ${fmt(g('Composition','worstWindowP95'))}/${fmt(g('Composition','max'))} ms · window deviation mean ${fmt(g('Composition','windowDeviation'))} ms · late ${fmt(g('Composition','latePercent'))}%`],
    ['Frame load',`mean/worst p95/max ${fmt(g('EncodedFrames','mean'))}/${fmt(g('EncodedFrames','worstWindowP95'))}/${fmt(g('EncodedFrames','max'))} KiB · packets --/--/--`],
    ['TV work','assembly worst p95/max --/-- ms · submit --/-- ms · zero-copy --%'],
    ['TV / JS',`TV CPU mean/max ${fmt(mem?.cpuMean?.value,0)}/${fmt(mem?.cpuMax?.value,0)}% · free ${fmt(mem?.freeFirstMb?.value,0)}→${fmt(mem?.freeLastMb?.value,0)} MB · JS delay max ${fmt(g('JavaScript','timerDelayMaxMs'))} ms`],
    ['Observations',`audio WebRTC · coalesced ${m.coalesced??0} · counter resets 0 · callback max ${fmt(g('Composition','max'))} ms · native coverage ${seconds(g('Coverage','durationMs')??0)}`],
    ['Trend',`Browser FPS start→end ${trend(groups,'firstPresentedFps','lastPresentedFps')} · bitrate ${trend(groups,'firstBitrateMbps','lastBitrateMbps')} Mbps`],
  ];
}

// Maps a recorded session (DiagnosticsSession record) to a WASM history record.
export function reportFromRecord(record,{tv='TV',tizen='',notes={}}={}){
  const {context,groups}=record,settings=context.settings??{};
  const m=metricsFromGroups(groups,{notes});
  const config={version:context.version,build:/^[a-f0-9]{7,40}$/.test(context.build)?context.build:null,variant:context.variant,
    tv:String(tv).slice(0,120),tizen:String(tizen).slice(0,40),pacing:null,hdr:settings.hdr===true,gameMode:null,
    rumble:settings.rumble!==false,audio:AUDIO[settings.audioChannels]??null,audioLimitMs:null,
    bitrate:number(settings.bitrateKbps)?settings.bitrateKbps/1000:null,stream:streamText(settings)};
  // What the engine and the gateway reported about the playout mechanisms (media-facts.mjs); absent on older records.
  const facts=typeof context.facts==='string'&&context.facts.length<=512?context.facts:null;
  if(facts)config.facts=facts;
  const nativeMs=value(groups,'Coverage','durationMs');
  return {version:2,id:record.id,createdAt:record.savedAt,durationMs:Math.max(context.durationMs,context.recordedMs),
    recordedMs:context.recordedMs,nativeMs:nativeMs??context.recordedMs,game:String(context.title??'').slice(0,120),
    title:`Diagnosis · ${context.version} ${context.variant}`,config,metrics:m,
    device:`${config.tv} · Tizen ${config.tizen}`+(config.build?` · build ${config.build.slice(0,12)}`:''),
    rows:summaryRows(config,m),details:[...detailRows(groups,m),...(facts?[['Playout and engine',facts]]:[])],finding:'Stopped',peak:'',foot:FOOT};
}

// The in-game statistics panel: the same nine rows, from the latest window where one exists.
export function liveSummary(snapshot,settings){
  const groups=snapshot?.groups,live=snapshot?.live??{};
  const m=metricsFromGroups(groups);
  const host=value(groups,'HostRtp','mean');
  Object.assign(m,{fpsHost:host>0?1000/host:null,fpsReceived:live.receivedFps??m.fpsReceived,fpsSubmitted:live.decodedFps??m.fpsSubmitted,
    fpsPresented:live.presentedFps??m.fpsPresented,bitrate:live.bitrateMbps??m.bitrate,rtt:live.rttMs??m.rtt,
    lossPercent:live.lossPercent??m.lossPercent,audioQueue:live.audioBufferMs??m.audioQueue});
  const config={stream:streamText(settings),bitrate:number(settings?.bitrateKbps)?settings.bitrateKbps/1000:null};
  return summaryRows(config,m);
}
