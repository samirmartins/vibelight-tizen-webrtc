// Production track factory: the SDP, SSRC/payload identity and RTP
// configuration that both the gateway and the playout bench negotiate.
#include "webrtc/WebRtcMediaSender.h"

#include <chrono>
#include <future>
#include <iostream>
#include <stdexcept>
#include <string>

#include <rtc/rtc.hpp>

namespace {
void require(bool condition, const std::string& message)
{
    if (!condition) throw std::runtime_error(message);
}

bool has(const std::string& text, const std::string& part)
{
    return text.find(part) != std::string::npos;
}

std::string offerFor(const gateway::StreamSettings& settings, gateway::WebRtcMediaTracks* tracksOut = nullptr)
{
    rtc::Configuration configuration;
    configuration.disableAutoNegotiation = true;
    auto peer = std::make_shared<rtc::PeerConnection>(configuration);
    std::promise<std::string> offer;
    peer->onLocalDescription([&](rtc::Description description) {
        try { offer.set_value(std::string(description)); } catch (const std::future_error&) {}
    });
    auto tracks = gateway::addWebRtcMediaTracks(*peer, settings, [] {});
    peer->setLocalDescription();
    auto future = offer.get_future();
    require(future.wait_for(std::chrono::seconds(5)) == std::future_status::ready,
            "The production offer was not generated");
    if (tracksOut) *tracksOut = tracks;
    const auto sdp = future.get();
    peer->close();
    return sdp;
}
}

int main()
{
    try {
        auto settings = gateway::defaultStreamSettings();
        gateway::WebRtcMediaTracks tracks;
        const auto sdp = offerFor(settings, &tracks);
        require(tracks.video && tracks.audio && tracks.videoRtp && tracks.audioRtp,
                "The factory did not return every track and RTP configuration");
        require(tracks.videoRtp->ssrc == gateway::WebRtcVideoSsrc
                    && tracks.videoRtp->payloadType == gateway::WebRtcVideoPayloadType
                    && tracks.videoRtp->clockRate == gateway::WebRtcVideoRtpClockRate
                    && tracks.audioRtp->ssrc == gateway::WebRtcAudioSsrc
                    && tracks.audioRtp->payloadType == gateway::WebRtcAudioPayloadType,
                "RTP identity differs from the shared constants");
        require(has(sdp, "a=rtpmap:96 H264/90000") && has(sdp, "a=rtpmap:111 opus/48000/2"),
                "Default offer lacks the H.264 and stereo Opus codecs");
        require(has(sdp, "a=ptime:10"), "Stereo offer lacks the 10 ms packetization time");
        require(has(sdp, "a=imageattr:96 send [x=[1280:1280],y=[720:720],fps=[60:60]]"),
                "Offer lacks the Samsung video mode definition");
        require(has(sdp, "a=ssrc:42 cname:moonlight-webrtc") && has(sdp, "a=ssrc:43 cname:moonlight-webrtc"),
                "Offer lacks the shared CNAME for both SSRCs");
        require(!has(sdp, "a=recvonly") && !has(sdp, "a=sendrecv"), "Media tracks must stay send-only");

        settings.codec = gateway::VideoCodec::HEVC;
        settings.hdr = true;
        const auto hdr = offerFor(settings);
        require(has(hdr, "H265/90000")
                    && has(hdr, std::string("a=extmap:") + std::to_string(gateway::PreferredWebRtcColorSpaceExtensionId)
                                    + " " + std::string(gateway::WebRtcColorSpaceExtensionUri)),
                "HDR offer lacks HEVC and the color-space extension");

        std::cout << "WebRTC media track factory tests passed\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << "WebRTC media track factory test failed: " << error.what() << '\n';
        return 1;
    }
}
