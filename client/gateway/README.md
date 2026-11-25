# WebRTC client services

Services that connect the VibeLight interface (`ui/app-shell.mjs`, bundled as a classic script) to the gateway. Identity
`VibeLightR.WebRTC`; target Tizen 5.5 / Chromium 69 / ES2018 (esbuild transforms syntax, no WebRTC emulation).

| Area | Behavior |
|---|---|
| Session | Input starts only after the host streams and media is ready; Cancel/dispose invalidate pending work |
| Play/Resume | Resume the same app; switching needs confirmation |
| End game | Wait for host `stopped`/`failed`; media closing is not confirmation; a 150 s wait means unknown outcome, no automatic retry |
| Fatal failure | Cancel panel, recoverable library, diagnostics finalized once; no automatic host quit |
| Recovery | `resume-v1`: new authenticated connection and `resume-session` for the same app and settings; up to three attempts (0.5/1.5/3 s, 15 s each, 45 s budget); never launches, switches or quits |
| Preferences | Validated before launch (480p–4K, 30/60 FPS, 0.5–150 Mbps, 2/6/8 channels, HDR, full range); absent fields keep defaults, bad ones fail |
| Input | Xbox/PlayStation/Nintendo mapping and tuning, relative mouse, keyboard/IME; button edges go on the unordered gamepad channel and the reliable control channel with one sequence, the gateway deduplicates |
| Low latency | Receiver `jitterBufferTarget`/`playoutDelayHint` and a 10 ms video floor are best-effort hints; stereo Opus is offered at 10 ms and slower or duplicate packetization is rejected |
| Endpoints | Private IPv4, local IPv6 and LAN names, ports 1–65535 (default 8000, e.g. `[fd12:3456::10]:8123`); discovery scans the IPv4 subnet at port 8000 plus saved ports, anything else is entered by hand |
| Diagnostics | Opt-in per session; OFF adds no instrumentation; ten summaries stay on the TV, no upload; RTT/buffer/decode are not input-to-photon |
| Updates | Menu-only metadata check, see [RELEASES.md](../../packaging/RELEASES.md) |
| Wake-on-LAN | A private factory over the hash-verified WASM helper; real Tizen UDP still needs acceptance |

Build and tests are in [BUILD.md](../../docs/BUILD.md); the other side is the [gateway](../../gateway/README.md).
Browser fixtures use synthetic media, so they do not prove Samsung media, Windows service behavior, audio quality or latency.
