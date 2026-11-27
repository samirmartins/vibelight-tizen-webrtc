# Build layout

Every local or generated input and output lives in a parent workspace:

```text
workspace/
  vibelight-tizen-webrtc/   source checkout
  local-data/
    dependencies/           verified native build inputs
    node_modules/           pinned JavaScript build tools
    install-support/        current artifact notices and metadata
    build/, cache/          regenerable
    evidence/               only for an actual check run
  VibeLight-WebRTC-SamirMartins-<version>.wgt, .exe, SHA256SUMS
```

Candidates are named `VibeLight-WebRTC-<label>-<version>.wgt` and `.exe` (`python3 tools/candidate_name.py wgt|exe`);
the label is `candidateLabel` in `packaging/release-channel.json` and the version is in `packaging/config.xml`. The update
notice looks for exactly these names ([RELEASES.md](../packaging/RELEASES.md)), so publish them unrenamed. Neither the WASM
checkout nor the old prototype is needed to package this client; `resources/wake/` holds the hash-verified Wake helper.
The helper is rebuilt only when its source changes, with [tools/wake/build.sh](../tools/wake/build.sh); then update
`resources/wake/manifest.json` and the glue hash in `tools/package_wgt.py`, and run `test/wol-helper-browser.cjs`.

## JavaScript and TV widget

Needs Node 18+, npm and Python 3.12+. From this checkout:

```sh
node tools/setup-js.mjs          # pinned tools outside the checkout; matching ones are reused
node tools/bundle_ui.mjs
node test/tizen-compatibility.test.cjs && node test/ui-bundle.test.cjs && node test/ui-baseline.test.cjs
python3 test/package-assets.test.py && python3 test/package-identity.test.py && python3 test/candidate-name.test.py
python3 tools/package_wgt.py     # the only widget; it asks for Samsung's WebRTC game mode
```

The widget goes to the parent directory and its manifest to `local-data/install-support/`. `VIBELIGHT_WORKSPACE` selects
another workspace and `VIBELIGHT_ARTIFACT_DIR` an external output folder; output inside this checkout is rejected. The WGT is
unsigned: sign it with your own Tizen profile.

## Windows x64 gateway from Linux

Needs Docker and network for the first source download. Create the toolchain image once, then build:

```sh
docker build -f tools/windows/Dockerfile -t vibelight-webrtc-windows-toolchain:local .
python3 tools/windows/acquire_sources.py
bash packaging/windows/build-docker-local.sh
```

Sources are pinned by content manifest and build tools by SHA-256. Compilation runs in a container without network, with
sources mounted read-only, and links the gateway statically; nothing is launched. The EXE goes to the workspace, licenses to
`local-data/install-support/`. `VIBELIGHT_BUILD_DIR` and `VIBELIGHT_ARTIFACT_DIR` select external paths. Details:
[packaging/windows/README.md](../packaging/windows/README.md).

## Candidate build and finish

Build into a scratch folder first (`<scratch>` is `<workspace>/local-data/build/candidate-<version>`, passed to the finisher); only
`tools/finish_candidate.py` changes the workspace root, and only after its audit passes. Nothing is signed, installed, run or
published, and a build never changes the version.

1. Clean tree; run the JS and Python suites (`node --test client/gateway/tests/*.test.mjs test/*.test.cjs`, `test/*.test.py`)
   with the probe from `python3 tools/build_protocol_probe.py` in `VIBELIGHT_PROTOCOL_PROBE`. After changing a recorded
   gateway or UI file, refresh its hash in `provenance/gateway/core-import.json` in the same commit; the committed
   `client/gateway/ui/app.bundle.js` must match `node tools/bundle_ui.mjs`.
2. Widget, from the commit being reported (it becomes the build id inside):
   `VIBELIGHT_ARTIFACT_DIR=<scratch> python3 tools/package_wgt.py`.
3. EXE on x86-64: `VIBELIGHT_ARTIFACT_DIR=<scratch> bash packaging/windows/build-docker-local.sh`.
   On an arm64 board: `DOCKER=docker VIBELIGHT_ARTIFACT_DIR=<scratch> bash packaging/windows/build-docker-arm64.sh`
   (`DOCKER` is the Docker command, for example `sudo docker`; the script mounts a native `ninja` over the x86-64 one and uses
   the build folder `windows-local-arm64`; the first run takes about 40 minutes on four cores, later runs only relink).
4. `python3 tools/finish_candidate.py <scratch>` audits the EXE (64-bit Windows GUI program) and the widget (GameMode variant, Game
   Mode request, no private key or personal path, nothing stale against the product and gateway sources), then replaces
   the root files and `SHA256SUMS` by renaming staged copies and moves older root candidates to
   `local-data/build/previous-candidates/`. A refusal changes nothing.
   Private names or folders to refuse are not kept in the source: list them in `VIBELIGHT_PRIVATE_TERMS` (comma separated).

Before publishing run `python3 tools/security_scan.py --history` (same variable): it reads tracked files, every added line and
every commit message for secrets, tokens, home paths, e-mail addresses, private terms, agent or key files and non-noreply
identities, and prints findings without the secret. Mark a fixture line with `security-scan: allow`.

Traps: a compile error in the Windows code only appears in step 3, so fix it in the sources, never in the build folder. The
`-Wl,--wrap=udp_sendto` and `-Wl,--wrap=SSL_set_tlsext_use_srtp` hooks (`gateway/src/platform/WindowsUdpSendHook.cpp`,
`SrtpProfileHook.cpp`, the second puts AES-128-GCM first) must stay in the executable's own sources, not a static library. Rebuild the bundle with the esbuild package of the running machine.

## Regression coverage

The parity tests read pinned commits of [VibeLight WASM](https://github.com/samirmartins/vibelight-tizen) from
`VIBELIGHT_WASM_REPOSITORY` (default: a `vibelight-tizen` checkout beside the workspace); without it they report skipped.
`test/tizen-compatibility.fixture.html` needs `VIBELIGHT_LEGACY_RUNTIME=1`.

```sh
cmake -S . -B ../local-data/build/native-tests -DBUILD_TESTING=ON
cmake --build ../local-data/build/native-tests --parallel
ctest --test-dir ../local-data/build/native-tests --output-on-failure
VIBELIGHT_PROTOCOL_PROBE="$(realpath ../local-data/build/native-tests/bin/ProtocolBridgeProbe)" \
  node --test client/gateway/tests/*.test.mjs test/*.test.cjs
```

The native graph needs OpenSSL and dav1d development packages and registers every portable suite. Options:

- `-DVIBELIGHT_RTC_TEST_SOURCES=<workspace>/local-data/dependencies/windows-cache/windows-sources` adds the NACK suite (four
  unmodified libdatachannel files from the offline bundle); without it that suite is reported unavailable.
- `-DVIBELIGHT_RTC_LOOPBACK_TEST=ON` (with the same root, Linux) builds the production media sender against libdatachannel
  for `WebRtcMediaSender` and `WebRtcTransportSend` (two loopback peers, injected socket errors, SRTCP NACK repair).
- `-DDAV1D_INCLUDE_DIR=… -DDAV1D_LIBRARY=…` for other dav1d builds; sanitizers through `CMAKE_C_FLAGS`/`CMAKE_CXX_FLAGS`
  `-fsanitize=address,undefined` plus the same linker flag. `tools/build_protocol_probe.py` is the protocol-only GCC/UBSan
  alternative. Local WebSocket fixtures may need the `ws` package or `VIBELIGHT_WS_FIXTURE_MODULE`.
- Browser fixtures need Chromium (`MOONLIGHT_TEST_CHROME`) and write to an external `MOONLIGHT_TEST_OUTPUT`, e.g.
  `VIBELIGHT_BROWSER_FIXTURE=menu-background.fixture.html MOONLIGHT_TEST_OUTPUT=../local-data/evidence/menu-background node test/app-shell-browser.cjs`.

`AudioLocalLoss` runs the production Moonlight audio source with its real queue and an injected crypto result; backpressure
checks use the real queue primitive with a blocked test sender; `HdrColorValidation` uses AV1 CICP fixtures through dav1d
(HEVC verifies Main10 only). None of this exercises UDP/FEC, real cryptography, throughput or the TV.

`node test/playout-bench-browser.cjs` (loopback build) runs the production tracks and sender against the real client in a
local Chromium and writes `local-data/evidence/playout-bench/playout-<VIBELIGHT_BENCH_LABEL>.json` (receive-to-present
p50/p95, jitter buffer, decode time, cadence). It is a before/after tool for one machine, not a latency claim. Variables:

| Variable | Effect |
|---|---|
| `VIBELIGHT_BENCH_JITTER_MS=N` | delay each video frame by a seeded 0–N ms |
| `VIBELIGHT_BENCH_VIDEO_KBPS=N` | clip bitrate (default 12000) |
| `VIBELIGHT_BENCH_NOISE=N` | temporal noise so keyframes approach the VBV size |
| `VIBELIGHT_BENCH_PACE_MBPS=N` (+ `_PACE_INTERVAL_MS`) | add libdatachannel's `PacingHandler` to the video track |
| `VIBELIGHT_BENCH_PLAYOUT_MAX_MS=N` | raise the playout-delay maximum |
| `VIBELIGHT_BENCH_SPLIT_THREADS=1` | send audio and video from two threads, report per-call durations |
| `VIBELIGHT_BENCH_LINK_MBPS=N` (+ `_LINK_LOSS_PCT`, `_LINK_QUEUE_MS`) | route both media through one bench-only bottleneck FIFO (`gateway/tests/BenchLink.h`) with seeded loss and tail drop |

Automated fixtures never replace Windows or TV acceptance.
