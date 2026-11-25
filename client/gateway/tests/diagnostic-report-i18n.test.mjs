// Every row text the report can now compose (a field is left out when nothing measures it) must have a PT-BR and ES row,
// because the saved text is translated by exact lookup when the record is shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {summaryRows,detailRows} from '../src/diagnostic-report.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const context={};vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root,'ui/platform/menu-translations.js'),'utf8')+';this.table=MenuTranslations;',context);
const table=context.table;
const exact=new Set(table.map(row=>row[0]));
const patterns=table.filter(row=>row[0].includes('{0}')).map(row=>new RegExp('^'+row[0].replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\\\{\d+\\\}/g,'(.+?)')+'$'));
const covered=text=>exact.has(text)||patterns.some(pattern=>pattern.test(text));

const OPTIONAL=['fpsHost','rttVariation','clientRejects','hostProcessing','assembly','append','audioQueue','audioTarget','audioUnderruns'];
// Labels that read the same in every language need no row.
const NEUTRAL=new Set(['FPS','PC']);
test('every summary row the report can compose is translated',()=>{
  const missing=new Set();
  for(let mask=0;mask<1<<OPTIONAL.length;mask++){
    const m={fpsReceived:59.9,fpsSubmitted:59.9,fpsPresented:59.5,bitrate:26.6,presentP95:30,presentMax:40,rtt:3.4,lossPercent:0,browserDrops:5,
      hostProcessingMax:2,recoveries:0,waits:0,warnings:0,errors:0};
    OPTIONAL.forEach((name,index)=>{m[name]=mask>>index&1?1.5:null;});
    for(const [label,text] of summaryRows({stream:'1920×1080 H264 60fps',bitrate:30},m)){
      if(!exact.has(label)&&!NEUTRAL.has(label))missing.add('label '+label);
      if(!covered(text))missing.add(text);
    }
  }
  assert.deepEqual([...missing].sort(),[]);
});

test('every technical detail row the report can compose is translated',()=>{
  const f=(value,unit='x')=>({value,unit,coverage:'session'});
  const groups={Composition:{firstWindowP95:f(20),lastWindowP95:f(25),worstWindowP95:f(30),max:f(40),windowDeviation:f(2),latePercent:f(1)},
    HostRtp:{mean:f(16.7),worstWindowP95:f(30),windowDeviation:f(1.5),latePercent:f(0.4)},EncodedFrames:{mean:f(55),worstWindowP95:f(200),max:f(900)},
    Trend:{firstPresentedFps:f(50),lastPresentedFps:f(55),firstBitrateMbps:f(26),lastBitrateMbps:f(26)},Coverage:{durationMs:f(207000)},
    JavaScript:{timerDelayMaxMs:f(4)},Resources:{cpuMean:f(60),cpuMax:f(80),freeFirstMb:f(500),freeLastMb:f(520)}};
  const missing=new Set();
  for(const drop of [[],['HostRtp'],['EncodedFrames'],['HostRtp','EncodedFrames']]){
    const copy={...groups};for(const name of drop)delete copy[name];
    for(const [label,text] of detailRows(copy,{})){if(!exact.has(label)&&!NEUTRAL.has(label))missing.add('label '+label);if(!covered(text))missing.add(text);}
  }
  assert.deepEqual([...missing].sort(),[]);
});
