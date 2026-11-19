import test from 'node:test';
import assert from 'node:assert/strict';
import {InterfaceSounds} from '../ui/interface-sounds.mjs';

// Menu tones on every menu screen, with remote keys and controller; none in game.
function setup({contextState='running',navigationRunning=false}={}){
  const tones=[],contexts=[];
  class FakeContext{
    constructor(){this.state=contextState;this.currentTime=1;this.destination={};contexts.push(this);}
    createOscillator(){const o={frequency:{setValueAtTime(value){o.frequencyValue=value;}},connect(){},disconnect(){},stop(){},
      start(){tones.push(o.frequencyValue);}};return o;}
    createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
    resume(){this.state='running';return Promise.resolve();}suspend(){this.state='suspended';}close(){this.state='closed';}
  }
  const scope=new EventTarget();let time=0;
  Object.assign(scope,{AudioContext:FakeContext,isInGame:false,performance:{now:()=>time},
    Navigation:{isRunning:()=>navigationRunning}});
  const document=Object.assign(new EventTarget(),{hidden:false,activeElement:null,getElementById:()=>null});
  const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  const sounds=new InterfaceSounds({document,scope,storage}).mount();
  const key=code=>{const event=new Event('keydown');event.keyCode=code;scope.dispatchEvent(event);time+=100;};
  const pad=(...changes)=>{scope.dispatchEvent(new CustomEvent('gamepadinputchanged',{detail:{changes,padIndex:0}}));time+=100;};
  return {sounds,scope,document,tones,contexts,key,pad,storage,store};
}
const TICK=880,CONFIRM=1320,BACK=660;

test('remote keys play tick, confirm and back on screens where the settings navigation is not running',async()=>{
  const t=setup({navigationRunning:false});
  t.key(40);t.key(13);t.key(10009);t.key(27);
  await Promise.resolve();
  assert.deepEqual(t.tones,[TICK,CONFIRM,BACK,BACK]);
});
test('controller buttons and stick crossings play the WASM tones',()=>{
  const t=setup();
  t.pad({type:'button',index:0,pressed:true});t.pad({type:'button',index:1,pressed:true});
  t.pad({type:'button',index:15,pressed:true});t.pad({type:'axis',index:1,value:0.9});
  t.pad({type:'button',index:0,pressed:false});t.pad({type:'axis',index:1,value:0.2});
  assert.deepEqual(t.tones,[CONFIRM,BACK,TICK,TICK]);
});
test('a suspended audio context is resumed by the first input and then plays',async()=>{
  const t=setup({contextState:'suspended'});
  t.key(40);await Promise.resolve();await Promise.resolve();
  assert.equal(t.contexts.length,1);assert.deepEqual(t.tones,[TICK]);
});
test('no tone in game, hidden, disabled or while typing, and stopping closes the context',()=>{
  const t=setup();
  t.scope.isInGame=true;t.key(40);t.pad({type:'button',index:0,pressed:true});
  t.scope.isInGame=false;t.document.hidden=true;t.key(40);t.document.hidden=false;
  t.document.activeElement={tagName:'INPUT',type:'text'};t.key(13);t.document.activeElement=null;
  t.sounds.setEnabled(false);t.key(40);t.sounds.setEnabled(true);
  assert.deepEqual(t.tones,[]);
  t.key(40);assert.deepEqual(t.tones,[TICK]);
  t.sounds.stop();assert.equal(t.contexts[0].state,'closed');
});
