// Wires the canonical Picture pane to the preferences service. Only options
// with a proven backend path are written; FramePacing/GameMode remain present
// in the UI but are not invented here (their equivalence gate is still open).

import {presetBitrate} from '../src/bitrate-presets.mjs';

const codecLabels={H264:'H.264',HEVC:'HEVC',AV1:'AV1'};
const resolutions=new Set(['854:480','1280:720','1920:1080','2560:1440','3840:2160']);
const rates=new Set(['30','60']);
const codecs=new Set(['H264','HEVC','AV1']);

export class PictureSettings {
  constructor({document,preferences,onChange=()=>{}}={}){
    this.document=document;this.preferences=preferences;this.onChange=onChange;
    this.value=preferences.load();this.listeners=[];
  }
  bind(target,type,handler){
    if(!target?.addEventListener)return;
    target.addEventListener(type,handler);this.listeners.push(()=>target.removeEventListener(type,handler));
  }
  item(menu,value){return this.document.querySelector(`${menu} .mdl-menu__item[data-value="${value}"]`);}
  mount(){
    if(this.mounted)return this;
    this.mounted=true;
    const bindMenu=(menu,kind)=>{
      this.document.querySelectorAll(menu+' .mdl-menu__item[data-value]').forEach(item=>{
        this.bind(item,'click',()=>this.select(kind,item.dataset.value));
      });
    };
    bindMenu('.videoResolutionMenu','resolution');
    bindMenu('.videoFramerateMenu','framerate');
    bindMenu('.videoCodecMenu','codec');
    this.bind(this.document.getElementById('bitrateSlider'),'input',event=>{
      const mbps=Number(event.target.value);
      if(!Number.isFinite(mbps))return;
      this.save({bitrateKbps:Math.round(Math.max(0.5,Math.min(150,mbps))*1000)});
    });
    this.bind(this.document.getElementById('hdrModeSwitch'),'change',event=>this.save({hdr:event.target.checked===true}));
    this.bind(this.document.getElementById('fullRangeSwitch'),'change',event=>this.save({fullRange:event.target.checked===true}));
    this.apply(this.value);
    return this;
  }
  select(kind,value){
    if(kind==='resolution'){
      if(!resolutions.has(value))return false;
      const [width,height]=value.split(':').map(Number);
      return this.save({width,height,...this.presetFor(value,this.preferences.load().fps)});
    }
    if(kind==='framerate'){
      if(!rates.has(value))return false;
      const {width,height}=this.preferences.load();
      return this.save({fps:Number(value),...this.presetFor(`${width}:${height}`,Number(value))});
    }
    if(kind==='codec'){
      if(!codecs.has(value))return false;
      return this.save({codec:value.toLowerCase()});
    }
    return false;
  }
  // Choosing a resolution or a frame rate also sets the default bitrate for that pair, as in WASM 4.0.7.
  presetFor(resolution,fps){
    const mbps=presetBitrate(resolution,fps);
    return mbps===null?{}:{bitrateKbps:Math.round(mbps*1000)};
  }
  save(partial){
    let next;
    try{next={...this.preferences.load(),...partial};this.preferences.save(next);}catch(_){return false;}
    this.value=next;this.apply(next);this.onChange(next);return true;
  }
  apply(value){
    this.value={...value};
    const d=this.document;
    const resolution=`${value.width}:${value.height}`;
    const resolutionItem=this.item('.videoResolutionMenu',resolution);
    if(resolutionItem)d.getElementById('selectResolution').textContent=resolutionItem.textContent.trim();
    d.getElementById('selectResolution').dataset.value=resolution;
    const rate=String(value.fps);
    this.item('.videoFramerateMenu',rate)&&(d.getElementById('selectFramerate').textContent=rate+' FPS');
    d.getElementById('selectFramerate').dataset.value=rate;
    const mbps=value.bitrateKbps/1000;
    d.getElementById('selectBitrate').textContent=(Number.isInteger(mbps)?mbps:mbps.toFixed(1))+' Mbps';
    const slider=d.getElementById('bitrateSlider');
    slider.value=String(Math.max(0.5,Math.min(150,mbps)));
    const codec=String(value.codec||'h264').toUpperCase();
    d.getElementById('selectCodec').textContent=codecLabels[codec]??codecLabels.H264;
    d.getElementById('selectCodec').dataset.value=codec;
    d.getElementById('hdrModeSwitch').checked=value.hdr===true;
    d.getElementById('fullRangeSwitch').checked=value.fullRange===true;
    return this;
  }
  destroy(){
    this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;
  }
}
