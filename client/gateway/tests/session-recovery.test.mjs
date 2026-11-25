import test from 'node:test';
import assert from 'node:assert/strict';
import {SessionController} from '../src/session-controller.mjs';
import {defaults} from '../src/preferences.mjs';

const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
class Clock {
  constructor(){this.time=0;this.id=0;this.tasks=new Map();}
  setTimeout(fn,delay){const id=++this.id;this.tasks.set(id,{fn,at:this.time+delay});return id;}
  clearTimeout(id){this.tasks.delete(id);}
  async advance(ms){const end=this.time+ms;while(true){const next=[...this.tasks].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
    if(!next)break;this.time=next[1].at;this.tasks.delete(next[0]);next[1].fn();await flush();}this.time=end;await flush();}
}
function fixture({reconnect=true,capability=true}={}){
  const clock=new Clock(),sent=[],states=[],errors=[];let listener;
  const gateway={ready:true,capabilities:{sessionRecovery:capability?'resume-v1':null},gatewayStatus:{runningAppId:'7'},
    subscribe(fn){listener=fn;return ()=>{listener=null;};},start:async(app,settings)=>sent.push({type:'start',app,settings:{...settings}}),
    resume:async(app,settings)=>sent.push({type:'resume',app,settings:{...settings}}),
    endHostGame:async()=>sent.push({type:'stop-host-session'}),
    disconnectStream:async()=>sent.push({type:'stop'}),close(){this.ready=false;this.capabilities=null;listener?.({type:'connection-closed'});}};
  const media={prepared:[],closed:0,prepare(s){this.prepared.push({...s});},close(){this.closed++;},offer:async()=>{}};
  const input={starts:0,stops:0,prepared:[],prepare(s){this.prepared.push({...s});},start(){this.starts++;},stop(){this.stops++;},waitForNeutral(){this.neutral=true;}};
  let attempts=0,visible=true;
  const reconnectFn=async()=>{attempts++;gateway.ready=true;gateway.capabilities={sessionRecovery:capability?'resume-v1':null};listener?.({type:'session-status',state:'idle'});};
  const controller=new SessionController(gateway,media,input,state=>states.push(state),clock,{start(){},stop(){},rateX100:()=>5994},
    {reconnect:reconnect?reconnectFn:null,canRecover:()=>visible});controller.onError=e=>errors.push(e);
  const message=async value=>{listener?.(value);await flush();};
  const streaming=async(id=1)=>{await message({type:'session-status',state:'streaming',sessionId:id});media.onReady();await flush();};
  return {controller,clock,gateway,media,input,sent,states,errors,message,streaming,get attempts(){return attempts;},hide(){visible=false;controller.visibility(true);}};
}

test('a live transport loss resumes only the same app and frozen measured settings, with input gated until media is ready',async()=>{
  const f=fixture(),settings={...defaults,width:3840,height:2160,codec:'hevc',hdr:true,audioChannels:6};
  await f.controller.start('7',settings);await f.streaming();settings.width=1280;
  f.gateway.close();assert.equal(f.controller.state,'reconnecting');assert.ok(f.input.stops>0);
  assert.equal(f.sent.length,1);await f.clock.advance(500);
  assert.equal(f.attempts,1);assert.equal(f.sent[1].type,'resume');assert.equal(f.sent[1].app,'7');
  assert.equal(f.sent[1].settings.width,3840);assert.equal(f.sent[1].settings.refreshRateX100,5994);
  assert.equal(f.input.neutral,true);assert.equal(f.input.starts,1);
  await f.streaming(2);assert.equal(f.controller.state,'streaming');assert.equal(f.input.starts,2);
  assert.equal(f.clock.tasks.size,0);assert.deepEqual(f.errors,[]);f.controller.dispose();
});

test('recovery is bounded and duplicate transport events cannot create parallel attempts',async()=>{
  const f=fixture();await f.controller.start('7',defaults);await f.streaming();
  f.gateway.close();f.gateway.close();await f.clock.advance(45001);
  assert.equal(f.attempts,3);assert.equal(f.sent.filter(m=>m.type==='resume').length,3);
  assert.equal(f.controller.state,'idle');assert.equal(f.errors.length,1);assert.equal(f.clock.tasks.size,0);
  await f.clock.advance(100000);assert.equal(f.attempts,3);f.controller.dispose();
});

test('Cancel, disposal and backgrounding invalidate timers and late authentication',async()=>{
  for(const cancel of [f=>f.controller.disconnect(),f=>f.controller.dispose(),f=>f.hide()]){
    const f=fixture();await f.controller.start('7',defaults);await f.streaming();
    f.gateway.close();cancel(f);await f.clock.advance(60000);assert.equal(f.attempts,0);assert.equal(f.clock.tasks.size,0);
    f.controller.dispose();
  }
  const f=fixture();let release;
  f.controller.reconnect=()=>new Promise(resolve=>{release=resolve;});
  await f.controller.start('7',defaults);await f.streaming();f.gateway.close();await f.clock.advance(500);
  f.controller.disconnect();release();await flush();assert.equal(f.sent.filter(m=>m.type==='resume').length,0);
  assert.equal(f.clock.tasks.size,0);f.controller.dispose();
});

test('startup, explicit disconnect, unsupported gateways and a closed/different game never auto-launch',async()=>{
  for(const kind of ['startup','disconnect','unsupported','different','closed']){
    const f=fixture({capability:kind!=='unsupported'});await f.controller.start('7',defaults);
    if(kind!=='startup')await f.streaming();
    if(kind==='different')f.gateway.gatewayStatus.runningAppId='8';
    if(kind==='closed')f.gateway.gatewayStatus.runningAppId=undefined;
    if(kind==='disconnect')f.controller.disconnect();else f.gateway.close();
    await f.clock.advance(60000);
    assert.equal(f.sent.filter(m=>m.type==='resume').length,0,kind);
    if(kind==='startup'||kind==='unsupported'||kind==='disconnect')assert.equal(f.attempts,0,kind);
    assert.equal(f.sent.filter(m=>['switch-session','stop-host-session'].includes(m.type)).length,0);
    f.controller.dispose();
  }
});

test('stale offers and end-game failures cannot resurrect a cancelled recovery',async()=>{
  const f=fixture();await f.controller.start('7',defaults);await f.streaming();const generation=f.controller.generation;
  f.gateway.close();await f.controller.handle({type:'offer',sessionId:1,sdp:'stale'},generation);
  assert.equal(f.controller.state,'reconnecting');f.controller.disconnect();await f.clock.advance(60000);
  assert.equal(f.input.starts,1);f.controller.dispose();
});

test('synchronous UI disposal during Disconnect cannot leave a later timer closing the library connection',async()=>{
  const f=fixture();await f.controller.start('7',defaults);await f.streaming();
  f.controller.onState=state=>{if(state==='idle')f.controller.dispose();};
  f.controller.disconnect();await flush();assert.equal(f.controller.disposed,true);
  assert.equal(f.clock.tasks.size,0);assert.equal(f.gateway.ready,true);
  assert.equal(f.sent.filter(m=>m.type==='stop').length,1);
});
test('successful recoveries do not reset the three-attempt budget and End game never triggers recovery',async()=>{
  const f=fixture();await f.controller.start('7',defaults);await f.streaming();
  for(const [index,delay] of [500,1500,3000].entries()){
    f.gateway.close();await f.clock.advance(delay);await f.streaming(index+2);
    assert.equal(f.attempts,index+1);assert.equal(f.clock.tasks.size,0);
  }
  f.gateway.close();await f.clock.advance(60000);assert.equal(f.attempts,3);assert.equal(f.errors.length,1);f.controller.dispose();
  const end=fixture();await end.controller.start('7',defaults);await end.streaming();
  await end.controller.endHostGame();end.gateway.close();await end.clock.advance(60000);
  assert.equal(end.attempts,0);assert.equal(end.sent.filter(m=>m.type==='stop-host-session').length,1);end.controller.dispose();
});
test('an unavailable host status is retried without sending a launch or resume until the same running app is confirmed',async()=>{
  const f=fixture();let attempts=0;
  f.controller.reconnect=async()=>{attempts++;f.gateway.ready=true;f.gateway.capabilities={sessionRecovery:'resume-v1'};
    f.gateway.gatewayStatus=attempts===1?{sunshineDetected:false}:{sunshineDetected:true,sunshinePaired:true,runningAppId:'7'};};
  await f.controller.start('7',defaults);await f.streaming();f.gateway.close();await f.clock.advance(500);
  assert.equal(f.sent.filter(m=>m.type==='resume').length,0);await f.clock.advance(1500);
  assert.equal(f.sent.filter(m=>m.type==='resume').length,1);await f.streaming(2);
  assert.equal(f.clock.tasks.size,0);f.controller.dispose();
});
test('a socket closed while stopping releases the stop deadline immediately',async()=>{
  const f=fixture();await f.controller.start('7',defaults);await f.streaming();
  f.controller.disconnect();assert.equal(f.controller.state,'stopping');
  f.gateway.close();assert.equal(f.controller.state,'idle');assert.equal(f.clock.tasks.size,0);f.controller.dispose();
});

test('the gateway media facts are kept only when exactly well formed and are dropped with the session',async()=>{
  const f=fixture(),facts=[];
  f.controller.onMediaFacts=message=>facts.push(message);
  await f.controller.start('7',{...defaults});
  const good={version:1,type:'media-facts',playoutDelayNegotiated:true,networkPriority:'marked'};
  await f.message({type:'session-status',state:'streaming',sessionId:1});
  await f.message({...good,networkPriority:'maybe'});await f.message({...good,extra:1});await f.message({...good,type:'media-facts-2'});
  assert.equal(facts.length,0,'malformed messages never reach the record');assert.equal(f.controller.mediaFacts,null);
  await f.message(good);
  assert.deepEqual(facts,[good]);assert.deepEqual(f.controller.mediaFacts,good);
});
