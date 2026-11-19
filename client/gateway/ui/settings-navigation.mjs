// Settings navigation adapted from the canonical app shell: it reuses the
// imported navigation.js engine and only ports the three helpers that live in
// index.js (resetSettingsView/navigateSettingsView/handleSettingsView), plus a
// minimal open/close for this slice. No hosts/library logic is claimed.
const views=Views,navigation=Navigation;

const categories={
  basicSettings:()=>views.BasicSettings,
  audioSettings:()=>views.AudioSettings,
  inputSettings:()=>views.InputSettings,
  hostSettings:()=>views.HostSettings,
  advancedSettings:()=>views.AdvancedSettings,
  aboutSettings:()=>views.AboutSettings,
};

export function resetSettingsView(){
  document.querySelectorAll('.settings-options').forEach(pane=>{pane.style.display='none';});
  document.querySelectorAll('.settings-category').forEach(category=>category.classList.remove('selected'));
}

export function navigateSettingsView(view){
  navigation.change(view);
  navigation.switch();
}

export function handleSettingsView(category){
  resetSettingsView();
  const pane=document.getElementById(category);
  const selected=document.querySelector(`.settings-category[data-category="${category}"]`);
  if(!pane||!selected)return false;
  pane.style.display='block';
  selected.classList.add('selected');
  const view=categories[category]?.();
  if(!view)return false;
  navigateSettingsView(view);
  return true;
}

export function openSettings(){
  const list=document.getElementById('settings-list');
  list.classList.remove('hide-container');list.style.display='flex';
  document.getElementById('header-title').textContent='Settings';
  document.getElementById('goBackBtn').style.display='';
  document.getElementById('restoreDefaultsBtn').style.display='';
  document.getElementById('main-header').style.display='';
  for(const id of ['host-grid','game-grid']){const node=document.getElementById(id);if(node)node.style.display='none';}
  document.querySelectorAll('.nav-menu-parent').forEach(node=>{node.style.display='none';});
  resetSettingsView();
  navigation.push(views.Settings);
  navigation.start();
  navigation.switch();
  return true;
}

export function closeSettings(){
  const list=document.getElementById('settings-list');
  list.classList.add('hide-container');list.style.display='none';
  resetSettingsView();
  navigation.stop();
  return true;
}

export function viewName(){
  const current=navigation.current();
  for(const [name,view] of Object.entries(views))if(view===current)return name;
  return null;
}

export function install({scope=globalThis,onOpen=()=>{},onClose=()=>{}}={}){
  scope.handleSettingsView=handleSettingsView;
  scope.resetSettingsView=resetSettingsView;
  scope.navigateSettingsView=navigateSettingsView;
  const open=()=>{
    if(navigation.isRunning())return false;
    onOpen();
    return openSettings();
  };
  const close=()=>{
    if(!navigation.isRunning())return false;
    closeSettings();
    onClose();
    return true;
  };
  document.getElementById('settingsBtn')?.addEventListener('click',open);
  document.getElementById('goBackBtn')?.addEventListener('click',close);
  return {openSettings:open,closeSettings:close,handleSettingsView,viewName,navigation,views};
}
