// Hosts screen and gateway pairing. The TV pairs with the VibeLight gateway, not
// with the Moonlight host: there is no Sunshine PIN here. The trusted device is
// confirmed by comparing the announced fingerprint and approving on the PC.
import {endpoint} from '../src/trust-store.mjs';
import {parseGatewayAddress,formatEndpoint} from '../src/gateway-address.mjs';

// The release's navigation marks the control that has the focus as 'hovered'; the same mark follows the focus here.
function markFocus(buttons){
  for(const button of buttons){
    button.addEventListener('focus',()=>button.classList.add('hovered'));
    button.addEventListener('blur',()=>button.classList.remove('hovered'));
  }
}

export class HostsScreen {
  constructor({document=globalThis.document,trust,pairingFactory,onOpen=()=>{},scope=globalThis,
    discoveryFactory=null,networkInfo=null,crypto=globalThis.crypto,preferences=null,onDelete=()=>{},onWake=()=>{},onRefresh=()=>{},onProfile=()=>{},
    // check(entry) answers {online, paired, name, mac} once per visit; runningId(entry) is the game running on that PC; mac(entry) the saved MAC.
    check=null,runningId=()=>0,mac=()=>null}={}){
    Object.assign(this,{document,trust,pairingFactory,onOpen,scope,discoveryFactory,networkInfo,crypto,preferences,onDelete,onWake,onRefresh,onProfile,check,runningId,mac});
    this.states=new Map();this.statusEpoch=0;this.clickLocked=false;
    this.discovered=[];this.discoveryPending=false;this.openState=false;this.focusId=null;
    this.discoveryRun=null;
    this.pairing=null;this.listeners=[];this.active=null;
  }
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.bind(this.document.getElementById('addHostContainer'),'click',()=>this.openAdd());
    this.bind(this.document.getElementById('cancelAddHost'),'click',()=>this.cancel());
    this.bind(this.el('ipAddressFieldModeSwitch'),'change',()=>this.applyFieldMode());
    this.bind(this.document.getElementById('continueAddHost'),'click',()=>this.probe());
    this.bind(this.document.getElementById('cancelPairing'),'click',()=>this.cancel());
    this.render();
    return this;
  }
  el(id){return this.document.getElementById(id);}
  open(){
    this.openState=true;
    this.el('settings-list').classList.add('hide-container');
    this.el('settings-list').style.display='none';
    this.el('host-grid').style.display='';
    this.document.body.classList.remove('console-library');
    this.el('header-title').textContent='PCs';
    this.render();
    if(!this.focusId)this.focusId=this.cardIds()[0]??null;
    this.paint();
    this.discover();
    this.refreshStatus();
    return true;
  }
  cards(){return [...this.document.querySelectorAll('#host-grid .host-container, #addHostContainer')];}
  press(){const card=this.el(this.focusId);const button=card?.querySelector('.host-menu');if(!button)return false;button.click();return true;}
  // One check of every saved PC per visit to the list, as the release does; leaving the list drops the answers still due.
  names(){try{return JSON.parse(this.scope.localStorage.getItem('vibelight.webrtc.host-names.v1'))||{};}catch(_){return {};}}
  rememberName(entry,name){
    if(typeof name!=='string'||!name||name.length>120)return;
    try{const names=this.names();if(names[entry.fingerprint]===name)return;names[entry.fingerprint]=name;this.scope.localStorage.setItem('vibelight.webrtc.host-names.v1',JSON.stringify(names));}catch(_){/* The name is only a label. */}
  }
  displayName(entry){return this.states.get(entry.fingerprint)?.name||this.names()[entry.fingerprint]||entry.host;}
  refreshStatus(){
    if(!this.check||!this.openState)return Promise.resolve();
    const epoch=++this.statusEpoch;
    let entries;try{entries=this.trust.read();}catch(_){return Promise.resolve();}
    this.states.clear();
    return Promise.all(entries.map(async entry=>{
      let answer;
      try{answer=await Promise.race([this.check(entry),new Promise((_,reject)=>this.scope.setTimeout(()=>reject(new Error('timeout')),8000))]);}
      catch(_){answer={online:false};}
      if(epoch!==this.statusEpoch||!this.openState)return;
      this.applyStatus(entry,answer);
    }));
  }
  applyStatus(entry,answer){
    const state={online:answer?.online===true,paired:answer?.paired!==false,name:typeof answer?.name==='string'?answer.name:null,mac:typeof answer?.mac==='string'?answer.mac:null};
    this.states.set(entry.fingerprint,state);this.rememberName(entry,state.name);
    this.paintStatus(entry);
  }
  paintStatus(entry){
    const state=this.states.get(entry.fingerprint),id=entry.fingerprint;
    const indicator=this.el('host-status-'+id),hint=this.el('host-wake-'+id),cell=this.el('host-'+id),text=this.el('host-container-'+id)?.querySelector('.host-text');
    if(text){text.textContent=this.displayName(entry);text.classList.toggle('disable-animation',text.textContent.length<=26);}
    const card=this.el('host-container-'+id),menuButton=this.el('hostMenuButton-'+id);
    if(card)card.setAttribute('aria-label',this.displayName(entry));
    if(menuButton)menuButton.setAttribute('aria-label',this.displayName(entry)+' menu');
    if(hint)hint.textContent=state?.online===true?'PC menu · Wake-on-LAN':'Offline · OK: Wake PC';
    if(cell)cell.classList.toggle('host-cell-inactive',state?.online===false);
    if(!indicator)return;
    if(!state){indicator.style.display='none';indicator.textContent='';}
    else if(!state.online){indicator.style.display='block';indicator.textContent='warning';}
    else if(!state.paired){indicator.style.display='block';indicator.textContent='lock';}
    else{indicator.style.display='none';indicator.textContent='';}
  }
  // The release's menu dialog of a PC card (platform/index.js, hostMenuDialog) with its actions in the release's order.
  openMenu(entry){
    const d=this.document,uid=entry.fingerprint,name=this.displayName(entry);
    if(this.scope.isDialogOpen||this.el('hostMenuDialogOverlay-'+uid))return false;
    const make=(tag,attrs={},text)=>{const node=d.createElement(tag);for(const key of Object.keys(attrs))node.setAttribute(key,attrs[key]);if(text!==undefined)node.textContent=text;return node;};
    const overlay=make('div',{id:'hostMenuDialogOverlay-'+uid,class:'dialog-overlay'});d.body.appendChild(overlay);
    const dialog=make('dialog',{id:'hostMenuDialog-'+uid,class:'mdl-dialog'});overlay.appendChild(dialog);
    dialog.appendChild(make('h3',{id:'hostMenuDialogTitle-'+uid,class:'mdl-dialog__title'},name));
    const content=make('div',{class:'mdl-dialog__content'});dialog.appendChild(content);
    const close=()=>{overlay.style.display='none';if(dialog.open)dialog.close();overlay.remove();this.scope.isDialogOpen=false;};
    const actions=[['refreshApps-'+name,'Refresh games',()=>this.onRefresh(entry)],
      ['wakeHost-'+name,'Wake PC (Wake-on-LAN)',()=>this.scope.setTimeout(()=>this.onWake(entry),100)],
      ['streamProfile-'+name,'Stream profile',()=>this.scope.setTimeout(()=>this.onProfile(entry),100)],
      ['deleteHost-'+name,'Delete PC',()=>this.scope.setTimeout(()=>this.onDelete(entry),100)],
      ['viewDetails-'+name,'View Details',()=>this.scope.setTimeout(()=>this.showDetails(entry),100)]];
    const buttonClass='mdl-button mdl-js-button mdl-button--raised mdl-button--colored mdl-js-ripple-effect';
    for(const [id,text,action] of actions){
      const button=make('button',{type:'button',id,class:buttonClass},text);
      button.addEventListener('click',()=>{action();close();});
      content.appendChild(button);
    }
    const bar=make('div',{class:'mdl-dialog__actions'});dialog.appendChild(bar);
    const closeButton=make('button',{type:'button',id:'closeHostMenu',class:buttonClass},'Close');
    closeButton.addEventListener('click',close);bar.appendChild(closeButton);
    markFocus([...content.querySelectorAll('button'),closeButton]);
    overlay.style.display='flex';dialog.showModal();this.scope.isDialogOpen=true;
    content.querySelector('button')?.focus();
    return true;
  }
  // The release's details dialog (hostDetailsDialog). The PC's ports and local address are not known to the TV, so they read NULL.
  showDetails(entry){
    const d=this.document,uid=entry.fingerprint;
    if(this.el('hostDetailsDialogOverlay-'+uid))return false;
    const make=(tag,attrs={},text)=>{const node=d.createElement(tag);for(const key of Object.keys(attrs))node.setAttribute(key,attrs[key]);if(text!==undefined)node.textContent=text;return node;};
    const state=this.states.get(uid),mac=state?.mac??this.mac(entry),running=this.runningId(entry)||0;
    const overlay=make('div',{id:'hostDetailsDialogOverlay-'+uid,class:'dialog-overlay'});d.body.appendChild(overlay);
    const dialog=make('dialog',{id:'hostDetailsDialog-'+uid,class:'mdl-dialog'});overlay.appendChild(dialog);
    dialog.appendChild(make('h3',{id:'hostDetailsDialogTitle-'+uid,class:'mdl-dialog__title'},'Host Details'));
    const content=make('div',{class:'mdl-dialog__content'});dialog.appendChild(content);
    const address=(String(entry.host).includes(':')?'['+entry.host+']':entry.host)+':'+entry.port;
    const text=make('p',{id:'hostDetailsDialogText-'+uid,class:'host-details-text',style:'white-space: pre-line;'},
      ['Name: '+this.displayName(entry),(state?.online===true?'State: ONLINE':'State: OFFLINE'),'Active Address: '+address,'UUID: '+uid,
        'Local Address: NULL','MAC Address: '+(mac||'NULL'),'Pair State: '+(state?.paired===false?'UNPAIRED':'PAIRED'),
        'Running Game ID: '+running,'HTTP Port: NULL','HTTPS Port: NULL'].join('\n'));
    content.appendChild(text);
    const bar=make('div',{class:'mdl-dialog__actions'});dialog.appendChild(bar);
    const close=make('button',{type:'button',id:'closeHostDetails',class:'mdl-button mdl-js-button mdl-button--raised mdl-button--colored mdl-js-ripple-effect'},'Close');
    close.addEventListener('click',()=>{overlay.style.display='none';if(dialog.open)dialog.close();overlay.remove();this.scope.isDialogOpen=false;});
    bar.appendChild(close);
    markFocus([close]);
    overlay.style.display='flex';dialog.showModal();this.scope.isDialogOpen=true;close.focus();
    return true;
  }
  isOpen(){return this.openState;}
  cardIds(){return this.cards().map(card=>card.id);}
  paint(){
    for(const card of this.cards())card.classList.toggle('hovered',card.id===this.focusId);
    const current=this.focusId?this.el(this.focusId):null;current?.scrollIntoView?.({block:'nearest'});current?.focus?.();
  }
  move(direction){
    const ids=this.cardIds();if(!ids.length)return false;
    const current=ids.indexOf(this.focusId),step=direction==='up'||direction==='left'?-1:1;
    const index=current<0?0:(current+step+ids.length)%ids.length;
    this.focusId=ids[index];this.paint();return true;
  }
  accept(){
    const card=this.focusId?this.el(this.focusId):null;
    if(!card)return false;card.click();return true;
  }
  input(action){
    if(!this.openState)return false;
    if(['up','down','left','right'].includes(action))return this.move(action);
    if(action==='accept')return this.accept();
    return false;
  }
  async discover(){
    if(!this.openState||this.document.hidden||!this.discoveryFactory||!this.networkInfo||this.discoveryPending)return [];
    const run={network:null,timer:null,resume:null};
    this.discoveryRun=run;
    this.discoveryPending=true;
    const active=()=>this.discoveryRun===run&&this.openState&&!this.document.hidden;
    try{
      let info;
      for(let attempt=0;attempt<3&&active();attempt++){
        try{info=await this.networkInfo();}catch(_){/* Network services can be unavailable during TV startup. */}
        if(info?.ip&&info?.mask)break;
        if(attempt<2&&active())await new Promise(resolve=>{
          run.resume=resolve;run.timer=this.scope.setTimeout(resolve,1000);
        });
      }
      if(!active()||!info?.ip||!info?.mask)return [];
      const bytes=new Uint8Array(16);this.crypto?.getRandomValues?.(bytes);
      const nonce=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
      const discovery=run.network=this.discoveryFactory();
      let saved=[];try{saved=this.trust.read();}catch(_){}
      const ports=[...new Set([8000,...saved.map(entry=>entry.port)])];
      const found=new Map();
      const add=host=>{if(host&&typeof host.host==='string')found.set(formatEndpoint(host.host,host.port),host);};
      const update=()=>{
        if(!active())return;
        this.discovered=[...found.values()];this.render();
      };
      const result=await discovery.request('discover',{ip:info.ip,mask:info.mask,nonce,ports},8000,host=>{
        if(!active())return;
        add(host);update();
      });
      if(!active())return [];
      if(Array.isArray(result?.hosts)){found.clear();result.hosts.forEach(add);}
      update();
      return this.discovered;
    }catch(_){return [];}
    finally{if(this.discoveryRun===run){this.discoveryRun=null;this.discoveryPending=false;}}
  }
  cancelDiscovery(){
    const run=this.discoveryRun;if(!run)return;
    this.discoveryRun=null;this.discoveryPending=false;
    if(run.timer!==null)this.scope.clearTimeout(run.timer);
    run.resume?.();run.network?.close?.();
  }
  render(){
    for(const card of this.cards())if(card.id!=='addHostContainer')card.remove();
    const grid=this.el('host-grid');
    const add=this.el('addHostContainer');
    let entries=[];
    try{entries=this.trust.read();}catch(_){entries=[];}
    const known=new Set(entries.map(entry=>formatEndpoint(entry.host,entry.port)));
    for(const entry of entries){
      const name=this.displayName(entry),card=this.document.createElement('div');
      // The release's PC card (platform/index.js, addHostToGrid).
      card.id='host-container-'+entry.fingerprint;
      card.className='host-container mdl-card mdl-shadow--4dp';
      card.setAttribute('role','link');card.setAttribute('tabindex','0');
      card.setAttribute('aria-label',name);
      const title=this.document.createElement('div');
      title.id='host-'+entry.fingerprint;title.className='mdl-card__title mdl-card--expand';
      const box=this.document.createElement('div');
      box.className='host-title mdl-card__title-text';
      const text=this.document.createElement('span');
      text.className='host-text';text.textContent=name;text.classList.toggle('disable-animation',name.length<=26);
      box.appendChild(text);title.appendChild(box);card.appendChild(title);
      const menu=this.document.createElement('div');
      menu.id='hostMenuButton-'+entry.fingerprint;menu.className='host-menu';
      menu.setAttribute('role','button');menu.setAttribute('tabindex','0');menu.setAttribute('aria-label',name+' menu');
      menu.addEventListener('click',event=>{event.stopPropagation();this.focusId=card.id;this.openMenu(entry);});
      card.appendChild(menu);
      const indicator=this.document.createElement('i');indicator.id='host-status-'+entry.fingerprint;indicator.className='material-icons host-center-icon';
      const hint=this.document.createElement('span');hint.id='host-wake-'+entry.fingerprint;hint.className='host-wake-hint';hint.textContent='Offline · OK: Wake PC';
      card.appendChild(indicator);card.appendChild(hint);
      card.addEventListener('click',()=>{
        // One open per two seconds; a PC that did not answer opens Wake PC instead of its library (the release's hostChosen).
        if(this.clickLocked)return;
        this.clickLocked=true;this.scope.setTimeout(()=>{this.clickLocked=false;},2000);
        if(this.states.get(entry.fingerprint)?.online===false)this.onWake(entry);else this.onOpen(entry);
      });
      grid.insertBefore(card,add);
      if(this.states.has(entry.fingerprint))this.paintStatus(entry);
    }
    for(const host of this.discovered){
      if(known.has(formatEndpoint(host.host,host.port)))continue;
      const card=this.document.createElement('div');
      card.id='host-container-discovered-'+host.host+(host.port===8000?'':':'+host.port);
      card.className='host-container mdl-card mdl-shadow--4dp';
      card.dataset.discovered='true';card.setAttribute('role','link');card.tabIndex=0;
      card.setAttribute('aria-label',host.name||host.host);
      const title=this.document.createElement('div');
      title.className='mdl-card__title mdl-card--expand';
      const box=this.document.createElement('div');
      box.className='host-title mdl-card__title-text';
      const text=this.document.createElement('span');
      text.className='host-text';text.textContent=(host.name||host.host)+' · Pair';
      box.appendChild(text);title.appendChild(box);card.appendChild(title);
      card.addEventListener('click',()=>{this.openAdd();this.el('ipAddressTextInput').value=formatEndpoint(host.host,host.port);this.probe(endpoint(host.host,host.port));});
      grid.insertBefore(card,add);
    }
    if(!this.focusId||!this.el(this.focusId))this.focusId=this.cardIds()[0]??null;
    this.paint();
    return entries.length+this.discovered.filter(host=>!known.has(formatEndpoint(host.host,host.port))).length;
  }
  fieldMode(){
    try{return this.preferences?.load()?.ipAddressFieldMode===true;}catch(_){return false;}
  }
  applyFieldMode(){
    const mode=this.fieldMode();
    const text=this.el('ipAddressInputField'),fields=this.el('ipAddressSelectFields');
    if(text)text.style.display=mode?'none':'';
    if(fields)fields.style.display=mode?'block':'none';
    for(let index=1;index<=4;index++){
      const select=this.el('ipAddressField'+index);
      if(!select||select.options.length)continue;
      for(let value=0;value<256;value++){const option=this.document.createElement('option');option.value=String(value);option.textContent=String(value);select.appendChild(option);}
      if(index===1)select.value='192';else if(index===2)select.value='168';else if(index===3)select.value='1';else select.value='10';
    }
    return mode;
  }
  parseAddress(value){
    if(this.fieldMode()){
      const parts=[1,2,3,4].map(index=>Number(this.el('ipAddressField'+index)?.value));
      if(parts.some(part=>!Number.isInteger(part)||part<0||part>255))return null;
      try{return endpoint(parts.join('.'),8000);}catch(_){return null;}
    }
    return parseGatewayAddress(value);
  }
  openAdd(){
    if(this.active)return false;
    this.cancelDiscovery();
    this.active='add';
    this.el('addHostDialogOverlay').style.display='flex';
    this.el('addHostDialog').showModal();
    this.scope.isDialogOpen=true;
    this.el('ipAddressTextInput').value='';
    this.el('continueAddHost').disabled=false;
    this.applyFieldMode();
    (this.fieldMode()?this.el('ipAddressField1'):this.el('ipAddressTextInput')).focus();
    return true;
  }
  dialogText(text){
    const node=this.el('pairingDialogText');
    if(node)node.textContent=text;
  }
  showPairing(){
    const text=this.el('pairingDialogText');
    if(text)text.style.display='';
    this.el('pairingDialogOverlay').style.display='flex';
    if(!this.el('pairingDialog').open)this.el('pairingDialog').showModal();
    this.scope.isDialogOpen=true;
    let confirm=this.el('confirmPairing');
    if(!confirm){
      confirm=this.document.createElement('button');
      confirm.type='button';confirm.id='confirmPairing';
      confirm.className='mdl-button mdl-js-button mdl-button--raised mdl-button--colored mdl-js-ripple-effect';
      confirm.textContent='Certificate matches';
      const actions=this.el('pairingDialog').querySelector('.mdl-dialog__actions');
      actions.insertBefore(confirm,actions.firstChild);
      confirm.addEventListener('click',()=>this.confirm());
    }
  }
  probe(target=null){
    target=target??this.parseAddress(this.el('ipAddressTextInput').value);
    if(!target){
      this.dialogText('Enter the PC name, IPv4 or [IPv6]:port shown by the gateway.');
      this.showPairing();this.el('confirmPairing').hidden=true;return false;
    }
    this.el('continueAddHost').disabled=true;
    this.dialogText('Checking the gateway certificate…');
    this.showPairing();this.el('confirmPairing').hidden=true;
    // A new check starts with a usable button, even when an earlier attempt was cancelled while it waited for the PC.
    this.el('confirmPairing').disabled=false;
    const prior=this.pairing;
    this.pairing=null;this.candidate=null;
    prior?.cancel?.();
    let pairing;
    pairing=this.pairing=this.pairingFactory({onState:state=>{
      if(pairing&&this.pairing===pairing)this.state(state);
    }});
    Promise.resolve(pairing.probe(target.host,target.port)).then(candidate=>{
      if(this.pairing!==pairing)return;
      this.candidate=candidate;
      this.dialogText('Compare this fingerprint with the gateway on the PC:\n'+candidate.fingerprint+'\n\nIf it matches, confirm and approve this TV on the PC.');
      this.el('confirmPairing').hidden=false;
      this.el('confirmPairing').focus();
    }).catch(error=>{
      if(this.pairing!==pairing)return;
      this.dialogText('Could not reach the gateway: '+(error?.message??'unknown error'));
      this.el('confirmPairing').hidden=true;
    });
    return true;
  }
  confirm(){
    if(!this.pairing||!this.candidate||this.el('confirmPairing').disabled)return false;
    const pairing=this.pairing;
    this.el('confirmPairing').disabled=true;
    this.dialogText('Approve this TV on the PC. Waiting for confirmation…');
    Promise.resolve(pairing.confirm()).then(()=>{
      if(this.pairing!==pairing)return;
      this.el('confirmPairing').disabled=false;
      this.candidate=null;this.pairing=null;
      this.closeDialogs();
      this.render();
      this.onOpen?.(null);
    }).catch(error=>{
      if(this.pairing!==pairing)return;
      this.el('confirmPairing').disabled=false;
      this.dialogText('Pairing did not complete: '+(error?.message??'unknown error'));
    });
    return true;
  }
  state(state){
    if(state?.state==='authorize-on-pc')this.dialogText('Approve this TV on the PC. Pairing code: '+state.code);
    else if(state?.state==='connecting')this.dialogText('Connecting to the gateway…');
    else if(state?.state==='paired')this.dialogText('Pairing complete.');
    else if(state?.state==='failed')this.dialogText('Pairing failed: '+(state.code??'unknown'));
  }
  cancel(){
    const pairing=this.pairing;
    this.pairing=null;this.candidate=null;this.active=null;
    try{pairing?.cancel?.();}catch(_){/* Closing the flow is local. */}
    this.closeDialogs();
    return true;
  }
  closeDialogs(){
    for(const [dialogId,overlayId] of [['addHostDialog','addHostDialogOverlay'],['pairingDialog','pairingDialogOverlay']]){
      const dialog=this.el(dialogId);
      if(dialog?.open)dialog.close();
      this.el(overlayId).style.display='none';
    }
    this.scope.isDialogOpen=false;this.active=null;
  }
  destroy(){this.cancelDiscovery();this.cancel();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
