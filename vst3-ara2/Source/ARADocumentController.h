#pragma once
#include <juce_audio_processors/juce_audio_processors.h>
#include <mutex>
#include <unordered_map>
#include "AudioEngine/PitchDetector.h"

class VoxeraARADocumentController : public juce::ARADocumentControllerSpecialisation {
public:
    using juce::ARADocumentControllerSpecialisation::ARADocumentControllerSpecialisation;

    bool doRestoreObjectsFromStream(juce::ARAInputStream& input,
                                    const juce::ARARestoreObjectsFilter* filter) noexcept override;
    bool doStoreObjectsToStream(juce::ARAOutputStream& output,
                                const juce::ARAStoreObjectsFilter* filter) noexcept override;

    void analyzeAudioSourceIfNeeded(juce::ARAAudioSource* audioSource);
    const std::vector<voxera::dsp::VocalNoteEvent>* getNotesForSource(const juce::ARAAudioSource* src) const;

protected:
    juce::ARAPlaybackRenderer* doCreatePlaybackRenderer() noexcept override;

private:
    std::unordered_map<const juce::ARAAudioSource*, std::vector<voxera::dsp::VocalNoteEvent>> analysisCache_;
    mutable std::mutex cacheMutex_;
};
