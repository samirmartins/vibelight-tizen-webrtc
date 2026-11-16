// Wires the host-settings option with a proven backend path. IPv4 input mode,
// library ordering and remove-all-hosts depend on surfaces not built yet.
export class HostsSettings {
  constructor({document,preferences,onChange=()=>{}}={}){
    this.document=document;this.preferences=preferences;this.onChange=onChange;
    this.value=preferences.load();this.listeners=[];
  }
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.bind(this.document.getElementById('optimizeGamesSwitch'),'change',
      event=>this.set(event.target.checked===true));
    this.bind(this.document.getElementById('ipAddressFieldModeSwitch'),'change',
      event=>this.setFieldMode(event.target.checked===true));
    this.bind(this.document.getElementById('sortAppsListSwitch'),'change',
      event=>this.setSorting(event.target.checked===true));
    this.apply(this.value);
    return this;
  }
  set(value){
    if(typeof value!=='boolean')return false;
    return this.save({optimizeGames:value});
  }
  setFieldMode(value){
    if(typeof value!=='boolean')return false;
    return this.save({ipAddressFieldMode:value});
  }
  setSorting(value){
    if(typeof value!=='boolean')return false;
    return this.save({sortAppsDescending:value});
  }
  save(partial){
    let next;
    try{next={...this.preferences.load(),...partial};this.preferences.save(next);}catch(_){return false;}
    this.value=next;this.apply(next);this.onChange(next);return true;
  }
  apply(value){
    this.value={...value};
    this.document.getElementById('optimizeGamesSwitch').checked=value.optimizeGames===true;
    this.document.getElementById('ipAddressFieldModeSwitch').checked=value.ipAddressFieldMode===true;
    this.document.getElementById('sortAppsListSwitch').checked=value.sortAppsDescending===true;
    return this;
  }
  destroy(){this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
