#include "PSOLAShifter.h"
#include <algorithm>
#include <cmath>
#include <cstring>

namespace voxera::dsp {

void PSOLAShifter::prepare(double sampleRate, int /*maxBlockSize*/) {
    sampleRate_ = sampleRate;
    grainSamples_ = std::max(512, static_cast<int>(sampleRate * 0.044));
}

void PSOLAShifter::reset() {}

static inline float readLinear(const float* data, int len, double pos) {
    if (pos < 0.0 || pos >= static_cast<double>(len - 1)) return 0.0f;
    const int i = static_cast<int>(pos);
    const float frac = static_cast<float>(pos - static_cast<double>(i));
    return data[i] + (data[i + 1] - data[i]) * frac;
}

void PSOLAShifter::renderRegion(const float* src,
                                float* dst,
                                int numSamples,
                                double regionStartSec,
                                const std::vector<VocalNoteEvent>& notes,
                                bool formantLock,
                                bool bypass) const {
    std::memcpy(dst, src, static_cast<size_t>(numSamples) * sizeof(float));
    if (bypass || notes.empty()) return;

    constexpr double kTwoPi = 6.28318530717958647692;
    for (const auto& n : notes) {
        const int sIdx = std::max(0, static_cast<int>((n.startSec - regionStartSec) * sampleRate_));
        const int eIdx = std::min(numSamples, static_cast<int>((n.endSec - regionStartSec) * sampleRate_));
        if (eIdx <= sIdx + 16) continue;

        if (n.isUnvoiced) {
            const float g = std::pow(10.0f, n.gainDb / 20.0f);
            for (int i = sIdx; i < eIdx; ++i) dst[i] = src[i] * g;
            continue;
        }

        const float shiftSt = n.targetMidi - n.originalMidi;
        if (std::abs(shiftSt) < 0.02f && std::abs(n.gainDb) < 0.1f) continue;

        const double ratio = std::pow(2.0, static_cast<double>(shiftSt) / 12.0);
        const double rateDiff = std::abs(ratio - 1.0);
        const float sign = (ratio >= 1.0) ? 1.0f : -1.0f;
        const float gain = std::pow(10.0f, n.gainDb / 20.0f);
        const float tilt = formantLock ? (-shiftSt * 0.015f) : (n.formantShiftSt * 0.032f);

        double phase = 0.0;
        float lp = 0.0f;
        const int fade = std::min((eIdx - sIdx) / 4, static_cast<int>(sampleRate_ * 0.010));

        for (int i = sIdx; i < eIdx; ++i) {
            phase = std::fmod(phase + rateDiff, static_cast<double>(grainSamples_));
            const double p1 = phase / static_cast<double>(grainSamples_);
            const double p2 = std::fmod(p1 + 0.5, 1.0);

            const float w1 = 0.5f - 0.5f * static_cast<float>(std::cos(kTwoPi * p1));
            const float w2 = 0.5f - 0.5f * static_cast<float>(std::cos(kTwoPi * p2));

            const float v1 = readLinear(src, numSamples, static_cast<double>(i) + (p1 - 0.5) * static_cast<double>(grainSamples_) * static_cast<double>(sign));
            const float v2 = readLinear(src, numSamples, static_cast<double>(i) + (p2 - 0.5) * static_cast<double>(grainSamples_) * static_cast<double>(sign));
            float shifted = v1 * w1 + v2 * w2;

            const float hp = shifted - lp;
            lp = shifted * 0.7f + lp * 0.3f;
            shifted = (shifted + hp * tilt) * gain;

            float mix = 1.0f;
            if (i - sIdx < fade) mix = static_cast<float>(i - sIdx) / static_cast<float>(std::max(1, fade));
            else if (eIdx - i < fade) mix = static_cast<float>(eIdx - i) / static_cast<float>(std::max(1, fade));
            dst[i] = src[i] * (1.0f - mix) + shifted * mix;
        }
    }
}

} // namespace voxera::dsp
