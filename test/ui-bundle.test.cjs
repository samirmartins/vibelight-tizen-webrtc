'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),test=require('node:test'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
test('the committed classic bundle matches the current UI modules',()=>{
  const temp=path.join(require('node:os').tmpdir(),'vibelight-bundle-'+process.pid+'.js');
  cp.execFileSync(process.execPath,[path.join(root,'tools/bundle_ui.mjs'),temp],{cwd:root,stdio:'ignore'});
  try{
    assert.equal(hash(temp),hash(path.join(root,'client/gateway/ui/app.bundle.js')),
      'run node tools/bundle_ui.mjs and commit the regenerated bundle');
  } finally { fs.rmSync(temp,{force:true}); }
});
