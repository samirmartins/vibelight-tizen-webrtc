import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const skip=reference.base.available()?false:'WASM reference checkout not found';

// What the user sees in WASM 4.0.4 must exist in the WebRTC build with the same wording and translations.
const table=source=>{const context={};vm.createContext(context);vm.runInContext(source+';this.t=MenuTranslations;',context);return context.t;};

test('every WASM translation row is present with the same PT-BR and ES text',{skip},()=>{
  const wasm=table(reference.base.read('platform/menu-translations.js'));
  const mine=new Map(table(fs.readFileSync(path.join(root,'ui/platform/menu-translations.js'),'utf8')).map(row=>[row[0],row]));
  const missing=[],different=[];
  for(const row of wasm){
    const own=mine.get(row[0]);
    if(!own){missing.push(row[0]);continue;}
    if(own[1]!==row[1]||own[2]!==row[2])different.push(row[0]);
  }
  assert.deepEqual(missing,[]);
  assert.deepEqual(different,[]);
});
test('interface tones, rate limit and storage key are the WASM ones',{skip},()=>{
  const wasm=reference.base.read('platform/interface-sounds.js');
  const mine=fs.readFileSync(path.join(root,'client/gateway/ui/interface-sounds.mjs'),'utf8');
  const tones=source=>[...source.matchAll(/(tick|confirm|back):\s*\{\s*frequency:\s*(\d+),\s*duration:\s*([\d.]+),\s*gain:\s*([\d.]+)\s*\}/g)].map(m=>m.slice(1).join(':'));
  assert.deepEqual(tones(mine),tones(wasm));assert.equal(tones(wasm).length,3);
  const constant=(source,name)=>new RegExp(name+'\\s*=\\s*([\\w\'.-]+)').exec(source)[1];
  assert.equal(constant(mine,'MIN_INTERVAL_MS'),constant(wasm,'MIN_INTERVAL_MS'));
  assert.equal(/KEY\s*=\s*'([^']+)'/.exec(mine)[1],/KEY\s*=\s*'([^']+)'/.exec(wasm)[1]);
});
test('the saved diagnosis screens use the WASM button labels and record shape',{skip},()=>{
  const wasm=reference.base.read('platform/diagnostic-view.js');
  const mine=fs.readFileSync(path.join(root,'client/gateway/ui/statistics-history.mjs'),'utf8');
  const labels=source=>new Set([...source.matchAll(/(?:button\([^,]+,\s*|button\(\s*'[\w-]+'\s*,\s*)'([A-Z][^']+)'/g)].map(m=>m[1]));
  for(const label of ['View selected record','Compare 2 records','Clear selection','Technical details','Delete diagnosis','Previous','Next','Back','Close','Cancel','Delete'])
    assert.ok(wasm.includes("'"+label+"'")&&mine.includes("'"+label+"'"),label);
  assert.ok(labels(wasm).size>0);
});

// WASM 4.0.7 wording: every release row must exist here with the same PT-BR and ES text, and no
// user-visible WebRTC string may keep a 4.0.4 wording that the release replaced.
const releaseSkip=reference.current.available()?false:'WASM reference repository not available';
test('every WASM 4.0.7 translation row is present with the same PT-BR and ES text',{skip:releaseSkip},()=>{
  const wasm=table(reference.current.read('platform/menu-translations.js'));
  const mine=new Map(table(fs.readFileSync(path.join(root,'ui/platform/menu-translations.js'),'utf8')).map(row=>[row[0],row]));
  const missing=[],different=[];
  for(const row of wasm){
    const own=mine.get(row[0]);
    if(!own){missing.push(row[0]);continue;}
    if(own[1]!==row[1]||own[2]!==row[2])different.push(row[0]);
  }
  assert.deepEqual(missing,[]);
  assert.deepEqual(different,[]);
});
test('no WebRTC text keeps a 4.0.4 wording that WASM 4.0.7 replaced',{skip:releaseSkip},()=>{
  const current=new Set(table(reference.current.read('platform/menu-translations.js')).map(row=>row[0]));
  const removed=table(reference.base.read('platform/menu-translations.js')).map(row=>row[0]).filter(key=>!current.has(key));
  const files=['ui/index.html',...fs.readdirSync(path.join(root,'client/gateway/ui')).filter(name=>name.endsWith('.mjs')).map(name=>'client/gateway/ui/'+name),
    ...fs.readdirSync(path.join(root,'client/gateway/src')).filter(name=>name.endsWith('.mjs')).map(name=>'client/gateway/src/'+name)];
  const stale=[];
  for(const file of files){
    const text=fs.readFileSync(path.join(root,file),'utf8');
    for(const key of removed)if(text.includes(key))stale.push(`${file}: ${key}`);
  }
  assert.deepEqual(stale,[]);
});
