// Canonical connection-warning banner and its suppress switch. The state service
// owns no timer/DOM; this view renders #connection-warnings.
import {ConnectionWarnings as WarningState} from '../src/connection-warnings.mjs';

export class ConnectionWarningsView {
  constructor({document=globalThis.document,preferences,scope=globalThis}={}){
    Object.assign(this,{document,preferences,scope});
    this.state=new WarningState({disabled:this.preferences.load().disableWarnings===true});
  }
  el(id){return this.document.getElementById(id);}
  sync(){
    const disabled=this.preferences.load().disableWarnings===true;
    this.state.setDisabled(disabled);
    const input=this.el('disableWarningsSwitch');
    if(input)input.checked=disabled;
    this.render();
    return this;
  }
  bindSession(session){
    if(!session)return false;
    session.onConnectionStatus=state=>{this.state.update(state);this.render();};
    return true;
  }
  update(state){this.state.update(state);this.render();}
  render(){
    const banner=this.el('connection-warnings');
    if(!banner)return false;
    const current=this.state.state();
    banner.textContent=current.text;
    banner.style.display=current.visible?'block':'none';
    banner.style.background=current.visible?'rgba(0,0,0,0.5)':'transparent';
    return current.visible;
  }
  reset(){this.state.reset();this.render();}
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.el('disableWarningsSwitch')?.addEventListener('change',event=>{
      const next={...this.preferences.load(),disableWarnings:event.target.checked===true};
      try{this.preferences.save(next);}catch(_){}
      this.sync();
    });
    this.sync();
    return this;
  }
  destroy(){this.mounted=false;}
}
