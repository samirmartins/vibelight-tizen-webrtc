import test from 'node:test';
import assert from 'node:assert/strict';
import {endpoint,TrustStore} from '../src/trust-store.mjs';
import {lanWebSocketUrl} from '../src/native-websocket.mjs';
import {HostsScreen} from '../ui/hosts-screen.mjs';
import {NativeGatewayDiscovery} from '../src/lan-discovery.mjs';
import {discoveryHosts} from '../src/discovery-controller.mjs';

test('IPv6 authorities preserve their chosen port and store an unbracketed normalized host',()=>{
  const screen=new HostsScreen({preferences:{load:()=>({ipAddressFieldMode:false})}});
  for(const [input,host,port] of [['[FD12:3456::10]:8123','fd12:3456::10',8123],['[::1]','::1',8000],
    ['fd12:3456::10','fd12:3456::10',8000],['pc.local:8123','pc.local',8123],['192.168.1.10:65535','192.168.1.10',65535]]){
    assert.deepEqual(screen.parseAddress(input),{host,port});
    const value=lanWebSocketUrl(host,port);assert.equal(value,`ws://${host.includes(':')?'['+host+']':host}:${port}/`);
  }
  for(const input of ['[::1]:0','[::1]:65536','[::1]:','[::1]extra','[1::2::3]:8123',
    'pc.local:','pc.local:1e3','pc.local:+80','[fe80::1%25eth0]:8123','ws://[::1]:8123','[::1]:8123/path'])
    assert.equal(screen.parseAddress(input),null,input);
  let raw=null;const store=new TrustStore({getItem:()=>raw,setItem:(_,value)=>{raw=value;}});
  store.save({...endpoint('[FD12:3456::10]',8123),fingerprint:'a'.repeat(64),deviceId:'b'.repeat(32),token:'c'.repeat(64)});
  assert.equal(store.read()[0].host,'fd12:3456::10');assert.equal(store.read()[0].port,8123);
});

test('IPv6 LAN policy accepts local ranges and mapped private IPv4 without admitting public or ambiguous literals',()=>{
  for(const host of ['::1','fd12:3456::10','fc00::1234','fe80::1','::ffff:192.168.1.10','::ffff:c0a8:10a'])
    assert.doesNotThrow(()=>lanWebSocketUrl(host,8123),host);
  for(const host of ['::','ff02::1','2001:4860:4860::8888','::ffff:8.8.8.8','::ffff:0.0.0.0',
    'fd12::1::2','[::1]@pc','::1%2','::192.168.1.10','010.1.2.3','0x7f000001','pc.123'])
    assert.throws(()=>lanWebSocketUrl(host,8123),host);
});

test('discovery probes explicit ports with bounded concurrency, preserves results and deduplicates by host and port',async()=>{
  const probes=[];let active=0,peak=0;
  const scanner=new NativeGatewayDiscovery(()=>({
    async request(type,target){probes.push(target);peak=Math.max(peak,++active);await Promise.resolve();active--;
      if(target.host==='192.168.1.1')return {fingerprint:'a'.repeat(64)};throw Error('No gateway');},close(){}
  }));
  const found=await scanner.request('discover',{ip:'192.168.1.2',mask:'255.255.255.248',nonce:'d'.repeat(32),ports:[8000,8123,8123]});
  assert.equal(peak<=16,true);assert.equal(probes.length,10);
  assert.deepEqual(found.hosts.map(({host,port})=>({host,port})),[{host:'192.168.1.1',port:8000},{host:'192.168.1.1',port:8123}]);
  assert.deepEqual(discoveryHosts({...found,hosts:[...found.hosts,...found.hosts]}),found.hosts);
  const v6={host:'fd12::10',port:8123,name:'Local PC'};
  assert.deepEqual(discoveryHosts({hosts:[v6]}),[v6]);
  for(const ports of [[],[0],[65536],['8123'],Array.from({length:18},(_,i)=>8000+i)])
    await assert.rejects(scanner.request('discover',{ip:'192.168.1.2',mask:'255.255.255.248',nonce:'d'.repeat(32),ports}));
});
