// Panel limits: the widest resolution a TV can show must match the release for every kind of panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {panelLimits} from '../src/panel-limits.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';

const PANELS=[
  {name:'8K',info:{isUdPanelSupported:()=>true,is8KPanelSupported:()=>true},screen:{width:3840,height:2160}},
  {name:'4K',info:{isUdPanelSupported:()=>true,is8KPanelSupported:()=>false},screen:{width:1920,height:1080}},
  {name:'4K without the 8K call',info:{isUdPanelSupported:()=>true},screen:{width:1920,height:1080}},
  {name:'1440p',info:{isUdPanelSupported:()=>false},screen:{width:2560,height:1440}},
  {name:'1440p tall only',info:{isUdPanelSupported:()=>false},screen:{width:1920,height:1440}},
  {name:'1080p',info:{isUdPanelSupported:()=>false},screen:{width:1920,height:1080}},
  {name:'no UD call',info:{},screen:{width:1280,height:720}},
];

test('the widest supported resolution is the release one for every panel',{skip},()=>{
  const head=reference.current.read('platform/index.js').split('\n').slice(0,28).join('\n');
  for(const panel of PANELS){
    const context=vm.createContext({console,tizen:{application:{getAppInfo:()=>({})},systeminfo:{getCapability:()=>'9.0'}},
      webapis:{productinfo:{getModel:()=>'m',getRealModel:()=>'m',getModelCode:()=>'m',...panel.info}},window:{screen:panel.screen}});
    vm.runInContext(head+';this.out={w:maxSupportedWidth,h:maxSupportedHeight};',context);
    const mine=panelLimits({webapis:{productinfo:panel.info},screen:panel.screen});
    assert.deepEqual([mine.maxWidth,mine.maxHeight],[context.out.w,context.out.h],panel.name);
  }
});

test('without the Samsung product API nothing is limited',()=>{
  assert.equal(panelLimits({}).maxWidth,null);
  assert.equal(panelLimits({webapis:{}}).maxWidth,null);
});
