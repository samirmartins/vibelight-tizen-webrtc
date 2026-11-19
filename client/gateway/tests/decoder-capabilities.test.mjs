import test from 'node:test';
import assert from 'node:assert/strict';
import {auditDecoderCapabilities,decoderConfiguration} from '../src/decoder-capabilities.mjs';

const settings={codec:'h264',width:1920,height:1080,fps:60,bitrateKbps:30000};
class Clock {
  constructor(){this.tasks=new Map();this.next=1;}
  setTimeout(fn,ms){const id=this.next++;this.tasks.set(id,{fn,ms});return id;}
  clearTimeout(id){this.tasks.delete(id);}
  fire(){const pending=[...this.tasks.values()];this.tasks.clear();for(const task of pending)task.fn();}
}
const navigatorWith=decodingInfo=>({mediaCapabilities:{decodingInfo}});

test('decoder configuration maps the selected codec without changing resolution or bitrate',()=>{
  for(const [codec,contentType] of [['h264','video/H264'],['hevc','video/H265'],['av1','video/AV1']]){
    assert.deepEqual(decoderConfiguration({...settings,codec}),{type:'webrtc',video:{
      contentType,width:1920,height:1080,bitrate:30000000,framerate:60}});
  }
  assert.equal(decoderConfiguration({...settings,codec:'vp9'}),null);
  assert.equal(decoderConfiguration({...settings,width:0}),null);
  assert.equal(decoderConfiguration({...settings,fps:0}),null);
  assert.equal(decoderConfiguration({...settings,bitrateKbps:0}),null);
});

test('a supported decoder result keeps smoothness and power efficiency when reported',async()=>{
  let received=null;
  const capabilities={decodingInfo(configuration){
    assert.equal(this,capabilities);received=configuration;
    return Promise.resolve({supported:true,smooth:true,powerEfficient:true});
  }};
  const result=await auditDecoderCapabilities(settings,{navigator:{mediaCapabilities:capabilities},clock:new Clock()});
  assert.deepEqual(result,{status:'supported',smooth:true,powerEfficient:true});
  assert.deepEqual(received,decoderConfiguration(settings));
});

test('an explicit unsupported result is distinct from an unknown query',async()=>{
  const unsupported=await auditDecoderCapabilities(settings,{navigator:navigatorWith(
    ()=>Promise.resolve({supported:false,smooth:false,powerEfficient:false})),clock:new Clock()});
  assert.deepEqual(unsupported,{status:'unsupported',reason:'decoder-unsupported',smooth:false,powerEfficient:false});
  const missing=await auditDecoderCapabilities(settings,{navigator:{},clock:new Clock()});
  assert.deepEqual(missing,{status:'unknown',reason:'api-unavailable'});
  const malformed=await auditDecoderCapabilities(settings,{navigator:navigatorWith(
    ()=>Promise.resolve({smooth:true})),clock:new Clock()});
  assert.deepEqual(malformed,{status:'unknown',reason:'invalid-result'});
  assert.deepEqual(await auditDecoderCapabilities({...settings,codec:'vp9'},
    {navigator:navigatorWith(()=>Promise.resolve({supported:true})),clock:new Clock()}),
  {status:'unknown',reason:'invalid-settings'});
});

test('old or incomplete WebRTC capability implementations become an explicit unknown',async()=>{
  const rejected=await auditDecoderCapabilities(settings,{navigator:navigatorWith(
    ()=>Promise.reject(new TypeError('Unsupported configuration'))),clock:new Clock()});
  assert.deepEqual(rejected,{status:'unknown',reason:'query-rejected'});
  const notSupported=await auditDecoderCapabilities(settings,{navigator:navigatorWith(
    () => { throw Object.assign(new Error('Unsupported'),{name:'NotSupportedError'}); }),clock:new Clock()});
  assert.deepEqual(notSupported,{status:'unknown',reason:'query-rejected'});
  const failed=await auditDecoderCapabilities(settings,{navigator:navigatorWith(
    ()=>Promise.reject(new Error('query failed'))),clock:new Clock()});
  assert.deepEqual(failed,{status:'unknown',reason:'query-failed'});
});

test('a stalled WebRTC capability query times out without leaving a timer behind',async()=>{
  const clock=new Clock();
  const pending=auditDecoderCapabilities(settings,{navigator:navigatorWith(()=>new Promise(()=>{})),
    clock,timeoutMs:50});
  assert.equal(clock.tasks.size,1);clock.fire();
  assert.deepEqual(await pending,{status:'unknown',reason:'timeout'});
  assert.equal(clock.tasks.size,0);
});

test('cancelling an audit clears its timer and stays unknown rather than unsupported',async()=>{
  const clock=new Clock();
  const pending=auditDecoderCapabilities(settings,{navigator:navigatorWith(()=>new Promise(()=>{})),
    clock,timeoutMs:50});
  assert.equal(clock.tasks.size,1);pending.cancel();
  assert.deepEqual(await pending,{status:'unknown',reason:'cancelled'});
  assert.equal(clock.tasks.size,0);
});
