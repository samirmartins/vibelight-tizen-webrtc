#!/usr/bin/env bash
set -euo pipefail
workspace="${VIBELIGHT_WORKSPACE:?}"
code="${VIBELIGHT_SOURCE_DIR:?}"
build="${VIBELIGHT_BUILD_DIR:?}"
out="${VIBELIGHT_ARTIFACT_DIR:?}"
sources="$workspace/local-data/dependencies/windows-cache/windows-sources"
crypto="$workspace/local-data/dependencies/windows-cache/windows-prefix"
tools="$workspace/local-data/dependencies/windows-build-tools"
cd "$code"
export PYTHONDONTWRITEBYTECODE=1
export TMPDIR="$workspace/local-data/build/tmp"
export XDG_CACHE_HOME="$workspace/local-data/cache"
export PYTHONPATH="$tools/python"
export PATH="$tools/bin:$PATH"
mkdir -p "$TMPDIR" "$XDG_CACHE_HOME" "$build" "$out" "$crypto"
python3 tools/verify_gateway_import.py
python3 tools/windows/verify_sources.py --sources "$sources"
if [ ! -f "$crypto/lib/libcrypto.a" ] || [ ! -f "$crypto/lib/libssl.a" ]; then
  mkdir -p "$build/openssl"
  (cd "$build/openssl" && perl "$sources/openssl/Configure" mingw64 \
    --cross-compile-prefix=x86_64-w64-mingw32- --prefix="$crypto" --libdir=lib \
    -D_WIN32_WINNT=0x0A00 no-shared no-module no-apps no-tests)
  make -C "$build/openssl" -j4 build_libs
  make -C "$build/openssl" install_sw
fi
prefix="$build/prefix"
davbuild="$build/dav1d"
if [ ! -f "$davbuild/build.ninja" ]; then
  python3 -m mesonbuild.mesonmain setup "$davbuild" "$tools/dav1d-1.5.1" \
    --cross-file="$tools/dav1d-1.5.1/package/crossfiles/x86_64-w64-mingw32.meson" \
    --prefix="$prefix" --libdir=lib --buildtype=release --default-library=static \
    -Denable_asm=false -Denable_tools=false -Denable_tests=false
fi
python3 -m mesonbuild.mesonmain compile -C "$davbuild" -j4
python3 -m mesonbuild.mesonmain install -C "$davbuild"
cmake -S "$code" -B "$build/gateway" -G 'Unix Makefiles' \
  -DCMAKE_TOOLCHAIN_FILE="$code/tools/windows/mingw-x64.cmake" -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_TESTING=OFF -DVIBELIGHT_BUILD_WINDOWS_HOST=ON -DVIBELIGHT_WINDOWS_SOURCES="$sources" \
  -DOPENSSL_ROOT_DIR="$crypto" -DOPENSSL_USE_STATIC_LIBS=TRUE \
  -DOPENSSL_INCLUDE_DIR="$crypto/include" -DOPENSSL_CRYPTO_LIBRARY="$crypto/lib/libcrypto.a" \
  -DOPENSSL_SSL_LIBRARY="$crypto/lib/libssl.a" \
  -DLIB_EAY:FILEPATH="$crypto/lib/libcrypto.a" -DSSL_EAY:FILEPATH="$crypto/lib/libssl.a" \
  -DDAV1D_INCLUDE_DIR="$prefix/include" -DDAV1D_LIBRARY="$prefix/lib/libdav1d.a" \
  -DCMAKE_FIND_USE_PACKAGE_REGISTRY=OFF -DCMAKE_FIND_USE_SYSTEM_PACKAGE_REGISTRY=OFF
cmake --build "$build/gateway" --target vibelight_gateway -j4
python3 tools/windows/verify_sources.py --sources "$sources"
cp "$build/gateway/bin/vibelight_gateway.exe" "$out/$(python3 "$code/tools/candidate_name.py" exe)"
python3 tools/windows/stage_notices.py "$out" --sources "$sources"
echo 'Windows x64 gateway built; runtime not executed.'
