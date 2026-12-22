#include "PitchDetector.h"
#include <algorithm>
#include <cmath>

namespace voxera::dsp {

PitchDetector::PitchDetector(double sampleRate, int frameSize, int hopSize)
    : sampleRate_(sampleRate), frameSize_(frameSize), hopSize_(hopSize) {}

void PitchDetector::prepare(double newSampleRate) {
    sampleRate_ = newSampleRate;
}

PitchFrame PitchDetector::analyzeFrame(std::span<const float> monoFrame, double timeSec) const {
    PitchFrame out;
    out.timeSec = timeSec;
    if (monoFrame.size() < static_cast<size_t>(frameSize_)) return out;

    double energy = 0.0;
    int zeroCrossings = 0;
    for (int i = 0; i < frameSize_; ++i) {
        const float s = monoFrame[i];
        energy += static_cast<double>(s) * s;
        if (i > 0 && ((s >= 0.0f) != (monoFrame[i - 1] >= 0.0f)))
            ++zeroCrossings;
    }

    out.rms = std::sqrt(static_cast<float>(energy / frameSize_));
    const float zcr = static_cast<float>(zeroCrossings) / static_cast<float>(frameSize_);
    if (out.rms < 0.014f || zcr > 0.19f) {
        out.voiced = false;
        return out;
    }

    const int half = frameSize_ / 2;
    const int minTau = std::max(2, static_cast<int>(sampleRate_ / maxFreqHz_));
    const int maxTau = std::min(half - 2, static_cast<int>(sampleRate_ / minFreqHz_));
    if (maxTau <= minTau) return out;

    std::vector<float> cmnd(static_cast<size_t>(maxTau + 1), 1.0f);
    float runningSum = 0.0f;
    for (int tau = 1; tau <= maxTau; ++tau) {
        float diff = 0.0f;
        for (int i = 0; i < half; ++i) {
            const float d = monoFrame[static_cast<size_t>(i)] - monoFrame[static_cast<size_t>(i + tau)];
            diff += d * d;
        }
        runningSum += diff;
        cmnd[static_cast<size_t>(tau)] = (runningSum > 1e-9f) ? (diff * static_cast<float>(tau) / runningSum) : 1.0f;
    }

    int tauEst = -1;
    for (int tau = minTau; tau < maxTau; ++tau) {
        if (cmnd[static_cast<size_t>(tau)] < yinThreshold_) {
            while (tau + 1 < maxTau && cmnd[static_cast<size_t>(tau + 1)] < cmnd[static_cast<size_t>(tau)])
                ++tau;
            tauEst = tau;
            break;
        }
    }

    if (tauEst < 0) return out;

    float betterTau = static_cast<float>(tauEst);
    if (tauEst > minTau && tauEst < maxTau) {
        const float s0 = cmnd[static_cast<size_t>(tauEst - 1)];
        const float s1 = cmnd[static_cast<size_t>(tauEst)];
        const float s2 = cmnd[static_cast<size_t>(tauEst + 1)];
        const float denom = 2.0f * (s0 - 2.0f * s1 + s2);
        if (std::abs(denom) > 1e-6f)
            betterTau += (s0 - s2) / denom;
    }

    const float freqHz = static_cast<float>(sampleRate_) / betterTau;
    out.midiPitch = 69.0f + 12.0f * std::log2(freqHz / 440.0f);
    out.confidence = std::clamp(1.0f - cmnd[static_cast<size_t>(tauEst)], 0.0f, 1.0f);
    out.voiced = out.confidence > 0.56f;
    return out;
}

std::vector<VocalNoteEvent> PitchDetector::segmentBuffer(std::span<const float> monoSamples) const {
    std::vector<VocalNoteEvent> notes;
    if (monoSamples.size() < static_cast<size_t>(frameSize_)) return notes;

    const int numFrames = static_cast<int>((monoSamples.size() - static_cast<size_t>(frameSize_)) / static_cast<size_t>(hopSize_));
    int nextId = 1;
    std::vector<PitchFrame> active;

    auto flush = [&]() {
        if (active.size() >= 4) {
            VocalNoteEvent ev;
            ev.id = nextId++;
            ev.startSec = active.front().timeSec;
            ev.endSec = active.back().timeSec;
            std::vector<float> pitches;
            for (const auto& f : active) {
                if (f.voiced) pitches.push_back(f.midiPitch);
            }
            if (!pitches.empty()) {
                const auto mid = pitches.begin() + static_cast<std::ptrdiff_t>(pitches.size() / 2);
                std::nth_element(pitches.begin(), mid, pitches.end());
                ev.originalMidi = *mid;
                ev.targetMidi = ev.originalMidi;
                ev.contour = active;
                notes.push_back(std::move(ev));
            }
        }
        active.clear();
    };

    for (int f = 0; f < numFrames; ++f) {
        const auto offset = static_cast<size_t>(f * hopSize_);
        const auto frame = analyzeFrame(
            monoSamples.subspan(offset, static_cast<size_t>(frameSize_)),
            static_cast<double>(offset) / sampleRate_);
        if (!frame.voiced) {
            flush();
            continue;
        }
        if (!active.empty() && std::abs(frame.midiPitch - active.back().midiPitch) > 0.92f) {
            flush();
        }
        active.push_back(frame);
    }
    flush();
    return notes;
}

} // namespace voxera::dsp
