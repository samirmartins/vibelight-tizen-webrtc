// Canonical stream-menu DOM (same ids/classes as the 4.0.4 overlay), driven by
// the headless StreamOverlay service. No polling: GameplayInput forwards pads.
import {FocusList} from './focus-manager.mjs';

const icons={resume:'play_arrow',volume:'volume_up',stats:'bar_chart',shortcuts:'keyboard',text:'edit',disconnect:'link_off',end:'power_settings_new'};
const labels={resume:'Resume',shortcuts:'Shortcuts',text:'Type text',disconnect:'Disconnect',end:'End game on PC'};
const metas={resume:'Back to the game',volume:'Left/Right adjusts',
  stats:'Only on this TV · History in Settings → Diagnosis',
  shortcuts:'Keys sent to the PC',text:'Typed on the TV, sent to the PC',
  disconnect:'Keeps the game on the PC',end:'Closes the game on the PC'};

export class StreamMenu {
  constructor({document,overlay,i18n=null,volume=null,focus=null}={}){
    Object.assign(this,{document,overlay,i18n,volume});
    this.focus=focus??new FocusList({
      focusElement:button=>button.focus(),
      blurElement:button=>button.blur()
    });
    this.buttons=[];this.labelNodes=[];this.metaNodes=[];this.confirmButtons=[];this.shortcutButtons=[];
    this.previousOnState=null;this.bound=false;
  }
  text(value){return this.i18n?.text?this.i18n.text(value):value;}
  create(tag,id,className,text){
    const node=this.document.createElement(tag);
    if(id)node.id=id;
    if(className)node.className=className;
    if(text!==undefined)node.textContent=text;
    return node;
  }
  volumeLabel(){
    if(typeof this.volume?.getVolume!=='function')return this.text('Volume: unavailable');
    if(this.volume.getMute?.()===true)return this.text('Volume: muted');
    const level=Number(this.volume.getVolume());
    return Number.isFinite(level)?this.text('Volume: '+Math.round(level)+'%'):this.text('Volume');
  }
  statsLabel(){return this.text(this.overlay.statistics?.()===true?'Statistics: On':
    this.overlay.statisticsRecording?.()===true?'Statistics: hidden · recording':'Statistics: Off');}
  actionLabel(id){return id==='volume'?this.volumeLabel():id==='stats'?this.statsLabel():this.text(labels[id]);}
  mount(){
    if(this.root)return this.root;
    const root=this.root=this.create('div','streamOverlay');
    root.hidden=true;
    const panel=this.create('div','streamOverlayPanel','streamOverlayPanel');
    panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-labelledby','streamOverlayTitle');
    const header=this.create('div','streamOverlayHeader','streamOverlayHeader');
    const heading=this.create('div','streamOverlayHeading','streamOverlayHeading');
    heading.appendChild(this.create('span','streamOverlayEyebrow','streamOverlayEyebrow','VIBELIGHT'));
    this.title=this.create('h3','streamOverlayTitle','streamOverlayTitle','');
    heading.appendChild(this.title);
    const guide=this.create('div','streamOverlayGuide','streamOverlayGuide');
    const guideIcon=this.create('i',null,'material-icons','sports_esports');
    guideIcon.setAttribute('aria-hidden','true');
    guide.appendChild(guideIcon);
    this.guideText=this.create('span',null,null,'');
    guide.appendChild(this.guideText);
    header.appendChild(heading);header.appendChild(guide);
    this.status=this.create('div','streamOverlayStatus','streamOverlayStatus');
    this.status.setAttribute('aria-live','polite');
    this.list=this.create('div','streamOverlayActions','streamOverlayActions');
    this.actions=this.overlay.actionIds();
    for(const id of this.actions){
      const button=this.create('button','streamOverlay-'+id,'console-button streamOverlayAction');
      button.type='button';button.dataset.action=id;
      if(id==='resume')button.classList.add('streamOverlayPrimary');
      if(id==='end')button.classList.add('streamOverlayDanger');
      const iconWrap=this.create('span',null,'streamOverlayIcon');
      const icon=this.create('i',null,'material-icons',icons[id]);
      icon.setAttribute('aria-hidden','true');
      iconWrap.appendChild(icon);
      const copy=this.create('span',null,'streamOverlayCopy');
      const label=this.create('span','streamOverlay-'+id+'-label','streamOverlayLabel');
      const meta=this.create('span','streamOverlay-'+id+'-meta','streamOverlayMeta');
      copy.appendChild(label);copy.appendChild(meta);
      button.appendChild(iconWrap);button.appendChild(copy);
      button.addEventListener('click',()=>this.activate(this.buttons.indexOf(button)));
      this.list.appendChild(button);this.buttons.push(button);this.labelNodes.push(label);this.metaNodes.push(meta);
    }
    this.hint=this.create('p','streamOverlayHint','streamOverlayHint','');
    this.confirmBox=this.create('div','streamOverlayConfirm','streamOverlayConfirm');
    this.confirmBox.hidden=true;
    this.confirmText=this.create('p','streamOverlayConfirmText','streamOverlayConfirmText','');
    const confirmActions=this.create('div','streamOverlayConfirmActions','streamOverlayConfirmActions');
    ['Yes','No'].forEach((name,index)=>{
      const button=this.create('button','streamOverlayConfirm'+name,'console-button streamOverlayConfirmButton');
      button.type='button';button.textContent=name;
      button.addEventListener('click',()=>{if(this.overlay.selectConfirm?.(index))this.overlay.accept();});
      confirmActions.appendChild(button);this.confirmButtons.push(button);
    });
    this.confirmBox.appendChild(this.confirmText);this.confirmBox.appendChild(confirmActions);
    // Shortcuts: a grid of the shortcut buttons with Back below it (ids and classes of WASM 4.0.7).
    this.shortcutBox=this.create('div','streamOverlayShortcuts','streamOverlayShortcuts');
    this.shortcutBox.hidden=true;
    this.shortcutTitle=this.create('p','streamOverlayShortcutTitle','streamOverlayShortcutTitle');
    const grid=this.create('div','streamOverlayShortcutGrid','streamOverlayShortcutGrid');
    for(const item of this.overlay.shortcuts?.list?.()??[]){
      const button=this.create('button','streamOverlayShortcut-'+item.id,'console-button streamOverlayShortcutButton',item.label);
      button.type='button';button.setAttribute('data-shortcut',item.id);
      button.addEventListener('click',()=>this.pick(this.shortcutButtons.indexOf(button)));
      grid.appendChild(button);this.shortcutButtons.push(button);
    }
    this.shortcutBack=this.create('button','streamOverlayShortcutBack','console-button streamOverlayShortcutButton streamOverlayShortcutBack');
    this.shortcutBack.type='button';
    this.shortcutBack.addEventListener('click',()=>this.pick(this.shortcutButtons.length));
    this.shortcutBox.appendChild(this.shortcutTitle);this.shortcutBox.appendChild(grid);this.shortcutBox.appendChild(this.shortcutBack);
    // Type text: the field on top, Send and Back side by side below it.
    this.textBox=this.create('div','streamOverlayText','streamOverlayText');
    this.textBox.hidden=true;
    this.textTitle=this.create('p','streamOverlayTextTitle','streamOverlayTextTitle');
    this.textInput=this.create('input','streamOverlayTextInput','streamOverlayTextInput');
    this.textInput.setAttribute('type','text');
    this.textInput.setAttribute('maxlength',String(this.overlay.text?.MAX_CHARACTERS??256));
    this.textInput.setAttribute('autocomplete','off');this.textInput.setAttribute('spellcheck','false');
    this.textInput.setAttribute('autocapitalize','off');
    this.textInput.addEventListener('input',()=>this.overlay.setText(this.textInput.value));
    this.textHint=this.create('p','streamOverlayTextHint','streamOverlayTextHint');
    const textActions=this.create('div','streamOverlayTextActions','streamOverlayTextActions');
    this.textSend=this.create('button','streamOverlayTextSend','console-button streamOverlayTextButton');
    this.textBack=this.create('button','streamOverlayTextBack','console-button streamOverlayTextButton');
    this.textSend.type='button';this.textBack.type='button';
    this.textSend.addEventListener('click',()=>this.pickText(1));
    this.textBack.addEventListener('click',()=>this.pickText(2));
    textActions.appendChild(this.textSend);textActions.appendChild(this.textBack);
    this.textBox.appendChild(this.textTitle);this.textBox.appendChild(this.textInput);
    this.textBox.appendChild(this.textHint);this.textBox.appendChild(textActions);
    panel.appendChild(header);panel.appendChild(this.status);panel.appendChild(this.list);
    panel.appendChild(this.hint);panel.appendChild(this.confirmBox);panel.appendChild(this.shortcutBox);panel.appendChild(this.textBox);
    root.appendChild(panel);
    this.document.body.appendChild(root);
    this.bind();
    return root;
  }
  pick(index){if(this.overlay.select?.(index))this.overlay.accept();}
  pickText(index){if(this.overlay.select?.(index))this.overlay.accept();}
  bind(){
    if(this.bound||!this.overlay)return;
    this.bound=true;this.previousOnState=this.overlay.onState;
    // OK on the field gives it focus so the TV keyboard opens, like the other dialogs.
    this.overlay.onTextField=()=>{this.textInput.focus();if(typeof this.textInput.click==='function')this.textInput.click();};
    this.overlay.onState=state=>{this.previousOnState?.(state);this.sync();};
  }
  activate(index){
    if(this.overlay.select?.(index))this.overlay.accept();
  }
  sync(){
    if(!this.root)return;
    const visible=this.overlay.isOpen();
    this.root.hidden=!visible;
    if(!visible){this.focus.close();return;}
    const confirming=this.overlay.isConfirming(),shortcuts=this.overlay.isShortcuts(),typing=this.overlay.isText();
    this.title.textContent=this.text('Stream menu');
    this.guideText.textContent=this.text('Guide closes');
    this.hint.textContent=this.text('Volume: Left/Right adjusts; Confirm toggles mute.');
    this.hint.hidden=confirming||shortcuts||typing;
    this.status.textContent=this.overlay.isBusy()
      ?this.text('Ending the game on the PC...'):this.text(this.overlay.error()||'');
    const state=this.overlay.actions();
    for(let index=0;index<this.buttons.length;index++){
      const action=state[index],button=this.buttons[index];
      const label=this.actionLabel(this.actions[index]);
      this.labelNodes[index].textContent=label;
      this.metaNodes[index].textContent=this.text(this.actions[index]==='disconnect'&&this.overlay.isBusy()
        ?'Closing on the PC may continue.':metas[this.actions[index]]);
      button.disabled=!action.enabled;
      button.setAttribute('aria-label',label+'. '+this.metaNodes[index].textContent);
    }
    this.list.hidden=confirming||shortcuts||typing;
    this.confirmBox.hidden=!confirming;
    this.shortcutBox.hidden=!shortcuts;this.textBox.hidden=!typing;
    this.shortcutTitle.textContent=this.text('Send a shortcut to the PC');this.shortcutBack.textContent=this.text('Back');
    this.textTitle.textContent=this.text('Type text for the PC');this.textHint.textContent=this.text('Press OK on the field to open the keyboard.');
    this.textSend.textContent=this.text('Send');this.textBack.textContent=this.text('Back');
    if(!typing&&this.textInput.value!=='')this.textInput.value='';
    this.confirmText.textContent=this.text('End the game on the PC?')+' '
      +this.text('The running game will be closed. Unsaved progress may be lost.');
    this.confirmButtons[0].textContent=this.text('Yes');
    this.confirmButtons[1].textContent=this.text('No');
    if(confirming)this.focus.open(this.confirmButtons,this.overlay.focusIndex()===0?0:1);
    else if(shortcuts)this.focus.open(this.shortcutButtons.concat([this.shortcutBack]),this.overlay.focusIndex());
    else if(typing)this.focus.open([this.textInput,this.textSend,this.textBack],this.overlay.focusIndex());
    else this.focus.open(this.buttons,this.overlay.focusIndex());
  }
  destroy(){
    if(this.bound){this.overlay.onState=this.previousOnState;this.bound=false;}
    this.focus.close();this.root?.remove();this.root=null;
    this.buttons=[];this.labelNodes=[];this.metaNodes=[];this.confirmButtons=[];this.shortcutButtons=[];
  }
}
