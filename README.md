# VibeLight WebRTC for Samsung Tizen

> **Very experimental.** This is a research client, not a finished product. If you just
> want a Moonlight client that works on your Samsung TV, use
> **[VibeLight (WASM)](https://github.com/samirmartins/vibelight-tizen)** instead.

A controller-first game-streaming client for Samsung Tizen TVs with the VibeLight
interface in English, Brazilian Portuguese and Spanish. The stream travels over WebRTC:

```text
Unmodified VibeShine on Windows → VibeLight gateway (Moonlight/GameStream) → WebRTC → Samsung TV
```

The Windows gateway is part of this project and does not patch VibeShine. The TV app
uses native WebRTC; a small WASM helper is kept only for Wake-on-LAN.

## Status

- Builds an unsigned Tizen WGT (Normal, and ForceGM which requests the panel's Game Mode) and a static Windows x64 gateway EXE.
- Automated tests cover protocol, input, lifecycle, translations and UI. End-to-end
  testing on a real Windows PC and TV is still pending, so device compatibility,
  latency and smoothness are not proven.
- Target is Tizen 5.5 / Chromium 69. Codecs, HDR, surround and rumble must be validated on the actual TV and host.
- WASM-only controls with no WebRTC equivalent are intentionally absent and never faked: the native frame pacer, EMSS game
  mode, the adaptive audio-jitter ceiling and native-only diagnostic sources. Missing diagnostic values show as unavailable.
- The package has its own identity (`VibeLightR.WebRTC`) so it installs beside the WASM app without touching its pairing,
  preferences or signing material.

## Security

Use it only on a network you trust.

- The TV and the gateway negotiate over plain `ws://`. Signaling is not encrypted, so another device on the same network
  could read or alter it. The gateway accepts only local-network addresses and each TV must be approved once on the PC, but
  the identity fingerprint sent over `ws://` is not TLS and does not protect against an attacker already on that network.
- The signaling server does not check the WebSocket `Origin` header.
- The gateway reaches VibeShine over HTTPS pinned to the host certificate.
- The widget and the gateway EXE are unsigned.
- Do not forward the gateway port to the internet.

## Build

See [docs/BUILD.md](docs/BUILD.md). Sign the WGT with your own Tizen profile; the gateway EXE is a standalone executable,
not an installer.

## License

GPL-3.0; see [LICENSE](LICENSE), [third-party notices](THIRD_PARTY_NOTICES.md) and
[provenance](provenance/README.md).
