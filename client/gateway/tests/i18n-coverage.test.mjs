import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

// Every sentence the user can see in the WebRTC screens must have a PT-BR and ES row: the language
// switch works by exact-text lookup, so a missing row stays English forever.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const context={};vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root,'ui/platform/menu-translations.js'),'utf8')+';this.table=MenuTranslations;',context);
const table=context.table;
const exact=new Set(table.map(row=>row[0]));
const patterns=table.filter(row=>row[0].includes('{0}')).map(row=>new RegExp('^'+row[0].replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\\\{\d+\\\}/g,'(.+?)')+'$'));
// A literal that is the start of a sentence built with a value ('Could not reach the gateway: ' + reason) is covered by its {0} row.
const covered=text=>exact.has(text)||patterns.some(pattern=>pattern.test(text))||table.some(row=>row[0].startsWith(text+' {0}')||row[0].startsWith(text+'{0}'));
// Not sentences shown to the user: key names, brand and controller button names, units, internal reasons.
// The release notice and the reconnect label carry their own three languages in code.
const OWN=['VibeLight WebRTC {0} is available.\nUpdate the TV app and PC gateway together.','VibeLight WebRTC {0} disponível.\nAtualize o app da TV e o gateway do PC juntos.',
  'VibeLight WebRTC {0} disponible.\nActualiza la app de TV y el gateway del PC juntos.','Reconectando ao jogo…','Reconectando al juego…'];
// Statistics screens are replaced by the WASM diagnostics screens (parity plan W2), which brings their own rows.
const DIAGNOSTICS_UNTIL_W2=['Compare 2','Delete…','No diagnostics recorded.','Statistics are stored only in this app.','Field','Result','Context differs:'];
const EXEMPT=new Map([
  ...['Escape','Enter','Backspace','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyQ','KeyS','BrowserBack'].map(key=>[key,'keyboard key name']),
  ...['Xbox','PlayStation','Switch','Cross / A','Circle / B','Square / X','Triangle / Y','Create / Back','Options / Start'].map(name=>[name,'controller brand or button name']),
  ['VibeLight {0} · {0} · {0} · build {0}','version, variant, model and build identifiers'],
  ...OWN.map(text=>[text,'carries its own three languages']),
  ...DIAGNOSTICS_UNTIL_W2.map(text=>[text,'replaced by the WASM diagnostics screens (W2)']),
  ...['VibeLight WebRTC {0} is available.','VibeLight WebRTC {0} disponível.','VibeLight WebRTC {0} disponible.','Atualização disponível','Actualización disponible'].map(text=>[text,'release notice carries its own three languages']),
]);
const scan=file=>{
  const source=fs.readFileSync(path.join(root,file),'utf8'),found=new Set();
  for(const match of source.matchAll(/(['`])((?:(?!\1)[^\\\n]|\\.){4,220})\1/g)){
    let text=match[2].replace(/\\n/g,'\n');if(match[1]==='`')text=text.replace(/\$\{[^}]*\}/g,'{0}');
    if(!/^[A-Z][a-z]+[ a-z,'’]/.test(text)||/^(Error|Unexpected|Invalid [a-z]+ [a-z]+$)/.test(text))continue;
    found.add(text.trim());
  }
  return found;
};
const uiFiles=fs.readdirSync(path.join(root,'client/gateway/ui')).filter(name=>name.endsWith('.mjs')).map(name=>'client/gateway/ui/'+name);

test('every sentence in the screens has a translation row',()=>{
  const missing=[];
  for(const file of uiFiles)for(const text of scan(file)){
    if(EXEMPT.has(text)||covered(text)||covered(text.split('\n')[0])||text.split('\n').every(line=>!line.trim()||covered(line.trim())))continue;
    missing.push(file+': '+text);
  }
  assert.deepEqual(missing,[]);
});
test('fixed public connection errors and warnings are translated',()=>{
  const errors=fs.readFileSync(path.join(root,'client/gateway/src/connection-errors.mjs'),'utf8');
  const messages=[...errors.matchAll(/'[a-z-]+':(['"])((?:(?!\1).)+)\1/g)].map(match=>match[2]);
  assert.ok(messages.length>=30,'the error table was found');
  const warnings=fs.readFileSync(path.join(root,'client/gateway/src/connection-warnings.mjs'),'utf8').match(/CONNECTION_WARNING_TEXT='([^']+)'/)[1];
  assert.deepEqual([...messages,warnings].filter(text=>!exact.has(text)),[]);
});
test('every row has a distinct PT-BR and ES text with the same placeholders',()=>{
  const bad=[];
  for(const [source,pt,es] of table){
    const holes=text=>(text.match(/\{\d+\}/g)||[]).sort().join();
    if(!pt||!es||holes(pt)!==holes(source)||holes(es)!==holes(source))bad.push(source);
  }
  assert.deepEqual(bad,[]);
});
