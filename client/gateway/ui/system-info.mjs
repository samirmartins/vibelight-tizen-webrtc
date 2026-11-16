// System information button. The package provides version/build/variant/model;
// Tizen capabilities fill the model/platform version when available.
export class SystemInfo {
  constructor({document=globalThis.document,scope=globalThis,provider=null}={}){
    Object.assign(this,{document,scope,provider});
  }
  el(id){return this.document.getElementById(id);}
  capability(name){
    try{const value=this.scope.tizen?.systeminfo?.getCapability?.(name);return typeof value==='string'&&value?value:null;}
    catch(_){return null;}
  }
  info(){
    let supplied={};
    try{supplied=this.provider?.()??this.scope.vibelightInfo??{};}catch(_){supplied={};}
    const version=supplied.version??this.capability('http://tizen.org/feature/platform.version')??'Unavailable';
    const variant=supplied.variant??'Unavailable';
    const model=supplied.model??this.capability('http://tizen.org/system/model_name')??'Unavailable';
    const build=supplied.build??'Unavailable';
    return {version,variant,model,build};
  }
  text(){
    const value=this.info();
    return `VibeLight ${value.version} · ${value.variant} · ${value.model} · build ${value.build}`;
  }
  refresh(){
    const button=this.el('systemInfoBtn');
    if(button)button.textContent=this.text();
    return this.text();
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.refresh();
    this.el('systemInfoBtn')?.addEventListener('click',()=>this.refresh());
    return this;
  }
  destroy(){this.mounted=false;}
}
