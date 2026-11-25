'use strict';
// The source verifier runs with the ordinary test suite, so a gateway or UI file changed without refreshing its
// recorded hash fails at once instead of at release time.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
test('recorded gateway provenance matches the source tree',()=>{
  const run=cp.spawnSync('python3',['-I',path.join(root,'tools/verify_gateway_import.py')],{cwd:root,encoding:'utf8'});
  assert.equal(run.status,0,(run.stdout+run.stderr).trim().split('\n').slice(-2).join(' | '));
  assert.match(run.stdout,/^PASS provenance:/m);
});
