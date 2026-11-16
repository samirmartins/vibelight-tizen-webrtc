// Synthetic canonical glue, injected into the real private factory template.
// No real WASM or socket is executed. Native API access must stay top-level.
var JSEvents={eventHandlers:[],registerOrRemoveHandler:function(handler){
 handler.target.addEventListener(handler.type,handler.fn);this.eventHandlers.push(handler);
},removeAllEventListeners:function(){this.eventHandlers.forEach(function(h){h.target.removeEventListener(h.type,h.fn);});this.eventHandlers=[];}};
window.__wolWorkersLive=(window.__wolWorkersLive||0)+1;
var terminated=false,PThread={terminateAllThreads:function(){if(!terminated){terminated=true;window.__wolWorkersLive--;}}};
var shouldRunNow=true,mode=window.__wolMode,mainReady=false;
Module.preRun.forEach(function(callback){callback();});
if(mode==='abort')Module.onAbort();
else{
 if(shouldRunNow){
  var canvas=document.getElementById('wasm_module');
  ['mousedown','keydown'].forEach(function(type){JSEvents.registerOrRemoveHandler({target:canvas,type:type,fn:function(){window.__legacyInputs++;}});});
  JSEvents.registerOrRemoveHandler({target:document,type:'pointerlockchange',fn:function(){window.__legacyInputs++;}});
  mainReady=true;
 }
 Module.wakeOnLan=function(id,mac,broadcast){
  if(!mainReady)throw Error('main was not initialized');
  window.__wolInvocations.push({mac:mac,broadcast:broadcast,mainReady:mainReady,script:Module.mainScriptUrlOrBlob,wasm:Module.locateFile('moonlight-wasm.wasm'),native:window.tizentvwasm});
  if(mode==='throw')throw Error('Synthetic binding failure');
  handlePromiseMessage(id,'resolve','Wake packet sent');
 };
 Module.postRun.forEach(function(callback){callback();});
}
