import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {DiagnosticHistory} from '../src/diagnostic-history.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');

// The saved-report format and the compare table are the WASM 4.0.4 ones. The reference script
// itself is the oracle (read-only checkout); without it these cases are skipped, never passed.
const skip=reference.base.available()?false:'WASM reference checkout not found';
const wasm=()=>reference.base.load('platform/diagnostic-history.js',{localStorage:null},['DiagnosticHistory']).DiagnosticHistory;
const storage=()=>{const map=new Map();return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k),map};};
const record=(id,metrics={})=>({version:2,id,createdAt:1000+Number(id.length),durationMs:60000,recordedMs:59000,nativeMs:59000,game:'G',title:'t',
  config:{stream:'1920×1080 H264 60fps'},metrics,device:'TV',rows:[['FPS','a']],details:[],finding:'Stopped',peak:'',foot:''});

test('storage keys, compare fields and limits match the reference',{skip},()=>{
  const ref=wasm();
  assert.equal(DiagnosticHistory.key,ref.key);assert.equal(DiagnosticHistory.legacyKey,ref.legacyKey);
  assert.deepEqual(JSON.parse(JSON.stringify(DiagnosticHistory.fields)),JSON.parse(JSON.stringify(ref.fields)));
});
test('save, list, remove and compare behave like the reference',{skip},()=>{
  const mine=storage(),theirs=storage(),a=DiagnosticHistory.create(mine),b=wasm().create(theirs);
  const first=record('a',{fpsPresented:55,browserDrops:30,rtt:3}),second=record('bb',{fpsPresented:59,browserDrops:5,rtt:null});
  for(const item of [first,second]){assert.deepEqual(JSON.parse(JSON.stringify(a.save(item))),JSON.parse(JSON.stringify(b.save(item))));}
  assert.equal(mine.map.get(DiagnosticHistory.key),theirs.map.get(DiagnosticHistory.key));
  assert.deepEqual(JSON.parse(JSON.stringify(DiagnosticHistory.compare(first,second))),JSON.parse(JSON.stringify(wasm().compare(first,second))));
  assert.deepEqual(JSON.parse(JSON.stringify(a.remove('a'))),JSON.parse(JSON.stringify(b.remove('a'))));
  assert.equal(DiagnosticHistory.valid({...first,version:3}),false);
});
test('only ten records are kept and an invalid record is refused',()=>{
  const s=storage(),history=DiagnosticHistory.create(s);
  for(let i=0;i<12;i++)history.save(record('r'+'x'.repeat(i)));
  assert.equal(history.list().records.length,10);
  assert.equal(history.save({...record('bad'),rows:'no'}).ok,false);
});
