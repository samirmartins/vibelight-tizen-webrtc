// Real staged shell, bridge and factory; only the canonical glue/UDP is synthetic.
(async function(){
 var checks=[];
 function verify(ok,message){if(!ok)throw Error(message);checks.push(message);}
 var sentinel={page:true},message=function(){},promise=function(){},nativeClicks=0;
 window.Module=sentinel;window.handleMessage=message;window.handlePromiseMessage=promise;
 window.__legacyInputs=0;window.__wolInvocations=[];window.tizentvwasm={nativeSocketApi:true};
 var video=document.getElementById('wasm_module');
 video.addEventListener('mousedown',function(){nativeClicks++;});
 function clean(){
  verify(!document.querySelector('script[src="wol-module.js"]'),'helper script disposed');
  verify(!window.__wolWorkersLive,'all helper workers terminated');
  verify(window.Module===sentinel&&window.handleMessage===message&&window.handlePromiseMessage===promise,'WebRTC globals untouched');
  verify(!document.querySelector('iframe')&&!document.querySelector('script[src="moonlight-wasm.js"]'),'no iframe or global legacy runtime');
 }
 var result;
 try{
  verify(!!window.__vibelightShell,'real packaged shell booted');clean();
  for(var mode of ['success','abort','success','throw','success']){
   window.__wolMode=mode;
   var wake=window.vibelightWake('12:34:56:78:9a:bc');
   if(mode==='success')verify(await wake==='Wake packet sent','successful result after main initialization');
   else{var error=null;try{await wake;}catch(reason){error=reason;}verify(!!error,'failure allows a fresh next load');}
   video.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));
   document.dispatchEvent(new Event('pointerlockchange'));clean();
  }
  verify(window.__wolInvocations.length===4,'each retry initializes its own private module');
  verify(window.__wolInvocations.every(function(call){return call.mac==='12:34:56:78:9a:bc'&&call.broadcast===''&&call.mainReady&&call.native===window.tizentvwasm&&call.script.endsWith('/moonlight-wasm.js')&&call.wasm.endsWith('/moonlight-wasm.wasm');}),'original wake arguments, canonical workers and top-level native API preserved');
  verify(nativeClicks===5&&window.__legacyInputs===0,'legacy callbacks never intercept the native mouse');
  window.isInGame=true;var rejected=false;
  try{await window.vibelightWake('12:34:56:78:9a:bc');}catch(_){rejected=true;}
  verify(rejected,'gameplay cannot start the helper');window.isInGame=false;clean();
  result={status:'PASS',code:'WOL_ISOLATION_FILE_OK',checks:checks,synthetic_wasm:true,wgt_generated:false};
 }catch(error){result={status:'FAIL',message:String(error.stack||error),checks:checks};}
 document.documentElement.setAttribute('data-wol-result',JSON.stringify(result));
})();
