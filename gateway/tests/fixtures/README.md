# AV1 sequence-header fixtures

Minimal AV1 OBU streams used by `gateway/tests/Av1SequenceHeaderTest.cpp` to
exercise the real dav1d sequence-header parser without a decoder session.

Regenerate with ffmpeg 7.1.5 / libaom 3.12.1 (Debian 13):

```sh
ffmpeg -hide_banner -loglevel error -f lavfi -i color=c=black:s=64x64:r=30 \
  -frames:v 1 -c:v libaom-av1 -pix_fmt yuv420p -cpu-used 8 -f obu av1-main8.obu
ffmpeg -hide_banner -loglevel error -f lavfi -i color=c=black:s=64x64:r=30 \
  -frames:v 1 -c:v libaom-av1 -pix_fmt yuv420p10le -cpu-used 8 -f obu av1-main10.obu
```

Each file is a temporal-delimiter OBU plus one sequence-header OBU (30 bytes).
Expected parse: profile 0, 4:2:0, bit depth 8 and 10 respectively. SHA-256:

```text
1b33fc4f173522fdc83adbabfd2f0d8faecb262ae4f507bf0ef9814d9a794375  av1-main8.obu
c1c67442e0ca6fd17a94a1421948c8b5b90d3896bce5f25903e107ebdb5cc3ad  av1-main10.obu
```

The encoder may emit different bytes across versions; the assertions are on the
parsed profile/bit-depth/chroma fields, not on the exact stream.
