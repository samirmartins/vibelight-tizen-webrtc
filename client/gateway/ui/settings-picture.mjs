// Wires the canonical Picture pane to the preferences service. Only options
// with a proven backend path are written; FramePacing/GameMode remain present
// in the UI but are not invented here (their equivalence gate is still open).

import {presetBitrate} from '../src/bitrate-presets.mjs';
import {NOTICES} from '../src/settings-notices.mjs';

const codecLabels={H264:'H.264',HEVC:'HEVC',AV1:'AV1'};
const resolutions=new Set(['854:480','1280:720','1920:1080','2560:1440','3840:2160']);
const rates=new Set(['30','60']);
const codecs=new Set(['H264','HEVC','AV1']);

export class PictureSettings {
  constructor({document,preferences,onChange=()=>{},notices=null,limits={}}={}){
    this.document=document;this.preferences=preferences;this.onChange=onChange;this.notices=notices;this.limits=limits||{};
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
      this.notices?.bitrate(Number(this.document.getElementById('bitrateSlider').value));
    });
    this.bind(this.document.getElementById('hdrModeSwitch'),'change',event=>this.chooseHdr(event.target.checked===true));
    this.bind(this.document.getElementById('fullRangeSwitch'),'change',event=>this.save({fullRange:event.target.checked===true}));
    this.filterUnsupported();
    this.clampSaved();
    this.apply(this.preferences.load());
    return this;
  }
  maxWidth(){return typeof this.limits.maxWidth==='number'?this.limits.maxWidth:Infinity;}
  // As the release (filterUnsupportedResolutions): a resolution wider than the panel is listed but cannot be chosen.
  filterUnsupported(){
    this.document.querySelectorAll('.videoResolutionMenu .mdl-menu__item[data-value]').forEach(item=>{
      const width=parseInt(item.dataset.value.split(':')[0],10);
      if(width>this.maxWidth()&&!item.classList.contains('unsupported-resolution')){
        item.classList.add('mdl-menu__item--full-bleed-divider','unsupported-resolution');
        item.setAttribute('disabled','disabled');
        const label=item.querySelector('.resolution-option-label');
        if(label)label.textContent=label.textContent+' [Unsupported]';else item.textContent=item.textContent+' [Unsupported]';
      }
    });
  }
  // A saved resolution wider than the panel falls back to 4K or 1080p, as the release does when it loads preferences.
  clampSaved(){
    const saved=this.preferences.load();
    if(saved.width>this.maxWidth()){
      const [width,height]=this.maxWidth()>=3840?[3840,2160]:[1920,1080];
      this.save({width,height});
    }
  }
  select(kind,value){
    if(kind==='resolution'){
      if(!resolutions.has(value))return false;
      const [width,height]=value.split(':').map(Number);
      if(width>this.maxWidth())return false;
      const saved=this.save({width,height,...this.presetFor(value,this.preferences.load().fps)});
      this.warnResolution();return saved;
    }
    if(kind==='framerate'){
      if(!rates.has(value))return false;
      const {width,height}=this.preferences.load();
      const saved=this.save({fps:Number(value),...this.presetFor(`${width}:${height}`,Number(value))});
      this.warnResolution();return saved;
    }
    if(kind==='codec'){
      if(!codecs.has(value))return false;
      return this.chooseCodec(value);
    }
    return false;
  }
  warnResolution(){
    const {width,height,fps}=this.preferences.load();
    this.notices?.resolutionFramerate({width,height,fps});this.notices?.resolution?.({width,height});
  }
  // As the release: H.264 cannot carry HDR, so choosing it with HDR on switches HDR off, and HDR cannot be switched on
  // while H.264 (or an unknown codec) is selected.
  chooseCodec(value){
    const codec=value.toLowerCase(),hdrOn=this.preferences.load().hdr===true;
    if(hdrOn&&codec==='h264'){
      this.save({codec,hdr:false});
      this.notices?.refuse(NOTICES.hdrOffForH264);
    }else this.save({codec});
    this.notices?.codec(value);
    return true;
  }
  chooseHdr(on){
    if(!on)return this.save({hdr:false});
    const codec=String(this.preferences.load().codec||'h264').toLowerCase();
    if(codec==='hevc'||codec==='av1')return this.save({hdr:true});
    this.notices?.refuse(codec==='h264'?NOTICES.hdrOnH264:NOTICES.hdrNoCodec);
    return this.save({hdr:false});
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
    // A marked option (1440p, Experimental) shows its label without the badge, as the audio options do.
    const resolutionLabel=resolutionItem?.querySelector('.resolution-option-label')??resolutionItem;
    if(resolutionLabel)d.getElementById('selectResolution').textContent=resolutionLabel.textContent.trim();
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
    for(const [id,on] of [['hdrModeSwitch',value.hdr===true],['fullRangeSwitch',value.fullRange===true]]){
      const input=d.getElementById(id);input.checked=on;input.parentElement?.classList?.toggle('is-checked',on);
    }
    return this;
  }
  destroy(){
    this.listeners.splice(0).forEach(remove=>remove());this.mounted=false;
  }
}
