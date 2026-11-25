// Install build-only Node tools outside the source checkout.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import localTools from './local-tools.cjs';
import {spawnSync} from 'node:child_process';
import os from 'node:os';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {workspace,localData,requireTool}=localTools;
if(workspace===root||workspace.startsWith(root+path.sep))throw new Error('Workspace must be outside the source checkout');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const modules=path.join(localData,'node_modules');
const installed=name=>{try{return requireTool(name+'/package.json').version;}catch{return null;}};
const npm=process.platform==='win32'?'npm.cmd':'npm';
// Staging and the npm cache live in the system temporary directory, not in the shared workspace.
const staging=fs.mkdtempSync(path.join(os.tmpdir(),'vibelight-node-tools-'));
process.on('exit',()=>fs.rmSync(staging,{recursive:true,force:true}));
const env={...process.env,npm_config_cache:path.join(staging,'npm-cache')};
const cache=path.join(staging,'node-build');
// Installs exact packages next to the existing ones (the workspace is shared by machines of different platforms).
function addPackages(specs){
  fs.rmSync(cache,{recursive:true,force:true});fs.mkdirSync(cache,{recursive:true});
  fs.writeFileSync(path.join(cache,'package.json'),JSON.stringify({name:'vibelight-local-tool-add',private:true})+'\n');
  const run=spawnSync(npm,['install','--prefix',cache,'--ignore-scripts','--no-audit','--no-fund','--no-save','--no-package-lock',...specs],{stdio:'inherit',env});
  if(run.status!==0)process.exit(run.status||1);
  for(const spec of specs){
    const name=spec.slice(0,spec.lastIndexOf('@'));
    const target=path.join(modules,name);
    if(fs.existsSync(target))continue;
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.cpSync(path.join(cache,'node_modules',name),target,{recursive:true});
  }
  fs.rmSync(cache,{recursive:true,force:true});
}
const wanted=Object.entries(pkg.devDependencies);
if(!fs.existsSync(modules)){
  fs.mkdirSync(cache,{recursive:true});
  for(const file of ['package.json','package-lock.json'])fs.copyFileSync(path.join(root,file),path.join(cache,file));
  const run=spawnSync(npm,['ci','--prefix',cache,'--ignore-scripts','--no-audit','--no-fund'],{stdio:'inherit',env});
  if(run.status!==0)process.exit(run.status||1);
  fs.cpSync(path.join(cache,'node_modules'),modules,{recursive:true});
}else{
  const wrong=wanted.filter(([name,version])=>{const have=installed(name);return have!==null&&have!==version;});
  if(wrong.length)throw new Error('Existing external node_modules does not match the lock ('+wrong.map(([name])=>name).join(', ')+'); preserve or move it before installing');
  const missing=wanted.filter(([name])=>installed(name)===null).map(([name,version])=>name+'@'+version);
  if(missing.length)addPackages(missing);
}
// esbuild runs through a platform package; a workspace shared by an x64 PC and an ARM board needs both side by side.
const platformPackage='@esbuild/'+process.platform+'-'+process.arch;
if(!fs.existsSync(path.join(modules,platformPackage,'package.json')))addPackages([platformPackage+'@'+pkg.devDependencies.esbuild]);
console.log('Pinned Node build tools are available outside the source checkout.');
