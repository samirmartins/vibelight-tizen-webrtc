# VibeLight WebRTC v0.1.2

**Very experimental.** For a client that just works, use
[VibeLight (WASM)](https://github.com/samirmartins/vibelight-tizen).

## What's new

- One widget, with Samsung's WebRTC game mode on: in a 1440p TV test the TV CPU fell from 93% to 70% and far fewer
  frames were dropped. It replaces the Normal or ForceGM widget.
- Smoother video with the browser's low-latency renderer for game streaming.
- HEVC by default on new installs (H.264 when the PC cannot encode HEVC), and H.264 offered as High at the right level.
- Lower default bitrates for 1440p and 4K, within what Samsung documents for WebRTC; 1440p is marked Experimental.
- Lighter statistics, and the diagnosis now shows the decoder, the screen size, the stream ciphers and the PC's encode time.
- The library no longer stays on "Checking PC" after Settings; the gateway checks for new versions by default.
- Pairing a PC: the certificate dialog now works with the remote and the gamepad D-pad.

## Downloads

- **Widget:** the TV app, with Samsung's WebRTC game mode on.
- **Gateway:** the Windows program that connects VibeShine to the TV. Run it on the PC with VibeShine.

## Installation

Download the gateway and the `.wgt` file below. Install the widget on the TV as described in the
[VibeLight installation guide](https://github.com/samirmartins/vibelight-tizen/blob/master/INSTALLATION.md), then pair the TV
in the gateway.
