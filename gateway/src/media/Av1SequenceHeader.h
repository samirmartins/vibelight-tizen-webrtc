#pragma once
#include <optional>
#include <span>
#include <cstdint>

namespace gateway {
struct Av1SequenceHeader {
    int profile;
    int bitDepth;
    int chromaFormatIdc;
    bool isMain10_420() const { return profile == 0 && bitDepth == 10 && chromaFormatIdc == 1; }
};
// Public dav1d parser only; no decoder context, frames, threads or pixel buffers.
std::optional<Av1SequenceHeader> parseAv1SequenceHeader(std::span<const std::uint8_t> bytes);
}
