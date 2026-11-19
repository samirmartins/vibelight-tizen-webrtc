import test from 'node:test';
import assert from 'node:assert/strict';
import {MenuGamepad} from '../ui/menu-gamepad.mjs';

class Clock {
  constructor(){this.timer=null;this.interval=null;this.now=0;}
  setInterval(fn,ms){this.timer=fn;this.interval=ms;return 1;}
  clearInterval(){this.timer=null;this.interval=null;}
  tick(ms=64){this.now+=ms;this.timer?.();}
}
const pad=(pressed=[])=>({index:0,connected:true,
  buttons:Array.from({length:17},(_,i)=>({pressed:pressed.includes(i)}))});

test('Start opens once per press and does not repeat while held',()=>{
  const clock=new Clock();let starts=0;
  let current=pad([9]);
  const gamepad=new MenuGamepad({pads:()=>[current],clock,now:()=>clock.now,onStart:()=>starts++});
  assert.equal(gamepad.start(),true);
  assert.equal(starts,1,'initial poll sees the first press');
  assert.equal(clock.interval,16,'matches the canonical menu cadence');
  clock.tick();assert.equal(starts,1,'holding Start does not repeat');
  current=pad([]);clock.tick();
  current=pad([9]);clock.tick();
  assert.equal(starts,2,'a fresh press opens again');
});

test('Back and Accept are edge-triggered and stop clears the interval',()=>{
  const clock=new Clock();let backs=0,accepts=0;
  let current=pad([]);
  const gamepad=new MenuGamepad({pads:()=>[current],clock,now:()=>clock.now,onBack:()=>backs++,onAccept:()=>accepts++});
  gamepad.start();
  current=pad([1]);clock.tick();clock.tick();
  assert.equal(backs,1);
  current=pad([0]);clock.tick();clock.tick();
  assert.equal(accepts,1);
  gamepad.stop();
  assert.equal(clock.timer,null);
  current=pad([9]);clock.tick();
  assert.equal(backs+accepts,2);
});

test('inactive menus do not dispatch and require release before a new action',()=>{
  const clock=new Clock();let starts=0,active=true;
  const current=pad([9]);
  const gamepad=new MenuGamepad({pads:()=>[current],clock,now:()=>clock.now,onStart:()=>starts++,active:()=>active});
  gamepad.start();assert.equal(starts,1);
  active=false;clock.tick();
  active=true;clock.tick();
  assert.equal(starts,1,'held Start cannot reopen help when returning to menus');
  current.buttons[9].pressed=false;clock.tick();current.buttons[9].pressed=true;clock.tick();assert.equal(starts,2);
});

function controls(){
  let time=0,callback=null,current={index:0,id:'Fixture',connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  const events=[],clock={setInterval(fn){callback=fn;return 1;},clearInterval(){callback=null;}};
  const gamepad=new MenuGamepad({clock,pads:()=>[current],now:()=>time,
    onDirection:(direction,index,repeat)=>events.push(['direction',direction,index,repeat]),
    onGuide:index=>events.push(['guide',index]),onFilter:(step,index)=>events.push(['filter',step,index]),
    onPage:(step,index)=>events.push(['page',step,index]),onPress:index=>events.push(['press',index]),
    onAccept:index=>events.push(['accept',index])});
  gamepad.start();
  return {gamepad,events,get pad(){return current;},set pad(value){current=value;},tick(ms=16){time+=ms;callback?.();},
    press(index){current.buttons[index].pressed=true;},release(index){current.buttons[index].pressed=false;}};
}
test('directions repeat at 350/100 ms, with stick hysteresis and no catch-up burst',()=>{
  const f=controls();f.press(13);f.tick();assert.equal(f.events.length,1);
  assert.equal(f.events[0][1],'down');f.tick(349);assert.equal(f.events.length,1);f.tick(1);assert.equal(f.events.length,2);
  f.tick(99);assert.equal(f.events.length,2);f.tick(1);assert.equal(f.events.length,3);
  f.tick(2000);assert.equal(f.events.length,4,'a delayed poll cannot queue multiple moves');
  f.release(13);f.tick(80);f.pad.axes[0]=.49;f.tick();assert.equal(f.events.length,4);
  f.pad.axes[0]=.6;f.tick();assert.equal(f.events.at(-1)[1],'right');
  f.pad.axes[0]=.4;f.tick(350);assert.equal(f.events.at(-1)[1],'right');
  f.pad.axes[0]=.3;f.tick();const count=f.events.length;f.tick(500);assert.equal(f.events.length,count);f.gamepad.stop();
});
test('Guide, shoulders, triggers and context press remain physical menu edges',()=>{
  const f=controls();
  for(const [button,event] of [[16,['guide',0]],[4,['filter',-1,0]],[5,['filter',1,0]],
    [6,['page',-1,0]],[7,['page',1,0]],[3,['press',0]],[8,['press',0]]]){
    f.press(button);f.tick(80);assert.deepEqual(f.events.at(-1),event);const count=f.events.length;
    f.tick(500);assert.equal(f.events.length,count);f.release(button);f.tick(80);
  }f.gamepad.stop();
});
test('returning from gameplay suppresses held buttons until a stable release',()=>{
  const f=controls();f.gamepad.stop();f.press(0);f.gamepad.start();assert.equal(f.events.length,0);
  f.tick(500);assert.equal(f.events.length,0);f.release(0);f.tick(80);f.press(0);f.tick(80);
  assert.deepEqual(f.events,[['accept',0]]);f.gamepad.stop();
});
test('an unchanged held direction from another pad cannot steal the owner',()=>{
  const f=controls(),other={...f.pad,index:1,id:'Other',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false}))};
  f.gamepad.pads=()=>[f.pad,other];f.tick();f.pad.axes[0]=.8;f.tick();other.axes[1]=.8;f.tick();
  assert.equal(f.events.at(-1)[2],1);f.tick(350);assert.equal(f.events.at(-1)[2],1);f.gamepad.stop();
});

// The WASM gamepad module announces every button and axis change as `gamepadinputchanged`;
// interface sounds listen to it. The menu poller must publish the same event shape.
test('menu input is published with the WASM gamepadinputchanged detail',()=>{
  const clock=new Clock();const seen=[];
  let current=pad([]);
  const gamepad=new MenuGamepad({pads:()=>[current],clock,now:()=>clock.now,onInput:detail=>seen.push(detail)});
  gamepad.start();
  current=pad([0]);clock.tick();
  assert.deepEqual(seen.at(-1),{changes:[{type:'button',index:0,pressed:true}],padIndex:0},'A is button 0');
  current=pad([]);clock.tick();
  current=pad([1]);clock.tick();
  assert.deepEqual(seen.at(-1),{changes:[{type:'button',index:1,pressed:true}],padIndex:0},'B is button 1');
  current=pad([]);clock.tick();
  current=pad([15]);clock.tick();
  assert.deepEqual(seen.at(-1),{changes:[{type:'button',index:15,pressed:true}],padIndex:0},'D-pad right is a button change');
  const count=seen.length;
  clock.tick(400);clock.tick(100);
  assert.equal(seen.length,count,'a held direction repeats navigation, not the event');
});
test('a stick push publishes one axis change per crossing',()=>{
  const clock=new Clock();const seen=[];
  let current={...pad([]),axes:[0,0,0,0]};
  const gamepad=new MenuGamepad({pads:()=>[current],clock,now:()=>clock.now,onInput:detail=>seen.push(detail)});
  gamepad.start();
  current={...pad([]),axes:[0,0.9,0,0]};clock.tick();
  assert.deepEqual(seen.at(-1),{changes:[{type:'axis',index:1,value:0.9}],padIndex:0});
  const count=seen.length;clock.tick();clock.tick();
  assert.equal(seen.length,count,'holding the stick does not republish');
});
