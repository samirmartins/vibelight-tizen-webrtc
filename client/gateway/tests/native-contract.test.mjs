import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {defaults,streamRequest} from '../src/preferences.mjs';

const probe=process.env.VIBELIGHT_PROTOCOL_PROBE;
function native(messages) {
  assert.ok(probe,'Run through tools/run_gateway_checks.py to compile the actual C++ parser first');
  const output=execFileSync(probe,[],{input:messages.map(m=>JSON.stringify(m)).join('\n')+'\n',encoding:'utf8',timeout:10000});
  return output.trim().split('\n').map(line=>JSON.parse(line));
}
test('JS stream requests reach the actual C++ settings with exact values',()=>{
  const settings=[defaults,{...defaults,width:2560,height:1440,codec:'hevc',bitrateKbps:150000,audioChannels:8},
    {...defaults,width:3840,height:2160,codec:'hevc',hdr:true,audioChannels:6}];
  const messages=settings.map(s=>streamRequest('7',s)),responses=native(messages);
  for(let i=0;i<messages.length;i++){
    assert.equal(responses[i].appId,'7');assert.deepEqual(responses[i].video,messages[i].video);
    assert.equal(responses[i].audio.channels,messages[i].audio.channels);
  }
});
test('actual parser refuses incompatible protocol and unknown configuration',()=>{
  const base=streamRequest('7',defaults),wrongVersion={...base,version:2};
  const ignored={...base,video:{...base.video,framePacing:true}};
  const fractional={...base,video:{...base.video,fps:60.25}};
  const results=native([wrongVersion,ignored,fractional]);
  assert.equal(results[0].error,'unsupported-version');assert.ok(results[1].error);assert.ok(results[2].error);
});
test('actual protocol preserves disconnect versus closing the host game',()=>{
  const results=native([{version:1,type:'stop-session'},{version:1,type:'stop-host-session'}]);
  assert.deepEqual(results,[{type:'stop-session'},{type:'stop-host-session'}]);
});
test('large protocol versions cannot wrap into version one in the C++ parser',()=>{
  const results=native([4294967297,-4294967295,18446744073709550000]
    .map(version=>({version,type:'stop-session'})));
  for(const result of results)assert.equal(result.error,'unsupported-version');
});
test('resume-only recovery reaches the real parser with unchanged media settings and rejects ignored options',()=>{
  const settings={...defaults,width:3840,height:2160,codec:'hevc',hdr:true,audioChannels:6,refreshRateX100:5994};
  const request={...streamRequest('7',settings),type:'resume-session'};
  const [result,invalid]=native([request,{...request,video:{...request.video,framePacing:true}}]);
  assert.equal(result.requestType,'resume-session');assert.equal(result.appId,'7');
  assert.deepEqual(result.video,request.video);assert.equal(result.audio.channels,6);
  assert.equal(result.moonlight.clientRefreshRateX100,5994);assert.ok(invalid.error);
});
