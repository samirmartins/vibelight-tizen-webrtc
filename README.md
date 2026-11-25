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

- Builds an unsigned Tizen WGT and a static Windows x64 gateway EXE.
- Automated tests cover protocol, input, lifecycle, translations and UI. End-to-end
  testing on a real Windows PC and TV is still pending, so device compatibility,
  latency and smoothness are not proven.
- WASM-only controls with no WebRTC equivalent (frame pacer, EMSS game mode, adaptive
  audio-jitter ceiling, native-only diagnostics) are intentionally absent; see
  [compatibility limits](docs/COMPATIBILITY.md).

## Build

See [docs/BUILD.md](docs/BUILD.md). The TV package uses its own identity
(`VibeLightR.WebRTC`) so it installs beside the WASM app; sign it with your own Tizen
profile. The gateway EXE is a standalone executable, not an installer.

## License

GPL-3.0; see [LICENSE](LICENSE), [third-party notices](THIRD_PARTY_NOTICES.md) and
[provenance](provenance/README.md).
