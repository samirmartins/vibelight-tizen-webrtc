'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const bridge=fs.readFileSync('packaging/wol-bridge.js','utf8');
function harness(){
  const listeners=new Map(),timers=new Map(),nodes=[],sent=[],helpers=[];let next=0;
  const originalModule={native:true},originalMessage=()=>{},originalPromise=()=>{};
  const scope={Promise,Error,String,Object,Number,Array,Module:originalModule,handleMessage:originalMessage,
    handlePromiseMessage:originalPromise,isInGame:false,
    setTimeout(fn,ms){const id=++next;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);},
    addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},
    removeEventListener(type,fn){listeners.get(type)?.delete(fn);}};
  scope.window=scope;
  scope.document={createElement(tag){const node={tagName:tag,style:{},setAttribute(){},remove(){nodes.splice(nodes.indexOf(this),1);},
    contentWindow:{postMessage(message){sent.push(message);}}};return node;},body:{appendChild(node){nodes.push(node);}}};
  vm.runInNewContext(bridge,scope);

  return {scope,nodes,sent,timers,helpers,load(){scope.vibelightCreateWakeModule=callbacks=>{const helper={callbacks,disposed:false,wake(id,mac,broadcast){sent.push({id,mac,broadcast});},dispose(){this.disposed=true;}};helpers.push(helper);return helper;};nodes[0].onload();},fire(type){for(const fn of [...(listeners.get(type)??[])])fn({});},
    expire(ms){for(const [id,timer] of [...timers])if(timer.ms===ms){timers.delete(id);timer.fn();}},
    assertClean(){assert.equal(nodes.length,0);assert.equal(timers.size,0);for(const set of listeners.values())assert.equal(set.size,0);},
    assertGlobals(){assert.equal(scope.Module,originalModule);assert.equal(scope.handleMessage,originalMessage);assert.equal(scope.handlePromiseMessage,originalPromise);}};
}
const mac='12:34:56:78:9a:bc';
test('Wake is lazy and preserves every legacy global on the game page',async()=>{
 const h=harness();h.assertClean();h.assertGlobals();
 const wake=h.scope.vibelightWake(mac);await Promise.resolve();h.assertGlobals();
 assert.equal(h.nodes.length,1);const script=h.nodes[0];
 assert.equal(script.tagName,'script');
 assert.equal(script.src,'wol-module.js');assert.equal(h.sent.length,0);
 h.load();h.helpers[0].callbacks.ready();await Promise.resolve();assert.equal(h.sent.length,1);assert.equal(h.sent[0].mac,mac);
 h.helpers[0].callbacks.result(h.sent[0].id,true,'Wake packet sent');
 assert.equal(await wake,'Wake packet sent');h.assertClean();h.assertGlobals();
});
test('concurrent requests are correlated; duplicate and retired-runtime callbacks cannot settle them',async()=>{
 const h=harness(),a=h.scope.vibelightWake(mac),b=h.scope.vibelightWake('12:34:56:78:9a:de');
 assert.equal(h.nodes.length,1);h.load();const helper=h.helpers[0];
 helper.callbacks.ready();helper.callbacks.ready();await Promise.resolve();
 assert.equal(h.sent.length,2);assert.notEqual(h.sent[0].id,h.sent[1].id);
 helper.callbacks.result(99999,true,'unknown');assert.equal(h.nodes.length,1);
 helper.callbacks.result(h.sent[1].id,true,'second');assert.equal(await b,'second');
 helper.callbacks.result(h.sent[1].id,true,'duplicate');assert.equal(h.nodes.length,1);
 helper.callbacks.result(h.sent[0].id,true,'first');assert.equal(await a,'first');h.assertClean();assert.equal(helper.disposed,true);
 const c=h.scope.vibelightWake(mac);h.load();const current=h.helpers[1];
 helper.callbacks.failed();current.callbacks.ready();await Promise.resolve();
 current.callbacks.result(h.sent[2].id,true,'new');assert.equal(await c,'new');h.assertClean();
});
test('load error, abort and initialization timeout each clean up and allow a new load',async()=>{
 for(const mode of ['load','abort','timeout']){
  const h=harness(),wake=h.scope.vibelightWake(mac),rejection=assert.rejects(wake,/helper|initialize/i);await Promise.resolve();
  const script=h.nodes[0];
  if(mode==='load')script.onerror();else if(mode==='abort'){h.load();h.helpers[0].callbacks.failed();}else h.expire(12000);
  await rejection;h.assertClean();
  const retry=h.scope.vibelightWake(mac);await Promise.resolve();const current=h.nodes[0];assert.notEqual(current,script);h.load();const helper=h.helpers[h.helpers.length-1];
  helper.callbacks.ready();await Promise.resolve();helper.callbacks.result(h.sent[0].id,true,'retry');
  assert.equal(await retry,'retry');h.assertClean();
 }
});
test('a missing operation response and a page exit release every pending operation',async()=>{
 for(const mode of ['timeout','pagehide','gameplay']){
  const h=harness(),wake=h.scope.vibelightWake(mac),rejection=assert.rejects(wake,/timed out|closed|stream/i);await Promise.resolve();
  h.load();h.helpers[0].callbacks.ready();await Promise.resolve();
  if(mode==='timeout')h.expire(5000);else if(mode==='pagehide')h.fire('pagehide');
  if(mode==='gameplay'){
   // vibelight-game-state uses CustomEvent.detail in production.
   h.scope.isInGame=true;h.fire('vibelight-game-state');
  }
  await rejection;h.assertClean();
 }
});
test('bad MAC and gameplay are rejected without creating any runtime',async()=>{
 const h=harness();await assert.rejects(h.scope.vibelightWake('invalid'),/MAC/i);h.assertClean();
 h.scope.isInGame=true;await assert.rejects(h.scope.vibelightWake(mac),/stream|menu/i);h.assertClean();
});

test('the TV subnet broadcast travels with the request to the helper, and a bad one is refused',async()=>{
 const h=harness();
 await assert.rejects(h.scope.vibelightWake(mac,'not an address'),/broadcast/i);
 const wake=h.scope.vibelightWake(mac,'192.168.3.255');await Promise.resolve();
 h.load();h.helpers[0].callbacks.ready();await Promise.resolve();
 assert.equal(h.sent[0].broadcast,'192.168.3.255');
 h.helpers[0].callbacks.result(h.sent[0].id,true,'Wake packet sent');await wake;
 const plain=h.scope.vibelightWake(mac);await Promise.resolve();
 h.load();h.helpers[h.helpers.length-1].callbacks.ready();await Promise.resolve();
 assert.equal(h.sent.at(-1).broadcast,'','without it the global broadcast is used');
 h.helpers[h.helpers.length-1].callbacks.result(h.sent.at(-1).id,true,'ok');await plain;
});
