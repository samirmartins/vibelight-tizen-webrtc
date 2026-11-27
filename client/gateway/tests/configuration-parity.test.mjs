import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {Preferences,defaults,streamRequest} from '../src/preferences.mjs';
import {verifyMediaSdp} from '../src/media-negotiation.mjs';

function native(messages) {
  assert.ok(process.env.VIBELIGHT_PROTOCOL_PROBE,'Run through the gateway check runner');
  return execFileSync(process.env.VIBELIGHT_PROTOCOL_PROBE,[],{
    input:messages.map(m=>JSON.stringify(m)).join('\n')+'\n',encoding:'utf8',timeout:10000
  }).trim().split('\n').map(line=>JSON.parse(line));
}
const choices={...defaults,fullRange:false,playHostAudio:false,optimizeGames:true};
test('configuration defaults match the canonical toggles and migrate legacy records without rewriting',()=>{
  assert.equal(defaults.fullRange,false);assert.equal(defaults.playHostAudio,false);assert.equal(defaults.optimizeGames,true);
  const old={...defaults,width:2560,height:1440,rumble:false};
  delete old.fullRange;delete old.playHostAudio;delete old.optimizeGames;
  const store=new Preferences({getItem:()=>JSON.stringify({version:1,value:old}),setItem(){assert.fail('load cannot rewrite storage');}});
  assert.deepEqual(store.load(),{...old,fullRange:false,playHostAudio:false,optimizeGames:true});
});
test('every canonical resolution accepts 30/60 FPS and the 500 kbps bitrate floor without clamp',()=>{
  const resolutions=[[854,480],[1280,720],[1920,1080],[2560,1440],[3840,2160]];
  const messages=[];
  for(const [width,height] of resolutions)for(const fps of [30,60])for(const bitrateKbps of [500,150000]) {
    const value={...choices,width,height,fps,bitrateKbps,codec:width===3840?'hevc':'h264'};
    const request=streamRequest('7',value);
    assert.equal(request.video.width,width);assert.equal(request.video.fps,fps);assert.equal(request.video.bitrateKbps,bitrateKbps);
    messages.push(request);
  }
  const results=native(messages);
  for(let i=0;i<messages.length;i++){
    const c=results[i].moonlight;assert.ok(c,JSON.stringify(results[i]));
    assert.equal(c.width,messages[i].video.width);assert.equal(c.height,messages[i].video.height);
    assert.equal(c.fps,messages[i].video.fps);assert.equal(c.bitrate,messages[i].video.bitrateKbps);
    assert.equal(c.clientRefreshRateX100,messages[i].video.fps*100);
  }
});
test('color, PC audio and SOPS reach real Moonlight configuration and launch/resume query builders',()=>{
  const messages=[];
  for(const fullRange of [false,true])for(const playHostAudio of [false,true])for(const optimizeGames of [false,true]) {
    const request=streamRequest('7',{...choices,fullRange,playHostAudio,optimizeGames});
    assert.equal(request.video.fullRange,fullRange);assert.equal(request.audio.playHostAudio,playHostAudio);assert.equal(request.optimizeGames,optimizeGames);
    messages.push(request,{...request,type:'switch-session'});
  }
  const results=native(messages);
  for(let i=0;i<messages.length;i++){
    const r=results[i],m=messages[i];assert.ok(r.moonlight,JSON.stringify(r));
    assert.equal(r.moonlight.colorRange,m.video.fullRange?1:0);
    {
      const q=r.hostQuery;assert.equal(q.sops,m.optimizeGames?'1':'0');
      assert.equal(q.localAudioPlayMode,m.audio.playHostAudio?'1':'0');assert.equal(q.mode,'1920x1080x60');
    }
  }
});
test('the actual parser keeps old clients defaults and rejects malformed or misplaced new options',()=>{
  const base={version:1,type:'start-session',appId:'7',video:{width:1920,height:1080,fps:60,codec:'h264',bitrateKbps:30000,hdr:false},audio:{channels:2}};
  const legacy=native([base])[0];assert.ok(legacy.moonlight);
  assert.equal(legacy.moonlight.colorRange,0);assert.equal(legacy.hostQuery.sops,'1');assert.equal(legacy.hostQuery.localAudioPlayMode,'0');
  const invalid=[];
  for(const value of [0,1,'true',null,[]]) {
    invalid.push({...base,optimizeGames:value},{...base,video:{...base.video,fullRange:value}},{...base,audio:{...base.audio,playHostAudio:value}});
  }
  invalid.push({...base,fullRange:true},{...base,video:{...base.video,playHostAudio:true}},{...base,audio:{...base.audio,optimizeGames:true}});
  for(const result of native(invalid))assert.ok(result.error,'Invalid option was accepted');
});
test('new toggles persist exactly and unimplemented options still cannot be silently dropped',()=>{
  let record=null;const store=new Preferences({getItem:()=>record,setItem:(_,value)=>{record=value;}});
  const value={...choices,width:854,height:480,fps:30,bitrateKbps:500,fullRange:true,playHostAudio:true,optimizeGames:false};
  store.save(value);assert.deepEqual(store.load(),value);
  for(const extra of ['framePacing','audioJitterMs'])assert.throws(()=>streamRequest('7',{...value,[extra]:true}));
  for(const fps of [0,29,45,120,60.5])assert.throws(()=>streamRequest('7',{...value,fps}));
  for(const bitrateKbps of [499,500.5,200001])assert.throws(()=>streamRequest('7',{...value,bitrateKbps}));
});
test('480p30 SDP must describe the selected mode and cannot downgrade the frame rate',()=>{
  const settings={...choices,codec:'h264',width:854,height:480,fps:30,bitrateKbps:500};
  const sdp='v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H264/90000\r\na=imageattr:96 send [x=[854:854],y=[480:480],fps=[30:30]]\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 stereo=1\r\n';
  verifyMediaSdp(sdp,settings,{offer:true});assert.throws(()=>verifyMediaSdp(sdp.replace('fps=[30:30]','fps=[60:60]'),settings,{offer:true}));
});
test('stereo SDP packetization cannot claim a cadence slower than the requested 10 ms',()=>{
  const settings={...choices,codec:'h264',audioChannels:2};
  const audio='m=audio 9 UDP/TLS/RTP/SAVPF 111\r\n';
  const base='v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H264/90000\r\na=imageattr:96 send [x=[1920:1920],y=[1080:1080],fps=[60:60]]\r\n'+audio+'a=rtpmap:111 opus/48000/2\r\na=fmtp:111 stereo=1\r\n';
  verifyMediaSdp(base,settings,{offer:true});
  verifyMediaSdp(base.replace(audio,audio+'a=ptime:10\r\n'),settings,{offer:true});
  assert.throws(()=>verifyMediaSdp(base.replace(audio,audio+'a=ptime:20\r\n'),settings,{offer:true}),/packetization/);
  assert.throws(()=>verifyMediaSdp(base.replace(audio,audio+'a=ptime:10\r\na=ptime:20\r\n'),settings,{offer:true}),/Duplicate/);
  assert.throws(()=>verifyMediaSdp(base.replace(audio,audio+'a=maxptime:5\r\n'),settings,{offer:true}),/maxptime/);
  verifyMediaSdp(base.replace(audio,audio+'a=maxptime:20\r\n'),settings,{offer:true});
});
test('a measured display cadence reaches Moonlight while absent measurement keeps the FPS fallback',()=>{
  const measured=streamRequest('7',{...choices,refreshRateX100:5994});
  assert.equal(measured.video.refreshRateX100,5994);
  const legacy=streamRequest('7',choices);
  assert.equal(legacy.video.refreshRateX100,undefined);
  const results=native([measured,legacy]);
  assert.equal(results[0].moonlight.clientRefreshRateX100,5994);
  assert.equal(results[1].moonlight.clientRefreshRateX100,choices.fps*100);
  for(const invalid of [1999,24001,5994.5,'5994',null]){
    assert.throws(()=>streamRequest('7',{...choices,refreshRateX100:invalid}),/Invalid stream request/);
  }
});
