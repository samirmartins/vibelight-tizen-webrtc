'use strict';
// The WGT runs from file://; classic bundle must boot without a server.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),evidence=process.env.MOONLIGHT_TEST_OUTPUT||path.join(root,'../local-data/evidence/ui-file-2026-11-15');
(async()=>{
  fs.mkdirSync(evidence,{recursive:true});
  const profile=fs.mkdtempSync(path.join(evidence,'chromium-file-'));
  const stage=fs.mkdtempSync(path.join(evidence,'package-file-'));
  let result;
  try{
    const info=JSON.parse(cp.execFileSync('python3',['-c',
      'import sys,json; from pathlib import Path; from tools.package_wgt import prepare_stage; print(json.dumps(prepare_stage(Path(sys.argv[1]))))',stage],
      {cwd:root,stdio:'pipe',encoding:'utf8'}));
    const page=path.join(stage,'index.html');
    if(process.env.VIBELIGHT_LEGACY_RUNTIME==='1'){
      const html=fs.readFileSync(page,'utf8').replace('<head>','<head><script>Object.hasOwn=undefined;Object.fromEntries=undefined;Array.prototype.at=undefined;window.globalThis=undefined;</script>');
      fs.writeFileSync(page,html);
    }
    const bundle = '<script type="text/javascript" src="app.bundle.js"></script>';
    const html = fs.readFileSync(page, 'utf8');
    if (!html.includes(bundle)) throw new Error('Packaged bundle tag missing');
    fs.writeFileSync(page, html.replace(bundle, `<script>
      var splash = document.getElementById('webrtc-splash');
      document.documentElement.dataset.splashBeforeBoot=String(
        getComputedStyle(splash).display!=='none' &&
        splash.querySelector('.webrtc-splash-footer').textContent==='TIZEN · WEBRTC');
    </script>` + bundle));
    fs.appendFileSync(page,`<script>
      document.documentElement.dataset.brandingReady=String(
        document.title==='VibeLight WebRTC' &&
        document.querySelector('.webrtc-header-marker').textContent==='WebRTC' &&
        getComputedStyle(document.getElementById('webrtc-splash')).display==='none');
      document.documentElement.dataset.wakeReady=String(typeof window.__vibelightShell?.wake?.transport?.wake==='function');
      document.documentElement.dataset.wakeLazy=String(!document.querySelector('script[src="moonlight-wasm.js"]'));
      document.documentElement.dataset.packageInfo=String(window.vibelightInfo?.version===${JSON.stringify(info.version)} &&
        window.vibelightInfo?.product==='vibelight-webrtc' &&
        window.vibelightInfo?.update?.repository===${JSON.stringify(info.update.repository)});
    </script>`);
    const dom=cp.execFileSync(process.env.MOONLIGHT_TEST_CHROME||'/usr/bin/chromium',
      ['--headless','--no-sandbox','--disable-gpu','--user-data-dir='+profile,'--virtual-time-budget=3000',
       '--dump-dom','file://'+page],{encoding:'utf8',timeout:45000,stdio:['ignore','pipe','ignore']});
    const checks=['data-vibelight-shell="ready"','data-wake-ready="true"','data-wake-lazy="true"','data-package-info="true"','data-splash-before-boot="true"','data-branding-ready="true"'];
    result={status:checks.every(marker=>dom.includes(marker))?'PASS':'FAIL',code:'PACKAGED_UI_FILE_BOOT',
      checks:checks.filter(marker=>dom.includes(marker)),wgt_generated:false};
  }catch(_){result={status:'FAIL',code:'CHROMIUM_UNAVAILABLE'};}
  finally{for(const directory of [profile,stage])fs.rmSync(directory,{recursive:true,force:true,maxRetries:20,retryDelay:100});}
  fs.writeFileSync(path.join(evidence,'ui-file.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));if(result.status!=='PASS')process.exitCode=1;
})();
