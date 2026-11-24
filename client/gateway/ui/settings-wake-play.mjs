// "When the PC is off" setting. The choice, its storage key and its button behavior come from the WASM
// 4.0.7 wake-and-play rules; this view only wires the settings button, as index.js does in the release.
import {show,cycle,reset} from '../src/wake-and-play.mjs';

export class WakePlaySetting {
  constructor({document=globalThis.document,storage=globalThis.localStorage}={}){
    this.document=document;this.storage=storage;this.listeners=[];
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    const button=this.button();
    if(!button)return this;
    show(button,this.storage);
    const onClick=()=>cycle(button,this.storage);
    button.addEventListener('click',onClick);this.listeners.push(()=>button.removeEventListener('click',onClick));
    return this;
  }
  button(){return this.document.getElementById('wakePlayPolicyBtn');}
  apply(){show(this.button(),this.storage);return this;}
  reset(){reset(this.button(),this.storage);return this;}
  destroy(){this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
