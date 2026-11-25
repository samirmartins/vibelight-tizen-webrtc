// Remote control: the key table, the keys the app registers and what each key does must match WASM 4.0.7.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {TV_KEY,REGISTERED_KEYS,registerTvKeys,remoteControllerHandler} from '../src/remote-keys.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';
const plain=value=>JSON.parse(JSON.stringify(value));

function wasmKeys(){
  const context=vm.createContext({console,document:{getElementById:()=>null,addEventListener(){}},tizen:{tvinputdevice:{registerKey(){}}}});
  vm.runInContext(reference.current.readRoot('res/platform.js')+';platformOnLoad({});this.table=tvKey;',context);
  return plain(context.table);
}

test('the key table is the release one',{skip},()=>{
  assert.deepEqual(plain(TV_KEY),wasmKeys());
});

test('the registered keys are the ones the release registers',{skip},()=>{
  const source=reference.current.read('platform/index.js');
  const block=source.slice(source.indexOf('function initSamsungKeys'),source.indexOf('function initSpecialKeys'));
  const active=block.split('\n').filter(line=>/^\s*'[A-Za-z0-9]+',/.test(line)).map(line=>line.trim().match(/'([A-Za-z0-9]+)'/)[1]);
  assert.deepEqual(REGISTERED_KEYS,active);
  const calls=[];
  registerTvKeys({tizen:{tvinputdevice:{registerKey:name=>calls.push(name)}}});
  assert.deepEqual(calls,active);
  assert.doesNotThrow(()=>registerTvKeys({}));
  assert.doesNotThrow(()=>registerTvKeys({tizen:{tvinputdevice:{registerKey(){throw new Error('no key');}}}}));
});

function world({inGame=false,editable=false,noAudio=false,cancelable=true}={}){
  const calls=[];
  const record=name=>()=>{calls.push(name);};
  const navigation=Object.fromEntries(['up','down','left','right','accept','back','press','switch'].map(name=>[name,record('nav.'+name)]));
  const audio=noAudio?undefined:{setVolumeUp:record('audio.up'),setVolumeDown:record('audio.down'),setMute:record('audio.mute')};
  const stream={stopStream:record('stopStream'),toggleStats:record('toggleStats')};
  const event=keyCode=>({keyCode,cancelable,preventDefault(){calls.push('preventDefault');}});
  return {calls,navigation,audio,stream,inGame,editable,event};
}

test('every key does what the release does, in menus and in a game',{skip},()=>{
  const codes=[...Object.values(TV_KEY),0,1,65,13,32,10009,403,405,447,448,449,427,428];
  for(const inGame of [false,true])for(const editable of [false,true])for(const noAudio of [false,true])for(const keyCode of codes){
    const a=world({inGame,editable,noAudio}),b=world({inGame,editable,noAudio});
    let error=null,mineError=null;
    const context=vm.createContext({console,document:{activeElement:editable?{tagName:'INPUT',type:'text'}:{tagName:'BUTTON'}},
      Navigation:a.navigation,tizen:{tvaudiocontrol:a.audio},isInGame:inGame,Module:a.stream,tvKey:undefined});
    vm.runInContext(reference.current.readRoot('res/platform.js')+';platformOnLoad({});'+reference.current.read('platform/remote_controller.js')+';this.h=remoteControllerHandler;',context);
    try{context.h(a.event(keyCode));}catch(e){error=e.message;}
    try{remoteControllerHandler(b.event(keyCode),{navigation:b.navigation,audio:b.audio,stream:b.stream,isInGame:()=>b.inGame,editable:()=>b.editable});}catch(e){mineError=e.message;}
    assert.deepEqual(b.calls,a.calls,JSON.stringify({keyCode,inGame,editable,noAudio}));
    assert.equal(Boolean(mineError),Boolean(error),JSON.stringify({keyCode,inGame,noAudio,error,mineError}));
  }
});
