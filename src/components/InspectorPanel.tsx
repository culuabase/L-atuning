import React from 'react';
import { RotateCcw, Wand2 } from 'lucide-react';
import {
  NOTE_NAMES,
  SCALE_LABELS,
  TUNING_PRESETS,
  midiToNoteName,
} from '../audio/musicTheory';
import {
  MacroTuningParams,
  ScaleConfig,
  ScaleType,
  VocalNote,
} from '../types/vocal';
import { getAppVersion } from '../config/version';

interface InspectorPanelProps {
  scale: ScaleConfig;
  onChangeScale: (scale: ScaleConfig) => void;
  onAutoDetectKey: () => void;
  macros: MacroTuningParams;
  onChangeMacros: (macros: MacroTuningParams, applyNow: boolean) => void;
  onApplyPreset: (presetId: string) => void;
  selectedNotes: VocalNote[];
  onUpdateSelectedNotes: (patch: Partial<VocalNote>) => void;
  onResetSelectedNotes: () => void;
  onOpenAIView: () => void;
  nextExportTag: string;
}

const SCALE_KEYS = Object.keys(SCALE_LABELS) as ScaleType[];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  scale,
  onChangeScale,
  onAutoDetectKey,
  macros,
  onChangeMacros,
  onApplyPreset,
  selectedNotes,
  onUpdateSelectedNotes,
  onResetSelectedNotes,
  onOpenAIView,
  nextExportTag,
}) => {
  const firstNote = selectedNotes[0] ?? null;
  const voicedSelected = selectedNotes.filter((n) => !n.isUnvoiced);
  const shiftCents =
    firstNote && !firstNote.isUnvoiced
      ? Math.round((firstNote.targetMidi - firstNote.originalMidi) * 100)
      : 0;

  return (
    <aside className="w-[292px] shrink-0 bg-[#14171D] border-l border-white/[0.08] flex flex-col overflow-y-auto">
      {/* Section 1: Key & Scale */}
      <div className="p-4 border-b border-white/[0.06] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-semibold text-[#E4E7EC]">Giọng & thang âm</h2>
          <button
            type="button"
            onClick={onAutoDetectKey}
            className="text-[11px] font-medium text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
          >
            Dò tông tự động
          </button>
        </div>

        <div className="grid grid-cols-5 gap-2">
          <select
            value={scale.root}
            onChange={(e) => onChangeScale({ ...scale, root: Number(e.target.value) })}
            aria-label="Nốt chủ âm"
            className="col-span-2 h-8 px-2 text-[12px] font-mono-num bg-[#0E1014] border border-white/[0.08] rounded-md text-[#F1F4F9] focus:outline-none focus:border-amber-500/60 cursor-pointer"
          >
            {NOTE_NAMES.map((name, idx) => (
              <option key={name} value={idx}>
                {name}
              </option>
            ))}
          </select>
          <select
            value={scale.type}
            onChange={(e) => onChangeScale({ ...scale, type: e.target.value as ScaleType })}
            aria-label="Loại thang âm"
            className="col-span-3 h-8 px-2 text-[12px] bg-[#0E1014] border border-white/[0.08] rounded-md text-[#F1F4F9] focus:outline-none focus:border-amber-500/60 cursor-pointer"
          >
            {SCALE_KEYS.map((k) => (
              <option key={k} value={k}>
                {SCALE_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Section 2: Auto Pitch Macro Controls */}
      <div className="p-4 border-b border-white/[0.06] space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-semibold text-[#E4E7EC]">Chỉnh cao độ thông minh</h2>
          <button
            type="button"
            onClick={onOpenAIView}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-400 hover:text-teal-300 cursor-pointer"
          >
            <Wand2 className="w-3 h-3" />
            <span>AI Tuning</span>
          </button>
        </div>

        <SliderRow
          label="Cường độ kéo tông"
          value={macros.correctionAmount}
          min={0}
          max={100}
          unit="%"
          onChange={(v) => onChangeMacros({ ...macros, correctionAmount: v }, true)}
        />
        <SliderRow
          label="Làm mượt độ lệch (Drift)"
          value={macros.driftSmooth}
          min={0}
          max={100}
          unit="%"
          onChange={(v) => onChangeMacros({ ...macros, driftSmooth: v }, true)}
        />
        <SliderRow
          label="Tốc độ chuyển nốt"
          value={macros.transitionSpeedMs}
          min={0}
          max={200}
          unit=" ms"
          onChange={(v) => onChangeMacros({ ...macros, transitionSpeedMs: v }, true)}
        />
        <SliderRow
          label="Giữ độ rung (Vibrato)"
          value={macros.vibratoKeep}
          min={0}
          max={150}
          unit="%"
          onChange={(v) => onChangeMacros({ ...macros, vibratoKeep: v }, true)}
        />
        <SliderRow
          label="Độ tự nhiên (Humanize)"
          value={macros.humanize}
          min={0}
          max={100}
          unit="%"
          onChange={(v) => onChangeMacros({ ...macros, humanize: v }, true)}
        />

        <label className="flex items-center justify-between pt-1 cursor-pointer">
          <span className="text-[12px] text-[#98A2B3]">Khóa màu giọng (Formant Lock)</span>
          <input
            type="checkbox"
            checked={macros.formantLock}
            onChange={(e) => onChangeMacros({ ...macros, formantLock: e.target.checked }, true)}
            className="accent-amber-500 w-4 h-4 rounded cursor-pointer"
          />
        </label>
      </div>

      {/* Section 3: Selected Note Detail Inspector */}
      <div className="p-4 border-b border-white/[0.06] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-semibold text-[#E4E7EC]">
            {selectedNotes.length === 0
              ? 'Chi tiết nốt'
              : selectedNotes.length === 1
                ? `Nốt đang chọn · ${firstNote?.isUnvoiced ? 'Âm gió' : midiToNoteName(firstNote!.targetMidi)}`
                : `Đang chọn ${selectedNotes.length} nốt`}
          </h2>
          {selectedNotes.length > 0 && (
            <button
              type="button"
              onClick={onResetSelectedNotes}
              title="Đưa nốt về nguyên bản"
              className="inline-flex items-center gap-1 text-[11px] text-[#98A2B3] hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Gốc</span>
            </button>
          )}
        </div>

        {selectedNotes.length === 0 ? (
          <p className="text-[12px] text-[#667085] leading-relaxed">
            Nhấn chọn một hoặc nhiều khối nốt trên lưới để chỉnh tinh cao độ, độ rung, formant và âm gió.
          </p>
        ) : firstNote?.isUnvoiced && voicedSelected.length === 0 ? (
          <SliderRow
            label="Âm lượng hơi thở / sibilance"
            value={firstNote.sibilanceGainDb}
            min={-18}
            max={6}
            step={0.5}
            unit=" dB"
            teal
            onChange={(v) => onUpdateSelectedNotes({ sibilanceGainDb: v })}
          />
        ) : (
          <div className="space-y-3">
            <SliderRow
              label="Lệch so với gốc"
              value={shiftCents}
              min={-200}
              max={200}
              unit=" c"
              onChange={(v) => {
                if (!firstNote) return;
                onUpdateSelectedNotes({ targetMidi: firstNote.originalMidi + v / 100 });
              }}
            />
            <SliderRow
              label="Độ rung (Vibrato)"
              value={Math.round((firstNote?.vibratoScale ?? 1) * 100)}
              min={0}
              max={200}
              unit="%"
              onChange={(v) => onUpdateSelectedNotes({ vibratoScale: v / 100 })}
            />
            <SliderRow
              label="Làm phẳng Drift"
              value={Math.round((firstNote?.driftFlatten ?? 0) * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onUpdateSelectedNotes({ driftFlatten: v / 100 })}
            />
            <SliderRow
              label="Màu giọng (Formant)"
              value={firstNote?.formantShift ?? 0}
              min={-12}
              max={12}
              step={0.5}
              unit=" st"
              teal
              onChange={(v) => onUpdateSelectedNotes({ formantShift: v })}
            />
            <SliderRow
              label="Âm lượng nốt (Gain)"
              value={firstNote?.gainDb ?? 0}
              min={-12}
              max={12}
              step={0.5}
              unit=" dB"
              onChange={(v) => onUpdateSelectedNotes({ gainDb: v })}
            />
          </div>
        )}
      </div>

      {/* Section 4: Presets */}
      <div className="p-4 space-y-2">
        <h2 className="text-[12px] font-semibold text-[#E4E7EC] mb-2">Mẫu xử lý nhanh</h2>
        <div className="space-y-1.5">
          {TUNING_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset.id)}
              className="w-full text-left px-3 py-2 rounded-md bg-[#0D0F13] hover:bg-[#1D222B] border border-white/[0.06] transition-colors cursor-pointer group"
            >
              <div className="text-[12px] font-medium text-[#E4E7EC] group-hover:text-orange-400 transition-colors">
                {preset.name}
              </div>
              <div className="text-[11px] text-[#667085] leading-snug mt-0.5">
                {preset.description}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Quiet version readout */}
      <div className="mt-auto px-4 py-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-[#667085] font-mono-num">
        <span className="font-sans">LửaTuning v{getAppVersion()}</span>
        <span>Xuất kế: {nextExportTag}</span>
      </div>
    </aside>
  );
};

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  teal?: boolean;
  onChange: (value: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  teal = false,
  onChange,
}) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between text-[12px]">
      <span className="text-[#98A2B3]">{label}</span>
      <span className="font-mono-num text-[#E4E7EC]">
        {Number.isInteger(step) ? Math.round(value) : value.toFixed(1)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`studio-slider ${teal ? 'studio-slider-teal' : ''}`}
    />
  </div>
);
