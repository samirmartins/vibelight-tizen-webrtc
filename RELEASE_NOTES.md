# VibeLight WebRTC v0.1.0

First release. **Very experimental.** For a client that just works, use
[VibeLight (WASM)](https://github.com/samirmartins/vibelight-tizen).

## What's new

- Game streaming from a Windows PC running VibeShine to a Samsung TV over WebRTC, through the VibeLight gateway.
- The VibeLight interface in English, Brazilian Portuguese and Spanish, with the menus of VibeLight (WASM) 4.0.7, minus
  the controls that have no WebRTC equivalent.
- A gateway window in the same languages, with guided setup, your authorized TVs and an optional update check.
- Up to 4K at 60 FPS in H.264, HEVC or AV1, with HDR, stereo, 5.1 and 7.1 audio, gamepads with rumble, the TV remote
  and Wake-on-LAN.
- Statistics and a diagnosis history that stay on the TV.

## Downloads

- **Normal:** standard build.
- **ForceGM:** same features, with a request to enable TV panel Game Mode.
- **Gateway:** the Windows program that connects VibeShine to the TV. Run it on the PC with VibeShine.

## Installation

Download the gateway and one of the `.wgt` files below. Install the widget on the TV as described in the
[VibeLight installation guide](https://github.com/samirmartins/vibelight-tizen/blob/master/INSTALLATION.md), then pair the TV
in the gateway.
