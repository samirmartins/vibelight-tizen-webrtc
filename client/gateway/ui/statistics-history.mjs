// Diagnostics history: last record, up to two selected for comparison, clear and
// individual deletion with confirmation. Records live only on this TV.
import {DiagnosticsStore} from '../src/diagnostics-store.mjs';
const numberText=value=>typeof value==='number'?String(Math.round(value*100)/100):String(value);

export class StatisticsHistory {
  constructor({document=globalThis.document,scope=globalThis,storage=globalThis.localStorage,store=null}={}){
    Object.assign(this,{document,scope,storage,store});
    this.selected=[];this.pendingDelete=null;this.deleteError=false;this.active=false;this.listeners=[];
  }
  el(id){return this.document.getElementById(id);}
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  storeRef(){return this.store??(this.store=new DiagnosticsStore(this.storage));}
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.bind(this.el('diagnosticsReportBtn'),'click',()=>this.openLast());
    this.bind(this.el('diagnosticsHistoryBtn'),'click',()=>this.openHistory());
    this.bind(this.el('diagnosisClose'),'click',()=>this.close());
    const dialog=this.el('diagnosisDialog');
    if(dialog){
      dialog.addEventListener('cancel',event=>{event.preventDefault();this.close();});
      dialog.addEventListener('keydown',event=>{
        if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.active?this.close():null;}
        else if(event.key==='Enter'){event.preventDefault();event.stopPropagation();event.target?.click?.();}
        else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          event.preventDefault();event.stopPropagation();
          const items=[...this.el('diagnosisDialog').querySelectorAll('button:not([disabled])')];
          const index=items.indexOf(this.document.activeElement);
          const next=(index+(event.key==='ArrowDown'?1:items.length-1)+items.length)%items.length;
          items[next]?.focus();
        }
      });
    }
    return this;
  }
  actions(){
    let bar=this.el('diagnosisExtraActions');
    if(bar)return bar;
    bar=this.document.createElement('div');
    bar.id='diagnosisExtraActions';bar.style.display='inline-flex';bar.style.gap='8px';
    const add=(id,text,handler)=>{const button=this.document.createElement('button');
      button.type='button';button.id=id;button.className='mdl-button mdl-js-button mdl-button--raised';
      button.textContent=text;button.addEventListener('click',handler);bar.appendChild(button);return button;};
    add('diagnosisCompare','Compare 2',()=>this.render());
    add('diagnosisClear','Clear selection',()=>{this.selected=[];this.pendingDelete=null;this.deleteError=false;this.render();});
    add('diagnosisDelete','Delete…',()=>{if(this.selected.length===1){this.pendingDelete=this.selected[0];this.deleteError=false;this.render();}});
    add('diagnosisConfirmDelete','Delete',()=>this.confirmDelete());
    add('diagnosisCancelDelete','Cancel',()=>{this.pendingDelete=null;this.deleteError=false;this.render();});
    this.el('diagnosisActions').insertBefore(bar,this.el('diagnosisClose'));
    return bar;
  }
  open(kind){
    this.actions();this.active=true;this.selected=[];this.pendingDelete=null;this.deleteError=false;
    const records=this.storeRef().list();
    if(kind==='last'&&records[0])this.selected=[records[0].id];
    this.el('diagnosisDialogOverlay').style.display='flex';
    if(!this.el('diagnosisDialog').open)this.el('diagnosisDialog').showModal();
    this.scope.isDialogOpen=true;
    this.render(kind);
    return true;
  }
  openLast(){return this.open('last');}
  openHistory(){return this.open('history');}
  confirmDelete(){
    if(!this.pendingDelete)return false;
    let removed=false;try{removed=this.storeRef().remove(this.pendingDelete)===true;}catch(_){/* Keep confirmation available. */}
    this.deleteError=!removed;
    if(removed){this.selected=this.selected.filter(id=>id!==this.pendingDelete);this.pendingDelete=null;}
    this.render();return removed;
  }
  close(){
    if(!this.active)return false;
    const dialog=this.el('diagnosisDialog');
    if(dialog?.open)dialog.close();
    this.el('diagnosisDialogOverlay').style.display='none';
    this.scope.isDialogOpen=false;this.active=false;this.pendingDelete=null;
    return true;
  }
  formatDate(record){
    try{return new Date(record.savedAt).toLocaleString();}catch(_){return String(record.savedAt);}
  }
  render(kind){
    const store=this.storeRef(),records=store.list();
    this.selected=this.selected.filter(id=>records.some(record=>record.id===id));
    if(this.pendingDelete&&!records.some(record=>record.id===this.pendingDelete))this.pendingDelete=null;
    this.el('diagnosisTitle').textContent=kind==='last'?'Last diagnosis':'Diagnosis history';
    this.el('diagnosisPrivacy').textContent='Statistics stay on this TV. Nothing is sent. Last 10 session records.';
    this.el('diagnosisConfig').textContent=records.length?`${records.length} of 10 records`:'No diagnostics recorded.';
    const list=this.el('diagnosisList');list.textContent='';
    const rowButtons=[];
    records.forEach((record,index)=>{
      const button=this.document.createElement('button');
      button.type='button';button.id='diagnosis-record-'+index;
      button.className='mdl-button mdl-js-button'+(this.selected.includes(record.id)?' selected':'');
      button.style.display='block';button.style.width='100%';button.style.textAlign='left';
      button.textContent=`${this.formatDate(record)} · ${record.context.title||'game'} · ${Math.round(record.context.recordedMs/1000)}s recorded`;
      button.addEventListener('click',()=>this.select(record.id));
      list.appendChild(button);rowButtons.push(button);
    });
    this.el('diagnosisDevice').textContent='';
    this.el('diagnosisRows').textContent='';
    this.el('diagnosisFinding').textContent='';
    this.el('diagnosisPeak').textContent='';
    const foot=this.deleteError?'Could not delete diagnosis. Previous history was preserved.':
      store.readError?'Could not read diagnosis history. Saved records were preserved.':'Statistics are stored only in this app.';
    this.el('diagnosisFoot').textContent=this.scope.MenuI18n?.text?.(foot)??foot;
    const first=records.find(record=>record.id===this.selected[0]);
    const second=records.find(record=>record.id===this.selected[1]);
    if(first&&second)this.renderCompare(store.compare(first.id,second.id));
    else if(first)this.renderRecord(first);
    this.el('diagnosisCompare').disabled=this.selected.length!==2;
    this.el('diagnosisDelete').disabled=this.selected.length!==1;
    this.el('diagnosisConfirmDelete').hidden=!this.pendingDelete;
    this.el('diagnosisCancelDelete').hidden=!this.pendingDelete;
    if(this.pendingDelete)this.el('diagnosisConfirmDelete').focus();
    else (this.el('diagnosis-record-0')??this.el('diagnosisClose')).focus();
  }
  select(id){
    if(this.pendingDelete)return false;
    if(this.selected.includes(id))this.selected=this.selected.filter(value=>value!==id);
    else{
      this.selected.push(id);
      while(this.selected.length>2)this.selected.shift();
    }
    this.render();return true;
  }
  renderRecord(record){
    const context=record.context;
    this.el('diagnosisDevice').textContent=`${context.version} · ${context.build} · ${context.variant} · recorded ${Math.round(context.recordedMs/1000)}s of ${Math.round(context.durationMs/1000)}s`;
    const rows=this.el('diagnosisRows');
    for(const [group,fields] of Object.entries(record.groups)){
      for(const [name,entry] of Object.entries(fields)){
        const tr=this.document.createElement('tr');
        const label=this.document.createElement('td');label.textContent=`${group} · ${name}`;
        label.style.overflowWrap='anywhere';label.style.wordBreak='break-word';
        const value=this.document.createElement('td');
        value.textContent=entry?.value===null||entry?.value===undefined?'—':`${numberText(entry.value)}${entry.unit?' '+entry.unit:''}`;
        const coverage=this.document.createElement('td');coverage.textContent=entry?.coverage??'';
        tr.append(label,value,coverage);rows.appendChild(tr);
      }
    }
    if(record.notes?.length)this.el('diagnosisFinding').textContent=record.notes.join(' ');
  }
  renderCompare(comparison){
    if(!comparison)return;
    this.el('diagnosisDevice').textContent='A/B comparison';
    const rows=this.el('diagnosisRows');
    const header=this.document.createElement('tr');
    for(const text of ['Field','A','B','Result']){
      const cell=this.document.createElement('th');cell.textContent=text;header.appendChild(cell);
    }
    rows.appendChild(header);
    for(const field of comparison.fields){
      const tr=this.document.createElement('tr');
      const label=this.document.createElement('td');label.textContent=`${field.group} · ${field.field}`;
      label.style.overflowWrap='anywhere';label.style.wordBreak='break-word';
      const a=this.document.createElement('td');a.textContent=field.a==null?'—':numberText(field.a);
      const b=this.document.createElement('td');b.textContent=field.b==null?'—':numberText(field.b);
      const result=this.document.createElement('td');
      result.textContent=field.status==='delta'?`${field.delta>0?'+':''}${Math.round(field.delta*100)/100}${field.unit?' '+field.unit:''}`:
        field.status==='changed'?(field.changed?'changed':'same'):field.status;
      tr.append(label,a,b,result);rows.appendChild(tr);
    }
    if(comparison.context.length)this.el('diagnosisFinding').textContent=
      'Context differs: '+comparison.context.map(item=>item.field).join(', ');
  }
  destroy(){this.close();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
