// Page entry: boots the settings shell once the canonical document is parsed.
// Loaded by the single recorded adaptation in ui/index.html.
import {installGlobalThis} from '../src/compatibility.mjs';
import {createShell} from './app-shell.mjs';

export function boot(){
  if(globalThis.__vibelightShell)return globalThis.__vibelightShell;
  let storage=null;
  try{storage=globalThis.localStorage;}catch(_){/* Storage stays optional. */}
  try{
    const shell=createShell({document:globalThis.document,storage,scope:globalThis});
    globalThis.__vibelightShell=shell;
    try{globalThis.document.documentElement.dataset.vibelightShell='ready';}catch(_){}
    globalThis.document.dispatchEvent(new CustomEvent('vibelight-shell-ready',{detail:shell}));
    return shell;
  }catch(error){
    try{globalThis.document.documentElement.dataset.vibelightShell='failed';}catch(_){}
    globalThis.__bootError=String(error&&error.stack||error);
    throw error;
  }
}

installGlobalThis();
boot();
