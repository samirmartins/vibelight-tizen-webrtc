// Typed text: sanitizing, 32-byte blocks and failure reasons must match WASM 4.0.7.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createStreamText,MAX_CHARACTERS} from '../src/stream-text.mjs';
const require=createRequire(import.meta.url);
const reference=require('../../../test/wasm-reference.cjs');
const skip=reference.current.available()?false:'WASM reference repository not available';
const plain=value=>JSON.parse(JSON.stringify(value));

const samples=['','hello','  spaced  ','line\nbreak\ttab','\u0000\u0007x\u007f\u0085y','ação ñ ü','日本語のテキスト','emoji 😀 and 𠜎',
  'a'.repeat(32),'a'.repeat(33),'é'.repeat(16),'é'.repeat(17),'日'.repeat(10),'日'.repeat(11),'😀'.repeat(8),'😀'.repeat(9),
  '\ud83d','\udc00 low','mix 😀\ud83d','x'.repeat(256),'x'.repeat(257),'😀'.repeat(256),'😀'.repeat(257),null,undefined,42];

// A fake native text buffer: each send copies the block that was written and reports success or failure.
function native({failAt=null,missing=false}={}){
  const heap=new Int32Array(64),sentBlocks=[];let count=0;
  const buffer=heap.buffer;
  return {sentBlocks,
    textBuffer:()=>0,
    sendText:length=>{
      if(failAt!==null&&count++===failAt)return 1;
      sentBlocks.push([...new Uint8Array(buffer,0,length)]);return 0;
    },
    // The same fake native, seen from this client: one call per block of bytes.
    sendBlock:missing?undefined:block=>{
      if(failAt!==null&&count++===failAt)return 1;
      sentBlocks.push([...block]);return 0;
    },
    HEAP32:missing?null:heap};
}
function pair(options){
  const a=native(options),b=native(options);
  const wasm=reference.current.load('platform/stream-text.js',{
    isInGame:options?.inGame!==false,Uint8Array,
    Module:{_utf8TextBuffer:a.textBuffer,_sendUtf8Text:a.sendText,HEAP32:a.HEAP32}},['StreamText']).StreamText;
  const mine=createStreamText({isInGame:()=>options?.inGame!==false,sendBlock:b.sendBlock});
  return {wasm,mine,a,b};
}

test('limits, sanitizing and blocks of every sample match the release',{skip},()=>{
  const {wasm,mine}=pair();
  assert.equal(MAX_CHARACTERS,wasm.MAX_CHARACTERS);
  for(const sample of samples){
    assert.equal(mine.sanitize(sample),wasm.sanitize(sample),JSON.stringify(sample));
    assert.deepEqual(mine.blocks(sample),plain(wasm.blocks(sample)),JSON.stringify(sample));
    for(const block of mine.blocks(sample))assert.ok(block.length<=32,'a block never exceeds 32 bytes');
  }
});

test('blocks never split a character and decode back to the sanitized text',()=>{
  const mine=createStreamText({isInGame:()=>true,sendBlock:native().sendBlock});
  for(const sample of ['ação ñ ü','日本語のテキスト','emoji 😀 and 𠜎','😀'.repeat(9),'é'.repeat(17)]){
    const decoded=mine.blocks(sample).map(block=>new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(block))).join('');
    assert.equal(decoded,mine.sanitize(sample));
  }
});

test('sending writes each block to the native buffer and reports the same outcome as the release',{skip},()=>{
  for(const options of [{},{failAt:0},{failAt:1},{inGame:false},{missing:true}]){
    for(const sample of ['hello','日'.repeat(30),'😀'.repeat(20),'','x'.repeat(257)]){
      const {wasm,mine,a,b}=pair(options);
      const expected=plain(wasm.send(sample)),actual=mine.send(sample);
      assert.deepEqual(actual,expected,JSON.stringify([options,sample.slice(0,10)]));
      assert.deepEqual(b.sentBlocks,a.sentBlocks,JSON.stringify([options,sample.slice(0,10)]));
    }
  }
});
