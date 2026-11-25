import test from 'node:test';
import assert from 'node:assert/strict';
import {reportFromRecord,liveSummary,streamText,FOOT} from '../src/diagnostic-report.mjs';
import {DiagnosticHistory} from '../src/diagnostic-history.mjs';

const f=(value,unit='x',coverage='session')=>({value,unit,coverage});
const groups={
  Video:{receivedFps:f(59.9),decodedFps:f(59.55),presentedFps:f(53.03),droppedFrames:f(1336),freezes:f(0)},
  Network:{bitrateMbps:f(26.65),lossPercent:f(0),rttMs:f(3.41),pliCount:f(2)},
  Audio:{bufferMs:f(46.5)},
  Composition:{worstWindowP95:f(33.5),max:f(120.25),firstWindowP95:f(20),lastWindowP95:f(25),windowDeviation:f(2.1),latePercent:f(3.2),missedCallbacks:f(4)},
  HostRtp:{mean:f(16.7),worstWindowP95:f(30),windowDeviation:f(1.5),latePercent:f(0.4)},
  EncodedFrames:{mean:f(55.2),worstWindowP95:f(200),max:f(900)},
  Trend:{firstPresentedFps:f(50.48),lastPresentedFps:f(55.6),firstBitrateMbps:f(26.41),lastBitrateMbps:f(26.04)},
  Coverage:{durationMs:f(207000,'ms')},JavaScript:{timerDelayMaxMs:f(4.7,'ms')},
};
const record={id:'0123456789abcdef0123456789abcdef',savedAt:1763581377000,
  context:{version:'0.1.0',build:'ade8212d6202',variant:'Normal',appId:'1',title:'Spider-Man 2',durationMs:268000,recordedMs:207000,
    settings:{width:1920,height:1080,fps:60,codec:'h264',hdr:false,audioChannels:2,bitrateKbps:30000,rumble:true}},groups};

test('the report has the WASM rows, in the WASM order and wording',()=>{
  const report=reportFromRecord(record,{tv:'Neo QLED',tizen:'9.0'});
  assert.deepEqual(report.rows.map(row=>row[0]),['Transmission','FPS','Smoothness','Network','Frames','PC','TV work','Audio','Events']);
  assert.deepEqual(report.rows[0],['Transmission','1920×1080 H264 60fps · 30.0/26.6 Mbps cfg/rx']);
  assert.deepEqual(report.rows[1],['FPS','PC/Rx/Player/Browser 59.9/59.9/59.5/53.0']);
  assert.deepEqual(report.rows[2],['Smoothness','Browser interval p95/max (recorded) 33.5/120.3 ms']);
  assert.deepEqual(report.rows[3],['Network','RTT 3.4 ms · variation -- ms']);
  assert.deepEqual(report.rows[4],['Frames','gaps 0.00% · reject -- · browser drop 1336']);
  assert.deepEqual(report.rows[5],['PC','processing mean/max --/-- ms']);
  assert.deepEqual(report.rows[6],['TV work','assembly -- ms · submit -- ms']);
  assert.deepEqual(report.rows[7],['Audio','buffer/target 46.5/-- ms · U/O --/--']);
  assert.deepEqual(report.rows[8],['Events','recover 2 · waits 0 · warnings 0 · errors 0']);
});
test('technical details, finding and footnote follow the WASM screens',()=>{
  const report=reportFromRecord(record,{tv:'Neo QLED',tizen:'9.0'});
  assert.deepEqual(report.details.map(row=>row[0]),['Clock*','Host cadence','Player cadence','Frame load','TV work','TV / JS','Observations','Trend']);
  assert.equal(report.details[7][1],'Browser FPS start→end 50.5→55.6 · bitrate 26.4→26.0 Mbps');
  assert.match(report.details[1][1],/^mean 16\.7 · worst window p95 30\.0 ms · window deviation mean 1\.5 ms · late 0\.4%$/);
  assert.equal(report.finding,'Stopped');assert.equal(report.foot,FOOT);assert.equal(report.peak,'');
  assert.equal(report.device,'Neo QLED · Tizen 9.0 · build ade8212d6202');
});
test('a value without a WebRTC source stays "--", never zero',()=>{
  const report=reportFromRecord({...record,groups:{Video:{},Network:{}}});
  assert.equal(report.rows[1][1],'PC/Rx/Player/Browser --/--/--/--');
  assert.equal(report.rows[4][1],'gaps --% · reject -- · browser drop --');
  assert.equal(report.metrics.fpsPresented,null);assert.equal(report.metrics.browserDrops,null);
});
test('the saved report is a valid WASM history record with the WASM compare fields',()=>{
  const report=reportFromRecord(record,{tv:'Neo QLED',tizen:'9.0'});
  assert.equal(DiagnosticHistory.valid(report),true);
  assert.equal(report.config.stream,'1920×1080 H264 60fps');assert.equal(report.config.bitrate,30);
  assert.equal(report.recordedMs,207000);assert.equal(report.durationMs,268000);
  const other=reportFromRecord({...record,id:'f'.repeat(32)},{});
  assert.equal(DiagnosticHistory.compare(report,other).length,DiagnosticHistory.fields.length);
});
test('the in-game panel shows the same nine rows from the latest window',()=>{
  const rows=liveSummary({groups,live:{receivedFps:60,decodedFps:60.03,presentedFps:55.6,bitrateMbps:26.04,rttMs:4,lossPercent:0}},
    {width:1920,height:1080,fps:60,codec:'hevc',hdr:true,bitrateKbps:30000});
  assert.equal(rows.length,9);
  assert.equal(rows[0][1],'1920×1080 HEVC10 60fps · 30.0/26.0 Mbps cfg/rx');
  assert.equal(rows[1][1],'PC/Rx/Player/Browser 59.9/60.0/60.0/55.6');
  assert.equal(streamText({}),'');
});

test('the media facts line reaches the saved diagnosis as one extra technical row, and a record without it is unchanged',()=>{
  const facts='Chromium 120 · Tizen 9.0 · playout hint video yes, audio yes · extension negotiated yes · gateway sent it yes · network priority marked';
  const withFacts=reportFromRecord({...record,context:{...record.context,facts}},{tv:'Neo QLED',tizen:'9.0'});
  assert.equal(withFacts.config.facts,facts);
  assert.deepEqual(withFacts.details.at(-1),['Playout and engine',facts]);
  assert.deepEqual(withFacts.details.slice(0,-1).map(row=>row[0]),['Clock*','Host cadence','Player cadence','Frame load','TV work','TV / JS','Observations','Trend']);
  assert.equal(DiagnosticHistory.valid(withFacts),true,'the record stays valid for the history');
  const without=reportFromRecord(record,{tv:'Neo QLED',tizen:'9.0'});
  assert.equal(without.config.facts,undefined);assert.equal(without.details.length,8);
  for(const bad of [42,{},['x'],'x'.repeat(513)])
    assert.equal(reportFromRecord({...record,context:{...record.context,facts:bad}}).config.facts,undefined,'an invalid facts value is dropped, never stored');
});
