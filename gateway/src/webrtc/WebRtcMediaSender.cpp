#include "webrtc/WebRtcMediaSender.h"
#include "media/Av1Payload.h"

#include <stdexcept>
#include <utility>

#include <rtc/rtc.hpp>

namespace gateway {
namespace {
class BoundedAv1Packetizer final : public rtc::RtpPacketizer {
public:
    using rtc::RtpPacketizer::RtpPacketizer;
private:
    std::vector<rtc::binary> fragment(rtc::binary data) override {
        const auto payloads = av1RtpPayloads({reinterpret_cast<const std::uint8_t*>(data.data()), data.size()});
        std::vector<rtc::binary> result;
        result.reserve(payloads.size());
        for (const auto& payload : payloads) {
            const auto* begin = reinterpret_cast<const std::byte*>(payload.data());
            result.emplace_back(begin, begin + payload.size());
        }
        return result;
    }
};
}

WebRtcMediaSender::WebRtcMediaSender(std::shared_ptr<rtc::Track> videoTrack,
                                     std::shared_ptr<rtc::Track> audioTrack,
                                     VideoCodec videoCodec)
    : videoTrack_(std::move(videoTrack))
    , audioTrack_(std::move(audioTrack))
    , videoCodec_(videoCodec)
{
    if (!videoTrack_ || !audioTrack_) {
        throw std::invalid_argument("WebRTC media tracks must not be null");
    }
}

void WebRtcMediaSender::sendVideoAccessUnit(VideoCodec codec,
                                            std::span<const std::uint8_t> accessUnit,
                                            std::uint32_t rtpTimestamp)
{
    if (codec != videoCodec_) {
        throw std::invalid_argument("Video access unit codec does not match the WebRTC track");
    }
    videoTrack_->sendFrame(reinterpret_cast<const rtc::byte*>(accessUnit.data()),
                           accessUnit.size(),
                           rtc::FrameInfo(rtpTimestamp));
}

std::shared_ptr<rtc::RtpPacketizer> makeVideoRtpPacketizer(
    VideoCodec codec,
    const std::shared_ptr<rtc::RtpPacketizationConfig>& rtpConfiguration)
{
    if (!rtpConfiguration) {
        throw std::invalid_argument("Video RTP configuration must not be null");
    }
    switch (codec) {
    case VideoCodec::H264:
        return std::make_shared<rtc::H264RtpPacketizer>(
            rtc::NalUnit::Separator::StartSequence, rtpConfiguration);
    case VideoCodec::HEVC:
        return std::make_shared<rtc::H265RtpPacketizer>(
            rtc::NalUnit::Separator::StartSequence, rtpConfiguration);
    case VideoCodec::AV1:
        return std::make_shared<BoundedAv1Packetizer>(rtpConfiguration);
    }
    throw std::invalid_argument("Unsupported WebRTC video codec");
}

void configureHdrRtpColorSpace(
    const std::shared_ptr<rtc::RtpPacketizationConfig>& rtpConfiguration,
    int negotiatedExtensionId)
{
    if (!rtpConfiguration) {
        throw std::invalid_argument("Video RTP configuration must not be null");
    }
    if (negotiatedExtensionId <= 0 || negotiatedExtensionId > 14) {
        throw std::invalid_argument(
            "Color-space RTP extension requires a negotiated one-byte extension ID");
    }
    rtpConfiguration->colorSpaceId =
        static_cast<std::uint8_t>(negotiatedExtensionId);
    rtpConfiguration->colorChromaSitingHorz = 0;
    rtpConfiguration->colorChromaSitingVert = 0;
    rtpConfiguration->colorRange = 1;
    rtpConfiguration->colorPrimaries = 9;
    rtpConfiguration->colorTransfer = 16;
    rtpConfiguration->colorMatrix = 9;
}

void disableRtpColorSpace(
    const std::shared_ptr<rtc::RtpPacketizationConfig>& rtpConfiguration)
{
    if (!rtpConfiguration) {
        throw std::invalid_argument("Video RTP configuration must not be null");
    }
    rtpConfiguration->colorSpaceId = 0;
}

void WebRtcMediaSender::sendOpusPacket(std::span<const std::uint8_t> packet,
                                       std::uint32_t rtpTimestamp)
{
    audioTrack_->sendFrame(reinterpret_cast<const rtc::byte*>(packet.data()),
                           packet.size(),
                           rtc::FrameInfo(rtpTimestamp));
}

} // namespace gateway
