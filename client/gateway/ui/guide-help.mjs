// Static guide/help dialogs: QR, online guide address and the controls list.
// No network request is made by opening them; the QR is a packaged asset.
export class GuideHelp {
  constructor({document=globalThis.document,scope=globalThis,onClose=()=>{},identity=null}={}){
    Object.assign(this,{document,scope,onClose,identity});this.listeners=[];this.active=null;this.focus=0;
  }
  el(id){return this.document.getElementById(id);}
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.bind(this.el('navigationGuideBtn'),'click',()=>{this.el('navigationGuideBtn').focus();this.openGuide();});
    this.bind(this.el('guideHelpClose'),'click',()=>this.close());
    this.bind(this.el('guideHelpControls'),'click',()=>this.openControls());
    this.bind(this.el('closeNavGuide'),'click',()=>this.close());
    for(const id of ['guideHelpDialog','navGuideDialog']){
      const dialog=this.el(id);
      if(dialog)dialog.addEventListener('cancel',event=>{event.preventDefault();this.close();});
      if(dialog)dialog.addEventListener('keydown',event=>this.key(event));
    }
    return this;
  }
  openGuide(){
    if(this.active)return false;
    this.previousFocus=this.document.activeElement;this.active='guide';this.focus=0;
    this.el('guideHelpDialogOverlay').style.display='flex';
    this.el('guideHelpDialog').showModal();
    this.scope.isDialogOpen=true;
    this.paint(['guideHelpClose','guideHelpControls']);
    this.el('guideHelpClose').focus();
    return true;
  }
  openControls(){
    if(this.active!=='guide')return false;
    this.el('guideHelpDialog').close();this.el('guideHelpDialogOverlay').style.display='none';
    this.active='controls';
    this.el('navGuideDialogOverlay').style.display='flex';
    this.el('navGuideDialog').showModal();
    this.identity?.localizeGuide();
    this.el('closeNavGuide').focus();
    return true;
  }
  // The controller's Guide button opens the controls list directly, for that controller (WASM 4.0.7 showGuide).
  openNavigation(index){
    if(this.active||this.scope.isInGame||this.scope.isDialogOpen||this.document.hidden)return false;
    this.previousFocus=this.document.activeElement;this.active='controls';this.focus=0;
    this.identity?.setGuideIndex(index);
    this.el('navGuideDialogOverlay').style.display='flex';
    this.el('navGuideDialog').showModal();
    this.scope.isDialogOpen=true;
    this.identity?.localizeGuide();
    this.el('closeNavGuide').focus();
    return true;
  }
  paint(ids){
    ids.forEach((id,index)=>this.el(id)?.classList.toggle('hovered',index===this.focus));
  }
  key(event){
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.close();return;}
    if(event.key==='Enter'){event.preventDefault();event.stopPropagation();event.target?.click?.();return;}
    if(this.active!=='guide')return;
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'||event.key==='ArrowUp'||event.key==='ArrowDown'){
      event.preventDefault();event.stopPropagation();
      const ids=['guideHelpClose','guideHelpControls'];
      this.focus=(this.focus+(event.key==='ArrowRight'||event.key==='ArrowDown'?1:ids.length-1))%ids.length;
      this.paint(ids);this.el(ids[this.focus]).focus();
    }
  }
  close(){
    if(!this.active)return false;
    for(const [dialogId,overlayId] of [['guideHelpDialog','guideHelpDialogOverlay'],['navGuideDialog','navGuideDialogOverlay']]){
      const dialog=this.el(dialogId);
      if(dialog?.open)dialog.close();
      this.el(overlayId).style.display='none';
    }
    this.active=null;this.scope.isDialogOpen=false;
    const previous=this.previousFocus??this.el('navigationGuideBtn');this.previousFocus=null;
    const restore=()=>{if(!this.scope.isDialogOpen&&previous?.isConnected)previous.focus();};
    restore();this.scope.setTimeout?.(restore,0);
    this.onClose();
    return true;
  }
  destroy(){this.close();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
