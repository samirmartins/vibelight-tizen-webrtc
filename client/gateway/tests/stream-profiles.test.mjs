// Streaming profiles: the model and the editor must behave exactly like WASM 4.0.7
// (platform/stream-profiles.js and the StreamProfileEditor part of stream-profile-menu.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createStreamProfiles} from '../src/stream-profiles.mjs';
import {createProfileEditor,describeProfile,EDITOR_ROWS} from '../src/stream-profile-editor.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';
const KEY='vibelight.stream-profiles.v1';
// Objects built inside the WASM sandbox have another Object.prototype; compare their plain data.
const plain=value=>value===undefined?value:JSON.parse(JSON.stringify(value));

function storageOf(initial,{failWrites=false}={}){
  const data=new Map(initial===undefined?[]:[[KEY,initial]]);
  return {data,getItem:key=>data.has(key)?data.get(key):null,
    setItem(key,value){if(failWrites)throw new Error('full');data.set(key,String(value));}};
}
function wasmProfiles(storage){
  return reference.current.load('platform/stream-profiles.js',{localStorage:storage},['StreamProfiles']).StreamProfiles;
}
function wasmEditor(){
  return reference.current.loadAll(['platform/stream-profiles.js','platform/stream-profile-menu.js'],
    {localStorage:storageOf(),document:undefined},['StreamProfileEditor']).StreamProfileEditor;
}
// Small seeded generator so a failing case can be replayed.
function random(seed){let state=seed>>>0;return ()=>{state=(state*1664525+1013904223)>>>0;return state/4294967296;};}
const pick=(next,list)=>list[Math.floor(next()*list.length)];
const uids=['pc-a','pc-b','__proto__','constructor','','x'.repeat(129),'pc-c',7,null];
const apps=['1','2','42','0007','9999999999','10000000000',12,-1,'x',null,'1.5'];
const bitrates=[0.5,1,25,30.5,150,150.5,0,0.25,'30',NaN,Infinity,80];
function profileOf(next){
  const out={};
  if(next()<0.6)out.resolution=pick(next,['854:480','1280:720','1920:1080','2560:1440','3840:2160','640:360']);
  if(next()<0.5)out.frameRate=pick(next,['30','60','120',60]);
  if(next()<0.5)out.bitrate=pick(next,bitrates);
  if(next()<0.5)out.codec=pick(next,['H264','HEVC','AV1','VP9']);
  if(next()<0.4)out.hdr=pick(next,[true,false,'yes']);
  if(next()<0.4)out.audio=pick(next,['Stereo','51Surround','71Surround','Mono']);
  if(next()<0.05)out.extra=1;
  return out;
}
const settings={resolution:'1920:1080',frameRate:'60',bitrate:30,codec:'H264',hdr:false,audio:'Stereo'};

test('stored profiles are sanitized like the release, including corrupt and oversized data',{skip},()=>{
  const many={version:1,hosts:{}};
  for(let index=0;index<40;index++)many.hosts['pc-'+index]={host:{bitrate:10+index%5},games:{[String(index)]:{codec:'HEVC',hdr:true}}};
  const inputs=[undefined,'','not json','null','[]','{}','{"version":2,"hosts":{}}','{"version":1,"hosts":[]}',
    '{"version":1,"hosts":{"a":{"host":{"codec":"H264","hdr":true},"games":{"1":{"codec":"AV1"},"x":{"codec":"AV1"},"2":{}}}}}',
    '{"version":1,"hosts":{"__proto__":{"host":{"bitrate":5}},"b":{"host":{"bitrate":5,"extra":true}},"c":null,"d":{"host":{}}}}',
    JSON.stringify(many)];
  for(const input of inputs){
    const expected=wasmProfiles(storageOf(input)),actual=createStreamProfiles(storageOf(input));
    assert.deepEqual(plain(actual.get()),plain(expected.get()),String(input).slice(0,60));
    assert.deepEqual(plain(actual.count()),plain(expected.count()));
  }
});

test('random edits give the same results, stored text and resolved values as the release',{skip},()=>{
  for(const seed of [1,2,3,4,5,6,7,8]){
    const next=random(seed),aStorage=storageOf(),bStorage=storageOf();
    const wasm=wasmProfiles(aStorage),mine=createStreamProfiles(bStorage);
    for(let step=0;step<260;step++){
      const operation=pick(next,['setHost','setGame','setHost','setGame','clearHost','clearGame','forgetHost','clearAll','read']);
      const uid=pick(next,uids),appId=pick(next,apps),profile=profileOf(next);
      let expected,actual;
      if(operation==='setHost'){expected=wasm.setHost(uid,profile);actual=mine.setHost(uid,profile);}
      else if(operation==='setGame'){expected=wasm.setGame(uid,appId,profile);actual=mine.setGame(uid,appId,profile);}
      else if(operation==='clearHost'){expected=wasm.clearHost(uid);actual=mine.clearHost(uid);}
      else if(operation==='clearGame'){expected=wasm.clearGame(uid,appId);actual=mine.clearGame(uid,appId);}
      else if(operation==='forgetHost'){expected=wasm.forgetHost(uid);actual=mine.forgetHost(uid);}
      else if(operation==='clearAll'&&next()<0.1){expected=wasm.clearAll();actual=mine.clearAll();}
      else{expected=wasm.valid(profile);actual=mine.valid(profile);}
      assert.equal(actual,expected,`seed ${seed} step ${step} ${operation}`);
      assert.equal(bStorage.getItem(KEY),aStorage.getItem(KEY),`seed ${seed} step ${step} stored text`);
      assert.deepEqual(plain(mine.count()),plain(wasm.count()));
      assert.equal(mine.hasGame(uid,appId),wasm.hasGame(uid,appId));
      assert.deepEqual(plain(mine.resolve(uid,appId)),plain(wasm.resolve(uid,appId)),`seed ${seed} step ${step} resolve`);
      for(const limits of [undefined,{maxWidth:1920},{maxWidth:3840}])
        assert.deepEqual(plain(mine.effective(uid,appId,settings,limits)),plain(wasm.effective(uid,appId,settings,limits)),`seed ${seed} step ${step} effective`);
    }
  }
});

test('a failing write leaves the state unchanged and reports false, like the release',{skip},()=>{
  const wasm=wasmProfiles(storageOf(undefined,{failWrites:true})),mine=createStreamProfiles(storageOf(undefined,{failWrites:true}));
  assert.equal(mine.setHost('pc-a',{bitrate:5}),wasm.setHost('pc-a',{bitrate:5}));
  assert.deepEqual(plain(mine.get()),plain(wasm.get()));
  assert.deepEqual(plain([mine.FIELDS,mine.RESOLUTIONS,mine.FRAME_RATES,mine.CODECS,mine.AUDIO]),plain([wasm.FIELDS,wasm.RESOLUTIONS,wasm.FRAME_RATES,wasm.CODECS,wasm.AUDIO]));
});

test('the profile editor model follows every key press like the release',{skip},()=>{
  const wasm=wasmEditor(),limits=[{},{maxWidth:1920},{maxWidth:3840}];
  assert.deepEqual([...EDITOR_ROWS],plain(wasm.ROWS));
  for(const seed of [11,12,13,14,15,16]){
    const next=random(seed);
    for(const limit of limits){
      const profile=next()<0.5?{}:profileOf(next);
      const valid=wasmProfiles(storageOf()).valid(profile)?profile:{};
      let now=0;const clockA={now:()=>now},clockB={now:()=>now};
      const a=wasm.create({profile:valid,settings,limits:limit,now:clockA.now}),b=createProfileEditor({profile:valid,settings,limits:limit,now:clockB.now});
      for(let step=0;step<120;step++){
        const row=pick(next,[...wasm.ROWS,'bogus']),direction=pick(next,[-1,1,-3,0]);
        now+=pick(next,[0,50,300,500,900,1200]);
        assert.equal(b.adjust(row,direction),a.adjust(row,direction),`seed ${seed} step ${step}`);
        // The only WebRTC difference: 1440p reads "1440p (Experimental)".
        const release=plain(a.rows()).map(row=>({...row,...Object.fromEntries(['text','defaultText'].map(key=>[key,row[key]==='1440p'?'1440p (Experimental)':row[key]]))}));
        assert.deepEqual(plain(b.rows()),release,`rows ${seed}/${step}`);
        assert.deepEqual(plain(b.profile()),plain(a.profile()));
        assert.equal(b.problem(),a.problem());assert.equal(b.hint(),a.hint());assert.equal(b.changed(),a.changed());
      }
    }
  }
});

test('describe lists the fields a profile sets, translated token by token, like the release',{skip},()=>{
  const wasm=wasmEditor(),words=text=>'['+text+']';
  const effective={source:'game',fields:{resolution:'game',bitrate:'host',hdr:'game',audio:'host'},
    values:{resolution:'1280:720',bitrate:25,hdr:true,audio:'51Surround',codec:'HEVC',frameRate:'60'},notes:[]};
  assert.deepEqual(plain(describeProfile(effective,words)),plain(wasm.describe(effective,words)));
  assert.deepEqual(plain(describeProfile(effective)),plain(wasm.describe(effective)));
  assert.deepEqual(plain(describeProfile({fields:{hdr:'host'},values:{hdr:false}})),plain(wasm.describe({fields:{hdr:'host'},values:{hdr:false}})));
});

test('the profile editor marks 1440p experimental beside its value',()=>{
  const settings={resolution:'1920:1080',frameRate:'60',bitrate:30,codec:'H264',hdr:false,audio:'Stereo'};
  const editor=createProfileEditor({profile:{resolution:'2560:1440'},settings});
  assert.equal(editor.rows().find(row=>row.id==='resolution').text,'1440p (Experimental)');
  const other=createProfileEditor({profile:{resolution:'3840:2160'},settings:{...settings,resolution:'2560:1440'}});
  assert.equal(other.rows().find(row=>row.id==='resolution').text,'4K');
  assert.equal(other.rows().find(row=>row.id==='resolution').defaultText,'1440p (Experimental)');
});
