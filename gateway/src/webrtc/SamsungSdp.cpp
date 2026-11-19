#include "webrtc/SamsungSdp.h"
#include "media/OpusLayout.h"

#include <charconv>
#include <stdexcept>

namespace gateway {

namespace {
bool hasLine(std::string_view section, std::string_view line) {
    const auto position = section.find(line);
    return position != std::string_view::npos
        && (position == 0 || section.substr(position - 2, 2) == "\r\n")
        && (position + line.size() == section.size() || section.substr(position + line.size(), 2) == "\r\n");
}
std::string_view mediaSection(std::string_view sdp, std::string_view kind) {
    const std::string prefix = "m=" + std::string(kind) + " ";
    const auto begin = sdp.find(prefix);
    if (begin == std::string_view::npos || (begin && sdp.substr(begin - 2, 2) != "\r\n")) return {};
    const auto end = sdp.find("\r\nm=", begin + 1);
    return sdp.substr(begin, end == std::string_view::npos ? end : end - begin);
}
bool activePayload(std::string_view section, int payloadType) {
    const auto line = section.substr(0, section.find("\r\n"));
    const auto first = line.find(' ');
    if (first == std::string_view::npos || line.substr(first + 1).starts_with("0 ")
        || hasLine(section, "a=inactive")) return false;
    auto payloads = line;
    for (int i = 0; i < 3; ++i) {
        const auto separator = payloads.find(' ');
        if (separator == std::string_view::npos) return false;
        payloads.remove_prefix(separator + 1);
    }
    const auto wanted = std::to_string(payloadType);
    while (!payloads.empty()) {
        const auto separator = payloads.find(' ');
        if (payloads.substr(0, separator) == wanted) return true;
        if (separator == std::string_view::npos) break;
        payloads.remove_prefix(separator + 1);
    }
    return false;
}

std::string_view videoSection(std::string_view sdp)
{
    const auto begin = sdp.find("m=video ");
    if (begin == std::string_view::npos) {
        return {};
    }
    const auto end = sdp.find("\r\nm=", begin + 1);
    return sdp.substr(begin, end == std::string_view::npos ? end : end - begin);
}

std::optional<std::string_view> formatParameter(std::string_view section,
                                                int payloadType,
                                                std::string_view name)
{
    const auto prefix = "a=fmtp:" + std::to_string(payloadType) + " ";
    const auto position = section.find(prefix);
    if (position == std::string_view::npos || (position && section.substr(position - 2, 2) != "\r\n")
        || section.find(prefix, position + prefix.size()) != std::string_view::npos) {
        return std::nullopt;
    }
    const auto end = section.find("\r\n", position);
    auto parameters = section.substr(position + prefix.size(), end - position - prefix.size());
    std::optional<std::string_view> found;
    while (!parameters.empty()) {
        const auto separator = parameters.find(';');
        auto parameter = parameters.substr(0, separator);
        while (!parameter.empty() && parameter.front() == ' ') {
            parameter.remove_prefix(1);
        }
        while (!parameter.empty() && parameter.back() == ' ') {
            parameter.remove_suffix(1);
        }
        const auto equals = parameter.find('=');
        if (equals != std::string_view::npos && parameter.substr(0, equals) == name) {
            if (found) return std::nullopt;
            found = parameter.substr(equals + 1);
        }
        if (separator == std::string_view::npos) {
            break;
        }
        parameters.remove_prefix(separator + 1);
    }
    return found;
}

} // namespace

std::string samsungGameModeImageAttribute(const StreamSettings& settings,
                                          int payloadType)
{
    return "imageattr:" + std::to_string(payloadType) + " send [x=["
        + std::to_string(settings.width) + ":"
        + std::to_string(settings.width) + "],y=[" + std::to_string(settings.height)
        + ":" + std::to_string(settings.height) + "],fps=["
        + std::to_string(settings.fps) + ":" + std::to_string(settings.fps) + "]]";
}

std::string samsungGameModeSdpLine(const StreamSettings& settings, int payloadType)
{
    return "a=" + samsungGameModeImageAttribute(settings, payloadType);
}

bool hasValidSamsungGameModeImageAttribute(std::string_view sdp,
                                           const StreamSettings& settings,
                                           int payloadType)
{
    for (std::size_t index = 0; index < sdp.size(); ++index) {
        if ((sdp[index] == '\n' && (index == 0 || sdp[index - 1] != '\r'))
            || (sdp[index] == '\r'
                && (index + 1 == sdp.size() || sdp[index + 1] != '\n'))) {
            return false;
        }
    }

    const auto expected = samsungGameModeSdpLine(settings, payloadType);
    const auto attributePosition = sdp.find(expected);
    if (attributePosition == std::string_view::npos
        || sdp.find(expected, attributePosition + expected.size()) != std::string_view::npos
        || sdp.find("a=imageattr:") != attributePosition
        || sdp.find("a=imageattr:", attributePosition + 1) != std::string_view::npos) {
        return false;
    }

    const bool completeLine =
        (attributePosition == 0 || sdp.substr(attributePosition - 2, 2) == "\r\n")
        && sdp.substr(attributePosition + expected.size(), 2) == "\r\n";
    const auto videoPosition = sdp.find("m=video ");
    const auto nextMediaPosition = videoPosition == std::string_view::npos
        ? std::string_view::npos
        : sdp.find("\r\nm=", videoPosition + 1);

    return completeLine && videoPosition != std::string_view::npos
        && attributePosition > videoPosition
        && (nextMediaPosition == std::string_view::npos
            || attributePosition < nextMediaPosition);
}

bool hasExpectedVideoCodec(std::string_view sdp,
                           VideoCodec codec,
                           int payloadType)
{
    const auto section = videoSection(sdp);
    if (section.empty()) {
        return false;
    }
    const auto expected = "a=rtpmap:" + std::to_string(payloadType) + " "
        + (codec == VideoCodec::HEVC ? "H265/90000" : codec == VideoCodec::AV1 ? "AV1/90000" : "H264/90000");
    if (codec == VideoCodec::AV1) {
        const auto profile = formatParameter(section, payloadType, "profile");
        if (profile && *profile != "0") return false;
    }
    return activePayload(section, payloadType) && hasLine(section, expected);
}

bool hasExpectedAudioLayout(std::string_view sdp, const StreamSettings& settings, int payloadType) {
    const auto section = mediaSection(sdp, "audio");
    if (!activePayload(section, payloadType)) return false;
    const auto prefix = "a=rtpmap:" + std::to_string(payloadType) + " ";
    if (settings.audioChannels == 2)
        return hasLine(section, prefix + "opus/48000/2")
            && formatParameter(section, payloadType, "stereo") == "1";
    const auto layout = opusLayout(settings);
    return hasLine(section, prefix + "multiopus/48000/" + std::to_string(layout.channels))
        && formatParameter(section, payloadType, "num_streams") == std::to_string(layout.streams)
        && formatParameter(section, payloadType, "coupled_streams") == std::to_string(layout.coupled)
        && formatParameter(section, payloadType, "channel_mapping") == layout.sdpMapping;
}

std::optional<std::string> h264FormatParameters(const StreamSettings& settings) {
    if (settings.codec != VideoCodec::H264 || settings.width != 3840) return std::nullopt;
    return "level-asymmetry-allowed=1;packetization-mode=1;profile-level-id="
        + std::string(settings.fps == 30 ? "640033" : "640034");
}
std::optional<std::string_view> h264SdpProfileLevelId(std::string_view sdp, int payloadType)
{
    const auto profile = formatParameter(videoSection(sdp), payloadType, "profile-level-id");
    if (!profile || profile->size() != 6
        || profile->find_first_not_of("0123456789abcdefABCDEF") != std::string_view::npos) {
        return std::nullopt;
    }
    return profile;
}

bool hasExpectedH264FormatParameters(std::string_view sdp, const StreamSettings& settings, int payloadType) {
    if (!h264FormatParameters(settings)) return true;
    const auto section = videoSection(sdp);
    const auto profile = h264SdpProfileLevelId(sdp, payloadType);
    if (!profile || profile->substr(0, 4) != "6400") return false;
    int level = 0;
    const auto value = profile->substr(4);
    const auto parsed = std::from_chars(value.data(), value.data()+value.size(), level, 16);
    return parsed.ec == std::errc{} && parsed.ptr == value.data()+value.size()
        && level >= (settings.fps == 30 ? 51 : 52)
        && formatParameter(section, payloadType, "packetization-mode") == "1";
}

std::optional<std::string> hevcFormatParameters(const StreamSettings& settings)
{
    if (settings.codec != VideoCodec::HEVC || !settings.hdr) {
        return std::nullopt;
    }
    if (const auto error = validateStreamSettings(settings)) {
        throw std::invalid_argument(*error);
    }
    int levelId = 123;
    if (settings.width == 2560) {
        levelId = 150;
    } else if (settings.width == 3840) {
        levelId = 153;
    }
    return "profile-id=2;tier-flag=0;level-id=" + std::to_string(levelId);
}

bool hasExpectedHevcFormatParameters(std::string_view sdp,
                                     const StreamSettings& settings,
                                     int payloadType)
{
    if (!hevcFormatParameters(settings)) {
        return true;
    }
    const auto section = videoSection(sdp);
    if (section.empty()) {
        return false;
    }
    return formatParameter(section, payloadType, "profile-id") == "2"
        && formatParameter(section, payloadType, "tier-flag") == "0";
}

std::optional<int> hevcLevelId(std::string_view sdp, int payloadType)
{
    const auto value = formatParameter(videoSection(sdp), payloadType, "level-id");
    if (!value) {
        return std::nullopt;
    }
    int level = 0;
    const auto parsed = std::from_chars(
        value->data(), value->data() + value->size(), level);
    if (parsed.ec != std::errc{}
        || parsed.ptr != value->data() + value->size()) {
        return std::nullopt;
    }
    return level;
}

std::optional<int> videoExtensionId(std::string_view sdp, std::string_view uri)
{
    auto section = videoSection(sdp);
    while (!section.empty()) {
        const auto lineEnd = section.find("\r\n");
        const auto line = section.substr(0, lineEnd);
        constexpr std::string_view prefix = "a=extmap:";
        if (line.starts_with(prefix)) {
            auto value = line.substr(prefix.size());
            const auto separator = value.find(' ');
            if (separator != std::string_view::npos) {
                const auto idAndDirection = value.substr(0, separator);
                const auto slash = idAndDirection.find('/');
                const auto idText = idAndDirection.substr(0, slash);
                auto extension = value.substr(separator + 1);
                const auto attributes = extension.find(' ');
                extension = extension.substr(0, attributes);
                int id = 0;
                const auto parsed = std::from_chars(
                    idText.data(), idText.data() + idText.size(), id);
                if (parsed.ec == std::errc{}
                    && parsed.ptr == idText.data() + idText.size()
                    && extension == uri) {
                    return id;
                }
            }
        }
        if (lineEnd == std::string_view::npos) {
            break;
        }
        section.remove_prefix(lineEnd + 2);
    }
    return std::nullopt;
}

} // namespace gateway
