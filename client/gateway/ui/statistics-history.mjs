// Diagnosis screens of the WASM 4.0.4 build: last report, technical details, history with A/B selection, the
// eight-metrics-per-page comparison and the delete confirmation. The logic and texts follow
// wasm/platform/diagnostic-view.js (GPL-3.0); only the dialog plumbing is the WebRTC shell's. Records live only on this TV.
import {DiagnosticHistory} from '../src/diagnostic-history.mjs';
import {DiagnosticHints} from '../src/diagnostic-hints.mjs';
import {migrateWebRtcRecords} from '../src/diagnostic-history-store.mjs';

export class StatisticsHistory {
  constructor({document=globalThis.document,scope=globalThis,storage=globalThis.localStorage}={}){
    Object.assign(this,{document,scope,storage});
    this.records=[];this.chosen=DiagnosticHistory.selection();this.mode='history';this.current=null;this.page=0;
    this.returnId='';this.historyFocus='';this.fromHistory=false;this.origin='diagnosticsReportBtn';
    this.active=false;this.listeners=[];
  }
  el(id){return this.document.getElementById(id);}
  tr(text){return this.scope.MenuI18n?.text?.(text)??text;}
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  node(tag,text,className){
    const node=this.document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(className)node.className=className;
    return node;
  }
  fmt(value){return typeof value==='number'&&Number.isFinite(value)?value.toFixed(Math.abs(value)>=100?0:2):this.tr('No data');}
  duration(ms){return (Math.max(0,ms)/60000).toFixed(1)+' min';}
  date(record){
    if(record.legacy)return this.tr('Previous report');
    const locale=this.scope.MenuI18n?.locale?.()??'en';
    try{return new Date(record.createdAt).toLocaleString(locale,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});}
    catch(_){return String(record.createdAt);}
  }
  context(record){
    return [this.date(record),record.game||'',record.config.stream||record.legacyConfig||'',
      this.tr('Recorded')+': '+this.duration(record.recordedMs)+' / '+this.duration(record.durationMs),
      record.recordedMs<record.durationMs?this.tr('Partial coverage'):this.tr('Full coverage')].filter(Boolean).join(' · ');
  }
  settings(record,keys,includeMissing){
    const labels={version:'Version',build:'Build',variant:'Variant',bitrate:'Configured bitrate',pacing:'Frame pacing',hdr:'HDR',
      gameMode:'Ultra-low video latency',audio:'Audio',audioLimitMs:'Audio jitter buffer'};
    return (keys||Object.keys(labels)).filter(k=>includeMissing||(record.config[k]!==undefined&&record.config[k]!==null)).map(k=>{
      let value=record.config[k];
      if(value===undefined||value===null)value=this.tr('No data');
      else if(typeof value==='boolean')value=this.tr(value?'On':'Off');
      else if(k==='bitrate')value+=' Mbps';
      else if(k==='audioLimitMs')value+=' ms';
      else if(k==='build')value=String(value).slice(0,12);
      else if(k==='audio')value=this.tr({Stereo:'Stereo','51Surround':'5.1 Surround Sound','71Surround':'7.1 Surround Sound'}[value]||value);
      return this.tr(labels[k])+': '+value;
    }).join(' · ');
  }
  button(id,label,handler,disabled){
    const button=this.node('button',this.tr(label),'mdl-button mdl-js-button mdl-button--raised diagnosis-button');
    button.type='button';button.id=id;button.disabled=!!disabled;button.onclick=handler;return button;
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.bind(this.el('diagnosticsReportBtn'),'click',()=>this.openLast());
    this.bind(this.el('diagnosticsHistoryBtn'),'click',()=>this.openHistory());
    const dialog=this.el('diagnosisDialog');
    if(dialog){
      dialog.addEventListener('cancel',event=>{event.preventDefault();this.back();});
      dialog.addEventListener('keydown',event=>{
        if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.back();}
        else if(event.key==='Enter'){event.preventDefault();event.stopPropagation();event.target?.click?.();}
        else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          event.preventDefault();event.stopPropagation();
          const items=[...dialog.querySelectorAll('button:not([disabled])')];
          const index=items.indexOf(this.document.activeElement);
          items[(index+(event.key==='ArrowDown'?1:items.length-1)+items.length)%items.length]?.focus();
        }
      });
    }
    return this;
  }
  isOpen(){return this.active;}
  // Back (physical Back/Escape) does what the visible Back/Close button does.
  back(){if(!this.active)return false;const button=this.el('diagnosisClose');if(button)button.click();else this.close();return true;}
  open(){
    const dialog=this.el('diagnosisDialog');
    if(!dialog.open){
      this.el('diagnosisDialogOverlay').style.display='flex';dialog.showModal();this.scope.isDialogOpen=true;this.active=true;
    }
    const buttons=[...dialog.querySelectorAll('button:not(:disabled)')];
    const focus=(this.returnId&&this.el(this.returnId))||buttons[0];
    this.returnId='';focus?.focus();
  }
  close(){
    this.chosen.clear();
    const dialog=this.el('diagnosisDialog');
    if(dialog?.open)dialog.close();
    this.el('diagnosisDialogOverlay').style.display='none';
    this.scope.isDialogOpen=false;this.active=false;
    return true;
  }
  clear(title){
    const dialog=this.el('diagnosisDialog');dialog.setAttribute('data-view',this.mode);
    for(const id of ['diagnosisConfig','diagnosisDevice','diagnosisRows','diagnosisList'])this.el(id).setAttribute('data-i18n-skip','true');
    this.el('diagnosisTitle').textContent=this.tr(title);
    for(const id of ['diagnosisConfig','diagnosisDevice','diagnosisRows','diagnosisFinding','diagnosisHints','diagnosisPeak','diagnosisFoot','diagnosisActions','diagnosisList'])this.el(id).textContent='';
    this.el('diagnosisPrivacy').textContent=this.tr('Statistics stay on this TV. Nothing is sent. Last 10 session records.');
  }
  // One suggestion per line, translated here; computed only when a record or comparison is opened.
  hintLines(hints){return hints.map(item=>this.tr(item.text)).join('\n');}
  addRows(rows){
    for(const row of rows){
      const tr=this.node('tr');tr.appendChild(this.node('th',this.tr(row[0])));tr.appendChild(this.node('td',this.tr(row[1])));
      this.el('diagnosisRows').appendChild(tr);
    }
  }
  backButton(handler){this.el('diagnosisActions').appendChild(this.button('diagnosisClose',handler?'Back':'Close',handler||(()=>this.close())));}
  load(){
    if(this.scope.isInGame||(this.scope.isDialogOpen&&!this.active))return false;
    migrateWebRtcRecords(this.storage);
    const result=DiagnosticHistory.create(this.storage).list();
    if(!result.ok){this.toast('Could not read diagnosis history. Saved records were preserved.');return false;}
    this.records=result.records;this.chosen.clear();this.historyFocus='';return true;
  }
  toast(message){
    try{this.document.querySelector?.('#snackbar')?.MaterialSnackbar?.showSnackbar({message:this.tr(message),timeout:5000});}catch(_){/* No toast container. */}
  }
  latest(){
    if(!this.load())return false;
    this.origin='diagnosticsReportBtn';
    if(!this.records.length){this.history();return true;}
    this.current=this.records[0];this.fromHistory=false;this.report(false);return true;
  }
  openLast(){return this.latest();}
  openHistory(){if(!this.load())return false;this.origin='diagnosticsHistoryBtn';this.history();return true;}
  history(){
    this.mode='history';this.clear('Diagnosis history');this.returnId=this.historyFocus;
    this.el('diagnosisConfig').textContent=this.tr('Choose any two records to compare. OK selects or deselects.');
    if(!this.records.length)this.el('diagnosisFinding').textContent=this.tr('No saved diagnosis. Enable statistics in the game menu first.');
    const ids=this.chosen.ids();
    this.records.forEach((record,i)=>{
      const index=ids.indexOf(record.id);
      const button=this.button('diagnosis-record-'+i,'',()=>{
        if(!this.chosen.toggle(record.id)){this.toast('Deselect a record before choosing another.');return;}
        // Choosing the second record moves the focus to Compare, as in WASM 4.0.7.
        this.historyFocus=this.chosen.ids().length===2?'diagnosisCompare':button.id;this.history();
      });
      button.textContent='';
      [index<0?'□':index===0?'A':'B',this.date(record),record.game||this.tr('Previous report'),record.config.stream||record.legacyConfig||this.tr('No data'),
        this.duration(record.recordedMs)].forEach(value=>button.appendChild(this.node('span',value)));
      button.className+=' diagnosis-record'+(index<0?'':index===0?' selected-a':' selected-b');
      button.setAttribute('aria-pressed',index<0?'false':'true');this.el('diagnosisList').appendChild(button);
    });
    this.el('diagnosisFinding').textContent=this.records.length?ids.length+' / 2 · '+this.tr('Selected'):this.el('diagnosisFinding').textContent;
    const actions=this.el('diagnosisActions');
    actions.appendChild(this.button('diagnosisViewSelected','View selected record',()=>{
      this.current=this.records.find(r=>r.id===this.chosen.ids()[0]);this.fromHistory=true;this.page=0;this.report(false);},ids.length!==1));
    actions.appendChild(this.button('diagnosisCompare','Compare 2 records',()=>{this.page=0;this.compare();},ids.length!==2));
    actions.appendChild(this.button('diagnosisClear','Clear selection',()=>{this.chosen.clear();this.history();},!ids.length));
    this.backButton();this.open();
  }
  report(details){
    this.mode=details?'details':'report';this.clear(details?'Technical details':'Last diagnosis');
    const current=this.current;
    this.el('diagnosisConfig').textContent=this.context(current);
    this.el('diagnosisDevice').textContent=[current.device,this.settings(current)].filter(Boolean).join(' · ');
    this.addRows(details?current.details:current.rows);
    this.el('diagnosisFinding').textContent=this.tr(current.finding||'');
    if(!details)this.el('diagnosisHints').textContent=this.hintLines(DiagnosticHints.forRecord(current).hints);
    if(details){this.el('diagnosisPeak').textContent=this.tr(current.peak||'');this.el('diagnosisFoot').textContent=this.tr(current.foot||'');}
    else this.el('diagnosisActions').appendChild(this.button('diagnosisDetails','Technical details',()=>this.report(true),!current.details.length));
    if(!details)this.el('diagnosisActions').appendChild(this.button('diagnosisDelete','Delete diagnosis',()=>this.confirmDelete()));
    this.backButton(details?()=>this.report(false):this.fromHistory?()=>this.history():null);this.open();
  }
  confirmDelete(){
    const deletingId=this.current.id;
    this.mode='delete';this.clear('Delete diagnosis?');
    this.el('diagnosisConfig').textContent=this.context(this.current);
    this.el('diagnosisFinding').textContent=this.tr('Only this record will be removed from this TV. Other diagnoses are kept.');
    this.el('diagnosisActions').appendChild(this.button('diagnosisClose','Cancel',()=>this.report(false)));
    const remove=this.button('diagnosisDeleteConfirm','Delete',()=>{
      if(this.mode!=='delete'||!this.current||this.current.id!==deletingId)return;
      remove.disabled=true;
      const index=this.records.findIndex(record=>record.id===this.current.id);
      const result=DiagnosticHistory.create(this.storage).remove(deletingId);
      if(!result.ok){remove.disabled=false;this.el('diagnosisFoot').textContent=this.tr('Could not delete diagnosis. Previous history was preserved.');return;}
      this.records=result.records;this.chosen.clear();this.current=null;this.fromHistory=false;
      this.historyFocus=this.records.length?'diagnosis-record-'+Math.min(index,this.records.length-1):'diagnosisClose';
      this.history();
    });
    remove.className+=' diagnosis-danger';this.el('diagnosisActions').appendChild(remove);
    this.returnId='diagnosisClose';this.open();
  }
  compare(){
    const ids=this.chosen.ids();if(ids.length!==2)return;
    this.mode='compare';this.clear('Compare diagnoses');
    const a=this.records.find(r=>r.id===ids[0]),b=this.records.find(r=>r.id===ids[1]);
    const configKeys=['stream','variant','version','build','pacing','gameMode','hdr','bitrate','audio','audioLimitMs','tv','tizen'];
    const differences=configKeys.filter(k=>a.config[k]!==b.config[k]);
    const settingKeys=['version','build','variant','bitrate','pacing','hdr','gameMode','audio','audioLimitMs'];
    const shown=settingKeys.filter(k=>differences.includes(k)||(['version','variant','build'].includes(k)&&(a.config[k]!=null||b.config[k]!=null)));
    [a,b].forEach((record,i)=>{
      const identity=record.config.tv!==a.config.tv||record.config.tv!==b.config.tv||record.config.tizen!==a.config.tizen||record.config.tizen!==b.config.tizen?record.device:'';
      this.el(i===0?'diagnosisConfig':'diagnosisDevice').textContent=(i===0?'A':'B')+' · '+[this.context(record),this.settings(record,shown,true),identity].filter(Boolean).join(' · ');
    });
    this.el('diagnosisFinding').textContent=this.tr('Differences B − A. Consider configuration, scene and recorded duration.')+
      (differences.length?' '+this.tr('Different settings')+': '+differences.map(k=>this.tr(k)).join(', '):'');
    this.el('diagnosisHints').textContent=this.hintLines(DiagnosticHints.forComparison(a,b));
    const header=this.node('tr');
    for(const label of ['Metric','Session A','Session B','Difference B − A'])header.appendChild(this.node('th',this.tr(label)));
    this.el('diagnosisRows').appendChild(header);
    // A metric neither session measured is not listed; one that only one session has shows "--" for the other.
    const fields=DiagnosticHistory.compare(a,b).filter(field=>field.a!==null||field.b!==null);
    const pages=Math.max(1,Math.ceil(fields.length/8));
    this.page=Math.min(this.page,pages-1);
    fields.slice(this.page*8,this.page*8+8).forEach(field=>{
      const row=this.node('tr');row.appendChild(this.node('th',this.tr(field.label)));
      [field.a,field.b,field.delta].forEach((value,i)=>{
        let label=this.fmt(value)+(value===null?'':' '+(i===2&&field.unit==='%'?'p.p.':field.unit));
        if(i===2&&value>0)label='+'+label;
        const cell=this.node('td',label);
        if(i<2&&field.unit==='/min'&&typeof (i===0?field.countA:field.countB)==='number')
          cell.appendChild(this.node('small',(i===0?field.countA:field.countB)+' / '+this.duration(i===0?field.durationA:field.durationB)));
        row.appendChild(cell);
      });
      this.el('diagnosisRows').appendChild(row);
    });
    this.el('diagnosisFoot').textContent=(this.page+1)+' / '+pages+' · '+this.tr('No automatic winner. Missing values are not zero.');
    this.el('diagnosisActions').appendChild(this.button('diagnosisPrev','Previous',()=>{this.page--;this.compare();},this.page===0));
    this.el('diagnosisActions').appendChild(this.button('diagnosisNext','Next',()=>{this.page++;this.compare();},this.page>=pages-1));
    this.backButton(()=>this.history());this.open();
  }
  destroy(){this.close();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
