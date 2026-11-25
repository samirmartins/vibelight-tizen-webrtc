// Quit Running App: the gateway already cancels the host app through
// stop-host-session even without an active stream. This view only asks for
// confirmation, sends one request and waits for host-session-status.
import {HOST_STOP_TIMEOUT_MS} from '../src/gateway-client.mjs';
export class QuitRunningApp {
  constructor({document=globalThis.document,scope=globalThis,gateway=()=>null,record=()=>null,
    onRefresh=()=>{},clock=globalThis,timeoutMs=HOST_STOP_TIMEOUT_MS,toast=()=>{}}={}){
    Object.assign(this,{document,scope,gateway,record,onRefresh,clock,timeoutMs,toast});
    this.active=false;this.pending=false;this.timer=null;this.unsubscribe=null;this.listeners=[];
    this.mode='quit';this.switchApp=null;this.onSwitch=null;
  }
  el(id){return this.document.getElementById(id);}
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  runningApp(){try{return this.record()?.apps?.find(app=>app.running===true)??null;}catch(_){return null;}}
  client(){try{return this.gateway();}catch(_){return null;}}
  sync(){
    const button=this.el('quitRunningAppBtn');
    if(!button)return false;
    const visible=Boolean(this.runningApp()&&this.client()?.ready);
    button.style.display=visible?'':'none';
    return visible;
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.bind(this.el('quitRunningAppBtn'),'click',()=>this.open());
    this.bind(this.el('cancelQuitApp'),'click',()=>this.close());
    this.bind(this.el('continueQuitApp'),'click',()=>this.confirm());
    const dialog=this.el('quitAppDialog');
    if(dialog){
      dialog.addEventListener('cancel',event=>{event.preventDefault();this.close();});
      dialog.addEventListener('keydown',event=>{
        if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.close();}
        else if(event.key==='Enter'){event.preventDefault();event.stopPropagation();event.target?.click?.();}
      });
    }
    return this;
  }
  status(text){const node=this.el('quitAppDialogText');if(node)node.textContent=text;}
  open(){
    if(this.active||this.pending)return false;
    const app=this.runningApp(),client=this.client();
    if(!app||!client?.ready){this.status('No app is currently running.');return false;}
    this.mode='quit';this.switchApp=null;this.onSwitch=null;
    this.app=app;this.active=true;this.pending=false;
    this.status(`Quit "${app.title}" on the PC?`);
    this.el('quitAppDialogOverlay').style.display='flex';
    this.el('quitAppDialog').showModal();
    this.scope.isDialogOpen=true;
    this.el('cancelQuitApp').focus();
    this.el('continueQuitApp').disabled=false;
    this.unsubscribe=client.subscribe?.(message=>this.receive(message))??null;
    return true;
  }
  openSwitch(appToStart,currentApp,onConfirm=()=>{}){
    if(this.active||this.pending)return false;
    const client=this.client();
    if(!appToStart?.title||!currentApp?.title||!client?.ready){
      this.status('The gateway is not connected.');return false;
    }
    this.mode='switch';this.app=currentApp;this.switchApp=appToStart;this.onSwitch=onConfirm;
    this.active=true;this.pending=false;this.unsubscribe=null;
    const text=`${currentApp.title} is already running. Would you like to quit it and start ${appToStart.title}?`;
    this.status(this.scope.MenuI18n?.text?.(text)??text);
    this.el('quitAppDialogOverlay').style.display='flex';
    this.el('quitAppDialog').showModal();
    this.scope.isDialogOpen=true;
    this.el('cancelQuitApp').focus();
    this.el('continueQuitApp').disabled=false;
    return true;
  }
  close(){
    if(!this.active&&!this.pending)return false;
    this.unsubscribe?.();this.unsubscribe=null;
    this.request=null;
    this.clock.clearTimeout(this.timer);this.timer=null;
    const dialog=this.el('quitAppDialog');
    if(dialog?.open)dialog.close();
    this.el('quitAppDialogOverlay').style.display='none';
    this.scope.isDialogOpen=false;
    this.active=false;this.pending=false;
    this.mode='quit';this.switchApp=null;this.onSwitch=null;
    return true;
  }
  confirm(){
    if(!this.active||this.pending)return false;
    if(this.mode==='switch'){
      const callback=this.onSwitch;this.close();callback?.();return true;
    }
    const client=this.client();
    if(!client?.ready||typeof client.endHostGame!=='function'){this.status('The gateway is not connected.');return false;}
    this.pending=true;
    const token={};this.request=token;
    this.el('continueQuitApp').disabled=true;
    this.status(`Stopping "${this.app.title}" on the PC…`);
    this.timer=this.clock.setTimeout(()=>{if(this.pending)this.fail('The host did not confirm the stop.');},this.timeoutMs);
    try{
      Promise.resolve(client.endHostGame()).catch(error=>{
        if(this.request===token&&this.pending)this.fail(String(error?.message??error??'Could not stop the app.'));
      });
    }catch(error){this.fail(String(error?.message??error??'Could not stop the app.'));}
    return true;
  }
  receive(message){
    if(!this.active||!this.pending||this.mode!=='quit')return;
    if(message?.type==='connection-closed'||message?.type==='error'&&message.requestType==='stop-host-session'){
      this.fail(String(message.message??'Could not stop the app.'));return;
    }
    if(message?.type!=='host-session-status')return;
    if(message.state==='stopping'){this.status(`Stopping "${this.app.title}" on the PC…`);return;}
    if(message.state==='stopped'){this.success();return;}
    if(message.state==='failed'||message.state==='error')this.fail(String(message.message??message.detail??'Could not stop the app.'));
  }
  success(){
    if(!this.active)return;
    const title=this.app?.title;
    this.close();
    if(title)this.toast('Successfully quit '+title,2500);
    this.onRefresh();
    this.sync();
  }
  fail(text){
    if(!this.active)return;
    this.pending=false;
    this.clock.clearTimeout(this.timer);this.timer=null;
    this.status(text);
    this.el('continueQuitApp').disabled=false;
    this.el('cancelQuitApp').focus();
  }
  destroy(){this.close();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
