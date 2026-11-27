// Opt-in Statistics panel and session controller. Nothing is sampled until the
// overlay action calls toggle(); hiding the panel keeps recording.
import {DiagnosticsSession} from '../src/diagnostics-store.mjs';
import {WasmHistoryStore} from '../src/diagnostic-history-store.mjs';
import {liveSummary} from '../src/diagnostic-report.mjs';
import {WebRtcDiagnosticsSampler} from '../src/diagnostics-sampler.mjs';

export class StatisticsView {
  constructor({document=globalThis.document,scope=globalThis}={}){
    Object.assign(this,{document,scope});this.visible=false;
  }
  el(){return this.document.getElementById('performance-stats');}
  show(snapshot,settings){
    this.settings=settings;
    let root=this.el();
    if(!root){
      root=this.document.createElement('div');
      root.id='performance-stats';
      this.document.body.appendChild(root);
    }
    this.visible=true;
    root.hidden=false;
    this.render(snapshot);
  }
  hide(){this.visible=false;const root=this.el();if(root)root.hidden=true;}
  isVisible(){return this.visible;}
  render(snapshot){
    const root=this.el();if(!root)return;
    const tr=text=>this.scope.MenuI18n?.text?.(text)??text;
        // The nine reference rows (wasm/platform/diagnostics.js); a value without a WebRTC source reads "--".
    const text=liveSummary(snapshot,this.settings).map(([label,detail])=>tr(label)+': '+tr(detail)).join('\n');
    if(root.textContent!==text)root.textContent=text;
  }
  destroy(){this.hide();this.el()?.remove();}
}

export class GameDiagnostics {
  constructor({document=globalThis.document,storage=globalThis.localStorage,clock=globalThis,scope=globalThis,
    overlay=null,view=null,samplerFactory=null,notify=null}={}){
    Object.assign(this,{document,storage,clock,scope,overlay,view,samplerFactory});
    this.notifyUser=notify??(message=>this.toast(message));
    this.view=view??new StatisticsView({document,scope});
    this.store=new WasmHistoryStore({storage,tv:this.tvModel(),tizen:this.tizenVersion()});
    this.session=null;this.sampler=null;this.startedAt=0;
  }
  capability(name){
    try{const value=this.scope.tizen?.systeminfo?.getCapability?.(name);return typeof value==='string'&&value?value:null;}catch(_){return null;}
  }
  tvModel(){return this.scope.vibelightInfo?.model??this.capability('http://tizen.org/system/model_name')??'TV';}
  tizenVersion(){return this.capability('http://tizen.org/feature/platform.version')??String(this.scope.platformVer??'');}
  // The reference shows these two as toasts (snackbar), translated like every menu text.
  toast(message){
    try{
      const bar=this.document.querySelector?.('#snackbar');
      bar?.MaterialSnackbar?.showSnackbar({message:this.scope.MenuI18n?.text?.(message)??message,timeout:5000});
    }catch(_){/* A missing toast container never affects recording. */}
  }
  bind({title,appId,settings,getStats,getPeer,video,facts=null}){
    this.finish();
    this.facts=facts;this.lastFacts=null;
    this.startedAt=this.clock.now?.()??Date.now();
    this.sampler=this.samplerFactory?.()??new WebRtcDiagnosticsSampler({
      // Every 2 s, as WASM samples (platform/diagnostics.js); per-frame details only when chosen in Settings → Diagnosis.
      getStats,getPeer,video,clock:this.clock,fps:settings?.fps??60,interval:2000,frameDetails:settings?.frameDetails===true});
    this.sampler.onSample=()=>{
      if(this.isVisible()&&this.isRecording())this.view.render(this.sampler.snapshot());
    };
    this.session=new DiagnosticsSession({store:this.store,
      context:{version:this.scope.vibelightInfo?.version??'Unavailable',
        build:this.scope.vibelightInfo?.build??'Unavailable',
        variant:this.scope.vibelightInfo?.variant??'Unavailable',
        appId:String(appId??''),title:String(title??''),durationMs:0,
        settings:{...settings}},
      sampler:this.sampler,clock:this.clock});
    if(this.overlay)this.overlay.diagnostics=this;
    return this.session;
  }
  // The PC's encode time from the gateway (host-stats); the sampler keeps it only while recording.
  noteHost(message){try{this.sampler?.noteHost?.(message);}catch(_){/* Optional. */}}
  isRecording(){return this.session?.isActive()===true;}
  isVisible(){return this.view.isVisible();}
  statistics(){return this.view.isVisible();}
  toggle(){
    if(!this.session)return false;
    if(this.isVisible()){this.view.hide();return true;}
    if(this.session.activate())this.notifyUser('Statistics stay on this TV. Nothing is sent. History: Settings → Diagnosis.');
    this.view.show(this.sampler.snapshot(),this.session.context.settings);
    return true;
  }
  // Read the playout facts when the record is closed; the media keeps the last session's facts after it closes.
  snapshotFacts(){
    try{const facts=this.facts?.();if(typeof facts==='string'&&facts)this.lastFacts=facts;}catch(_){/* Optional. */}
  }
  finish(){
    this.view.destroy();
    if(!this.session)return null;
    const session=this.session;this.session=null;
    this.sampler.onSample=null;
    session.context.durationMs=Math.max(0,(this.clock.now?.()??Date.now())-this.startedAt);
    // The playout mechanisms are read once, when the record is closed; a failing provider never loses the record.
    const facts=this.lastFacts;this.lastFacts=null;
    if(typeof facts==='string'&&facts&&facts.length<=512)session.context.facts=facts;
    // Decoder, screen and ciphers seen during the session (0.1.2); a failing sampler never loses the record.
    try{const engine=this.sampler.engineFacts?.();if(typeof engine==='string'&&engine&&engine.length<=512)session.context.engine=engine;}catch(_){}
    const result=session.finish();
    if(result)this.notifyUser(result.saved?'Saved on this TV. Settings → Diagnosis → History.':'Could not save diagnosis. Previous history was preserved.');
    if(this.overlay&&this.overlay.diagnostics===this)this.overlay.diagnostics=null;
    return result;
  }
  destroy(){this.finish();}
}
