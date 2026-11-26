#!/bin/sh
# Builds the Wake helper with Samsung's Emscripten SDK (1.39.4.7) in a local container without network.
#   IMAGE=<toolchain image> tools/wake/build.sh <empty output folder>
# The image is the toolchain stage of the VibeLight WASM 4.0.7 Dockerfile:
#   docker build --target base -t vibelight-wasm-toolchain:local <vibelight-tizen checkout at v4.0.7>
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
out=${1:?usage: IMAGE=<image> tools/wake/build.sh <empty output folder>}
mkdir -p "$out"
out=$(cd "$out" && pwd)
case "$out/" in "$root/"*) echo 'Build output must stay outside the source checkout'; exit 2;; esac
[ -z "$(ls -A "$out")" ] || { echo 'The output folder must be empty'; exit 2; }
image=${IMAGE:-vibelight-wasm-toolchain:local}
${DOCKER:-docker} run --rm --network=none --cap-drop=ALL --security-opt=no-new-privileges \
  --user "$(id -u):$(id -g)" --env HOME=/home/moonlight \
  --mount "type=bind,source=$root,target=/src,readonly" --mount "type=bind,source=$out,target=/out" \
  --entrypoint /bin/bash "$image" -eu -c '
    sdk=/home/moonlight/emscripten-release-bundle/emsdk
    export EM_CONFIG=/home/moonlight/.emscripten
    cd /out
    "$sdk/fastcomp/emscripten/em++" -std=c++14 -O3 -fno-ident -DSAMSUNG_WRT -DOS_WASM -DNDEBUG \
      -I /src/resources/wake/source /src/resources/wake/source/wake_helper.cpp --bind \
      -s WASM=1 -s USE_PTHREADS=1 -s PTHREAD_POOL_SIZE=1 -s TOTAL_MEMORY=33554432 -s NO_EXIT_RUNTIME=1 \
      -s ENVIRONMENT_MAY_BE_TIZEN -o wake-helper.js
    "$sdk/node/12.9.1_64bit/bin/node" /src/tools/wake/patch-embind-string.cjs wake-helper.js
    cp "$sdk/fastcomp/emscripten/emscripten-version.txt" emscripten-version.txt
  '
ls -l "$out"
