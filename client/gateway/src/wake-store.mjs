// Per-gateway WoL MAC storage. The MAC belongs to the physical adapter, not to
// the gateway credential record, so it lives beside them instead of widening it.
import {validWakeMac} from './wake-service.mjs';
import {isHex} from './trust-store.mjs';
const key='vibelight.webrtc.wake.v1';
export class WakeStore {
  constructor(storage){
    this.storage=storage;this.entries=[];
    try{
      const raw=storage?.getItem(key);
      if(raw?.length>8192)throw new Error('Oversized wake store');
      const parsed=JSON.parse(raw);
      if(parsed?.version===1&&Array.isArray(parsed.entries))
        this.entries=parsed.entries.filter(entry=>isHex(entry?.fingerprint,64)&&validWakeMac(entry?.mac)).slice(0,16);
    }catch(_){this.entries=[];}
  }
  read(){return this.entries.map(entry=>({...entry}));}
  mac(fingerprint){return this.entries.find(entry=>entry.fingerprint===fingerprint)?.mac??null;}
  save(fingerprint,mac){
    if(!isHex(fingerprint,64)||!validWakeMac(mac))throw new Error('Invalid wake address');
    this.entries=[{fingerprint,mac},...this.entries.filter(entry=>entry.fingerprint!==fingerprint)].slice(0,16);
    this.persist();return mac;
  }
  forget(fingerprint){
    if(!isHex(fingerprint,64))return false;
    const next=this.entries.filter(entry=>entry.fingerprint!==fingerprint);
    if(next.length===this.entries.length)return false;
    this.entries=next;this.persist();return true;
  }
  persist(){
    try{this.storage.setItem(key,JSON.stringify({version:1,entries:this.entries}));return true;}
    catch(_){return false;}
  }
}
