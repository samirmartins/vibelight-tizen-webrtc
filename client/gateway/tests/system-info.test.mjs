import test from 'node:test';
import assert from 'node:assert/strict';
import {SystemInfo} from '../ui/system-info.mjs';

function fixture(info={},capabilities={},product={}){
  const button={innerText:'Loading system information...',listeners:{},addEventListener(type,handler){this.listeners[type]=handler;}};
  const document={getElementById:id=>id==='systemInfoBtn'?button:null};
  const scope={vibelightInfo:info,tizen:{systeminfo:{getCapability:name=>capabilities[name]}},webapis:{productinfo:product}};
  return {button,document,scope,module:new SystemInfo({document,scope})};
}

test('the package and the TV fill the six lines of the release layout',()=>{
  const f=fixture({name:'VibeLight WebRTC',version:'0.1.0',build:'abcdef1234567890',variant:'Normal'},
    {'http://tizen.org/feature/platform.version':'8.0'},
    {getModel:()=>'Series',getRealModel:()=>'Neo QLED',getModelCode:()=>'Group'});
  assert.equal(f.module.text(),'App Version: VibeLight WebRTC v0.1.0 · Normal\nBuild: abcdef123456\nPlatform Version: Tizen 8.0\nTV Model Series: Series\nTV Model Name: Neo QLED\nTV Model Group: Group');
  assert.equal(f.module.mount(),f.module);
  assert.equal(f.button.innerText,f.module.text(),'mount refreshes the visible button');
  assert.equal(f.module.refresh(),f.module.text());
});

test('missing information shows Unknown, and a build that is not a commit shows Unavailable',()=>{
  const f=fixture({version:'0.1.0',build:'local',variant:'ForceGM'},{},{getModel(){throw new Error('no API');}});
  assert.equal(f.module.text(),'App Version: VibeLight WebRTC v0.1.0 · ForceGM\nBuild: Unavailable\nPlatform Version: Tizen Unknown\nTV Model Series: Unknown\nTV Model Name: Unknown\nTV Model Group: Unknown');
  const bare=fixture();
  assert.equal(bare.module.info().variant,'variant unavailable');
});
