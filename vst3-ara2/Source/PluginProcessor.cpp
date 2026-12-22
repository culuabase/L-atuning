#include "PluginProcessor.h"
#include "PluginEditor.h"
#include "AudioEngine/VocalPresetConfig.h"

VoxeraAudioProcessor::VoxeraAudioProcessor()
    : AudioProcessor(BusesProperties()
        .withInput("Input", juce::AudioChannelSet::stereo(), true)
        .withOutput("Output", juce::AudioChannelSet::stereo(), true)) {}

void VoxeraAudioProcessor::prepareToPlay(double sampleRate, int samplesPerBlock) {
    shifter_.prepare(sampleRate, samplesPerBlock);
}

void VoxeraAudioProcessor::releaseResources() {
    shifter_.reset();
}

void VoxeraAudioProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) {
    juce::ScopedNoDenormals noDenormals;

    if (isBoundToARA()) {
        // Rendered via ARAPlaybackRenderer directly from Cubase AudioModification
        return;
    }

    const int numSamples = buffer.getNumSamples();
    if (numSamples > 0 && buffer.getNumChannels() > 0) {
        scratch_.setSize(1, numSamples, false, false, true);
        shifter_.renderRegion(buffer.getReadPointer(0),
                              scratch_.getWritePointer(0),
                              numSamples,
                              0.0,
                              activeNotes_,
                              voxera::config::kDefaultFormantLock,
                              bypass_);
        for (int ch = 0; ch < buffer.getNumChannels(); ++ch) {
            buffer.copyFrom(ch, 0, scratch_, 0, 0, numSamples);
        }
    }
}

juce::AudioProcessorEditor* VoxeraAudioProcessor::createEditor() {
    return new VoxeraAudioProcessorEditor(*this);
}

void VoxeraAudioProcessor::getStateInformation(juce::MemoryBlock& /*destData*/) {}
void VoxeraAudioProcessor::setStateInformation(const void* /*data*/, int /*sizeInBytes*/) {}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() {
    return new VoxeraAudioProcessor();
}
