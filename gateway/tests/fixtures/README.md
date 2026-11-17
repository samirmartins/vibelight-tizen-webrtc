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

## Color declarations

The three additional Main10 sequence-header fixtures were generated from a 64x64
black frame with ffmpeg 8.0.1 / libaom-av1. `av1_metadata` writes explicit declarations;
stream options alone are not an oracle for encoded CICP. Before retaining only
temporal-delimiter/sequence-header OBUs, ffprobe verified the complete stream:

| Fixture | Primaries | Transfer | Matrix | Range |
|---|---|---|---|---|
| av1-hdr10-limited.obu | BT.2020 (9) | PQ (16) | BT.2020 non-constant (9) | Limited |
| av1-hdr10-full.obu | BT.2020 (9) | PQ (16) | BT.2020 non-constant (9) | Full |
| av1-main10-bt709.obu | BT.709 (1) | BT.709 (1) | BT.709 (1) | Limited |

Example (full uses `color_range=pc`; BT.709 uses `1/1/1`):

```sh
ffmpeg -f lavfi -i color=c=black:s=64x64:r=30 -frames:v 1 \
  -c:v libaom-av1 -pix_fmt yuv420p10le -cpu-used 8 -threads 1 \
  -bsf:v av1_metadata=color_primaries=9:transfer_characteristics=16:matrix_coefficients=9:color_range=tv \
  -f obu hdr10.obu
```

They test declarations and unchanged forwarding, not rendered HDR/image quality.
