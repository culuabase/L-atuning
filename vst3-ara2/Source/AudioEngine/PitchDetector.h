#pragma once
#include <span>
#include <vector>

namespace voxera::dsp {

struct PitchFrame {
    double timeSec = 0.0;
    float midiPitch = 0.0f;
    float rms = 0.0f;
    float confidence = 0.0f;
    bool voiced = false;
};

struct VocalNoteEvent {
    int id = 0;
    double startSec = 0.0;
    double endSec = 0.0;
    float originalMidi = 60.0f;
    float targetMidi = 60.0f;
    float vibratoScale = 1.0f;
    float driftFlatten = 0.0f;
    float formantShiftSt = 0.0f;
    float gainDb = 0.0f;
    bool isUnvoiced = false;
    std::vector<PitchFrame> contour;
};

class PitchDetector {
public:
    explicit PitchDetector(double sampleRate, int frameSize = 2048, int hopSize = 512);
    void prepare(double newSampleRate);

    PitchFrame analyzeFrame(std::span<const float> monoFrame, double timeSec) const;
    std::vector<VocalNoteEvent> segmentBuffer(std::span<const float> monoSamples) const;

private:
    double sampleRate_ = 44100.0;
    int frameSize_ = 2048;
    int hopSize_ = 512;
    float yinThreshold_ = 0.16f;
    float minFreqHz_ = 75.0f;
    float maxFreqHz_ = 950.0f;
};

} // namespace voxera::dsp
