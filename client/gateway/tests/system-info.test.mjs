import test from 'node:test';
import assert from 'node:assert/strict';
import {SystemInfo} from '../ui/system-info.mjs';

function fixture(info={},capabilities={}){
  const button={textContent:'Loading system information...',listeners:{},addEventListener(type,handler){this.listeners[type]=handler;}};
  const document={getElementById:id=>id==='systemInfoBtn'?button:null};
  const scope={vibelightInfo:info,tizen:{systeminfo:{getCapability:name=>capabilities[name]}}};
  return {button,document,scope,module:new SystemInfo({document,scope})};
}

test('packaged version, build and variant replace the placeholders',()=>{
  const f=fixture({version:'0.1.0',build:'abcdef123456',variant:'Normal',model:'Neo QLED'},
    {'http://tizen.org/feature/platform.version':'8.0'});
  assert.equal(f.module.text(),'VibeLight 0.1.0 · Normal · Neo QLED · build abcdef123456');
  assert.equal(f.module.mount(),f.module);
  assert.equal(f.button.textContent,f.module.text(),'mount refreshes the visible button');
  assert.equal(f.module.refresh(),f.module.text());
});

test('missing package metadata falls back to Tizen capabilities and Unavailable',()=>{
  const f=fixture({}, {'http://tizen.org/feature/platform.version':'7.0',
    'http://tizen.org/system/model_name':'2024 TV'});
  assert.equal(f.module.info().version,'7.0');
  assert.equal(f.module.info().model,'2024 TV');
  assert.equal(f.module.info().build,'Unavailable');
  assert.equal(f.module.info().variant,'Unavailable');
});
