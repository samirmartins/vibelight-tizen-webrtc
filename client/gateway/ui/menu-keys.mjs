// Dispatch to the same focused controls and dialog handlers as the keyboard.
export function dispatchMenuKey(document,scope,action,repeat=false){
  const key={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight',accept:'Enter',back:'Escape'}[action];
  if(!key)return false;
  const dialog=document.querySelector('dialog[open]');
  let target=document.activeElement;
  if(dialog&&!dialog.contains(target))target=dialog.querySelector('button:not([disabled]),input:not([disabled]),select:not([disabled])')??dialog;
  target??=document;
  const Keyboard=scope.KeyboardEvent??globalThis.KeyboardEvent;
  return !target.dispatchEvent(new Keyboard('keydown',{key,code:key,bubbles:true,cancelable:true,repeat}));
}

export function dialogKey(event,document,scope){
  const dialog=document.querySelector('dialog[open]');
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
  if(event.key==='Enter'){event.preventDefault();target?.click?.();return true;}
  if(!action)return false;
  event.preventDefault();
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
