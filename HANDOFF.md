# LửaTuning — Project Handoff Guide (Continue from GitHub)

- **Product Name:** LửaTuning (Next-gen Vocal Pitch Editor, AI Tuning & Cubase ARA 2 Plugin)
- **Current Version: `v1.2.0`**
- **Last Updated: `2026-12-22`**
- **Primary Language:** Vietnamese UI with standard pro-audio English terms (`Pitch`, `Formant`, `Vibrato`, `Drift`, `Sibilance`, `Cents`, `Scale`, `ARA 2`, `VST3`).

> **Hướng dẫn cho tài khoản AI / Developer mới:** Khi người dùng gửi link GitHub của repo này, hãy đọc toàn bộ file `HANDOFF.md` này trước khi sửa code để tiếp tục đúng kiến trúc và phiên bản hiện tại — **không xây lại từ đầu**.

---

## 1. Quick Start Prompt (Dành cho người dùng copy sang tài khoản khác)

```text
Đọc file HANDOFF.md trong repository GitHub này trước. Đây là dự án LửaTuning (phiên bản hiện tại ghi trong file VERSION). Giữ nguyên toàn bộ Audio Engine, giao diện Vovious-style, hệ thống tự tăng phiên bản và workflow VST3/ARA 2 đã hoàn thiện, sau đó tiếp tục phát triển tính năng: [mô tả tính năng bạn muốn thêm].
```

---

## 2. Current Architecture & File Map

### Web Studio (React 19 + Vite 8 + Tailwind v4 + Express + TypeScript)
- `server.ts` — Full-stack Express server mounting Vite dev middleware and exposing **`POST /api/ai-tune`** using `@google/genai` (`ai.interactions.create`, model `gemini-helium`, structured JSON `response_format`, server-only `GEMINI_API_KEY`).
- `VERSION` & `src/config/version.json` & `src/config/version.ts` — Single source of truth for semantic version (`v1.2.0`) + persisted export build counter (`localStorage`) so every exported **WAV** and **VST3 ZIP** auto-increments (`LuaTuning-v1.2.0-b001-...`).
- `src/types/vocal.ts` — Core types (`VocalNote`, `PitchPoint`, `ScaleConfig`, `MainVoiceSettings`, `CycleRange`, `TimeDisplayMode`, `GridDivision`, `DoubleClickSnapMode`, `EditorTool`, `AITuningResult`).
- `src/audio/musicTheory.ts` — Scales, ranked Krumhansl + in-scale coverage detector (`detectTopScales()`), `midiToVoviousColor()` pitch-spectrum mapper, configurable `refA4`, and `computeMacroTargetNotes()`.
- `src/audio/vocalSynth.ts` — 4 realistic multi-formant sung vocal demo stems generated via `OfflineAudioContext` (`Pop Lead`, `R&B Soul`, `Melodic Trap`, `Acoustic Tenor`).
- `src/audio/pitchDetector.ts` — Enhanced high-resolution YIN pitch detector (`frameSize = 1536`, `hopSize = 256` ~5.8ms), DC offset removal, continuity-biased octave-error rejection, median despiking, configurable `refA4`, `splitVocalNote()`, and `mergeVocalNotes()` (Glue).
- `src/audio/psolaEngine.ts` — Pure-TypeScript dual-path Hann-windowed TD-PSOLA pitch shifter with touching-note crossfades, per-note and global `Main Voice` pitch/formant shifts, sibilance bypass, soft limiter, equal-power stereo pan/volume export, and mono/stereo 16-bit PCM WAV encoder.
- `src/audio/auditionSynth.ts` — Reference tone auditioning honoring `refA4` when clicking piano keys or dragging notes.
- `src/components/TopBar.tsx` — Compact matte charcoal header (`LửaTuning` · `Chỉnh sửa / AI Tuning / Cubase & ARA` · `Xuất WAV`).
- `src/components/TransportBar.tsx` — Vovious-matched top toolbar: Stop/Rewind/Play/FF/Loop cluster, `Mode`, `View` (blob/curve toggles), `Notes` (`±` label toggle), `Edit` (`Original`/`Tuned` bypass), stem selector, Vocal import, **Backing Beat import**, mic recording, Undo/Redo, triangle-wedge volume slider, and Inspector collapse toggle.
- `src/components/PitchCanvas.tsx` — **Vovious-matched high-DPI interactive piano-roll editor** with matte grid (`UI Brightness`), Cycle/Loop bar, ghost waveform, pitch-mapped blue → violet → magenta → crimson blobs, continuous white pitch curve, zoom sliders, bottom **Minimap / Overview Navigator**, and quick-edit floating bar (`Khóa Scale`, `Phẳng Drift`, `Formant ±`, `Gộp nốt (G)`, `Gốc`).
- `src/components/InspectorPanel.tsx` — Vovious-matched right inspector: `Time`, `Pitch` (`Reference (A4)`, `Show Detected Scales`, `Show Scale Colors`, `Snap To Semitones`, `Double Click Snap`), **`Quick Tune`** (`Correct Pitch`, `Smooth Drift`, `Vibrato Keep`, `Auto-Tune Tự Nhiên`), **`Selected Note`** fine editor (`Formant`, `Transition`, `Note Gain`, `Gộp`, `Reset`), `Main Voice` (`Pitch`, `Formants`, `Volume`, `Pan`), **`Beat Volume`**, `UI Brightness`, and `Preview-Sound`.
- `src/components/AITuningView.tsx` — Gemini AI Vocal Producer interface calling `/api/ai-tune` with note-by-note diff table, preview on grid, and one-click apply.
- `src/components/CubaseAraView.tsx` — Interactive Audio Engine signal flow, C++20 source viewer, complete 14-file versioned `.zip` export (`LuaTuning-VST3-ARA2-vX.Y.Z-bNNN.zip`), and Cubase integration steps.
- `src/data/vstTemplates.ts` — Complete 14-file C++20 / JUCE 8.0.4 / ARA SDK 2.2.0 / `windows-2022` GitHub Actions project bundle generator.

### Native Cubase VST3 + ARA 2 Project (`/vst3-ara2/`)
- `vst3-ara2/CMakeLists.txt` — JUCE 8.0.4 + Celemony `ARA_SDK` `releases/2.2.0` CMake config (`PRODUCT_NAME "LuaTuning"`, `IS_ARA_EFFECT TRUE`, `ARA_ANALYSIS_TYPES kARAContentTypeNotes`, MSVC `/utf-8`).
- `vst3-ara2/Source/PluginProcessor.h/.cpp` — `AudioProcessor` + `AudioProcessorARAExtension` supporting both ARA 2 mode and standard Insert mode.
- `vst3-ara2/Source/PluginEditor.h/.cpp` — Vovious-matched native JUCE 8 `Graphics` window (pitch axis, colored blobs, white pitch trace, bottom minimap, right parameter inspector, and ARA 2 status).
- `vst3-ara2/Source/ARADocumentController.h/.cpp` — Zero-copy `ARAAudioSourceReader`, `.cpr` stream persistence hooks, and `createARAFactory()`.
- `vst3-ara2/Source/AudioEngine/PitchDetector.h/.cpp` — Native C++20 YIN hybrid F0 & sibilance analyzer.
- `vst3-ara2/Source/AudioEngine/PSOLAShifter.h/.cpp` — Native C++20 Dual-Path TD-PSOLA + Formant Tilt shifter.
- `vst3-ara2/Source/AudioEngine/VocalPresetConfig.h` — Auto-synced plugin version, key/scale, BPM, and default macro parameters.

### Automation & Auto-Versioning
- `scripts/bump-version.mjs` — Updates `VERSION`, `package.json`, `src/config/version.json`, `vst3-ara2/CMakeLists.txt`, `vst3-ara2/Source/AudioEngine/VocalPresetConfig.h`, and `HANDOFF.md` in one atomic command (`node scripts/bump-version.mjs patch|minor|major`).
- `.github/workflows/build-web.yml` — Typechecks and builds the web app on push/PR.
- `.github/workflows/build-vst3.yml` — Automatically clones JUCE 8.0.4 + Celemony `ARA_SDK` (`releases/2.2.0`), builds Release **Windows (x64)** `LuaTuning.vst3`, and uploads versioned artifacts (`LuaTuning-VST3-ARA2-vX.Y.Z-Windows`).
- `.github/workflows/auto-version.yml` — Optional push-triggered patch version bumper (commits `[skip ci]` + creates `vX.Y.Z` tag so every push increments cleanly).

---

## 3. Rules & Important Constraints

1. **Gemini API Key Security:** Never import `@google/genai` in client code. Always keep Gemini calls inside `server.ts` using `process.env.GEMINI_API_KEY` and `ai.interactions.create()`.
2. **Versioning Discipline:** Never hardcode version strings inside UI components or filenames; always read from `src/config/version.ts` (`peekVersionInfo()` / `consumeNextExportVersion()`). Run `node scripts/bump-version.mjs patch` when preparing a new release commit.
3. **Export Filenames:** Every exported WAV or VST3 ZIP must include the auto-incremented tag (`vX.Y.Z-bNNN`).
4. **Honest VST3 Scope:** Native `.vst3` binaries are compiled via CMake / GitHub Actions (`.github/workflows/build-vst3.yml`), not inside the browser runtime.
5. **Styling:** Tailwind CSS v4 (`@import "tailwindcss";` in `src/index.css`). Keep the Vovious-matched matte graphite/charcoal aesthetic (`#28282B` / `#303033` / `#343437`, adjustable via `UI Brightness`) with pitch-mapped blue → violet → magenta → crimson note blobs and continuous white pitch trace.

---

## 4. Recommended Next Milestones (Tiếp tục phát triển từ đây)

1. **Interactive Native JUCE 8 Controls in `vst3-ara2/Source/PluginEditor.cpp`:** Bind real `juce::Slider` / `AudioProcessorValueTreeState` parameters so the Cubase window edits pitch, formant, correction, and drift interactively on live ARA regions.
2. **Harmony / Voice Doubling Layer:** Generate 3rd/5th harmony vocal tracks automatically from detected melody notes and mix with formant offset and stereo panning.
3. **True Spectral Envelope / LPC Formant Warping (C++20):** Upgrade the 1-pole formant tilt in `PSOLAShifter.cpp` to a true STFT/cepstral envelope lifter for studio-grade >±5 semitone shifts.
4. **Code-Signing & Release Installer:** Extend `.github/workflows/build-vst3.yml` to publish GitHub Releases with Inno Setup (Windows).
