#pragma once
#include <atomic>
#include <filesystem>
#include <functional>
#include <mutex>
#include <string>
#include <thread>

namespace gateway {
// Foreground enrollment only. No UI polling exists unless a request is displayed.
class WindowsTvApproval {
public:
    explicit WindowsTvApproval(const std::filesystem::path& certificate);
    ~WindowsTvApproval();
    void shutdown();
    bool show(std::string code, std::function<bool()> valid,
              std::function<void()> ready, std::function<void(bool)> result);
    const std::string& fingerprint() const { return fingerprint_; }
private:
    std::string fingerprint_;
    std::mutex mutex_;
    std::thread thread_;
    std::atomic<bool> stop_{false}, finished_{true};
};
}
