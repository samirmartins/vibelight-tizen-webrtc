# Changelog

All notable changes to this project will be documented in this file.

## v0.1.1

Released 2026-11-26. Changes since v0.1.0. See the [release notes](RELEASE_NOTES.md) for the concise summary.

### Changed

- Wake-on-LAN uses a small module of its own instead of the whole streaming module. It makes the same network calls as
  before; it has not been confirmed on a TV yet.
- The license texts of the third-party code are carried inside both widgets and the gateway.

### Removed

- The widgets no longer include OpenSSL 1.1.1d, libcurl or the streaming code that came with the old Wake helper.

### Dependencies

- Wake helper built with Samsung's Emscripten SDK 1.39.4.7 from the unchanged VibeLight (WASM) 4.0.7 sender.

## v0.1.0

Released 2026-11-26. First release. See the [release notes](RELEASE_NOTES.md) for the concise summary.

This is a very experimental release. For a client that just works, use
[VibeLight (WASM)](https://github.com/samirmartins/vibelight-tizen).

### Added

- Game streaming from a Windows PC running VibeShine (or Sunshine) to a Samsung TV over WebRTC. The VibeLight gateway,
  a Windows program, sits between the PC and the TV; the host is not modified.
- The VibeLight interface in English, Brazilian Portuguese and Spanish, with the menus, navigation and wording of
  VibeLight (WASM) 4.0.7: PC list, game library, settings, stream menu and guide. Controls with no WebRTC equivalent
  (frame pacing, ultra-low video latency, audio jitter buffer) are not offered.
- Pairing with Sunshine by PIN, and approval of each TV in the gateway. The TV finds the gateway on the local network or
  takes its address and port.
- A gateway window in the same three languages, following Windows or your choice: guided setup, the stream being served,
  the address for the TV, the authorized TVs with their names and times (rename or revoke), startup options and a tray
  menu.
- Video at 480p, 720p, 1080p, 1440p and 4K, at 30 or 60 FPS, in H.264, HEVC or AV1, with HDR (HEVC or AV1 Main 10)
  and a selectable bitrate.
- Stereo, 5.1 and 7.1 surround audio, and the option to keep playing the sound on the PC.
- Gamepads with rumble, with PlayStation, Xbox and Nintendo identification and button names, controller mapping and
  tuning, mouse emulation, and the TV remote, Magic Remote and on-screen text input.
- Wake-on-LAN and wake and play: when the PC is off, Play can turn it on and start the game once it answers. The gateway
  shows whether it knows the PC's network adapter, which waking needs.
- Statistics on the TV that stay on the TV, a diagnosis history with comparison between sessions, and connection
  warnings. Statistics are never sent anywhere.
- New release notices: on the TV in the PC library, and on the PC once a day only if you turn it on. Both read public
  GitHub release data; nothing is downloaded or installed.
- A small log on the PC, with addresses and identifiers removed.
- Two widgets: Normal, and ForceGM, which also requests the TV panel Game Mode. Both install beside VibeLight (WASM).

### Improved

- Low-latency media path: the browser plays the stream directly, audio uses 10 ms packets, and the gateway forwards
  video and audio as they arrive.
