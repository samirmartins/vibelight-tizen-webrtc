'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),evidence=process.env.MOONLIGHT_TEST_OUTPUT||path.join(root,'../local-data/evidence/wol-isolation-2026-11-16/browser');
(async()=>{
 fs.mkdirSync(evidence,{recursive:true});
 const profile=fs.mkdtempSync(path.join(evidence,'chromium-')),stage=fs.mkdtempSync(path.join(evidence,'stage-'));
 let result;
 try{
  cp.execFileSync('python3',['-c','from pathlib import Path; from tools.package_wgt import prepare_stage; import sys; prepare_stage(Path(sys.argv[1]))',stage],{cwd:root,stdio:'pipe'});
  const template=fs.readFileSync(path.join(root,'packaging/wol-module.template.js'),'utf8');
  fs.writeFileSync(path.join(stage,'wol-module.js'),template.replace('/* @CANONICAL_GLUE@ */',fs.readFileSync(path.join(__dirname,'wol-wasm.fixture.js'),'utf8')));
  fs.copyFileSync(path.join(__dirname,'wol-isolation.fixture.js'),path.join(stage,'wol-isolation.fixture.js'));
  const page=path.join(stage,'index.html');
  if(process.env.VIBELIGHT_LEGACY_RUNTIME==='1')fs.writeFileSync(page,fs.readFileSync(page,'utf8').replace('<head>','<head><script>Object.hasOwn=undefined;Object.fromEntries=undefined;Array.prototype.at=undefined;window.globalThis=undefined;</script>'));
  fs.appendFileSync(page,'<script src="wol-isolation.fixture.js"></script>');
  const dom=cp.execFileSync(process.env.MOONLIGHT_TEST_CHROME||'/usr/bin/chromium',
   ['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--user-data-dir='+profile,
    '--virtual-time-budget=25000','--dump-dom','file://'+page],{encoding:'utf8',timeout:45000,stdio:['ignore','pipe','ignore']});
  const match=dom.match(/data-wol-result="([^"]+)"/);
  result=match?JSON.parse(match[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')):{status:'FAIL',code:'NO_BROWSER_RESULT'};
 }catch(error){result={status:'FAIL',code:'WOL_BROWSER',message:String(error.message)};}
 finally{for(const dir of [profile,stage])fs.rmSync(dir,{recursive:true,force:true,maxRetries:20,retryDelay:100});}
 fs.writeFileSync(path.join(evidence,'wol-isolation.json'),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));if(result.status!=='PASS')process.exitCode=1;
})();
