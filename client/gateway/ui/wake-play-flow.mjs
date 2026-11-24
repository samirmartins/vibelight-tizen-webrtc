// Wake and play flow. When a finished check found the PC off and a MAC is known, Play can offer to send
// Wake-on-LAN and start the game once the PC answers. The decision, the policy and the timed wait are the
// WASM 4.0.7 rules (../src/wake-and-play.mjs); the steps, texts, focus return and end states follow
// console-library.js of the release (askWakePlay, startWakePlay, endWakePlay). It runs before a stream.
import {policy,setPolicy,decide,remembered,wait,LIMIT_MS} from '../src/wake-and-play.mjs';

const TIMEOUT_TEXT='The PC did not respond in 2 minutes. Check that it is on the network by cable and that Wake-on-LAN is enabled.';
const SEND_FAILED_TEXT='Could not send the wake signal. Check the saved MAC and the local network.';

export class WakePlayFlow {
  constructor({document=globalThis.document,scope=globalThis,storage=globalThis.localStorage,library,mac,transport,
    clock={now:()=>Date.now(),setTimeout:(fn,ms)=>setTimeout(fn,ms),clearTimeout:id=>clearTimeout(id)}}={}){
    Object.assign(this,{document,scope,storage,library,mac,transport,clock});
    this.current=null;this.answered=false;
  }
  el(id){return this.document.getElementById(id);}
  // Decide what Play does. run() starts the game exactly as it always did.
  play(app,run){
    if(this.current)return false;
    const entry=this.library.entry,mac=entry?this.mac(entry):null;
    const mode=decide({policy:policy(this.storage),state:this.library.decisionState(),mac});
    if(mode==='ask')return this.ask(app,run);
    if(mode==='wake')return this.start(app,run,true);
    run();return true;
  }
  opener(app){
    const card=this.el('game-container-'+app.id);
    return card&&card.parentNode===this.el('game-grid')?card.id:'libraryPlay';
  }
  open(opener){
    this.opener_=opener;
    this.el('wakePlayDialogOverlay').style.display='flex';
    this.el('wakePlayDialog').showModal();
    this.scope.isDialogOpen=true;
    this.el('wakePlayCancel').focus();
  }
  close(){
    const dialog=this.el('wakePlayDialog');
    if(dialog.open)dialog.close();
    this.el('wakePlayDialogOverlay').style.display='none';
    this.scope.isDialogOpen=false;
    this.el(this.opener_)?.focus();
  }
  show(ids,visible){for(const id of ids)this.el(id).style.display=visible?'':'none';}
  ask(app,run){
    this.answered=false;
    const answer=kind=>{
      if(this.answered)return;
      this.answered=true;
      const saved=remembered(kind,this.el('wakePlayRemember').checked===true);
      if(saved)setPolicy(this.storage,saved);
      if(kind==='wake'){this.start(app,run,false);return;}
      this.close();
      if(kind==='try')run();
    };
    this.el('wakePlayTitle').textContent='The PC is off';
    this.el('wakePlayStatus').textContent='Turn the PC on and start the game?';
    this.el('wakePlayNote').textContent='It only works if the PC is set up to turn on over the network (Wake-on-LAN).';
    this.el('wakePlayStatus').hidden=false;this.el('wakePlayNote').hidden=false;this.el('wakePlaySteps').hidden=true;
    this.show(['wakePlayWake','wakePlayTry','wakePlayRememberRow'],true);
    this.el('wakePlayRemember').checked=false;
    this.el('wakePlayWake').onclick=()=>answer('wake');
    this.el('wakePlayTry').onclick=()=>answer('try');
    this.el('wakePlayCancel').onclick=()=>answer('cancel');
    this.open(this.opener(app));
    return true;
  }
  start(app,run,openDialog){
    const current={app,run,handle:null,tick:0};
    this.current=current;
    this.el('wakePlayTitle').textContent='Waking the PC';
    // The steps of the wait: what is done, what is being waited for (with the clock) and what comes next.
    this.el('wakePlayStatus').hidden=true;this.el('wakePlayNote').hidden=true;this.el('wakePlaySteps').hidden=false;
    this.el('wakePlayStepSent').textContent='… Sending the wake signal';
    this.el('wakePlayStepStart').textContent='○ Start the game';
    // The seconds count one by one from the real time, and the screen shows the longest wait.
    const started=this.clock.now(),longest=Math.round(LIMIT_MS/1000);
    const showElapsed=()=>{
      this.el('wakePlayStepWait').textContent='… Waiting for the PC to answer: '+
        Math.max(0,Math.floor((this.clock.now()-started)/1000))+' s of a maximum of '+longest+' s';
    };
    const tick=()=>{showElapsed();current.tick=this.clock.setTimeout(tick,1000);};
    showElapsed();current.tick=this.clock.setTimeout(tick,1000);
    this.show(['wakePlayWake','wakePlayTry','wakePlayRememberRow'],false);
    this.el('wakePlayCancel').onclick=()=>current.handle?.cancel();
    if(openDialog)this.open(this.opener(app));
    this.el('wakePlayCancel').focus();
    const entry=this.library.entry;
    current.handle=wait({
      send:()=>Promise.resolve(this.transport()?.wake(this.mac(entry))).then(value=>{
        if(this.current===current)this.el('wakePlayStepSent').textContent='✔ Wake signal sent';return value;}),
      // The PC counts as ready once the gateway answers and the saved pairing is accepted.
      probe:()=>this.library.probe(),
      setTimeout:(fn,ms)=>this.clock.setTimeout(fn,ms),clearTimeout:id=>this.clock.clearTimeout(id),now:()=>this.clock.now()
    });
    current.handle.promise.then(outcome=>this.end(outcome.result,current));
    return true;
  }
  async end(result,current){
    if(this.current!==current)return;
    this.current=null;
    this.clock.clearTimeout(current.tick);
    this.close();
    if(result==='ready'){
      // The PC answered: show it as on before the game starts, then reconnect the library and play.
      this.library.reach=this.library.lastReach='online';this.library.lastReachEntry=this.library.entry;
      this.library.status('PC online');
      if(await this.library.refresh()&&this.library.client?.ready)current.run();
      return;
    }
    if(result==='timeout')this.library.status(TIMEOUT_TEXT);
    else if(result==='send-failed')this.library.status(SEND_FAILED_TEXT);
  }
  // Leaving the library or the app ends a wait without starting anything.
  abort(){this.current?.handle?.cancel();}
}
