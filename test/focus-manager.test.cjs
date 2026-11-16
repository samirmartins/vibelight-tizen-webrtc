'use strict';
// Dependency-free checks for the focus list ported from the canonical 4.0.4
// focus-manager. DOM rendering is covered by the Chromium stream-menu test.
const test=require('node:test'),assert=require('node:assert/strict');
const {FocusList}=require('../client/gateway/ui/focus-manager.mjs');

function item(name){
  const classes=new Set();
  return {name,classList:{add:value=>classes.add(value),remove:value=>classes.delete(value),
    toggle:(value,on)=>on?classes.add(value):classes.delete(value),has:value=>classes.has(value)}};
}

test('open keeps one hovered item and skips elements without classList',t=>{
  const a=item('a'),b=item('b'),broken={name:'broken'},list=new FocusList();
  assert.equal(list.open([a,broken,b],1),true);
  assert.equal(list.index(),1);
  assert.equal(b.classList.has('hovered'),true);
  assert.equal(a.classList.has('hovered'),false);
  assert.equal(list.current(),b);
  assert.equal(list.open([broken]),false,'a list without usable elements must not open');
  list.close();
});

test('move wraps in both directions without leaving the list',()=>{
  const items=[item('a'),item('b'),item('c')],list=new FocusList();
  list.open(items,0);
  assert.equal(list.move(1),true);assert.equal(list.index(),1);
  assert.equal(list.move(-1),true);assert.equal(list.index(),0);
  assert.equal(list.move(-1),true);assert.equal(list.index(),2);
  assert.equal(list.move(1),true);assert.equal(list.index(),0);
  assert.equal(list.move(0),false);
  list.close();
});

test('select validates bounds and close clears hover/blur state',()=>{
  const items=[item('a'),item('b')],blurred=[],list=new FocusList({blurElement:node=>blurred.push(node.name)});
  list.open(items,0);
  assert.equal(list.select(1),true);assert.equal(list.index(),1);
  assert.equal(list.select(2),false);assert.equal(list.select(-1),false);assert.equal(list.select(1.5),false);
  list.close();
  assert.deepEqual(blurred,['b']);
  assert.equal(items[1].classList.has('hovered'),false);
  assert.equal(list.index(),-1);
  assert.equal(list.current(),null);
});

test('reopening replaces the previous list and applies the requested start',()=>{
  const first=[item('a')],second=[item('x'),item('y')],list=new FocusList();
  list.open(first,0);list.open(second,1);
  assert.equal(list.index(),1);
  assert.equal(second[1].classList.has('hovered'),true);
  assert.equal(first[0].classList.has('hovered'),false);
  list.open(second,99);
  assert.equal(list.index(),0,'out-of-range start falls back to the first item');
  list.close();
});
