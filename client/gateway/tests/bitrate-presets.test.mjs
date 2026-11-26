// The default bitrate that follows a resolution and frame rate choice is the one WASM 4.0.7 applies, apart from the WebRTC
// exceptions below.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {presetBitrate} from '../src/bitrate-presets.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';

// Runs standardBitratePresets() from the release's index.js with just enough stubs to read what it asks for.
function releasePreset(resolution,frameRate){
  const source=reference.current.read('platform/index.js');
  const start=source.indexOf('function standardBitratePresets()');
  const end=source.indexOf('\n}\n',start)+3;
  let applied=null;
  const slider={MaterialSlider:{change:value=>{applied=Number(value);}}};
  const $=selector=>selector==='#bitrateSlider'?{0:slider}:{data:()=>selector==='#selectResolution'?resolution:frameRate};
  const context=vm.createContext({$,console:{log(){}},saveBitrate(){}});
  vm.runInContext(source.slice(start,end)+';standardBitratePresets();',context);
  return applied;
}

// WebRTC exception (user decision 26/11/2026): Samsung documents about 50 Mbps for WebRTC game streaming, so 1440p and 4K
// at the offered 30/60 FPS start lower than in WASM. Everything else is the release table.
const WEBRTC={'2560:1440@30':30,'2560:1440@60':40,'3840:2160@30':40,'3840:2160@60':50};

test('every resolution and frame rate gets the release default bitrate, apart from the WebRTC exceptions',{skip},()=>{
  const resolutions=['854:480','1280:720','1920:1080','2560:1440','3840:2160','640:360'];
  for(const resolution of resolutions)for(const frameRate of [30,60,90,120,144,24]){
    const key=`${resolution}@${frameRate}`;
    assert.equal(presetBitrate(resolution,frameRate),WEBRTC[key]??releasePreset(resolution,frameRate),key);
  }
});

test('the documented 30 and 60 FPS defaults are in Mbps and stay within Samsung\'s WebRTC ceiling',()=>{
  const table={'854:480':[4,6],'1280:720':[10,15],'1920:1080':[20,30],'2560:1440':[30,40],'3840:2160':[40,50]};
  for(const [resolution,[low,high]] of Object.entries(table)){
    assert.equal(presetBitrate(resolution,30),low,resolution+'@30');
    assert.equal(presetBitrate(resolution,60),high,resolution+'@60');
  }
});
