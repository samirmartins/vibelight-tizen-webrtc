// Compact editor for per-PC and per-game streaming profiles, ported from the StreamProfileMenu part of WASM
// 4.0.7 platform/stream-profile-menu.js. The editor model is the release's (../src/stream-profile-editor.mjs);
// this module keeps its dialog, rows, focus order and texts, and drives them with the remote keys directly
// because the page's generic dialog keys do not know rows that change value. The dialog exists only while open
// and runs no timer, polling or network work. Nothing here runs during a stream.
import {createProfileEditor,EDITOR_ROWS} from '../src/stream-profile-editor.mjs';

const CONTROLS=['sp-resolution','sp-frameRate','sp-bitrate','sp-codec','sp-hdr','sp-audio','sp-save','sp-remove','sp-cancel'];
const ROW_COUNT=6,ACTIONS=['sp-save','sp-remove','sp-cancel'];
// A second open right after a close is the extra click the browser sends after OK: ignored.
const REOPEN_GUARD_MS=400;
const KEYS={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Enter:'accept',Escape:'back',Backspace:'back'};

export class StreamProfileMenu {
  constructor({document=globalThis.document,scope=globalThis,profiles,toast=()=>{},onChange=()=>{}}={}){
    Object.assign(this,{document,scope,profiles,toast,onChange});
    this.root=null;this.dialog=null;this.editor=null;this.request=null;this.existing=false;this.focused='sp-resolution';
    this.closedAt=-Infinity;this.onHidden=()=>{if(this.document.hidden)this.close();};
  }
  now(){return this.scope.performance?.now?.()??Date.now();}
  el(id){return this.document.getElementById(id);}
  translate(text){return typeof this.scope.MenuI18n?.text==='function'?this.scope.MenuI18n.text(text):text;}
  make(tag,id,className,text){
    const node=this.document.createElement(tag);
    if(id)node.setAttribute('id',id);
    if(className)node.className=className;
    if(text!==undefined)node.textContent=text;
    return node;
  }
  ensure(){
    if(this.root)return;
    this.root=this.make('div','streamProfileOverlay','sp-overlay');
    this.root.style.display='none';
    this.dialog=this.make('dialog','streamProfileDialog','sp-dialog');
    this.dialog.appendChild(this.make('h3','streamProfileTitle','sp-title'));
    const rows=this.make('div',null,'sp-rows');
    for(const id of EDITOR_ROWS){
      const button=this.make('button','sp-'+id,'sp-row');
      button.setAttribute('type','button');
      button.appendChild(this.make('span',null,'sp-label'));
      button.appendChild(this.make('span',null,'sp-value'));
      button.appendChild(this.make('span',null,'sp-default'));
      // No click handler on purpose: only the keys change rows, so one OK press moves a row once.
      rows.appendChild(button);
    }
    this.dialog.appendChild(rows);
    this.dialog.appendChild(this.make('p','sp-status','sp-status'));
    const actions=this.make('div',null,'sp-actions');
    for(const [id,text,handler] of [['sp-save','Save',()=>this.save()],['sp-remove','Remove profile',()=>this.remove()],['sp-cancel','Cancel',()=>this.close()]]){
      const button=this.make('button',id,'sp-action',this.translate(text));
      button.setAttribute('type','button');
      button.onclick=handler;
      actions.appendChild(button);
    }
    this.dialog.appendChild(actions);
    this.root.appendChild(this.dialog);
    this.document.body.appendChild(this.root);
    this.dialog.addEventListener('keydown',event=>this.key(event));
    // Keep Back inside the popup so it never leaves a half-edited profile behind.
    this.dialog.addEventListener('cancel',event=>{event.preventDefault();this.close();});
  }
  setStatus(text){this.el('sp-status').textContent=text?this.translate(text):'';}
  note(code){return code==='hdr-needs-hevc-or-av1'?'HDR needs HEVC or AV1.':'';}
  render(){
    for(const row of this.editor.rows()){
      const node=this.el('sp-'+row.id);
      node.children[0].textContent=this.translate(row.label);
      node.children[1].textContent='◀ '+this.translate(row.text)+' ▶';
      node.children[2].textContent=this.translate('Settings')+': '+this.translate(row.defaultText);
    }
    this.el('sp-remove').disabled=!this.existing;
    const problem=this.editor.problem(),hint=this.editor.hint();
    this.setStatus(problem?this.note(problem):hint?this.note(hint)+' '+this.translate('This stream will start without HDR.'):'');
  }
  storedProfile(){
    const entry=this.profiles.get().hosts[this.request.uid];
    if(!entry)return null;
    if(this.request.scope==='host')return entry.host||null;
    return entry.games&&entry.games[String(this.request.appId)]||null;
  }
  close(){
    if(!this.dialog||!this.dialog.open)return false;
    this.document.removeEventListener('visibilitychange',this.onHidden);
    this.closedAt=this.now();
    this.dialog.close();
    this.root.style.display='none';
    this.scope.isDialogOpen=false;
    const opener=this.request&&this.request.opener;
    this.editor=null;
    if(opener)this.el(opener)?.focus();
    return true;
  }
  write(profile){
    return this.request.scope==='host'?this.profiles.setHost(this.request.uid,profile)
      :this.profiles.setGame(this.request.uid,this.request.appId,profile);
  }
  save(){
    if(!this.editor)return;
    if(this.editor.problem()){this.render();return;}
    const profile=this.editor.profile();
    if(!this.editor.changed()){this.close();return;}
    if(!this.write(profile)){
      this.setStatus('Could not save the profile. Check storage; your previous profile is unchanged.');
      return;
    }
    const empty=Object.keys(profile).length===0;
    this.close();this.onChange();
    this.toast(this.translate(empty?'Profile removed.':'Profile saved. It applies to the next stream.'));
  }
  remove(){
    if(!this.editor||!this.existing)return;
    if(!this.write({})){this.setStatus('Could not save the profile. Check storage; your previous profile is unchanged.');return;}
    this.close();this.onChange();
    this.toast(this.translate('Profile removed.'));
  }
  focus(id){this.focused=id;this.el(id)?.focus();}
  usable(id){const node=this.el(id);return node&&!node.disabled;}
  moveAction(delta){
    const index=ACTIONS.indexOf(this.focused);
    for(let i=index+delta;i>=0&&i<ACTIONS.length;i+=delta){
      if(this.usable(ACTIONS[i])){this.focus(ACTIONS[i]);return;}
    }
  }
  change(direction){
    if(!this.editor)return;
    const index=CONTROLS.indexOf(this.focused);
    if(index>=ROW_COUNT){this.moveAction(direction);return;}
    this.editor.adjust(EDITOR_ROWS[index],direction);
    this.render();
  }
  key(event){
    const action=KEYS[event.key]??(event.keyCode===10009?'back':null);
    if(!action||!this.editor)return;
    event.preventDefault();event.stopPropagation();
    const index=CONTROLS.indexOf(this.focused);
    if(action==='up'){if(index>=ROW_COUNT)this.focus(CONTROLS[ROW_COUNT-1]);else if(index>0)this.focus(CONTROLS[index-1]);}
    else if(action==='down'){if(index<ROW_COUNT-1)this.focus(CONTROLS[index+1]);else if(index===ROW_COUNT-1)this.focus('sp-save');}
    else if(action==='left')this.change(-1);
    else if(action==='right')this.change(1);
    else if(action==='accept'){
      if(index>=ROW_COUNT){const node=this.el(this.focused);if(node&&!node.disabled)node.click();}
      else this.change(1);
    }else this.close();
  }
  // request: {scope: 'game'|'host', uid, appId, title, settings, limits, opener}
  open(options){
    if(this.scope.isInGame||this.scope.isDialogOpen||this.document.hidden)return false;
    if(this.now()-this.closedAt<REOPEN_GUARD_MS)return false;
    this.ensure();
    this.request=options;
    const prefix=options.scope==='host'?'PC profile':'Game profile';
    this.el('streamProfileTitle').textContent=this.translate(prefix)+' — '+options.title;
    const profile=this.storedProfile();
    this.existing=!!profile;
    this.editor=createProfileEditor({profile,settings:options.settings,limits:options.limits,now:()=>this.now()});
    this.render();
    this.root.style.display='flex';
    this.dialog.showModal();
    this.scope.isDialogOpen=true;
    this.document.addEventListener('visibilitychange',this.onHidden);
    this.focus('sp-resolution');
    return true;
  }
}
