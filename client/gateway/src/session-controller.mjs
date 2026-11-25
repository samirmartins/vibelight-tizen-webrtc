import {streamRequest} from './preferences.mjs';
import {DisplayRefresh} from './display-refresh.mjs';
import {validMediaFacts} from './media-facts.mjs';

export class SessionController {
  constructor(gateway,media,input,onState=()=>{},clock=globalThis,refresh=null,{reconnect=null,canRecover=()=>true}={}) {
    this.gateway=gateway;this.media=media;this.input=input;this.onState=onState;
    // An injected menu sampler already contains samples; do not restart it here.
    this.ownsRefresh=refresh===null;
    this.refresh=refresh??new DisplayRefresh();
    if(this.ownsRefresh)this.refresh.start?.();
    this.state='idle';this.generation=0;this.sessionId=0;this.appId=null;this.offerReceived=false;this.ice=[];
    this.disposed=false;this.hostStreaming=false;this.playbackReady=false;this.ending=false;
    this.connection=null;this.onConnectionStatus=()=>{};
    // What the gateway reported about the media path (validated); it only informs the diagnosis record.
    this.mediaFacts=null;this.onMediaFacts=()=>{};
    this.onProgress=()=>{};
    this.onError=()=>{};
    Object.assign(this,{reconnect,canRecover});
    this.recovering=false;this.recoveryPhase=null;this.recoveryAttempts=0;this.everStreaming=false;
    this.retryTimer=null;this.attemptTimer=null;this.recoveryTimer=null;this.silenceClose=false;
    media.onFailure=reason=>{if(!this.disposed){if(this.ending)this.transportLost(reason);else{this.onError(reason);this.disconnect();}}};
    input.onFailure=reason=>{if(!this.disposed){if(this.ending)this.transportLost(reason);else{this.onError(reason);this.disconnect();}}};
    media.onConnectionLost=reason=>this.transportLost(reason);
    input.onTransportFailure=reason=>this.transportLost(reason);
    input.onDisconnect=()=>this.disconnect();
    media.onReady=()=>{
      if(this.disposed||this.state==='idle'||this.state==='stopping')return;
      this.playbackReady=true;this.finishStartup();
    };
    this.clock=clock;this.stopTimer=null;this.startTimer=null;
    this.unsubscribe=gateway.subscribe(message=>{
      const generation=this.generation;
      this.handle(message,generation).catch(()=>{if(generation===this.generation){
        if(this.recovering)this.queueRecovery();else{this.onError('Media negotiation failed.');this.disconnect();}}});
    });
  }
  setState(state){this.state=state;this.onState(state);}
  reportProgress(state){try{this.onProgress?.(state);}catch(_){/* Startup UI is advisory. */}}
  finishStartup(){
    if(this.disposed||this.state==='idle'||this.state==='stopping'||this.state==='streaming'||!this.hostStreaming||!this.playbackReady)return;
    this.clock.clearTimeout(this.startTimer);this.startTimer=null;
    this.clearRecoveryTimers();this.recovering=false;this.recoveryRun=null;this.recoveryPhase=null;this.everStreaming=true;
    this.setState('streaming');this.input.start();
  }
  async start(appId,settings,{switching=false}={}){
    if(this.disposed)throw new Error('Session controller is disposed');
    if(this.state!=='idle')throw new Error('A stream is already starting or active');
    this.mediaFacts=null;
    this.refresh?.stop?.();
    const rate=this.refresh?.rateX100?.(settings.fps);
    const measured=rate===undefined?settings:{...settings,refreshRateX100:rate};
    streamRequest(appId,measured); // Reject ignored options before media/timers/network.
    if(switching&&typeof this.gateway.switchSession!=='function')throw new Error('Gateway does not support switching');
    const generation=++this.generation;
    this.savedSettings={...measured};this.everStreaming=false;this.recoveryAttempts=0;
    this.recoverySupported=this.gateway.capabilities?.sessionRecovery==='resume-v1';
    this.appId=appId;this.sessionId=0;this.offerReceived=false;this.hostStreaming=false;this.playbackReady=false;this.connection=null;this.setState('starting');
    this.reportProgress('starting');
    this.startTimer=this.clock.setTimeout(()=>{
      if(generation===this.generation){this.onError('Stream startup timed out.');this.disconnect();}
    },30000);
    try{this.media.prepare?.(settings);this.input.prepare(settings);await (switching?this.gateway.switchSession(appId,measured):this.gateway.start(appId,measured));}
    catch(error){if(generation===this.generation)this.disconnect();throw error;}
  }
  async handle(message,generation){
    if(this.disposed||generation!==this.generation)return;
    if(this.silenceClose||this.recovering&&this.recoveryPhase!=='negotiating')return;
    if(message.type==='connection-closed'){if(this.state==='stopping')this.localClose();else this.transportLost();return;}
    if(this.state==='idle')return;
    // The host announces teardown before closing WebRTC, whose close event can
    // reach the browser after the terminal failure. Do not recover that stream.
    if(this.ending&&message.type==='host-session-status'&&message.state==='stopping'){
      this.transportLost();return;
    }
    if(this.state==='stopping'){
      if(message.type==='session-status'&&message.state==='idle')this.localClose();
      return;
    }
    if(message.type==='media-facts'){
      if(validMediaFacts(message)){this.mediaFacts=message;this.onMediaFacts(message);}
      return;
    }
    if(message.type==='connection-status'){
      if(message.state!=='poor'&&message.state!=='okay')return;
      this.connection=message.state;this.onConnectionStatus(message.state);return;
    }
    if(message.type==='error'&&['start-session','switch-session','resume-session'].includes(message.requestType)){
      if(this.recovering){this.queueRecovery();return;}
      this.onError(message.message??'Could not start the stream');this.localClose();return;
    }
    if(message.type==='session-status'){
      if(this.sessionId&&message.sessionId&&message.sessionId!==this.sessionId)return;
      if(message.state==='starting'||message.state==='starting-webrtc'||message.state==='streaming')
        this.reportProgress(message.state);
      if(message.state==='error'||message.state==='idle'){
        if(this.ending){this.transportLost();return;}
        if(message.state==='error'&&this.recovering){this.queueRecovery();return;}
        if(message.state==='error'&&this.everStreaming&&!this.ending){this.transportLost();return;}
        this.localClose();return;
      }
      if(message.sessionId)this.sessionId=message.sessionId;
      if(message.state==='streaming'){this.hostStreaming=true;this.finishStartup();}
    }else if(message.type==='offer'){
      if(this.offerReceived||(this.sessionId&&message.sessionId!==this.sessionId))return;
      this.offerReceived=true;this.sessionId=message.sessionId;this.setState('connecting');this.reportProgress('offer');
      const negotiation=this.media.offer(message,()=>generation===this.generation&&this.state!=='idle');
      for(const candidate of this.ice.splice(0))if(candidate.sessionId===this.sessionId)await this.media.candidate(candidate);
      await negotiation;
    }else if(message.type==='candidate'&&Number.isSafeInteger(message.sessionId)&&message.sessionId>0&&
        (!this.sessionId||message.sessionId===this.sessionId)){
      if(this.offerReceived)await this.media.candidate(message);
      else if(this.ice.length<128)this.ice.push(message);
      else throw new Error('Too many pending ICE candidates');
    }
  }
  clearRecoveryTimers(){
    for(const key of ['retryTimer','attemptTimer','recoveryTimer']){this.clock.clearTimeout(this[key]);this[key]=null;}
  }
  closeRecoveryTransport(){this.silenceClose=true;try{this.gateway.close();}finally{this.silenceClose=false;}}
  transportLost(reason){
    if(this.disposed||this.state==='idle'||this.state==='stopping')return;
    // The gateway closes WebRTC before /cancel completes. Keep the masked menu
    // usable and let the signalling transaction decide success/failure.
    if(this.ending){this.endTransportLost=true;this.input.suppress?.(true);return;}
    if(this.recovering){if(this.recoveryPhase==='negotiating')this.queueRecovery();return;}
    if(!this.everStreaming||this.ending||!this.reconnect||!this.recoverySupported||!this.canRecover()){
      if(reason)this.onError(reason);
      this.localClose();return;
    }
    this.recovering=true;
    const run={};this.recoveryRun=run;
    this.recoveryTimer=this.clock.setTimeout(()=>{if(this.recovering&&this.recoveryRun===run)this.failRecovery();},45000);
    this.queueRecovery();
  }
  queueRecovery(){
    if(!this.recovering||this.disposed||this.recoveryPhase==='waiting')return;
    if(!this.canRecover()||this.recoveryAttempts>=3){this.failRecovery();return;}
    ++this.generation;this.recoveryPhase='waiting';
    this.clock.clearTimeout(this.startTimer);this.startTimer=null;
    this.clock.clearTimeout(this.attemptTimer);this.attemptTimer=null;
    this.input.stop();this.media.close();this.ice.length=0;
    this.sessionId=0;this.offerReceived=false;this.hostStreaming=false;this.playbackReady=false;this.connection=null;
    this.closeRecoveryTransport();this.setState('reconnecting');
    const generation=this.generation;
    this.retryTimer=this.clock.setTimeout(()=>{
      this.retryTimer=null;
      if(generation===this.generation)this.recoverAttempt();
    },[500,1500,3000][this.recoveryAttempts]);
  }
  async recoverAttempt(){
    if(!this.recovering||this.disposed||!this.canRecover()){this.localClose();return;}
    const generation=this.generation;++this.recoveryAttempts;this.recoveryPhase='authenticating';
    this.attemptTimer=this.clock.setTimeout(()=>{if(generation===this.generation&&this.recovering)this.queueRecovery();},15000);
    try{
      await this.reconnect();
      if(this.disposed||generation!==this.generation||!this.recovering)return;
      if(!this.canRecover()||this.gateway.capabilities?.sessionRecovery!=='resume-v1'){this.failRecovery();return;}
      const status=this.gateway.gatewayStatus;
      if(status?.sunshineDetected===false||status?.sunshinePaired===false){this.queueRecovery();return;}
      if(String(status?.runningAppId??'')!==this.appId){this.failRecovery();return;}
      this.recoveryPhase='negotiating';this.input.prepare(this.savedSettings);this.input.waitForNeutral?.();
      this.media.prepare?.(this.savedSettings);
      await this.gateway.resume(this.appId,this.savedSettings);
    }catch(_){if(generation===this.generation&&this.recovering)this.queueRecovery();}
  }
  failRecovery(){
    if(this.disposed)return;
    this.clearRecoveryTimers();this.closeRecoveryTransport();
    this.onError('Could not reconnect to the same game. Check the PC and network, then try Play again.');
    this.localClose();
  }
  localClose(){++this.generation;this.clock.clearTimeout(this.stopTimer);this.stopTimer=null;
    this.clock.clearTimeout(this.startTimer);this.startTimer=null;
    this.ending=false;this.endTransportLost=false;this.connection=null;
    this.clearRecoveryTimers();this.recovering=false;this.recoveryRun=null;this.recoveryPhase=null;this.everStreaming=false;
    this.input.stop();this.media.close();this.sessionId=0;
    this.offerReceived=false;this.hostStreaming=false;this.playbackReady=false;this.ice.length=0;this.setState('idle');
    if(!this.disposed&&this.ownsRefresh)this.refresh?.start?.();}
  isPending(){return this.recovering||this.state==='starting'||this.state==='stopping'||this.ending;}
  isEndingHostGame(){return this.ending;}
  endHostGame(){
    if(this.disposed||this.state==='idle')return Promise.reject(new Error('No active stream'));
    if(this.ending)return Promise.reject(new Error('The game is already closing'));
    this.ending=true;this.endTransportLost=false;
    const generation=this.generation;
    let request;try{request=this.gateway.endHostGame();}catch(error){request=Promise.reject(error);}
    return Promise.resolve(request).then(result=>{
      if(!this.disposed&&generation===this.generation&&this.ending)this.localClose();
      return result;
    }).catch(error=>{
      if(!this.disposed&&generation===this.generation&&this.ending){
        const lost=this.endTransportLost;this.ending=false;this.endTransportLost=false;
        if(lost){this.onError(error?.message??'Could not close the game on the PC.',{hostStop:true});if(!this.disposed)this.localClose();}
      }
      throw error;
    });
  }
  disconnect(){
    if(this.state==='idle'||this.state==='stopping')return false;
    const recovering=this.recovering;if(recovering)this.closeRecoveryTransport();
    this.localClose();if(recovering||!this.gateway.ready)return true;
    if(this.disposed){try{Promise.resolve(this.gateway.disconnectStream()).catch(()=>{});}catch(_){}return true;}
    const generation=this.generation;this.setState('stopping');
    const failed=()=>{if(generation!==this.generation)return;this.gateway.close();this.localClose();};
    this.stopTimer=this.clock.setTimeout(failed,5000);
    this.gateway.disconnectStream().catch(failed);return true;
  }
  visibility(hidden){if(hidden)this.disconnect();} // No automatic foreground resume.
  dispose(){
    if(this.disposed)return;
    const active=this.state!=='idle'&&this.state!=='stopping';
    const recovering=this.recovering;
    this.disposed=true;this.refresh?.stop?.();this.unsubscribe();
    if(recovering)this.closeRecoveryTransport();
    this.localClose();
    if(active&&!recovering&&this.gateway.ready){try{Promise.resolve(this.gateway.disconnectStream()).catch(()=>{});}catch(_){/* Local resources are already released. */}}
  }
}
