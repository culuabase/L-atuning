#pragma once
#include <juce_audio_processors/juce_audio_processors.h>
#include "AudioEngine/PSOLAShifter.h"
#include "AudioEngine/PitchDetector.h"

class VoxeraAudioProcessor : public juce::AudioProcessor,
                             public juce::AudioProcessorARAExtension {
public:
    VoxeraAudioProcessor();
    ~VoxeraAudioProcessor() override = default;

    void prepareToPlay(double sampleRate, int samplesPerBlock) override;
    void releaseResources() override;
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return JucePlugin_Name; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 0.0; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram(int) override {}
    const juce::String getProgramName(int) override { return {}; }
    void changeProgramName(int, const juce::String&) override {}

    void getStateInformation(juce::MemoryBlock& destData) override;
    void setStateInformation(const void* data, int sizeInBytes) override;

private:
    voxera::dsp::PSOLAShifter shifter_;
    std::vector<voxera::dsp::VocalNoteEvent> activeNotes_;
    juce::AudioBuffer<float> scratch_;
    bool bypass_ = false;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(VoxeraAudioProcessor)
};
