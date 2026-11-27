<p align="center">
  <img src="packaging/webrtc-icon.png" alt="VibeLight WebRTC" width="240">
</p>

# VibeLight WebRTC for Samsung Tizen

> **Very experimental.** For a client that just works, use
> **[VibeLight (WASM)](https://github.com/samirmartins/vibelight-tizen)**.

Game streaming from a Windows PC to a Samsung TV over WebRTC, with an interface in English, Brazilian Portuguese
and Spanish:

```text
Unmodified VibeShine on Windows → VibeLight gateway → WebRTC → Samsung TV
```

## Getting started

You need a Samsung TV with Tizen 5.5 or newer and a Windows PC with VibeShine (or Sunshine) on the same network.
Download both files from the [latest release](https://github.com/samirmartins/vibelight-tizen-webrtc/releases/latest):

1. **TV:** install the `.wgt` file, as in the [installation guide](INSTALLATION.md).
2. **PC:** also run the gateway (`.exe`), and keep it running while you play.
3. Pair the TV in the gateway.

## Build

See [docs/BUILD.md](docs/BUILD.md).

## License

GPL-3.0; see [LICENSE](LICENSE), [third-party notices](THIRD_PARTY_NOTICES.md) and [provenance](provenance/README.md).
