// Settings popup lists registered with the navigation engine, ported from WASM 4.0.7 platform/index.js
// (registerMenu, GPL-3.0). Without it the engine does not know a list is open, so the D-pad moves the page behind
// it, Accept and Back do nothing in the list and the view never returns. The list view is pushed when the opener is
// clicked (pointer, Accept or keyboard) and released once however the list closes.
//
// Local differences: the panes keep their own item handlers (they save the choice), so the item click is not
// intercepted; instead the list is closed right after that handler and Material's delayed hide, which would close a
// list reopened within its timeout, is ignored. `$(..).data('value')` is `dataset.value`.
// Material's component class name, kept out of a string literal so it is not mistaken for screen text.
const MENU_COMPONENT='material-menu'.replace(/(^|-)([a-z])/g,(_,__,letter)=>letter.toUpperCase());
const MENUS=[
  ['selectResolution',views=>views.SelectResolutionMenu,true],
  ['selectFramerate',views=>views.SelectFramerateMenu,true],
  ['selectBitrate',views=>views.SelectBitrateMenu,false],
  ['selectAudio',views=>views.SelectAudioMenu,true],
  ['selectCodec',views=>views.SelectCodecMenu,true],
];

export function registerSettingsMenus({document=globalThis.document,scope=globalThis}={}){
  const views=Views,navigation=Navigation,registered=[];
  const register=(buttonId,viewOf,choosing)=>{
    const button=document.getElementById(buttonId);
    const menu=button?.closest('.setting-option')?.querySelector('.mdl-menu');
    const view=viewOf(views);
    if(!button||!menu||!view)return false;
    if(!menu[MENU_COMPONENT])scope.componentHandler.upgradeElement(menu,MENU_COMPONENT);
    const instance=menu[MENU_COMPONENT],hide=instance.hide;
    if(instance.settingsRegistered)return false;
    instance.settingsRegistered=true;
    const outside=event=>{
      if(!menu.contains(event.target)&&!button.contains(event.target))instance.hide(true);
    };
    // Material may close by option click, outside click, Escape, or the opener.
    // Release this view once, and never pop a newer dialog or category.
    instance.show=function(){
      this.settingsOpen=true;
      menu.style.clip='auto';
      menu.parentElement.classList.add('is-visible');
      document.addEventListener('click',outside);
    };
    instance.hide=function(forced){
      // Material's own delayed hide after an option click: the list was already closed by the choice itself.
      if(this.closing_&&forced!==true)return;
      this.settingsOpen=false;
      document.removeEventListener('click',outside);
      hide.call(this);
      if(navigation.isCurrent(view)){
        navigation.pop();
        focusElement(buttonId);
      }
    };
    if(choosing)menu.addEventListener('click',event=>{
      const item=event.target.closest?.('.mdl-menu__item');
      if(item&&!item.hasAttribute('disabled'))instance.hide(true);
    });
    button.addEventListener('click',event=>{
      if(instance.settingsOpen){
        event.preventDefault();
        event.stopImmediatePropagation();
        instance.hide(true);
      }else{
        closeActiveVisibleMenu();
        const parent=button.closest('#audioSettings')?views.AudioSettings:views.BasicSettings;
        if(!navigation.isCurrent(parent))navigation.change(parent);
        unmark(parent.view.current());
        parent.view.index=parent.view.func().indexOf(buttonId);
        if(choosing){
          const value=String(button.dataset.value);
          const selected=view.view.func().findIndex(item=>String(item.dataset.value)===value);
          if(selected>=0)view.view.index=selected;
        }
        focusElement(buttonId);
        navigation.push(view);
      }
    },true);
    registered.push(menu);
    return true;
  };
  const run=()=>{
    for(const [buttonId,viewOf,choosing] of MENUS)register(buttonId,viewOf,choosing);
    // Material wraps range inputs; their clicks must stay inside the open popup.
    document.querySelectorAll('.videoBitrateMenu').forEach(menu=>menu.addEventListener('click',event=>event.stopPropagation()));
    return registered.length;
  };
  // Material's script is deferred: it runs after the page is parsed, which is after the bundle first runs.
  if(scope.componentHandler?.upgradeElement)return run();
  document.addEventListener('DOMContentLoaded',run,{once:true});
  return 0;
}
