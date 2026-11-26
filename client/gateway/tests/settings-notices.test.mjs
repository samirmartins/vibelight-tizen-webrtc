// Settings warnings: the texts are the release's and each warns once until its value is back to normal.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {NOTICES,createSettingsNotices} from '../src/settings-notices.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';

test('every text is the one the release shows',{skip},()=>{
  const source=reference.current.read('platform/index.js');
  // experimental1440 is WebRTC's own notice (Samsung does not list 1440p for WebRTC game streaming).
  for(const [name,text] of Object.entries(NOTICES))if(name!=='experimental1440')assert.ok(source.includes("'"+text+"'"),name);
});

test('each warning shows once and returns after its value was back to normal',()=>{
  const shown=[];
  const notices=createSettingsNotices({say:(message,long)=>shown.push([message,long])});
  notices.bitrate(100);notices.bitrate(101);notices.bitrate(150);
  assert.deepEqual(shown,[[NOTICES.bitrate,true]]);
  notices.bitrate(100);notices.bitrate(101);assert.equal(shown.length,2);
  shown.length=0;
  notices.audio('Stereo');notices.audio('51Surround');notices.audio('71Surround');assert.equal(shown.length,1);
  notices.audio('Stereo');notices.audio('71Surround');assert.equal(shown.length,2);
  shown.length=0;
  notices.codec('HEVC');notices.codec('AV1');notices.codec('AV1');assert.equal(shown.length,1);
  notices.codec('H264');notices.codec('AV1');assert.equal(shown.length,2);
  shown.length=0;
  notices.resolutionFramerate({width:3840,height:2160,fps:60});assert.equal(shown.length,0,'60 FPS is not above 60');
  notices.resolutionFramerate({width:3840,height:2160,fps:120});assert.equal(shown.length,1);
  notices.resolutionFramerate({width:3840,height:2160,fps:120});assert.equal(shown.length,1);
  notices.resolutionFramerate({width:1920,height:1080,fps:60});notices.resolutionFramerate({width:3840,height:2160,fps:120});assert.equal(shown.length,2);
  shown.length=0;notices.refuse('x');assert.deepEqual(shown,[['x',false]]);
});

// WebRTC: Samsung lists 720p, 1080p and 4K for WebRTC game streaming, not 1440p (user decision 26/11/2026: keep it, marked).
test('choosing 1440p says once that it is experimental, again only after leaving it',()=>{
  const shown=[],notices=createSettingsNotices({say:(message,long)=>shown.push([message,long])});
  assert.equal(NOTICES.experimental1440,'Experimental: Samsung does not list 1440p for WebRTC. If the picture fails, choose 1080p.');
  notices.resolution({width:1920,height:1080});assert.equal(shown.length,0);
  notices.resolution({width:2560,height:1440});assert.deepEqual(shown,[[NOTICES.experimental1440,true]]);
  notices.resolution({width:2560,height:1440});assert.equal(shown.length,1,'a frame rate change at 1440p is silent');
  notices.resolution({width:3840,height:2160});notices.resolution({width:2560,height:1440});assert.equal(shown.length,2);
});
