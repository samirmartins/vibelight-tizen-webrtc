// Controller mapping and analog tuning editor. Uses the canonical dialog markup
// and ids, driven by the local mapping/tuning services. Test mode and gamepad
// family switching are the next increment; the Test button stays disabled.
import {ControllerMapping,buttonNames,assignMapping} from '../src/controller-mapping.mjs';
import {ControllerTuning} from '../src/controller-tuning.mjs';
import {MappingTestSession} from '../src/mapping-test-session.mjs';

const families=['xbox','playstation','nintendo'];
const familyNames={xbox:'Xbox',playstation:'PlayStation',nintendo:'Switch'};
const art={xbox:'static/res/controller-xbox.png',playstation:'static/res/controller-ps5.png',nintendo:'static/res/controller-switch.png'};
const DEADZONES=[0,0.05,0.1,0.15,0.2,0.25],CURVES=[1,0.75,1.5,2],THRESHOLDS=DEADZONES;
const curveNames={1:'Linear',0.75:'Soft',1.5:'Precise',2:'Strong'};
const invertNames=['OFF','X','Y','X+Y'];
const trigger=index=>index===6||index===7;

export class MappingMenu {
  constructor({document=globalThis.document,storage=globalThis.localStorage,i18n=null,onClose=null,
    navigator=globalThis.navigator,frame=globalThis}={}){
    Object.assign(this,{document,storage,i18n,onClose,navigator,frame});
    this.mapping=new ControllerMapping(storage);
    this.tuning=new ControllerTuning(storage);
    this.family='xbox';this.selected=0;this.choosing=false;this.testing=false;
    this.focused='cm-key-0';this.testFrame=0;this.testSession=null;this.previousL1=false;this.previousR1=false;
  }
  text(value){return this.i18n?.text?this.i18n.text(value):value;}
  el(id){return this.document.getElementById(id);}
  ensure(){
    if(this.root)return;
    const root=this.document.createElement('div');
    root.className='cm-overlay';root.style.display='none';
    root.innerHTML=
      '<dialog id="controllerMappingDialog" aria-labelledby="cm-title">'+
      '<header class="cm-header"><div><div class="cm-eyebrow" id="cm-eyebrow">CONTROLES</div>'+
      '<h2 id="cm-title">Controller mapping</h2><p class="cm-sub">Game controls only. Menu navigation stays unchanged.</p></div>'+
      '<div class="cm-tabs"><button type="button" id="cm-family-xbox" class="cm-tab"><span></span>Xbox</button>'+
      '<button type="button" id="cm-family-playstation" class="cm-tab"><span></span>PlayStation</button>'+
      '<button type="button" id="cm-family-nintendo" class="cm-tab"><span></span>Switch</button></div></header>'+
      '<p id="cm-status" role="status"></p>'+
      '<div id="cm-test-hint" class="cm-test-hint" hidden><span class="cm-test-dot"></span><span id="cm-test-hint-text"></span></div>'+
      '<div class="cm-body"><section class="cm-stage"><div class="cm-stage-head"><strong id="cm-profile-title">Xbox</strong>'+
      '<span id="cm-connection">Independent profile</span></div>'+
      '<div class="cm-art-wrap" id="cm-art-wrap"><img id="cm-art" alt=""></div>'+
      '<div id="cm-key-grid" class="cm-key-grid"></div>'+
      '<p class="cm-stage-foot">Click a button or use the direction pad.</p></section>'+
      '<aside class="cm-inspector"><div id="cm-inspector-main">'+
      '<div class="cm-eyebrow" id="cm-selected-label">SELECTED BUTTON</div>'+
      '<div class="cm-sel-card"><div id="cm-face" class="cm-face">A</div><div><h3 id="cm-selected">A</h3>'+
      '<p id="cm-selected-detail">Xbox · Physical button</p></div></div>'+
      '<div class="cm-map-card"><div class="cm-map-row"><div><div class="cm-label" id="cm-target-label">Goes to game</div>'+
      '<div id="cm-target-value" class="cm-value">A</div><div id="cm-target-note" class="cm-note">Original</div></div></div>'+
      '<div class="cm-map-row cm-map-actions"><button type="button" id="cm-change" class="cm-primary">Change</button>'+
      '<button type="button" id="cm-test" class="cm-ghost">Test buttons</button></div></div>'+
      '<div class="cm-changed"><h3 id="cm-changed-title">Changes in this profile</h3><div id="cm-changes" class="cm-chips"></div></div>'+
      '</div><div id="cm-choice" class="cm-choice" hidden><div class="cm-eyebrow">CHOOSE GAME BUTTON</div>'+
      '<p class="cm-note">The other assignment swaps automatically.</p><div id="cm-targets" class="cm-targets"></div>'+
      '<button type="button" id="cm-choice-cancel" class="cm-ghost">Back</button></div></aside></div>'+
      '<button type="button" id="cm-analog-row" class="cm-analog-row"><span id="cm-analog-label">Analog tuning</span>'+
      '<span id="cm-analog-state">Disabled</span><span id="cm-analog-toggle">›</span></button>'+
      '<div id="cm-analog-panel" class="cm-analog-panel" hidden><div id="cm-analog-title" class="cm-eyebrow"></div><div class="cm-tuning-grid">'+
      '<button type="button" id="cm-tuning-enabled">Analog tuning: OFF</button><button type="button" id="cm-deadzone">Deadzone: none</button>'+
      '<button type="button" id="cm-curve">Curve: Linear</button><button type="button" id="cm-invert-left">Invert left: OFF</button>'+
      '<button type="button" id="cm-invert-right">Invert right: OFF</button><button type="button" id="cm-swap-sticks">Swap sticks: OFF</button>'+
      '<button type="button" id="cm-trigger-threshold">Trigger threshold: none</button></div>'+
      '<p class="cm-note">Optional response for the next stream. Defaults keep the original sticks and triggers.</p>'+
      '<p id="cm-analog-help" class="cm-note"></p><button type="button" id="cm-analog-back" class="cm-ghost">Back</button></div>'+
      '<footer class="cm-footer"><button type="button" id="cm-reset" class="cm-ghost">Restore layout</button>'+
      '<span id="cm-family-hint" class="cm-nav-hint"></span>'+
      '<div><button type="button" id="cm-cancel" class="cm-ghost">Cancel</button><button type="button" id="cm-save" class="cm-primary">Save</button></div></footer>'+
      '</dialog>';
    this.document.body.appendChild(root);this.root=root;this.dialog=this.el('controllerMappingDialog');
    this.dialog.addEventListener('focusin',event=>{if(event.target?.tagName==='BUTTON')this.focused=event.target.id;});
    this.dialog.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.close(false);return;}
      const directions={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
      const direction=directions[event.key];
      if(direction){event.preventDefault();event.stopPropagation();this.move(direction[0],direction[1]);return;}
      if(event.key==='Enter'){event.preventDefault();event.stopPropagation();event.target?.click?.();}
    });
    for(const family of families)this.el('cm-family-'+family).addEventListener('click',()=>this.selectFamily(family));
    this.el('cm-change').addEventListener('click',()=>{if(this.selected<16&&!this.testing){this.choosing=true;this.render();this.focus('cm-target-'+this.profile().map[this.selected]);}});
    this.el('cm-test').addEventListener('click',()=>{if(this.testing)this.stopTest();else this.startTest();});
    this.el('cm-choice-cancel').addEventListener('click',()=>{this.choosing=false;this.render();this.el('cm-change').focus();});
    this.el('cm-reset').addEventListener('click',()=>{this.mapping.reset(this.draft,this.family);this.tuning.reset(this.tuningDraft,this.family);this.render();this.setStatus('Original button assignments and analog defaults restored. Save to keep them.');});
    this.el('cm-cancel').addEventListener('click',()=>this.close(false));
    this.el('cm-save').addEventListener('click',()=>this.save());
    this.el('cm-analog-row').addEventListener('click',()=>this.toggleAnalog());
    this.el('cm-analog-back').addEventListener('click',()=>this.toggleAnalog(false));
    this.el('cm-tuning-enabled').addEventListener('click',()=>{const t=this.tuningProfile();t.enabled=!t.enabled;this.renderTuning();});
    this.el('cm-deadzone').addEventListener('click',()=>{const t=this.tuningProfile();t.deadzone=this.cycle(DEADZONES,t.deadzone);this.renderTuning();});
    this.el('cm-curve').addEventListener('click',()=>{const t=this.tuningProfile();t.curve=this.cycle(CURVES,t.curve);this.renderTuning();});
    this.el('cm-invert-left').addEventListener('click',()=>{const t=this.tuningProfile();t.invertLeft=(t.invertLeft+1)%4;this.renderTuning();});
    this.el('cm-invert-right').addEventListener('click',()=>{const t=this.tuningProfile();t.invertRight=(t.invertRight+1)%4;this.renderTuning();});
    this.el('cm-swap-sticks').addEventListener('click',()=>{const t=this.tuningProfile();t.swapSticks=!t.swapSticks;this.renderTuning();});
    this.el('cm-trigger-threshold').addEventListener('click',()=>{const t=this.tuningProfile();t.triggerThreshold=this.cycle(THRESHOLDS,t.triggerThreshold);this.renderTuning();});
  }
  open(){
    if(this.dialog?.open)return false;
    this.ensure();
    this.draft=this.mapping.load();this.tuningDraft=this.tuning.load();
    this.choosing=false;this.selected=0;this.family='xbox';
    this.el('cm-analog-panel').hidden=true;
    this.setStatus('Select a physical button, then Change. Cancel leaves saved settings unchanged.');
    this.root.style.display='flex';this.dialog.showModal();
    this.render();this.focus('cm-key-'+this.selected);
    this.startPolling();
    return true;
  }
  close(saved=false){
    if(!this.dialog?.open)return false;
    this.stopTest();this.stopPolling();
    this.dialog.close();this.root.style.display='none';
    this.choosing=false;this.draft=null;this.tuningDraft=null;
    this.onClose?.(saved);
    return true;
  }
  profile(){return this.draft.profiles[this.family];}
  tuningProfile(){return this.tuningDraft.profiles[this.family];}
  cycle(values,current){const index=values.indexOf(current);return values[(index+1)%values.length];}
  setStatus(text){this.status=text;if(this.el('cm-status'))this.el('cm-status').textContent=this.text(text);}
  selectFamily(family){
    if(!families.includes(family))return false;
    this.family=family;this.choosing=false;this.selected=0;this.render();
    this.el('cm-family-'+family).focus();return true;
  }
  selectKey(index){
    if(!Number.isInteger(index)||index<0||index>16)return false;
    this.selected=index;this.choosing=false;this.render();this.el('cm-key-'+index).focus();return true;
  }
  render(){
    if(!this.draft)return;
    for(const family of families){this.el('cm-family-'+family).classList.toggle('cm-active',family===this.family);}
    this.el('cm-profile-title').textContent=familyNames[this.family];
    this.el('cm-art').src=art[this.family];this.el('cm-art').alt=familyNames[this.family];
    this.renderKeys();
    const source=this.selected,target=this.profile().map[source];
    this.el('cm-selected').textContent=buttonNames[source];
    this.el('cm-selected-detail').textContent=familyNames[this.family]+' · '+this.text('Physical button');
    this.el('cm-face').textContent=buttonNames[source];
    this.el('cm-face').className='cm-face cm-face-'+this.family;
    this.el('cm-target-value').textContent=source===target?buttonNames[target]:buttonNames[source]+' → '+buttonNames[target];
    this.el('cm-target-note').textContent=this.text(source===target?'Original':'Swapped');
    this.el('cm-change').disabled=source===16||this.testing;
    this.el('cm-test').textContent=this.text(this.testing?'Stop test':'Test buttons');
    this.el('cm-analog-row').disabled=this.testing;
    this.el('cm-inspector-main').hidden=this.choosing;
    this.el('cm-choice').hidden=!this.choosing;
    if(this.choosing)this.renderTargets();
    this.renderChanges();this.renderTuning();
    this.el('cm-status').textContent=this.text(this.status??'');
  }
  renderKeys(){
    const grid=this.el('cm-key-grid');grid.textContent='';
    for(let index=0;index<17;index++){
      const button=this.document.createElement('button');
      button.type='button';button.id='cm-key-'+index;
      button.className='cm-key'+(this.selected===index?' cm-selected':'');
      button.textContent=buttonNames[index];
      button.addEventListener('click',()=>this.selectKey(index));
      grid.appendChild(button);
    }
  }
  renderChanges(){
    const box=this.el('cm-changes');box.textContent='';
    const map=this.profile().map;let changed=0;
    for(let source=0;source<16;source++)if(map[source]!==source){
      const chip=this.document.createElement('span');chip.className='cm-chip';
      chip.textContent=buttonNames[source]+' → '+buttonNames[map[source]];
      box.appendChild(chip);changed++;
    }
    if(!changed){const chip=this.document.createElement('span');chip.className='cm-chip';chip.textContent=this.text('No swaps');box.appendChild(chip);}
  }
  renderTargets(){
    const box=this.el('cm-targets');box.textContent='';
    const map=this.profile().map;
    for(const target of Array.from({length:16},(_,index)=>index)){
      if(trigger(this.selected)!==trigger(target))continue;
      const button=this.document.createElement('button');
      button.type='button';button.id='cm-target-'+target;button.className='cm-target'+(map[this.selected]===target?' cm-selected':'');
      button.textContent=buttonNames[target];
      button.addEventListener('click',()=>{
        if(assignMapping(this.draft,this.selected,target,this.family)){this.choosing=false;this.render();this.el('cm-change').focus();}
      });
      box.appendChild(button);
    }
  }
  renderTuning(){
    if(!this.tuningDraft)return;
    const t=this.tuningProfile();
    this.el('cm-analog-label').textContent=this.text('Analog tuning')+' · '+familyNames[this.family];
    this.el('cm-analog-title').textContent=this.text('Analog tuning')+' · '+familyNames[this.family];
    this.el('cm-analog-state').textContent=this.text(t.enabled?'Enabled':'Disabled');
    this.el('cm-tuning-enabled').textContent=this.text('Analog tuning')+': '+this.text(t.enabled?'ON':'OFF');
    this.el('cm-deadzone').textContent=this.text('Deadzone')+': '+(t.deadzone?Math.round(t.deadzone*100)+'%':this.text('none'));
    this.el('cm-curve').textContent=this.text('Curve')+': '+this.text(curveNames[t.curve]??'Linear');
    this.el('cm-invert-left').textContent=this.text('Invert left')+': '+this.text(invertNames[t.invertLeft]);
    this.el('cm-invert-right').textContent=this.text('Invert right')+': '+this.text(invertNames[t.invertRight]);
    this.el('cm-swap-sticks').textContent=this.text('Swap sticks')+': '+this.text(t.swapSticks?'ON':'OFF');
    this.el('cm-trigger-threshold').textContent=this.text('Trigger threshold')+': '+(t.triggerThreshold?Math.round(t.triggerThreshold*100)+'%':this.text('none'));
    this.el('cm-analog-toggle').textContent=this.el('cm-analog-panel').hidden?'›':'⌄';
  }
  toggleAnalog(force){
    const panel=this.el('cm-analog-panel');
    const open=force===undefined?panel.hidden:force;
    panel.hidden=!open;this.renderTuning();
    if(open)this.el('cm-tuning-enabled').focus();else this.el('cm-analog-row').focus();
  }

  focus(id){
    const node=this.el(id);
    if(node&&!node.disabled){this.focused=id;node.focus();node.scrollIntoView?.({block:'nearest'});}
    return node;
  }
  controls(){
    return Array.from(this.dialog.querySelectorAll('button')).filter(node=>!node.disabled&&!node.hidden&&node.getClientRects().length);
  }
  footerControls(){
    return ['cm-reset','cm-cancel','cm-save'].map(id=>this.el(id)).filter(node=>node&&!node.disabled&&!node.hidden&&node.getClientRects().length);
  }
  moveFooter(dx){
    const items=this.footerControls();if(!items.length)return false;
    const index=items.indexOf(this.el(this.focused));
    this.focus(items[index<0?0:(index+dx+items.length)%items.length].id);return true;
  }
  targetControls(){
    return Array.from(this.dialog.querySelectorAll('.cm-target')).filter(node=>!node.disabled&&!node.hidden&&node.getClientRects().length);
  }
  moveTargets(dx,dy){
    const items=this.targetControls();if(!items.length)return false;
    const index=items.indexOf(this.el(this.focused));
    if(index<0){this.focus(items[0].id);return true;}
    const columns=2,row=Math.floor(index/columns),column=index%columns;
    if(dx){this.focus(items[Math.min(items.length-1,row*columns+(column+dx+columns)%columns)].id);return true;}
    if(dy<0){if(row>0)this.focus(items[index-columns].id);return true;}
    if(dy>0){const below=index+columns;this.focus(below<items.length?items[below].id:'cm-choice-cancel');return true;}
    return true;
  }
  panelControls(){
    return ['cm-tuning-enabled','cm-deadzone','cm-curve','cm-invert-left','cm-invert-right',
      'cm-swap-sticks','cm-trigger-threshold','cm-analog-back']
      .map(id=>this.el(id)).filter(node=>node&&!node.disabled&&!node.hidden&&node.getClientRects().length);
  }
  analogOpen(){return !!this.el('cm-analog-panel')&&!this.el('cm-analog-panel').hidden;}
  moveWithin(items,dx,dy){
    const current=this.el(this.focused);
    if(!current||!items.includes(current)){if(items.length)this.focus(items[0].id);return true;}
    const from=current.getBoundingClientRect();let best=null,distance=Infinity;
    items.forEach(node=>{
      if(node===current)return;
      const rect=node.getBoundingClientRect(),x=(rect.left+rect.right-from.left-from.right)/2,y=(rect.top+rect.bottom-from.top-from.bottom)/2;
      if((dx&&dx*x<=1)||(dy&&dy*y<=1))return;
      const score=dx?Math.abs(x)+Math.abs(y)*3:Math.abs(y)+Math.abs(x)*3;
      if(score<distance){distance=score;best=node;}
    });
    if(best){this.focus(best.id);return true;}
    return false;
  }
  move(dx,dy){
    const current=this.el(this.focused),items=this.controls();
    if(!current||!items.includes(current)){if(items.length)this.focus(items[0].id);return;}
    if(this.testing){if(this.focused!=='cm-test')this.focus('cm-test');return;}
    if(this.analogOpen()){
      const panel=this.panelControls();
      if(!panel.length)return;
      if(!panel.includes(current)){this.focus(panel[0].id);return;}
      if(!this.moveWithin(panel,dx,dy)&&dy<0)this.toggleAnalog(false);
      return;
    }
    if(this.choosing){
      if(this.focused==='cm-choice-cancel'){
        if(dy<0){const targets=this.targetControls();if(targets.length)this.focus(targets[targets.length-1].id);}
        return;
      }
      this.moveTargets(dx,dy);return;
    }
    if(this.focused==='cm-analog-row'){
      if(dy>0){this.focus('cm-cancel');return;}
      if(dy<0){this.focus('cm-test');return;}
      if(dx<0){this.focus('cm-reset');return;}
      if(dx>0){this.focus('cm-save');return;}
      return;
    }
    if(['cm-reset','cm-cancel','cm-save'].includes(this.focused)){
      if(dy<0){this.focus('cm-analog-row');return;}
      if(dx)this.moveFooter(dx);return;
    }
    if(this.focused==='cm-change'||this.focused==='cm-test'){
      if(dy>0){this.focus('cm-analog-row');return;}
      if(dy<0){this.focus('cm-key-'+this.selected);return;}
      if(dx){this.focus(this.focused==='cm-change'?'cm-test':'cm-change');return;}
      return;
    }
    const key=/^cm-key-(\d+)$/.exec(this.focused);
    if(key){
      const index=Number(key[1]),row=Math.floor(index/8);
      if(dx){this.selectKey(row*8+(index%8+dx+8)%8);return;}
      if(dy<0){if(index<8)this.focus('cm-family-'+this.family);else this.selectKey(index-8);return;}
      if(dy>0){if(index>=8)this.focus('cm-change');else this.selectKey(index+8);return;}
    }
    if(this.focused.indexOf('cm-family-')===0){
      if(dx){this.switchFamily(dx);return;}
      if(dy>0)this.focus('cm-key-'+this.selected);
      return;
    }
    this.moveWithin(items,dx,dy);
  }
  switchFamily(delta){
    if(this.testing||this.choosing)return false;
    const index=families.indexOf(this.family);
    return this.selectFamily(families[(index+delta+families.length)%families.length]);
  }
  startPolling(){
    this.stopPolling();
    const tick=()=>{
      if(!this.dialog?.open){this.pollFrame=0;return;}
      this.pollPads();
      this.pollFrame=this.frame.requestAnimationFrame(tick);
    };
    this.pollFrame=this.frame.requestAnimationFrame(tick);
  }
  stopPolling(){if(this.pollFrame&&typeof this.frame.cancelAnimationFrame==='function')this.frame.cancelAnimationFrame(this.pollFrame);this.pollFrame=0;}
  pollPads(){
    const pads=this.navigator?.getGamepads?.()??[];
    for(const pad of pads){
      if(!pad?.connected)continue;
      const l1=!!pad.buttons?.[4]?.pressed,r1=!!pad.buttons?.[5]?.pressed;
      if(!this.testing&&!this.choosing){
        if(l1&&!this.previousL1)this.switchFamily(-1);
        else if(r1&&!this.previousR1)this.switchFamily(1);
      }
      this.previousL1=l1;this.previousR1=r1;
      if(!this.testing)continue;
      if(!this.testSession)this.testSession=new MappingTestSession(()=>this.stopTest(),this.frame);
      this.testSession.update(pad);
      for(let index=0;index<16;index++){
        const node=this.el('cm-key-'+index);
        if(node)node.classList.toggle('cm-pressed',!!pad.buttons?.[index]?.pressed);
      }
    }
  }
  startTest(){
    if(this.testing)return false;
    this.toggleAnalog(false);
    this.testing=true;this.choosing=false;this.render();
    this.status='Press buttons to see them light up. Hold Guide for 3 seconds to exit the test.';
    this.el('cm-test-hint-text').textContent=this.text(this.status);
    this.el('cm-status').textContent=this.text(this.status);
    this.focus('cm-test');
    return true;
  }
  stopTest(){
    if(!this.testing){this.testSession=null;return false;}
    this.testing=false;this.testSession?.stop();this.testSession=null;
    for(let index=0;index<16;index++)this.el('cm-key-'+index)?.classList.remove('cm-pressed');
    this.render();this.setStatus('Test finished. Menu navigation stays on the original layout.');
    return true;
  }
  save(){
    try{this.mapping.save(this.draft);}catch(_){this.setStatus('Could not save. Check storage and try again; your previous layout is unchanged.');return false;}
    try{this.tuning.save(this.tuningDraft);}catch(_){this.setStatus('Could not save the analog response. Check storage and try again.');return false;}
    this.close(true);return true;
  }
}
