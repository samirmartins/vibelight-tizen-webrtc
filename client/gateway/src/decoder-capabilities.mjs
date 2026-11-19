// Opt-in decoder capability audit. MediaCapabilities is feature-detected and
// advisory: the negotiated SDP remains authoritative. A missing API, a rejected
// WebRTC query, a timeout and a malformed result are reported as unknown, never
// as a decoder failure and never as a reason to alter media negotiation.
const CONTENT_TYPES=Object.freeze({h264:'video/H264',hevc:'video/H265',av1:'video/AV1'});
const TIMEOUT=Symbol('decoder-audit-timeout');
const CANCELLED=Symbol('decoder-audit-cancelled');
const unknown=reason=>({status:'unknown',reason});
const optionalBoolean=value=>typeof value==='boolean'?value:null;

export function decoderConfiguration(settings){
  const contentType=CONTENT_TYPES[String(settings?.codec??'').toLowerCase()];
  const {width,height,fps,bitrateKbps}=settings??{};
  if(!contentType||!Number.isInteger(width)||width<=0||!Number.isInteger(height)||height<=0||
      !Number.isFinite(fps)||fps<=0||!Number.isFinite(bitrateKbps)||bitrateKbps<=0)return null;
  return {type:'webrtc',video:{contentType,width,height,
    bitrate:Math.round(bitrateKbps*1000),framerate:fps}};
}

function normalize(result){
  if(!result||typeof result!=='object'||typeof result.supported!=='boolean')
    return unknown('invalid-result');
  const smooth=optionalBoolean(result.smooth),powerEfficient=optionalBoolean(result.powerEfficient);
  if(!result.supported)return {status:'unsupported',reason:'decoder-unsupported',smooth,powerEfficient};
  return {status:'supported',smooth,powerEfficient};
}

// The returned promise exposes cancel() so diagnostics can stop without leaving
// a timeout behind; cancellation is reported as unknown, not as unsupported.
export function auditDecoderCapabilities(settings,{navigator=globalThis.navigator,clock=globalThis,
  timeoutMs=2000}={}){
  const configuration=decoderConfiguration(settings);
  if(!configuration)return Promise.resolve(unknown('invalid-settings'));
  const capabilities=navigator?.mediaCapabilities,query=capabilities?.decodingInfo;
  if(typeof query!=='function')return Promise.resolve(unknown('api-unavailable'));
  let timer=null,finished=false,cancelResolve=null;
  const cancelled=new Promise(resolve=>{cancelResolve=resolve;});
  const clear=()=>{
    if(timer===null)return;
    try{clock.clearTimeout?.(timer);}catch(_){/* Optional timer cleanup. */}
    timer=null;
  };
  const promise=(async()=>{
    try{
      const pending=Promise.resolve(query.call(capabilities,configuration));
      const candidates=[pending,cancelled];
      if(timeoutMs>0&&typeof clock?.setTimeout==='function')
        candidates.push(new Promise(resolve=>{timer=clock.setTimeout(()=>resolve(TIMEOUT),timeoutMs);}));
      const result=await Promise.race(candidates);
      if(result===TIMEOUT)return unknown('timeout');
      if(result===CANCELLED)return unknown('cancelled');
      return normalize(result);
    }catch(error){
      const rejected=error?.name==='TypeError'||error?.name==='NotSupportedError';
      return unknown(rejected?'query-rejected':'query-failed');
    }finally{
      finished=true;clear();
    }
  })();
  promise.cancel=()=>{
    if(finished)return;
    clear();cancelResolve(CANCELLED);
  };
  return promise;
}
