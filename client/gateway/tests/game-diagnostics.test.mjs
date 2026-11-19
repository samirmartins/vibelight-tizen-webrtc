import test from 'node:test';
import assert from 'node:assert/strict';
import {GameDiagnostics,StatisticsView} from '../ui/statistics-view.mjs';
import {DiagnosticHistory} from '../src/diagnostic-history.mjs';

const storage=()=>{const map=new Map();return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k),map};};
const f=(value,unit='x')=>({value,unit,coverage:'session'});
const groups={Video:{decodedFps:f(60,'fps'),presentedFps:f(55,'fps'),receivedFps:f(60,'fps'),droppedFrames:f(3,'frames')},Network:{rttMs:f(4,'ms'),bitrateMbps:f(26,'Mbps'),lossPercent:f(0,'%')},Coverage:{durationMs:f(60000,'ms')}};
function fixture(){
  const toasts=[],data=storage();
  const sampler={start(){},stop(){return {groups,notes:[]};},snapshot(){return {groups,live:{decodedFps:60,presentedFps:55,receivedFps:60,bitrateMbps:26,rttMs:4,lossPercent:0}};},resetTransport(){}};
  const view={visible:false,isVisible(){return this.visible;},hide(){this.visible=false;},destroy(){this.hide();},show(){this.visible=true;},render(){}};
  const scope={vibelightInfo:{version:'0.1.0',build:'abcdef123456',variant:'Normal',model:'Neo QLED'},platformVer:'9.0'};
  const game=new GameDiagnostics({document:{},storage:data,clock:{now:()=>1000,setTimeout(){return 1;},clearTimeout(){}},scope,view,samplerFactory:()=>sampler,
    notify:message=>toasts.push(message)});
  game.bind({appId:'7',title:'Spider-Man 2',settings:{width:1920,height:1080,fps:60,codec:'h264',bitrateKbps:30000,audioChannels:2}});
  return {game,data,toasts,view};
}
test('opting in tells the user where the numbers stay, and finishing saves a WASM history record with a toast',()=>{
  const t=fixture();
  assert.deepEqual(t.toasts,[]);
  t.game.toggle();
  assert.deepEqual(t.toasts,['Statistics stay on this TV. Nothing is sent. History: Settings → Diagnosis.']);
  assert.equal(t.game.finish().saved,true);
  assert.deepEqual(t.toasts.slice(1),['Saved on this TV. Settings → Diagnosis → History.']);
  const list=DiagnosticHistory.create(t.data).list();
  assert.equal(list.records.length,1);assert.equal(list.records[0].game,'Spider-Man 2');
  assert.equal(list.records[0].device,'Neo QLED · Tizen 9.0 · build abcdef123456');
});
test('a session that cannot be saved says so and keeps the previous history',()=>{
  const t=fixture();t.game.toggle();t.data.setItem=()=>{throw new Error('quota');};
  assert.equal(t.game.finish().saved,false);
  assert.equal(t.toasts.at(-1),'Could not save diagnosis. Previous history was preserved.');
});
test('the in-game panel lists the nine WASM rows and no extra hint line',()=>{
  const nodes=new Map();
  const document={getElementById:id=>nodes.get(id)??null,body:{appendChild:node=>nodes.set(node.id,node)},createElement:()=>({hidden:false,textContent:'',remove(){}})};
  const view=new StatisticsView({document,scope:{}});
  view.show({groups,live:{decodedFps:60,presentedFps:55,receivedFps:60,bitrateMbps:26,rttMs:4,lossPercent:0}},{width:1920,height:1080,fps:60,codec:'h264',bitrateKbps:30000});
  const lines=nodes.get('performance-stats').textContent.split('\n');
  assert.equal(lines.length,9);
  assert.deepEqual(lines.map(line=>line.split(':')[0]),['Transmission','FPS','Smoothness','Network','Frames','PC','TV work','Audio','Events']);
  assert.equal(lines[1],'FPS: PC/Rx/Player/Browser --/60.0/60.0/55.0');
});
