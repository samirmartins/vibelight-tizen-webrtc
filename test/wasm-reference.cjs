'use strict';
// Read-only access to the WASM 4.0.4 reference scripts (b9d27ad) for parity tests. The scripts are
// evaluated in a sandbox with the given globals and are never copied into the product. When the
// reference checkout is absent the caller gets null and must report a skip, never a pass.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const reference=process.env.VIBELIGHT_WASM_REFERENCE||path.resolve(__dirname,'../../../vibelight-tizen/wasm');
function available(){return fs.existsSync(path.join(reference,'platform/diagnostic-history.js'));}
function load(relative,globals={},expose=[]){
  if(!available())return null;
  const context=vm.createContext({console,Date,JSON,Math,Object,Array,String,Number,Set,Uint32Array,...globals});
  const source=fs.readFileSync(path.join(reference,relative),'utf8');
  vm.runInContext(source+';'+expose.map(name=>`this.__export_${name}=typeof ${name}!=='undefined'?${name}:undefined;`).join(''),context);
  return Object.fromEntries(expose.map(name=>[name,context['__export_'+name]]));
}
module.exports={available,load,reference};
