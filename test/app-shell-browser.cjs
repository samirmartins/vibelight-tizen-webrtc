'use strict';
// Settings shell end-to-end over the canonical page in Chromium.
// Verifies labels, persistence, rejection and layout at 720p/1080p/4K.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),evidence=process.env.MOONLIGHT_TEST_OUTPUT||path.join(root,'../local-data/evidence/app-shell-2026-11-15');
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript',
  '.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain'};
(async()=>{
  fs.mkdirSync(evidence,{recursive:true});
  const profile=fs.mkdtempSync(path.join(evidence,'chromium-shell-'));let child,timer,done;
  const completed=new Promise(resolve=>{done=resolve;});
  const server=http.createServer((req,res)=>{
    if(req.method==='POST'&&req.url==='/result'){
      let body='';req.on('data',chunk=>{body+=chunk;if(body.length>65536)req.destroy();});
      req.on('end',()=>{try{done(JSON.parse(body));}catch(_){done({status:'FAIL',code:'INVALID_FIXTURE_RESULT'});}res.end('OK');});return;
    }
    if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end(fs.readFileSync(path.join(__dirname,process.env.VIBELIGHT_BROWSER_FIXTURE||'app-shell.fixture.html')));return;}
    const url=decodeURIComponent(req.url.split('?')[0]);
    // Parity fixtures read the pinned WASM release as text, through the read-only reference helper.
    if(url.startsWith('/wasm/')){
      try{const reference=require('./wasm-reference.cjs');
        if(!reference.current.available()||url.includes('..')){res.writeHead(404);res.end();return;}
        res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end(reference.current.read(url.slice('/wasm/'.length)));
      }catch(_){res.writeHead(404);res.end();}
      return;
    }
    let file=null;
    if(url.startsWith('/ui/'))file=path.join(root,url.slice(1));
    else if(url.startsWith('/client/'))file=path.join(root,url.slice(1));
    else if(url.startsWith('/files/'))file=path.join(root,url.slice('/files/'.length));
    if(!file){res.writeHead(404);res.end();return;}
    const allowed=[path.join(root,'ui'),path.join(root,'client')].some(base=>file===base||file.startsWith(base+path.sep));
    if(!allowed){res.writeHead(403);res.end();return;}
    if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
    let body=fs.readFileSync(file);
    if(process.env.VIBELIGHT_LEGACY_RUNTIME==='1'&&url==='/ui/index.html'){
      body=body.toString().replace('<head>','<head><script>Object.hasOwn=undefined;Object.fromEntries=undefined;Array.prototype.at=undefined;window.globalThis=undefined;window.__legacyRuntime=true;</script>');
    }
    res.end(body);
  });
  let result;
  try{
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const browser=process.env.MOONLIGHT_TEST_CHROME||'/usr/bin/chromium';
    child=cp.spawn(browser,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run',
      '--autoplay-policy=no-user-gesture-required',
      '--no-default-browser-check','--disable-background-networking','--disable-extensions','--disable-component-update',
      '--disable-sync','--no-proxy-server','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],
      {stdio:'ignore',detached:true});
    child.on('error',()=>done({status:'FAIL',code:'CHROMIUM_UNAVAILABLE'}));
    child.on('exit',()=>done({status:'FAIL',code:'CHROMIUM_EXITED'}));
    timer=setTimeout(()=>done({status:'FAIL',code:'BROWSER_TIMEOUT'}),45000);
    result=await completed;
  }catch(_){result={status:'FAIL',code:'LOCAL_BROWSER_ENVIRONMENT'};}
  finally{
    clearTimeout(timer);
    if(child&&child.pid&&child.exitCode===null&&child.signalCode===null){
      await new Promise(resolve=>{
        const deadline=setTimeout(()=>{try{process.kill(-child.pid,'SIGKILL');}catch(_){}resolve();},1500);
        child.once('exit',()=>{clearTimeout(deadline);resolve();});
        try{process.kill(-child.pid,'SIGTERM');}catch(_){clearTimeout(deadline);resolve();}
      });
    }
    if(server.listening)await new Promise(resolve=>server.close(resolve));
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:20,retryDelay:100});
  }
  fs.writeFileSync(path.join(evidence,'app-shell.json'),JSON.stringify(result,null,2)+'\n');
  process.stdout.write(JSON.stringify(result)+'\n');
  if(result.status!=='PASS')process.exitCode=1;
})();
