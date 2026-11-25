'use strict';
// Acceptance bench over two native Chromium peers: real WebRtcMedia, real sampler,
// synthetic H.264/Opus. No Windows service, host, TV or physical output.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),evidence=path.join(root,'../local-data/evidence/acceptance-bench-2026-11-15');
const files={'/': ['test/acceptance-bench.fixture.html','text/html'],
  '/client/gateway/src/webrtc-media.mjs':['client/gateway/src/webrtc-media.mjs','text/javascript'],
  '/client/gateway/src/media-negotiation.mjs':['client/gateway/src/media-negotiation.mjs','text/javascript'],
  '/client/gateway/src/media-facts.mjs':['client/gateway/src/media-facts.mjs','text/javascript'],
  '/client/gateway/src/diagnostic-frames.mjs':['client/gateway/src/diagnostic-frames.mjs','text/javascript'],
  '/client/gateway/src/diagnostic-trend.mjs':['client/gateway/src/diagnostic-trend.mjs','text/javascript'],
  '/client/gateway/src/preferences.mjs':['client/gateway/src/preferences.mjs','text/javascript'],
  '/client/gateway/src/diagnostics-sampler.mjs':['client/gateway/src/diagnostics-sampler.mjs','text/javascript'],
  '/client/gateway/src/diagnostics-store.mjs':['client/gateway/src/diagnostics-store.mjs','text/javascript']};
(async()=>{
  fs.mkdirSync(evidence,{recursive:true});const profile=fs.mkdtempSync(path.join(evidence,'chromium-bench-'));let child,timer,done;
  const completed=new Promise(resolve=>{done=resolve;});
  const server=http.createServer((req,res)=>{
    if(req.method==='POST'&&req.url==='/result'){
      let body='';req.on('data',chunk=>{body+=chunk;if(body.length>32768)req.destroy();});
      req.on('end',()=>{try{done(JSON.parse(body));}catch(_){done({status:'FAIL',code:'INVALID_FIXTURE_RESULT'});}res.end('OK');});return;
    }
    const file=files[req.url];if(!file){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':file[1],'Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,file[0])));
  });
  let result;
  try {
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const browser=process.env.MOONLIGHT_TEST_CHROME||'/usr/bin/chromium';
    child=cp.spawn(browser,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--disable-component-update','--disable-sync','--no-proxy-server','--autoplay-policy=no-user-gesture-required','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port],{stdio:'ignore',detached:true});
    child.on('error',()=>done({status:'FAIL',code:'CHROMIUM_UNAVAILABLE'}));child.on('exit',()=>done({status:'FAIL',code:'CHROMIUM_EXITED'}));
    timer=setTimeout(()=>done({status:'FAIL',code:'BROWSER_TIMEOUT'}),60000);result=await completed;
  } catch(_){result={status:'FAIL',code:'LOCAL_BROWSER_ENVIRONMENT'};}
  finally {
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
  fs.writeFileSync(path.join(evidence,'acceptance-bench.json'),JSON.stringify(result,null,2)+'\n');
  process.stdout.write(JSON.stringify(result)+'\n');if(result.status!=='PASS')process.exitCode=1;
})();
