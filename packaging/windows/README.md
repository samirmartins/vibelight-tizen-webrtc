# Windows build — gateway EXE

The EXE comes only from the offline Docker cross-build: pinned public sources, no network during compilation, a static
x64 GUI EXE, unsigned. `build-docker-local.sh` is the x86-64 route; `build-docker-arm64.sh` runs the same toolchain on an
arm64 board. Steps, output names and the audited finish are in [build layout](../../docs/BUILD.md). `gateway/vcpkg.json` and the CMake manifest hooks are dependency declarations only.

## Wiring and sanity

- Custom signaling port: `VibeLight-WebRTC-<label>-<version>.exe --manage --port=8123` (1–65535; default 8000), with the
  old gateway closed. Managed mode keeps it for normal launches and startup; Copy includes it; on the TV use the address
  editor (`192.168.1.10:8123` or `[fd12:3456::10]:8123`). It changes the VibeLight listener, not the VibeShine ports.
- Expected on Windows: tray icon, gateway listening on the chosen port, TV pairing, `gateway-status` with `hostMac` when
  the host reports `<mac>`. Service/DPAPI/ACL/HTTPS runtime checks are still to be done on Windows.
- `python3 test/windows-build.test.py` with `VIBELIGHT_TEST_CMAKE` and `VIBELIGHT_TEST_NINJA` checks the target graph with
  sentinel compilers and synthetic packages: no linking, no Windows ABI or runtime proof.
- Do not copy a downloaded EXE, install over the TV app or sign with another project's certificates.
