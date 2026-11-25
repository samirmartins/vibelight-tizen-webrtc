// Warnings shown while choosing settings, ported from WASM 4.0.7 platform/index.js (warnResolutionFramerate,
// warnBitrate, warnAudioConfiguration, warnVideoCodec, GPL-3.0). Each warns once and again only after its value has
// come back to normal. `say(message, long)` shows the message (5 s when long, 2.5 s otherwise).
//
// Local differences: the release compares the width, height and frame rate as strings; they are numbers here (the frame
// rate list stops at 60, so that warning cannot fire, as in the release without its experimental 120 FPS).
export const NOTICES={
  resolutionFramerate:'Warning: This resolution and frame rate may not perform well on lower-end devices or slower connections!',
  bitrate:'Warning: Higher bitrate may cause playback interruptions and performance issues, please try with caution!',
  audio:'Warning: 5.1 or 7.1 Surround sound may not be supported by your host PC and may increase audio latency!',
  codec:'Warning: Selected codec may not be supported by your host PC and may significantly slow down performance!',
  hdrOnH264:'H.264 codec does not support the HDR profile.',
  hdrOffForH264:'HDR has been disabled due to unsupported H.264 codec.',
  hdrNoCodec:'Selected codec does not support the HDR profile.',
};

export function createSettingsNotices({say=()=>{}}={}){
  const shown={resolutionFramerate:false,bitrate:false,audio:false,codec:false};
  return {
    resolutionFramerate({width,height,fps}){
      if(!shown.resolutionFramerate&&width>1920&&height>1080&&fps>60){say(NOTICES.resolutionFramerate,true);shown.resolutionFramerate=true;}
      else if(shown.resolutionFramerate&&(width<=1920||height<=1080||fps<=60))shown.resolutionFramerate=false;
    },
    bitrate(mbps){
      if(!shown.bitrate&&mbps>100){say(NOTICES.bitrate,true);shown.bitrate=true;}
      else if(shown.bitrate&&mbps<=100)shown.bitrate=false;
    },
    // channel: 'Stereo', '51Surround' or '71Surround'
    audio(channel){
      if(!shown.audio&&(channel==='71Surround'||channel==='51Surround')){say(NOTICES.audio,true);shown.audio=true;}
      else if(shown.audio&&channel==='Stereo')shown.audio=false;
    },
    // codec: 'AV1', 'HEVC' or 'H264'
    codec(codec){
      if(!shown.codec&&codec==='AV1'){say(NOTICES.codec,true);shown.codec=true;}
      else if(shown.codec&&(codec==='HEVC'||codec==='H264'))shown.codec=false;
    },
    // Short messages about HDR and the H.264 codec, which cannot be chosen together.
    refuse(message){say(message,false);},
  };
}
