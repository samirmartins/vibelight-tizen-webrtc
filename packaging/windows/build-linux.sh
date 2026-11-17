#!/usr/bin/env bash
# Cross-build the Windows gateway EXE from Kubuntu with MinGW-w64 + vcpkg.
set -euo pipefail
configure_only=false
if [[ $# -gt 1 || ( $# -eq 1 && "$1" != '--configure-only' ) ]]; then
  echo "Usage: $0 [--configure-only]" >&2
  exit 2
fi
if [[ $# -eq 1 ]]; then configure_only=true; fi
root="$(cd "$(dirname "$0")/../.." && pwd)"
: "${VCPKG_ROOT:?Set VCPKG_ROOT to a bootstrapped vcpkg checkout}"
for tool in x86_64-w64-mingw32-g++ x86_64-w64-mingw32-gcc x86_64-w64-mingw32-windres cmake ninja; do
  command -v "$tool" >/dev/null || { echo "Missing $tool (apt install mingw-w64 cmake ninja-build)"; exit 1; }
done
workspace="${VIBELIGHT_WORKSPACE:-$(dirname "$root")}"
build="${VIBELIGHT_BUILD_DIR:-$workspace/local-data/build/mingw-gateway}"
out="${VIBELIGHT_ARTIFACT_DIR:-$workspace}"
cmake -S "$root" -B "$build" -G Ninja \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_TOOLCHAIN_FILE="$VCPKG_ROOT/scripts/buildsystems/vcpkg.cmake" \
  -DVCPKG_CHAINLOAD_TOOLCHAIN_FILE="$root/packaging/windows/mingw-toolchain.cmake" \
  -DVCPKG_TARGET_TRIPLET=x64-mingw-static \
  -DVCPKG_HOST_TRIPLET=x64-linux \
  -DVCPKG_MANIFEST_DIR="$root/gateway" \
  -DOPENSSL_USE_STATIC_LIBS=ON \
  -DVIBELIGHT_BUILD_WINDOWS_HOST=ON \
  -DBUILD_TESTING=OFF
if "$configure_only"; then
  echo "Configured Windows build; no gateway EXE built or copied."
  exit 0
fi
cmake --build "$build" --target vibelight_gateway
mkdir -p "$out"
cp "$build/bin/vibelight_gateway.exe" "$out/VibeLight-WebRTC-gateway.exe"
support="$workspace/local-data/install-support/windows"
mkdir -p "$support"
cp "$root/gateway/THIRD_PARTY_NOTICES.md" "$root/gateway/LICENSE" "$support/"
( cd "$out" && sha256sum VibeLight-WebRTC-gateway.exe > SHA256SUMS )
echo "Built unsigned EXE in $out (MinGW static runtime). Test on Windows."
