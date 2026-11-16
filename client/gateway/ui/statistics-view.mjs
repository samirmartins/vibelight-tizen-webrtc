// Opt-in Statistics panel and session controller. Nothing is sampled until the
// overlay action calls toggle(); hiding the panel keeps recording.
import {DiagnosticsSession,DiagnosticsStore} from '../src/diagnostics-store.mjs';
import {WebRtcDiagnosticsSampler} from '../src/diagnostics-sampler.mjs';

export class StatisticsView {
  constructor({document=globalThis.document,scope=globalThis}={}){
    Object.assign(this,{document,scope});this.visible=false;
  }
  el(){return this.document.getElementById('streamStatistics');}
  mount(){
    if(this.el())return this;
    const root=this.document.createElement('div');
    root.id='streamStatistics';root.hidden=true;
    root.style.cssText='position:fixed;left:2vw;top:2vh;z-index:9000;max-width:46vw;max-height:80vh;overflow:auto;'+
      'padding:14px 18px;border:1px solid #3b4a61;border-radius:12px;background:rgba(20,27,38,.94);'+
      'color:#eaf1fb;font:13px/1.35 monospace;white-space:pre-wrap;pointer-events:none';
    root.textContent='';
    this.document.body.appendChild(root);
    return this;
  }
  show(snapshot){
    this.mount();this.visible=true;
    const root=this.el();root.hidden=false;
    this.render(snapshot);
    return true;
  }
  hide(){this.visible=false;const root=this.el();if(root)root.hidden=true;return true;}
  toggle(snapshot){return this.visible?this.hide():this.show(snapshot);}
  isVisible(){return this.visible;}
  render(snapshot){
    const root=this.el();if(!root)return;
    if(!snapshot){root.textContent='Statistics: recording · waiting for the first sample';return;}
    const tr=text=>this.scope.MenuI18n?.text?.(text)??text;
    const lines=[tr('Statistics'),tr('Statistics stay on this TV. Nothing is sent. Last 10 session records.')];
    // A readable live summary; the complete scalar record remains in Settings.
    const selected={Video:['decodedFps','presentedFps','droppedFrames','decodeMsPerFrame'],
      Network:['bitrateMbps','lossPercent','rttMs'],Audio:['bufferMs','concealPercent'],
      Composition:['worstWindowP95','max'],CompositionRtp:['mean'],HostRtp:['mean'],EncodedFrames:['mean']};
    for(const [group,names] of Object.entries(selected)){
      const rows=names.flatMap(name=>{
        const entry=snapshot.groups?.[group]?.[name];if(entry?.value==null)return [];
        const value=typeof entry.value==='number'?Math.round(entry.value*100)/100:entry.value;
        const label=group==='Network'&&name==='lossPercent'?'packetLossPercent':name;
        return [`${label}: ${value}${entry.unit?' '+entry.unit:''}`];
      });
      if(rows.length)lines.push(group+' · '+rows.join(' · '));
    }
    const cadence=snapshot.groups?.Composition;
    if(cadence?.missedCallbacks?.value>0)lines.push('rVFC missed callbacks: '+cadence.missedCallbacks.value);
    if(snapshot.durationMs!==undefined)lines.push('',`recording: ${Math.round(snapshot.durationMs/1000)}s`);
    lines.push(tr('Last diagnosis')+' · '+tr('Settings'));
    root.textContent=lines.join('\n');
  }
  destroy(){this.hide();this.el()?.remove();}
}

export class GameDiagnostics {
  constructor({document=globalThis.document,storage=globalThis.localStorage,clock=globalThis,scope=globalThis,
    overlay=null,view=null,samplerFactory=null}={}){
    Object.assign(this,{document,storage,clock,scope,overlay,view,samplerFactory});
    this.view=view??new StatisticsView({document,scope});
    this.store=new DiagnosticsStore(storage);
    this.session=null;this.sampler=null;this.timer=null;this.startedAt=0;
  }
  bind({title,appId,settings,getStats,getPeer,video}){
    this.finish();
    this.startedAt=this.clock.now?.()??Date.now();
    this.sampler=this.samplerFactory?.()??new WebRtcDiagnosticsSampler({
      getStats,getPeer,video,clock:this.clock,fps:settings?.fps??60});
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
  isRecording(){return this.session?.isActive()===true;}
  beforeRecovery(){
    if(!this.isRecording())return;
    this.recoverVisible??=this.isVisible();this.stopRefresh();this.view.hide();this.sampler?.resetTransport?.(true);
  }
  afterRecovery(){
    if(!this.isRecording()||this.recoverVisible===undefined)return;
    this.sampler?.resetTransport?.(false);
    if(this.recoverVisible){this.view.show(this.sampler?.snapshot?.()??null);this.schedule();}
    this.recoverVisible=undefined;
  }
  isVisible(){return this.view.isVisible();}
  statistics(){return this.view.isVisible();}
  toggle(){
    if(!this.session)return false;
    if(!this.session.isActive()){
      this.session.activate();this.view.show(this.sampler?.snapshot?.()??null);
      this.schedule();return true;
    }
    this.view.toggle(this.sampler?.snapshot?.()??null);
    if(this.view.isVisible())this.schedule();else this.stopRefresh();
    return true;
  }
  schedule(){
    this.stopRefresh();
    const tick=()=>{
      this.timer=null;
      if(!this.view.isVisible()||!this.isRecording())return;
      this.view.render(this.sampler?.snapshot?.()??null);
      this.timer=this.clock.setTimeout(tick,1000);
    };
    this.timer=this.clock.setTimeout(tick,1000);
  }
  stopRefresh(){if(this.timer!==null){this.clock.clearTimeout(this.timer);this.timer=null;}}
  finish(){
    this.recoverVisible=undefined;
    this.stopRefresh();this.view.hide();
    if(!this.session)return null;
    const session=this.session;this.session=null;
    session.context.durationMs=Math.max(0,(this.clock.now?.()??Date.now())-this.startedAt);
    const result=session.finish();
    if(this.overlay&&this.overlay.diagnostics===this)this.overlay.diagnostics=null;
    return result;
  }
  destroy(){this.finish();this.view.destroy();}
}
