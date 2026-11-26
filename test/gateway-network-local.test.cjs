'use strict';
// Local synthetic peer, real WebSockets. Never contacts a host or a TV.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
// The ws fixture server comes from the pinned local tools (tools/setup-js.mjs), never from the source checkout.
const {WebSocketServer}=process.env.VIBELIGHT_WS_FIXTURE_MODULE?require(process.env.VIBELIGHT_WS_FIXTURE_MODULE):require('../tools/local-tools.cjs').requireTool('ws');

test('the actual library consumes catalog envelopes through authenticated native WebSocket and GatewayClient',
  {timeout:15000},async()=>{
    const {NativeWebSocketNetwork}=await import('../client/gateway/src/native-websocket.mjs');
    const {GatewayClient}=await import('../client/gateway/src/gateway-client.mjs');
    const {LibraryScreen}=await import('../client/gateway/ui/library-screen.mjs');
    const server=http.createServer(),ws=new WebSocketServer({server});
    const fingerprint='a'.repeat(64),token='b'.repeat(64),apps=[{id:'7',title:'Synthetic Desktop',running:true,artworkAvailable:false}];
    let client,requests=0;
    ws.on('connection',socket=>{
      const send=value=>socket.send(JSON.stringify({version:1,...value}));
      socket.on('message',raw=>{
        const message=JSON.parse(raw.toString());
        if(message.type==='authenticate'){
          assert.equal(message.token,token);
          for(const type of ['gateway-status','capabilities','session-status'])send({type});
        }else if(message.type==='get-apps'){
          requests++;send({type:'apps',sourceId:'synthetic-host',apps:requests===1?apps:[]});
        }else assert.fail('Unexpected catalog command');
      });
      send({type:'authentication-required',transport:'lan-ws',fingerprint});
    });
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen({host:'127.0.0.1',port:0},resolve);});
    try{
      client=new GatewayClient(new NativeWebSocketNetwork());
      await client.connect({host:'127.0.0.1',port:server.address().port,fingerprint,token});
      const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
      const library=new LibraryScreen({document:{},storage,trust:{},clientFactory:()=>client,cache:{}});
      library.client=client;library.entry={fingerprint};const rendered=[];
      library.status=()=>{};library.render=()=>rendered.push(library.items());library.loadCovers=()=>{};
      assert.equal(await library.refresh(),true);assert.deepEqual(library.record.apps,apps);
      assert.equal(library.selected,'7');assert.deepEqual(rendered[0],apps);
      assert.equal(await library.refresh(),true);assert.deepEqual(library.record.apps,[]);
      assert.deepEqual(rendered[1],[]);assert.equal(requests,2);assert.equal(client.pending.size,0);
    }finally{
      client?.close();ws.clients.forEach(socket=>socket.terminate());
      await new Promise(resolve=>ws.close(resolve));await new Promise(resolve=>server.close(resolve));
    }
  });

test('one dual-stack local listener pairs and reconnects the real client over IPv4, IPv6 and hostname on its chosen port',
  {timeout:15000},async()=>{
    const {NativeWebSocketNetwork}=await import('../client/gateway/src/native-websocket.mjs');
    const {PairingController}=await import('../client/gateway/src/pairing-controller.mjs');
    const {TrustStore}=await import('../client/gateway/src/trust-store.mjs');
    const {GatewayClient}=await import('../client/gateway/src/gateway-client.mjs');
    const server=http.createServer(),ws=new WebSocketServer({server});
    const fingerprint='a'.repeat(64),deviceId='b'.repeat(32),token='c'.repeat(64),requestId='d'.repeat(32);
    let approved=0,authenticated=0;
    ws.on('connection',socket=>{
      const send=value=>socket.send(JSON.stringify({version:1,...value}));
      socket.on('message',raw=>{
        const value=JSON.parse(raw.toString());
        if(value.type==='pair-tv'){
          approved++;
          send({type:'pairing-pending',nonce:value.nonce,requestId,code:'dddd-dddd',expiresInMs:1000});
          send({type:'pairing-approved',nonce:value.nonce,requestId,deviceId,token});
        }else if(value.type==='authenticate'){
          assert.equal(value.token,token);assert.equal(value.deviceId,deviceId);authenticated++;
          for(const type of ['gateway-status','capabilities','session-status'])send({type});
        }else if(value.type==='get-apps')send({type:'apps',apps:[]});
      });
      send({type:'authentication-required',transport:'lan-ws',fingerprint});
    });
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen({host:'::',port:0,ipv6Only:false},resolve);});
    const port=server.address().port;const networks=[];
    try{
      for(const host of ['127.0.0.1','::1','localhost']){
        let raw=null;const store=new TrustStore({getItem:()=>raw,setItem:(_,value)=>{raw=value;}});
        const network=new NativeWebSocketNetwork();networks.push(network);
        const pairing=new PairingController(network,store,()=>true);
        await pairing.probe(host,port);assert.equal(raw,null,'probe cannot save trust');
        const trusted=await pairing.confirm();assert.equal(trusted.port,port);assert.equal(trusted.host,host);
        assert.deepEqual(store.read(),[trusted]);
        const sessionNetwork=new NativeWebSocketNetwork();networks.push(sessionNetwork);
        const client=new GatewayClient(sessionNetwork);await client.connect(trusted);
        assert.equal(client.ready,true);assert.deepEqual((await client.listApps()).apps,[]);
        client.close();pairing.cancel();
      }
      assert.equal(approved,3);assert.equal(authenticated,3);
    }finally{
      networks.forEach(network=>network.close());ws.clients.forEach(socket=>socket.terminate());
      await new Promise(resolve=>ws.close(resolve));await new Promise(resolve=>server.close(resolve));
    }
  });

test('a dropped real signaling socket ends a streaming game without reconnecting or resuming',
  {timeout:15000},async()=>{
    const {NativeWebSocketNetwork}=await import('../client/gateway/src/native-websocket.mjs');
    const {GatewayClient}=await import('../client/gateway/src/gateway-client.mjs');
    const {SessionController}=await import('../client/gateway/src/session-controller.mjs');
    const {defaults}=await import('../client/gateway/src/preferences.mjs');
    const server=http.createServer(),ws=new WebSocketServer({server});
    const fingerprint='a'.repeat(64),token='b'.repeat(64),deviceId='c'.repeat(32),requests=[];
    let socket,authenticated=0,id=0,controller,client;
    const until=async predicate=>{for(let i=0;i<150;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,25));}throw Error('Local timeout');};
    ws.on('connection',peer=>{
      socket=peer;const send=value=>peer.send(JSON.stringify({version:1,...value}));
      peer.on('message',raw=>{
        const message=JSON.parse(raw.toString());
        if(message.type==='authenticate'){
          assert.equal(message.token,token);assert.equal(message.deviceId,deviceId);authenticated++;
          send({type:'gateway-status',runningAppId:'7'});send({type:'capabilities',sessionRecovery:'resume-v1'});send({type:'session-status',state:'idle'});
        }else if(message.type==='start-session'){
          requests.push(message);const sessionId=++id;
          send({type:'session-status',state:'starting',sessionId});send({type:'offer',sessionId,sdp:'fixture'});send({type:'session-status',state:'streaming',sessionId});
        }else if(message.type==='stop-session')send({type:'session-status',state:'idle'});
        else assert.fail('Unexpected command: '+message.type);
      });
      send({type:'authentication-required',transport:'lan-ws',fingerprint});
    });
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen({host:'::1',port:0},resolve);});
    const trust={host:'::1',port:server.address().port,fingerprint,token,deviceId};
    try{
      client=new GatewayClient(new NativeWebSocketNetwork());await client.connect(trust);
      const media={prepare(){},close(){},async offer(){queueMicrotask(()=>media.onReady());}};
      const input={prepare(){},start(){},stop(){},waitForNeutral(){}};
      let terminated=0;
      controller=new SessionController(client,media,input,()=>{},globalThis,null);controller.onTerminated=()=>{terminated++;};
      await controller.start('7',defaults);await until(()=>controller.state==='streaming');socket.terminate();
      await until(()=>controller.state==='idle');
      assert.equal(terminated,1,'the screen is told the connection ended');
      await new Promise(resolve=>setTimeout(resolve,400));
      assert.equal(authenticated,1,'no new authentication is attempted');
      assert.deepEqual(requests.map(request=>request.type),['start-session'],'nothing is resumed or launched again');
    }finally{
      controller?.dispose();client?.close();ws.clients.forEach(peer=>peer.terminate());
      await new Promise(resolve=>ws.close(resolve));await new Promise(resolve=>server.close(resolve));
    }
  });

test('real WebSocket host-stop confirmation survives media idle, handles failed/message and never duplicates cancel',
  {timeout:15000},async()=>{
    const {NativeWebSocketNetwork}=await import('../client/gateway/src/native-websocket.mjs');
    const {GatewayClient}=await import('../client/gateway/src/gateway-client.mjs');
    const {SessionController}=await import('../client/gateway/src/session-controller.mjs');
    const {defaults}=await import('../client/gateway/src/preferences.mjs');
    const server=http.createServer(),ws=new WebSocketServer({server});
    const fingerprint='a'.repeat(64),token='b'.repeat(64);let socket,client,session,stops=0,starts=0;
    const until=async predicate=>{for(let i=0;i<200;i++){if(predicate())return;await new Promise(r=>setTimeout(r,10));}assert.fail('Local protocol deadline');};
    ws.on('connection',peer=>{
      socket=peer;const send=value=>peer.send(JSON.stringify({version:1,...value}));
      peer.on('message',raw=>{
        const m=JSON.parse(raw.toString());
        if(m.type==='authenticate')for(const type of ['gateway-status','capabilities','session-status'])send({type,state:'idle'});
        else if(m.type==='start-session'){starts++;send({type:'session-status',state:'streaming',sessionId:starts});}
        else if(m.type==='stop-host-session'){stops++;send({type:'host-session-status',state:'stopping'}); /* Real host closes WebRTC without session-idle. */}
        else if(m.type==='stop-session')send({type:'session-status',state:'idle'});
        else assert.fail('Unexpected local host command');
      });
      send({type:'authentication-required',transport:'lan-ws',fingerprint});
    });
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen({host:'127.0.0.1',port:0},resolve);});
    try{
      client=new GatewayClient(new NativeWebSocketNetwork());await client.connect({host:'127.0.0.1',port:server.address().port,fingerprint,token});
      const media={prepare(){},close(){}},input={prepare(){},start(){},stop(){},suppress(){}},errors=[];
      session=new SessionController(client,media,input,()=>{},globalThis,{start(){},stop(){}});session.onError=m=>errors.push(m);
      for(const failed of [true,false]){
        await session.start('7',defaults);await until(()=>session.hostStreaming);media.onReady();assert.equal(session.state,'streaming');
        const pending=session.endHostGame(),check=failed?assert.rejects(pending,/Synthetic host refused/):pending;
        await until(()=>session.endTransportLost);assert.equal(session.isEndingHostGame(),true);assert.equal(session.state,'streaming');
        await assert.rejects(session.endHostGame(),/already/);assert.equal(stops,failed?1:2);
        socket.send(JSON.stringify({version:1,type:'host-session-status',state:failed?'failed':'stopped',...(failed?{message:'Synthetic host refused'}:{})}));
        await check;assert.equal(session.state,'idle');assert.equal(session.isPending(),false);assert.equal(client.hostStop,null);
      }
      assert.deepEqual(errors,['Synthetic host refused']);assert.equal(stops,2);assert.equal(starts,2);assert.equal(client.ready,true);
    }finally{
      session?.dispose();client?.close();ws.clients.forEach(peer=>peer.terminate());
      await new Promise(resolve=>ws.close(resolve));await new Promise(resolve=>server.close(resolve));
    }
  });
