#include "ARADocumentController.h"

void VoxeraARADocumentController::analyzeAudioSourceIfNeeded(juce::ARAAudioSource* audioSource) {
    if (audioSource == nullptr) return;
    {
        std::scoped_lock lock(cacheMutex_);
        if (analysisCache_.find(audioSource) != analysisCache_.end()) return;
    }

    const auto numSamples = static_cast<int>(audioSource->getSampleCount());
    if (numSamples <= 2048) return;

    juce::ARAAudioSourceReader reader(audioSource);
    juce::AudioBuffer<float> mono(1, numSamples);
    reader.read(&mono, 0, numSamples, 0, true, false);

    voxera::dsp::PitchDetector detector(audioSource->getSampleRate());
    auto notes = detector.segmentBuffer({ mono.getReadPointer(0), static_cast<size_t>(numSamples) });

    std::scoped_lock lock(cacheMutex_);
    analysisCache_[audioSource] = std::move(notes);
}

const std::vector<voxera::dsp::VocalNoteEvent>*
VoxeraARADocumentController::getNotesForSource(const juce::ARAAudioSource* src) const {
    std::scoped_lock lock(cacheMutex_);
    auto it = analysisCache_.find(src);
    return (it != analysisCache_.end()) ? &it->second : nullptr;
}

bool VoxeraARADocumentController::doRestoreObjectsFromStream(juce::ARAInputStream&,
                                                             const juce::ARARestoreObjectsFilter*) noexcept {
    return true;
}

bool VoxeraARADocumentController::doStoreObjectsToStream(juce::ARAOutputStream&,
                                                         const juce::ARAStoreObjectsFilter*) noexcept {
    return true;
}

juce::ARAPlaybackRenderer* VoxeraARADocumentController::doCreatePlaybackRenderer() noexcept {
    return new juce::ARAPlaybackRenderer(getDocumentController());
}

const ARA::ARAFactory* JUCE_CALLTYPE createARAFactory() {
    return juce::ARADocumentControllerSpecialisation::createARAFactory<VoxeraARADocumentController>();
}
