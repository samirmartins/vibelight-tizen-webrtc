// Play/Resume on the canonical page: session, native video, input channels and
// the stream menu. Media/input/session factories are injectable for tests.
import {SessionController} from '../src/session-controller.mjs';
import {DisplayRefresh} from '../src/display-refresh.mjs';
import {WebRtcMedia} from '../src/webrtc-media.mjs';
import {GameplayInput} from '../src/gameplay-input.mjs';
import {ControllerMapping} from '../src/controller-mapping.mjs';
import {ControllerTuning} from '../src/controller-tuning.mjs';
import {StreamOverlay} from '../src/stream-overlay.mjs';
import {StreamMenu} from './stream-menu.mjs';
import {StreamStartup} from './stream-startup.mjs';
import {GameDiagnostics} from './statistics-view.mjs';
import {describeMediaFacts} from '../src/media-facts.mjs';
import {createStreamShortcuts} from '../src/stream-shortcuts.mjs';
import {createStreamText} from '../src/stream-text.mjs';
import {globalValues,applyProfile,profileSuffix} from '../src/stream-profile-settings.mjs';

export class GameScreen {
  constructor({document=globalThis.document,storage=globalThis.localStorage,preferences,gateway,scope=globalThis,
    onExit=()=>{},onStart=()=>{},onPlayed=()=>{},factories={},warnings=null,profiles=null,hostUid=()=>null,limits={},toast=()=>{}}={}){
    Object.assign(this,{document,storage,preferences,gateway,scope,onExit,onStart,onPlayed,factories,warnings,profiles,hostUid,limits,toast});
    this.inGame=false;this.session=null;this.input=null;this.overlay=null;this.menu=null;
    this.startupFailed=false;
    this.startupUi=false;this.terminated=false;
    this.refresh=new DisplayRefresh({raf:scope.requestAnimationFrame?.bind(scope),cancel:scope.cancelAnimationFrame?.bind(scope)});
    if(!document.hidden)this.refresh.start();
    this.startup=new StreamStartup({document,scope,i18n:scope.MenuI18n,onCancel:()=>this.cancelStartup()});
  }
  el(id){return this.document.getElementById(id);}
  volume(){
    try{if(this.scope.tizen?.tvaudiocontrol)return this.scope.tizen.tvaudiocontrol;}catch(_){/* Fallback below. */}
    const video=this.el('wasm_module');
    return {getVolume:()=>Math.round((video.volume??1)*100),setVolume:value=>{video.volume=Math.max(0,Math.min(1,value/100));},
      getMute:()=>video.muted===true,setMute:value=>{video.muted=!!value;}};
  }
  init(){
    if(this.overlay)return false;
    const mapping=new ControllerMapping(this.storage);
    const tuning=new ControllerTuning(this.storage);
    const surface=this.el('wasm_module');
    const volume=this.volume();
    // Keys and text typed in the stream menu are explicit user actions: they reach the PC even while the menu
    // masks gameplay input (WASM 4.0.7 Shortcuts and Type text).
    const shortcuts=createStreamShortcuts({
      sendKeyboardEvent:(key,action,modifiers)=>this.input.sendUser({type:'keyboard',key,pressed:action===0x03,modifiers}),
      isInGame:()=>this.inGame,setTimeout:(fn,ms)=>this.scope.setTimeout(fn,ms),clearTimeout:id=>this.scope.clearTimeout(id)});
    const decoder=new TextDecoder('utf-8');
    const text=createStreamText({isInGame:()=>this.inGame,
      sendBlock:bytes=>{this.input.sendUser({type:'text',text:decoder.decode(Uint8Array.from(bytes))});return 0;}});
    this.overlay=new StreamOverlay({input:null,volume,session:null,clock:this.scope,storage:this.storage,shortcuts,text,
      isInGame:()=>this.inGame,isHidden:()=>this.document.hidden===true,isStartup:()=>this.startup.active(),
      onResume:()=>surface.focus()});
    this.input=(this.factories.input??(()=>new GameplayInput(mapping,this.scope.navigator,this.scope,()=>this.scope.performance.now(),tuning,this.overlay)))();
    this.overlay.input=this.input;
    this.menu=new StreamMenu({document:this.document,overlay:this.overlay,i18n:this.scope.MenuI18n,volume});
    this.menu.mount();
    this.input.attach(this.document,surface);
    this.input.onDisconnect=()=>this.overlay.disconnect();
    // Controller mouse mode switching on or off is announced for 5 s, as in the release.
    this.input.onStatus=text=>this.toast(text,5000);
    return true;
  }
  play(app,{switching=false}={}){
    const appId=typeof app==='string'?app:app?.id;
    const title=typeof app==='string'?'':app?.title??'';
    if(this.inGame||this.session||!this.gateway?.ready||!appId)return false;
    const gateway=this.gateway;this.played=()=>this.onPlayed(appId,gateway);
    this.refresh.stop();
    this.onStart();
    this.init();
    // A PC or game profile replaces only its own fields; without one the settings stay exactly the saved ones.
    let settings=this.preferences.load(),suffix='';
    try{
      const uid=this.hostUid();
      const effective=this.profiles&&uid?this.profiles.effective(uid,appId,globalValues(settings),this.limits):null;
      if(effective&&effective.source!=='none'){
        settings=applyProfile(settings,effective);
        const i18n=this.scope.MenuI18n;
        suffix=profileSuffix(effective,text=>typeof i18n?.text==='function'?i18n.text(text):text);
      }
    }catch(_){/* A broken profile must never stop Play: the saved settings are used. */}
    const video=this.el('wasm_module');
    this.startupFailed=false;
    this.startup.suffix=suffix;
    this.startup.begin();
    const media=(this.factories.media??((v,gw)=>new WebRtcMedia(v,message=>gw.send(message),channel=>this.input.channel(channel))))(video,this.gateway);
    // HEVC is the default since 0.1.2; a PC without it streams in H.264 and the player is told once.
    media.onCodecFallback=()=>this.toast('This PC does not encode HEVC. Streaming in H.264.',5000);
    const factory=this.factories.session??((gw,md,inp,state)=>new SessionController(gw,md,inp,state,this.scope,this.refresh));
    this.session=factory(this.gateway,media,this.input,state=>this.state(state));
    this.session.onProgress=state=>this.startup.progress(state);
    // A stream that was running and lost its connection ends; the library comes back with the release's message.
    this.session.onTerminated=()=>{this.terminated=true;};
    this.session.onError=(message,context)=>this.failStartup(message,context);
    this.overlay.session=this.session;
    this.diagnostics=new GameDiagnostics({document:this.document,storage:this.storage,clock:this.scope,scope:this.scope,
      overlay:this.overlay,factories:undefined,samplerFactory:this.factories.sampler??null});
    this.diagnostics.bind({title,appId,settings,getStats:()=>media.peer?.getStats?.(),getPeer:()=>media.peer,video,
      facts:()=>{const engine=media.mediaFacts?.()??{};
        return describeMediaFacts({userAgent:this.scope.navigator?.userAgent,hints:engine.hints,extension:engine.extension,gateway:this.session?.mediaFacts});}});
    this.session.onHostStats=message=>this.diagnostics?.noteHost?.(message);
    this.warnings?.bindSession(this.session);
    try{
      this.overlay.terminate();
      this.status('Starting stream…');
      Promise.resolve(this.session.start(appId,settings,{switching})).catch(error=>{this.lastError=error;this.failStartup(error?.message??'Stream failed');});
      return true;
    }catch(error){this.lastError=error;if(this.session)this.failStartup(String(error?.message??error));else{this.startup.finish();this.status(String(error?.message??error));}return false;}
  }
  failStartup(message,{hostStop=false}={}){
    if(!this.session)return false;
    this.startupFailed=true;
    // Fatal input/media errors also arrive after the startup panel has closed.
    // Reuse its Cancel route and menu controller without leaving dead gameplay.
    this.overlay?.terminate();this.diagnostics?.finish();this.warnings?.reset();
    this.startup.begin();this.setStartupUi(true);
    if(hostStop){
      this.startup.stage('Could not close the game on the PC.');
    }else this.startup.failure(message??'Could not start the stream');
    this.status('');
    try{this.session.dispose?.();}catch(_){/* Local resources only. */}
    return true;
  }
  cancelStartup(){
    if(!this.session)return false;
    this.startupFailed=false;
    const session=this.session;
    try{session?.disconnect?.();}catch(_){/* exit() disposes the rest. */}
    this.exit();
    return true;
  }
  state(state){
    if(state==='starting'||state==='connecting'){
      this.startup.progress(state);
    }
    if(state==='starting'||state==='connecting')this.status('Starting stream…');
    else if(state==='streaming'){this.startup.finish(false);this.setStartupUi(false);this.enter();}
    else if(state==='idle'&&!this.startupFailed)this.exit();
  }
  // The startup panel (progress or failure) is on screen: the controller works the menus there, as in the menus.
  setStartupUi(active){
    if(this.startupUi===active)return;
    this.startupUi=active;this.scope.dispatchEvent?.(new CustomEvent('vibelight-startup-ui',{detail:{active}}));
  }
  enter(){
    if(this.inGame)return;
    this.inGame=true;this.scope.isInGame=true;
    try{this.played?.();}catch(_){/* A library-cache failure must not interrupt playback. */}
    this.scope.dispatchEvent?.(new CustomEvent('vibelight-game-state',{detail:{inGame:true}}));
    this.el('main-header').style.display='none';
    for(const id of ['console-panel','game-grid','host-grid','settings-list'])if(this.el(id))this.el(id).style.display='none';
    const video=this.el('wasm_module');
    video.style.display='';video.style.position='fixed';video.style.inset='0';video.style.width='100vw';
    video.style.height='100vh';video.style.background='#000';video.style.zIndex='1';video.style.objectFit='contain';
  }
  exit(){
    this.setStartupUi(false);
    this.startup.finish();
    this.startupFailed=false;
    if(!this.inGame&&!this.session)return false;
    const session=this.session;
    this.diagnostics?.snapshotFacts?.();
    this.session=null;
    // dispose() may synchronously report idle through the session callback.
    this.inGame=false;this.scope.isInGame=false;
    try{session?.dispose?.();}catch(_){/* Local resources only. */}
    this.diagnostics?.finish();this.warnings?.reset();
    this.overlay?.terminate();this.overlay && (this.overlay.session=null);
    this.scope.dispatchEvent?.(new CustomEvent('vibelight-game-state',{detail:{inGame:false}}));
    const header=this.el('main-header');if(header)header.style.display='';
    for(const id of ['console-panel','game-grid'])if(this.el(id))this.el(id).style.display='';
    const video=this.el('wasm_module');
    for(const rule of ['position','inset','width','height','background','zIndex','objectFit'])video.style[rule]='';
    video.style.display='none';
    this.status('');
    if(!this.document.hidden)this.refresh.start();
    this.onExit();
    if(this.terminated){this.terminated=false;this.toast('Connection terminated',5000);}
    return true;
  }
  status(text){const node=this.el('libraryStatus');if(node)node.textContent=text;}
  visibility(hidden){
    if(hidden){this.refresh.stop();this.session?.visibility?.(true);}
    else if(!this.session&&!this.inGame)this.refresh.start();
  }
  destroy(){this.exit();this.refresh.stop();this.menu?.destroy?.();this.input?.stop?.();this.overlay=null;this.menu=null;this.input=null;}
}
