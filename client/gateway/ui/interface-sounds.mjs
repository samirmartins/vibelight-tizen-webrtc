// Menu-only interface tones, ported from the canonical interface-sounds.js.
// The context is created on the first menu input and closed when streaming
// starts, so gameplay never keeps a UI audio path active.
const KEY='vibelight.interface-sounds.v1';
const MIN_INTERVAL_MS=35;
const TONES={tick:{frequency:880,duration:0.018,gain:0.16},
  confirm:{frequency:1320,duration:0.028,gain:0.19},
  back:{frequency:660,duration:0.024,gain:0.16}};

export class InterfaceSounds {
  constructor({document=globalThis.document,scope=globalThis,storage=globalThis.localStorage}={}){
    Object.assign(this,{document,scope,storage});
    this.enabled=this.load();this.active=false;this.context=null;this.lastPlayedAt=-MIN_INTERVAL_MS;
    this.axisState=Object.create(null);this.listeners=[];
  }
  load(){try{const raw=this.storage?.getItem(KEY);if(raw==='0')return false;if(raw==='1')return true;}catch(_){}return true;}
  save(){try{this.storage?.setItem(KEY,this.enabled?'1':'0');}catch(_){}}
  now(){return this.scope.performance?.now?.()??Date.now();}
  bind(target,type,handler,capture=false){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler,capture);this.listeners.push(()=>target.removeEventListener(type,handler,capture));
  }
  // Every menu screen (PCs, library, settings, dialogs), never gameplay. The settings-only
  // Navigation state is not consulted: the PC list and the library navigate without it.
  menuAvailable(){
    return this.active&&this.enabled&&!this.scope.isInGame&&!this.document.hidden;
  }
  ensureContext(){
    if(this.context)return this.context;
    const AudioCtx=this.scope.AudioContext??this.scope.webkitAudioContext;
    if(!AudioCtx)return null;
    try{try{this.context=new AudioCtx({sampleRate:48000,latencyHint:'interactive'});}catch(_){this.context=new AudioCtx();}}
    catch(_){this.context=null;}
    return this.context;
  }
  tone(kind){
    const context=this.ensureContext();
    if(!context||(context.state&&context.state!=='running'))return;
    const spec=TONES[kind]??TONES.tick;
    try{
      const start=context.currentTime,oscillator=context.createOscillator(),gain=context.createGain();
      oscillator.type='sine';oscillator.frequency.setValueAtTime(spec.frequency,start);
      gain.gain.setValueAtTime(0.0001,start);
      gain.gain.exponentialRampToValueAtTime(spec.gain,start+0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001,start+spec.duration);
      oscillator.connect(gain);gain.connect(context.destination);
      oscillator.onended=()=>{try{oscillator.disconnect();}catch(_){}try{gain.disconnect();}catch(_){}};
      oscillator.start(start);oscillator.stop(start+spec.duration+0.006);
    }catch(_){}
  }
  play(kind){
    if(!this.menuAvailable())return;
    const at=this.now();
    if(at-this.lastPlayedAt<MIN_INTERVAL_MS)return;
    this.lastPlayedAt=at;
    const context=this.ensureContext();
    if(!context)return;
    if(context.state==='suspended'&&typeof context.resume==='function'){
      try{const resumed=context.resume();resumed?.then?.(()=>{if(this.menuAvailable())this.tone(kind);},()=>{});}catch(_){}
      return;
    }
    this.tone(kind);
  }
  isTextEntry(element){
    if(!element)return false;
    if(element.isContentEditable)return true;
    const tag=String(element.tagName??'').toUpperCase();
    if(tag==='TEXTAREA')return true;
    if(tag!=='INPUT')return false;
    const type=String(element.type??'text').toLowerCase();
    return ['text','search','email','number','password','tel','url'].includes(type);
  }
  onKey(event){
    if(!this.menuAvailable()||this.isTextEntry(this.document.activeElement))return;
    const code=event.keyCode||event.which;
    let sound=null;
    if(code===13){if(!event.repeat)sound='confirm';}
    else if(code===27||code===10009||code===461){if(!event.repeat)sound='back';}
    else if(code===37||code===38||code===39||code===40)sound='tick';
    if(sound)this.play(sound);
  }
  onGamepad(event){
    if(!this.menuAvailable()||!event?.detail)return;
    const detail=event.detail,pad=detail.padIndex??0;
    let sound=null;
    for(const change of detail.changes??[]){
      if(change.type==='button'){
        if(!change.pressed)continue;
        if(change.index===0)sound='confirm';
        else if(change.index===1)sound='back';
        else sound=sound??'tick';
      }else if(change.type==='axis'&&change.index>=0&&change.index<=3){
        const key=pad+':'+change.index,value=Number(change.value);
        const magnitude=Number.isFinite(value)?Math.abs(value):0;
        if(magnitude>=0.6&&!this.axisState[key]){this.axisState[key]=true;sound=sound??'tick';}
        else if(magnitude<0.35)this.axisState[key]=false;
      }
    }
    if(sound)this.play(sound);
  }
  sync(){
    const input=this.document.getElementById('interfaceSoundsSwitch');
    if(input)input.checked=this.enabled;
    const button=this.document.getElementById('interfaceSoundsBtn');
    if(button?.MaterialSwitch){if(this.enabled)button.MaterialSwitch.on();else button.MaterialSwitch.off();}
  }
  setEnabled(value){
    this.enabled=!!value;this.save();this.sync();
    if(!this.enabled&&this.context?.state==='running'){try{this.context.suspend();}catch(_){}}
  }
  start(){this.active=true;this.sync();return true;}
  stop(){
    this.active=false;this.axisState=Object.create(null);
    if(this.context){const closing=this.context;this.context=null;
      try{if(typeof closing.close==='function'&&closing.state!=='closed')closing.close();}catch(_){}}
    return true;
  }
  reset(){this.setEnabled(true);}
  isEnabled(){return this.enabled;}
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.bind(this.scope,'keydown',event=>this.onKey(event),true);
    this.bind(this.scope,'gamepadinputchanged',event=>this.onGamepad(event),true);
    this.bind(this.document.getElementById('interfaceSoundsSwitch'),'change',()=>this.setEnabled(this.document.getElementById('interfaceSoundsSwitch').checked===true));
    this.bind(this.document.getElementById('continueRestoreDefaults'),'click',()=>this.reset());
    this.start();
    return this;
  }
  destroy(){this.stop();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
