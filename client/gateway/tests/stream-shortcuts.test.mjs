// In-game shortcuts: key order, hold time, release order and failure handling must match WASM 4.0.7.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createStreamShortcuts} from '../src/stream-shortcuts.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';

function world({inGame=true,failAt=null,noSender=false}={}){
  const calls=[],timers=new Map();let order=0,now=0;
  const setTimeoutFake=(fn,ms)=>{const id=++order;timers.set(id,{fn,at:now+ms});return id;};
  const clearTimeoutFake=id=>{timers.delete(id);};
  let sent=0;
  const sendKeyboardEvent=(code,action,flags)=>{
    if(failAt!==null&&sent++===failAt)throw new Error('send failed');
    calls.push([code,action,flags]);
  };
  const advance=ms=>{now+=ms;for(const [id,timer] of [...timers])if(timer.at<=now){timers.delete(id);timer.fn();}};
  return {calls,timers,advance,sendKeyboardEvent:noSender?undefined:sendKeyboardEvent,setTimeoutFake,clearTimeoutFake,inGame};
}
const plain=value=>JSON.parse(JSON.stringify(value));

function pair(options){
  const a=world(options),b=world(options);
  const wasm=reference.current.load('platform/stream-shortcuts.js',{
    Module:a.sendKeyboardEvent?{sendKeyboardEvent:a.sendKeyboardEvent}:{},isInGame:a.inGame,
    setTimeout:a.setTimeoutFake,clearTimeout:a.clearTimeoutFake},['StreamShortcuts']).StreamShortcuts;
  const mine=createStreamShortcuts({sendKeyboardEvent:b.sendKeyboardEvent,isInGame:()=>b.inGame,
    setTimeout:b.setTimeoutFake,clearTimeout:b.clearTimeoutFake});
  return {wasm,mine,a,b};
}

test('the shortcut list is the release list',{skip},()=>{
  const {wasm,mine}=pair();
  assert.deepEqual(mine.list(),plain(wasm.list()));
  assert.deepEqual(mine.list().map(item=>item.id),['esc','alt-tab','win','win-d','alt-enter','enter']);
});

test('every shortcut presses in order, holds 40 ms and releases in reverse order with the release flags',{skip},()=>{
  for(const id of ['esc','alt-tab','win','win-d','alt-enter','enter']){
    const {wasm,mine,a,b}=pair();
    assert.equal(mine.send(id),wasm.send(id),id);
    assert.deepEqual(b.calls,a.calls,id+' presses');
    assert.equal(mine.busy(),wasm.busy());
    assert.equal(mine.send(id),wasm.send(id),'a second shortcut while one is held is refused');
    a.advance(39);b.advance(39);assert.deepEqual(b.calls,a.calls,id+' still held at 39 ms');
    a.advance(1);b.advance(1);assert.deepEqual(b.calls,a.calls,id+' released at 40 ms');
    assert.equal(mine.busy(),wasm.busy());
    assert.equal(b.timers.size,a.timers.size);
  }
});

test('cancel releases at once and clears the timer, like the release',{skip},()=>{
  const {wasm,mine,a,b}=pair();
  assert.equal(mine.cancel(),wasm.cancel(),'nothing to cancel');
  mine.send('win-d');wasm.send('win-d');
  assert.equal(mine.cancel(),wasm.cancel());
  assert.deepEqual(b.calls,a.calls);
  assert.equal(b.timers.size,a.timers.size);
});

test('refusals and a failing key release what already went down, like the release',{skip},()=>{
  for(const options of [{inGame:false},{noSender:true},{failAt:1},{failAt:0}]){
    const {wasm,mine,a,b}=pair(options);
    assert.equal(mine.send('alt-tab'),wasm.send('alt-tab'),JSON.stringify(options));
    assert.deepEqual(b.calls,a.calls,JSON.stringify(options));
    assert.equal(mine.busy(),wasm.busy());
  }
  const {wasm,mine}=pair();
  for(const id of ['nope',undefined,null,5])assert.equal(mine.send(id),wasm.send(id),String(id));
});
