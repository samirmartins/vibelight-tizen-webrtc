// Library browsing: cards, covers, filters, favorites and Play/Resume.
// GatewayClient preserves protocol envelopes; the store consumes their apps array.
import {LibraryStore} from '../src/library-store.mjs';
import {CoverCache,artworkBlob} from '../src/cover-cache.mjs';

export class LibraryScreen {
  constructor({document=globalThis.document,storage=globalThis.localStorage,trust,clientFactory,onStatus=()=>{},onLaunch=null,preferences=null,onRender=()=>{},onBack=()=>{},onLeave=()=>{},cache=null}={}){
    Object.assign(this,{document,storage,trust,clientFactory,onStatus,onLaunch,preferences,onRender,onBack,onLeave,cache:cache??new CoverCache()});
    this.openState=false;this.focusId=null;this.zone='cards';this.actionIndex=0;
    this.actionIds=['libraryAll','libraryFavorites','libraryRecent','libraryRefresh','libraryWake','libraryPlay','libraryFavorite'];
    this.store=new LibraryStore(storage);this.filter='all';this.record=null;this.client=null;
    this.selected=null;this.urls=new Map();this.epoch=0;this.coverEpoch=0;this.coversPaused=false;this.listeners=[];
  }
  el(id){return this.document.getElementById(id);}
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    for(const [id,filter] of [['libraryAll','all'],['libraryFavorites','favorites'],['libraryRecent','recent']])
      this.bind(this.el(id),'click',()=>this.setFilter(filter));
    this.bind(this.el('libraryFavorite'),'click',()=>this.toggleFavorite());
    this.bind(this.el('libraryRefresh'),'click',()=>this.refresh());
    this.bind(this.el('libraryPlay'),'click',()=>this.launchSelected());
    this.el('libraryPlay').disabled=!this.onLaunch;
    this.el('libraryPlay').title=this.onLaunch?'':'Streaming is unavailable.';
    return this;
  }
  open(entry){
    if(!entry)return false;
    this.mount();
    this.closeClient();
    this.coversPaused=false;this.entry=entry;this.filter='all';this.selected=null;this.zone='cards';this.actionIndex=0;
    this.openState=true;
    this.el('host-grid').style.display='none';
    this.el('console-panel').style.display='';
    this.el('game-grid').style.display='grid';
    this.document.body.classList.add('console-library');
    this.el('libraryHost').textContent=entry.host;
    this.el('libraryTitle').textContent='Your library';
    this.status('Loading library…');
    this.client=this.clientFactory(entry);
    const epoch=++this.epoch;
    Promise.resolve(this.client.connect?.(entry)).then(()=>this.refresh(epoch)).catch(()=>{
      if(epoch===this.epoch)this.status('The PC library could not be loaded.');
    });
    return true;
  }
  refresh(epoch=this.epoch){
    if(!this.client||this.coversPaused)return Promise.resolve(false);
    this.status('Refreshing library…');
    return Promise.resolve(this.client.listApps()).then(response=>{
      if(epoch!==this.epoch)return false;
      this.record=this.store.update(this.entry.fingerprint,'gateway',response.apps);
      this.selected=this.record.focus;
      this.focusId=this.selected??this.record.apps[0]?.id??null;
      this.render();this.loadCovers(epoch);
      this.status(this.record.apps.length?`${this.record.apps.length} games`:'No games on this PC.');
      return true;
    }).catch(()=>{if(epoch===this.epoch)this.status('The PC library could not be loaded.');return false;});
  }
  status(text){const node=this.el('libraryStatus');if(node&&node.textContent!==text)node.textContent=text;}
  setFilter(filter){
    if(!['all','favorites','recent'].includes(filter))return false;
    this.filter=filter;this.render();return true;
  }
  items(){const descending=this.preferences?.load()?.sortAppsDescending===true;return this.record?this.store.list(this.record,this.filter,descending):[];}
  render(){
    const grid=this.el('game-grid');grid.textContent='';
    for(const [id,name] of [['libraryAll','all'],['libraryFavorites','favorites'],['libraryRecent','recent']])
      this.el(id).setAttribute('aria-pressed',String(this.filter===name));
    const items=this.items();
    if(!items.some(app=>app.id===this.focusId)){
      this.focusId=items.find(app=>app.id===this.record?.focus)?.id??items[0]?.id??null;
      this.selected=this.focusId;
    }
    for(const app of items){
      const card=this.document.createElement('button');
      card.type='button';card.tabIndex=-1;
      card.id='game-container-'+app.id;
      card.className='game-container console-card';card.dataset.appId=app.id;
      card.setAttribute('aria-label',app.title);
      const image=this.document.createElement('img');image.alt='';
      image.src=this.urls.get(app.id)??'static/res/placeholder_error.svg';
      const label=this.document.createElement('span');label.className='console-card-title';label.textContent=app.title;
      const badge=this.document.createElement('span');badge.className='console-card-badge';
      badge.textContent=app.running?'Resume':this.record.favorites.includes(app.id)?'★':'';
      card.append(image,label,badge);
      card.addEventListener('click',()=>this.select(app.id));
      card.addEventListener('focus',()=>{if(this.selected!==app.id)this.select(app.id);});
      if(this.focusId===app.id)card.classList.add('hovered');
      if(this.selected===app.id)card.classList.add('console-card-selected');
      grid.appendChild(card);
    }
    this.el('libraryEmpty').hidden=items.length!==0;
    this.el('libraryEmpty').textContent=this.record?.apps.length
      ?'No games in this section. Choose All games.':'Start the gateway and pair this TV.';
    const favorite=this.el('libraryFavorite');
    if(favorite)favorite.setAttribute('aria-pressed',String(Boolean(this.selected&&this.record?.favorites.includes(this.selected))));
    this.el('libraryPlay').disabled=!this.onLaunch||!items.some(app=>app.id===this.selected);
    this.onRender();
    return items.length;
  }
  select(id){
    if(!this.record||!this.record.apps.some(app=>app.id===id))return false;
    this.selected=id;this.focusId=id;this.store.select(this.record,id);this.render();
    const card=this.el('game-container-'+id);card?.scrollIntoView?.({block:'nearest'});card?.focus?.();return true;
  }
  isOpen(){return this.openState;}
  paintActions(){
    for(const [index,id] of this.actionIds.entries())this.el(id)?.classList.toggle('hovered',this.zone==='actions'&&index===this.actionIndex);
    if(this.zone==='actions')this.el(this.actionIds[this.actionIndex])?.focus();
    if(this.zone==='cards')for(const id of this.actionIds)this.el(id)?.classList.remove('hovered');
  }
  moveActions(direction){
    const step=direction==='up'||direction==='left'?-1:1;
    this.actionIndex=(this.actionIndex+step+this.actionIds.length)%this.actionIds.length;
    this.paintActions();return true;
  }
  move(direction){
    if(this.zone==='actions'){
      if(direction==='down'){this.zone='cards';this.paintActions();this.select(this.focusId);return true;}
      return this.moveActions(direction);
    }
    const items=this.items();if(!items.length)return false;
    const current=Math.max(0,items.findIndex(app=>app.id===this.focusId)),columns=this.columns();
    if(direction==='up'&&current<columns){this.zone='actions';this.paintActions();return true;}
    const step=direction==='up'?-columns:direction==='down'?columns:direction==='left'?-1:1;
    const row=Math.floor(current/columns)*columns;
    const index=direction==='left'||direction==='right'
      ?Math.max(row,Math.min(items.length-1,row+columns-1,current+step))
      :Math.max(0,Math.min(items.length-1,current+step));
    this.focusId=items[index].id;this.paintActions();this.select(this.focusId);return true;
  }
  columns(){
    const cards=[...this.el('game-grid').children];if(!cards.length)return 1;
    const top=cards[0].getBoundingClientRect().top;
    return Math.max(1,cards.filter(card=>Math.abs(card.getBoundingClientRect().top-top)<1).length);
  }
  filterStep(delta){
    const filters=['all','favorites','recent'];this.zone='cards';
    return this.setFilter(filters[(filters.indexOf(this.filter)+delta+filters.length)%filters.length]);
  }
  page(delta){
    const items=this.items();if(!items.length)return false;
    const current=Math.max(0,items.findIndex(app=>app.id===this.focusId));
    this.zone='cards';this.paintActions();
    return this.select(items[Math.max(0,Math.min(items.length-1,current+delta*2*this.columns()))].id);
  }
  launchSelected(){
    const app=this.items().find(entry=>entry.id===this.selected);
    if(!this.onLaunch||!app)return false;
    const current=this.record.apps.find(entry=>entry.running===true&&entry.id!==app.id)??null;
    this.onLaunch(app,current);return true;
  }
  accept(){
    if(this.zone==='actions'){this.el(this.actionIds[this.actionIndex])?.click();return true;}
    return this.launchSelected();
  }
  back(){
    if(!this.openState)return false;
    this.openState=false;this.closeClient();
    this.document.body.classList.remove('console-library');
    this.el('console-panel').style.display='none';this.el('game-grid').style.display='none';
    this.onBack();return true;
  }
  input(action){
    if(!this.openState)return false;
    if(action==='back')return this.back();
    if(action==='accept')return this.accept();
    if(['up','down','left','right'].includes(action))return this.move(action);
    return false;
  }
  toggleFavorite(){
    if(!this.record||!this.items().some(app=>app.id===this.selected))return false;
    const ok=this.store.favorite(this.record,this.selected);this.render();return ok;
  }
  coverKey(appId){return (this.entry?.fingerprint??'')+':gateway:'+appId;}
  showCover(appId,blob){
    if(!(blob instanceof Blob))return false;
    const previous=this.urls.get(appId);if(previous)URL.revokeObjectURL(previous);
    const url=URL.createObjectURL(blob);this.urls.set(appId,url);
    const image=this.el('game-container-'+appId)?.querySelector('img');
    if(image)image.src=url;
    return true;
  }
  pauseCovers(){
    if(this.coversPaused)return;
    // Invalidate late catalog/cover work without closing the shared stream socket.
    this.coversPaused=true;++this.epoch;++this.coverEpoch;
    this.client?.cancelArtwork?.();
  }
  resumeCovers(){this.coversPaused=false;}
  loadCovers(epoch){
    if(this.coversPaused||epoch!==this.epoch||!this.client?.artwork||!this.cache)return;
    const client=this.client,generation=++this.coverEpoch;
    client.cancelArtwork?.();
    const active=()=>!this.coversPaused&&epoch===this.epoch&&generation===this.coverEpoch&&client===this.client;
    const apps=this.items().slice();
    const next=()=>{
      if(!active()||!apps.length)return;
      const app=apps.shift(),key=this.coverKey(app.id);
      Promise.resolve(this.cache.get(key)).then(cached=>{
        if(!active())return false;
        if(cached instanceof Blob){this.showCover(app.id,cached);return null;}
        return Promise.resolve(client.artwork(app.id)).then(message=>{
          if(!active())return;
          const blob=artworkBlob(message);if(!blob)return;
          this.showCover(app.id,blob);
          Promise.resolve(this.cache.put(key,blob)).catch(()=>{});
        });
      }).catch(()=>{}).then(next);
    };
    next();next();
  }
  closeClient(){
    ++this.epoch;++this.coverEpoch;
    this.onLeave();
    try{this.client?.close?.();}catch(_){/* Local teardown only. */}
    this.client=null;
    for(const url of this.urls.values())URL.revokeObjectURL(url);
    this.urls.clear();
  }
  closeCache(){try{this.cache?.close?.();}catch(_){}}
  destroy(){this.closeClient();this.closeCache();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
