import test from 'node:test';
import assert from 'node:assert/strict';
import {Preferences} from '../src/preferences.mjs';
import {PictureSettings} from '../ui/settings-picture.mjs';
import {SoundSettings} from '../ui/settings-sound.mjs';
import {ControlsSettings} from '../ui/settings-controls.mjs';
import {HostsSettings} from '../ui/settings-hosts.mjs';
import {GatewayClient} from '../src/gateway-client.mjs';
import {SessionController} from '../src/session-controller.mjs';
import {StreamOverlay} from '../src/stream-overlay.mjs';
import {PointerKeyboard} from '../src/pointer-keyboard.mjs';
import {WakeDialog} from '../ui/wake-dialog.mjs';
import {QuitRunningApp} from '../ui/quit-running-app.mjs';

const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function memory(){const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};}
class Clock {
  constructor(){this.tasks=new Map();this.id=0;}
  setTimeout(fn,ms){const id=++this.id;this.tasks.set(id,{fn,ms});return id;}
  clearTimeout(id){this.tasks.delete(id);}
  fire(){const tasks=[...this.tasks.values()];this.tasks.clear();for(const t of tasks)t.fn();}
}
function connected(){
  const clock=new Clock(),sent=[];
  const network={request:async(type,data)=>{sent.push(JSON.parse(data.text));},close(){}};
  const gateway=new GatewayClient(network,clock);gateway.ready=true;
  const emit=value=>network.onEvent({type:'message',text:JSON.stringify({version:1,...value})});
  return {clock,gateway,sent,emit};
}
function nodes(){const map=new Map();return {getElementById:id=>{
  if(!map.has(id))map.set(id,{style:{},value:'',disabled:false,open:false,focus(){},showModal(){this.open=true;},close(){this.open=false;}});
  return map.get(id);
}};}

test('all settings panes merge the latest persisted choices, including external warning settings',()=>{
  const preferences=new Preferences(memory());
  const panes=[PictureSettings,SoundSettings,ControlsSettings,HostsSettings].map(Pane=>{
    const pane=new Pane({document:{},preferences});pane.apply=value=>{pane.value={...value};};return pane;
  });
  const changes=[{width:3840,height:2160},{audioChannels:6},{rumble:false},{sortAppsDescending:true},{bitrateKbps:45000}];
  let expected=preferences.load();preferences.save({...expected,disableWarnings:true});expected.disableWarnings=true;
  changes.forEach((patch,index)=>{assert.equal(panes[index%4].save(patch),true);Object.assign(expected,patch);
    assert.deepEqual(preferences.load(),expected);});
  preferences.storage.setItem=()=>{throw Error('quota');};const before={...panes[0].value};
  assert.equal(panes[0].save({fps:30}),false);assert.deepEqual(panes[0].value,before);
});

test('host stop remains pending through media closure/progress, settles only on terminal host status, and is single flight',async()=>{
  const f=connected();let settled=false;
  const pending=f.gateway.endHostGame();pending.then(()=>{settled=true;});
  assert.equal(f.gateway.endHostGame(),pending);await flush();assert.equal(f.sent.length,1);
  assert.equal([...f.clock.tasks.values()][0].ms,150000);
  f.emit({type:'host-session-status',state:'stopping'});f.emit({type:'session-status',state:'idle'});await flush();
  assert.equal(settled,false);assert.equal(f.clock.tasks.size,1);
  f.emit({type:'host-session-status',state:'stopped'});await pending;assert.equal(settled,true);assert.equal(f.clock.tasks.size,0);
  f.gateway.close();
});

test('host stop handles failed/message, protocol rejection, send failure, disconnect and unknown timeout without automatic retry',async()=>{
  for(const mode of ['failed','error','send','closed','timeout']){
    const f=connected();if(mode==='send')f.gateway.network.request=()=>Promise.reject(Error('send rejected'));
    const pending=f.gateway.endHostGame(),rejected=assert.rejects(pending,/refused|rejected|closed|confirm/i);
    if(mode==='failed')f.emit({type:'host-session-status',state:'failed',message:'Host refused'});
    if(mode==='error')f.emit({type:'error',requestType:'stop-host-session',message:'Host rejected'});
    if(mode==='closed')f.gateway.close('Socket closed');
    if(mode==='timeout')f.clock.fire();
    await rejected;assert.equal(f.clock.tasks.size,0,mode);assert.ok(f.sent.length<=1,mode);
    if(mode==='timeout'){
      await assert.rejects(f.gateway.endHostGame(),/confirm|reconnect/i);assert.equal(f.sent.length,1);
      f.emit({type:'host-session-status',state:'stopped'});
      const next=f.gateway.endHostGame();f.emit({type:'host-session-status',state:'stopped'});await next;
    }
    f.gateway.close();
  }
});

function sessionFixture(){
  const f=connected(),events=[],media={close(){},prepare(){},offer:async()=>{}},input={prepare(){},start(){},stop(){},suppress(){}};
  f.gateway.start=async()=>{};f.gateway.disconnectStream=async()=>{};
  const session=new SessionController(f.gateway,media,input,state=>events.push(state),f.clock,{start(){},stop(){}},
    {reconnect:async()=>{assert.fail('End game must never recover');}});
  const errors=[];session.onError=message=>errors.push(message);
  return {...f,session,media,input,events,errors};
}
async function start(f){await f.session.start('7',new Preferences(memory()).load());f.emit({type:'session-status',state:'streaming',sessionId:1});f.media.onReady();await flush();}

test('session keeps host-stop ownership after media closes and releases all resources on real success',async()=>{
  const f=sessionFixture();await start(f);const pending=f.session.endHostGame();
  f.media.onConnectionLost();f.emit({type:'session-status',state:'idle',sessionId:1});await flush();
  assert.equal(f.session.state,'streaming');assert.equal(f.session.isEndingHostGame(),true);
  f.emit({type:'host-session-status',state:'stopped'});await pending;
  assert.equal(f.session.state,'idle');assert.equal(f.session.isPending(),false);assert.deepEqual(f.errors,[]);
  assert.equal(f.clock.tasks.size,0);f.session.dispose();f.gateway.close();
});

test('a failed close after media loss reports an actionable failure; cancellation ignores late failure',async()=>{
  for(const cancel of [false,true]){
    const f=sessionFixture();await start(f);const pending=f.session.endHostGame();const rejected=assert.rejects(pending,/refused/);
    f.media.onConnectionLost();if(cancel)f.session.disconnect();
    f.emit({type:'host-session-status',state:'failed',message:'Host refused'});await rejected;
    assert.equal(f.errors.length,cancel?0:1);assert.equal(f.session.isEndingHostGame(),false);
    if(!cancel)assert.equal(f.session.state,'idle');f.session.dispose();f.gateway.close();assert.equal(f.clock.tasks.size,0);
  }
});

test('a close failure with healthy media leaves play available, without hiding the error or keeping ending set',async()=>{
  const f=sessionFixture();await start(f);const pending=f.session.endHostGame(),rejected=assert.rejects(pending,/refused/);
  f.emit({type:'host-session-status',state:'failed',message:'Host refused'});await rejected;
  assert.equal(f.session.state,'streaming');assert.equal(f.session.isPending(),false);assert.deepEqual(f.errors,[]);
  f.session.dispose();f.gateway.close();
});

test('a busy overlay cannot unmask dead input; Back disconnects and late replies cannot affect a subsequent menu',async()=>{
  let reject,disconnects=0;const clock=new Clock();const overlay=new StreamOverlay({clock,
    session:{endHostGame:()=>new Promise((_,no)=>{reject=no;}),disconnect:()=>{disconnects++;overlay.terminate();return true;}}});
  overlay.open();overlay.endGame();assert.equal(overlay.close(),false);assert.equal(overlay.mask,true);
  overlay.back();assert.equal(disconnects,1);overlay.open();reject(Error('late'));await flush();
  assert.equal(overlay.isOpen(),true);assert.equal(overlay.error(),'');assert.equal(clock.tasks.size,0);
});

test('physical Escape and TV Back each send one Escape to the host and the diagnostic shortcut has no orphan key-up',()=>{
  const document=new EventTarget(),surface=new EventTarget(),sent=[],shortcuts=[];
  const keyboard=new PointerKeyboard(document,surface,m=>sent.push(m),assert.fail,kind=>shortcuts.push(kind));
  const emit=(type,props)=>{const e=new Event(type,{cancelable:true});Object.assign(e,props);document.dispatchEvent(e);};
  keyboard.start();
  for(const type of ['keydown','keyup'])emit(type,{key:'Escape',code:'Escape',keyCode:27});
  assert.deepEqual(sent.map(m=>[m.key,m.pressed]),[[27,true],[27,false]]);sent.length=0;
  for(const type of ['keydown','keyup'])emit(type,{key:'Escape',code:'Escape',keyCode:10009});
  assert.deepEqual(sent.map(m=>[m.key,m.pressed]),[[27,true],[27,false]],'TV Back is one Escape press, as the release sends');sent.length=0;
  for(const code of ['ControlLeft','AltLeft','ShiftLeft'])emit('keydown',{code,ctrlKey:true,altKey:true,shiftKey:code==='ShiftLeft'});
  emit('keydown',{code:'KeyS',ctrlKey:true,altKey:true,shiftKey:true});
  emit('keydown',{code:'KeyS',ctrlKey:true,altKey:true,shiftKey:true,repeat:true});
  emit('keyup',{code:'KeyS',ctrlKey:true,altKey:true,shiftKey:true});
  assert.deepEqual(shortcuts,['diagnostics']);assert.equal(sent.some(m=>m.key===83),false);
  keyboard.stop();assert.equal(keyboard.keys.size,0);
});

test('Wake resolves the active PC on every open and never reuses a stale target when no PC is open',()=>{
  const document=nodes();let current={fingerprint:'a'},detectedFor=null;
  const wake=new WakeDialog({document,store:{mac:()=>null},currentEntry:()=>current,
    detected:entry=>{detectedFor=entry.fingerprint;return '12:34:56:78:9a:bc';}});
  wake.entry={fingerprint:'stale'};assert.equal(wake.open(),true);assert.equal(wake.entry.fingerprint,'a');assert.equal(detectedFor,'a');wake.close();
  current={fingerprint:'b'};wake.open();assert.equal(wake.entry.fingerprint,'b');wake.close();
  wake.open({fingerprint:'explicit'});assert.equal(wake.entry.fingerprint,'explicit');wake.close();
  wake.open();assert.equal(wake.entry.fingerprint,'b');wake.close();current=null;
  assert.equal(wake.open(),false);assert.equal(document.getElementById('wakeDialog').open,false);
});

test('Quit Running App ignores unsolicited/stale terminal messages and handles the actual failed/message contract',async()=>{
  const f=connected(),document=nodes();let refreshes=0;
  const quit=new QuitRunningApp({document,gateway:()=>f.gateway,record:()=>({apps:[{id:'7',title:'Desktop',running:true}]}),clock:f.clock,
    scope:{},onRefresh:()=>refreshes++});
  quit.open();f.emit({type:'host-session-status',state:'stopped'});assert.equal(quit.active,true);assert.equal(refreshes,0);
  quit.confirm();f.emit({type:'host-session-status',state:'failed',message:'Host refused'});await flush();
  assert.equal(quit.active,true);assert.equal(quit.pending,false);assert.match(document.getElementById('quitAppDialogText').textContent,/Host refused/);
  quit.close();quit.openSwitch({title:'B'},{title:'A'},()=>{});await flush();assert.equal(quit.mode,'switch');
  assert.equal(refreshes,0);quit.close();f.gateway.close();assert.equal(f.clock.tasks.size,0);
});


test('a synchronous host-send failure cannot leave the transaction or session stuck',async()=>{
  const f=sessionFixture();await start(f);f.gateway.network.request=()=>{throw Error('send rejected');};
  await assert.rejects(f.session.endHostGame(),/send rejected/);
  assert.equal(f.session.isPending(),false);assert.equal(f.session.state,'streaming');assert.equal(f.clock.tasks.size,0);
  f.session.dispose();f.gateway.close();
});

test('late successful host stop cannot close a replacement logical play',async()=>{
  const f=sessionFixture();await start(f);const old=f.session.endHostGame();f.session.disconnect();
  f.emit({type:'session-status',state:'idle'});await flush();await f.session.start('8',new Preferences(memory()).load());
  f.emit({type:'host-session-status',state:'stopped'});await old;
  assert.equal(f.session.state,'starting');assert.equal(f.session.appId,'8');assert.deepEqual(f.errors,[]);
  f.session.dispose();f.gateway.close();
});


test('host stopping owns teardown even if failed arrives before the browser reports its channels closed',async()=>{
  const f=sessionFixture();await start(f);const pending=f.session.endHostGame(),rejected=assert.rejects(pending,/refused/);
  f.emit({type:'host-session-status',state:'stopping'});
  f.emit({type:'host-session-status',state:'failed',message:'Host refused'});await rejected;
  assert.equal(f.errors.length,1);assert.equal(f.session.state,'idle');
  f.media.onConnectionLost();assert.equal(f.session.state,'idle');assert.equal(f.sent.filter(m=>m.type==='resume-session').length,0);
  f.session.dispose();f.gateway.close();assert.equal(f.clock.tasks.size,0);
});
