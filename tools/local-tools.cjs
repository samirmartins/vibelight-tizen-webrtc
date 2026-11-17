'use strict';
const path=require('node:path');
const {createRequire}=require('node:module');
const workspace=path.resolve(process.env.VIBELIGHT_WORKSPACE||path.join(__dirname,'../..'));
const localData=path.join(workspace,'local-data');
const localRequire=createRequire(path.join(localData,'package.json'));
function requireTool(name){
  const resolved=localRequire.resolve(name);
  if(!resolved.startsWith(path.join(localData,'node_modules')+path.sep))
    throw new Error('Run node tools/setup-js.mjs to prepare pinned local build tools');
  return localRequire(name);
}
module.exports={workspace,localData,requireTool};
