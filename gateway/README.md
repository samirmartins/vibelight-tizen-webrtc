# VibeLight gateway core

Selected public code from the frozen `26fbbbe` prototype provides Moonlight sessions,
authorization/enrollment, signaling, compressed media, input and Windows service/tray
sources. No old application executable, DLL, private state or signing input is reused.
Integrity records are in [core-import.json](../provenance/gateway/core-import.json).

## Contracts

- Real resolution/FPS/bitrate, range, host-audio and SOPS configuration; absent fields
  keep defaults, while unknown/fractional/overflow values fail. Production builders
  are `MoonlightStreamConfiguration.cpp` and `SunshineLaunchQuery.cpp`, exercised
  with the original C Moonlight configuration initializer.
- H.264 4K High and HEVC/AV1 Main10 HDR requests; dav1d 1.5.1 validates AV1 sequence
  headers. Failed HDR validation stops media. HDR color RTP extensions remain
  disabled on the Samsung route; range depends on encoder requests and metadata.
- Mapping/tuning, keyboard/repeat/IME, relative mouse, scroll, rumble and input release.
  `video.refreshRateX100` accepts 2000–24000; absence keeps FPS×100. Callback-based
  estimates do not measure physical panel refresh.
- `resumeOnly` recovery requires the same running application; it never launches or
  cancels another app. Synthetic sources do not advertise recovery. See the
  [client contract](../client/gateway/README.md).
- Dual-stack listener, LAN IPv4/IPv6 filtering and default port 8000. With the gateway
  stopped, `--manage --port=8123` persists the selection for normal launches/startup;
  view/copy and UDP announcements report the effective value.
- Moonlight supplies poor/okay `connection-status`; NVHTTP serverinfo supplies
  `gateway-status.hostMac`. The TV sends WoL using its canonical helper, not this EXE.

## Verification and build

```sh
python3 tools/verify_gateway_import.py
python3 tools/run_gateway_checks.py
```

The legacy unit/probe runner compiles Linux UBSan tests, never the Windows product.
It requires its explicitly verified OpenSSL/dav1d test caches in the parent workspace.
`--js-only` reuses a probe only when input and binary hashes match; `--native-only`,
`--js-suite` and `--native-group` select consumers. See [build guidance](../docs/BUILD.md)
for normal native development dependencies and the actual Windows cross-build.

The Windows EXE has been cross-compiled and linked locally. Runtime service/tray,
DPAPI/ACL, HTTPS/pinning, pairing and media still require Windows/TV acceptance.
Approved LAN WS/enrollment is separate from HTTPS/pinning to VibeShine: an advertised
fingerprint is not TLS authentication.

[Dependencies](DEPENDENCIES.json) · [Upstream](UPSTREAM.json) ·
[Notices](THIRD_PARTY_NOTICES.md) · [Acceptance limits](../docs/COMPATIBILITY.md).
The upstream packaging inventory is historical, not the inventory of our static EXE.
