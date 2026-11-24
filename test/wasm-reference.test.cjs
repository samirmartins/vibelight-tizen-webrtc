'use strict';
// The parity oracle must read a pinned commit of the reference repository, never its working tree.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const test=require('node:test'),assert=require('node:assert/strict');
const reference=require('./wasm-reference.cjs');
const git=(cwd,...args)=>cp.execFileSync('git',['-c','safe.directory=*','-c','user.name=t','-c','user.email=t@example.invalid','-C',cwd,...args]).toString().trim();

function fixture(){
  const repository=fs.mkdtempSync(path.join(os.tmpdir(),'wasm-oracle-'));
  git(repository,'init','-q');
  fs.mkdirSync(path.join(repository,'wasm/platform'),{recursive:true});
  const file=path.join(repository,'wasm/platform/x.js');
  fs.writeFileSync(file,'var X=1;');
  git(repository,'add','.');git(repository,'commit','-q','-m','pinned');
  const commit=git(repository,'rev-parse','HEAD');
  fs.writeFileSync(file,'var X=2;');
  return {repository,commit};
}

test('read and load return the pinned commit even when the working tree has moved on',()=>{
  const {repository,commit}=fixture();
  try{
    const oracle=reference.create({repository,commit});
    assert.equal(oracle.available(),true);
    assert.equal(oracle.read('platform/x.js'),'var X=1;');
    assert.equal(oracle.load('platform/x.js',{},['X']).X,1);
  }finally{fs.rmSync(repository,{recursive:true,force:true});}
});

test('an absent repository or unknown commit is unavailable so tests skip instead of passing',()=>{
  assert.equal(reference.create({repository:'/nonexistent/wasm',commit:'0'.repeat(40)}).available(),false);
  const {repository}=fixture();
  try{assert.equal(reference.create({repository,commit:'0'.repeat(40)}).available(),false);}
  finally{fs.rmSync(repository,{recursive:true,force:true});}
});

test('the default instances are the pinned 4.0.7 delta and its 4.0.4 baseline',()=>{
  const delta=require('../provenance/wasm-4.0.7-delta.json');
  assert.equal(reference.current.commit,delta.reference_commit);
  assert.equal(reference.base.commit,delta.base_commit);
});

test('loadAll evaluates several files in one context so a later file sees the earlier ones',()=>{
  const {repository,commit}=fixture();
  try{
    fs.writeFileSync(path.join(repository,'wasm/platform/y.js'),'var Y=X+10;');
    git(repository,'add','.');git(repository,'commit','-q','-m','second');
    const second=git(repository,'rev-parse','HEAD');
    const oracle=reference.create({repository,commit:second});
    const loaded=oracle.loadAll(['platform/x.js','platform/y.js'],{},['X','Y']);
    assert.deepEqual([loaded.X,loaded.Y],[2,12],'Y sees X from the earlier file in the same context');
  }finally{fs.rmSync(repository,{recursive:true,force:true});}
});
