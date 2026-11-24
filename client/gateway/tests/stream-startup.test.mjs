import test from 'node:test';
import assert from 'node:assert/strict';
import {StreamStartup} from '../ui/stream-startup.mjs';

class Node {
  constructor(id){this.id=id;this.hidden=false;this.textContent='';this.focused=0;this.listeners=new Map();}
  focus(){this.focused++;if(this.ownerDocument)this.ownerDocument.activeElement=this;}
  addEventListener(type,handler){this.listeners.set(type,handler);}
  removeEventListener(type){this.listeners.delete(type);}
}
class Document {
  constructor(){
    this.nodes=new Map(['streamStartupPanel','streamStartupMessage','streamStartupCancel'].map(id=>[id,new Node(id)]));
    this.body={classList:{values:new Set(),add(v){this.values.add(v);},remove(v){this.values.delete(v);},contains(v){return this.values.has(v);}}};
    for(const node of this.nodes.values())node.ownerDocument=this;
    this.listeners=new Map();this.activeElement=null;
  }
  getElementById(id){return this.nodes.get(id)??null;}
  addEventListener(type,handler){this.listeners.set(type,handler);}
  removeEventListener(type){this.listeners.delete(type);}
}
const i18n={text:value=>({'Checking PC...':'Verificando PC…','Starting the game on the PC...':'Iniciando o jogo no PC…',
  'Starting video and audio...':'Iniciando vídeo e áudio…'}[value]??value)};

test('startup shows the canonical panel, focuses Cancel and translates stages',()=>{
  const document=new Document();
  const startup=new StreamStartup({document,i18n});
  const previous=new Node('previous');document.activeElement=previous;
  assert.equal(startup.active(),false);
  startup.begin();startup.stage('Checking PC...');
  assert.equal(startup.active(),true);
  assert.equal(document.getElementById('streamStartupPanel').hidden,false);
  assert.equal(document.getElementById('streamStartupCancel').focused,1);
  assert.equal(document.getElementById('streamStartupMessage').textContent,'Verificando PC…');
  assert.equal(document.body.classList.contains('stream-starting'),true);
  startup.stage('Starting video and audio...');
  assert.equal(document.getElementById('streamStartupMessage').textContent,'Iniciando vídeo e áudio…');
  startup.finish();
  assert.equal(startup.active(),false);
  assert.equal(document.getElementById('streamStartupPanel').hidden,true);
  assert.equal(document.body.classList.contains('stream-starting'),false);
  assert.equal(previous.focused,1,'focus returns to the previous control');
});

test('Cancel and remote Back cancel once while the panel is active',()=>{
  const document=new Document();let cancels=0;
  const startup=new StreamStartup({document,onCancel:()=>cancels++});
  startup.begin();
  const keydown=document.listeners.get('keydown');
  assert.equal(typeof keydown,'function');
  let prevented=0,stopped=0;
  const event={key:'Escape',preventDefault:()=>prevented++,stopImmediatePropagation:()=>stopped++};
  keydown(event);keydown(event);
  assert.equal(cancels,1,'repeated key events do not cancel twice');
  assert.equal(prevented,1);assert.equal(stopped,1);
  assert.equal(startup.active(),false);
  document.getElementById('streamStartupCancel').listeners.get('click')();
  assert.equal(cancels,1,'Cancel after finish is inert');
});

test('failure keeps the panel open with localized advice and Cancel remains able to leave',()=>{
  const document=new Document();let cancels=0;
  const startup=new StreamStartup({document,onCancel:()=>cancels++});
  startup.begin();
  startup.failure('Stream startup timed out.');
  assert.equal(startup.active(),true);
  assert.equal(document.getElementById('streamStartupPanel').hidden,false);
  assert.match(document.getElementById('streamStartupMessage').textContent,/did not respond in time/);
  assert.equal(document.getElementById('streamStartupCancel').focused,2);
  document.getElementById('streamStartupCancel').listeners.get('click')();
  assert.equal(cancels,1);
  assert.equal(startup.active(),false);
});

test('finish without restore does not focus the hidden Play button during gameplay',()=>{
  const document=new Document();const previous=new Node('previous');document.activeElement=previous;
  const startup=new StreamStartup({document});
  startup.begin();startup.finish(false);
  assert.equal(previous.focused,0);
  assert.equal(document.getElementById('streamStartupPanel').hidden,true);
});

test('begin is idempotent and finish before begin is inert',()=>{
  const document=new Document();let cancels=0;
  const startup=new StreamStartup({document,onCancel:()=>cancels++});
  startup.finish();
  assert.equal(startup.active(),false);
  startup.begin();startup.begin();
  assert.equal(document.getElementById('streamStartupCancel').focused,1);
  document.getElementById('streamStartupCancel').listeners.get('click')();
  assert.equal(cancels,1);
});
test('recovery uses the existing panel and a compact message in English, Portuguese and Spanish',()=>{
  for(const [locale,message] of [['en','Reconnecting to the game…'],['pt-BR','Reconectando ao jogo…'],['es','Reconectando al juego…']]){
    const document=new Document(),startup=new StreamStartup({document,i18n:{locale:()=>locale,text:value=>value}});
    startup.begin();startup.reconnecting();assert.equal(document.getElementById('streamStartupMessage').textContent,message);
    assert.equal(document.getElementById('streamStartupPanel').hidden,false);startup.finish();
  }
});
