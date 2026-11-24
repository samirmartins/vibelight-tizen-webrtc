// Wake and play rules: the WebRTC module must behave exactly like WASM 4.0.7 platform/wake-and-play.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import * as mine from '../src/wake-and-play.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';
const wasm=()=>reference.current.load('platform/wake-and-play.js',{Promise},['WakeAndPlay']).WakeAndPlay;

const storageOf=(initial,{throwing=false}={})=>{
  const data=new Map(initial?Object.entries(initial):[]);
  return {data,getItem(key){if(throwing)throw new Error('blocked');return data.has(key)?data.get(key):null;},
    setItem(key,value){if(throwing)throw new Error('blocked');data.set(key,String(value));}};
};
function clock(){
  let now=0,order=0;const timers=new Map();
  return {now:()=>now,setTimeout:(fn,ms)=>{const id=++order;timers.set(id,{fn,at:now+ms,id});return id;},
    clearTimeout:id=>{timers.delete(id);},
    async advance(ms){
      const end=now+ms;
      for(;;){
        const due=[...timers.values()].filter(timer=>timer.at<=end).sort((a,b)=>a.at-b.at||a.id-b.id)[0];
        if(!due)break;
        timers.delete(due.id);now=due.at;due.fn();
        for(let turn=0;turn<6;turn++)await Promise.resolve();
      }
      now=end;for(let turn=0;turn<6;turn++)await Promise.resolve();
    },pending:()=>timers.size};
}
async function scenario(api,{sendFails=false,probes=[true],cancelAt=null,advanceBy=130000,intervalMs,limitMs}){
  const time=clock(),trace=[];let call=0;
  const handle=api.wait({send:()=>{trace.push(['send',time.now()]);return sendFails?Promise.reject(new Error('x')):Promise.resolve();},
    probe:()=>{const value=probes[Math.min(call++,probes.length-1)];trace.push(['probe',time.now()]);
      if(value==='throw')throw new Error('sync');return value==='reject'?Promise.reject(new Error('no')):Promise.resolve(value);},
    setTimeout:time.setTimeout,clearTimeout:time.clearTimeout,now:time.now,intervalMs,limitMs,
    onProgress:elapsed=>trace.push(['progress',elapsed])});
  let outcome=null;handle.promise.then(value=>{outcome=value;});
  for(let turn=0;turn<6;turn++)await Promise.resolve();
  if(cancelAt!==null){await time.advance(cancelAt);handle.cancel();}
  await time.advance(advanceBy);
  return {trace,outcome:outcome&&{result:outcome.result,elapsedMs:outcome.elapsedMs},pending:time.pending()};
}

test('constants, policy storage and cycling match the release',{skip},async()=>{
  const reference=wasm();
  assert.deepEqual([mine.INTERVAL_MS,mine.LIMIT_MS,mine.KEY,mine.DEFAULT,[...mine.POLICIES]],
    [reference.INTERVAL_MS,reference.LIMIT_MS,reference.KEY,reference.DEFAULT,[...reference.POLICIES]]);
  for(const stored of [undefined,'ask','wake','never','bogus','']){
    const a=storageOf(stored===undefined?null:{[mine.KEY]:stored}),b=storageOf(stored===undefined?null:{[mine.KEY]:stored});
    assert.equal(mine.policy(a),reference.policy(b),String(stored));
  }
  assert.equal(mine.policy(storageOf(null,{throwing:true})),reference.policy(storageOf(null,{throwing:true})));
  assert.equal(mine.policy(null),reference.policy(null));
  for(const value of ['ask','wake','never','bogus',undefined,null]){
    const a=storageOf(null),b=storageOf(null);
    assert.equal(mine.setPolicy(a,value),reference.setPolicy(b,value),String(value));
    assert.deepEqual([...a.data],[...b.data]);
    assert.equal(mine.nextPolicy(value),reference.nextPolicy(value),String(value));
    assert.equal(mine.choiceLabel(value),reference.choiceLabel(value),String(value));
  }
  assert.equal(mine.setPolicy(storageOf(null,{throwing:true}),'wake'),reference.setPolicy(storageOf(null,{throwing:true}),'wake'));
});

test('buttons show, cycle and reset exactly like the release',{skip},()=>{
  const reference=wasm();
  for(const stored of [null,'ask','wake','never']){
    const a=storageOf(stored?{[mine.KEY]:stored}:null),b=storageOf(stored?{[mine.KEY]:stored}:null),ba={textContent:''},bb={textContent:''};
    mine.show(ba,a);reference.show(bb,b);assert.equal(ba.textContent,bb.textContent);
    mine.cycle(ba,a);reference.cycle(bb,b);assert.equal(ba.textContent,bb.textContent);assert.deepEqual([...a.data],[...b.data]);
    mine.reset(ba,a);reference.reset(bb,b);assert.equal(ba.textContent,bb.textContent);assert.deepEqual([...a.data],[...b.data]);
  }
  mine.show(null,storageOf(null));reference.show(null,storageOf(null));mine.reset(null,storageOf(null));reference.reset(null,storageOf(null));
});

test('decide and remembered answer every combination like the release',{skip},()=>{
  const reference=wasm();
  for(const policy of ['ask','wake','never','bogus',undefined])
    for(const state of ['offline','online','unknown',undefined])
      for(const mac of ['aa:bb:cc:dd:ee:ff','',null,undefined])
        assert.equal(mine.decide({policy,state,mac}),reference.decide({policy,state,mac}),JSON.stringify({policy,state,mac}));
  assert.equal(mine.decide(null),reference.decide(null));
  for(const answer of ['wake','try','cancel',undefined])for(const remember of [true,false,undefined])
    assert.equal(mine.remembered(answer,remember),reference.remembered(answer,remember),`${answer}/${remember}`);
});

test('the wait sends once, checks every 4 s, ends once and leaves no timer, like the release',{skip},async()=>{
  const reference=wasm();
  const cases={
    ready:{probes:[false,false,true]},
    timeout:{probes:[false]},
    sendFailed:{sendFails:true},
    cancelled:{probes:[false],cancelAt:9000},
    rejectThenReady:{probes:['reject','throw',true]},
    customTiming:{probes:[false,false,false,true],intervalMs:1000,limitMs:20000},
    customTimeout:{probes:[false],intervalMs:1000,limitMs:5500},
    stillWaiting:{probes:[false],advanceBy:9000},
  };
  for(const [name,options] of Object.entries(cases)){
    const expected=await scenario(reference,options),actual=await scenario(mine,options);
    assert.deepEqual(actual,expected,name);
    if(actual.outcome)assert.equal(actual.pending,0,name+' leaves no timer after the end');
  }
});
