# WebRTC client services

Selected prototype services are integrated with the canonical WASM 4.0.4 interface
through `ui/app-shell.mjs` and a classic bundle. The former direct REST experiment
is not an active route or fallback.

## Active contracts

| Area | Behavior |
|---|---|
| Session | Wait for host streaming and ready media before enabling input; Cancel/dispose invalidate pending work |
| Play/Resume | Resume the same app; switching requires confirmation and `switch-session` |
| End game | Wait for host `stopped`/`failed`; media closure does not confirm quit. A 150 s wait means unknown outcome, without automatic retry |
| Fatal failure | Cancel/controller panel, recoverable library and diagnostics finalized once; no automatic host quit |
| Preferences | Validate before preparation/launch; migration fills only absent defaults and preserves saved choices |
| Mapping/tuning | Xbox/PlayStation/Nintendo profiles, v1 migration, session snapshot; edit/test only in menus |
| Mouse/keyboard | First click captures without forwarding; unscaled relative movement, repeat/UTF-8/IME, wheel and release on lost focus/capture. Keyboard is independent of Pointer Lock |
| Overlay | Resume, volume/mute, Statistics, Disconnect and confirmed End game with No selected; mask input until neutral, capped at 1.5 s |
| Menus | D-pad/sticks, filters/pages, header, dialogs, favorites, Guide/quick help; canonical 16 ms cadence |
| Low-latency media | On each receiver, feature-detected `jitterBufferTarget`/`playoutDelayHint` is set to zero; this is a best-effort hint, not the accepted adaptive-jitter ceiling. Stereo offers advertise 10 ms Opus packetization; the client rejects slower or duplicate packetization attributes. Opt-in statistics also query MediaCapabilities for the negotiated codec; unsupported or unknown results are reported, never used to change SDP. |
| Controller input | Button edges are mirrored on the unordered gamepad channel for latency and on the reliable control channel as fallback; both copies share the sequence and the gateway deduplicates them |

Requests cover 480p–4K, 30/60 FPS, 0.5–150 Mbps, 2/6/8 audio channels, HDR,
`video.fullRange`, `audio.playHostAudio` and `optimizeGames`. Absent fields retain
legacy defaults; malformed/unimplemented choices fail explicitly. The probe checks
Moonlight fields and actual launch/resume query builders, not just status echo.
`display-refresh.mjs` measures menu callbacks for `video.refreshRateX100`; it is not
a panel measurement.

## Recovery and network

Recovery requires `sessionRecovery: resume-v1`, a new authenticated connection and
`resume-session` for the same app/settings/identity. At most three attempts use
0.5/1.5/3 s intervals, 15 s per attempt and a 45 s gameplay budget. Recovery excludes
initial connection, Disconnect/End game and hidden apps. No launch/switch/quit,
new pairing or downgrade occurs. It rebuilds the peer instead of relying on the
incomplete libdatachannel 0.24.5 ICE restart. Input waits for neutral state;
diagnostics keep one summary and pause/rebase during recovery. OFF stays OFF.
Only one Cancel panel is visible; overlay/statistics do not overlap it.

Endpoints accept validated private IPv4, local IPv6, private IPv4-mapped addresses
and LAN hostnames; ports are 1–65535, default 8000. Example: `[fd12:3456::10]:8123`.
Public/ambiguous addresses and `%zone` are rejected; prefer IPv6 ULA. Browser DNS
resolves names. Discovery is a bounded IPv4 subnet scan at 8000 plus saved ports;
IPv6 and unknown custom ports require an initial manual entry. Deduplicate by host+port.

## Diagnostics, warnings and Wake-on-LAN

Explicit overlay activation only; OFF has no extra application instrumentation.
Allowlisted getStats/playback sources include units/coverage, with `--` for missing
values. No raw report, address, ICE candidate or certificate is stored. Ten summaries
remain on the TV, with comparison/deletion and no upload; hiding the overlay keeps
recording. RTT/buffer/decode are not input-to-photon. rVFC/Encoded Transform support
must be verified; API presence does not prove actual frame delivery.

Poor/okay Moonlight connection warnings are distinct from fatal errors and obey
`disableWarnings`. The [release channel](../../packaging/RELEASES.md) checks metadata
only in the library, with a 5 s timeout, passive 60 s interval and no periodic polling.
Leaving the library, Settings/startup/hide cancel the request. Offline/404/403 are
silent. Update identity and cache belong to this WebRTC product only.

Wake-on-LAN loads a private factory from the hash-verified 4.0.4 helper. It suppresses
legacy input registration before main, waits for post-main readiness and preserves
WASM/worker/UDP bindings. Samsung APIs stay in the main context, workers are cleaned
up and retry is available. Real Tizen UDP still requires acceptance.

## Package and tests

Identity: `VibeLightR` / `VibeLightR.WebRTC`; Tizen 5.5, Chromium 69/ES2018. esbuild
transforms syntax; helpers replace newer Object APIs and supply a missing globalThis.
There are no prototype patches or WebRTC emulation.

```sh
node tools/setup-js.mjs
node tools/bundle_ui.mjs
node test/tizen-compatibility.test.cjs
node test/ui-bundle.test.cjs
node test/wol-bridge.test.cjs
node test/wol-module.test.cjs
node test/wol-isolation-browser.cjs
python3 test/package-assets.test.py
python3 test/package-identity.test.py
python3 tools/package_wgt.py --check
```

Run from the repository root. All generated output stays in the parent workspace.
Browser fixtures use synthetic media/glue/UDP; parser checks and file:// boot do not
prove Samsung media, Windows service behavior, audio quality or physical latency.
[Gateway](../../gateway/README.md) · [Import](../../provenance/gateway/core-import.json)
· [Notices](../../THIRD_PARTY_NOTICES.md) · [GPL-3.0](../../LICENSE).
