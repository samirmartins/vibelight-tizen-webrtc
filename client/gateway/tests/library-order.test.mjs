// The library list: filter, order (running game, favorites, then the title) and descending sort match WASM 4.0.7.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {LibraryStore} from '../src/library-store.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';

function wasmList(){
  const source=reference.current.read('platform/console-library.js');
  const text=source.slice(source.indexOf('  function list() {'),source.indexOf('  function render('));
  const context=vm.createContext({});
  vm.runInContext(`(function(){var record,apps,filter,host,el;${text};this.run=function(state){record=function(){return state.record;};apps=state.apps;filter=state.filter;host=state.host;el=function(){return {checked:state.descending};};return list();};}).call(this);`,context);
  return context.run;
}

const TITLES=['Zelda','alpha','Alpha','Beta 10','Beta 2','Beta 1','Ärger','Doom','doom','Forza','Gears 3','Gears 20','Halo','Ōkami','Portal','Quake'];
function scenario(seed){
  let x=seed;const next=()=>{x=(x*1103515245+12345)&0x7fffffff;return x/0x7fffffff;};
  const apps=TITLES.filter(()=>next()>.15).map((title,index)=>({id:index+1,title}));
  const pick=()=>apps.filter(()=>next()>.6).map(app=>app.id);
  const favorites=pick(),recent=pick().sort(()=>next()-.5);
  const running=next()>.4&&apps.length?apps[Math.floor(next()*apps.length)].id:0;
  return {apps,favorites,recent,running,descending:next()>.5};
}

test('every filter, order and direction gives the release list',{skip},()=>{
  const wasm=wasmList();
  for(let seed=1;seed<=60;seed++){
    const s=scenario(seed);
    for(const filter of ['all','favorites','recent']){
      const expected=wasm({apps:s.apps,filter,descending:s.descending,record:{favorites:s.favorites,recent:s.recent},host:{currentGame:s.running||0}}).map(app=>String(app.id));
      const store=new LibraryStore({getItem:()=>null,setItem(){},removeItem(){}});
      const record={apps:s.apps.map(app=>({id:String(app.id),title:app.title,running:app.id===s.running})),
        favorites:s.favorites.map(String),recent:s.recent.map(String)};
      assert.deepEqual(store.list(record,filter,s.descending).map(app=>app.id),expected,`seed ${seed} ${filter} ${s.descending?'descending':'ascending'}`);
    }
  }
});
