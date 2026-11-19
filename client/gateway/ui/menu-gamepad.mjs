// Physical menu input, adapted from 4.0.4 LibraryNavigation (GPL-3.0).
// Existing 16 ms cadence only; stopped during gameplay. No remap/tuning here.
const NOOP=()=>{};
const buttonDown=(pad,index)=>!!pad.buttons?.[index]?.pressed||Number(pad.buttons?.[index]?.value)>.5;
const axis=(value,previous)=>{
  value=Number.isFinite(value)?value:0;
  return value>.5?1:value<-.5?-1:Math.abs(value)>.35&&value*previous>0?previous:0;
};
function direction(pad,state){
  const raw=pad.buttons??[],pressed=index=>!!raw[index]?.pressed;
  const digital=[12,13,14,15].some(pressed);
  const x=digital?Number(pressed(15))-Number(pressed(14)):state.x;
  const y=digital?Number(pressed(13))-Number(pressed(12)):state.y;
  const horizontal=x<0?'left':x>0?'right':null,vertical=y<0?'up':y>0?'down':null;
  if(horizontal&&vertical){
    if(digital)return state.direction===vertical?vertical:horizontal;
    const ax=Math.abs(pad.axes?.[0]??0),ay=Math.abs(pad.axes?.[1]??0);
    if(state.direction===horizontal&&ay<=ax+.15)return horizontal;
    if(state.direction===vertical&&ax<=ay+.15)return vertical;
    return ax>=ay?horizontal:vertical;
  }
  return horizontal||vertical;
}
export class MenuGamepad {
  constructor({pads=()=>globalThis.navigator?.getGamepads?.()??[],clock=globalThis,
    now=()=>globalThis.performance?.now?.()??Date.now(),context=()=>null,
    onStart=NOOP,onBack=NOOP,onAccept=NOOP,onDirection=NOOP,onGuide=NOOP,
    onFilter=NOOP,onPage=NOOP,onPress=NOOP,onInput=NOOP,active=()=>true,interval=16}={}){
    Object.assign(this,{pads,clock,now,context,onStart,onBack,onAccept,onDirection,onGuide,onFilter,onPage,onPress,onInput,active,interval});
    this.timer=null;this.states=new Map();this.owner=null;this.epoch=0;this.started=false;this.suspended=false;this.lastContext=null;
  }
  start(){
    if(this.timer!==null)return false;
    this.suspended=this.started;this.started=true;
    const epoch=++this.epoch;
    this.timer=this.clock.setInterval(()=>{if(epoch===this.epoch)this.poll();},this.interval);
    this.poll();return true;
  }
  stop(){
    if(this.timer===null)return false;
    ++this.epoch;this.clock.clearInterval(this.timer);this.timer=null;this.states.clear();this.owner=null;this.suspended=true;return true;
  }
  poll(){
    if(!this.active()){this.states.clear();this.owner=null;this.suspended=true;return false;}
    const epoch=this.epoch,context=this.context(),seed=this.suspended||context!==this.lastContext,time=this.now();
    this.suspended=false;this.lastContext=context;
    const seen=new Set();
    const emit=callback=>{callback();
      if(this.epoch!==epoch||!this.active()||this.context()!==context){this.suspended=true;this.owner=null;return true;}return false;};
    for(const pad of this.pads()??[]){
      if(!pad?.connected)continue;seen.add(pad.index);
      const identity=String(pad.id??'')+':'+String(pad.mapping??'');
      let state=this.states.get(pad.index),newPad=!state||state.identity!==identity;
      if(newPad)state={identity,buttons:Array.from({length:17},()=>({pressed:false,releasedAt:-Infinity})),x:0,y:0,direction:null,right:0,next:Infinity,pushed:[false,false,false,false]};
      const fresh=[];
      for(let index=0;index<17;index++){
        const pressed=buttonDown(pad,index),before=state.buttons[index];
        if(!seed&&!(newPad&&this.polled)&&pressed&&!before.pressed&&time-before.releasedAt>=50)fresh.push(index);
        if(!pressed&&before.pressed)before.releasedAt=time;
        before.pressed=pressed;
      }
      state.x=axis(pad.axes?.[0],state.x);state.y=axis(pad.axes?.[1],state.y);
      const next=direction(pad,state),previous=state.direction;
      const right=axis(pad.axes?.[2],state.right),rightEdge=right!==0&&right!==state.right;
      state.direction=next;state.right=right;this.states.set(pad.index,state);
      if(seed||newPad&&this.polled){state.next=Infinity;continue;}
      // Same event the WASM gamepad module sends (button edges, stick crossings): interface sounds listen to it.
      const changes=fresh.map(index=>({type:'button',index,pressed:true}));
      for(let index=0;index<4;index++){
        const value=Number(pad.axes?.[index]),magnitude=Number.isFinite(value)?Math.abs(value):0;
        if(magnitude>=0.6&&!state.pushed[index]){state.pushed[index]=true;changes.push({type:'axis',index,value});}
        else if(magnitude<0.35)state.pushed[index]=false;
      }
      if(changes.length&&emit(()=>this.onInput({changes,padIndex:pad.index})))break;
      const action=fresh.includes(1)?()=>this.onBack(pad.index):fresh.includes(0)?()=>this.onAccept(pad.index):
        [2,3,8].some(index=>fresh.includes(index))?()=>this.onPress(pad.index):null;
      if(action){
        this.owner=null;for(const other of this.states.values())other.next=Infinity;
        if(emit(action))break;continue;
      }
      if(next&&next!==previous){
        this.owner=pad.index;state.next=time+350;
        if(emit(()=>this.onDirection(next,pad.index,false)))break;
      }else if(next&&this.owner===pad.index&&time>=state.next){
        state.next=time+100;
        if(emit(()=>this.onDirection(next,pad.index,true)))break;
      }else if(!next&&this.owner===pad.index)this.owner=null;
      if(next)continue;
      const extra=fresh.includes(16)?()=>this.onGuide(pad.index):fresh.includes(9)?()=>this.onStart(pad.index):
        fresh.includes(4)?()=>this.onFilter(-1,pad.index):fresh.includes(5)?()=>this.onFilter(1,pad.index):
        fresh.includes(6)?()=>this.onPage(-1,pad.index):fresh.includes(7)?()=>this.onPage(1,pad.index):
        rightEdge?()=>this.onPage(right,pad.index):null;
      if(extra&&emit(extra))break;
    }
    for(const index of this.states.keys())if(!seen.has(index)){this.states.delete(index);if(this.owner===index)this.owner=null;}
    this.polled=true;return true;
  }
}
