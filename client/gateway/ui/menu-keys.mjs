// True when the focused element is a real text field, where Enter/Space belong to the browser.
// Copied from WASM 4.0.7 platform/remote_controller.js (remoteFocusIsEditable).
export function focusIsEditable(document){
  const active=document.activeElement;
  if(!active)return false;
  if(active.isContentEditable)return true;
  const tag=String(active.tagName||'').toUpperCase();
  if(tag==='TEXTAREA'||tag==='SELECT')return true;
  if(tag!=='INPUT')return false;
  return !['checkbox','radio','range','button','submit','reset','image','file','color']
    .includes(String(active.type||'').toLowerCase());
}

// The dialog the keys belong to: the open one that holds the focus, otherwise the last open one. A dialog can stay
// open under another (Add PC under the certificate check while pairing); the first open one in the page is not
// necessarily the one in front.
export function topDialog(document){
  const open=[...document.querySelectorAll('dialog[open]')];
  const active=document.activeElement;
  return open.find(dialog=>active&&dialog.contains(active))??open[open.length-1]??null;
}

// Dispatch to the same focused controls and dialog handlers as the keyboard.
export function dispatchMenuKey(document,scope,action,repeat=false){
  const key={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight',accept:'Enter',back:'Escape'}[action];
  if(!key)return false;
  const dialog=topDialog(document);
  let target=document.activeElement;
  if(dialog&&!dialog.contains(target))target=dialog.querySelector('button:not([disabled]),input:not([disabled]),select:not([disabled])')??dialog;
  target??=document;
  const Keyboard=scope.KeyboardEvent??globalThis.KeyboardEvent;
  return !target.dispatchEvent(new Keyboard('keydown',{key,code:key,bubbles:true,cancelable:true,repeat}));
}

// Add PC keys as in WASM 4.0.7 (navigation.js AddHostDialog): the list does not wrap, Up/Down change the
// focused numeric IP field by one (mod 256), Up elsewhere returns to the first item and Down elsewhere
// goes to Continue, but Down on Continue or Cancel stays where it is.
function addHostKey(key,document,scope){
  const numeric=document.getElementById('ipAddressFieldModeSwitch')?.checked===true;
  const ids=numeric?['ipAddressField1','ipAddressField2','ipAddressField3','ipAddressField4','continueAddHost','cancelAddHost']
    :['ipAddressTextInput','continueAddHost','cancelAddHost'];
  const items=ids.map(id=>document.getElementById(id));
  const index=Math.max(0,items.indexOf(document.activeElement)),id=ids[index];
  const field=numeric&&id.startsWith('ipAddressField');
  const adjust=delta=>{
    const digit=items[index];
    digit.value=String((parseInt(digit.value,10)+delta+256)%256);
    digit.dispatchEvent(new (scope.Event??globalThis.Event)('change',{bubbles:true}));
  };
  if(key==='ArrowUp'){if(field)adjust(1);else items[0]?.focus();}
  else if(key==='ArrowDown'){
    if(field)adjust(-1);
    else if(id!=='continueAddHost'&&id!=='cancelAddHost')items[1]?.focus();
  }
  else if(key==='ArrowLeft')items[Math.max(0,index-1)]?.focus();
  else if(key==='ArrowRight')items[Math.min(items.length-1,index+1)]?.focus();
}

export function dialogKey(event,document,scope){
  const dialog=topDialog(document);
  if(!dialog||event.defaultPrevented)return false;
  const action={ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1}[event.key];
  if(event.key==='Escape'||event.keyCode===10009){
    event.preventDefault();
    const cancel=new (scope.Event??globalThis.Event)('cancel',{cancelable:true});
    if(dialog.dispatchEvent(cancel)){
      const close=[...dialog.querySelectorAll('button')].find(button=>!button.disabled&&/cancel|close/i.test(button.id));
      if(close)close.click();
      else{dialog.close();if(dialog.parentElement?.classList.contains('dialog-overlay'))dialog.parentElement.style.display='none';scope.isDialogOpen=false;}
    }
    return true;
  }
  const target=document.activeElement;
  if(event.key==='Enter'){if(!focusIsEditable(document))event.preventDefault();target?.click?.();return true;}
  if(!action)return false;
  event.preventDefault();
  if(dialog.id==='addHostDialog'){addHostKey(event.key,document,scope);return true;}
  if(target?.tagName==='SELECT'&&(event.key==='ArrowUp'||event.key==='ArrowDown')){
    const enabled=[...target.options].filter(option=>!option.disabled);
    if(enabled.length){const index=enabled.indexOf(target.selectedOptions[0]);target.value=enabled[(index+action+enabled.length)%enabled.length].value;
      target.dispatchEvent(new (scope.Event??globalThis.Event)('change',{bubbles:true}));}
    return true;
  }
  const items=[...dialog.querySelectorAll('button,input,select,textarea,[tabindex]')]
    .filter(node=>!node.disabled&&node.tabIndex>=0&&node.getClientRects().length&&scope.getComputedStyle(node).visibility!=='hidden');
  const index=items.indexOf(target);
  items[index<0?0:(index+action+items.length)%items.length]?.focus();
  return true;
}
