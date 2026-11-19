# Compatibility and acceptance boundaries

The interface reference is VibeLight WASM 4.0.4. This dedicated client preserves its
viable features and chosen settings; it does not select or fall back to WASM media.
The backend is an unmodified Windows VibeShine host reached through the VibeLight
Moonlight/GameStream-to-WebRTC gateway.

The following WASM-specific features have no equivalent implementation here:

- Its native controllable frame pacer.
- EMSS `kUltraLowLatency` / internal game mode; TV panel Game Mode is different.
- Its adaptive audio-jitter maximum; a WebRTC jitter target is not that ceiling.
- Native EMSS clock/lead, assembly/submit/append/zero-copy, TV work/CPU and native
  player observations for which the WebRTC engine exposes no matching source.

These exceptions do not permit dropping another feature. Missing diagnostic values
remain unavailable instead of being fabricated. Callback-based display refresh and
estimated playout are not physical panel or input-to-photon measurements. The client
sets feature-detected receiver playout hints to zero for the lowest requested delay;
that is a best-effort browser hint, not the WASM adaptive-jitter ceiling. Opt-in
statistics also feature-detect MediaCapabilities; an unsupported or unknown decoder
answer is recorded as unknown and never overrides the negotiated SDP.

The declared client target is Tizen 5.5 / Chromium 69, with a classic ES2018 bundle.
Syntax transformation and local browser tests do not establish Samsung codec,
autoplay, surround, rumble or hardware compatibility. Selected resolutions, codecs,
HDR/color range and 2/6/8-channel audio must be validated on the actual combination.

Local builds and synthetic checks have passed. Integrated Windows/TV acceptance,
real Tizen UDP/WoL, service/DPAPI/ACL behavior, physical synchronization, cadence,
latency and complete functional parity remain unverified. No universal performance
or compatibility claim is made.

Use a distinct Tizen package (`VibeLightR`, `VibeLightR.WebRTC`) and install beside
the original client. Do not replace its pairing, preferences or signing material.
