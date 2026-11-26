'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const template=fs.readFileSync('packaging/wol-module.template.js','utf8');
const core=`var JSEvents={registerOrRemoveHandler:function(){controls.installed++;},removeAllEventListeners:function(){controls.removed++;}};
var PThread={terminateAllThreads:function(){controls.live=0;controls.terminated++;}};
var shouldRunNow=true;controls.live++;
controls.complete=function(){
 controls.live++;
 Module.preRun.forEach(function(fn){fn();});
 if(shouldRunNow){controls.main++;JSEvents.registerOrRemoveHandler({});}
 Module.wakeOnLan=function(id,mac,broadcast){controls.args={id:id,mac:mac,broadcast:broadcast};
  controls.workerProxy=true;handlePromiseMessage(id,'resolve','Wake packet sent');controls.workerProxy=false;};
 Module.postRun.forEach(function(fn){fn();});
};
controls.abort=function(){Module.onAbort();};
controls.paths={worker:Module.mainScriptUrlOrBlob,wasm:Module.locateFile('moonlight-wasm.wasm')};`;
function factory(){
 const controls={installed:0,removed:0,terminated:0,main:0,live:0,workerProxy:false},module={page:true},message=()=>{},promise=()=>{};
 const scope={controls,URL,Promise,Error,Module:module,handleMessage:message,handlePromiseMessage:promise,
  document:{currentScript:{src:'file:///package/wol-module.js'}}};scope.window=scope;
 vm.runInNewContext(template.replace('/* @CANONICAL_GLUE@ */',core),scope);
 const events=[];
 const helper=scope.vibelightCreateWakeModule({ready:()=>events.push('ready'),failed:()=>events.push('abort'),
  result:(...args)=>{assert.equal(controls.workerProxy,false,'pthread proxy must finish before teardown');events.push(args);}});
 return {controls,helper,events,check(){assert.equal(scope.Module,module);assert.equal(scope.handleMessage,message);assert.equal(scope.handlePromiseMessage,promise);}};
}
test('factory keeps Module/message callbacks private and blocks legacy input registration before main',async()=>{
 const f=factory();f.check();assert.throws(()=>f.helper.wake(1,'12:34:56:78:9a:bc'),/not ready/);
 f.controls.complete();assert.equal(f.controls.main,1);assert.equal(f.controls.installed,0);assert.deepEqual(f.events,['ready']);
 f.helper.wake(7,'12:34:56:78:9a:bc');await Promise.resolve();
 assert.deepEqual(f.events[1],[7,true,'Wake packet sent']);assert.equal(f.controls.args.broadcast,'','no subnet broadcast given: the global one only');
 f.helper.wake(8,'12:34:56:78:9a:bc','192.168.3.255');await Promise.resolve();
 assert.equal(f.controls.args.broadcast,'192.168.3.255','the TV subnet broadcast reaches the native call, as in WASM 4.0.7');
 assert.deepEqual({...f.controls.paths},{worker:'file:///package/moonlight-wasm.js',wasm:'file:///package/moonlight-wasm.wasm'});
 f.helper.dispose();assert.equal(f.controls.live,0);f.check();
});
test('cancelling initialization prevents late main/ready and cleans workers created by a late completion',()=>{
 const f=factory();f.helper.dispose();f.controls.complete();
 assert.equal(f.controls.main,0);assert.equal(f.controls.installed,0);assert.equal(f.controls.live,0);assert.deepEqual(f.events,[]);
 assert.throws(()=>f.helper.wake(1,'12:34:56:78:9a:bc'),/not ready/);f.check();
});
test('abort releases workers and a retired response cannot settle a later request',async()=>{
 const f=factory();f.controls.complete();f.helper.wake(1,'12:34:56:78:9a:bc');f.controls.abort();
 await Promise.resolve();assert.deepEqual(f.events,['ready','abort']);assert.equal(f.controls.live,0);f.check();
});
