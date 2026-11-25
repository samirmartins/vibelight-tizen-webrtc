import {hasOwn} from '../src/compatibility.mjs';
// Wires the canonical Sound pane to preferences. Audio channels and host audio
// have proven backend paths; the adaptive jitter control stays present but is not
// written until its equivalence gate is resolved.
const channels={Stereo:2,'51Surround':6,'71Surround':8};
const labels={Stereo:'Stereo','51Surround':'5.1 Surround Sound','71Surround':'7.1 Surround Sound'};

export class SoundSettings {
  constructor({document,preferences,onChange=()=>{},notices=null}={}){
    this.document=document;this.preferences=preferences;this.onChange=onChange;this.notices=notices;
    this.value=preferences.load();this.listeners=[];
  }
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.document.querySelectorAll('.audioConfigMenu .mdl-menu__item[data-value]').forEach(item=>{
      this.bind(item,'click',()=>this.select('audio',item.dataset.value));
    });
    this.bind(this.document.getElementById('playHostAudioSwitch'),'change',
      event=>this.save({playHostAudio:event.target.checked===true}));
    this.apply(this.value);
    return this;
  }
  select(kind,value){
    if(kind!=='audio'||!hasOwn(channels,value))return false;
    const saved=this.save({audioChannels:channels[value]});
    this.notices?.audio(value);
    return saved;
  }
  save(partial){
    let next;
    try{next={...this.preferences.load(),...partial};this.preferences.save(next);}catch(_){return false;}
    this.value=next;this.apply(next);this.onChange(next);return true;
  }
  apply(value){
    this.value={...value};
    const d=this.document;
    const channel=value.audioChannels===6?'51Surround':value.audioChannels===8?'71Surround':'Stereo';
    const button=d.getElementById('selectAudio');
    button.dataset.value=channel;
    const item=this.document.querySelector(`.audioConfigMenu .mdl-menu__item[data-value="${channel}"]`);
    const label=item?.querySelector('.audio-option-label')?.textContent??labels[channel];
    button.textContent=label.trim();
    d.getElementById('playHostAudioSwitch').checked=value.playHostAudio===true;
    return this;
  }
  destroy(){this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
