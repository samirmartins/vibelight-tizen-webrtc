// The Wake packet also goes to the TV's own subnet broadcast, as WASM 4.0.7 sends it (getWakeBroadcastAddress).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {wakeBroadcastAddress,wakeSender,wakeTransport} from '../src/wake-broadcast.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';

function wasmBroadcast(ip,mask){
  const context=vm.createContext({console,document:{getElementById:()=>null},webapis:{network:{getIp:()=>ip,getSubnetMask:()=>mask}}});
  vm.runInContext(reference.current.read('platform/menu-tools.js')+';this.result=getWakeBroadcastAddress();',context);
  return context.result;
}
const cases=[['192.168.3.167','255.255.255.0'],['10.0.0.5','255.255.0.0'],['172.16.4.9','255.255.252.0'],['192.168.1.20','255.255.255.255'],
  ['192.168.1.20','255.0.255.0'],['192.168.1.20','0.0.0.0'],['0.0.0.0','255.255.255.0'],['192.168.1.20','255.255.255.254'],
  ['192.168.1.20','255.255.255.252'],['not an ip','255.255.255.0'],['192.168.1.300','255.255.255.0'],['192.168.1.20',undefined],[undefined,undefined]];

test('the subnet broadcast is the release one for every address and mask',{skip},()=>{
  for(const [ip,mask] of cases)assert.equal(wakeBroadcastAddress(ip,mask),wasmBroadcast(ip,mask),`${ip} ${mask}`);
});

test('a PC with an ordinary /24 network gets the .255 address',()=>{
  assert.equal(wakeBroadcastAddress('192.168.3.167','255.255.255.0'),'192.168.3.255');
});

test('the sender reads the TV network and passes the broadcast; without a network the global one is used',async()=>{
  const calls=[];
  const send=wakeSender((mac,broadcast)=>{calls.push([mac,broadcast]);return Promise.resolve('sent');},async()=>({ip:'192.168.3.167',mask:'255.255.255.0'}));
  assert.equal(await send('aa:bb:cc:dd:ee:ff'),'sent');
  const lonely=wakeSender((mac,broadcast)=>{calls.push([mac,broadcast]);return Promise.resolve('sent');},async()=>{throw new Error('no network API');});
  assert.equal(await lonely('aa:bb:cc:dd:ee:ff'),'sent');
  assert.deepEqual(calls,[['aa:bb:cc:dd:ee:ff','192.168.3.255'],['aa:bb:cc:dd:ee:ff','']]);
});

test('the transport exists only where the helper is packaged, and it sends the TV broadcast',async()=>{
  assert.equal(wakeTransport({},async()=>({ip:'192.168.3.167',mask:'255.255.255.0'})),null);
  const calls=[];
  const scope={vibelightWake:(mac,broadcast)=>{calls.push([mac,broadcast]);return Promise.resolve('sent');}};
  const transport=wakeTransport(scope,async received=>{assert.equal(received,scope);return {ip:'10.0.1.7',mask:'255.255.255.0'};});
  await transport.wake('aa:bb:cc:dd:ee:ff');
  assert.deepEqual(calls,[['aa:bb:cc:dd:ee:ff','10.0.1.255']]);
});
