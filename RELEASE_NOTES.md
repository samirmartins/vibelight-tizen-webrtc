# VibeLight WebRTC v0.1.2

**Very experimental.** For a client that just works, use
[VibeLight (WASM)](https://github.com/samirmartins/vibelight-tizen).

## What's new

- One widget, with Samsung's WebRTC game mode on, for lower TV CPU use and fewer dropped frames. It replaces the Normal
  and ForceGM widgets.
- Video now uses the browser's low-latency renderer, made for game streaming.
- HEVC by default on new installs (H.264 when the PC cannot encode HEVC), and H.264 offered as High at the right level.
- Lower default bitrates for 1440p and 4K, within what Samsung documents for WebRTC; 1440p is marked Experimental.
- Lighter statistics, and the diagnosis now shows the decoder, the screen size, the stream ciphers and the PC's encode time.
- The library no longer stays on "Checking PC" after Settings; the gateway checks for new versions by default.
- Pairing a PC: the certificate dialog now works with the remote and the gamepad D-pad.

## Downloads

- **Widget:** the TV app, with Samsung's WebRTC game mode on.
- **Gateway:** the Windows program that connects VibeShine to the TV. Run it on the PC with VibeShine.

## Installation

To work, it needs both parts:

1. **TV:** install the `.wgt` file as described in the
   [VibeLight installation guide](https://github.com/samirmartins/vibelight-tizen/blob/master/INSTALLATION.md).
2. **PC:** also run the gateway (`.exe`) on the Windows PC with VibeShine, and keep it running while you play.

Then pair the TV in the gateway.
