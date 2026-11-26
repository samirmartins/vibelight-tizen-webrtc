'use strict';
// The packaged Wake helper itself, in headless Chromium, over a recording stand-in for Samsung's socket API: it starts,
// replies, and sends exactly the Wake-on-LAN packets, destinations and socket options of the reference sender.
// This is not proof of delivery on a TV.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const stand=`(function(scope){
  var channel=new BroadcastChannel('fake-tv-sockets'),next=0,flags={},count=0;
  function record(entry){channel.postMessage(entry);}
  var api={availableApis:[{name:'TizenSockets',version:'1.0',apiLevels:[1],features:[]}],
    isApiSupported:function(){return true;},isApiFeatureSupported:function(){return true;},
    NetAddress:function(family,bytes,port){this.family=family;this.bytes=Array.from(bytes);this.port=port;},
    InetAddress:function(bytes){this.bytes=Array.from(bytes);},
    SocketsManager:{
      create:function(family,type){record({op:'create',family:String(family),type:String(type)});return {id:++next};},
      setSockOpt:function(socket,level,option,value){record({op:'option',level:String(level),option:String(option),value:Number(value)});},
      sendTo:function(socket,data,msgFlags,address){record({op:'send',to:address.bytes.join('.'),port:address.port,data:Array.from(data)});return data.length;},
      close:function(){record({op:'close'});},getErrorCode:function(){return 0;},poll:function(){return 0;}}};
  // Native host bindings stay absent, so the glue uses its JavaScript socket layer over SocketsManager.
  scope.tizentvwasm=new Proxy(api,{get:function(target,name){
    if(name in target)return target[name];
    if(!/(Flags|Type|Level|Option)$/.test(String(name)))return undefined;
    return flags[name]||(flags[name]=new Proxy({},{get:function(values,key){return values[key]||(values[key]=1<<(count++%24));}}));}});
})(self);
`;
const types={'.html':'text/html','.js':'text/javascript','.wasm':'application/wasm'};
(async()=>{
  const stage=fs.mkdtempSync(path.join(os.tmpdir(),'vibelight-wake-stage-')),profile=fs.mkdtempSync(path.join(os.tmpdir(),'vibelight-wake-chrome-'));
  let child,server,result;
  try{
    cp.execFileSync('python3',['-B','-c','from pathlib import Path; from tools.package_wgt import prepare_stage; import sys; prepare_stage(Path(sys.argv[1]))',stage],{cwd:root,stdio:'pipe'});
    const worker=fs.readdirSync(stage).find(name=>name.endsWith('.worker.js'));
    fs.writeFileSync(path.join(stage,worker),stand+fs.readFileSync(path.join(stage,worker),'utf8'));
    fs.writeFileSync(path.join(stage,'fake-tv-sockets.js'),stand);
    fs.copyFileSync(path.join(__dirname,'wol-helper.fixture.html'),path.join(stage,'wake-helper-test.html'));
    let done;const completed=new Promise(resolve=>{done=resolve;});
    server=http.createServer((req,res)=>{
      if(req.method==='POST'&&req.url==='/result'){let body='';req.on('data',chunk=>{body+=chunk;});req.on('end',()=>{done(JSON.parse(body));res.end('OK');});return;}
      const file=path.join(stage,decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/,''));
      if(!file.startsWith(stage+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
      res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'});
      res.end(fs.readFileSync(file));
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    child=cp.spawn(process.env.MOONLIGHT_TEST_CHROME||'/usr/bin/chromium',['--headless','--no-sandbox','--disable-gpu','--no-first-run',
      '--disable-background-networking','--enable-features=SharedArrayBuffer','--user-data-dir='+profile,
      'http://127.0.0.1:'+server.address().port+'/wake-helper-test.html'],{stdio:'ignore',detached:true});
    const timer=setTimeout(()=>done({status:'FAIL',message:'browser timeout'}),40000);
    result=await completed;clearTimeout(timer);
    assert.equal(result.status,'DONE',JSON.stringify(result).slice(0,300));
    const [directed,global,invalid]=result.runs,magic=[...Array(6).fill(255),...Array(16).fill([0x12,0x34,0x56,0x78,0x9a,0xbc]).flat()];
    for(const [run,targets] of [[directed,['255.255.255.255','192.168.3.255']],[global,['255.255.255.255']]]){
      assert.deepEqual(run.reply,{ok:true,message:'Wake packet sent'});
      const sends=run.sockets.filter(entry=>entry.op==='send');
      const expected=[0,1,2].flatMap(()=>targets.flatMap(to=>[9,7].map(port=>to+':'+port)));
      assert.deepEqual(sends.map(entry=>entry.to+':'+entry.port),expected,'three bursts over ports 9 and 7');
      for(const entry of sends)assert.deepEqual(entry.data,magic,'the 102-byte magic packet');
      assert.equal(run.sockets.filter(entry=>entry.op==='create').length,1);
      assert.deepEqual(run.sockets.filter(entry=>entry.op==='option').map(entry=>[entry.option.toLowerCase().includes('broadcast'),entry.value]),[[true,1]]);
      assert.equal(run.sockets.at(-1).op,'close');
    }
    assert.deepEqual(invalid.reply,{ok:false,message:'Invalid physical network adapter MAC address.'});assert.deepEqual(invalid.sockets,[]);
    result={status:'PASS',code:'WAKE_HELPER_PACKETS_OK',sends:directed.sockets.filter(e=>e.op==='send').length,
      trace:result.runs.map(run=>({reply:run.reply,sockets:run.sockets.map(e=>e.op==='send'?'send '+e.to+':'+e.port+' '+Buffer.from(e.data).toString('hex').slice(0,24):JSON.stringify(e))}))};
  }catch(error){result={status:'FAIL',code:'WAKE_HELPER',message:String(error.message).slice(0,900)};}
  finally{
    if(child&&child.pid){try{process.kill(-child.pid,'SIGKILL');}catch(_){}}
    if(server)server.close();
    for(const folder of [stage,profile])fs.rmSync(folder,{recursive:true,force:true,maxRetries:20,retryDelay:100});
  }
  if(process.env.VIBELIGHT_WAKE_TRACE)fs.writeFileSync(process.env.VIBELIGHT_WAKE_TRACE,JSON.stringify(result.trace||null,null,1));
  const {trace,...summary}=result;console.log(JSON.stringify(summary));if(result.status!=='PASS')process.exitCode=1;
})();
