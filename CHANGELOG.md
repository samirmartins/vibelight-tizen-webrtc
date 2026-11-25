# Changelog

All notable changes to this project will be documented in this file.

## v0.1.0

Released 2026-11-25. First release. See the [release notes](RELEASE_NOTES.md) for the concise summary.

This is a very experimental release. For a client that just works, use
[VibeLight (WASM)](https://github.com/samirmartins/vibelight-tizen).

### Added

- Game streaming from a Windows PC running VibeShine (or Sunshine) to a Samsung TV over WebRTC. The VibeLight gateway,
  a Windows program, sits between the PC and the TV; the host is not modified.
- The VibeLight interface in English, Brazilian Portuguese and Spanish, with the same menus, navigation and wording as
  VibeLight (WASM) 4.0.7: PC list, game library, settings, stream menu and guide.
- Pairing with Sunshine by PIN, and approval of each TV in the gateway, which can also revoke a TV, start with Windows
  and be managed from the TV by address and port.
- Video at 480p, 720p, 1080p, 1440p and 4K, at 30 or 60 FPS, in H.264, HEVC or AV1, with HDR (HEVC or AV1 Main 10)
  and a selectable bitrate.
- Stereo, 5.1 and 7.1 surround audio, and the option to keep playing the sound on the PC.
- Gamepads with rumble, with PlayStation, Xbox and Nintendo identification and button names, controller mapping and
  tuning, mouse emulation, and the TV remote, Magic Remote and on-screen text input.
- Wake-on-LAN and wake and play: when the PC is off, Play can turn it on and start the game once it answers.
- Recovery of the same game after a short network drop.
- Statistics on the TV that stay on the TV, a diagnosis history with comparison between sessions, and connection
  warnings. Nothing is sent anywhere.
- Two widgets: Normal, and ForceGM, which also requests the TV panel Game Mode. Both install beside VibeLight (WASM).

### Improved

- Low-latency media path: the browser plays the stream directly, audio uses 10 ms packets, and the gateway forwards
  video and audio as they arrive.
