import {hasOwn} from '../src/compatibility.mjs';
// Shell bootstrap for the settings slice: mounts the wired panes on the
// canonical page, installs the navigation engine and routes D-pad/keyboard.
// Hosts, library and gameplay are outside this slice.
import {Preferences} from '../src/preferences.mjs';
import {install} from './settings-navigation.mjs';
import {PictureSettings} from './settings-picture.mjs';
import {SoundSettings} from './settings-sound.mjs';
import {registerSettingsMenus} from './settings-menus.mjs';
import {createSettingsNotices} from '../src/settings-notices.mjs';
import {panelLimits} from '../src/panel-limits.mjs';
import {registerTvKeys,remoteControllerHandler} from '../src/remote-keys.mjs';
import {ControlsSettings} from './settings-controls.mjs';
import {HostsSettings} from './settings-hosts.mjs';
import {WakePlaySetting} from './settings-wake-play.mjs';
import {WakePlayFlow} from './wake-play-flow.mjs';
import {StreamProfileMenu} from './stream-profile-menu.mjs';
import {globalValues} from '../src/stream-profile-settings.mjs';
import {createStreamProfiles} from '../src/stream-profiles.mjs';
import {MaintenanceSettings} from './settings-maintenance.mjs';
import {TrustStore} from '../src/trust-store.mjs';
import {WakeStore} from '../src/wake-store.mjs';
import {WakeDialog} from './wake-dialog.mjs';
import {GuideHelp} from './guide-help.mjs';
import {AppActions} from './app-actions.mjs';
import {InterfaceSounds} from './interface-sounds.mjs';
import {SystemInfo} from './system-info.mjs';
import {QuitRunningApp} from './quit-running-app.mjs';
import {StatisticsHistory} from './statistics-history.mjs';
import {ConnectionWarningsView} from './connection-warnings.mjs';
import {FrameDetailsSetting} from './frame-details-setting.mjs';
import {HostsScreen} from './hosts-screen.mjs';
import {LibraryScreen} from './library-screen.mjs';
import {GatewayClient} from '../src/gateway-client.mjs';
import {GameScreen} from './game-screen.mjs';
import {PairingController} from '../src/pairing-controller.mjs';
import {NativeWebSocketNetwork} from '../src/native-websocket.mjs';
import {NativeGatewayDiscovery} from '../src/lan-discovery.mjs';
import {tvNetworkInfo} from '../src/tv-platform.mjs';
import {wakeTransport} from '../src/wake-broadcast.mjs';
import {MappingMenu} from './controller-mapping-menu.mjs';
import {QuickHelp} from './quick-help.mjs';
import {createControllerIdentity} from '../src/controller-identity.mjs';
import {MenuGamepad} from './menu-gamepad.mjs';
import {dispatchMenuKey,dialogKey,focusIsEditable} from './menu-keys.mjs';
import {ReleaseUpdate} from '../src/release-update.mjs';
import {ReleaseNotice} from './release-notice.mjs';

const keys={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Enter:'accept',
  Escape:'back',Backspace:'back'};
// 32 is the remote's Enter (KEY_REMOTE_ENTER); it is Space in a text field, where it must type.
const tvKeys={38:'up',40:'down',37:'left',39:'right',13:'accept',32:'accept',10009:'back'};

export function createShell({document=globalThis.document,storage=globalThis.localStorage,scope=globalThis}={}){
  let updates=null;
  const preferences=new Preferences(storage);
  const panel=panelLimits(scope),limits=panel.maxWidth===null?{}:{maxWidth:panel.maxWidth};
  const notices=createSettingsNotices({say:(message,long)=>toast(message,long?5000:2500)});
  const panes=[
    new PictureSettings({document,preferences,notices,limits,onChange:()=>scope.dispatchEvent?.(new Event('vibelight-preferences'))}).mount(),
    new SoundSettings({document,preferences,notices}).mount(),
    new ControlsSettings({document,preferences}).mount(),
    new HostsSettings({document,preferences}).mount(),
  ];
  registerSettingsMenus({document,scope});
  const wakePlay=new WakePlaySetting({document,storage}).mount();
  const streamProfiles=createStreamProfiles(storage);
  const trust=new TrustStore(storage);
  let maintenance=null;
  const reapplyAll=()=>reapply();
  // The menu-side controller identity of WASM 4.0.7; the canonical menu modules also look for it as a global.
  const identity=createControllerIdentity({document,scope});scope.ControllerIdentity=identity;identity.start();
  const mappingMenu=new MappingMenu({document,storage,i18n:globalThis.MenuI18n,identity,toast:(message,timeout)=>toast(message,timeout),onClose:()=>scope.dispatchEvent?.(new Event('vibelight-mapping-closed'))});
  document.getElementById('controllerMappingBtn')?.addEventListener('click',()=>mappingMenu.open());
  if(typeof scope.isInGame==='undefined')scope.isInGame=false;
  if(typeof scope.isDialogOpen==='undefined')scope.isDialogOpen=false;
  if(typeof scope.platformVer==='undefined')scope.platformVer='9.0';
  if(typeof scope.ConsoleLibrary==='undefined')scope.ConsoleLibrary={visible:()=>false};
  const systemInfo=new SystemInfo({document,scope}).mount();
  const diagnosticsHistory=new StatisticsHistory({document,scope,storage}).mount();
  const warnings=new ConnectionWarningsView({document,preferences,scope}).mount();
  new FrameDetailsSetting({document,preferences}).mount();
  const sounds=new InterfaceSounds({document,scope,storage}).mount();
  scope.addEventListener?.('vibelight-game-state',event=>{if(event?.detail?.inGame)sounds.stop();else sounds.start();});
  const appActions=new AppActions({document,scope}).mount();
  const guide=new GuideHelp({document,scope,identity}).mount();
  const wakeStore=new WakeStore(storage);
  const wake=new WakeDialog({document,store:wakeStore,
    transport:wakeTransport(scope,tvNetworkInfo),
    currentEntry:()=>library.isOpen()?library.entry:null,
    detected:entry=>(entry?.fingerprint===library.entry?.fingerprint?library.client?.gatewayStatus?.hostMac??null:null)??(entry?wakeStore.reportedMac(entry.fingerprint):null),
    inGame:()=>game?.inGame===true,toast:(message,timeout)=>toast(message,timeout)}).mount();
  const game=new GameScreen({document,storage,preferences,scope,warnings,profiles:streamProfiles,limits,toast:(message,timeout)=>toast(message,timeout),hostUid:()=>library.entry?.fingerprint??null,
    gateway:null,onStart:()=>{updates?.cancel();library.pauseCovers();},
    onExit:()=>{if(library.isOpen())library.show();library.resumeCovers();return library.refresh();},
    onPlayed:(id,gateway)=>{if(library.client===gateway&&library.record)library.store.played(library.record,id);}});
  let quit=null;
  // The release's snackbarLog: a message while a stream starts joins the startup steps, one while the warning dialog is
  // open is added to it once, and any other is a snackbar.
  const toast=(message,timeout=5000)=>{
    try{
      if(game.startup.active()&&game.startup.stage(message))return;
      const dialog=document.getElementById?.('warningDialog');
      if(dialog?.open){
        const body=document.getElementById('warningDialogText'),text=typeof scope.MenuI18n?.text==='function'?scope.MenuI18n.text(message):message;
        if(body&&body.textContent.indexOf(text)===-1){const line=document.createElement('p');line.textContent=text;body.appendChild(line);}
        return;
      }
      document.querySelector?.('#snackbar')?.MaterialSnackbar?.showSnackbar({message:typeof scope.MenuI18n?.text==='function'?scope.MenuI18n.text(message):message,timeout});
    }catch(_){/* No toast container. */}
  };
  const profileMenu=new StreamProfileMenu({document,scope,profiles:streamProfiles,toast,
    onChange:()=>library.updateSelection()});
  const library=new LibraryScreen({document,storage,trust,preferences,profiles:streamProfiles,
    onOnline:(entry,client)=>{const mac=client?.gatewayStatus?.hostMac;if(mac)wakeStore.rememberReported(entry.fingerprint,mac);},
    onProfile:(entry,app)=>profileMenu.open({scope:'game',uid:entry.fingerprint,appId:app.id,title:app.title,
      settings:globalValues(preferences.load()),limits,opener:'libraryProfile'}),
    clientFactory:entry=>new GatewayClient(new NativeWebSocketNetwork(),scope),
    onRender:()=>{quit?.sync();updates?.check();},onLeave:()=>{wakePlayFlow.abort();updates?.cancel();},
    onBack:()=>{wakePlayFlow.abort();if(!nav.navigation.isRunning())hosts.open();},onExit:()=>appActions.open('exit'),
    onLaunch:(app,current)=>wakePlayFlow.play(app,()=>{updates?.cancel();game.gateway=library.client;library.afterStream=true;
      if(current)quit.openSwitch(app,current,()=>game.play(app,{switching:true}));
      else game.play(app);})}).mount();
  const wakePlayFlow=new WakePlayFlow({document,scope,storage,library,
    mac:entry=>wakeStore.wakeMac(entry.fingerprint),transport:()=>wake.transport});
  quit=new QuitRunningApp({document,scope,
    gateway:()=>library.client,record:()=>library.record,
    onRefresh:()=>library.refresh(),clock:scope,toast:(message,timeout)=>toast(message,timeout)}).mount();
  const discovery=new NativeGatewayDiscovery();
  const hosts=new HostsScreen({document,trust,scope,preferences,
    discoveryFactory:()=>discovery,networkInfo:tvNetworkInfo,
    pairingFactory:({onState})=>new PairingController(new NativeWebSocketNetwork(),trust,()=>true,{onState}),
    // One silent check of each saved PC per visit to the list: its own session, closed again, also learns the PC's MAC.
    check:async entry=>{
      const client=library.clientFactory(entry);
      try{
        await client.connect?.(entry);
        const status=client.gatewayStatus??{};
        try{library.onOnline(entry,client);}catch(_){/* Remembering the reported MAC is best effort. */}
        return {online:true,paired:status.sunshinePaired!==false,name:status.gatewayName,mac:status.hostMac};
      }catch(_){return {online:false};}
      finally{client.close?.();}
    },
    runningId:entry=>library.store.latest(entry.fingerprint)?.apps.find(app=>app.running===true)?.id??0,
    mac:entry=>wakeStore.wakeMac(entry.fingerprint)}).mount();
  function preferredHost(){
    const fingerprint=library.store.preferred;
    try{
      const entries=trust.read();
      return entries.find(entry=>entry.fingerprint===fingerprint)??(entries.length===1?entries[0]:null);
    }catch(_){return null;}
  }
  function syncHeader(){
    const home=document.getElementById('libraryHomeBtn'),pcs=document.getElementById('libraryPCsBtn');
    if(!home||!pcs)return;
    home.style.display=!library.isOpen()&&preferredHost()?'inline-flex':'none';
    pcs.style.display=library.isOpen()?'inline-flex':'none';
    document.getElementById('goBackBtn').style.display='none';
    document.getElementById('settingsBtn').style.display='';
    quit.sync();
  }
  document.getElementById('libraryHomeBtn')?.addEventListener('click',()=>{
    const entry=preferredHost();if(!entry)return;
    hosts.onOpen(entry);
  });
  document.getElementById('libraryPCsBtn')?.addEventListener('click',()=>{library.back();syncHeader();});
  const quickHelp=new QuickHelp({document,scope,i18n:scope.MenuI18n,
    labels:index=>identity.labels(typeof index==='number'?identity.familyAt(index):identity.primaryFamily()),
    libraryVisible:()=>library.isOpen()});
  let headerFocus=null;
  const modalOpen=()=>!!document.querySelector('dialog[open]')||scope.isDialogOpen||game.startup.activeState;
  const libraryAvailable=()=>library.isOpen()&&!nav.navigation.isRunning()&&!modalOpen()&&!game.inGame;
  const pressAction=()=>{if(modalOpen()||quickHelp.isOpen())return;
    if(libraryAvailable())library.toggleFavorite();else if(!nav.navigation.isRunning()&&hosts.isOpen())hosts.press();else input('press');};
  const menuGamepad=new MenuGamepad({pads:()=>scope.navigator?.getGamepads?.()??[],clock:scope,
    context:()=>quickHelp.isOpen()?'quick-help':game.startup.activeState?'startup':document.querySelector('dialog[open]')?.id??
      (nav.navigation.isRunning()?nav.navigation.current():headerFocus?'header':library.isOpen()?'library:'+library.zone:'hosts'),
    onStart:index=>{if(quickHelp.isOpen())quickHelp.close();else if(!modalOpen())quickHelp.open(index);},
    onGuide:index=>{if(!modalOpen()&&!quickHelp.isOpen())guide.openNavigation(index);},
    onInput:detail=>scope.dispatchEvent?.(new CustomEvent('gamepadinputchanged',{detail})),
    onBack:()=>dispatchMenuKey(document,scope,'back'),onAccept:()=>dispatchMenuKey(document,scope,'accept'),
    onDirection:(direction,index,repeat)=>dispatchMenuKey(document,scope,direction,repeat),
    onFilter:delta=>{if(libraryAvailable())library.filterStep(delta);},
    onPage:delta=>{if(libraryAvailable())library.page(delta);},
    onPress:()=>pressAction(),
    active:()=>(game.inGame!==true||game.startupUi)&&!mappingMenu.testing&&document.visibilityState!=='hidden'});
  hosts.onOpen=entry=>{if(entry){hosts.openState=false;hosts.cancelDiscovery();library.open(entry);syncHeader();}};
  hosts.onDelete=entry=>maintenance.openHostDelete(entry);
  hosts.onProfile=entry=>profileMenu.open({scope:'host',uid:entry.fingerprint,title:entry.host,
    settings:globalValues(preferences.load()),limits,opener:'host-container-'+entry.fingerprint});
  hosts.onWake=entry=>wake.open(entry);
  hosts.onRefresh=hosts.onOpen;
  const restoreMenu=()=>{
    if(library.isOpen()){
      library.show();library.resumeCovers();library.render();
      // As in the release (console-library.js, resume): coming back checks the PC again. Opening Settings dropped the
      // check in flight, and without a new one the status stayed on "Checking PC...".
      library.refresh();
      if(library.focusId)library.focusCard();
      else {library.zone='actions';library.paintActions();}
    }else hosts.open();
    syncHeader();
    if(!library.isOpen())paintHeader(document.getElementById('settingsBtn'));
    scope.MenuI18n?.start?.();
  };
  document.getElementById('languageSettingsBtn')?.addEventListener('click',()=>{
    if(typeof scope.MenuI18n?.openSettings==='function'&&!scope.isDialogOpen)scope.MenuI18n.openSettings();
  });
  maintenance=new MaintenanceSettings({document,preferences,trust,scope,profiles:streamProfiles,toast,
    onRestored:()=>{reapplyAll();wakePlay.reset();warnings.sync();},
    onHostsCleared:()=>{wakeStore.clear();library.back();hosts.render();}
  }).mount();
  const nav=install({scope,onOpen:()=>{
    paintHeader(null);
    if(library.isOpen()){library.pauseCovers();library.suspend();}
    hosts.cancelDiscovery?.();
    for(const id of ['libraryHomeBtn','libraryPCsBtn','settingsBtn','quitRunningAppBtn'])
      document.getElementById(id).style.display='none';
  },onClose:restoreMenu});
  const canCheckUpdate=()=>library.isOpen()&&library.client?.ready===true&&!document.hidden&&!game.session&&!game.inGame&&
    !game.startup.active()&&!nav.navigation.isRunning()&&!scope.isDialogOpen&&!quickHelp.isOpen()&&!document.querySelector('dialog[open]');
  const releaseNotice=new ReleaseNotice({document,scope,canShow:canCheckUpdate}).mount();
  updates=new ReleaseUpdate({info:()=>scope.vibelightInfo,storage,requestFactory:()=>new scope.XMLHttpRequest(),
    canCheck:canCheckUpdate,canShow:canCheckUpdate,onRelease:release=>releaseNotice.show(release),onCancel:()=>releaseNotice.close()});
  document.getElementById('settingsBtn')?.addEventListener('click',()=>updates.cancel(),true);
  const navigation=nav.navigation;
  const reapply=()=>{const value=preferences.load();for(const pane of panes)pane.apply(value);wakePlay.apply();return value;};
  const input=action=>{
    if(!navigation.isRunning()||!hasOwn(navigation,action))return false;
    navigation[action]();
    return true;
  };
  function headerItems(){
    return ['goBackBtn','libraryHomeBtn','libraryPCsBtn','languageBtn','settingsBtn','quitRunningAppBtn']
      .map(id=>document.getElementById(id)).filter(node=>node&&!node.disabled&&node.getClientRects().length&&scope.getComputedStyle(node).visibility!=='hidden');
  }
  function paintHeader(node){
    document.querySelectorAll('#main-header .hovered').forEach(item=>item.classList.remove('hovered'));
    headerFocus=node?.id??null;if(node){node.classList.add('hovered');node.focus();}
  }
  const onKey=event=>{
    if(event.defaultPrevented||quickHelp.isOpen()||scope.isInGame)return;
    if(document.querySelector('dialog[open]')){dialogKey(event,document,scope);return;}
    if(game.startup.activeState)return;
    const action=keys[event.key]??(event.keyCode===32&&focusIsEditable(document)?undefined:tvKeys[event.keyCode]);if(!action)return;
    if(scope.MenuI18n?.handleMenuAction?.(action)) {event.preventDefault?.();return;}
    if(action!=='accept'||!focusIsEditable(document))event.preventDefault?.();
    if(navigation.isRunning()){paintHeader(null);input(action);return;}
    if(library.isOpen()){library.input(action);return;}
    if(headerFocus){
      const items=headerItems(),index=items.findIndex(item=>item.id===headerFocus);
      if(action==='accept'){const target=items[index];paintHeader(null);target?.click();return;}
      if(action==='down'||action==='back'){paintHeader(null);hosts.paint();return;}
      if(['left','right','up'].includes(action)){const step=action==='right'?1:-1;paintHeader(items[(index+step+items.length)%items.length]);return;}
    }
    if(action==='up'&&hosts.isOpen()&&hosts.cardIds().indexOf(hosts.focusId)<5){
      paintHeader(headerItems()[0]);return;
    }
    if(hosts.isOpen()){if(action==='back')appActions.open('exit');else hosts.input(action);return;}
    if(action==='back')appActions.open('exit');
  };
  document.addEventListener('keydown',onKey);
  // A controller that connects or leaves is announced for 2.5 s, as in the release.
  scope.addEventListener?.('gamepadconnected',event=>toast('Gamepad '+event.gamepad?.index+' has been connected.',2500));
  scope.addEventListener?.('gamepaddisconnected',event=>toast('Gamepad '+event.gamepad?.index+' has been disconnected.',2500));
  // The remote's other keys, as the release's remote controller does: volume, Channel Up/Down (the PC menu action and
  // the switch action), and in a game Red ends the connection and Yellow toggles the statistics. The TV delivers the
  // coloured and channel keys only to an app that registers them.
  registerTvKeys(scope);
  const REMOTE_ONLY=[447,448,449,427,428,403,405];
  document.addEventListener('keydown',event=>{
    if(!REMOTE_ONLY.includes(event.keyCode)||event.defaultPrevented)return;
    const idle={up(){},down(){},left(){},right(){},accept(){},back(){}};
    try{
      remoteControllerHandler(event,{navigation:{...idle,press:()=>pressAction(),switch:()=>input('switch')},
        audio:scope.tizen?.tvaudiocontrol,stream:{stopStream:()=>game.overlay?.disconnect(),toggleStats:()=>game.overlay?.toggleStatistics()},
        isInGame:()=>scope.isInGame===true||game.inGame===true,editable:()=>focusIsEditable(document)});
    }catch(_){/* A TV without that control ignores the key. */}
  });
  // Dynamic labels from the canonical menus must follow the chosen language.
  for(const id of ['language-en','language-pt-BR','language-es'])
    document.getElementById(id)?.addEventListener('click',()=>setTimeout(reapply,0));
  const preferred=preferredHost();
  if(preferred)library.open(preferred);else hosts.open();
  syncHeader();
  scope.addEventListener?.('vibelight-game-state',event=>{
    if(event?.detail?.inGame){updates.cancel();quickHelp.close();menuGamepad.stop();scope.MenuI18n?.pause?.();}
    else{identity.refreshPlayers();if(!document.hidden){scope.MenuI18n?.start?.();menuGamepad.start();}}
  });
  scope.addEventListener?.('vibelight-startup-ui',event=>{
    if(event?.detail?.active&&!document.hidden)menuGamepad.start();
    else if(game.inGame)menuGamepad.stop();
  });
  document.addEventListener?.('visibilitychange',()=>{
    game.visibility(document.hidden);
    if(document.hidden){quit.close();hosts.cancelDiscovery();updates.cancel();quickHelp.close();menuGamepad.stop();scope.MenuI18n?.pause?.();}
    else if(!game.inGame||game.startupUi){
      scope.MenuI18n?.start?.();
      menuGamepad.start();
      if(hosts.isOpen()&&!nav.navigation.isRunning()&&!modalOpen())hosts.discover();
    }
  });
  menuGamepad.start();
  maintenance.onHostDeleted=removed=>{if(removed?.fingerprint)wakeStore.forget(removed.fingerprint);hosts.render();};
  return {preferences,panes,streamProfiles,profileMenu,wakePlay,wakePlayFlow,mappingMenu,maintenance,trust,wakeStore,wake,guide,appActions,sounds,systemInfo,diagnosticsHistory,warnings,quit,hosts,library,game,navigation,input,reapply,syncHeader,quickHelp,menuGamepad,updates,releaseNotice,
    open:()=>{updates.cancel();return nav.openSettings();},close:nav.closeSettings,onKey};
}
