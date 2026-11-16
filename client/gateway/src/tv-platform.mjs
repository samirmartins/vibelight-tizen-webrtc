let platformApi=null;
export function isBackKey(event){return event.key==='Escape'||event.key==='GoBack'||event.key==='BrowserBack'||event.key==='10009'||event.keyCode===10009;}

// Exit only this application. No extra privilege, window.close fallback or other-app control.
export function exitCurrentApplication(beforeExit=()=>{},scope=globalThis){
  const api=scope.tizen?.application;
  if(typeof api?.getCurrentApplication!=='function')throw new Error('TV application API is unavailable');
  const app=api.getCurrentApplication();
  if(typeof app?.exit!=='function')throw new Error('TV application exit is unavailable');
  beforeExit();app.exit();
}

// Load Samsung's on-device API only for explicit menu discovery/Wake, never from the internet.
export async function tvNetworkInfo(scope=globalThis){
  if(!scope.webapis?.network){
    if(!scope.tizen||!scope.document)throw new Error('TV network API is unavailable');
    if(!platformApi)platformApi=new Promise((resolve,reject)=>{
      const script=scope.document.createElement('script');script.src='$WEBAPIS/webapis/webapis.js';
      const timer=scope.setTimeout(()=>{script.remove();reject(new Error('TV network API timed out'));},3000);
      script.onload=()=>{scope.clearTimeout(timer);resolve();};
      script.onerror=()=>{scope.clearTimeout(timer);script.remove();reject(new Error('TV network API unavailable'));};
      scope.document.head.append(script);
    });
    try{await platformApi;}catch(error){platformApi=null;throw error;}
  }
  const api=scope.webapis?.network;if(!api)throw new Error('TV network API is unavailable');
  return {ip:api.getIp(),mask:api.getSubnetMask()};
}
