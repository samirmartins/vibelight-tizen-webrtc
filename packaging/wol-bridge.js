// Wake-only bridge. A private factory contains the canonical runtime's globals
// and disables its event registration, retaining top-level Samsung socket access.
(function(){
  var runtime=null,seq=1;
  function dispose(run){
    if(runtime!==run)return;
    runtime=null;clearTimeout(run.timer);
    window.removeEventListener('pagehide',run.close);
    window.removeEventListener('vibelight-game-state',run.game);
    run.script.remove();
    try{run.helper&&run.helper.dispose();}catch(_){/* Callback/input isolation is already in force. */}
  }
  function fail(run,message){
    if(runtime!==run)return;
    var pending=run.pending;run.pending={};dispose(run);
    Object.keys(pending).forEach(function(id){
      clearTimeout(pending[id].timer);pending[id].reject(new Error(message));
    });
  }
  function send(run,id){
    var op=run.pending[id];if(!op||op.sent)return;
    if(window.isInGame){fail(run,'Wake is only available outside a stream');return;}
    op.sent=true;
    op.timer=setTimeout(function(){fail(run,'Wake request timed out');},5000);
    try{run.helper.wake(Number(id),op.mac,op.broadcast);}
    catch(error){settle(run,Number(id),false,error.message||'Wake failed');}
  }
  function settle(run,id,ok,message){
    if(runtime!==run||!Number.isSafeInteger(id)||typeof ok!=='boolean'||typeof message!=='string')return;
    var op=run.pending[id];if(!op||!op.sent)return;
    delete run.pending[id];clearTimeout(op.timer);
    if(!Object.keys(run.pending).length)dispose(run);
    if(ok)op.resolve(message);else op.reject(new Error(message||'Wake failed'));
  }
  function create(){
    var run={script:document.createElement('script'),pending:{},ready:false,helper:null};
    runtime=run;
    run.script.src='wol-module.js';
    run.script.onerror=function(){fail(run,'Wake helper script could not load');};
    run.close=function(){fail(run,'Wake helper closed');};
    run.game=function(){if(window.isInGame)fail(run,'Wake is only available outside a stream');};
    run.script.onload=function(){
      if(runtime!==run)return;
      var factory=window.vibelightCreateWakeModule;delete window.vibelightCreateWakeModule;
      if(typeof factory!=='function'){fail(run,'Wake helper factory is missing');return;}
      try{
        var helper=factory({ready:function(){
          // Factories may initialize synchronously; wait until helper is assigned.
          Promise.resolve().then(function(){
            if(runtime!==run||run.ready)return;
            run.ready=true;clearTimeout(run.timer);
            Object.keys(run.pending).forEach(function(id){send(run,id);});
          });
        },failed:function(){fail(run,'Wake helper failed to initialize or aborted');},
        result:function(id,ok,message){settle(run,id,ok,message);}});
        if(runtime===run)run.helper=helper;else helper.dispose();
      }catch(_){fail(run,'Wake helper failed to initialize');}
    };
    window.addEventListener('pagehide',run.close);
    window.addEventListener('vibelight-game-state',run.game);
    run.timer=setTimeout(function(){fail(run,'Wake helper did not initialize');},12000);
    return run;
  }
  window.vibelightWake=function(mac,broadcast){
    if(window.isInGame)return Promise.reject(new Error('Wake is only available outside a stream'));
    if(typeof mac!=='string'||!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)||
        /^00(:00){5}$/i.test(mac)||(parseInt(mac.slice(0,2),16)&1))return Promise.reject(new Error('Invalid MAC'));
    // The TV subnet broadcast: a dotted IPv4 address, or nothing for the global broadcast only.
    if(broadcast===undefined||broadcast===null)broadcast='';
    if(typeof broadcast!=='string'||(broadcast!==''&&!/^(\d{1,3}\.){3}\d{1,3}$/.test(broadcast)))return Promise.reject(new Error('Invalid broadcast address'));
    return new Promise(function(resolve,reject){
      var run=runtime||create(),id=seq++;
      run.pending[id]={mac:mac,broadcast:broadcast,resolve:resolve,reject:reject,timer:null,sent:false};
      if(run.ready)send(run,id);
      else if(!run.attached){run.attached=true;
        try{document.body.appendChild(run.script);}catch(_){fail(run,'Wake helper script could not load');}
      }
    });
  };
})();
