// Library browsing: cards, covers, filters, favorites and Play/Resume.
// GatewayClient preserves protocol envelopes; the store consumes their apps array.
import {LibraryStore} from '../src/library-store.mjs';
import {CoverCache,artworkBlob} from '../src/cover-cache.mjs';

export class LibraryScreen {
  constructor({document=globalThis.document,storage=globalThis.localStorage,trust,clientFactory,onStatus=()=>{},onLaunch=null,preferences=null,onRender=()=>{},onBack=()=>{},onExit=()=>{},onLeave=()=>{},cache=null,profiles=null,onProfile=null,onOnline=()=>{}}={}){
    Object.assign(this,{document,storage,trust,clientFactory,onStatus,onLaunch,preferences,onRender,onBack,onExit,onLeave,profiles,onProfile,onOnline,cache:cache??new CoverCache()});
    this.openState=false;this.focusId=null;this.zone='cards';this.actionIndex=0;
    this.actionIds=['libraryPCsBtn','languageBtn','settingsBtn','quitRunningAppBtn',
      'libraryWake','libraryPlay','libraryFavorite','libraryProfile','libraryAll','libraryFavorites','libraryRecent','libraryRefresh'];
    // What the last finished check found: online, offline or unknown (not checked, or checking), and the
    // last finished answer kept while a new check runs (WASM 4.0.7 reachState/lastReach).
    this.reach='unknown';this.lastReach='unknown';this.lastReachEntry=null;
    // After a stream the host may still be closing its session: one more check before "unavailable".
    this.afterStream=false;this.retryTimer=0;
    this.timers={setTimeout:(fn,ms)=>setTimeout(fn,ms),clearTimeout:id=>clearTimeout(id)};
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
    this.bind(this.el('libraryProfile'),'click',()=>this.editProfile());
    this.bind(this.el('libraryRefresh'),'click',()=>this.refresh());
    this.bind(this.el('libraryPlay'),'click',()=>this.launchSelected());
    this.el('libraryPlay').disabled=!this.onLaunch;
    this.el('libraryPlay').title=this.onLaunch?'':'Streaming is unavailable.';
    this.bind(this.document,'focusin',event=>this.followFocus(event));
    return this;
  }
  // The bar follows the control that really got the focus, by pointer or by code (WASM 4.0.7 followFocus):
  // the next arrow starts from it and OK presses it. A focused card is handled by the card itself.
  followFocus(event){
    if(!this.openState||this.document.querySelector('dialog[open]'))return;
    const node=event?.target,items=this.visibleActions(),at=node?.id?items.indexOf(node):-1;
    if(at===-1)return;
    this.zone='actions';this.actionIndex=at;
    this.actionIds.forEach(id=>this.el(id)?.classList.remove('hovered'));
    node.classList.add('hovered');
  }
  open(entry){
    if(!entry)return false;
    this.mount();
    this.closeClient();
    this.coversPaused=false;this.entry=entry;this.filter='all';this.selected=null;this.zone='cards';this.actionIndex=0;
    this.openState=true;
    this.record=this.store.latest(entry.fingerprint);
    this.focusId=this.record?.focus??null;
    this.selected=this.focusId;
    this.show();
    this.el('libraryHost').textContent=entry.host;
    this.render();
    this.status('Checking PC...');
    this.client=this.clientFactory(entry);
    ++this.epoch;
    this.refresh();
    return true;
  }
  show(){
    this.el('host-grid').style.display='none';
    this.el('console-panel').style.display='block';
    this.el('game-grid').style.display='grid';
    this.el('header-title').textContent='Library';
    this.document.body.classList.add('console-library');
  }
  suspend(){
    this.el('console-panel').style.display='none';
    this.el('game-grid').style.display='none';
    this.document.body.classList.remove('console-library');
  }
  refresh(epoch=this.epoch){
    if(!this.client||this.coversPaused)return Promise.resolve(false);
    if(this.refreshing?.epoch===epoch)return this.refreshing.promise;
    const client=this.client,entry=this.entry;
    const active=()=>epoch===this.epoch&&client===this.client;
    const operation={epoch};
    this.status('Checking PC...');
    this.reach='unknown';
    operation.promise=(async()=>{
      if(!active())return false;
      if(!client.ready){
        try{await client.connect?.(entry);}
        catch(error){
          operation.unreachable=true;
          if(active()){
            this.reach=this.lastReach='offline';this.lastReachEntry=entry;
            if(this.afterStream){
              // The first check after a stream: check once more in a few seconds before saying unavailable.
              this.afterStream=false;this.status('Checking PC...');
              this.timers.clearTimeout(this.retryTimer);
              this.retryTimer=this.timers.setTimeout(()=>{this.retryTimer=0;if(this.openState&&client===this.client)this.refresh();},4000);
            }else this.status('PC unavailable. Turn it on or use Wake PC, then use Refresh PC and library.');
          }
          throw error;
        }
      }
      if(!active())return false;
      this.reach=this.lastReach='online';this.lastReachEntry=entry;this.afterStream=false;
      try{this.onOnline(entry,client);}catch(_){/* Remembering the reported MAC is best effort. */}
      this.status('PC online · Loading games...');
      const response=await client.listApps();
      if(!active())return false;
      this.record=this.store.update(entry.fingerprint,'gateway',response.apps);
      this.selected=this.record.focus;
      this.focusId=this.selected??this.record.apps[0]?.id??null;
      this.render();this.loadCovers(epoch);
      this.status('PC online · '+this.record.apps.length+' games');
      return true;
    })().catch(()=>{
      if(active()){
        if(!operation.unreachable)this.status('Games unavailable · Use Refresh PC and library.');
        this.loadCovers(epoch,false);
      }
      return false;
    }).finally(()=>{if(this.refreshing===operation)this.refreshing=null;});
    this.refreshing=operation;
    return operation.promise;
  }
  // One silent reachability check for the wait after Wake PC: a separate session that is closed again.
  async probe(){
    const entry=this.entry;if(!entry)return false;
    const client=this.clientFactory(entry);
    try{await client.connect?.(entry);return true;}catch(_){return false;}finally{client.close?.();}
  }
  // While a new check runs, the last finished answer for this PC still counts.
  decisionState(){return this.reach==='unknown'&&this.lastReachEntry===this.entry?this.lastReach:this.reach;}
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
      card.addEventListener('click',()=>this.focusCard(app.id));
      card.addEventListener('focus',()=>{if(this.selected!==app.id)this.focusCard(app.id);});
      if(this.focusId===app.id)card.classList.add('hovered');
      if(this.selected===app.id)card.classList.add('console-card-selected');
      grid.appendChild(card);
    }
    this.el('libraryEmpty').hidden=items.length!==0;
    this.el('libraryEmpty').textContent=this.record?.apps.length
      ?'No games in this section. Choose All games.':'Start the gateway and pair this TV.';
    this.updateSelection();
    this.onRender();
    return items.length;
  }
  select(id){
    if(!this.record||!this.record.apps.some(app=>app.id===id))return false;
    if(this.selected!==id){
      const previous=this.el('game-container-'+this.selected);
      previous?.classList.remove('hovered','console-card-selected');
      if(previous)previous.tabIndex=-1;
      this.selected=id;this.focusId=id;this.store.select(this.record,id);
    }
    this.updateSelection();
    const card=this.el('game-container-'+id);card?.scrollIntoView?.({block:'nearest'});card?.focus?.();return true;
  }
  updateSelection(){
    const app=this.record?.apps.find(item=>item.id===this.selected);
    const marked=Boolean(app&&this.record.favorites.includes(app.id));
    const title=this.el('libraryTitle'),play=this.el('libraryPlay'),favorite=this.el('libraryFavorite');
    title.setAttribute('data-i18n-skip',String(!!app));
    title.textContent=app?.title??'Your library';
    play.textContent=app?.running?'Resume':'Play';
    play.disabled=!this.onLaunch||!app;
    favorite.textContent=marked?'★ Favorite':'☆ Favorite';
    favorite.disabled=!app;
    favorite.setAttribute('aria-pressed',String(marked));
    const profile=this.el('libraryProfile');
    if(profile){
      profile.disabled=!app;
      profile.textContent=app&&this.profiles&&this.entry&&this.profiles.hasGame(this.entry.fingerprint,app.id)?'Profile ●':'Profile';
    }
    const card=app&&this.el('game-container-'+app.id);
    if(card){card.classList.add('hovered','console-card-selected');card.tabIndex=0;}
  }
  // The game profile editor for the selected game; the dot on the button shows that one exists.
  editProfile(){
    const app=this.record?.apps.find(item=>item.id===this.selected);
    if(!app||!this.entry||!this.onProfile)return false;
    return this.onProfile(this.entry,app)!==false;
  }
  isOpen(){return this.openState;}
  visibleActions(){
    return this.actionIds.map(id=>this.el(id)).filter(node=>node&&!node.disabled&&!node.hidden&&node.getClientRects().length);
  }
  paintActions(control){
    this.actionIds.forEach(id=>this.el(id)?.classList.remove('hovered'));
    if(this.zone!=='actions')return;
    const items=this.visibleActions();
    if(control&&items.includes(this.el(control)))this.actionIndex=items.indexOf(this.el(control));
    this.actionIndex=Math.max(0,Math.min(items.length-1,this.actionIndex));
    const target=items[this.actionIndex];
    if(target){target.classList.add('hovered');target.focus();}
  }
  focusCard(id=this.focusId){
    this.zone='cards';this.paintActions();return this.select(id);
  }
  // Screen position of every visible control, or null when the page cannot be measured.
  stops(){
    const items=this.visibleActions().map(node=>{
      const r=node.getBoundingClientRect();
      return r.width>0&&r.height>0?{id:node.id,cx:r.left+r.width/2,cy:r.top+r.height/2,h:r.height}:null;
    });
    return items.length&&items.every(Boolean)?items:null;
  }
  // Remote directions in the bar, from WASM 4.0.7 console-library.js navMove: up/down go to the nearest
  // control of the row above/below (down from the last row enters the grid), left/right stay in the row.
  moveActions(direction){
    const items=this.stops();
    if(!items){
      this.actionIndex+=direction==='up'||direction==='left'?-1:1;
      this.paintActions();return true;
    }
    const here=items[Math.max(0,Math.min(this.actionIndex,items.length-1))];
    const tolerance=here.h/2;let target=null;
    const closer=item=>!target||Math.abs(item.cx-here.cx)<Math.abs(target.cx-here.cx);
    if(direction==='left'||direction==='right'){
      for(const item of items){
        const d=item.cx-here.cx;
        if(Math.abs(item.cy-here.cy)<=tolerance&&(direction==='right'?d>0:d<0)&&closer(item))target=item;
      }
    }else{
      const sign=direction==='down'?1:-1;let rowDistance=null;
      for(const item of items){
        const dy=(item.cy-here.cy)*sign;
        if(dy>tolerance&&(rowDistance===null||dy<rowDistance))rowDistance=dy;
      }
      if(rowDistance===null)return direction==='down'&&this.focusId?this.focusCard():true;
      for(const item of items){
        if(Math.abs((item.cy-here.cy)*sign-rowDistance)<=tolerance&&closer(item))target=item;
      }
    }
    if(target)this.paintActions(target.id);
    return true;
  }
  // Up from the first row of the grid: the control row just above it, at the card's horizontal position.
  actionsFromCard(card){
    this.zone='actions';
    const items=this.stops(),r=card?.getBoundingClientRect?.();
    if(!items||!r||!r.width){this.paintActions('libraryPlay');return true;}
    const bottom=Math.max(...items.map(item=>item.cy)),x=r.left+r.width/2;let target=null;
    for(const item of items){
      if(bottom-item.cy<=item.h/2&&(!target||Math.abs(item.cx-x)<Math.abs(target.cx-x)))target=item;
    }
    this.paintActions(target.id);return true;
  }
  move(direction){
    if(this.zone==='actions')return this.moveActions(direction);
    const items=this.items();
    if(!items.length){this.zone='actions';this.paintActions();return true;}
    const current=Math.max(0,items.findIndex(app=>app.id===this.focusId)),columns=this.columns();
    if(direction==='up'&&current<columns)return this.actionsFromCard(this.el('game-container-'+items[current].id));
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
    if(this.zone==='actions'){this.visibleActions()[this.actionIndex]?.click();return true;}
    return this.launchSelected();
  }
  back(){
    if(!this.openState)return false;
    this.openState=false;this.closeClient();
    this.suspend();
    this.onBack();return true;
  }
  input(action){
    if(!this.openState)return false;
    if(action==='back'){this.onExit();return true;}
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
  loadCovers(epoch,allowNetwork=true){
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
        if(!allowNetwork)return null;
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
    this.timers.clearTimeout(this.retryTimer);this.retryTimer=0;
    this.onLeave();
    try{this.client?.close?.();}catch(_){/* Local teardown only. */}
    this.client=null;
    for(const url of this.urls.values())URL.revokeObjectURL(url);
    this.urls.clear();
  }
  closeCache(){try{this.cache?.close?.();}catch(_){}}
  destroy(){this.closeClient();this.closeCache();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
