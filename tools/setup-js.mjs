// Install build-only Node tools outside the source checkout.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const workspace=path.resolve(process.env.VIBELIGHT_WORKSPACE||path.dirname(root));
if(workspace===root||workspace.startsWith(root+path.sep))throw new Error('Workspace must be outside the source checkout');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const require=createRequire(path.join(workspace,'package.json'));
let ready=true;
for(const [name,version] of Object.entries(pkg.devDependencies)){
  try{if(require(name+'/package.json').version!==version)ready=false;}catch{ready=false;}
}
if(!ready){
  const modules=path.join(workspace,'node_modules');
  if(fs.existsSync(modules))throw new Error('Existing external node_modules does not match the lock; preserve or move it before installing');
  const cache=path.join(workspace,'.cache','node-build');fs.mkdirSync(cache,{recursive:true});
  for(const file of ['package.json','package-lock.json'])fs.copyFileSync(path.join(root,file),path.join(cache,file));
  const run=spawnSync(process.platform==='win32'?'npm.cmd':'npm',['ci','--prefix',cache,'--ignore-scripts','--no-audit','--no-fund'],{stdio:'inherit',env:{...process.env,npm_config_cache:path.join(workspace,'.cache','npm')}});
  if(run.status!==0)process.exit(run.status||1);
  fs.renameSync(path.join(cache,'node_modules'),modules);
}
console.log('Pinned Node build tools are available outside the source checkout.');
