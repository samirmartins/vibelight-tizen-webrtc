// Wake-on-LAN dialog. The UDP packet comes from the canonical WASM helper that
// the package ships; this view only validates, stores the MAC and reports.
import {validWakeMac} from '../src/wake-service.mjs';

export class WakeDialog {
  constructor({document=globalThis.document,store,transport=null,inGame=()=>false,onStatus=()=>{},detected=()=>null,currentEntry=null,toast=()=>{}}={}){
    Object.assign(this,{document,store,transport,inGame,onStatus,detected,currentEntry,toast});this.entry=null;this.detectedMac=null;this.listeners=[];this.sending=false;
  }
  el(id){return this.document.getElementById(id);}
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    this.bind(this.el('libraryWake'),'click',()=>this.quick());
    this.bind(this.el('wakeSend'),'click',()=>this.send());
    this.bind(this.el('wakeSave'),'click',()=>this.save());
    this.bind(this.el('wakeClose'),'click',()=>this.close());
    this.bind(this.el('wakeDetected'),'click',()=>{
      if(!this.detectedMac){this.status('No valid detected MAC. Connect to Sunshine first, or keep your saved MAC.');return false;}
      this.el('wakeMac').value=this.detectedMac;this.status('Using detected MAC. If empty/wrong, enter the physical LAN adapter MAC.');
      return true;
    });
    return this;
  }
  // The library button (WASM 4.0.7 console-library.js, wake()): with a MAC known it sends the signal at once; the dialog
  // opens only to enter one. Success shows on the library status line and in a toast, failure in a toast.
  quick(){
    if(this.inGame()||this.sending)return false;
    const entry=this.currentEntry?this.currentEntry():this.entry;
    const mac=entry?this.store.wakeMac(entry.fingerprint):null;
    if(!entry||!validWakeMac(mac))return this.open(entry);
    this.sending=true;
    const finish=()=>{this.sending=false;};
    const library=this.el('libraryStatus');
    Promise.resolve().then(()=>{if(!this.transport)throw new Error('no wake helper');return this.transport.wake(mac);}).then(()=>{
      if(library)library.textContent='Wake signal sent. Press Play when the PC is ready.';
      this.toast('Wake signal sent. This does not confirm the PC is awake.');
    },()=>{this.toast('Could not send the wake signal. Check the saved MAC and the local network.');}).then(finish,finish);
    return true;
  }
  status(text){const node=this.el('wakeStatus');if(node)node.textContent=text;this.onStatus(text);}
  open(entry=this.currentEntry?this.currentEntry():this.entry){
    if(this.inGame()){this.status('Wake PC is only available in menus.');return false;}
    this.entry=entry??null;
    if(!this.entry){this.status('Choose a PC first.');return false;}
    this.el('wakeDialogOverlay').style.display='flex';
    const title=this.el('wakeTitle');if(title)title.textContent='Wake PC — '+(this.entry.host??'');
    this.el('wakeDialog').showModal();
    try{const value=this.detected?.(this.entry);this.detectedMac=validWakeMac(String(value??'').toLowerCase())?String(value).toLowerCase():null;}
    catch(_){this.detectedMac=null;}
    const detected=this.el('wakeDetected');
    if(detected){detected.disabled=!this.detectedMac;detected.title=this.detectedMac?'':'No valid detected MAC. Connect to Sunshine first, or keep your saved MAC.';}
    this.el('wakeMac').value=this.store.mac(this.entry.fingerprint)??(this.detectedMac??'');
    this.status('');
    this.el('wakeMac').focus();
    return true;
  }
  close(){
    const dialog=this.el('wakeDialog');
    if(dialog?.open)dialog.close();
    this.el('wakeDialogOverlay').style.display='none';
    this.status('');
    return true;
  }
  mac(){return String(this.el('wakeMac').value??'').trim().toLowerCase();}
  save(){
    if(!this.entry)return false;
    try{this.store.save(this.entry.fingerprint,this.mac());}
    catch(_){this.status('Invalid MAC. Use six pairs, e.g. 12:34:56:78:9A:BC (physical LAN adapter).');return false;}
    this.status('MAC saved for this PC. Enable Wake-on-LAN in its BIOS/UEFI and network adapter.');
    return true;
  }
  send(){
    if(!this.entry)return false;
    if(this.inGame()){this.status('Wake PC is only available in menus.');return false;}
    const mac=this.mac();
    if(!validWakeMac(mac)){this.status('Invalid MAC. Use six pairs, e.g. 12:34:56:78:9A:BC (physical LAN adapter).');return false;}
    if(!this.transport){this.status('The WASM wake helper is not packaged in this build yet.');return false;}
    this.status('Sending the wake signal...');
    Promise.resolve(this.transport.wake(mac)).then(()=>this.status('Wake signal sent. This does not confirm the PC is awake.'),error=>{
      this.status(String(error?.message??error??'Could not send the wake signal. Check the saved MAC and the local network.'));
    });
    return true;
  }
  destroy(){this.close();this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;}
}
