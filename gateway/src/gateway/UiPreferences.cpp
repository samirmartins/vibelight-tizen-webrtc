#include "gateway/UiPreferences.h"
#include "gateway/PrivateRuntimeFile.h"

#include <regex>
#include <stdexcept>

namespace gateway {
namespace {
bool validVersion(const std::string& value)
{
    static const std::regex pattern(R"(^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$)");
    return value.empty() || std::regex_match(value, pattern);
}
}

bool validUiLanguage(const std::string& language)
{
    return language == "auto" || language == "en" || language == "pt-BR" || language == "es";
}

UiPreferences decodeUiPreferences(const nlohmann::json& value)
{
    if (!value.is_object() || value.size() != 5 || !value.contains("version") || value.at("version") != 1
        || !value.contains("language") || !value.at("language").is_string()
        || !value.contains("checkUpdates") || !value.at("checkUpdates").is_boolean()
        || !value.contains("lastUpdateCheck") || !value.at("lastUpdateCheck").is_number_integer()
        || !value.contains("latestVersion") || !value.at("latestVersion").is_string())
        throw std::invalid_argument("Invalid saved window preferences");
    UiPreferences result{value.at("language").get<std::string>(), value.at("checkUpdates").get<bool>(),
        value.at("lastUpdateCheck").get<std::int64_t>(), value.at("latestVersion").get<std::string>()};
    if (!validUiLanguage(result.language) || result.lastUpdateCheck < 0 || !validVersion(result.latestVersion))
        throw std::invalid_argument("Invalid saved window preferences");
    return result;
}

nlohmann::json encodeUiPreferences(const UiPreferences& value)
{
    if (!validUiLanguage(value.language) || value.lastUpdateCheck < 0 || !validVersion(value.latestVersion))
        throw std::invalid_argument("Invalid window preferences");
    return {{"version", 1}, {"language", value.language}, {"checkUpdates", value.checkUpdates},
        {"lastUpdateCheck", value.lastUpdateCheck}, {"latestVersion", value.latestVersion}};
}

UiPreferences loadUiPreferences(const std::filesystem::path& file)
{
    try {
        const auto text = readPrivateRuntimeFile(file);
        if (!text || text->size() > 4096) return {};
        return decodeUiPreferences(nlohmann::json::parse(*text));
    } catch (...) {
        return {};
    }
}

void saveUiPreferences(const std::filesystem::path& file, const UiPreferences& value)
{
    writePrivateRuntimeFile(file, encodeUiPreferences(value).dump());
}

} // namespace gateway
