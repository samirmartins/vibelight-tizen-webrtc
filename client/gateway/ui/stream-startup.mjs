// Canonical startup screen: visible stages, Cancel and localized failure advice.
// The panel and translations already exist in the imported 4.0.4 page; this
// module only drives them, without polling or additional network work.
const STAGES={
  begin:'Checking PC...',
  host:'Starting the game on the PC...',
  player:'Starting video and audio...'
};
const FAILURES={
  timeout:'The PC did not respond in time. Check the host and network, then try Play again.',
  host:'The PC could not start or resume the game. Check the host and game on the PC, then try Play again.',
  network:'Could not reach the PC. Check the host, network and firewall, then try Play again.',
  player:'Could not start video and audio. Review the stream settings and try again.'
};

export class StreamStartup {
  constructor({document=globalThis.document,i18n=null,scope=globalThis,onCancel=()=>{}}={}){
    Object.assign(this,{document,i18n,scope,onCancel});
    this.activeState=false;this.previousFocus=null;this.suffix='';
    this.panel=document.getElementById?.('streamStartupPanel')??null;
    this.message=document.getElementById?.('streamStartupMessage')??null;
    this.cancelButton=document.getElementById?.('streamStartupCancel')??null;
    this.onKey=event=>this.key(event);
    this.cancelButton?.addEventListener?.('click',()=>this.cancel());
  }
  text(value){return this.i18n?.text?this.i18n.text(value):value;}
  active(){return this.activeState;}
  begin(){
    if(this.activeState)return false;
    if(!this.panel)return false;
    this.activeState=true;
    this.previousFocus=this.document.activeElement??null;
    this.panel.hidden=false;
    this.document.body?.classList?.add?.('stream-starting');
    this.stage(STAGES.begin,this.suffix);
    this.cancelButton?.focus?.();
    this.document.addEventListener?.('keydown',this.onKey,true);
    return true;
  }
  // The suffix (the profile in use, already translated) follows the first two stages, as in the release.
  stage(message,suffix=''){
    if(!this.activeState||!this.message)return false;
    this.message.textContent=this.text(message)+suffix;
    return true;
  }
  progress(state){
    if(state==='starting')this.stage(STAGES.host,this.suffix);
    else if(state==='starting-webrtc'||state==='offer'||state==='connecting')this.stage(STAGES.player);
    return this.activeState;
  }
  reconnecting(){
    const messages={'pt-BR':'Reconectando ao jogo…','es':'Reconectando al juego…','en':'Reconnecting to the game…'};
    return this.stage(messages[this.i18n?.locale?.()]??messages.en);
  }
  failure(message){
    if(!this.activeState)return false;
    const reason=String(message??'');
    let advice=FAILURES.player;
    if(/timed out|timeout|did not respond/i.test(reason))advice=FAILURES.timeout;
    else if(/different application|already streaming|start or resume|launch|resume/i.test(reason))advice=FAILURES.host;
    else if(/gateway|network|connect|socket|closed|authentication/i.test(reason))advice=FAILURES.network;
    if(this.message)this.message.textContent=this.text(advice);
    this.cancelButton?.focus?.();
    return true;
  }
  cancel(){
    if(!this.activeState)return false;
    this.finish();
    try{this.onCancel();}catch(_){/* The caller restores the library. */}
    return true;
  }
  finish(restoreFocus=true){
    if(!this.activeState)return false;
    this.activeState=false;this.suffix='';
    if(this.panel)this.panel.hidden=true;
    this.document.body?.classList?.remove?.('stream-starting');
    this.document.removeEventListener?.('keydown',this.onKey,true);
    if(restoreFocus&&this.previousFocus&&typeof this.previousFocus.focus==='function'){
      try{this.previousFocus.focus();}catch(_){/* The previous control may be gone. */}
    }
    this.previousFocus=null;
    return true;
  }
  key(event){
    if(!this.activeState||!event)return false;
    if(this.scope?.isDialogOpen===true)return false;
    const cancel=event.key==='Enter'||event.key==='Escape'||event.key==='Backspace'||event.keyCode===10009;
    if(!cancel)return false;
    event.preventDefault?.();event.stopImmediatePropagation?.();
    if(event.repeat)return true;
    this.cancel();
    return true;
  }
}
