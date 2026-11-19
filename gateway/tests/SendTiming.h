#pragma once
// Bench-only recorder of how long each sender call takes. It is not product
// instrumentation: the product path is timed from outside, around the call.
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <mutex>
#include <vector>

namespace bench {

class SendTiming {
public:
    struct Summary {
        std::uint64_t count = 0;
        double p50Us = 0.0;
        double p99Us = 0.0;
        double maxUs = 0.0;
    };

    void add(std::chrono::nanoseconds duration)
    {
        const std::lock_guard lock(mutex_);
        samplesUs_.push_back(std::chrono::duration<double, std::micro>(duration).count());
    }

    Summary summary() const
    {
        std::vector<double> sorted;
        {
            const std::lock_guard lock(mutex_);
            sorted = samplesUs_;
        }
        Summary out;
        out.count = sorted.size();
        if (sorted.empty()) return out;
        std::sort(sorted.begin(), sorted.end());
        const auto rank = [&](double fraction) {
            const auto index = static_cast<std::size_t>(std::ceil(fraction * static_cast<double>(sorted.size()))) - 1;
            return sorted[std::min(index, sorted.size() - 1)];
        };
        out.p50Us = rank(0.50);
        out.p99Us = rank(0.99);
        out.maxUs = sorted.back();
        return out;
    }

private:
    mutable std::mutex mutex_;
    std::vector<double> samplesUs_;
};

} // namespace bench
