#include "PluginEditor.h"
#include "AudioEngine/VocalPresetConfig.h"

VoxeraAudioProcessorEditor::VoxeraAudioProcessorEditor(VoxeraAudioProcessor& p)
    : AudioProcessorEditor(&p),
      AudioProcessorEditorARAExtension(&p),
      processor_(p) {
    setSize(960, 560);
    setResizable(true, true);
}

void VoxeraAudioProcessorEditor::paint(juce::Graphics& g) {
    g.fillAll(juce::Colour(0xff0d0f13));

    g.setColour(juce::Colour(0xff13161c));
    g.fillRect(0, 0, getWidth(), 52);

    g.setColour(juce::Colour(0xfff1f4f9));
    g.setFont(juce::FontOptions(18.0f, juce::Font::bold));
    g.drawText(juce::String(juce::CharPointer_UTF8("L\xE1\xBB\xAD" "aTuning  v")) + voxera::config::kPluginVersion + "  |  ARA 2 Vocal Engine",
               20, 14, getWidth() - 40, 24, juce::Justification::left);

    g.setColour(juce::Colour(0xfff97316));
    g.setFont(juce::FontOptions(13.0f));
    const juce::String status = processor_.isBoundToARA()
        ? "Connected to DAW via ARA 2 Extension (Zero-Copy AudioReader Active)"
        : "Insert Mode (Add via Cubase Audio -> Extensions for deep ARA 2 editing)";
    g.drawText(status, 20, 74, getWidth() - 40, 24, juce::Justification::left);

    g.setColour(juce::Colour(0xff98a2b3));
    g.drawText(
        juce::String("Scale: ") + voxera::config::kDefaultScaleName
            + "   |   Correction: " + juce::String(static_cast<int>(voxera::config::kDefaultCorrectionAmt * 100)) + "%"
            + "   |   Vibrato Keep: " + juce::String(static_cast<int>(voxera::config::kDefaultVibratoKeep * 100)) + "%",
        20, 108, getWidth() - 40, 24, juce::Justification::left);
}

void VoxeraAudioProcessorEditor::resized() {}
