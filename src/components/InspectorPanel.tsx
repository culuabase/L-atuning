import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Check, Link2, Music2, RotateCcw, Trash2, Wand2 } from 'lucide-react';
import {
  NOTE_NAMES,
  SCALE_LABELS,
  detectTopScales,
  midiToNoteName,
} from '../audio/musicTheory';
import { getAppVersion } from '../config/version';
import {
  DoubleClickSnapMode,
  GridDivision,
  MacroTuningParams,
  MainVoiceSettings,
  ScaleConfig,
  ScaleType,
  TimeDisplayMode,
  VocalNote,
} from '../types/vocal';

interface InspectorPanelProps {
  notes: VocalNote[];
  selectedIds: Set<string>;
  onUpdateSelectedNotes: (patch: Partial<VocalNote>) => void;
  onMergeSelected: () => void;
  onResetSelected: () => void;
  macros: MacroTuningParams;
  onApplyQuickTune: (nextMacros: MacroTuningParams) => void;
  onResetAllNotes: () => void;
  timeDisplayMode: TimeDisplayMode;
  onChangeTimeDisplay: (m: TimeDisplayMode) => void;
  beatsPerBar: number;
  onChangeBeatsPerBar: (b: number) => void;
  bpm: number;
  onChangeBpm: (bpm: number) => void;
  gridDivision: GridDivision;
  onChangeGridDivision: (g: GridDivision) => void;
  snapCycle: boolean;
  onToggleSnapCycle: () => void;
  pitchMode: 'chromatic' | 'scale';
  onChangePitchMode: (m: 'chromatic' | 'scale') => void;
  refA4: number;
  onChangeRefA4: (hz: number) => void;
  scale: ScaleConfig;
  onChangeScale: (scale: ScaleConfig) => void;
  showScaleColors: boolean;
  onToggleShowScaleColors: () => void;
  snapToSemitones: boolean;
  onToggleSnapToSemitones: () => void;
  doubleClickSnap: DoubleClickSnapMode;
  onChangeDoubleClickSnap: (m: DoubleClickSnapMode) => void;
  mainVoice: MainVoiceSettings;
  onChangeMainVoice: (mv: MainVoiceSettings) => void;
  beatFileName: string | null;
  beatVolumePct: number;
  onChangeBeatVolume: (pct: number) => void;
  includeBeatInExport: boolean;
  onToggleIncludeBeatInExport: () => void;
  onClearBeat: () => void;
  uiBrightness: number;
  onChangeUiBrightness: (val: number) => void;
  previewSound: boolean;
  onTogglePreviewSound: () => void;
  onAutoCycleSelected: () => void;
  onExportMidi: () => void;
  nextExportTag: string;
}

const SCALE_KEYS = Object.keys(SCALE_LABELS) as ScaleType[];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  notes,
  selectedIds,
  onUpdateSelectedNotes,
  onMergeSelected,
  onResetSelected,
  macros,
  onApplyQuickTune,
  onResetAllNotes,
  timeDisplayMode,
  onChangeTimeDisplay,
  beatsPerBar,
  onChangeBeatsPerBar,
  bpm,
  onChangeBpm,
  gridDivision,
  onChangeGridDivision,
  snapCycle,
  onToggleSnapCycle,
  pitchMode,
  onChangePitchMode,
  refA4,
  onChangeRefA4,
  scale,
  onChangeScale,
  showScaleColors,
  onToggleShowScaleColors,
  snapToSemitones,
  onToggleSnapToSemitones,
  doubleClickSnap,
  onChangeDoubleClickSnap,
  mainVoice,
  onChangeMainVoice,
  beatFileName,
  beatVolumePct,
  onChangeBeatVolume,
  includeBeatInExport,
  onToggleIncludeBeatInExport,
  onClearBeat,
  uiBrightness,
  onChangeUiBrightness,
  previewSound,
  onTogglePreviewSound,
  onAutoCycleSelected,
  onExportMidi,
  nextExportTag,
}) => {
  const [showDetected, setShowDetected] = useState(false);
  const [showQuickTune, setShowQuickTune] = useState(false);

  const detectedScales = useMemo(
    () => (showDetected ? detectTopScales(notes, 5) : []),
    [notes, showDetected]
  );

  const selectedVoiced = useMemo(
    () => notes.filter((n) => selectedIds.has(n.id) && !n.isUnvoiced),
    [notes, selectedIds]
  );
  const primaryNote = selectedVoiced[0] ?? null;

  return (
    <aside className="w-[262px] shrink-0 bg-[#323034] border-l border-black/55 flex flex-col overflow-y-auto text-[12px] text-zinc-200 select-none">
      {/* Section: Time */}
      <section className="px-3.5 py-3 border-b border-black/40 space-y-2.5">
        <h3 className="text-[11px] font-semibold text-zinc-400">Time</h3>

        <div className="flex items-center gap-5">
          <VovCheck
            checked={timeDisplayMode === 'beats'}
            label="Beats"
            onChange={() => onChangeTimeDisplay('beats')}
          />
          <VovCheck
            checked={timeDisplayMode === 'time'}
            label="Time"
            onChange={() => onChangeTimeDisplay('time')}
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <span className="text-zinc-300 mr-0.5">Beat</span>
            <select
              value={beatsPerBar}
              onChange={(e) => onChangeBeatsPerBar(Number(e.target.value))}
              aria-label="Nhịp phách"
              className="h-6 px-1.5 bg-[#252327] border border-black/45 rounded-[3px] text-[11px] font-mono-num text-zinc-100 focus:outline-none cursor-pointer"
            >
              <option value={4}>4/4</option>
              <option value={3}>3/4</option>
              <option value={6}>6/8</option>
            </select>
            <button
              type="button"
              title="Đặt lại 4/4"
              onClick={() => onChangeBeatsPerBar(4)}
              className="w-5 h-6 flex items-center justify-center rounded-[3px] bg-[#252327] hover:bg-[#3f3d42] border border-black/45 text-zinc-400 hover:text-white cursor-pointer"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-zinc-300">Tempo</span>
            <input
              type="number"
              min={45}
              max={220}
              step={0.5}
              value={bpm}
              onChange={(e) => onChangeBpm(Math.max(45, Math.min(220, Number(e.target.value) || 120)))}
              className="w-16 h-6 px-1.5 text-right bg-[#232326] border border-black/40 rounded text-[11px] font-mono-num text-zinc-100 focus:outline-none focus:border-zinc-500"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-zinc-300">Grid</span>
            <select
              value={gridDivision}
              onChange={(e) => onChangeGridDivision(e.target.value as GridDivision)}
              aria-label="Độ chia lưới"
              className="h-6 px-1.5 bg-[#232326] border border-black/40 rounded text-[11px] font-mono-num text-zinc-100 focus:outline-none cursor-pointer"
            >
              <option value="1/4">1/4</option>
              <option value="1/8">1/8</option>
              <option value="1/16">1/16</option>
              <option value="1/32">1/32</option>
              <option value="off">Off</option>
            </select>
          </div>

          <VovCheck
            checked={snapCycle}
            label="Snap Cycle"
            onChange={onToggleSnapCycle}
          />
        </div>
      </section>

      {/* Section: Pitch */}
      <section className="px-3.5 py-3 border-b border-black/40 space-y-2.5">
        <h3 className="text-[11px] font-semibold text-zinc-400">Pitch</h3>

        <div className="flex items-center gap-5">
          <VovCheck
            checked={pitchMode === 'chromatic'}
            label="Chromatic"
            onChange={() => onChangePitchMode('chromatic')}
          />
          <VovCheck
            checked={pitchMode === 'scale'}
            label="Scale"
            onChange={() => onChangePitchMode('scale')}
          />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-zinc-300">Reference (A4)</span>
          <div className="flex items-center gap-1">
            <input
              type="number"
              min={415}
              max={466}
              step={1}
              value={refA4}
              onChange={(e) => onChangeRefA4(Math.max(415, Math.min(466, Number(e.target.value) || 440)))}
              className="w-14 h-6 px-1.5 text-right bg-[#252327] border border-black/45 rounded-[3px] text-[11px] font-mono-num text-zinc-100 focus:outline-none focus:border-zinc-500"
            />
            <button
              type="button"
              title="Đặt lại chuẩn A4 = 440 Hz"
              onClick={() => onChangeRefA4(440)}
              className="w-5 h-6 flex items-center justify-center rounded-[3px] bg-[#252327] hover:bg-[#3f3d42] border border-black/45 text-zinc-400 hover:text-white cursor-pointer"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          <div className="col-span-2 relative">
            <select
              value={scale.root}
              onChange={(e) => {
                onChangeScale({ ...scale, root: Number(e.target.value) });
                onChangePitchMode('scale');
              }}
              aria-label="Chủ âm"
              className="w-full h-7 px-2 appearance-none bg-[#232326] border border-black/40 rounded text-[11px] text-zinc-100 focus:outline-none cursor-pointer"
            >
              {NOTE_NAMES.map((name, idx) => (
                <option key={name} value={idx}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 text-zinc-400 pointer-events-none absolute right-1.5 top-2" />
          </div>
          <div className="col-span-3 relative">
            <select
              value={scale.type}
              onChange={(e) => {
                onChangeScale({ ...scale, type: e.target.value as ScaleType });
                onChangePitchMode('scale');
              }}
              aria-label="Thang âm"
              className="w-full h-7 px-2 appearance-none bg-[#232326] border border-black/40 rounded text-[11px] text-zinc-100 focus:outline-none cursor-pointer"
            >
              {SCALE_KEYS.map((k) => (
                <option key={k} value={k}>
                  {SCALE_LABELS[k]}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 text-zinc-400 pointer-events-none absolute right-1.5 top-2" />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowDetected((p) => !p)}
          className={`w-full h-7 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
            showDetected
              ? 'bg-[#3F3F46] border-white/25 text-white'
              : 'bg-[#262629] hover:bg-[#3A3A40] border-black/45 text-zinc-200'
          }`}
        >
          Show Detected Scales
        </button>

        {showDetected && (
          <div className="rounded bg-[#222225] border border-black/50 p-1.5 space-y-1">
            {detectedScales.map((cand) => {
              const isCur = cand.scale.root === scale.root && cand.scale.type === scale.type;
              return (
                <button
                  key={`${cand.scale.root}-${cand.scale.type}`}
                  type="button"
                  onClick={() => {
                    onChangeScale(cand.scale);
                    onChangePitchMode('scale');
                  }}
                  className={`w-full text-left px-2 py-1.5 rounded text-[11px] flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    isCur ? 'bg-orange-500/20 text-orange-200' : 'hover:bg-white/5 text-zinc-300'
                  }`}
                >
                  <span className="truncate font-medium">{cand.label}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="w-10 h-1.5 bg-black/40 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-purple-400"
                        style={{ width: `${Math.round(cand.confidence * 100)}%` }}
                      />
                    </div>
                    <span className="font-mono-num text-[10px] text-zinc-400 w-7 text-right">
                      {Math.round(cand.confidence * 100)}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="space-y-2 pt-0.5">
          <VovCheck
            checked={showScaleColors}
            label="Show Scale Colors"
            onChange={onToggleShowScaleColors}
          />
          <VovCheck
            checked={snapToSemitones}
            label="Snap To Semitones"
            onChange={onToggleSnapToSemitones}
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] text-zinc-300 whitespace-nowrap">Double Click Snap</span>
          <select
            value={doubleClickSnap}
            onChange={(e) => onChangeDoubleClickSnap(e.target.value as DoubleClickSnapMode)}
            aria-label="Hành động double click"
            className="h-6 px-1.5 bg-[#232326] border border-black/40 rounded text-[11px] text-zinc-100 focus:outline-none cursor-pointer"
          >
            <option value="pitch_center">Pitch Center</option>
            <option value="scale_note">Scale Note</option>
            <option value="zero_cents">Zero Cents</option>
            <option value="flatten">Flatten</option>
          </select>
        </div>
      </section>

      {/* Section: Main Voice (real-time global DSP — exact Vovious placement right below Pitch!) */}
      <section className="px-3.5 py-3 border-b border-black/40 space-y-2.5">
        <h3 className="text-[11px] font-semibold text-zinc-400">Main Voice</h3>

        <VovSlider
          label="Pitch"
          value={mainVoice.pitchShiftSt}
          min={-12}
          max={12}
          step={0.5}
          display={`${mainVoice.pitchShiftSt > 0 ? '+' : ''}${mainVoice.pitchShiftSt.toFixed(1)} st`}
          onChange={(v) => onChangeMainVoice({ ...mainVoice, pitchShiftSt: v })}
        />
        <VovSlider
          label="Formants"
          value={mainVoice.formantShiftSt}
          min={-12}
          max={12}
          step={0.5}
          display={`${mainVoice.formantShiftSt > 0 ? '+' : ''}${mainVoice.formantShiftSt.toFixed(1)} st`}
          onChange={(v) => onChangeMainVoice({ ...mainVoice, formantShiftSt: v })}
        />
        <VovSlider
          label="Volume"
          value={mainVoice.volumePct}
          min={0}
          max={150}
          step={1}
          display={`${Math.round(mainVoice.volumePct)} %`}
          onChange={(v) => onChangeMainVoice({ ...mainVoice, volumePct: v })}
        />
        <VovSlider
          label="Pan"
          value={mainVoice.pan}
          min={-100}
          max={100}
          step={1}
          display={`${Math.round(mainVoice.pan)}`}
          onChange={(v) => onChangeMainVoice({ ...mainVoice, pan: v })}
        />
      </section>

      {/* Section: UI Brightness + Set Preview-Sound / Auto-Cycle (exact Vovious bottom!) */}
      <section className="px-3.5 py-3 border-b border-black/40 space-y-2.5">
        <VovSlider
          label="UI Brightness"
          value={uiBrightness}
          min={-28}
          max={28}
          step={1}
          display={`${uiBrightness > 0 ? '+' : ''}${Math.round(uiBrightness)} %`}
          onChange={onChangeUiBrightness}
        />

        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={onTogglePreviewSound}
            title="Bật / tắt phát âm thử khi kéo nốt"
            className={`h-7 rounded-[3px] text-[10.5px] font-medium border transition-colors cursor-pointer truncate px-1.5 ${
              previewSound
                ? 'bg-[#464449] border-white/20 text-white'
                : 'bg-[#252327] border-black/45 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Preview: {previewSound ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={onAutoCycleSelected}
            title="Đặt vùng lặp Cycle tự động theo nốt đang chọn (hoặc toàn bài)"
            className="h-7 rounded-[3px] text-[10.5px] font-medium border bg-[#252327] hover:bg-[#3f3d42] border-black/45 text-zinc-200 transition-colors cursor-pointer truncate px-1.5"
          >
            Auto-Cycle
          </button>
        </div>
      </section>

      {/* Section: Selected Note Editor (appears automatically when 1+ voiced notes selected) */}
      {primaryNote && (
        <section className="px-3.5 py-3 border-b border-black/40 space-y-2.5 bg-[#29272c]/70">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold text-purple-300">
              {selectedVoiced.length === 1
                ? `Note · ${midiToNoteName(primaryNote.targetMidi)}`
                : `${selectedVoiced.length} Notes Selected`}
            </h3>
            <div className="flex items-center gap-1">
              {selectedVoiced.length >= 2 && (
                <button
                  type="button"
                  onClick={onMergeSelected}
                  title="Gộp nốt đã chọn (G)"
                  className="px-1.5 py-0.5 rounded-[3px] bg-purple-500/25 hover:bg-purple-500/35 border border-purple-400/40 text-[10px] text-purple-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Link2 className="w-2.5 h-2.5" />
                  Gộp
                </button>
              )}
              <button
                type="button"
                onClick={onResetSelected}
                title="Đưa nốt chọn về gốc (Delete)"
                className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          </div>

          <VovSlider
            label="Formant"
            value={primaryNote.formantShift}
            min={-12}
            max={12}
            step={0.5}
            display={`${primaryNote.formantShift > 0 ? '+' : ''}${primaryNote.formantShift.toFixed(1)} st`}
            onChange={(v) => onUpdateSelectedNotes({ formantShift: v })}
          />
          <VovSlider
            label="Transition"
            value={primaryNote.transitionMs}
            min={0}
            max={200}
            step={5}
            display={`${Math.round(primaryNote.transitionMs)} ms`}
            onChange={(v) => onUpdateSelectedNotes({ transitionMs: v })}
          />
          <VovSlider
            label="Note Gain"
            value={primaryNote.gainDb}
            min={-12}
            max={12}
            step={0.5}
            display={`${primaryNote.gainDb > 0 ? '+' : ''}${primaryNote.gainDb.toFixed(1)} dB`}
            onChange={(v) => onUpdateSelectedNotes({ gainDb: v })}
          />
        </section>
      )}

      {/* Section: Backing Beat Track (visible when a beat is loaded) */}
      {beatFileName && (
        <section className="px-3.5 py-3 border-b border-black/40 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold text-sky-300 inline-flex items-center gap-1.5 truncate">
              <Music2 className="w-3 h-3 shrink-0" />
              <span className="truncate">{beatFileName}</span>
            </h3>
            <button
              type="button"
              onClick={onClearBeat}
              title="Gỡ beat nền"
              className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-rose-300 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
          <VovSlider
            label="Beat Volume"
            value={beatVolumePct}
            min={0}
            max={120}
            step={1}
            display={`${Math.round(beatVolumePct)} %`}
            onChange={onChangeBeatVolume}
          />
          <VovCheck
            checked={includeBeatInExport}
            label="Gồm Beat khi xuất WAV"
            onChange={onToggleIncludeBeatInExport}
          />
        </section>
      )}

      {/* Collapsible Quick Auto-Tune Macros (keeps resting layout crisp like Vovious!) */}
      <section className="px-3.5 py-2.5 border-b border-black/40">
        <button
          type="button"
          onClick={() => setShowQuickTune((p) => !p)}
          className="w-full flex items-center justify-between text-[11px] font-semibold text-zinc-400 hover:text-zinc-200 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1">
            {showQuickTune ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            Quick Tune {selectedVoiced.length > 0 ? `(${selectedVoiced.length})` : ''}
          </span>
          <Wand2 className="w-3 h-3 text-orange-400/80" />
        </button>

        {showQuickTune && (
          <div className="mt-2.5 space-y-2.5">
            <VovSlider
              label="Correct Pitch"
              value={macros.correctionAmount}
              min={0}
              max={100}
              step={1}
              display={`${Math.round(macros.correctionAmount)} %`}
              onChange={(v) => onApplyQuickTune({ ...macros, correctionAmount: v })}
            />
            <VovSlider
              label="Smooth Drift"
              value={macros.driftSmooth}
              min={0}
              max={100}
              step={1}
              display={`${Math.round(macros.driftSmooth)} %`}
              onChange={(v) => onApplyQuickTune({ ...macros, driftSmooth: v })}
            />
            <VovSlider
              label="Vibrato Keep"
              value={macros.vibratoKeep}
              min={0}
              max={150}
              step={1}
              display={`${Math.round(macros.vibratoKeep)} %`}
              onChange={(v) => onApplyQuickTune({ ...macros, vibratoKeep: v })}
            />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onApplyQuickTune({
                    ...macros,
                    correctionAmount: 82,
                    driftSmooth: 45,
                    vibratoKeep: 88,
                  })
                }
                className="flex-1 h-7 rounded-[3px] text-[11px] font-medium bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/40 text-orange-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Wand2 className="w-3 h-3" />
                Auto-Tune
              </button>
              <button
                type="button"
                onClick={onResetAllNotes}
                title="Đưa tất cả nốt về cao độ gốc"
                className="h-7 px-2 rounded-[3px] bg-[#252327] hover:bg-[#3f3d42] border border-black/45 text-[10.5px] text-zinc-300 cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Quiet version readout + Export MIDI utility */}
      <div className="mt-auto px-3.5 py-2 flex items-center justify-between gap-2 text-[10px] text-zinc-500 font-mono-num">
        <span className="font-sans truncate">LửaTuning v{getAppVersion()}</span>
        <button
          type="button"
          onClick={onExportMidi}
          title="Xuất giai điệu vocal đã chỉnh ra file MIDI (.mid)"
          className="px-2 py-0.5 rounded-[3px] bg-[#252327] hover:bg-[#3f3d42] border border-black/45 text-[10px] font-sans text-zinc-300 hover:text-white cursor-pointer shrink-0"
        >
          Xuất MIDI
        </button>
      </div>
    </aside>
  );
};

const VovCheck: React.FC<{
  checked: boolean;
  label: string;
  onChange: () => void;
}> = ({ checked, label, onChange }) => (
  <button
    type="button"
    onClick={onChange}
    className="inline-flex items-center gap-2 text-[12px] text-zinc-200 hover:text-white cursor-pointer"
  >
    <span
      className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors ${
        checked ? 'bg-zinc-600/70 border-zinc-300 text-white' : 'bg-[#232326] border-zinc-500/60'
      }`}
    >
      {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
    </span>
    <span>{label}</span>
  </button>
);

const VovSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step, display, onChange }) => (
  <div className="space-y-1">
    <div className="text-[11px] text-zinc-300">{label}</div>
    <div className="flex items-center gap-2">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="vov-slider flex-1"
      />
      <span className="w-[54px] text-right font-mono-num text-[11px] text-zinc-100 bg-[#252327] border border-black/45 rounded-[3px] px-1.5 py-0.5 shrink-0">
        {display}
      </span>
    </div>
  </div>
);
