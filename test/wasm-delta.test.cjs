'use strict';
// Integrity of the WASM 4.0.4 -> 4.0.7 delta record used as the parity oracle.
// The record is checked against the 4.0.4 baseline always, and against the read-only reference
// repository when it is present (a missing repository is reported as a skip, never as a pass).
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const baseline=JSON.parse(fs.readFileSync(path.join(root,'provenance/wasm-baseline.json')));
const delta=JSON.parse(fs.readFileSync(path.join(root,'provenance/wasm-4.0.7-delta.json')));
const repository=process.env.VIBELIGHT_WASM_REPOSITORY||path.resolve(root,'../../vibelight-tizen');
const git=(...args)=>cp.execFileSync('git',['-c','safe.directory=*','-C',repository,...args],{maxBuffer:1<<26});
const present=fs.existsSync(path.join(repository,'.git'));

test('the record pins WASM v4.0.7 on top of the 4.0.4 baseline',()=>{
  assert.equal(delta.reference_tag,'v4.0.7');
  assert.match(delta.reference_commit,/^[0-9a-f]{40}$/);
  assert.equal(delta.base_tag,baseline.reference_tag);
  assert.equal(delta.base_commit,baseline.reference_commit);
});

test('every baseline file is classified and the statuses agree with the baseline hashes',()=>{
  const files=delta.files;
  for(const name of Object.keys(baseline.files))assert.ok(files[name],`${name} is not classified`);
  const counts={added:0,modified:0,removed:0,unchanged:0};
  for(const [name,row] of Object.entries(files)){
    counts[row.status]+=1;
    const old=baseline.files[name]?.sha256;
    if(row.status==='added'){assert.equal(old,undefined,name);assert.match(row.sha256,/^[0-9a-f]{64}$/,name);}
    else if(row.status==='removed'){assert.ok(old,name);assert.equal(row.sha256,undefined,name);}
    else if(row.status==='modified'){assert.ok(old,name);assert.notEqual(row.sha256,old,name);}
    else if(row.status==='unchanged'){assert.equal(row.sha256,old,name);}
    else assert.fail(`${name}: unknown status ${row.status}`);
  }
  assert.deepEqual(delta.counts,counts);
  assert.ok(counts.added>0&&counts.modified>0,'the 4.0.5-4.0.7 features must show up as added/modified files');
});

test('the recorded hashes match the pinned tag of the read-only reference repository',{skip:!present&&'WASM reference repository not available'},()=>{
  assert.equal(git('rev-parse',`${delta.reference_tag}^{commit}`).toString().trim(),delta.reference_commit);
  for(const [name,row] of Object.entries(delta.files)){
    if(row.status==='removed')continue;
    const blob=git('show',`${delta.reference_commit}:${name}`);
    assert.equal(crypto.createHash('sha256').update(blob).digest('hex'),row.sha256,name);
  }
});

test('every recorded port names a source that matches the pinned release and an existing destination',()=>{
  const ports=JSON.parse(fs.readFileSync(path.join(root,'provenance/wasm-4.0.7-ports.json')));
  assert.equal(ports.reference_commit,delta.reference_commit);
  assert.ok(ports.ports.length>0);
  for(const port of ports.ports){
    assert.equal(delta.files[port.source]?.sha256,port.source_sha256,port.source);
    assert.ok(fs.existsSync(path.join(root,port.destination)),port.destination);
    assert.ok(port.adaptation&&port.item,port.destination);
  }
});
