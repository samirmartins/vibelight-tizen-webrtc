# Build layout

Use a parent workspace for every local or generated input/output:

```text
workspace/
  vibelight-tizen-webrtc/   source checkout
  local-data/
    dependencies/          verified native build inputs
    node_modules/          pinned JavaScript build tools
    install-support/       current artifact notices and metadata
    build/                 created on demand, regenerable
    cache/                 created on demand, regenerable
    evidence/              created only for an actual check run
  VibeLight-WebRTC-SamirMartins-0.1.0.wgt
  VibeLight-WebRTC-SamirMartins-0.1.0.exe
  SHA256SUMS
```

Candidate files use `VibeLight-WebRTC-<label>-<version>.wgt` and `.exe`: the label is
`candidateLabel` in `packaging/release-channel.json`, the version is the widget version in
`packaging/config.xml`, and `python3 tools/candidate_name.py wgt|exe` prints the name. The
packager and the Docker Windows build write these names, and the update notice looks for exactly
these two asset names in a release (`packaging/RELEASES.md`), so candidates are published as they are.

Local plans, private history and installation support do not belong in
the source checkout. Neither the original WASM checkout nor the old prototype is
required to package this client. `resources/wake/` contains the publicly released,
hash-verified helper assets; it contains no package signatures or private identities.

## JavaScript and TV widget

Requirements: Node 18 or newer, npm, Python 3.12 or newer. From this checkout:

```sh
node tools/setup-js.mjs
node tools/bundle_ui.mjs
node test/tizen-compatibility.test.cjs
node test/ui-bundle.test.cjs
node test/ui-baseline.test.cjs
python3 test/package-assets.test.py
python3 test/package-identity.test.py
python3 test/candidate-name.test.py
python3 tools/package_wgt.py
```

`setup-js.mjs` installs the pinned lockfile outside the checkout. Existing matching
tools are reused; mismatched tools are not deleted automatically. The widget is written to the parent directory; its private manifest goes to
`local-data/install-support/`. `VIBELIGHT_WORKSPACE`
selects another parent workspace; `VIBELIGHT_ARTIFACT_DIR` selects an external output
folder. Installer output inside this checkout is rejected. Build/test scratch files
and dependency installs stay under `local-data/`, never at the workspace root.

The WGT is unsigned (the local manifest records `signed: false`). Use the appropriate Tizen installation/signing profile;
packaging does not install, sign, or modify another app's identity.

## Windows x64 gateway from Linux

Requirements: Docker and network access for the initial public-source acquisition.
The existing local toolchain image can be reused. To create it when absent:

```sh
docker build -f tools/windows/Dockerfile -t vibelight-webrtc-windows-toolchain:local .
```

Then:

```sh
python3 tools/windows/acquire_sources.py
bash packaging/windows/build-docker-local.sh
```

Sources are pinned and verified by content manifest; build-tool archives have
locked SHA-256 values. Downloads and compilation remain outside this checkout.
The container has no network access and mounts dependency sources read-only. OpenSSL is built from the pinned source when its
private static prefix is absent. The gateway is linked statically against its
non-system dependencies. No gateway executable or service is launched by the build.

The EXE is written to the parent workspace, with licenses under `local-data/install-support/`
and hashes in `SHA256SUMS`. A detached validation build can set external paths:

```sh
VIBELIGHT_BUILD_DIR=/path/to/workspace/local-data/build/validation \
VIBELIGHT_ARTIFACT_DIR=/path/to/workspace/local-data/evidence/validation \
bash packaging/windows/build-docker-local.sh
```

See [Windows build details](../packaging/windows/README.md).

## Candidate build and finish

Build into a scratch folder first (`<ws>` is the parent workspace, `<scratch>` is `<ws>/local-data/build/candidate-0.1.0`);
only `tools/finish_candidate.py` changes the workspace root, and only after its audit passes. Nothing is signed,
installed, run or published, and the version in `packaging/config.xml` is not changed by a build.

1. Clean tree; run the JS and Python suites (`node --test client/gateway/tests/*.test.mjs test/*.test.cjs`, `test/*.test.py`)
   with the probe from `python3 tools/build_protocol_probe.py` in `VIBELIGHT_PROTOCOL_PROBE`. After changing a recorded
   gateway or UI file, refresh its hash in `provenance/gateway/core-import.json` in the same commit; the committed
   `client/gateway/ui/app.bundle.js` must match `node tools/bundle_ui.mjs`.
2. Widgets, from the commit being reported (it becomes the build id inside):
   `VIBELIGHT_ARTIFACT_DIR=<scratch> python3 tools/package_wgt.py` and the same with `--variant ForceGM`.
3. EXE on x86-64: `VIBELIGHT_ARTIFACT_DIR=<scratch> bash packaging/windows/build-docker-local.sh`.
   EXE on an arm64 board: `DOCKER=docker VIBELIGHT_ARTIFACT_DIR=<scratch> bash packaging/windows/build-docker-arm64.sh`
   (`DOCKER` is the Docker command, for example `sudo docker`; it mounts a native `ninja` over the x86-64 one and uses the
   build folder `windows-local-arm64`; the first run takes about 40 minutes on four cores, later runs only relink).
4. `python3 tools/finish_candidate.py` audits the EXE (64-bit Windows GUI program) and both widgets (variant, panel Game
   Mode request, one common build, no private key or personal path, nothing stale against the product and gateway
   sources), then replaces the root files and `SHA256SUMS` by renaming staged copies. A refusal changes nothing.

Traps: a compile error in the Windows code only shows up in step 3, so fix it in the sources, never in the build folder.
The `-Wl,--wrap=udp_sendto` hook (`gateway/src/platform/WindowsUdpSendHook.cpp`) must stay in the executable's own
sources, not in a static library. Rebuild the bundle with the esbuild package of the running machine.

## Regression coverage

```sh
cmake -S . -B ../local-data/build/native-tests -DBUILD_TESTING=ON
cmake --build ../local-data/build/native-tests --parallel
ctest --test-dir ../local-data/build/native-tests --output-on-failure
VIBELIGHT_PROTOCOL_PROBE="$(realpath ../local-data/build/native-tests/bin/ProtocolBridgeProbe)" \
  node --test client/gateway/tests/*.test.mjs test/*.test.cjs
```

The native CMake graph requires OpenSSL and dav1d development packages and registers
all maintained portable suites, including artwork/cache/IPC and configuration parity.
`AudioLocalLoss` includes the production Moonlight audio source and uses its actual
LBQ/decode path with a test-only crypto result injector. It checks overflow ordering,
missing intervals, teardown and byte preservation; it does not exercise UDP/FEC or
certify real cryptography/throughput. The only vendor adaptation is the recorded
`AudioStream.c` loss-accounting change; original source hashes and all other vendor
files remain verified. `HdrColorValidation` uses explicit AV1 CICP/range fixtures
through dav1d. HEVC's existing parser verifies Main10 format, not encoded color VUI;
unknown/conflicting colors do not rewrite or reject previously compatible video.
Forwarding backpressure checks combine the actual Moonlight queue primitive with
the production media bridge and a deliberately blocked test sender. They verify
FIFO/drain/shutdown, encoded bytes and audio gaps at the current queue bounds;
they do not operate the live RTP queues, measure the network/TV or certify throughput.
`WebRtcMediaTracks` checks the shared production track factory's SDP, SSRC/payload
identity and HDR offer. With the loopback option, `node test/playout-bench-browser.cjs`
runs the production tracks and `WebRtcMediaSender` against the real client in a local
Chromium (paced 60 fps H.264, 10 ms Opus, ffmpeg-generated clips) and writes a bounded
summary to `local-data/evidence/playout-bench/playout-<VIBELIGHT_BENCH_LABEL>.json`:
receive-to-present p50/p95, jitter-buffer delay/target, decode time and cadence.
Set `MOONLIGHT_TEST_CHROME` for a different browser. `VIBELIGHT_BENCH_JITTER_MS=N` delays each video frame by a seeded 0-N ms to stress cadence. `VIBELIGHT_BENCH_VIDEO_KBPS=N` changes the clip bitrate (default 12000). `VIBELIGHT_BENCH_NOISE=N` adds temporal noise so keyframes approach the VBV size (the report's `clip` field states the actual keyframe and mean frame bytes); `VIBELIGHT_BENCH_PACE_MBPS=N` (with `VIBELIGHT_BENCH_PACE_INTERVAL_MS`) adds libdatachannel's `PacingHandler` to the video track and `VIBELIGHT_BENCH_PLAYOUT_MAX_MS=N` raises the playout-delay maximum, both only to evaluate those options; `VIBELIGHT_BENCH_SPLIT_THREADS=1` sends audio and video from two threads and reports per-call send durations. `VIBELIGHT_BENCH_LINK_MBPS=N` routes audio and video through one bench-only bottleneck FIFO of that rate (`gateway/tests/BenchLink.h`, checked by `BenchLinkTest`), optionally with `VIBELIGHT_BENCH_LINK_LOSS_PCT` (seeded loss) and `VIBELIGHT_BENCH_LINK_QUEUE_MS` (tail drop); the summary then adds the frame delivery delay (submission to the last packet leaving the link), audio/video RTP jitter, loss/NACK/PLI, NetEq stretch and the link's standing queue and drops. The link models a slow port, not a real network. It is a PC loopback measurement
(headless compositor, no TV decoder or network), useful for before/after comparison
of the same machine in one session, not as a latency claim.
For actual NACK retention/recovery tests on the portable build, also configure with
`-DVIBELIGHT_RTC_TEST_SOURCES=/path/to/workspace/local-data/dependencies/windows-cache/windows-sources`.
This reuses four unmodified libdatachannel source files from the verified offline
source bundle (no download, host startup or network). Without this input the NACK
suite is explicitly unavailable; the other portable suites remain usable.
On Linux, add `-DVIBELIGHT_RTC_LOOPBACK_TEST=ON` with the same verified source root
to build the production media sender against the frozen native libdatachannel.
`WebRtcMediaSender` checks AV1 fragment allocations and RTP bytes.
`WebRtcTransportSend` connects two loopback-only peers and injects socket send errors
at the real UDP boundary. It verifies failure visibility, later delivery and SRTCP
NACK repair. These synthetic packets do not exercise decoding, host capture or Wi-Fi.
Windows host test builds use their existing libdatachannel target for the NACK
suite and additionally register the maintained WebRTC media-sender suite;
this does not provide Windows UI/service runtime coverage. The protocol probe uses
the real parser and pure configuration helpers; it does not start the gateway.
Use `-DDAV1D_INCLUDE_DIR=/path/to/include -DDAV1D_LIBRARY=/path/to/library` for external
compatible development inputs. GCC/Clang sanitizer checks can set
`-DCMAKE_C_FLAGS="-fsanitize=address,undefined -fno-sanitize-recover=all"` and the same
`CMAKE_CXX_FLAGS` plus `-DCMAKE_EXE_LINKER_FLAGS="-fsanitize=address,undefined"`.
`tools/build_protocol_probe.py` remains a protocol-only GCC/UBSan alternative.
Local WebSocket fixtures may require the `ws` package or `VIBELIGHT_WS_FIXTURE_MODULE`.
Browser fixtures require a compatible Chromium binary, optionally selected with
`MOONLIGHT_TEST_CHROME`; write their outputs to an external `MOONLIGHT_TEST_OUTPUT`.
To exercise Play/exit/failure/cancel with the actual shell and session controller
and synthetic media/network, run:

```sh
VIBELIGHT_BROWSER_FIXTURE=menu-background.fixture.html \
  MOONLIGHT_TEST_OUTPUT=../local-data/evidence/menu-background \
  node test/app-shell-browser.cjs
```

The historical native/probe runner accepts verified test-only dependency caches
in the parent workspace; those caches are not shipped in this repository. A normal
native CMake test build uses installed OpenSSL/dav1d development packages instead.
Automated fixtures never replace Windows/TV acceptance.
