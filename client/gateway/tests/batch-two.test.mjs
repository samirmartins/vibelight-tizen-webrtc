import test from 'node:test';
import assert from 'node:assert/strict';
import {DiagnosticsStore,DiagnosticsSession} from '../src/diagnostics-store.mjs';
import {GameDiagnostics} from '../ui/statistics-view.mjs';
import {StatisticsView} from '../ui/statistics-view.mjs';
import {StatisticsHistory} from '../ui/statistics-history.mjs';
import {StreamOverlay} from '../src/stream-overlay.mjs';
import {StreamMenu} from '../ui/stream-menu.mjs';

const key='vibelight.webrtc.diagnostics.v1';
function memory(){const data=new Map();let writes=0;return {getItem:k=>data.get(k)??null,
  setItem(k,v){writes++;data.set(k,v);},get writes(){return writes;}};}
function record(index){return {id:index.toString(16).padStart(32,'0'),savedAt:1000+index,
  context:{version:'0.1.0',build:'local',variant:'Normal',appId:'7',title:'Game '+index,
    durationMs:10000,recordedMs:5000,settings:{fps:60}},
  groups:{Video:{decodedFps:{value:50+index,unit:'fps',coverage:'session'}}}};}
const ids=store=>store.list().map(r=>r.id);

test('independent long-lived stores read new sessions and stale writes preserve current history',()=>{
  const data=memory(),history=new DiagnosticsStore(data),one=new DiagnosticsStore(data),two=new DiagnosticsStore(data);
  one.add(record(1));assert.deepEqual(ids(history),[record(1).id]);
  two.add(record(2));assert.deepEqual(ids(history),[record(2).id,record(1).id]);
  assert.equal(one.remove(record(1).id),true);
  assert.deepEqual(ids(two),[record(2).id]);
  history.add(record(3));assert.deepEqual(ids(new DiagnosticsStore(data)),[record(3).id,record(2).id]);
  assert.equal(two.get(record(1).id),null,'a stale store cannot resurrect a deleted record');
});

test('history created before play sees summaries from successive real opt-in diagnostic sessions',()=>{
  const data=memory(),history=new DiagnosticsStore(data);let now=1000;
  for(let i=0;i<3;i++){
    const store=new DiagnosticsStore(data),sampler={start(){},stop(){return {groups:record(i).groups};}};
    const session=new DiagnosticsSession({store,sampler,context:record(i).context,now:()=>now});
    assert.equal(session.finish(),null);session.activate();now+=5000;assert.equal(session.finish().saved,true);
    assert.equal(history.list().length,i+1);
  }
  const list=history.list();assert.ok(history.compare(list[0].id,list[2].id));
});

test('alternating stale writers retain the newest ten and deletion is respected by a later add',()=>{
  const data=memory(),stores=Array.from({length:3},()=>new DiagnosticsStore(data));
  for(let i=0;i<17;i++)stores[i%3].add(record(i));
  const expected=Array.from({length:10},(_,i)=>record(16-i).id);
  for(const store of stores)assert.deepEqual(ids(store),expected);
  stores[0].remove(record(12).id);stores[1].add(record(17));
  const actual=ids(stores[2]);assert.equal(actual.length,10);assert.equal(actual[0],record(17).id);
  assert.equal(actual.includes(record(12).id),false);
});

test('failed deletion preserves persisted and in-memory records, returns false and supports retry',()=>{
  for(const name of ['QuotaExceededError','SecurityError']){
    const data=memory(),store=new DiagnosticsStore(data);store.add(record(1));store.add(record(2));
    const before=data.getItem(key),save=data.setItem;data.setItem=()=>{throw Object.assign(Error(name),{name});};
    assert.equal(store.remove(record(2).id),false);assert.deepEqual(ids(store),[record(2).id,record(1).id]);
    assert.equal(data.getItem(key),before);data.setItem=save;
    new DiagnosticsStore(data).add(record(3));assert.equal(store.remove(record(2).id),true);
    assert.deepEqual(ids(new DiagnosticsStore(data)),[record(3).id,record(1).id]);
  }
});

test('read failures cannot overwrite unseen records or pretend a deletion succeeded',()=>{
  const data=memory(),stale=new DiagnosticsStore(data),writer=new DiagnosticsStore(data);
  writer.add(record(1));writer.add(record(2));const before=data.getItem(key),writes=data.writes,read=data.getItem;
  data.getItem=()=>{throw Error('storage read denied');};
  assert.equal(stale.remove(record(1).id),false);
  assert.equal(stale.add(record(3)).saved,false);assert.equal(data.writes,writes);
  data.getItem=read;assert.equal(data.getItem(key),before);
  assert.deepEqual(ids(stale),[record(3).id,record(2).id,record(1).id]);
  assert.equal(stale.add(record(4)).saved,true);
  assert.deepEqual(ids(new DiagnosticsStore(data)),[record(4).id,record(3).id,record(2).id,record(1).id]);
});

test('failed add remains explicit in memory across reads and does not replace other writers with an old snapshot',()=>{
  const data=memory(),store=new DiagnosticsStore(data);store.add(record(1));
  const save=data.setItem;data.setItem=()=>{throw Error('quota');};
  assert.equal(store.add(record(2)).saved,false);assert.deepEqual(ids(store),[record(2).id,record(1).id]);
  data.setItem=save;const other=new DiagnosticsStore(data);other.add(record(3));other.remove(record(1).id);
  assert.deepEqual(ids(store),[record(2).id,record(3).id]);
  store.add(record(4));assert.deepEqual(ids(new DiagnosticsStore(data)),[record(4).id,record(2).id,record(3).id]);
});

test('malformed or unsupported storage cannot be overwritten by a stale add/remove',()=>{
  for(const raw of ['{','{"version":2,"records":[]}','{"version":1,"records":null}']){
    const data=memory(),store=new DiagnosticsStore(data);store.add(record(1));data.setItem(key,raw);
    const writes=data.writes;assert.equal(store.add(record(2)).saved,false);assert.equal(store.remove(record(1).id),false);
    assert.equal(data.writes,writes);assert.equal(data.getItem(key),raw);
  }
});

function diagnosis(){
  const timers=new Map();let serial=0,starts=0,stops=0,snapshots=0;
  const clock={now:()=>1000,setTimeout(fn){timers.set(++serial,fn);return serial;},clearTimeout:id=>timers.delete(id)};
  const view={visible:false,isVisible(){return this.visible;},hide(){this.visible=false;},destroy(){this.hide();},show(){this.visible=true;},render(){}};
  const overlay=new StreamOverlay({clock}),sampler={start(){starts++;},stop(){stops++;return {groups:record(1).groups};},snapshot(){snapshots++;return null;},resetTransport(){}};
  const game=new GameDiagnostics({document:{},storage:memory(),clock,scope:{},overlay,view,samplerFactory:()=>sampler});
  const menu=new StreamMenu({document:{},overlay});game.bind({appId:'7',title:'Test',settings:{fps:60}});
  return {game,overlay,menu,timers,sampler,get starts(){return starts;},get stops(){return stops;},get snapshots(){return snapshots;}};
}

test('statistics label distinguishes OFF, visible and hidden-recording without activating diagnostics or scheduling more work',()=>{
  const f=diagnosis();assert.equal(f.menu.statsLabel(),'Statistics: Off');assert.equal(f.starts,0);assert.equal(f.snapshots,0);assert.equal(f.timers.size,0);
  f.overlay.toggleStatistics();assert.equal(f.menu.statsLabel(),'Statistics: On');assert.equal(f.starts,1);assert.equal(f.timers.size,0);
  assert.equal(f.snapshots,1);f.sampler.onSample();assert.equal(f.snapshots,2);
  f.overlay.toggleStatistics();assert.equal(f.menu.statsLabel(),'Statistics: hidden · recording');assert.equal(f.game.isRecording(),true);assert.equal(f.timers.size,0);
  const snapshots=f.snapshots;f.sampler.onSample();
  for(let i=0;i<10;i++)f.menu.statsLabel();assert.equal(f.snapshots,snapshots);
  f.game.beforeRecovery();f.game.afterRecovery();assert.equal(f.menu.statsLabel(),'Statistics: hidden · recording');assert.equal(f.timers.size,0);
  assert.equal(f.game.finish().saved,true);assert.equal(f.menu.statsLabel(),'Statistics: Off');assert.equal(f.stops,1);
  f.game.bind({appId:'8',title:'Next',settings:{fps:60}});assert.equal(f.menu.statsLabel(),'Statistics: Off');assert.equal(f.starts,1);assert.equal(f.timers.size,0);f.game.finish();
});

test('the statistics view reports decoder capability as advisory state',()=>{
  const root={hidden:true,textContent:''};
  const document={getElementById:()=>root,createElement:()=>({style:{}}),body:{appendChild(){}}};
  const view=new StatisticsView({document,scope:{}});
  view.show({live:{},groups:{Decoder:{status:{value:'supported'},powerEfficient:{value:true}}}},
    {width:1920,height:1080,fps:60,codec:'h264',hdr:false,bitrateKbps:30000});
  assert.match(root.textContent,/Decoder: supported · hardware/);
  root.textContent='';
  view.show({live:{},groups:{Decoder:{status:{value:'unknown'}}}},
    {width:1920,height:1080,fps:60,codec:'h264',hdr:false,bitrateKbps:30000});
  assert.match(root.textContent,/Decoder: unknown/);
  root.textContent='';
  view.show({live:{},groups:{
    HostRtp:{mean:{value:16.67,unit:'ms'}},
    Composition:{worstWindowP95:{value:18},max:{value:25},latePercent:{value:2.5}}}},
    {width:1920,height:1080,fps:60,codec:'h264',hdr:false,bitrateKbps:30000});
  assert.match(root.textContent,/Smoothness: source 16.7 ms · browser p95\/max 18.0\/25.0 ms · late 2.5%/);
  root.textContent='';
  view.show({live:{estimatedPlayoutOffsetMs:12},groups:{}},
    {width:1920,height:1080,fps:60,codec:'h264',hdr:false,bitrateKbps:30000});
  assert.match(root.textContent,/sync est. 12.0 ms/);
});

test('history deletion keeps selection/confirmation on failure and clears them only after confirmed persistence',()=>{
  const data=memory(),store=new DiagnosticsStore(data);store.add(record(1));
  const history=new StatisticsHistory({document:{},storage:data,store});let renders=0;history.render=()=>{renders++;};
  history.selected=[record(1).id];history.pendingDelete=record(1).id;
  const save=data.setItem;data.setItem=()=>{throw Error('quota');};
  assert.equal(history.confirmDelete(),false);assert.equal(history.pendingDelete,record(1).id);assert.deepEqual(history.selected,[record(1).id]);
  assert.equal(history.deleteError,true);assert.equal(renders,1);assert.equal(store.list().length,1);
  data.setItem=save;assert.equal(history.confirmDelete(),true);assert.equal(history.pendingDelete,null);assert.deepEqual(history.selected,[]);
  assert.equal(history.deleteError,false);assert.equal(new DiagnosticsStore(data).list().length,0);
});

test('saving without an explicit candidate remains compatible and cannot flush a stale snapshot over new records',()=>{
  const data=memory(),old=new DiagnosticsStore(data),writer=new DiagnosticsStore(data);writer.add(record(1));
  assert.equal(old.save(),true);assert.deepEqual(ids(new DiagnosticsStore(data)),[record(1).id]);
});
