// Derived at packaging time from the hash-verified canonical Emscripten glue.
// All legacy globals remain lexical. Pthread workers load the unmodified glue.
(function(){
  var base=new URL('.',document.currentScript.src).href;
  window.vibelightCreateWakeModule=function(callbacks){
    var disposed=false,ready=false;
    function dispose(){
      disposed=true;ready=false;
      if(typeof JSEvents!=='undefined')JSEvents.removeAllEventListeners();
      if(typeof PThread!=='undefined')PThread.terminateAllThreads();
    }
    var handleMessage=function(){};
    var handlePromiseMessage=function(id,type,message){
      if(disposed||(type!=='resolve'&&type!=='reject'))return;
      // Return to the pthread proxy before releasing its worker/stack.
      Promise.resolve().then(function(){
        if(!disposed)callbacks.result(id,type==='resolve',String(message||'').slice(0,1024));
      });
    };
    var Module={
      mainScriptUrlOrBlob:base+'wake-helper.js',
      locateFile:function(path){return base+path;},
      preRun:[function(){
        // The Wake helper registers no input events; block any the runtime might add.
        JSEvents.registerOrRemoveHandler=function(){return 0;};
        if(disposed){shouldRunNow=false;dispose();}
      }],
      postRun:[function(){if(disposed){dispose();return;}ready=true;callbacks.ready();}],
      onAbort:function(){if(!disposed)callbacks.failed();dispose();}
    };
    try{
/* @CANONICAL_GLUE@ */
    }catch(error){dispose();throw error;}
    return {wake:function(id,mac,broadcast){
      if(disposed||!ready)throw new Error('Wake helper is not ready');
      Module.wakeOnLan(id,mac,typeof broadcast==='string'?broadcast:'');
    },dispose:dispose};
  };
})();
