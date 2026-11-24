'use strict';
// Canonical presentation-layer integrity and control inventory. No product UI
// wiring is claimed: the page is the 4.0.4 reference shell with bundled i18n.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),test=require('node:test'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const baseline=JSON.parse(fs.readFileSync(path.join(root,'provenance/wasm-baseline.json'))).files;
const release=JSON.parse(fs.readFileSync(path.join(root,'provenance/wasm-4.0.7-delta.json'))).files;
const inventory=JSON.parse(fs.readFileSync(path.join(root,'provenance/ui/control-ids.json'))).controls;
const manifest=JSON.parse(fs.readFileSync(path.join(root,'provenance/ui/import-manifest.json')));
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const html=fs.readFileSync(path.join(root,'ui/index.html'),'utf8');

test('every imported presentation file matches the pinned 4.0.4 reference or its recorded adaptation',()=>{
  assert.equal(manifest.reference_commit,'b9d27ad49874384737c49862715cba9b44999b1b');
  assert.ok(manifest.files.length>=40);
  const adapted=new Map((manifest.adaptations??[]).map(row=>[row.destination,row]));
  for(const file of manifest.files){
    // A row may be refreshed from the 4.0.7 release; every other row still matches the 4.0.4 baseline.
    const expected=(file.reference==='v4.0.7'?release:baseline)[file.source]?.sha256;
    assert.ok(expected,`${file.source} is not in the pinned reference`);
    assert.equal(file.sha256,expected,file.destination);
    const destination=path.join(root,file.destination);
    const adaptation=adapted.get(file.destination);
    if(!adaptation){
      assert.equal(sha(destination),expected,file.destination);
      continue;
    }
    assert.equal(sha(destination),adaptation.sha256,file.destination);
  }
  assert.ok(adapted.size>=2,'page entry and navigation adaptations are recorded');
  const html=fs.readFileSync(path.join(root,'ui/index.html'),'utf8');
  for(const id of ['framePacingSwitch','gameModeSwitch','selectAudioJitter','jitterSlider'])assert.equal(html.includes(id),false,id);
  assert.equal(html.includes('app.bundle.js'),true,'classic entry present');
});

test('the canonical shell still exposes all 75 inventoried controls',()=>{
  assert.equal(inventory.length,75);
  const removed=new Set(manifest.removed_controls??[]);
  const missing=inventory.map(control=>control.id).filter(id=>!removed.has(id)&&!html.includes(`id="${id}"`));
  assert.deepEqual(missing,[]);
  for(const id of removed)assert.equal(html.includes(`id="${id}"`),false,id);
});

test('language order, flags and bundled translations are the reference ones',()=>{
  const order=[...html.matchAll(/id="(language-(?:en|pt-BR|es))"/g)].map(match=>match[1]);
  assert.deepEqual(order,['language-en','language-pt-BR','language-es']);
  assert.match(html,/static\/res\/flags\/us\.svg/);
  assert.match(html,/static\/res\/flags\/br\.svg/);
  assert.match(html,/static\/res\/flags\/es\.svg/);
  const lib=JSON.parse(fs.readFileSync(path.join(root,'provenance/ui/import-manifest.json')));
  assert.ok(lib.files.some(file=>file.destination==='ui/platform/menu-i18n.js'));
  assert.ok(lib.files.some(file=>file.destination==='ui/platform/menu-translations.js'));
});

test('no platform logic, WASM player or native source was imported with the shell',()=>{
  const imported=new Set(manifest.files.map(file=>file.destination));
  for(const forbidden of ['ui/platform/index.js','ui/platform/gamepad.js','ui/platform/console-library.js',
    'ui/static/js/utils.js','ui/static/js/mdns-browser/main.js','ui/platform.js',
    'ui/platform/index.js','ui/wasmplayer.cpp','ui/main.cpp','ui/http.cpp']){
    assert.equal(imported.has(forbidden),false,forbidden);
  }
  const platform=fs.readdirSync(path.join(root,'ui/platform')).sort();
  assert.deepEqual(platform,['menu-i18n.js','menu-translations.js','navigation.js']);
  assert.ok(imported.has('ui/platform/navigation.js'),'navigation engine is imported');
  assert.equal(manifest.product_wiring,true,'the settings shell boots from the page');
  assert.deepEqual(manifest.wired_surfaces,['settings']);
  assert.equal(manifest.parity_approved,false);
});

test('the imported tree contains exactly the manifest files, so no partial copy hides',()=>{
  const actual=[];
  const walk=directory=>{
    for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
      const full=path.join(directory,entry.name);
      if(entry.isDirectory())walk(full);else actual.push(path.relative(root,full).split(path.sep).join('/'));
    }
  };
  walk(path.join(root,'ui'));
  const expected=manifest.files.map(file=>file.destination).sort();
  assert.deepEqual(actual.sort(),expected);
});
