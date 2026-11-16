#pragma once
#include <cstddef>
#include <cstdint>
#include <span>
#include <vector>

namespace gateway {
// Low-overhead AV1 temporal unit -> RFC-style AV1 RTP payloads (AOM v1.0).
// W=0 gives each element/fragment an explicit LEB128 length. No recoding/cache.
std::vector<std::vector<std::uint8_t>> av1RtpPayloads(
    std::span<const std::uint8_t> temporalUnit, std::size_t maxPayload = 1200);
}
