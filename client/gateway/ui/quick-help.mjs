// Compact controller-aware control reference, ported from the canonical
// quick-help.js. Built lazily, no timers, no network, no extra CSS.
const FAMILY_LABELS={
  xbox:{accept:'A',back:'B',face2:'X',face3:'Y',lb:'LB',rb:'RB',lt:'LT',rt:'RT',start:'Start',guide:'Guide'},
  playstation:{accept:'Cross',back:'Circle',face2:'Square',face3:'Triangle',lb:'L1',rb:'R1',lt:'L2',rt:'R2',start:'Options',guide:'PS'},
  nintendo:{accept:'A',back:'B',face2:'X',face3:'Y',lb:'L',rb:'R',lt:'ZL',rt:'ZR',start:'+',guide:'Home'}
};
export function labelsForFamily(family){
  return FAMILY_LABELS[family]??FAMILY_LABELS.xbox;
}
export class QuickHelp {
  constructor({document=globalThis.document,scope=globalThis,i18n=null,labels=()=>labelsForFamily('xbox'),
    libraryVisible=()=>false}={}){
    Object.assign(this,{document,scope,i18n,labels,libraryVisible});
    this.built=false;this.openState=false;this.previousFocus=null;
    this.onKey=event=>this.key(event);
  }
  text(value){return this.i18n?.text?this.i18n.text(value):value;}
  create(tag,id,className){
    const node=this.document.createElement(tag);
    if(id)node.id=id;
    if(className)node.className=className;
    return node;
  }
  build(){
    if(this.built)return;
    const overlay=this.overlay=this.create('div','quickHelpOverlay','quick-help-overlay');
    overlay.hidden=true;
    const panel=this.create('div','quickHelpPanel','quick-help-panel');
    panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-labelledby','quickHelpTitle');
    const title=this.title=this.create('h2','quickHelpTitle','quick-help-title');
    title.textContent=this.text('Quick help');
    this.list=this.create('div','quickHelpRows','quick-help-rows');
    this.closeButton=this.create('button','quickHelpClose','console-button');
    this.closeButton.type='button';this.closeButton.textContent=this.text('Close');
    this.closeButton.addEventListener('click',()=>this.close());
    panel.append(title,this.list,this.closeButton);overlay.appendChild(panel);
    this.document.body.appendChild(overlay);
    this.built=true;
  }
  row(action,key){
    const row=this.create('div',null,'quick-help-row');
    const actionNode=this.create('span',null,'quick-help-action');
    const keyNode=this.create('span',null,'quick-help-key');
    actionNode.textContent=this.text(action);keyNode.textContent=key;
    row.append(actionNode,keyNode);this.list.appendChild(row);
  }
  populate(index){
    const labels=this.labels(index)??labelsForFamily('xbox');
    if(this.title)this.title.textContent=this.text('Quick help');
    if(this.closeButton)this.closeButton.textContent=this.text('Close');
    this.list.textContent='';
    this.row('Navigate','D-pad / Left stick');
    this.row('Accept',labels.accept);
    this.row('Back',labels.back);
    if(this.libraryVisible()){
      this.row('Library filters',labels.lb+' / '+labels.rb);
      this.row('Page the library',labels.lt+' / '+labels.rt);
      this.row('Favorite game',labels.face2);
    }
    this.row('Quick help',labels.start);
    this.row('Game menu',labels.guide);
    this.row('Navigation guide',labels.guide);
    this.row('Close',labels.back);
  }
  open(index=null){
    if(this.openState)return false;
    if(this.scope?.isInGame)return false;
    if(this.scope?.isDialogOpen&&!this.openState)return false;
    if(this.document.hidden)return false;
    this.build();this.populate(index);
    this.previousFocus=this.document.activeElement??null;
    this.overlay.hidden=false;this.openState=true;this.scope.isDialogOpen=true;
    this.closeButton.focus();
    this.document.addEventListener?.('keydown',this.onKey,true);
    return true;
  }
  toggle(index=null){return this.openState?this.close():this.open(index);}
  close(){
    if(!this.openState)return false;
    this.openState=false;
    if(this.overlay)this.overlay.hidden=true;
    this.scope.isDialogOpen=false;
    this.document.removeEventListener?.('keydown',this.onKey,true);
    if(this.previousFocus&&typeof this.previousFocus.focus==='function'){
      try{this.previousFocus.focus();}catch(_){/* Previous control may be gone. */}
    }
    this.previousFocus=null;
    return true;
  }
  isOpen(){return this.openState;}
  key(event){
    if(!this.openState||!event)return false;
    const close=event.key==='Enter'||event.key==='Escape'||event.key==='Backspace'||event.keyCode===10009;
    if(!close)return false;
    event.preventDefault?.();event.stopImmediatePropagation?.();
    this.close();return true;
  }
  destroy(){this.close();this.overlay?.remove?.();this.overlay=null;this.built=false;}
}
