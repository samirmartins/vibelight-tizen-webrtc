# VibeLight WebRTC for Samsung Tizen

A controller-first game-streaming client with the VibeLight 4.0.4 interface in
English, Brazilian Portuguese and Spanish.

```text
Unmodified VibeShine on Windows → Moonlight/GameStream gateway → WebRTC → Samsung TV
```

The Windows gateway belongs to VibeLight. It does not patch or replace VibeShine.
The TV application uses native WebRTC, without a WASM streaming fallback. A small,
source-verified WASM helper is retained only for Wake-on-LAN.

## Status

Windows x64 cross-compilation and unsigned Tizen packaging are available. Automated
checks cover protocol/configuration builders, input, lifecycle, localization and
UI behavior. End-to-end Windows/TV acceptance is still pending; a successful local
build is not proof of device compatibility, latency or complete physical parity.

The client requests configurable resolution, frame rate, codec, bitrate, color
range and audio layout. H.264, HEVC and AV1/HDR depend on the actual host and TV.
The existing interface includes PC discovery/pairing, library/artwork, Play/Resume,
controller mapping/tuning, relative mouse/keyboard, rumble and local diagnostics.
Diagnostics are opt-in per session. The last ten summaries remain on the TV, with
comparison/deletion and no statistics upload.

Some WASM-specific controls have no technical WebRTC equivalent: its native frame
pacer, EMSS game mode, adaptive audio-jitter ceiling and native-only diagnostic
sources. They are not represented by decorative switches or invented metrics.
See [compatibility and acceptance limits](docs/COMPATIBILITY.md).

## Build and test

See [build instructions](docs/BUILD.md), [Windows build details](packaging/windows/README.md),
[gateway contracts](gateway/README.md) and [client contracts](client/gateway/README.md).
Installer output, dependency caches, test evidence and local state are kept outside
this source checkout. The TV package has its own identity, `VibeLightR.WebRTC`, so
it can coexist with the WASM application. The WGT is unsigned until signed with an
appropriate Tizen installation profile. The gateway executable is not an installer.

## License and provenance

GPL-3.0; see [LICENSE](LICENSE), [third-party notices](THIRD_PARTY_NOTICES.md),
[gateway notices](gateway/THIRD_PARTY_NOTICES.md) and the selected source integrity
records in [provenance](provenance/README.md). Preserve original copyright/license
notices. UI translations and language test data intentionally remain multilingual.
