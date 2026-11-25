'use strict';
// Read-only access to pinned commits of the WASM reference repository for parity tests. Files are
// read with `git show <commit>:wasm/<path>`, so the reference working tree is never read or touched
// and a test always compares against the version it names. Scripts are evaluated in a sandbox with
// the given globals and are never copied into the product. When the repository or commit is absent
// the caller must report a skip, never a pass.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
const repository=process.env.VIBELIGHT_WASM_REPOSITORY||path.resolve(__dirname,'../../../vibelight-tizen');
const delta=JSON.parse(fs.readFileSync(path.join(__dirname,'../provenance/wasm-4.0.7-delta.json'),'utf8'));

function create({repository:repo,commit}){
  const git=(...args)=>cp.execFileSync('git',['-c','safe.directory=*','-C',repo,...args],{maxBuffer:1<<26,stdio:['ignore','pipe','ignore']});
  let ready;
  function available(){
    if(ready===undefined){
      try{git('cat-file','-e',`${commit}^{commit}`);ready=true;}catch{ready=false;}
    }
    return ready;
  }
  function read(relative){return git('show',`${commit}:wasm/${relative}`).toString('utf8');}
  // A file outside wasm/ (for example res/platform.js), by its path from the repository root.
  function readRoot(path){return git('show',`${commit}:${path}`).toString('utf8');}
  function load(relative,globals={},expose=[]){
    if(!available())return null;
    const context=vm.createContext({console,Date,JSON,Math,Object,Array,String,Number,Set,Uint32Array,...globals});
    vm.runInContext(read(relative)+';'+expose.map(name=>`this.__export_${name}=typeof ${name}!=='undefined'?${name}:undefined;`).join(''),context);
    return Object.fromEntries(expose.map(name=>[name,context['__export_'+name]]));
  }
  // Several files in one context, in order, so a later file can use what an earlier one defined.
  function loadAll(relatives,globals={},expose=[]){
    if(!available())return null;
    const context=vm.createContext({console,Date,JSON,Math,Object,Array,String,Number,Set,Uint32Array,...globals});
    for(const relative of relatives)vm.runInContext(read(relative),context);
    vm.runInContext(expose.map(name=>`this.__export_${name}=typeof ${name}!=='undefined'?${name}:undefined;`).join(''),context);
    return Object.fromEntries(expose.map(name=>[name,context['__export_'+name]]));
  }
  return {commit,available,read,readRoot,load,loadAll};
}

// base: the 4.0.4 files the WebRTC UI was imported from. current: the 4.0.7 release being matched.
module.exports={
  create,
  base:create({repository,commit:delta.base_commit}),
  current:create({repository,commit:delta.reference_commit}),
};
