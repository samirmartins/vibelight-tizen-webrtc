'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process'),os=require('node:os');
const test=require('node:test'),assert=require('node:assert/strict'),acorn=require('../tools/local-tools.cjs').requireTool('acorn');
const root=path.resolve(__dirname,'..'),bundle=()=>fs.readFileSync(path.join(root,'client/gateway/ui/app.bundle.js'),'utf8');
function modules(){
  const source=bundle(),entry='__require("client/gateway/ui/boot.mjs");';
  assert.equal(source.split(entry).length,2,'test exposure replaces only the real entry invocation');
  const context=vm.createContext({});
  vm.runInContext('self=this; Object.hasOwn=undefined; Object.fromEntries=undefined; Array.prototype.at=undefined; globalThis=undefined;',context);
  vm.runInContext(source.replace(entry,'self.__testRequire=__require;'),context);
  return context;
}

test('the committed bundle parses as a classic ES2018 script for Tizen 5.5 instead of requiring a modern parser',()=>{
  assert.doesNotThrow(()=>acorn.parse(bundle(),{ecmaVersion:2018,sourceType:'script'}));
});

test('all active packaged scripts and the lazy wake helper parse at the declared language target',()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'vibelight-es2018-'));
  try{
    cp.execFileSync('python3',['-c','from pathlib import Path; from tools.package_wgt import prepare_stage; import sys; prepare_stage(Path(sys.argv[1]))',folder],{cwd:root,stdio:'pipe'});
    const html=fs.readFileSync(path.join(folder,'index.html'),'utf8');
    const files=[...html.matchAll(/<script\b[^>]*src="([^"]+)"/g)].map(m=>m[1]).filter(p=>p!=='$WEBAPIS/webapis/webapis.js');
    files.push('wake-helper.js','wake-helper.worker.js','wol-module.js');
    for(const file of new Set(files))assert.doesNotThrow(()=>acorn.parse(fs.readFileSync(path.join(folder,file),'utf8'),{ecmaVersion:2018,sourceType:'script'}),file);
  }finally{fs.rmSync(folder,{recursive:true,force:true});}
});

test('mapping, tuning, errors and entry helpers work without post-Chromium-69 Object APIs or globalThis',()=>{
  const ctx=modules(),get=ctx.__testRequire,compat=get('client/gateway/src/compatibility.mjs');
  compat.installGlobalThis(ctx);assert.equal(vm.runInContext('globalThis===self',ctx),true);
  const value=compat.objectFromEntries([['__proto__',{polluted:true}],['x',1]]);
  assert.equal(compat.hasOwn(value,'x'),true);assert.equal(compat.hasOwn(value,'toString'),false);assert.equal('polluted' in value,false);
  const mapping=get('client/gateway/src/controller-mapping.mjs'),tuning=get('client/gateway/src/controller-tuning.mjs');
  const data=new Map(),store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  assert.equal(mapping.mappingDefaults().profiles.xbox.map.length,17);
  const profiles=mapping.mappingDefaults();mapping.assignMapping(profiles,0,1);
  const mapper=new mapping.ControllerMapping(store);mapper.save(profiles);assert.equal(mapper.session().playstation.length,17);
  assert.equal(tuning.tuningDefaults().profiles.nintendo.deadzone,0);
  assert.equal(new tuning.ControllerTuning(store).session(),null);
  const {ConnectionError}=get('client/gateway/src/connection-errors.mjs');
  assert.equal(new ConnectionError('toString').code,'connection-failed');
});

test('surround SDP negotiation preserves the selected layout without Array.prototype.at',()=>{
  const ctx=modules(),get=ctx.__testRequire;
  get('client/gateway/src/compatibility.mjs').installGlobalThis(ctx);
  const settings={...get('client/gateway/src/preferences.mjs').defaults,codec:'h264',audioChannels:6};
  const offer='v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H264/90000\r\na=imageattr:96 send [x=[1920:1920],y=[1080:1080],fps=[60:60]]\r\nm=audio 9 UDP/TLS/RTP/SAVPF 112\r\na=mid:audio\r\na=rtpmap:112 multiopus/48000/6\r\na=fmtp:112 num_streams=6;coupled_streams=0;channel_mapping=0,1,2,3,4,5\r\n';
  const answer='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:audio\r\na=rtpmap:111 opus/48000/2\r\n';
  const result=get('client/gateway/src/media-negotiation.mjs').requestSurroundAnswer(answer,offer,settings);
  assert.ok(result.includes('multiopus/48000/6'));assert.ok(result.includes('num_streams=6;coupled_streams=0'));
});

test('the transformed diagnostic Blob worker runs in isolation and forwards identical frames without page helpers',async()=>{
  const ctx=modules(),get=ctx.__testRequire;get('client/gateway/src/compatibility.mjs').installGlobalThis(ctx);
  let source;const receiver={track:{kind:'video'},transform:null};
  const scope={RTCRtpScriptTransform:class{},Worker:class{postMessage(){}terminate(){}},
    Blob:class{constructor(parts){source=parts.join('');}},URL:{createObjectURL:()=>'/local-worker',revokeObjectURL(){}}};
  const {EncodedDiagnostics}=get('client/gateway/src/diagnostic-frames.mjs');
  const collector=new EncodedDiagnostics({getPeer:()=>({getReceivers:()=>[receiver]}),scope});collector.start();
  assert.ok(source);assert.doesNotThrow(()=>acorn.parse(source,{ecmaVersion:2018}));
  let message;const events=[],worker=vm.createContext({TransformStream,postMessage:m=>events.push(m),addEventListener:(type,fn)=>{message=fn;},close(){}});
  vm.runInContext(source,worker);assert.equal(events[0].type,'ready');
  const frames=[{timestamp:0,data:new ArrayBuffer(100)},{timestamp:1500,data:new ArrayBuffer(200)}],output=[];
  let done;const finished=new Promise(resolve=>{done=resolve;});
  worker.onrtctransform({transformer:{readable:new ReadableStream({start(c){frames.forEach(f=>c.enqueue(f));c.close();}}),
    writable:new WritableStream({write(frame){output.push(frame);},close(){done();}})}});
  await finished;message({data:{type:'sample',id:1}});
  assert.equal(output[0],frames[0]);assert.equal(output[1],frames[1]);assert.equal(events.at(-1).seen,2);collector.stop();
});
