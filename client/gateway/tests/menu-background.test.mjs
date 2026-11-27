import test from 'node:test';
import assert from 'node:assert/strict';
import {LibraryScreen} from '../ui/library-screen.mjs';
import {GatewayClient} from '../src/gateway-client.mjs';
import {GameScreen} from '../ui/game-screen.mjs';
import {defaults} from '../src/preferences.mjs';

const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const apps=Array.from({length:6},(_,i)=>({id:String(i+1),title:'Game '+(i+1)}));
const storage=()=>{const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};};
const cover={available:true,mimeType:'image/png',data:'AQID'};
function libraryFixture({cached=false}={}){
  const requests=[],reads=[],writes=[],painted=[],pending=[];let closes=0,cancels=0,lists=0;
  const memory=new Map();
  const client={ready:true,artwork(id){requests.push(id);const task=deferred();pending.push(task);return task.promise;},
    cancelArtwork(){cancels++;for(const task of pending.splice(0))task.reject(new Error('Cancelled'));},
    close(){closes++;},listApps:async()=>{lists++;return {apps};}};
  const cache={get(key){reads.push(key);if(cached){const task=deferred();pending.push(task);return task.promise;}return Promise.resolve(memory.get(key)??null);},
    put:async(key,blob)=>{writes.push(key);memory.set(key,blob);}};
  const library=new LibraryScreen({document:{getElementById:()=>null},storage:storage(),cache,onLaunch:()=>{}});
  library.client=client;library.entry={fingerprint:'a'.repeat(64)};library.record=library.store.update(library.entry.fingerprint,'gateway',apps);
  library.selected='1';library.showCover=(id,blob)=>painted.push({id,blob});library.render=()=>{};
  return {library,client,requests,reads,writes,painted,pending,memory,get closes(){return closes;},get cancels(){return cancels;},get lists(){return lists;}};
}

test('pausing cancels only artwork and prevents rejected requests from restarting the cover pump',async()=>{
  const f=libraryFixture();f.library.loadCovers(f.library.epoch);await flush();
  assert.equal(f.requests.length,2);const cancels=f.cancels;f.library.pauseCovers();await flush();
  assert.equal(f.requests.length,2,'cancellation must not schedule the next two covers');
  assert.equal(f.closes,0,'the shared streaming client must stay connected');assert.equal(f.library.client,f.client);
  assert.equal(f.cancels,cancels+1);assert.equal(f.painted.length,0);assert.equal(f.writes.length,0);
  assert.equal(await f.library.refresh(),false);assert.equal(f.lists,0,'no catalog refresh while gameplay owns the connection');
  f.library.loadCovers(f.library.epoch);await flush();assert.equal(f.reads.length,2);
});
test('a late cache read cannot start artwork or paint after pause or client close',async()=>{
  for(const action of ['pauseCovers','closeClient']){
    const f=libraryFixture({cached:true});f.library.loadCovers(f.library.epoch);await flush();
    const tasks=f.pending.splice(0);f.library[action]();
    tasks[0].resolve(new Blob(['cached']));tasks[1].resolve(null);await flush();
    assert.equal(f.requests.length,0,action);assert.equal(f.painted.length,0,action);assert.equal(f.reads.length,2,action);
  }
});
test('late network success is ignored during gameplay; returning reuses covers and restores loading',async()=>{
  const f=libraryFixture();f.client.cancelArtwork=()=>{};
  f.library.loadCovers(f.library.epoch);await flush();const tasks=f.pending.splice(0);
  f.library.pauseCovers();tasks.forEach(task=>task.resolve(cover));await flush();
  assert.equal(f.painted.length,0);assert.equal(f.writes.length,0);assert.equal(f.requests.length,2);
  f.memory.set(f.library.coverKey('1'),new Blob(['retained']));
  f.library.resumeCovers();assert.equal(await f.library.refresh(),true);await flush();
  assert.equal(f.lists,1);assert.equal(f.painted[0].id,'1');assert.equal(f.requests.includes('1',2),false,'reuse cached artwork');
  assert.ok(f.requests.length>2,'uncached covers resume after returning');
  f.pending.splice(0).forEach(task=>task.resolve(cover));await flush();
  assert.ok(f.writes.length>0);f.library.pauseCovers();
});
test('a catalog response already in flight cannot render or restart covers after pause',async()=>{
  const f=libraryFixture(),task=deferred();let renders=0;
  f.client.listApps=()=>task.promise;f.library.render=()=>renders++;
  const refresh=f.library.refresh();f.library.pauseCovers();task.resolve({apps});await refresh;await flush();
  assert.equal(renders,0);assert.equal(f.reads.length,0);
});
test('replacing a cover run invalidates its callbacks without duplicate network requests',async()=>{
  const f=libraryFixture();f.library.loadCovers(f.library.epoch);await flush();
  f.library.loadCovers(f.library.epoch);await flush();
  assert.equal(f.requests.length,4);assert.equal(f.pending.length,2,'only the current run stays pending');
  f.library.pauseCovers();await flush();assert.equal(f.requests.length,4);
});
test('the real gateway cancellation clears artwork timers but preserves catalog and stream signaling',async()=>{
  const timers=new Map();let id=0;const sent=[];
  const client=new GatewayClient({request:async(type,payload)=>{sent.push(JSON.parse(payload.text));return {};},close(){}},
    {setTimeout:fn=>{timers.set(++id,fn);return id;},clearTimeout:key=>timers.delete(key)});
  client.ready=true;client.capabilities={artworkTransfer:'chunks-v1'};
  const f=libraryFixture();f.library.client=client;
  f.library.loadCovers(f.library.epoch);await flush();const catalog=client.listApps();
  assert.equal(timers.size,3);f.library.pauseCovers();await flush();
  assert.equal(timers.size,1);assert.equal(client.pending.size,1);assert.equal(client.ready,true);
  await client.start('1',{...defaults});
  client.receive({type:'message',text:JSON.stringify({version:1,type:'apps',apps})});await catalog;
  assert.equal(timers.size,0);assert.equal(sent.filter(m=>m.type==='get-app-artwork').length,2);
  assert.equal(sent.at(-1).type,'start-session');client.close();
});

function gameFixture({hidden=false,raf=true}={}){
  let id=0,time=0,exits=0;const frames=new Map(),timers=new Map(),starts=[],nodes=new Map();
  const scope={setTimeout:fn=>{timers.set(++id,fn);return id;},clearTimeout:key=>timers.delete(key),
    navigator:{},dispatchEvent(){},performance:{now:()=>time}};
  if(raf){scope.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};scope.cancelAnimationFrame=key=>frames.delete(key);}
  const document={hidden,getElementById:key=>{if(!nodes.has(key))nodes.set(key,{style:{},hidden:true,remove(){}});return nodes.get(key);}};
  const gateway={ready:true,subscribe:()=>()=>{},start:async(appId,settings)=>starts.push({appId,settings}),disconnectStream:async()=>{}};
  const media={prepare(){},close(){}},input={prepare(){},start(){},stop(){}},toasts=[];
  const game=new GameScreen({document,scope,storage:storage(),preferences:{load:()=>({...defaults})},gateway,onExit:()=>exits++,
    toast:(text,ms)=>toasts.push([text,ms]),factories:{media:()=>media,sampler:()=>({stop(){},snapshot:()=>null})}});
  game.init=()=>{game.input=input;game.overlay={terminate(){}};};
  game.startup={begin(){},finish(){},progress(){}};
  return {game,document,scope,starts,frames,timers,media,toasts,get exits(){return exits;},run(count,hz){for(let i=0;i<count;i++){
    time+=1000/hz;const first=frames.entries().next().value;if(!first)return;
    frames.delete(first[0]);first[1](time);
  }}};
}

test('the actual Play path uses menu samples and leaves no refresh callback during startup or gameplay',async()=>{
  for(const hz of [59.94,60,120]){
    const f=gameFixture();f.run(90,hz);
    assert.equal(f.game.play('1'),true);await flush();
    assert.equal(f.starts[0].settings.refreshRateX100,Math.round(hz*100),'menu estimate must survive session construction');
    assert.equal(f.frames.size,0,'no refresh sampling after Play');
    f.game.session.hostStreaming=true;f.game.session.playbackReady=true;f.game.session.finishStartup();
    assert.equal(f.game.inGame,true);assert.equal(f.frames.size,0);
    f.game.exit();assert.equal(f.exits,1,'reentrant session disposal must resume menus exactly once');assert.equal(f.frames.size,1,'resample only after returning to menus');
    f.game.destroy();assert.equal(f.frames.size,0,'destroy cancels the sampler');
  }
});
test('quick Play and missing RAF never wait for a frequency estimate',async()=>{
  for(const raf of [true,false]){
    const f=gameFixture({raf});assert.equal(f.game.play('1'),true);await flush();
    assert.equal(f.starts.length,1);assert.equal(f.starts[0].settings.refreshRateX100,6000);
    assert.equal(f.frames.size,0);f.game.destroy();
  }
});
test('hidden menus and late cancelled callbacks cannot restart sampling during a session',async()=>{
  const f=gameFixture({hidden:true});assert.equal(f.frames.size,0);
  f.document.hidden=false;f.game.visibility(false);assert.equal(f.frames.size,1);
  const late=[...f.frames.values()][0];f.document.hidden=true;f.game.visibility(true);
  assert.equal(f.frames.size,0);late(16.67);assert.equal(f.frames.size,0);
  f.document.hidden=false;f.game.visibility(false);f.run(50,59.94);f.game.play('1');await flush();
  f.game.visibility(false);assert.equal(f.frames.size,0);f.game.destroy();
});

test('a PC without HEVC says once that the game streams in H.264',async()=>{
  const f=gameFixture();assert.equal(f.game.play('1'),true);await flush();
  assert.equal(typeof f.media.onCodecFallback,'function','the game screen listens for the H.264 fallback');
  f.media.onCodecFallback('h264');
  assert.deepEqual(f.toasts,[['This PC does not encode HEVC. Streaming in H.264.',5000]]);
  f.game.destroy();
});
