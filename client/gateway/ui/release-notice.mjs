// Reuse the canonical warning dialog; keep its focus/style ownership local.
export class ReleaseNotice {
  constructor({document=globalThis.document,scope=globalThis,canShow=()=>false}={}){
    Object.assign(this,{document,scope,canShow});this.ownsDialog=false;this.listeners=[];
  }
  el(id){return this.document.getElementById(id);}
  mount(){
    if(this.mounted)return this;this.mounted=true;
    const bind=(node,type,fn)=>{node?.addEventListener(type,fn);this.listeners.push(()=>node?.removeEventListener(type,fn));};
    bind(this.el('closeWarning'),'click',()=>this.close());
    bind(this.el('warningDialog'),'cancel',event=>{if(this.ownsDialog){event.preventDefault();this.close();}});
    bind(this.el('warningDialog'),'close',()=>{if(this.ownsDialog&&!this.el('warningDialog').open)this.restore();});
    return this;
  }
  show(release){
    if(this.ownsDialog||!this.canShow()||this.scope.isDialogOpen||this.document.querySelector('dialog[open]'))return false;
    const dialog=this.el('warningDialog'),overlay=this.el('warningDialogOverlay'),text=this.el('warningDialogText');
    if(!dialog||!overlay||!text)return false;
    const locale=this.scope.MenuI18n?.locale?.()??'en';
    const titles={en:'Update available','pt-BR':'Atualização disponível',es:'Actualización disponible'};
    const messages={en:`VibeLight WebRTC ${release.version} is available.\nUpdate the TV app and PC gateway together.`,
      'pt-BR':`VibeLight WebRTC ${release.version} disponível.\nAtualize o app da TV e o gateway do PC juntos.`,
      es:`VibeLight WebRTC ${release.version} disponible.\nActualiza la app de TV y el gateway del PC juntos.`};
    this.previousFocus=this.document.activeElement;
    this.saved={top:dialog.style.top,bottom:dialog.style.bottom,transform:dialog.style.transform,display:overlay.style.display,
      whiteSpace:text.style.whiteSpace,overflowWrap:text.style.overflowWrap,wordBreak:text.style.wordBreak};
    this.ownsDialog=true;
    try{
      dialog.style.top='50%';dialog.style.bottom='auto';dialog.style.transform='translateY(-50%)';
      text.style.whiteSpace='pre-line';text.style.overflowWrap='break-word';text.style.wordBreak='break-word';
      this.el('warningDialogTitle').textContent=titles[locale]??titles.en;
      text.textContent=(messages[locale]??messages.en)+'\n'+release.url;
      overlay.style.display='flex';dialog.showModal();this.scope.isDialogOpen=true;
      this.el('closeWarning').focus();return true;
    }catch(_){this.close();return false;}
  }
  restore(){
    if(!this.ownsDialog)return false;
    this.ownsDialog=false;
    const dialog=this.el('warningDialog'),overlay=this.el('warningDialogOverlay'),text=this.el('warningDialogText');
    if(dialog&&this.saved)for(const key of ['top','bottom','transform'])dialog.style[key]=this.saved[key];
    if(overlay)overlay.style.display=this.saved?.display??'none';
    if(text&&this.saved){text.style.whiteSpace=this.saved.whiteSpace;text.style.overflowWrap=this.saved.overflowWrap;text.style.wordBreak=this.saved.wordBreak;}
    this.saved=null;this.scope.isDialogOpen=!!this.document.querySelector('dialog[open]');
    if(this.previousFocus?.isConnected&&!this.document.querySelector('dialog[open]'))this.previousFocus.focus();
    this.previousFocus=null;return true;
  }
  close(){
    if(!this.ownsDialog)return false;
    try{const dialog=this.el('warningDialog');if(dialog?.open)dialog.close();}finally{this.restore();}
    return true;
  }
  destroy(){this.close();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
