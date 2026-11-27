// The PC's encode time per frame (0.1.2): the gateway sends host-stats every 2 s while streaming, the TV keeps them in
// the session record and the diagnosis shows the "PC" row (processing mean/max), as WASM does.
import test from 'node:test';
import assert from 'node:assert/strict';
import {validHostStats} from '../src/media-facts.mjs';
import {SessionController} from '../src/session-controller.mjs';
import {WebRtcDiagnosticsSampler} from '../src/diagnostics-sampler.mjs';
import {GameDiagnostics} from '../ui/statistics-view.mjs';
import {reportFromRecord} from '../src/diagnostic-report.mjs';
import {defaults} from '../src/preferences.mjs';

const good={version:1,type:'host-stats',frames:120,processingMeanMs:7.3,processingMaxMs:12};
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};

test('only a well formed host-stats message is accepted',()=>{
  assert.equal(validHostStats(good),true);
  for(const bad of [null,{},{...good,extra:1},{...good,version:2},{...good,type:'media-facts'},{...good,frames:0},
    {...good,frames:1.5},{...good,frames:200001},{...good,processingMeanMs:-1},{...good,processingMeanMs:Infinity},
    {...good,processingMaxMs:1001},{...good,processingMaxMs:5},{...good,processingMeanMs:'7'}])
    assert.equal(validHostStats(bad),false,JSON.stringify(bad));
});

test('the session passes host stats on while streaming and ignores malformed ones',async()=>{
  let listener;const seen=[];
  const gateway={ready:true,subscribe(fn){listener=fn;return()=>{};},start:async()=>{},disconnectStream:async()=>{},close(){}};
  const media={prepare(){},close(){},offer:async()=>{}},input={prepare(){},start(){},stop(){},waitForNeutral(){}};
  const clock={setTimeout(){return 1;},clearTimeout(){}};
  const controller=new SessionController(gateway,media,input,()=>{},clock,{start(){},stop(){},rateX100:()=>6000});
  controller.onHostStats=message=>seen.push(message);
  await controller.start('7',{...defaults});
  listener({type:'session-status',state:'streaming',sessionId:1});await flush();
  listener({...good,frames:0});listener(good);await flush();
  assert.deepEqual(seen,[good]);
  controller.dispose();
});

test('the sampler keeps a frame-weighted mean and the largest maximum while recording',()=>{
  const clock={setTimeout(){return 1;},clearTimeout(){},performance:{now:()=>0}};
  const sampler=new WebRtcDiagnosticsSampler({clock,getStats:()=>new Map()});
  sampler.noteHost(good);
  sampler.start();
  sampler.noteHost(good);sampler.noteHost({...good,frames:60,processingMeanMs:10,processingMaxMs:20});
  const host=sampler.stop().groups.Host;
  assert.equal(host.processingMeanMs.value,(7.3*120+10*60)/180);
  assert.equal(host.processingMaxMs.value,20);
  assert.equal(host.processingMeanMs.unit,'ms');
  const idle=new WebRtcDiagnosticsSampler({clock,getStats:()=>new Map()});idle.start();
  assert.equal(idle.stop().groups.Host.processingMeanMs.value,null,'no host stats, no value');
});

test('in game the record gets host stats through the diagnostics',()=>{
  const noted=[];
  const view={isVisible(){return false;},hide(){},destroy(){},show(){},render(){}};
  const game=new GameDiagnostics({document:{},storage:{getItem:()=>null,setItem(){}},clock:{now:()=>0,setTimeout(){return 1;},clearTimeout(){}},
    scope:{},view,samplerFactory:()=>({start(){},stop(){return {groups:{},notes:[]};},snapshot(){return null;},noteHost:m=>noted.push(m)})});
  game.bind({appId:'7',title:'Game',settings:{...defaults}});
  game.noteHost(good);
  assert.deepEqual(noted,[good]);
});

test('the diagnosis shows the PC row from the host stats',()=>{
  const f=(value,unit='ms')=>({value,unit,coverage:'session'});
  const record={id:'0123456789abcdef0123456789abcdef',savedAt:1,
    context:{version:'0.1.2',build:'abcdef123456',variant:'GameMode',appId:'1',title:'G',durationMs:60000,recordedMs:60000,
      settings:{width:1920,height:1080,fps:60,codec:'hevc',hdr:false,audioChannels:2,bitrateKbps:30000}},
    groups:{Host:{processingMeanMs:f(7.333),processingMaxMs:f(12)},Coverage:{durationMs:f(60000)}}};
  const rows=reportFromRecord(record,{tv:'TV',tizen:'9.0'}).rows;
  assert.deepEqual(rows.find(row=>row[0]==='PC'),['PC','processing mean/max 7.3/12.0 ms']);
});
