// Local suggestions on saved diagnoses: rules, thresholds and wording must match WASM 4.0.7.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {DiagnosticHistory} from '../src/diagnostic-history.mjs';
import {DiagnosticHints} from '../src/diagnostic-hints.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';
const plain=value=>JSON.parse(JSON.stringify(value));
function wasm(){
  return reference.current.loadAll(['platform/diagnostic-history.js','platform/diagnostic-hints.js'],{localStorage:null},['DiagnosticHistory','DiagnosticHints']);
}
const record=(id,metrics={},extra={})=>({version:2,id,createdAt:1000,durationMs:300000,recordedMs:300000,nativeMs:300000,game:'G',title:'t',
  config:{stream:'1920×1080 H264 60fps',bitrate:30},metrics,device:'TV',rows:[],details:[],finding:'',peak:'',foot:'',...extra});

test('metric reads one value in the units of the comparison table, like the release',{skip},()=>{
  const ref=wasm().DiagnosticHistory;
  const sample=record('a',{lossPercent:1.2,audioUnderruns:6,audioOverruns:3,clientRejects:10,browserDrops:30,rtt:5,fpsHost:60,hostProcessing:12});
  for(const key of ['lossPercent','audioUnderruns','audioOverruns','clientRejects','browserDrops','rtt','fpsHost','hostProcessing','nope'])
    assert.equal(DiagnosticHistory.metric(sample,key),ref.metric(sample,key),key);
  assert.equal(DiagnosticHistory.metric(null,'rtt'),ref.metric(null,'rtt'));
  assert.equal(DiagnosticHistory.metric({...sample,legacy:true},'rtt'),ref.metric({...sample,legacy:true},'rtt'));
});

test('thresholds and the recording length gate are the release ones',{skip},()=>{
  const ref=wasm().DiagnosticHints;
  assert.deepEqual(plain(DiagnosticHints.THRESHOLDS),plain(ref.THRESHOLDS));
});

test('every rule, limit and combination gives the release answer',{skip},()=>{
  const ref=wasm().DiagnosticHints;
  const T=ref.THRESHOLDS;
  const values={lossPercent:[undefined,null,0,T.lossPercent-0.01,T.lossPercent,3.14159],
    rttVariation:[undefined,T.rttVariation-0.1,T.rttVariation,45],
    audioUnderruns:[undefined,0,3,5],audioOverruns:[undefined,0,1],
    clientRejects:[undefined,4,5],browserDrops:[undefined,0,2],
    hostProcessing:[undefined,5,9.9,10,20],fpsHost:[undefined,0,30,60]};
  const keys=Object.keys(values);let count=0;
  // Walk one metric at a time against a quiet baseline, then every pair.
  const make=pick=>{const metrics={};keys.forEach((key,index)=>{const value=pick[index];if(value!==undefined)metrics[key]=value;});return metrics;};
  const quiet=keys.map(key=>values[key][1]);
  const cases=[];
  keys.forEach((key,column)=>values[key].forEach(value=>{const pick=quiet.slice();pick[column]=value;cases.push(pick);}));
  keys.forEach((a,i)=>keys.forEach((b,j)=>{if(j<=i)return;for(const x of values[a])for(const y of values[b]){const pick=quiet.slice();pick[i]=x;pick[j]=y;cases.push(pick);}}));
  for(const pick of cases)for(const recordedMs of [T.minRecordedMs-1,T.minRecordedMs,300000]){
    const sample=record('a',make(pick),{recordedMs});
    assert.deepEqual(DiagnosticHints.forRecord(sample),plain(ref.forRecord(sample)),JSON.stringify([pick,recordedMs]));count++;
  }
  assert.ok(count>1000);
  for(const bad of [null,undefined,{},{...record('a'),version:1},{...record('a'),legacy:true},{...record('a'),metrics:null},{...record('a'),recordedMs:'x'}])
    assert.deepEqual(DiagnosticHints.forRecord(bad),plain(ref.forRecord(bad)),JSON.stringify(bad));
});

test('the comparison suggests a lower bitrate only when gaps clearly belong to the higher one, like the release',{skip},()=>{
  const ref=wasm().DiagnosticHints,T=ref.THRESHOLDS;
  const make=(id,bitrate,loss,extra={})=>record(id,loss===undefined?{}:{lossPercent:loss},{config:{stream:'x',bitrate},...extra});
  const cases=[
    [make('a',50,3),make('b',25,0.1)],[make('a',25,0.1),make('b',50,3)],[make('a',50,3),make('b',25,2)],
    [make('a',50,T.lossPercent-0.01),make('b',25,0)],[make('a',50,3),make('b',50,0)],[make('a',50,3),make('b',25,undefined)],
    [make('a',50,3,{game:'X'}),make('b',25,0,{game:'Y'})],[make('a',50,3,{game:''}),make('b',25,0,{game:''})],
    [make('a',50,3,{config:null}),make('b',25,0)],[make('a',50.25,3),make('b',25.5,0.2)],
    [make('a',50,3,{recordedMs:1000}),make('b',25,0)]];
  for(const [a,b] of cases)assert.deepEqual(DiagnosticHints.forComparison(a,b),plain(ref.forComparison(a,b)),JSON.stringify([a.config,b.config,a.metrics,b.metrics]));
});
