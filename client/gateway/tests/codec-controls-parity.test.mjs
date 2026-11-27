import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {defaults,streamRequest} from '../src/preferences.mjs';
import {verifyMediaSdp} from '../src/media-negotiation.mjs';
import * as mappingApi from '../src/controller-mapping.mjs';
import {PointerKeyboard} from '../src/pointer-keyboard.mjs';
function native(messages){return execFileSync(process.env.VIBELIGHT_PROTOCOL_PROBE,[],{input:messages.map(m=>JSON.stringify(m)).join('\n')+'\n',encoding:'utf8',timeout:10000}).trim().split('\n').map(JSON.parse);}
test('every reference resolution/rate reaches all five legal codec/profile choices without substitution',()=>{
  const requests=[];
  for(const [width,height] of [[854,480],[1280,720],[1920,1080],[2560,1440],[3840,2160]])for(const fps of [30,60])
  for(const [codec,hdr,format] of [['h264',false,1],['hevc',false,0x100],['hevc',true,0x200],['av1',false,0x1000],['av1',true,0x2000]])
    requests.push({request:streamRequest('7',{...defaults,width,height,fps,codec,hdr}),format});
  const results=native(requests.map(r=>r.request));
  for(let i=0;i<results.length;i++){
    assert.ok(results[i].moonlight,JSON.stringify(results[i]));assert.equal(results[i].moonlight.videoFormats,requests[i].format);
    assert.equal(results[i].moonlight.colorSpace,requests[i].request.video.hdr?2:1);
    assert.equal(results[i].hostQuery.hdrMode,requests[i].request.video.hdr?'1':undefined);
  }
});
test('AV1 HDR negotiates AV1 Main profile, without HEVC-only parameters or invented SDP bit depth',()=>{
  const sdp='v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 AV1/90000\r\na=fmtp:96 profile=0;level-idx=13;tier=0\r\na=imageattr:96 send [x=[1920:1920],y=[1080:1080],fps=[60:60]]\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 stereo=1\r\n';
  const settings={...defaults,codec:'av1',hdr:true};verifyMediaSdp(sdp,settings,{offer:true});
  assert.throws(()=>verifyMediaSdp(sdp.replace('profile=0','profile=1'),settings));
});
test('SDP decoder negotiation cannot silently fall back to another codec',()=>{
  const audio='m=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 stereo=1\r\n';
  const names={h264:'H264',hevc:'H265',av1:'AV1'};
  for(const [codec,name] of Object.entries(names)){
    const settings={...defaults,codec,width:1280,height:720,hdr:false};
    const video=`m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 ${name}/90000\r\na=imageattr:96 send [x=[1280:1280],y=[720:720],fps=[60:60]]\r\n`;
    const sdp='v=0\r\n'+video+audio;
    verifyMediaSdp(sdp,settings,{offer:true});
    for(const [other,otherName] of Object.entries(names))if(other!==codec)
      assert.throws(()=>verifyMediaSdp(sdp.replace(name+'/90000',otherName+'/90000'),settings),/codec|H264|H265|AV1|negotiate/i);
  }
});
test('4K H.264 and HDR HEVC answers cannot downgrade profile, level or packetization',()=>{
  const audio='m=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 stereo=1\r\n';
  const h264='v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H264/90000\r\na=fmtp:96 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=640034\r\na=imageattr:96 send [x=[3840:3840],y=[2160:2160],fps=[60:60]]\r\n'+audio;
  const h264Settings={...defaults,width:3840,height:2160,fps:60,codec:'h264',hdr:false};
  verifyMediaSdp(h264,h264Settings,{offer:true});
  assert.throws(()=>verifyMediaSdp(h264.replace('640034','640028'),h264Settings,{offer:true}),/profile|level/);
  assert.throws(()=>verifyMediaSdp(h264.replace('packetization-mode=1','packetization-mode=0'),h264Settings,{offer:true}),/profile|level|packetization/);
  const hevc='v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H265/90000\r\na=fmtp:96 profile-id=2;tier-flag=0;level-id=153\r\na=imageattr:96 send [x=[3840:3840],y=[2160:2160],fps=[60:60]]\r\n'+audio;
  const hevcSettings={...defaults,width:3840,height:2160,fps:60,codec:'hevc',hdr:true};
  verifyMediaSdp(hevc,hevcSettings,{offer:true});
  assert.throws(()=>verifyMediaSdp(hevc.replace('profile-id=2','profile-id=1'),hevcSettings,{offer:true}),/HEVC|Main10|profile/);
});
test('mapping profiles isolate families, migrate enabled legacy mappings, and freeze stream choices',()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  data.set('vibelight.webrtc.controller-mapping.v1',JSON.stringify({version:1,enabled:true,map:[2,1,0,3,4,5,6,7,8,9,10,11,12,13,14,15,16]}));
  const mapping=new mappingApi.ControllerMapping(storage),value=mapping.load();
  assert.equal(value.version,2);assert.equal(value.profiles.playstation.map[0],2);
  assert.ok(mappingApi.assignMapping(value,0,1,'xbox'));mapping.save(value);
  const frozen=mapping.session();assert.equal(frozen.xbox[0],1);assert.equal(frozen.playstation[0],2);
  value.profiles.xbox.map[0]=0;assert.equal(frozen.xbox[0],1);assert.ok(Object.isFrozen(frozen.xbox));
});
class Target{constructor(){this.listeners=new Map();}addEventListener(t,f){this.listeners.set(t,f);}removeEventListener(t){this.listeners.delete(t);}emit(type,extra={}){this.listeners.get(type)?.({type,preventDefault(){},...extra});}}
function pointer(){const document=new Target(),surface=new Target(),messages=[],failures=[];surface.clientWidth=100;surface.clientHeight=100;surface.videoWidth=1920;surface.videoHeight=1080;
  surface.requestPointerLock=()=>{document.pointerLockElement=surface;document.emit('pointerlockchange');};document.exitPointerLock=()=>{document.pointerLockElement=null;document.emit('pointerlockchange');};
  const input=new PointerKeyboard(document,surface,m=>messages.push(m),e=>failures.push(e));input.start();return {document,surface,messages,input,failures};}
test('first mouse click acquires capture without pressing the host, and relative movement is never resolution-scaled',()=>{
  const f=pointer();f.surface.emit('mousedown',{buttons:1});assert.equal(f.document.pointerLockElement,f.surface);
  assert.equal(f.messages.length,0);f.document.emit('mouseup',{buttons:0});f.surface.emit('mousemove',{movementX:3,movementY:-2,buttons:0});
  assert.equal(f.messages.at(-1).x,3);assert.equal(f.messages.at(-1).y,-2);
  assert.ok(f.messages.every(m=>m.type!=='pointer'||m.buttons===0));f.input.stop();
});
test('keyboard repeat reaches the host; composition sends UTF-8 once and suppresses composing key events',()=>{
  const f=pointer();f.document.pointerLockElement=f.surface;f.document.emit('pointerlockchange');
  f.document.emit('keydown',{code:'KeyA'});f.document.emit('keydown',{code:'KeyA',repeat:true});f.document.emit('keyup',{code:'KeyA'});
  assert.equal(f.messages.filter(m=>m.type==='keyboard').length,3);assert.equal(f.messages[1].repeat,true);
  f.document.emit('compositionstart');f.document.emit('keydown',{code:'KeyE',isComposing:true});f.document.emit('compositionend',{data:'Unicode \u00e7\u00e3 🎮'});
  assert.equal(f.messages.filter(m=>m.type==='text').length,1);assert.equal(f.messages.at(-1).text,'Unicode \u00e7\u00e3 🎮');f.input.stop();
});
test('keyboard works during gameplay without pointer capture while movement still requires capture',()=>{
  const f=pointer();
  f.document.emit('keydown',{code:'KeyW'});
  assert.equal(f.messages.filter(m=>m.type==='keyboard').length,1);
  f.surface.emit('mousemove',{movementX:5,movementY:5,buttons:0});
  assert.equal(f.messages.filter(m=>m.type==='pointer').length,0);
  assert.equal(f.messages.at(-1).key,87);f.input.stop();
});
test('losing capture neutralizes held input and ignores late movement, without restarting listeners',()=>{
  const f=pointer();f.document.pointerLockElement=f.surface;f.document.emit('pointerlockchange');
  f.document.emit('keydown',{code:'KeyW'});f.surface.emit('mousedown',{buttons:1});f.document.pointerLockElement=null;f.document.emit('pointerlockchange');
  assert.ok(f.messages.some(m=>m.type==='keyboard'&&m.key===87&&m.pressed===false));
  assert.ok(f.messages.some(m=>m.type==='pointer'&&m.buttons===0));const n=f.messages.length;
  f.surface.emit('mousemove',{movementX:10,buttons:0});assert.equal(f.messages.length,n);f.input.stop();assert.equal(f.document.listeners.size,0);
});
test('an H.264 offer below 4K with High and a Baseline fallback is accepted, and so is an answer that keeps only the fallback',()=>{
  const audio='m=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 stereo=1\r\n';
  const settings={...defaults,width:1920,height:1080,fps:60,codec:'h264',hdr:false};
  const offer='v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96 97\r\na=rtpmap:96 H264/90000\r\n'+
    'a=fmtp:96 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=64002a\r\n'+
    'a=rtpmap:97 H264/90000\r\na=fmtp:97 profile-level-id=42e01f;packetization-mode=1;level-asymmetry-allowed=1\r\n'+
    'a=imageattr:96 send [x=[1920:1920],y=[1080:1080],fps=[60:60]]\r\na=imageattr:97 send [x=[1920:1920],y=[1080:1080],fps=[60:60]]\r\n'+audio;
  verifyMediaSdp(offer,settings,{offer:true});
  const both=offer.replace(/a=imageattr:[^\r]*\r\n/g,'').replace('64002a','64001f');
  verifyMediaSdp(both,settings);
  const fallback='v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 97\r\na=rtpmap:97 H264/90000\r\n'+
    'a=fmtp:97 profile-level-id=42e01f;packetization-mode=1;level-asymmetry-allowed=1\r\n'+audio;
  verifyMediaSdp(fallback,settings);
  assert.throws(()=>verifyMediaSdp(offer.replace('a=imageattr:96 send','a=imageattr:98 send'),settings,{offer:true}),/video mode/);
  assert.throws(()=>verifyMediaSdp(offer.replace('a=rtpmap:97 H264','a=rtpmap:96 H264'),settings,{offer:true}),/Duplicate|negotiate/);
});
