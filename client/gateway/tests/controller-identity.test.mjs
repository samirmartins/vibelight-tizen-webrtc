// Controller identity: detection, labels, player list and guide localization must match WASM 4.0.7.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createControllerIdentity,detect,labels} from '../src/controller-identity.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';

const IDS=[
  'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)','DualSense Wireless Controller','054c-0ce6-Wireless Controller',
  'PS5 Controller','DUALSHOCK 4 Wireless Controller','Sony Interactive Entertainment Wireless Controller',
  'Xbox 360 Controller (XInput STANDARD GAMEPAD)','045e-02fd-Xbox Wireless Controller','Microsoft X-Box One pad','USB Vid_045e&Pid_028e',
  'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)','057e-2009-Nintendo Switch Pro Controller','Joy-Con (L)',
  'Generic USB Gamepad','8bitdo Pro 2 Vendor: 2dc8 Product: 6006','','Wireless Controller 360',
  'Vendor: 045e Product: 0b13 DualSense','Vendor: 054c Product: 09cc Xbox look-alike',
];

// A tiny DOM: only what the module touches, so both implementations run against identical worlds.
class Node{
  constructor(tag){this.tagName=tag;this.id='';this.className='';this.children=[];this.attrs={};this.hidden=false;this.own='';}
  get textContent(){return this.children.length?this.children.map(child=>child.textContent).join(''):this.own;}
  set textContent(value){this.children=[];this.own=String(value);}
  appendChild(child){this.children.push(child);return child;}
  setAttribute(key,value){this.attrs[key]=String(value);}
  getAttribute(key){return key in this.attrs?this.attrs[key]:null;}
  walk(callback){callback(this);for(const child of this.children)child.walk(callback);}
}
function dom({hidden=false}={}){
  const root=new Node('body');
  const players=new Node('div');players.id='controllerPlayers';players.hidden=true;
  const list=new Node('ul');list.id='navGuideDialogText';
  for(const key of ['accept','back','face2','face3','lb','rb','lt','rt','select','start','guide','guide','guide']){
    const item=new Node('li'),span=new Node('span');span.setAttribute('data-gamepad',key);span.textContent='?';item.appendChild(span);list.appendChild(item);
  }
  const family=new Node('span');family.id='navGuideFamily';
  root.appendChild(players);root.appendChild(list);root.appendChild(family);
  const document={hidden,
    getElementById:id=>{let found=null;root.walk(node=>{if(!found&&node.id===id)found=node;});return found;},
    querySelectorAll:selector=>{
      assert.equal(selector,'#navGuideDialogText [data-gamepad]');
      const nodes=[];list.walk(node=>{if(node!==list&&node.getAttribute('data-gamepad')!==null)nodes.push(node);});return nodes;},
    createElement:tag=>new Node(tag),addEventListener(){},removeEventListener(){}};
  const snapshot=()=>{const out=[];root.walk(node=>out.push([node.tagName,node.id,node.className,node.hidden,node.attrs,node.own]));return out;};
  return {document,snapshot};
}
const pad=(index,id,connected=true)=>({index,id,connected});
const WORLDS=[
  [],[null,null],[pad(0,IDS[0])],[pad(1,IDS[0])],[null,pad(1,IDS[6])],[pad(0,IDS[6],false)],
  [pad(0,IDS[0]),pad(1,IDS[6])],[pad(2,IDS[10]),pad(0,IDS[13]),pad(1,IDS[1])],
  [pad(0,IDS[0]),pad(1,IDS[1]),pad(2,IDS[2]),pad(3,IDS[3]),pad(4,IDS[4])],
  [pad(0,IDS[14]),pad(3,IDS[7])],
];
const plain=value=>JSON.parse(JSON.stringify(value));

function pair({pads,hidden=false,inGame=false,text=null}){
  const a=dom({hidden}),b=dom({hidden});
  const mk=(world,scope)=>({navigator:{getGamepads:()=>pads},isInGame:inGame,
    MenuI18n:text?{text}:undefined,addEventListener(){},removeEventListener(){},...scope});
  const wasmGlobals={window:{addEventListener(){}},document:a.document,navigator:{getGamepads:()=>pads},MenuI18n:text?{text}:undefined,isInGame:inGame};
  const wasm=reference.current.load('platform/controller-identity.js',wasmGlobals,['ControllerIdentity']).ControllerIdentity;
  // The release refreshes the header line when the script loads; start() is the same moment here.
  const mine=createControllerIdentity({document:b.document,scope:mk(b,{})});mine.start();
  return {wasm,mine,a,b};
}

test('detection gives the release answer for every controller name and vendor form',{skip},()=>{
  const {wasm}=pair({pads:[]});
  for(const id of IDS)assert.equal(detect(id),wasm.detect(id),id);
  for(const id of [undefined,null,0,{}])assert.equal(detect(id),wasm.detect(id),String(id));
  assert.equal(detect(IDS[0]),'playstation','a PS5 pad is a PlayStation pad');
});

test('labels, family names, accept and back are the release ones',{skip},()=>{
  const {wasm,mine}=pair({pads:[]});
  for(const family of ['xbox','playstation','nintendo','unknown',undefined,'other']){
    assert.deepEqual(plain(labels(family)),plain(wasm.labels(family)),String(family));
    assert.deepEqual(plain(mine.labels(family)),plain(wasm.labels(family)),String(family));
    assert.equal(mine.familyName(family),wasm.familyName(family),String(family));
  }
  assert.equal(mine.acceptButton(0),wasm.acceptButton(0));assert.equal(mine.backButton(0),wasm.backButton(0));
});

test('players, families by pad index and the primary family follow the connected pads',{skip},()=>{
  for(const pads of WORLDS){
    const {wasm,mine}=pair({pads});
    assert.deepEqual(plain(mine.players()),plain(wasm.players()),JSON.stringify(pads));
    assert.equal(mine.primaryFamily(),wasm.primaryFamily(),JSON.stringify(pads));
    for(let index=0;index<6;index++)assert.equal(mine.familyAt(index),wasm.familyAt(index),JSON.stringify(pads)+' @'+index);
    for(const item of pads)if(item)assert.equal(mine.familyOf(item),wasm.familyOf(item));
  }
  assert.equal(pair({pads:[]}).mine.familyOf(null),'unknown');
});

test('the controller line in the header is shown, translated and hidden like the release',{skip},()=>{
  const text=value=>'«'+value+'»';
  for(const options of [{},{text},{hidden:true},{inGame:true}])for(const pads of WORLDS){
    const {wasm,mine,a,b}=pair({pads,...options});
    wasm.refreshPlayers();mine.refreshPlayers();
    assert.deepEqual(plain(b.snapshot()),plain(a.snapshot()),JSON.stringify({pads,...options}));
  }
});

test('the navigation guide is localized for the controller in use, with the in-game hint',{skip},()=>{
  const text=value=>'«'+value+'»';
  for(const options of [{},{text}])for(const pads of WORLDS)for(const index of [undefined,0,1,2]){
    const {wasm,mine,a,b}=pair({pads,...options});
    wasm.localizeGuide(index);mine.localizeGuide(index);
    assert.deepEqual(plain(b.snapshot()),plain(a.snapshot()),JSON.stringify({pads,index}));
    wasm.localizeGuide(index);mine.localizeGuide(index);
    assert.deepEqual(plain(b.snapshot()),plain(a.snapshot()),'second call '+JSON.stringify({pads,index}));
  }
  // The index remembered by setGuideIndex is used once.
  const {wasm,mine,a,b}=pair({pads:[pad(0,IDS[6]),pad(1,IDS[0])]});
  wasm.setGuideIndex(1);mine.setGuideIndex(1);wasm.localizeGuide();mine.localizeGuide();
  assert.deepEqual(plain(b.snapshot()),plain(a.snapshot()));
  wasm.localizeGuide();mine.localizeGuide();
  assert.deepEqual(plain(b.snapshot()),plain(a.snapshot()));
});
