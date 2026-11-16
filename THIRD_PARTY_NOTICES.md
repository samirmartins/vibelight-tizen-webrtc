# Third-party notices

The client and gateway are distributed under GNU GPL version 3. See [LICENSE](LICENSE).
The following records retain attribution for reused sources and reviewed protocol
contracts; the upstream VibeShine web application is not imported.

## VibeShine / Sunshine

- Project: [Nonary/vibeshine](https://github.com/Nonary/vibeshine).
- Version: 2.0.6, commit `9c02f262a799acd2733c203cbb7c4e59a55dd8fc`.
- License: [GNU GPL v3](https://github.com/Nonary/vibeshine/blob/9c02f262a799acd2733c203cbb7c4e59a55dd8fc/LICENSE).
- Attribution: VibeShine and Sunshine contributors. Upstream files inspected here
  have no additional individual copyright notices to transplant.
- Sources: `src/confighttp.cpp`, `src/webrtc_stream.cpp`,
  `src_assets/common/assets/web-legacy/services/webrtcApi.ts`,
  `src_assets/common/assets/web-legacy/utils/webrtc/client.ts` and `input.ts`.
- Historical direct-host adapter (retired, not distributed): endpoint/message field names, offer/answer/ICE sequencing,
  ordered input channel without retransmissions, HEVC transport policy,
  receive-only media and full-list codec preference reordering.
- The 15 November increment also adapts the existing CSRF endpoint/header and
  identity binding from the outer route guards in `src/confighttp.cpp`.
- Local changes: dependency injection, bounded validation, cancellation/cleanup,
  safe error codes, no automatic stats/logging, no automatic codec downgrade,
  no imported receiver delay/pacing hints or web UI. Not an upstream endorsement.

Native WebRTC is supplied by the runtime/browser, not bundled by this increment.
The [W3C WebRTC Recommendation, 13 March 2025](https://www.w3.org/TR/2025/REC-webrtc-20250313/)
is an API reference, not copied implementation code. The selected Tizen/gateway core is now imported as described below.
The VibeLight presentation layer and isolated Wake helper are included as described
below; original notices and dependencies are preserved.

## Reused gateway and client services

- Immediate source: the supplied local prototype, frozen at
  `26fbbbe53bab7b524d55dc96f637933e645087fb`, GPL-3.0.
- Original upstream: [tsoas/moonlight-webrtc-tizen](https://github.com/tsoas/moonlight-webrtc-tizen/tree/8c23360b889e9e7d4e8dabc4f80f060af7841f44),
  revision `8c23360b889e9e7d4e8dabc4f80f060af7841f44`, GPL-3.0.
  Attribution: Moonlight WebRTC, Moonlight, BrightCraft Moonlight Tizen and their
  contributors; original copyright notices are retained in the selected sources.
- Imported: `gateway/src`, Windows resource sources, selected core tests and
  service-only `client/gateway` modules. No old TV HTML/CSS/bootstrap or diagnostic
  collector was imported. The VibeLight presentation layer is integrated separately.
- [Exact import/adaptation manifest](provenance/gateway/core-import.json),
  [original upstream attribution](gateway/UPSTREAM.json),
  [retained license](gateway/LICENSE) and [retained notices](gateway/THIRD_PARTY_NOTICES.md).
- Local adaptations: wait for host streaming and native playback before input;
  deterministic cancellation/disposal; reject unknown or truncated configuration.
- Five vendor sets are retained byte-for-byte at their frozen revisions:
  moonlight-common-c (GPL-3.0), ENet and nanors (MIT), libdatachannel headers
  (MPL-2.0) and nlohmann-json (MIT). Original license files remain alongside them.
  [Dependency locks](gateway/DEPENDENCIES.json) identify exact revisions.
- Historical upstream runtime/installer notices do not describe a deliverable
  generated here. No delivered EXE, DLL, VC redistributable, private state or
  signing material is bundled by this increment.

The OpenSSL development package used only by Linux unit tests is Debian
`libssl-dev 3.5.7-1~deb13u3` (Apache-2.0), with archive hash verified before use;
headers/cache remain unversioned. It was extracted without package installation
and does not select the future Windows runtime. Native test commands/results and
limits are recorded in the project context.

## Configuration propagation increment

The existing Moonlight configuration and Sunshine launch-query builders were
extracted into `MoonlightStreamConfiguration.cpp` and `SunshineLaunchQuery.cpp`.
Original provenance remains the frozen gateway source; the import manifest links
the extracted files back to those sources. Local changes carry full-range color,
PC audio and SOPS choices, 480p/30 FPS and a 500 kbps minimum. Tests call the original
vendored Moonlight C initializer and the actual production builders.

[Moonlight Qt v6.1.0](https://github.com/moonlight-stream/moonlight-qt/tree/v6.1.0),
[GPL-3.0](https://github.com/moonlight-stream/moonlight-qt/blob/v6.1.0/LICENSE), was
consulted for the existing shared launch/resume query pattern and audio/SOPS
parameter semantics. No Qt application, dependency or UI was imported.

## Canonical presentation layer

`ui/` contains 43 unmodified presentation files from the VibeLight 4.0.4 reference
(`b9d27ad49874384737c49862715cba9b44999b1b`): `wasm/index.html`, CSS, fonts,
images/flags, jQuery/Material bundles and the bundled menu localization. They keep
their original GPL-3.0 licensing and the retained controller-art license/notice
files (`controller-dualsense-LICENSE.txt`, `controller-art-NOTICE.txt`). No
platform logic, WASM player, network or native source was imported, except the
canonical `wasm/platform/navigation.js` engine (imported verbatim) and the three
settings helpers ported from `index.js` into `client/gateway/ui/settings-navigation.mjs`.
The manifest records sources, hashes and exclusions, plus the single recorded
insertion in `ui/index.html` that loads the local bootstrap; removing it restores
the pinned bytes.

`client/gateway/ui/library-screen.mjs` reuses the canonical app card markup and
ids (`.game-container`, `.console-card-title`, `.console-card-badge`) from
`wasm/platform/console-library.js` and `wasm/index.html` (GPL-3.0) with the local
LibraryStore and an injected gateway client.

`client/gateway/ui/hosts-screen.mjs` reuses the canonical host card/add-host dialog
markup and ids from `wasm/index.html`/`index.js` (same reference commit, GPL-3.0)
with the local trust/pairing services; the Sunshine PIN text is not reproduced
because the gateway authorizes the TV on the PC.

`client/gateway/ui/controller-mapping-menu.mjs` reuses the dialog markup, ids and
labels of the canonical `wasm/platform/controller-mapping-menu.js` (same reference
commit, GPL-3.0) with the local mapping/tuning services. Test mode and family switching were
re-adapted on top of MappingTestSession and a dialog-scoped pad poller; the
original globals were not imported.

## Codec/HDR and controls increment

- [dav1d](https://code.videolan.org/videolan/dav1d), version 1.5.1 (Debian
  `1.5.1-1`), BSD-2-Clause plus the Alliance for Open Media Patent License 1.0.
  Only the public `dav1d_parse_sequence_header` entry point is used to read AV1
  sequence headers for Main10/4:2:0 HDR validation; no decoder context, frame,
  thread or pixel buffer is created, and libdav1d is not bundled in this tree.
  License text retained in [gateway/licenses/dav1d.txt](gateway/licenses/dav1d.txt).
  Declared in [vcpkg.json](gateway/vcpkg.json); the local Windows source build
  pins its public source archive in [build-tool locks](tools/windows/build-tools.lock.json).
- Axis/trigger shaping in `gateway/src/moonlight/input/ControllerTuning.h` and the
  tuning-profile client helper are ports of the canonical VibeLight 4.0.4
  formulas (`wasm/gamepad.cpp`, `wasm/platform/controller-tuning.js`), GPL-3.0 with
  the project reference commits recorded in the import manifest.
- The display cadence estimator (`client/gateway/src/display-refresh.mjs`) ports the
  sampling/snap/fallback logic of the canonical `wasm/platform/display.js` at the
  same reference commit, GPL-3.0. Presentation telemetry, audio telemetry and the
  video-frame observer were not imported; only the cadence estimate is used.
- The headless stream menu (`client/gateway/src/stream-overlay.mjs`) is adapted from
  the canonical `wasm/platform/stream-overlay.js` and `stream-session.js` at
  `b9d27ad49874384737c49862715cba9b44999b1b`, GPL-3.0: action set, confirmation
  default, suppression mask and release-after-neutral timing. The DOM, focus
  manager, i18n bindings and TV-volume calls were not imported; the service takes
  injected dependencies instead. `client/gateway/ui/stream-menu.mjs` rebuilds the
  same overlay ids/classes and `focus-manager.mjs` is a direct port of the canonical
  focus helper (single list, `hovered` class, no timers/listeners).
- Native tests use Debian `libdav1d-dev`/`libdav1d7` 1.5.1-1 arm64 packages,
  hash-verified and extracted without installation; they remain unversioned and do
  not select the Windows runtime. AV1 fixtures are regenerated by the documented
  ffmpeg command in `gateway/tests/fixtures/README.md`.


## Packaged Wake-on-LAN helper

The packager reuses the canonical VibeLight 4.0.4 `moonlight-wasm.js`, memory,
WASM and pthread worker from the user-provided reference WGT (GPL-3.0, with the
Emscripten MIT/UIUC notices retained in the worker). `wol-module.js` is generated
by enclosing that exact glue in `packaging/wol-module.template.js`; its reviewed
SHA-256 is pinned in `tools/package_wgt.py`. The original glue/WASM/worker bytes
are also preserved for pthread startup. These helper resources are retained in `resources/wake/` with a content manifest;
they contain no package signatures or private identities. The wrapper scopes legacy globals and suppresses input callback
registration only for this Wake runtime; it does not change the socket binding.

## JavaScript delivery tools (development only)

- [esbuild](https://github.com/evanw/esbuild/tree/v0.25.12), **0.25.12**, MIT,
  Copyright (c) 2020 Evan Wallace. Converts the local UI bundle to the explicit
  Chromium 69 syntax target. It does not provide WebRTC or run in the TV app.
  [License](licenses/build-tools/esbuild-LICENSE.txt).
- [Acorn](https://github.com/acornjs/acorn/tree/8.15.0), **8.15.0**, MIT,
  Copyright (C) 2012–2022 by various contributors (see the license for attribution).
  Independent ES2018 parser used by local validation only.
  [License](licenses/build-tools/acorn-LICENSE.txt).
- Exact npm versions, platform packages and integrity hashes are pinned in
  `package-lock.json`. Install outside the checkout with `node tools/setup-js.mjs`; no tool code or npm runtime is required by the TV application.

## Windows source build

The local source build uses the exact revisions and content manifests in
[dependency locks](tools/windows/sources.lock.json) and
[build-tool locks](tools/windows/build-tools.lock.json). OpenSSL, curl, pugixml,
libdatachannel, libjuice, libsrtp, plog and usrsctp retain their upstream licenses.
Sources and build caches stay outside this checkout; packaging copies the actual
license notices into the external installation-support directory.
