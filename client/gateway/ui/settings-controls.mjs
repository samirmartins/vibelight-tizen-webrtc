// Wires the canonical Controls toggles to preferences. The mapping/tuning editor
// is a separate surface and stays pending, so this module touches only the two
// options with an existing backend path.
export class ControlsSettings {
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
    this.bind(this.document.getElementById('rumbleFeedbackSwitch'),'change',
      event=>this.set('rumble',event.target.checked===true));
    this.bind(this.document.getElementById('mouseEmulationSwitch'),'change',
      event=>this.set('mouseByStart',event.target.checked===true));
    this.apply(this.value);
    return this;
  }
  set(kind,value){
    if(typeof value!=='boolean'||(kind!=='rumble'&&kind!=='mouseByStart'))return false;
    return this.save({[kind]:value});
  }
  save(partial){
    let next;
    try{next={...this.preferences.load(),...partial};this.preferences.save(next);}catch(_){return false;}
    this.value=next;this.apply(next);this.onChange(next);return true;
  }
  apply(value){
    this.value={...value};
    this.document.getElementById('rumbleFeedbackSwitch').checked=value.rumble===true;
    this.document.getElementById('mouseEmulationSwitch').checked=value.mouseByStart===true;
    return this;
  }
  destroy(){this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
