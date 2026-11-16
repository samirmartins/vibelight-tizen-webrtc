// Restart and Exit confirmations. Actions are injected so tests never reload or
// close the TV app; production wires location.reload and the Tizen app API.
import {exitCurrentApplication} from '../src/tv-platform.mjs';

export class AppActions {
  constructor({document=globalThis.document,scope=globalThis,reload=null,exit=null,onStatus=()=>{}}={}){
    Object.assign(this,{document,scope,onStatus});
    this.reload=reload??(()=>scope.location?.reload?.());
    this.exit=exit??(()=>{exitCurrentApplication();return true;});
    this.active=null;this.listeners=[];
  }
  el(id){return this.document.getElementById(id);}
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.bind(this.el('restartAppBtn'),'click',()=>this.open('restart'));
    this.bind(this.el('cancelRestartApp'),'click',()=>this.close());
    this.bind(this.el('continueRestartApp'),'click',()=>this.confirm());
    this.bind(this.el('cancelExitApp'),'click',()=>this.close());
    this.bind(this.el('continueExitApp'),'click',()=>this.confirm());
    for(const id of ['restartAppDialog','exitAppDialog']){
      const dialog=this.el(id);
      if(dialog)dialog.addEventListener('cancel',event=>{event.preventDefault();this.close();});
      if(dialog)dialog.addEventListener('keydown',event=>{
        if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.close();}
        else if(event.key==='Enter'){event.preventDefault();event.stopPropagation();event.target?.click?.();}
      });
    }
    return this;
  }
  config(kind){
    return kind==='restart'
      ?{dialog:'restartAppDialog',overlay:'restartAppDialogOverlay',cancel:'cancelRestartApp'}
      :{dialog:'exitAppDialog',overlay:'exitAppDialogOverlay',cancel:'cancelExitApp'};
  }
  open(kind){
    if(this.active||!this.el(this.config(kind).dialog))return false;
    this.active=kind;
    const config=this.config(kind);
    this.el(config.overlay).style.display='flex';
    this.el(config.dialog).showModal();
    this.scope.isDialogOpen=true;
    this.el(config.cancel).focus();
    return true;
  }
  close(){
    if(!this.active)return false;
    const config=this.config(this.active);
    const dialog=this.el(config.dialog);
    if(dialog?.open)dialog.close();
    this.el(config.overlay).style.display='none';
    this.scope.isDialogOpen=false;this.active=null;
    return true;
  }
  confirm(){
    if(!this.active)return false;
    const kind=this.active;this.close();
    if(kind==='restart'){this.reload();return true;}
    this.exit();return true;
  }
  destroy(){this.close();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
