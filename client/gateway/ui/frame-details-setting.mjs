// Settings → Diagnosis → "Frame details": whether statistics also measure every video frame (send cadence and frame
// size, through an encoded-frame transform). Off by default since 0.1.2 because it adds work on the TV; WebRTC only.
export class FrameDetailsSetting {
  constructor({document=globalThis.document,preferences}={}){Object.assign(this,{document,preferences});}
  input(){return this.document?.getElementById?.('frameDetailsSwitch')??null;}
  sync(){
    const input=this.input();if(!input)return this;
    const on=this.preferences.load().frameDetails===true;
    input.checked=on;input.parentElement?.classList?.toggle('is-checked',on);
    return this;
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.input()?.addEventListener('change',event=>{
      try{this.preferences.save({...this.preferences.load(),frameDetails:event.target.checked===true});}catch(_){}
      this.sync();
    });
    return this.sync();
  }
}
