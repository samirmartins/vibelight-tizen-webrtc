// System information, in the release's layout (WASM 4.0.7 loadSystemInfo, GPL-3.0): app, variant, build, the Tizen
// version and the three TV model names, one per line. The package supplies name, version, variant and build; the TV's
// own product API supplies the model names (Unknown when absent).
export class SystemInfo {
  constructor({document=globalThis.document,scope=globalThis,provider=null}={}){
    Object.assign(this,{document,scope,provider});
  }
  el(id){return this.document.getElementById(id);}
  capability(name){
    try{const value=this.scope.tizen?.systeminfo?.getCapability?.(name);return typeof value==='string'&&value?value:null;}
    catch(_){return null;}
  }
  product(method){
    try{const value=this.scope.webapis?.productinfo?.[method]?.();return typeof value==='string'&&value?value:null;}
    catch(_){return null;}
  }
  info(){
    let supplied={};
    try{supplied=this.provider?.()??this.scope.vibelightInfo??{};}catch(_){supplied={};}
    return {
      name:supplied.name??'VibeLight WebRTC',
      version:supplied.version??'Unavailable',
      variant:supplied.variant??'variant unavailable',
      build:/^[a-f0-9]{7,40}$/.test(String(supplied.build??''))?String(supplied.build).slice(0,12):'Unavailable',
      platform:supplied.platform??this.capability('http://tizen.org/feature/platform.version'),
      series:supplied.series??this.product('getModel'),
      model:supplied.model??this.product('getRealModel'),
      group:supplied.group??this.product('getModelCode'),
    };
  }
  text(){
    const value=this.info();
    return 'App Version: '+value.name+' v'+value.version+' · '+value.variant+'\n'+
      'Build: '+value.build+'\n'+
      'Platform Version: Tizen '+(value.platform||'Unknown')+'\n'+
      'TV Model Series: '+(value.series||'Unknown')+'\n'+
      'TV Model Name: '+(value.model||'Unknown')+'\n'+
      'TV Model Group: '+(value.group||'Unknown');
  }
  refresh(){
    const button=this.el('systemInfoBtn'),text=this.text();
    if(button)button.innerText=text;
    return text;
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
