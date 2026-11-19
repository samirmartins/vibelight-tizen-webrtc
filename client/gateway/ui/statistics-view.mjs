// Opt-in Statistics panel and session controller. Nothing is sampled until the
// overlay action calls toggle(); hiding the panel keeps recording.
import {DiagnosticsSession,DiagnosticsStore} from '../src/diagnostics-store.mjs';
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
    const fmt=(value,decimals=1)=>Number.isFinite(value)?value.toFixed(decimals):'--';
    const {width,height,fps,codec,hdr,bitrateKbps}=this.settings??{};
    const codecs={h264:'H.264',hevc:'HEVC',av1:'AV1'};
    const config=codecs[codec]?`${width}×${height} @ ${fps} · ${codecs[codec]}${hdr?' HDR':''}`:'--';
    const live=snapshot?.live??{};
    const groups=snapshot?.groups;
    const value=(group,key)=>groups?.[group]?.[key]?.value;
    const decoderStatus=value('Decoder','status');
    const decoderPower=value('Decoder','powerEfficient');
    const decoderDetail=decoderStatus?`${decoderStatus}${decoderPower===true?' · hardware':decoderPower===false?' · software':''}`:'not audited';
    const rows=[
      ['Transmission',`${config} · ${fmt(bitrateKbps/1000)}/${fmt(live.bitrateMbps)} Mbps cfg/rx`],
      ['FPS',`Rx/Decode/Browser ${[live.receivedFps,live.decodedFps,live.presentedFps].map(n=>fmt(n)).join('/')}`],
      ['Smoothness',`source ${fmt(value('HostRtp','mean'))} ms · browser p95/max ${fmt(value('Composition','worstWindowP95'))}/${fmt(value('Composition','max'))} ms · late ${fmt(value('Composition','latePercent'),1)}%`],
      ['Network',`RTT ${fmt(live.rttMs)} ms · video packet loss ${fmt(live.lossPercent,2)}%`],
      ['Frames',`browser drops ${fmt(value('Video','droppedFrames'),0)} · encoded mean ${fmt(value('EncodedFrames','mean'))} KiB`],
      ['PC',`processing mean/max --/-- ms · gateway RTP interval ${fmt(value('HostRtp','mean'))} ms`],
      ['TV work',`decode ${fmt(live.decodeMs,2)} ms · video buffer ${fmt(live.videoBufferMs)} ms`],
      ['Decoder',decoderDetail],
      ['Audio',`buffer ${fmt(live.audioBufferMs)} ms · concealed ${fmt(live.concealPercent,2)}% · sync est. ${fmt(live.estimatedPlayoutOffsetMs)} ms`],
      ['Events',`freezes ${fmt(value('Video','freezes'),0)} · missed compositor callbacks ${fmt(value('Composition','missedCallbacks'),0)}`],
    ];
    const text=rows.map(([label,detail])=>tr(label)+': '+tr(detail)).join('\n')+
      '\n'+tr('Only on this TV · Settings → Last diagnosis');
    if(root.textContent!==text)root.textContent=text;
  }
  destroy(){this.hide();this.el()?.remove();}
}

export class GameDiagnostics {
  constructor({document=globalThis.document,storage=globalThis.localStorage,clock=globalThis,scope=globalThis,
    overlay=null,view=null,samplerFactory=null}={}){
    Object.assign(this,{document,storage,clock,scope,overlay,view,samplerFactory});
    this.view=view??new StatisticsView({document,scope});
    this.store=new DiagnosticsStore(storage);
    this.session=null;this.sampler=null;this.startedAt=0;
  }
  bind({title,appId,settings,getStats,getPeer,video}){
    this.finish();
    this.startedAt=this.clock.now?.()??Date.now();
    this.sampler=this.samplerFactory?.()??new WebRtcDiagnosticsSampler({
      getStats,getPeer,video,clock:this.clock,fps:settings?.fps??60,
      decoderSettings:settings??null,navigator:this.scope.navigator});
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
  isRecording(){return this.session?.isActive()===true;}
  beforeRecovery(){
    if(!this.isRecording())return;
    this.recoverVisible??=this.isVisible();this.view.hide();this.sampler.resetTransport?.(true);
  }
  afterRecovery(){
    if(!this.isRecording()||this.recoverVisible===undefined)return;
    this.sampler?.resetTransport?.(false);
    if(this.recoverVisible)this.view.show(this.sampler.snapshot(),this.session.context.settings);
    this.recoverVisible=undefined;
  }
  isVisible(){return this.view.isVisible();}
  statistics(){return this.view.isVisible();}
  toggle(){
    if(!this.session)return false;
    if(this.isVisible()){this.view.hide();return true;}
    this.session.activate();
    this.view.show(this.sampler.snapshot(),this.session.context.settings);
    return true;
  }
  finish(){
    this.recoverVisible=undefined;
    this.view.destroy();
    if(!this.session)return null;
    const session=this.session;this.session=null;
    this.sampler.onSample=null;
    session.context.durationMs=Math.max(0,(this.clock.now?.()??Date.now())-this.startedAt);
    const result=session.finish();
    if(this.overlay&&this.overlay.diagnostics===this)this.overlay.diagnostics=null;
    return result;
  }
  destroy(){this.finish();}
}
