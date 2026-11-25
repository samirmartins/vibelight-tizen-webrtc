# VibeLight WebRTC for Samsung Tizen

> **Very experimental.** For a client that just works, use
> **[VibeLight (WASM)](https://github.com/samirmartins/vibelight-tizen)**.

Game streaming to Samsung TVs with the VibeLight interface (English, Brazilian Portuguese, Spanish) over WebRTC:

```text
Unmodified VibeShine on Windows → VibeLight gateway → WebRTC → Samsung TV
```

## Status

- Not yet tested end to end on a real Windows PC and TV. Target: Tizen 5.5 / Chromium 69.
- WASM-only controls with no WebRTC equivalent are absent.
- Installs beside the WASM app.

## Build

See [docs/BUILD.md](docs/BUILD.md).

## License

GPL-3.0; see [LICENSE](LICENSE), [third-party notices](THIRD_PARTY_NOTICES.md) and [provenance](provenance/README.md).
