# LửaTuning — Project Handoff Guide (Continue from GitHub)

- **Product Name:** LửaTuning (Next-gen Vocal Pitch Editor, AI Tuning & Cubase ARA 2 Plugin)
- **Current Version: `v1.1.3`**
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
- `VERSION` & `src/config/version.json` & `src/config/version.ts` — Single source of truth for semantic version (`v1.1.0`) + persisted export build counter (`localStorage`) so every exported **WAV** and **VST3 ZIP** auto-increments (`LuaTuning-v1.1.0-b001-...`).
- `src/types/vocal.ts` — Core types (`VocalNote`, `PitchPoint`, `ScaleConfig`, `MacroTuningParams`, `EditorTool`, `AITuningResult`).
- `src/audio/musicTheory.ts` — Scales, Krumhansl key/scale auto-detector, presets, macro math.
- `src/audio/vocalSynth.ts` — 4 realistic multi-formant sung vocal demo stems generated via `OfflineAudioContext` (`Pop Lead`, `R&B Soul`, `Melodic Trap`, `Acoustic Tenor`).
- `src/audio/pitchDetector.ts` — Real YIN pitch detector (parabolic sub-cent F0 interpolation), zero-crossing unvoiced/sibilance classifier, note splitting.
- `src/audio/psolaEngine.ts` — Pure-TypeScript dual-path Hann-windowed TD-PSOLA pitch shifter preserving duration independently of pitch, formant spectral tilt, sibilance bypass, soft limiter, and 16-bit PCM WAV encoder.
- `src/audio/auditionSynth.ts` — Reference tone auditioning when clicking piano keys or dragging notes.
- `src/components/TopBar.tsx` — Clean 3-zone header (`LửaTuning` · `Chỉnh sửa / AI Tuning / Cubase & ARA` · `Xuất WAV`).
- `src/components/TransportBar.tsx` — Transport, timecode, Bar:Beat, BPM, demo stem selector, WAV/MP3/OGG import, mic recording, Bypass A/B, Undo/Redo, Snap mode.
- `src/components/PitchCanvas.tsx` — **Vovious-style high-DPI interactive piano-roll editor** with:
  - Organic waveform blobs + continuous pitch trace + dotted teal original curve
  - Dedicated top **Sibilance / Breath Lane** with diagonal hatching
  - **Direct on-note smart handles** on selected/hovered blobs (top formant bar, bottom gain/sibilance bar, right timing resize handle, vibrato drag, transition glide Bezier curves)
  - **Floating bottom tool dock** (Select, Pitch, Vibrato, Transition, Split, Formant, Sibilance)
  - **Floating selection quick-action bar** (`Khóa Scale`, `Phẳng Drift`, `Giảm/Tăng Formant`, `Đưa về gốc`)
  - **Bottom live cent-deviation meter** (`-50c` to `+50c`)
  - AI ghost preview overlay, marquee multi-select, double-click snap, zoom/pan
- `src/components/InspectorPanel.tsx` — Key/Scale + auto-detect, macro auto-tuning sliders, selected note detail controls, quick presets, version readout.
- `src/components/AITuningView.tsx` — Gemini AI Vocal Producer interface calling `/api/ai-tune` with note-by-note diff table, preview on grid, and one-click apply.
- `src/components/CubaseAraView.tsx` — Interactive Audio Engine signal flow, C++20 source viewer, versioned `.zip` export (`LuaTuning-VST3-ARA2-vX.Y.Z-bNNN.zip`), and Cubase integration steps.
- `src/data/vstTemplates.ts` — Dynamic C++20 / JUCE 8 / ARA 2 / GitHub Actions project bundle generator injected with the active version, export build tag, scale, BPM, and macro values.

### Native Cubase VST3 + ARA 2 Project (`/vst3-ara2/`)
- `vst3-ara2/CMakeLists.txt` — JUCE 8 + Celemony `ARA_SDK` CMake config (`PRODUCT_NAME "LuaTuning"`, `IS_ARA_EFFECT TRUE`, `FORMATS VST3 Standalone`).
- `vst3-ara2/Source/PluginProcessor.h/.cpp` — `AudioProcessor` + `AudioProcessorARAExtension` supporting both ARA 2 mode and standard Insert mode.
- `vst3-ara2/Source/PluginEditor.h/.cpp` — `AudioProcessorEditor` + `AudioProcessorEditorARAExtension` dark studio view displaying LửaTuning version and ARA 2 binding state.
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
5. **Styling:** Tailwind CSS v4 (`@import "tailwindcss";` in `src/index.css`). Keep the dark charcoal studio aesthetic (`#0D0F13` / `#13161C`) with warm flame-amber accent (`#F97316` / `#F59E0B`) and teal original-pitch curve (`#14B8A6`).

---

## 4. Recommended Next Milestones (Tiếp tục phát triển từ đây)

1. **Native JUCE 8 Piano-Roll GUI in `vst3-ara2/Source/PluginEditor.cpp`:** Port the Vovious-style blob canvas, note handles, and macro sliders directly into native JUCE `Component` rendering so the Cubase ARA 2 window mirrors the web editor.
2. **Harmony / Voice Doubling Layer:** Generate 3rd/5th harmony vocal tracks automatically from detected melody notes and mix with formant offset and stereo panning.
3. **Multi-track / Backing Track Import:** Allow loading an instrumental beat track alongside the vocal stem with synced transport and gain faders.
4. **Note Merge (Glue Tool) & Real-Time Loop Range Markers:** Add draggable In/Out loop brackets on the timeline ruler and glue two adjacent notes back into one.
5. **True Spectral Envelope / LPC Formant Warping (C++20):** Upgrade the 1-pole formant tilt in `PSOLAShifter.cpp` to a true STFT/cepstral envelope lifter for studio-grade >±5 semitone shifts.
6. **Code-Signing & Release Installer:** Extend `.github/workflows/build-vst3.yml` to publish GitHub Releases with Inno Setup (Windows) and `.pkg` (macOS).
