// Focus for one self-contained list. Ported from the canonical 4.0.4
// focus-manager: one hovered item, no timers, no listeners.
export class FocusList {
  constructor({focusElement=null,blurElement=null}={}){
    Object.assign(this,{focusElement,blurElement});this.items=[];this.position=-1;
  }
  usable(element){return !!(element&&element.classList&&typeof element.classList.add==='function');}
  paint(){
    this.items.forEach((item,index)=>item.classList.toggle('hovered',index===this.position));
    const current=this.items[this.position];
    if(current&&typeof this.focusElement==='function')this.focusElement(current);
  }
  close(){
    if(this.position<0)return;
    const previous=this.items[this.position];
    this.items.forEach(item=>item.classList.remove('hovered'));
    this.items=[];this.position=-1;
    if(previous&&typeof this.blurElement==='function')this.blurElement(previous);
  }
  open(list,start=0){
    this.close();
    this.items=Array.from(list??[]).filter(item=>this.usable(item));
    if(!this.items.length)return false;
    this.position=Number.isInteger(start)&&start>=0&&start<this.items.length?start:0;
    this.paint();return true;
  }
  move(delta){
    if(this.position<0||!this.items.length||!delta)return false;
    let next=(this.position+delta)%this.items.length;
    if(next<0)next+=this.items.length;
    if(next===this.position)return false;
    this.position=next;this.paint();return true;
  }
  select(position){
    if(this.position<0||!this.items.length)return false;
    if(!Number.isInteger(position)||position<0||position>=this.items.length)return false;
    this.position=position;this.paint();return true;
  }
  index(){return this.position;}
  current(){return this.items[this.position]??null;}
}
