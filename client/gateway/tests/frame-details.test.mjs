// Lighter statistics (release 0.1.2, user decision 26/11/2026): statistics sample every 2 s, as WASM does, and the
// per-frame measurement (encoded-frame transform: send cadence and frame size) runs only when "Frame details" is on.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Preferences,defaults,streamRequest} from '../src/preferences.mjs';
import {WebRtcDiagnosticsSampler} from '../src/diagnostics-sampler.mjs';
import {GameDiagnostics} from '../ui/statistics-view.mjs';
import {FrameDetailsSetting} from '../ui/frame-details-setting.mjs';

const memory=()=>{const map=new Map();return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};

test('the frame details preference is local, defaults off and rejects non-booleans',()=>{
  assert.equal(defaults.frameDetails,false);
  const read=value=>new Preferences({getItem:()=>JSON.stringify({version:1,value}),setItem:()=>{}}).load();
  assert.equal(read({...defaults,frameDetails:true}).frameDetails,true);
  assert.equal(read({...defaults,frameDetails:'yes'}).frameDetails,false);
  const {frameDetails,...older}=defaults;
  assert.equal(read(older).frameDetails,false,'a record saved before 0.1.2 keeps its choices and gains the default');
  assert.equal(read({...older,codec:'hevc'}).codec,'hevc');
  const request=streamRequest('7',{...defaults,frameDetails:true});
  assert.equal('frameDetails' in request,false,'the preference never reaches the gateway');
});

function engine(){
  const made={workers:0};
  const scope={setTimeout(){return 1;},clearTimeout(){},performance:{now:()=>0},
    URL:{createObjectURL:()=>'blob:x',revokeObjectURL(){}},Blob:class{},
    RTCRtpScriptTransform:class{},Worker:class{constructor(){made.workers++;}postMessage(){}terminate(){}}};
  const receiver={track:{kind:'video'},transform:null};
  return {made,scope,getPeer:()=>({getReceivers:()=>[receiver]})};
}
test('the per-frame transform starts only with frame details on',()=>{
  const off=engine();
  const plain=new WebRtcDiagnosticsSampler({clock:off.scope,getPeer:off.getPeer,getStats:()=>new Map()});
  plain.start();const result=plain.stop();
  assert.equal(off.made.workers,0,'no encoded-frame worker by default');
  assert.ok(result.notes.some(note=>/^Frame details are off/.test(note)),'the record says why there is no send cadence');
  const on=engine();
  const detailed=new WebRtcDiagnosticsSampler({clock:on.scope,getPeer:on.getPeer,getStats:()=>new Map(),frameDetails:true});
  detailed.start();detailed.stop();
  assert.equal(on.made.workers,1,'the worker starts when asked for');
});

test('in game, statistics sample every 2 s and follow the frame details choice',()=>{
  const view={isVisible(){return false;},hide(){},destroy(){},show(){},render(){}};
  const settings={width:1920,height:1080,fps:60,codec:'h264',bitrateKbps:30000,audioChannels:2};
  const make=extra=>{
    const game=new GameDiagnostics({document:{},storage:memory(),clock:{now:()=>0,setTimeout(){return 1;},clearTimeout(){}},scope:{},view});
    game.bind({appId:'7',title:'Game',settings:{...settings,...extra}});return game.sampler;
  };
  const plain=make({});
  assert.equal(plain.interval,2000);assert.equal(plain.frameDetails,false);
  assert.equal(make({frameDetails:true}).frameDetails,true);
});

function switchDocument(){
  const classes=new Set(),listeners={};
  const input={checked:false,addEventListener:(type,fn)=>{listeners[type]=fn;},
    parentElement:{classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name)}}};
  return {input,classes,change(checked){input.checked=checked;listeners.change?.({target:input});},
    document:{getElementById:id=>id==='frameDetailsSwitch'?input:null}};
}
test('the Diagnosis switch shows and saves the frame details choice',()=>{
  const storage=memory(),preferences=new Preferences(storage),page=switchDocument();
  new FrameDetailsSetting({document:page.document,preferences}).mount();
  assert.equal(page.input.checked,false);assert.equal(page.classes.has('is-checked'),false);
  page.change(true);
  assert.equal(preferences.load().frameDetails,true);assert.equal(page.classes.has('is-checked'),true);
  const again=switchDocument();
  new FrameDetailsSetting({document:again.document,preferences}).mount();
  assert.equal(again.input.checked,true,'the saved choice comes back');
  page.change(false);assert.equal(preferences.load().frameDetails,false);
  assert.doesNotThrow(()=>new FrameDetailsSetting({document:{getElementById:()=>null},preferences}).mount(),'a page without the switch is fine');
});
