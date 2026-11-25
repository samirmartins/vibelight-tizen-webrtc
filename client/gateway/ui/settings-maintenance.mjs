// Restore defaults and remove-all-hosts confirmations. Defaults touch only the
// preferences record; controller mapping/tuning stay as saved.
import {defaults} from '../src/preferences.mjs';

export class MaintenanceSettings {
  constructor({document=globalThis.document,preferences,trust=null,profiles=null,toast=()=>{},onRestored=()=>{},onHostsCleared=()=>{},onHostDeleted=()=>{},scope=globalThis}={}){
    Object.assign(this,{document,preferences,trust,profiles,toast,onRestored,onHostsCleared,onHostDeleted,scope});
    this.listeners=[];this.active=null;
  }
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.bind(this.document.getElementById('restoreDefaultsBtn'),'click',()=>this.openRestore());
    this.bind(this.document.getElementById('removeAllHostsBtn'),'click',()=>this.openRemoveHosts());
    this.bind(this.document.getElementById('removeAllProfilesBtn'),'click',()=>this.openRemoveProfiles());
    this.bind(this.document.getElementById('cancelRestoreDefaults'),'click',()=>this.close());
    this.bind(this.document.getElementById('continueRestoreDefaults'),'click',()=>this.restore());
    this.bind(this.document.getElementById('cancelDeleteHost'),'click',()=>this.close());
    this.bind(this.document.getElementById('continueDeleteHost'),'click',()=>this.removeHosts());
    return this;
  }
  dialog(id){return this.document.getElementById(id);}
  show(kind,dialogId,overlayId,focusId){
    this.active=kind;
    this.dialog(overlayId).style.display='flex';
    const dialog=this.dialog(dialogId);
    dialog.showModal();
    if(this.scope)this.scope.isDialogOpen=true;
    dialog.addEventListener('keydown',this.onKey=event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.close();}
      else if(event.key==='Enter'){event.preventDefault();event.stopPropagation();event.target?.click?.();}
    });
    this.dialog(focusId)?.focus();
  }
  close(){
    if(!this.active)return false;
    const map={restore:['restoreDefaultsDialog','restoreDefaultsDialogOverlay'],hosts:['deleteHostDialog','deleteHostDialogOverlay'],host:['deleteHostDialog','deleteHostDialogOverlay'],profiles:['deleteHostDialog','deleteHostDialogOverlay']};
    const [dialogId,overlayId]=map[this.active];
    const dialog=this.dialog(dialogId);
    if(this.onKey)dialog.removeEventListener('keydown',this.onKey);
    this.onKey=null;
    dialog.close();this.dialog(overlayId).style.display='none';
    if(this.scope)this.scope.isDialogOpen=false;
    this.active=null;return true;
  }
  openRestore(){
    if(this.active)return false;
    const text=this.document.getElementById('restoreDefaultsDialogText');
    if(text)text.textContent='Restore the default picture, sound and control options? Saved PCs and controller layouts are kept.';
    this.show('restore','restoreDefaultsDialog','restoreDefaultsDialogOverlay','cancelRestoreDefaults');
    return true;
  }
  title(text){const node=this.document.getElementById('deleteHostDialogTitle');if(node)node.textContent=text;}
  // Confirms removing every PC and game profile; PCs, pairings and Settings stay (WASM 4.0.7).
  openRemoveProfiles(){
    if(!this.profiles||this.active)return false;
    const counts=this.profiles.count();
    if(counts.hosts===0&&counts.games===0){this.toast('No streaming profiles exist.');return false;}
    this.title('Remove All Profiles');
    const text=this.document.getElementById('deleteHostDialogText');
    if(text)text.textContent='Remove all PC and game profiles? Your Settings and PC pairings are kept.';
    this.show('profiles','deleteHostDialog','deleteHostDialogOverlay','cancelDeleteHost');
    return true;
  }
  openRemoveHosts(){
    if(!this.trust||this.active)return false;
    this.title('Delete All Hosts');
    const text=this.document.getElementById('deleteHostDialogText');
    if(text)text.textContent='Remove all saved PCs? Each PC will need to approve this TV again.';
    this.show('hosts','deleteHostDialog','deleteHostDialogOverlay','cancelDeleteHost');
    return true;
  }
  restore(){
    if(this.active!=='restore')return false;
    try{this.preferences.save({...defaults});}catch(_){return false;}
    this.close();this.onRestored(this.preferences.load());
    this.toast('Settings have been restored to their default values.',2500);return true;
  }
  openHostDelete(entry){
    if(!this.trust||this.active||!entry)return false;
    this.hostTarget=entry;
    this.title('Delete Host');
    const text=this.document.getElementById('deleteHostDialogText');
    if(text)text.textContent=`Remove ${entry.host} from this TV? The PC will need to approve this TV again.`;
    this.show('host','deleteHostDialog','deleteHostDialogOverlay','cancelDeleteHost');
    return true;
  }
  removeHosts(){
    if(this.active==='profiles'){
      const removed=this.profiles.clearAll();
      this.close();
      this.toast(removed?'All streaming profiles have been removed.':'Could not remove the profiles. Check storage and try again.');
      return removed;
    }
    if(!this.trust)return false;
    if(this.active==='host'&&this.hostTarget){
      try{this.trust.forget(this.hostTarget.fingerprint);}catch(_){return false;}
      // The PC's streaming profiles go with it.
      this.profiles?.forgetHost(this.hostTarget.fingerprint);
      const removed=this.hostTarget;this.hostTarget=null;
      this.close();this.onHostDeleted(removed);return true;
    }
    if(this.active!=='hosts')return false;
    try{this.trust.clear();}catch(_){return false;}
    // Without PCs no profile applies.
    this.profiles?.clearAll();
    this.close();this.onHostsCleared();return true;
  }
  destroy(){
    this.close();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;
  }
}
