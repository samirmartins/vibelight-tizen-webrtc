#include "moonlight/MoonlightMediaBridge.h"

#include "media/HevcSpsParser.h"
#include "media/Av1SequenceHeader.h"
#include "media/OpusLayout.h"
#include "moonlight/MoonlightVideoProfile.h"

#include <cstring>
#include <sstream>
#include <stdexcept>
#include <utility>

namespace gateway {
namespace {

std::optional<std::string> h264SpsProfileLevelId(const DECODE_UNIT& frame)
{
    for (auto* entry = frame.bufferList; entry; entry = entry->next) {
        if (entry->bufferType != BUFFER_TYPE_SPS || !entry->data || entry->length < 7) {
            continue;
        }
        const auto* bytes = reinterpret_cast<const std::uint8_t*>(entry->data);
        if (bytes[0] != 0 || bytes[1] != 0) continue;
        // SPS syntax starts with profile_idc, constraint flags, and level_idc
        // immediately after the NAL header. Moonlight supplies the Annex-B prefix.
        const int header = bytes[2] == 1 ? 3 : bytes[2] == 0 && bytes[3] == 1 ? 4 : 0;
        if (header == 0 || entry->length < header + 4 || (bytes[header] & 0x9f) != 7) {
            continue;
        }
        constexpr char hex[] = "0123456789abcdef";
        std::string value;
        for (int i = header + 1; i <= header + 3; ++i) {
            value.push_back(hex[bytes[i] >> 4]);
            value.push_back(hex[bytes[i] & 0x0f]);
        }
        return value;
    }
    return std::nullopt;
}

} // namespace

std::atomic<MoonlightMediaBridge*> MoonlightMediaBridge::activeVideoBridge_ = nullptr;
std::atomic<MoonlightMediaBridge*> MoonlightMediaBridge::activeAudioBridge_ = nullptr;

MoonlightMediaBridge::MoonlightMediaBridge(MediaSender& sender,
                                           StreamSettings settings,
                                           Logger logger,
                                           ValidationFailureHandler validationFailureHandler,
                                           PendingFramesProvider pendingFramesProvider,
                                           PendingAudioProvider pendingAudioProvider)
    : sender_(sender)
    , settings_(settings)
    , logger_(std::move(logger))
    , validationFailureHandler_(std::move(validationFailureHandler))
    , pendingFramesProvider_(std::move(pendingFramesProvider))
    , pendingAudioProvider_(std::move(pendingAudioProvider))
{
    if (const auto error = validateStreamSettings(settings_)) {
        throw std::invalid_argument(*error);
    }
    LiInitializeVideoCallbacks(&videoCallbacks_);
    videoCallbacks_.setup = &MoonlightMediaBridge::videoSetupCallback;
    videoCallbacks_.start = &MoonlightMediaBridge::videoStartCallback;
    videoCallbacks_.stop = &MoonlightMediaBridge::videoStopCallback;
    videoCallbacks_.cleanup = &MoonlightMediaBridge::videoCleanupCallback;
    videoCallbacks_.submitDecodeUnit = &MoonlightMediaBridge::videoSubmitCallback;

    LiInitializeAudioCallbacks(&audioCallbacks_);
    audioCallbacks_.init = &MoonlightMediaBridge::audioInitCallback;
    audioCallbacks_.start = &MoonlightMediaBridge::audioStartCallback;
    audioCallbacks_.stop = &MoonlightMediaBridge::audioStopCallback;
    audioCallbacks_.cleanup = &MoonlightMediaBridge::audioCleanupCallback;
    audioCallbacks_.decodeAndPlaySample = &MoonlightMediaBridge::audioSubmitCallback;
    audioCallbacks_.capabilities = CAPABILITY_SUPPORTS_ARBITRARY_AUDIO_DURATION;
    // Match the reference's 10 ms stereo request through Moonlight's existing
    // duration negotiation. The same flag would also change surround layout.
    if (settings_.audioChannels == 2) {
        audioCallbacks_.capabilities |= CAPABILITY_SLOW_OPUS_DECODER;
    }
}

MoonlightMediaBridge::~MoonlightMediaBridge()
{
    auto* expected = this;
    activeVideoBridge_.compare_exchange_strong(expected, nullptr);
    expected = this;
    activeAudioBridge_.compare_exchange_strong(expected, nullptr);
}

DECODER_RENDERER_CALLBACKS* MoonlightMediaBridge::videoCallbacks()
{
    return &videoCallbacks_;
}

AUDIO_RENDERER_CALLBACKS* MoonlightMediaBridge::audioCallbacks()
{
    return &audioCallbacks_;
}

void MoonlightMediaBridge::onWebRtcKeyframeRequest()
{
    moonlightIdrRequested_.store(true, std::memory_order_release);
}

bool MoonlightMediaBridge::hasPendingIdrRequest() const
{
    return moonlightIdrRequested_.load(std::memory_order_acquire);
}

std::optional<MoonlightVideoDiagnostics> MoonlightMediaBridge::lastVideoFrame() const
{
    const std::lock_guard lock(diagnosticsMutex_);
    return lastVideoFrame_;
}

int MoonlightMediaBridge::videoSetupCallback(int videoFormat,
                                              int width,
                                              int height,
                                              int redrawRate,
                                              void* context,
                                              int drFlags)
{
    auto* bridge = static_cast<MoonlightMediaBridge*>(context);
    if (!bridge) {
        return -1;
    }

    activeVideoBridge_.store(bridge, std::memory_order_release);
    return bridge->setupVideo(videoFormat, width, height, redrawRate, drFlags);
}

void MoonlightMediaBridge::videoStartCallback()
{
    if (auto* bridge = activeVideoBridge_.load(std::memory_order_acquire)) {
        bridge->videoStarted_.store(true, std::memory_order_release);
        if (bridge->logger_ || bridge->settings_.hdr) {
            const std::lock_guard lock(bridge->diagnosticsMutex_);
            const auto now = std::chrono::steady_clock::now();
            if (bridge->logger_) bridge->nextVideoLog_ = now + std::chrono::seconds(1);
            if (bridge->settings_.hdr) bridge->hdrValidationDeadline_ = now + std::chrono::seconds(2);
        }
    }
}

void MoonlightMediaBridge::videoStopCallback()
{
    if (auto* bridge = activeVideoBridge_.load(std::memory_order_acquire)) {
        bridge->videoStarted_.store(false, std::memory_order_release);
    }
}

void MoonlightMediaBridge::videoCleanupCallback()
{
    if (auto* bridge = activeVideoBridge_.exchange(nullptr, std::memory_order_acq_rel)) {
        bridge->videoStarted_.store(false, std::memory_order_release);
        bridge->videoConfigured_.store(false, std::memory_order_release);
    }
}

int MoonlightMediaBridge::videoSubmitCallback(PDECODE_UNIT decodeUnit)
{
    auto* bridge = activeVideoBridge_.load(std::memory_order_acquire);
    if (!bridge) {
        return DR_NEED_IDR;
    }

    try {
        return bridge->submitVideo(decodeUnit);
    } catch (const std::exception& error) {
        bridge->log("Moonlight video callback error: " + std::string(error.what()));
        return DR_NEED_IDR;
    } catch (...) {
        bridge->log("Moonlight video callback error: unknown exception");
        return DR_NEED_IDR;
    }
}

int MoonlightMediaBridge::audioInitCallback(
    int,
    const POPUS_MULTISTREAM_CONFIGURATION opusConfig,
    void* context,
    int arFlags)
{
    auto* bridge = static_cast<MoonlightMediaBridge*>(context);
    if (!bridge) {
        return -1;
    }

    activeAudioBridge_.store(bridge, std::memory_order_release);
    return bridge->setupAudio(opusConfig, arFlags);
}

void MoonlightMediaBridge::audioStartCallback()
{
    if (auto* bridge = activeAudioBridge_.load(std::memory_order_acquire)) {
        bridge->audioStarted_.store(true, std::memory_order_release);
        if (bridge->logger_) {
            const std::lock_guard lock(bridge->diagnosticsMutex_);
            bridge->nextAudioLog_ = std::chrono::steady_clock::now() + std::chrono::seconds(1);
        }
    }
}

void MoonlightMediaBridge::audioStopCallback()
{
    if (auto* bridge = activeAudioBridge_.load(std::memory_order_acquire)) {
        bridge->audioStarted_.store(false, std::memory_order_release);
    }
}

void MoonlightMediaBridge::audioCleanupCallback()
{
    if (auto* bridge = activeAudioBridge_.exchange(nullptr, std::memory_order_acq_rel)) {
        bridge->audioStarted_.store(false, std::memory_order_release);
        bridge->audioConfigured_.store(false, std::memory_order_release);
    }
}

void MoonlightMediaBridge::audioSubmitCallback(char* sampleData, int sampleLength)
{
    auto* bridge = activeAudioBridge_.load(std::memory_order_acquire);
    if (!bridge) {
        return;
    }

    try {
        bridge->submitAudio(sampleData, sampleLength);
    } catch (const std::exception& error) {
        bridge->log("Moonlight audio callback error: " + std::string(error.what()));
    } catch (...) {
        bridge->log("Moonlight audio callback error: unknown exception");
    }
}

int MoonlightMediaBridge::setupVideo(int videoFormat,
                                      int width,
                                      int height,
                                      int redrawRate,
                                      int)
{
    const auto requestedProfile = moonlight::moonlightVideoProfile(settings_);
    const int expectedFormat = requestedProfile.videoFormat;
    const auto actualCodecName = videoFormat == VIDEO_FORMAT_H264
        ? "H.264 High"
        : videoFormat == VIDEO_FORMAT_H265
        ? "HEVC Main"
        : videoFormat == VIDEO_FORMAT_H265_MAIN10
        ? "HEVC Main10"
        : videoFormat == VIDEO_FORMAT_H265_REXT8_444
        ? "HEVC RExt 8-bit 4:4:4"
        : videoFormat == VIDEO_FORMAT_H265_REXT10_444
        ? "HEVC RExt 10-bit 4:4:4"
        : "unexpected";
    std::ostringstream message;
    message << "Moonlight video setup: " << width << 'x' << height << " @ " << redrawRate
            << ", codec=" << actualCodecName << ", format=" << videoFormat;
    log(message.str());

    if (videoFormat != expectedFormat) {
        log("Unsupported Moonlight video format: " + std::to_string(videoFormat)
            + " (requested " + std::string(requestedProfile.name) + ")");
        videoConfigured_.store(false, std::memory_order_release);
        return -1;
    }
    if (width != settings_.width || height != settings_.height
        || redrawRate != settings_.fps) {
        log("Moonlight video dimensions do not match the requested stream settings");
        videoConfigured_.store(false, std::memory_order_release);
        return -1;
    }

    videoConfigured_.store(true, std::memory_order_release);
    return 0;
}

int MoonlightMediaBridge::submitVideo(PDECODE_UNIT decodeUnit)
{
    if (!videoConfigured_.load(std::memory_order_acquire)
        || !videoStarted_.load(std::memory_order_acquire) || !decodeUnit) {
        return DR_NEED_IDR;
    }

    auto flattened = flattenDecodeUnit(decodeUnit);
    if (!flattened) {
        log("Invalid Moonlight video decode unit");
        return DR_NEED_IDR;
    }

    if (logger_ && !firstVideoFrameLogged_.exchange(true, std::memory_order_acq_rel)) {
        std::ostringstream message;
        message << "First Moonlight DECODE_UNIT: hdrActive="
                << (decodeUnit->hdrActive ? "true" : "false")
                << ", colorSpace=" << static_cast<int>(decodeUnit->colorspace)
                << (decodeUnit->colorspace == COLORSPACE_REC_2020 ? " (Rec.2020)" : "")
                << ", frameType=" << decodeUnit->frameType
                << ", RTP=" << decodeUnit->rtpTimestamp;
        if (settings_.codec == VideoCodec::H264) {
            message << ", H.264 SPS profile-level-id="
                    << h264SpsProfileLevelId(*decodeUnit).value_or("unavailable");
        }
        log(message.str());
    }

    // HDR startup validation is latched for this bridge. Leave the deadline
    // and its mutex off the steady-state video path once the format is verified.
    if (settings_.hdr && !hdrValidationComplete_.load(std::memory_order_acquire)
        && !hdrValidationFailed_.load(std::memory_order_acquire)) {
        if (decodeUnit->hdrActive) {
            observedHdrActive_.store(true, std::memory_order_release);
        }
        if (decodeUnit->colorspace == COLORSPACE_REC_2020) {
            observedRec2020_.store(true, std::memory_order_release);
        }

        if (!main10Verified_.load(std::memory_order_acquire)) {
            const auto headerBytes = std::span<const std::uint8_t>(
                reinterpret_cast<const std::uint8_t*>(flattened->data()), flattened->size());
            if (settings_.codec == VideoCodec::AV1) {
                if (const auto header = parseAv1SequenceHeader(headerBytes)) {
                    bitDepthLuma_.store(header->bitDepth); bitDepthChroma_.store(header->bitDepth);
                    chromaFormatIdc_.store(header->chromaFormatIdc);
                    hdrColorMatches_ = header->hdr10ColorMatches(settings_.fullRange);
                    if (!header->isMain10_420()) failHdrValidation("HDR AV1 sequence is not Main 10-bit 4:2:0");
                    else main10Verified_.store(true, std::memory_order_release);
                }
            } else if (const auto sps = parseHevcSps(headerBytes)) {
                bitDepthLuma_.store(sps->bitDepthLuma, std::memory_order_release);
                bitDepthChroma_.store(sps->bitDepthChroma, std::memory_order_release);
                chromaFormatIdc_.store(sps->chromaFormatIdc, std::memory_order_release);
                std::ostringstream message;
                message << "HEVC SPS: profile_idc=" << sps->profileIdc
                        << ", Main10-compatible="
                        << (sps->main10CompatibleProfile ? "yes" : "no")
                        << ", chroma_format_idc=" << sps->chromaFormatIdc
                        << ", bit_depth_luma=" << sps->bitDepthLuma
                        << ", bit_depth_chroma=" << sps->bitDepthChroma;
                log(message.str());
                if (!sps->isMain10_420()) {
                    failHdrValidation(
                        "HDR HEVC SPS is not Main10 10-bit 4:2:0 compatible");
                } else {
                    main10Verified_.store(true, std::memory_order_release);
                    log("HEVC bit depth: 10");
                }
            }
        }

        if (observedHdrActive_.load(std::memory_order_acquire)
            && observedRec2020_.load(std::memory_order_acquire)
            && main10Verified_.load(std::memory_order_acquire)
            && !hdrValidationComplete_.exchange(true, std::memory_order_acq_rel)) {
            if (logger_) {
                const char* color = !hdrColorMatches_ ? "encoded colors unverified"
                    : *hdrColorMatches_ ? "HDR10 color metadata matches requested range"
                    : "HDR10 color metadata conflicts with requested settings; passthrough preserved";
                log(std::string("Moonlight HDR format validation passed: Main10 4:2:0; host reports HDR/Rec.2020; ") + color);
            }
        }

        std::chrono::steady_clock::time_point deadline;
        {
            const std::lock_guard lock(diagnosticsMutex_);
            deadline = hdrValidationDeadline_;
        }
        if (!hdrValidationComplete_.load(std::memory_order_acquire)
            && deadline != std::chrono::steady_clock::time_point{}
            && std::chrono::steady_clock::now() >= deadline) {
            std::ostringstream reason;
            reason << "HDR validation timed out (hdrActive="
                   << (observedHdrActive_.load() ? "true" : "false")
                   << ", Rec.2020=" << (observedRec2020_.load() ? "true" : "false")
                   << ", Main10 bitstream=" << (main10Verified_.load() ? "true" : "false")
                   << ')';
            failHdrValidation(reason.str());
        }
    }

    if (hdrValidationFailed_.load(std::memory_order_acquire)) return DR_OK;
    const auto frameBytes = flattened->size();
    std::optional<std::uint64_t> forwardingDurationUs;
    if (logger_) {
        const auto forwardingStart = std::chrono::steady_clock::now();
        sender_.sendVideoAccessUnit(settings_.codec, std::move(*flattened), decodeUnit->rtpTimestamp);
        forwardingDurationUs = static_cast<std::uint64_t>(
            std::chrono::duration_cast<std::chrono::microseconds>(
                std::chrono::steady_clock::now() - forwardingStart).count());
    } else {
        sender_.sendVideoAccessUnit(settings_.codec, std::move(*flattened), decodeUnit->rtpTimestamp);
    }

    if (decodeUnit->frameType == FRAME_TYPE_IDR
        && waitingForMoonlightIdr_.exchange(false, std::memory_order_acq_rel)) {
        log("Moonlight IDR frame observed after keyframe request");
    }

    if (logger_) {
        std::optional<int> pendingVideoFrames;
        if (pendingFramesProvider_) {
            const int pending = pendingFramesProvider_();
            if (pending >= 0) pendingVideoFrames = pending;
        }
        const auto frames = videoFrames_.fetch_add(1, std::memory_order_relaxed) + 1;
        const auto bytes = videoBytes_.fetch_add(frameBytes, std::memory_order_relaxed)
            + frameBytes;
        const auto now = std::chrono::steady_clock::now();
        bool report = false;
        std::optional<MoonlightVideoDiagnostics> reportFrame;
        {
            const std::lock_guard lock(diagnosticsMutex_);
            std::optional<std::uint64_t> arrivalIntervalUs;
            if (lastVideoFrame_ && lastVideoFrame_->receiveTimeUs > 0
                && decodeUnit->receiveTimeUs >= lastVideoFrame_->receiveTimeUs) {
                arrivalIntervalUs =
                    decodeUnit->receiveTimeUs - lastVideoFrame_->receiveTimeUs;
            }
            lastVideoFrame_ = MoonlightVideoDiagnostics{
                decodeUnit->frameNumber,
                decodeUnit->frameType,
                decodeUnit->rtpTimestamp,
                decodeUnit->presentationTimeUs,
                decodeUnit->receiveTimeUs,
                decodeUnit->enqueueTimeUs,
                frameBytes,
                decodeUnit->hdrActive,
                static_cast<int>(decodeUnit->colorspace),
                main10Verified_.load(std::memory_order_acquire),
                bitDepthLuma_.load(std::memory_order_acquire) > 0
                    ? std::optional<int>(bitDepthLuma_.load(std::memory_order_acquire))
                    : std::nullopt,
                bitDepthChroma_.load(std::memory_order_acquire) > 0
                    ? std::optional<int>(bitDepthChroma_.load(std::memory_order_acquire))
                    : std::nullopt,
                chromaFormatIdc_.load(std::memory_order_acquire) >= 0
                    ? std::optional<int>(chromaFormatIdc_.load(std::memory_order_acquire))
                    : std::nullopt,
                decodeUnit->frameHostProcessingLatency != 0
                    ? std::optional<std::uint16_t>(decodeUnit->frameHostProcessingLatency)
                    : std::nullopt,
                decodeUnit->enqueueTimeUs >= decodeUnit->receiveTimeUs
                    ? std::optional<std::uint64_t>(
                          decodeUnit->enqueueTimeUs - decodeUnit->receiveTimeUs)
                    : std::nullopt,
                forwardingDurationUs,
                arrivalIntervalUs,
                pendingVideoFrames,
            };
            if (now >= nextVideoLog_) {
                nextVideoLog_ = now + std::chrono::seconds(1);
                report = true;
                reportFrame = lastVideoFrame_;
            }
        }

        if (report && reportFrame) {
            std::ostringstream message;
            message << "Moonlight video: " << frames << " frames, " << bytes
                    << " bytes, last RTP=" << decodeUnit->rtpTimestamp;
            if (reportFrame->hostProcessingLatencyTenthMs) {
                message << ", host processing="
                        << (*reportFrame->hostProcessingLatencyTenthMs / 10.0) << " ms";
            }
            if (reportFrame->assemblyDurationUs) {
                message << ", assembly=" << *reportFrame->assemblyDurationUs << " us";
            }
            if (reportFrame->forwardingDurationUs) {
                message << ", forwarding=" << *reportFrame->forwardingDurationUs << " us";
            }
            if (reportFrame->arrivalIntervalUs) {
                message << ", arrival interval=" << *reportFrame->arrivalIntervalUs << " us";
            }
            if (reportFrame->pendingVideoFrames) {
                message << ", pending decode units=" << *reportFrame->pendingVideoFrames;
            }
            log(message.str());
        }
    }

    if (moonlightIdrRequested_.exchange(false, std::memory_order_acq_rel)) {
        waitingForMoonlightIdr_.store(true, std::memory_order_release);
        log("WebRTC keyframe request forwarded to Moonlight");
        return DR_NEED_IDR;
    }

    return DR_OK;
}

int MoonlightMediaBridge::setupAudio(const POPUS_MULTISTREAM_CONFIGURATION opusConfig, int)
{
    if (!opusConfig) {
        log("Unsupported Moonlight audio configuration: missing Opus configuration");
        return -1;
    }

    std::ostringstream message;
    message << "Moonlight audio setup: " << opusConfig->sampleRate << " Hz, "
            << opusConfig->channelCount << " channels, " << opusConfig->samplesPerFrame
            << " samples/frame";
    log(message.str());

    const auto layout = opusLayout(settings_);
    if (opusConfig->sampleRate != 48000 || opusConfig->channelCount != layout.channels
        || opusConfig->streams != layout.streams || opusConfig->coupledStreams != layout.coupled
        || opusConfig->samplesPerFrame <= 0 || opusConfig->samplesPerFrame > 5760
        || std::memcmp(opusConfig->mapping, layout.windowsMapping.data(), layout.channels) != 0) {
        log("Sunshine Opus layout differs from the negotiated WebRTC audio layout");
        audioConfigured_.store(false, std::memory_order_release);
        return -1;
    }

    audioSamplesPerFrame_.store(opusConfig->samplesPerFrame, std::memory_order_release);
    audioRtpTimestamp_.store(0, std::memory_order_release);
    audioConfigured_.store(true, std::memory_order_release);
    return 0;
}

void MoonlightMediaBridge::submitAudio(char* sampleData, int sampleLength)
{
    if (!audioConfigured_.load(std::memory_order_acquire)
        || !audioStarted_.load(std::memory_order_acquire)) {
        return;
    }
    if (!sampleData || sampleLength <= 0) {
        // Moonlight reports one missing audio interval as a null, zero-length callback.
        if (!sampleData && sampleLength == 0) {
            audioRtpTimestamp_.fetch_add(
                static_cast<std::uint32_t>(audioSamplesPerFrame_.load(std::memory_order_acquire)),
                std::memory_order_acq_rel);
        }
        return;
    }

    const auto samplesPerFrame = audioSamplesPerFrame_.load(std::memory_order_acquire);
    const auto timestamp = audioRtpTimestamp_.fetch_add(
        static_cast<std::uint32_t>(samplesPerFrame), std::memory_order_acq_rel);
    sender_.sendOpusPacket(
        std::span<const std::uint8_t>(reinterpret_cast<const std::uint8_t*>(sampleData),
                                      static_cast<std::size_t>(sampleLength)),
        timestamp);

    if (!logger_) return;
    const auto packets = audioPackets_.fetch_add(1, std::memory_order_relaxed) + 1;
    const auto bytes = audioBytes_.fetch_add(static_cast<std::size_t>(sampleLength),
                                             std::memory_order_relaxed)
        + static_cast<std::size_t>(sampleLength);
    const auto now = std::chrono::steady_clock::now();
    bool report = false;
    {
        const std::lock_guard lock(diagnosticsMutex_);
        if (now >= nextAudioLog_) {
            nextAudioLog_ = now + std::chrono::seconds(1);
            report = true;
        }
    }

    if (report) {
        std::ostringstream message;
        message << "Moonlight audio: " << packets << " packets, " << bytes << " bytes";
        if (pendingAudioProvider_) {
            const int pendingMs = pendingAudioProvider_();
            if (pendingMs >= 0) message << ", pending audio=" << pendingMs << " ms";
        }
        log(message.str());
    }
}

std::optional<VideoAccessUnit> MoonlightMediaBridge::flattenDecodeUnit(
    PDECODE_UNIT decodeUnit)
{
    if (!decodeUnit || !decodeUnit->bufferList || decodeUnit->fullLength <= 0) {
        return std::nullopt;
    }

    VideoAccessUnit flattened;
    flattened.reserve(static_cast<std::size_t>(decodeUnit->fullLength));

    for (auto* entry = decodeUnit->bufferList; entry; entry = entry->next) {
        if (!entry->data || entry->length <= 0) {
            return std::nullopt;
        }
        const auto* begin = reinterpret_cast<const std::byte*>(entry->data);
        flattened.insert(flattened.end(), begin, begin + entry->length);
    }

    if (flattened.size() != static_cast<std::size_t>(decodeUnit->fullLength)) {
        return std::nullopt;
    }

    return flattened;
}

void MoonlightMediaBridge::failHdrValidation(const std::string& message)
{
    if (hdrValidationFailed_.exchange(true, std::memory_order_acq_rel)) {
        return;
    }
    log("Moonlight HDR validation failed: " + message);
    if (validationFailureHandler_) {
        validationFailureHandler_(message);
    }
}

void MoonlightMediaBridge::log(const std::string& message)
{
    const std::lock_guard lock(logMutex_);
    if (logger_) {
        logger_(message);
    }
}

} // namespace gateway
