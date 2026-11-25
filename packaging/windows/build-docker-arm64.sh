#!/usr/bin/env bash
# Offline local build of the Windows gateway on an arm64 board (the reference route is build-docker-local.sh on x86-64).
# The mingw cross compiler of the toolchain image runs natively here, but the x86-64 ninja of the pinned build tools
# cannot run inside an arm64 container, so a native ninja from the image's package repository is mounted over it for
# this run only. Nothing in the source tree changes. Use a fresh build folder: older ones may belong to another account.
#
#   DOCKER="sudo docker" VIBELIGHT_ARTIFACT_DIR=<workspace>/local-data/build/candidate-0.1.0 \
#     bash packaging/windows/build-docker-arm64.sh
#
# DOCKER defaults to `docker`. The toolchain image must exist (docker build -f tools/windows/Dockerfile
# -t vibelight-webrtc-windows-toolchain:local .). The EXE is a product build made off the reference route: say so when
# reporting it, and finish with `python3 tools/finish_candidate.py`.
set -euo pipefail
docker_cmd=${DOCKER:-docker}
root="$(cd "$(dirname "$0")/../.." && pwd)"
workspace="${VIBELIGHT_WORKSPACE:-$(dirname "$root")}"
build="${VIBELIGHT_BUILD_DIR:-$workspace/local-data/build/windows-local-arm64}"
out="${VIBELIGHT_ARTIFACT_DIR:-$workspace}"
for path in "$build" "$out"; do
  case "$path/" in "$root/"*) echo 'Build output must stay outside the source checkout'; exit 2;; esac
  case "$path/" in "$workspace/"*) ;; *) echo 'Build output must stay in the private workspace'; exit 2;; esac
done
cache="$workspace/local-data/dependencies/windows-cache"
for path in "$cache/windows-sources" "$workspace/local-data/dependencies/windows-build-tools/python"; do
  [ -d "$path" ] || { echo 'Run python3 tools/windows/acquire_sources.py first'; exit 1; }
done
image=vibelight-webrtc-windows-toolchain:local
native="$workspace/local-data/build/tools-arm64"
if [ ! -x "$native/ninja" ]; then
  mkdir -p "$native"
  $docker_cmd run --rm --mount "type=bind,source=$native,target=/out" "$image" bash -c \
    'apt-get update -qq >/dev/null 2>&1 && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ninja-build >/dev/null 2>&1 && cp /usr/bin/ninja /out/ninja && chmod 755 /out/ninja'
fi
mkdir -p "$build" "$out" "$workspace/local-data/build/tmp"
container_build="/workspace${build#$workspace}"
container_out="/workspace${out#$workspace}"
code="/workspace/$(basename "$root")"
tools=/workspace/local-data/dependencies/windows-build-tools
$docker_cmd run --rm --network=none --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --user "$(id -u):$(id -g)" \
  --env VIBELIGHT_WORKSPACE=/workspace --env "VIBELIGHT_SOURCE_DIR=$code" \
  --env "VIBELIGHT_BUILD_DIR=$container_build" --env "VIBELIGHT_ARTIFACT_DIR=$container_out" \
  --mount "type=bind,source=$workspace,target=/workspace" \
  --mount "type=bind,source=$cache/windows-sources,target=/workspace/local-data/dependencies/windows-cache/windows-sources,readonly" \
  --mount "type=bind,source=$native/ninja,target=$tools/bin/ninja,readonly" \
  "$image" bash "$code/tools/windows/build_inside.sh"
