// Canonical stream-menu DOM (same ids/classes as the 4.0.4 overlay), driven by
// the headless StreamOverlay service. No polling: GameplayInput forwards pads.
import {FocusList} from './focus-manager.mjs';

const actions=['resume','volume','stats','disconnect','end'];
const icons={resume:'play_arrow',volume:'volume_up',stats:'bar_chart',disconnect:'link_off',end:'power_settings_new'};
const labels={resume:'Resume',disconnect:'Disconnect',end:'End game on PC'};
const metas={resume:'Back to the game',volume:'Left/Right adjusts',
  stats:'Only on this TV · History in Settings → Diagnosis',
  disconnect:'Keeps the game on the PC',end:'Closes the game on the PC'};

export class StreamMenu {
  constructor({document,overlay,i18n=null,volume=null,focus=null}={}){
    Object.assign(this,{document,overlay,i18n,volume});
    this.focus=focus??new FocusList({
      focusElement:button=>button.focus(),
      blurElement:button=>button.blur()
    });
    this.buttons=[];this.labelNodes=[];this.metaNodes=[];this.confirmButtons=[];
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
    for(const id of actions){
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
    panel.appendChild(header);panel.appendChild(this.status);panel.appendChild(this.list);
    panel.appendChild(this.hint);panel.appendChild(this.confirmBox);
    root.appendChild(panel);
    this.document.body.appendChild(root);
    this.bind();
    return root;
  }
  bind(){
    if(this.bound||!this.overlay)return;
    this.bound=true;this.previousOnState=this.overlay.onState;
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
    const confirming=this.overlay.isConfirming();
    this.title.textContent=this.text('Stream menu');
    this.guideText.textContent=this.text('Guide closes');
    this.hint.textContent=this.text('Volume: Left/Right adjusts; Confirm toggles mute.');
    this.hint.hidden=confirming;
    this.status.textContent=this.overlay.isBusy()
      ?this.text('Ending the game on the PC...'):this.text(this.overlay.error()||'');
    const state=this.overlay.actions();
    for(let index=0;index<this.buttons.length;index++){
      const action=state[index],button=this.buttons[index];
      const label=this.actionLabel(actions[index]);
      this.labelNodes[index].textContent=label;
      this.metaNodes[index].textContent=this.text(actions[index]==='disconnect'&&this.overlay.isBusy()
        ?'Closing on the PC may continue.':metas[actions[index]]);
      button.disabled=!action.enabled;
      button.setAttribute('aria-label',label+'. '+this.metaNodes[index].textContent);
    }
    this.list.hidden=confirming;
    this.confirmBox.hidden=!confirming;
    this.confirmText.textContent=this.text('End the game on the PC?')+' '
      +this.text('The running game will be closed. Unsaved progress may be lost.');
    this.confirmButtons[0].textContent=this.text('Yes');
    this.confirmButtons[1].textContent=this.text('No');
    if(confirming)this.focus.open(this.confirmButtons,this.overlay.focusIndex()===0?0:1);
    else this.focus.open(this.buttons,this.overlay.focusIndex());
  }
  destroy(){
    if(this.bound){this.overlay.onState=this.previousOnState;this.bound=false;}
    this.focus.close();this.root?.remove();this.root=null;
    this.buttons=[];this.labelNodes=[];this.metaNodes=[];this.confirmButtons=[];
  }
}
