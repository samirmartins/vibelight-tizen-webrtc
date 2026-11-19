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
const skip=reference.available()?false:'WASM reference checkout not found';

// What the user sees in WASM 4.0.4 must exist in the WebRTC build with the same wording and translations.
const table=file=>{const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(file,'utf8')+';this.t=MenuTranslations;',context);return context.t;};

test('every WASM translation row is present with the same PT-BR and ES text',{skip},()=>{
  const wasm=table(path.join(reference.reference,'platform/menu-translations.js'));
  const mine=new Map(table(path.join(root,'ui/platform/menu-translations.js')).map(row=>[row[0],row]));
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
  const wasm=fs.readFileSync(path.join(reference.reference,'platform/interface-sounds.js'),'utf8');
  const mine=fs.readFileSync(path.join(root,'client/gateway/ui/interface-sounds.mjs'),'utf8');
  const tones=source=>[...source.matchAll(/(tick|confirm|back):\s*\{\s*frequency:\s*(\d+),\s*duration:\s*([\d.]+),\s*gain:\s*([\d.]+)\s*\}/g)].map(m=>m.slice(1).join(':'));
  assert.deepEqual(tones(mine),tones(wasm));assert.equal(tones(wasm).length,3);
  const constant=(source,name)=>new RegExp(name+'\\s*=\\s*([\\w\'.-]+)').exec(source)[1];
  assert.equal(constant(mine,'MIN_INTERVAL_MS'),constant(wasm,'MIN_INTERVAL_MS'));
  assert.equal(/KEY\s*=\s*'([^']+)'/.exec(mine)[1],/KEY\s*=\s*'([^']+)'/.exec(wasm)[1]);
});
test('the saved diagnosis screens use the WASM button labels and record shape',{skip},()=>{
  const wasm=fs.readFileSync(path.join(reference.reference,'platform/diagnostic-view.js'),'utf8');
  const mine=fs.readFileSync(path.join(root,'client/gateway/ui/statistics-history.mjs'),'utf8');
  const labels=source=>new Set([...source.matchAll(/(?:button\([^,]+,\s*|button\(\s*'[\w-]+'\s*,\s*)'([A-Z][^']+)'/g)].map(m=>m[1]));
  for(const label of ['View selected record','Compare 2 records','Clear selection','Technical details','Delete diagnosis','Previous','Next','Back','Close','Cancel','Delete'])
    assert.ok(wasm.includes("'"+label+"'")&&mine.includes("'"+label+"'"),label);
  assert.ok(labels(wasm).size>0);
});
