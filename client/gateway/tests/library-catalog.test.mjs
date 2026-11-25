import test from 'node:test';
import assert from 'node:assert/strict';
import {GatewayClient} from '../src/gateway-client.mjs';
import {LibraryScreen} from '../ui/library-screen.mjs';

function fixture(){
  const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
  const timers=new Map();let next=0;
  const clock={setTimeout(fn){timers.set(++next,fn);return next;},clearTimeout(id){timers.delete(id);}};
  const requests=[],network={request:async(type,payload)=>{requests.push({type,payload});return {};},close(){}};
  const client=new GatewayClient(network,clock);client.ready=true;
  const statuses=[],renders=[];
  const library=new LibraryScreen({document:{},storage,trust:{},clientFactory:()=>client,cache:{}});
  library.client=client;library.entry={fingerprint:'a'.repeat(64)};
  library.status=text=>statuses.push(text);library.render=()=>renders.push(library.items());library.loadCovers=()=>{};
  return {library,client,timers,statuses,renders,requests,
    respond:message=>client.receive({type:'message',text:JSON.stringify({version:1,...message})})};
}
const apps=[{id:'7',title:'Alpha',artworkAvailable:true,running:false},{id:'8',title:'Beta',artworkAvailable:false,running:true}];
async function load(f,entries=apps){const pending=f.library.refresh();f.respond({type:'apps',sourceId:'synthetic-host',apps:entries});return pending;}

test('the actual gateway envelope reaches the library without changing the client contract',async()=>{
  const f=fixture();assert.equal(await load(f),true);
  assert.deepEqual(f.library.record.apps,apps);assert.equal(f.library.focusId,'7');assert.equal(f.library.selected,'7');
  assert.deepEqual(f.renders.at(-1),[apps[1],apps[0]],'the running game is listed first, as in the release');assert.equal(f.statuses.at(-1),'PC online · 2 games');
  assert.deepEqual(JSON.parse(f.requests[0].payload.text),{version:1,type:'get-apps'});
  assert.equal(f.client.pending.size,0);assert.equal(f.timers.size,0);f.client.close();
});
test('an empty apps array is a valid catalog and clears the previous cards',async()=>{
  const f=fixture();await load(f);
  assert.equal(await load(f,[]),true);assert.deepEqual(f.library.record.apps,[]);
  assert.deepEqual(f.renders.at(-1),[]);assert.equal(f.library.selected,null);
  assert.equal(f.statuses.at(-1),'PC online · 0 games');f.client.close();
});
test('malformed catalogs cannot replace the previous valid library',async()=>{
  const f=fixture();assert.equal(await load(f),true);const original=f.library.record,renders=f.renders.length;
  for(const invalid of [undefined,null,{},'not a catalog',[apps[0],apps[0]],[{id:'7',title:123}]]){
    const pending=f.library.refresh();f.respond({type:'apps',apps:invalid});
    assert.equal(await pending,false);assert.equal(f.library.record,original);
    assert.equal(f.renders.length,renders);assert.equal(f.statuses.at(-1),'Games unavailable · Use Refresh PC and library.');
    assert.equal(f.client.pending.size,0);assert.equal(f.timers.size,0);
  }
  f.client.close();
});
test('refresh preserves favorite and focus while updating the actual running app',async()=>{
  const f=fixture();assert.equal(await load(f),true);
  f.library.store.favorite(f.library.record,'7');f.library.store.select(f.library.record,'8');
  const changed=apps.map(app=>({...app,running:app.id==='7'}));
  assert.equal(await load(f,changed),true);assert.deepEqual(f.library.record.favorites,['7']);
  assert.equal(f.library.selected,'8');assert.equal(f.library.record.apps.find(app=>app.id==='7').running,true);
  let launched;f.library.onLaunch=(app,current)=>{launched={app,current};};
  assert.equal(f.library.launchSelected(),true);assert.equal(launched.app.id,'8');assert.equal(launched.current.id,'7');
  f.library.selected='7';assert.equal(f.library.launchSelected(),true);assert.equal(launched.current,null);
  f.client.close();
});
test('a gateway error keeps the previous catalog and a later refresh succeeds',async()=>{
  const f=fixture();assert.equal(await load(f),true);const original=f.library.record;
  const pending=f.library.refresh();f.respond({type:'error',requestType:'get-apps',message:'Synthetic host unavailable'});
  assert.equal(await pending,false);assert.equal(f.library.record,original);
  assert.equal(f.statuses.at(-1),'Games unavailable · Use Refresh PC and library.');
  assert.equal(await load(f,[apps[0]]),true);assert.equal(f.library.record.apps.length,1);
  assert.equal(f.timers.size,0);f.client.close();
});

test('Refresh after a gateway outage reconnects once and preserves the prior catalog until a reply',async()=>{
  const f=fixture();
  await load(f);
  const previous=f.library.record;
  let connectAttempts=0;
  f.client.ready=false;
  f.client.connect=async()=>{connectAttempts++;f.client.ready=true;};
  const pending=f.library.refresh();
  assert.equal(f.library.refresh(),pending);
  assert.equal(f.library.record,previous);
  await Promise.resolve();
  f.respond({type:'apps',apps:[apps[1]]});
  assert.equal(await pending,true);
  assert.equal(connectAttempts,1);
  assert.deepEqual(f.library.record.apps,[apps[1]]);
  f.client.close();
});
