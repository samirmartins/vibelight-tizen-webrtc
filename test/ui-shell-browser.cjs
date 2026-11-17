'use strict';
// Canonical 4.0.4 shell loaded in Chromium: control inventory and bundled
// localization only. No TV, host, credentials or gameplay are involved.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),evidence=path.join(root,'../local-data/evidence/ui-shell-2026-11-15');
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json',
  '.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain'};
const inventory=JSON.parse(fs.readFileSync(path.join(root,'provenance/ui/control-ids.json'))).controls.map(control=>control.id);
(async()=>{
  fs.mkdirSync(evidence,{recursive:true});
  const profile=fs.mkdtempSync(path.join(evidence,'chromium-ui-'));let child,timer,done;
  const completed=new Promise(resolve=>{done=resolve;});
  const server=http.createServer((req,res)=>{
    if(req.method==='POST'&&req.url==='/result'){
      let body='';req.on('data',chunk=>{body+=chunk;if(body.length>32768)req.destroy();});
      req.on('end',()=>{try{done(JSON.parse(body));}catch(_){done({status:'FAIL',code:'INVALID_FIXTURE_RESULT'});}res.end('OK');});return;
    }
    if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end(fs.readFileSync(path.join(__dirname,'ui-shell.fixture.html')));return;}
    if(req.url==='/inventario.json'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(inventory));return;}
    const url=decodeURIComponent(req.url.split('?')[0]);
    if(!url.startsWith('/ui/')){res.writeHead(404);res.end();return;}
    const file=path.join(root,url.slice(1));
    if(!file.startsWith(path.join(root,'ui'))){res.writeHead(403);res.end();return;}
    if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(fs.readFileSync(file));
  });
  let result;
  try{
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const browser=process.env.MOONLIGHT_TEST_CHROME||'/usr/bin/chromium';
    child=cp.spawn(browser,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run',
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
  fs.writeFileSync(path.join(evidence,'ui-shell.json'),JSON.stringify(result,null,2)+'\n');
  process.stdout.write(JSON.stringify(result)+'\n');
  if(result.status!=='PASS')process.exitCode=1;
})();
