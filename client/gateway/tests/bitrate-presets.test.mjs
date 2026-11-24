// The default bitrate that follows a resolution and frame rate choice must be the one WASM 4.0.7 applies.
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

test('every resolution and frame rate gets the release default bitrate',{skip},()=>{
  const resolutions=['854:480','1280:720','1920:1080','2560:1440','3840:2160','640:360'];
  for(const resolution of resolutions)for(const frameRate of [30,60,90,120,144,24])
    assert.equal(presetBitrate(resolution,frameRate),releasePreset(resolution,frameRate),`${resolution}@${frameRate}`);
});

test('the documented 30 and 60 FPS defaults are in Mbps',()=>{
  const table={'854:480':[4,6],'1280:720':[10,15],'1920:1080':[20,30],'2560:1440':[40,50],'3840:2160':[60,80]};
  for(const [resolution,[low,high]] of Object.entries(table)){
    assert.equal(presetBitrate(resolution,30),low,resolution+'@30');
    assert.equal(presetBitrate(resolution,60),high,resolution+'@60');
  }
});
