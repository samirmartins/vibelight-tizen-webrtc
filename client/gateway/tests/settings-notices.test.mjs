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
  for(const [name,text] of Object.entries(NOTICES))assert.ok(source.includes("'"+text+"'"),name);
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
