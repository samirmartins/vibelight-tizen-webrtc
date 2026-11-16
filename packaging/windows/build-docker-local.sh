#!/usr/bin/env bash
# Offline local build. Source, caches and output are deliberately separate.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
workspace="${VIBELIGHT_WORKSPACE:-$(dirname "$root")}"
build="${VIBELIGHT_BUILD_DIR:-$workspace/build/windows-local}"
out="${VIBELIGHT_ARTIFACT_DIR:-$workspace}"
for path in "$build" "$out"; do
  case "$path/" in "$root/"*) echo 'Build output must stay outside the source checkout'; exit 2;; esac
  case "$path/" in "$workspace/"*) ;; *) echo 'Build output must stay in the private workspace'; exit 2;; esac
done
cache="$workspace/dependencias/windows-cache"
for path in "$cache/windows-sources" "$workspace/dependencias/windows-build-tools/python"; do
  [ -d "$path" ] || { echo 'Run python3 tools/windows/acquire_sources.py first'; exit 1; }
done
mkdir -p "$build" "$out" "$workspace/build/tmp"
container_build="/workspace${build#$workspace}"
container_out="/workspace${out#$workspace}"
code="/workspace/$(basename "$root")"
docker run --rm --network=none --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --user "$(id -u):$(id -g)" \
  --env VIBELIGHT_WORKSPACE=/workspace --env "VIBELIGHT_SOURCE_DIR=$code" \
  --env "VIBELIGHT_BUILD_DIR=$container_build" --env "VIBELIGHT_ARTIFACT_DIR=$container_out" \
  --mount "type=bind,source=$workspace,target=/workspace" \
  --mount "type=bind,source=$cache/windows-sources,target=/workspace/dependencias/windows-cache/windows-sources,readonly" \
  --tmpfs /workspace/desnecessarios:ro,noexec,nosuid \
  vibelight-webrtc-windows-toolchain:local bash "$code/tools/windows/build_inside.sh"
