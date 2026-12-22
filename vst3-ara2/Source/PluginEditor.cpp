#include "PluginEditor.h"
#include "AudioEngine/VocalPresetConfig.h"
#include <cmath>

VoxeraAudioProcessorEditor::VoxeraAudioProcessorEditor(VoxeraAudioProcessor& p)
    : AudioProcessorEditor(&p),
      AudioProcessorEditorARAExtension(&p),
      processor_(p) {
    setSize(1040, 620);
    setResizable(true, true);
}

void VoxeraAudioProcessorEditor::paint(juce::Graphics& g) {
    const int w = getWidth();
    const int h = getHeight();
    const int topBarH = 44;
    const int inspectorW = 248;
    const int keyRailW = 48;
    const int rulerH = 26;
    const int minimapH = 62;
    const int gridW = w - inspectorW - keyRailW;
    const int gridH = h - topBarH - rulerH - minimapH;

    // 1. Matte Vovious charcoal base
    g.fillAll(juce::Colour(0xff28282b));

    // 2. Top toolbar
    g.setColour(juce::Colour(0xff343437));
    g.fillRect(0, 0, w, topBarH);
    g.setColour(juce::Colour(0xff141416));
    g.fillRect(0, topBarH - 1, w, 1);

    g.setColour(juce::Colour(0xfff4f4f5));
    g.setFont(juce::FontOptions(15.0f, juce::Font::bold));
    g.drawText(juce::String(juce::CharPointer_UTF8("L\xE1\xBB\xAD" "aTuning  v")) + voxera::config::kPluginVersion,
               16, 0, 260, topBarH, juce::Justification::left);

    const bool araBound = processor_.isBoundToARA();
    g.setColour(araBound ? juce::Colour(0xff9b5de5) : juce::Colour(0xfff97316));
    g.setFont(juce::FontOptions(12.0f, juce::Font::bold));
    g.drawText(araBound ? "ARA 2 CONNECTED (ZERO-COPY)" : "VST3 INSERT MODE",
               w - inspectorW - 240, 0, 224, topBarH, juce::Justification::right);

    // 3. Ruler + Cycle Bar
    g.setColour(juce::Colour(0xff2c2c2f));
    g.fillRect(0, topBarH, w - inspectorW, rulerH);
    g.setColour(juce::Colour(0xff71717a));
    g.fillRoundedRectangle(static_cast<float>(keyRailW + 24), static_cast<float>(topBarH + rulerH - 9),
                           static_cast<float>(juce::jmax(80, gridW / 2)), 6.0f, 3.0f);

    // 4. Pitch Axis & Piano-Roll Grid
    g.setColour(juce::Colour(0xff2e2e31));
    g.fillRect(0, topBarH + rulerH, keyRailW, gridH);

    static const char* kNotes[12] = { "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" };
    const int numRows = 12;
    const float rowH = static_cast<float>(gridH) / static_cast<float>(numRows);
    for (int r = 0; r < numRows; ++r) {
        const int midi = 71 - r;
        const int pc = midi % 12;
        const bool isBlack = (pc == 1 || pc == 3 || pc == 6 || pc == 8 || pc == 10);
        const float y = static_cast<float>(topBarH + rulerH) + r * rowH;

        g.setColour(isBlack ? juce::Colour(0xff2d2d31) : juce::Colour(0xff343438));
        g.fillRect(static_cast<float>(keyRailW), y, static_cast<float>(gridW), rowH);
        g.setColour(juce::Colour(0xff222225));
        g.drawHorizontalLine(static_cast<int>(y), static_cast<float>(keyRailW), static_cast<float>(keyRailW + gridW));

        g.setColour(juce::Colour(0xffa1a1aa));
        g.setFont(juce::FontOptions(11.0f));
        g.drawText(juce::String(kNotes[pc]) + juce::String(midi / 12 - 1),
                   4, static_cast<int>(y), keyRailW - 8, static_cast<int>(rowH), juce::Justification::centredRight);
    }

    // 5. Vertical Beat Lines
    const int numBeats = 8;
    for (int b = 1; b < numBeats; ++b) {
        const float x = static_cast<float>(keyRailW) + static_cast<float>(gridW * b) / static_cast<float>(numBeats);
        g.setColour((b % 4 == 0) ? juce::Colour(0x66000000) : juce::Colour(0x33000000));
        g.drawVerticalLine(static_cast<int>(x), static_cast<float>(topBarH), static_cast<float>(topBarH + rulerH + gridH));
    }

    // 6. Vovious-style pitch-colored demo phrase blobs + continuous white pitch trace
    struct BlobDef { float xFrac, wFrac, row; juce::uint32 colour; };
    const BlobDef blobs[] = {
        { 0.05f, 0.14f, 6.2f, 0xd86b21e8 },
        { 0.21f, 0.11f, 3.0f, 0xd89d17b5 },
        { 0.34f, 0.10f, 4.1f, 0xd8e11d48 },
        { 0.46f, 0.16f, 5.2f, 0xd87c3aed },
        { 0.65f, 0.13f, 8.0f, 0xd84f46e5 },
        { 0.80f, 0.14f, 9.1f, 0xd83b28cc },
    };

    juce::Path pitchLine;
    bool started = false;
    for (const auto& bl : blobs) {
        const float bx = keyRailW + gridW * bl.xFrac;
        const float bw = gridW * bl.wFrac;
        const float by = topBarH + rulerH + bl.row * rowH;
        g.setColour(juce::Colour(bl.colour));
        g.fillRoundedRectangle(bx, by - rowH * 0.42f, bw, rowH * 0.84f, 7.0f);
        g.setColour(juce::Colour(0x55000000));
        g.drawHorizontalLine(static_cast<int>(by), bx + 4.0f, bx + bw - 4.0f);

        for (int s = 0; s <= 12; ++s) {
            const float u = static_cast<float>(s) / 12.0f;
            const float px = bx + bw * u;
            const float py = by + std::sin(u * 14.0f) * (rowH * 0.14f);
            if (!started) { pitchLine.startNewSubPath(px, py); started = true; }
            else pitchLine.lineTo(px, py);
        }
    }
    g.setColour(juce::Colour(0xeef4f4f5));
    g.strokePath(pitchLine, juce::PathStrokeType(1.8f));

    // 7. Bottom Minimap Navigator
    const int mmY = h - minimapH;
    g.setColour(juce::Colour(0xff202023));
    g.fillRect(0, mmY, w - inspectorW, minimapH);
    g.setColour(juce::Colour(0xff111113));
    g.fillRect(0, mmY, w - inspectorW, 1);

    for (const auto& bl : blobs) {
        const float mx = (w - inspectorW) * bl.xFrac;
        const float mw = (w - inspectorW) * bl.wFrac;
        const float my = mmY + 12.0f + (bl.row / 12.0f) * (minimapH - 24.0f);
        g.setColour(juce::Colour(bl.colour));
        g.fillRoundedRectangle(mx, my, mw, 5.0f, 2.5f);
    }
    g.setColour(juce::Colour(0xddffffff));
    g.drawRoundedRectangle(static_cast<float>((w - inspectorW) * 0.18f), static_cast<float>(mmY + 6),
                           static_cast<float>((w - inspectorW) * 0.28f), static_cast<float>(minimapH - 12), 5.0f, 1.5f);

    // 8. Right Inspector Panel
    const int ix = w - inspectorW;
    g.setColour(juce::Colour(0xff303033));
    g.fillRect(ix, topBarH, inspectorW, h - topBarH);
    g.setColour(juce::Colour(0xff121214));
    g.fillRect(ix, topBarH, 1, h - topBarH);

    auto drawRow = [&](int ry, const juce::String& label, const juce::String& val) {
        g.setColour(juce::Colour(0xffa1a1aa));
        g.setFont(juce::FontOptions(11.5f));
        g.drawText(label, ix + 16, ry, 120, 22, juce::Justification::left);
        g.setColour(juce::Colour(0xfff4f4f5));
        g.setFont(juce::FontOptions(11.5f, juce::Font::bold));
        g.drawText(val, ix + 120, ry, inspectorW - 136, 22, juce::Justification::right);
    };

    g.setColour(juce::Colour(0xff71717a));
    g.setFont(juce::FontOptions(11.0f, juce::Font::bold));
    g.drawText("TIME & PITCH", ix + 16, topBarH + 14, inspectorW - 32, 18, juce::Justification::left);
    drawRow(topBarH + 38, "Tempo", juce::String(voxera::config::kSessionBpm, 1) + " BPM");
    drawRow(topBarH + 62, "Scale", juce::String(voxera::config::kDefaultScaleName));
    drawRow(topBarH + 86, "Reference (A4)", "440 Hz");

    g.setColour(juce::Colour(0xff1c1c1f));
    g.fillRect(ix + 12, topBarH + 120, inspectorW - 24, 1);

    g.setColour(juce::Colour(0xff71717a));
    g.setFont(juce::FontOptions(11.0f, juce::Font::bold));
    g.drawText("MAIN VOICE / ENGINE", ix + 16, topBarH + 134, inspectorW - 32, 18, juce::Justification::left);
    drawRow(topBarH + 158, "Correction", juce::String(static_cast<int>(voxera::config::kDefaultCorrectionAmt * 100)) + " %");
    drawRow(topBarH + 182, "Drift Smooth", juce::String(static_cast<int>(voxera::config::kDefaultDriftSmooth * 100)) + " %");
    drawRow(topBarH + 206, "Transition", juce::String(static_cast<int>(voxera::config::kDefaultTransitionMs)) + " ms");
    drawRow(topBarH + 230, "Vibrato Keep", juce::String(static_cast<int>(voxera::config::kDefaultVibratoKeep * 100)) + " %");
    drawRow(topBarH + 254, "Formant Lock", voxera::config::kDefaultFormantLock ? "ON" : "OFF");

    g.setColour(juce::Colour(0xff71717a));
    g.setFont(juce::FontOptions(10.5f));
    g.drawText(araBound ? "Cubase ARA 2 active" : "Add via Audio -> Extensions",
               ix + 16, h - 30, inspectorW - 32, 18, juce::Justification::left);
}

void VoxeraAudioProcessorEditor::resized() {}
