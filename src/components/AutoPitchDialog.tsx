import React, { useRef } from 'react';
import { Check, Upload, X } from 'lucide-react';
import { NOTE_NAMES, SCALE_LABELS } from '../audio/musicTheory';
import { ScaleConfig } from '../types/vocal';

export interface AutoPitchParams {
  notesPct: number;        // 0..100
  amountPct: number;       // 0..100
  minNoteLengthSec: number; // 0..1.0
  snapToScale: boolean;
  snapToMidiRef: boolean;
}

interface AutoPitchDialogProps {
  params: AutoPitchParams;
  scale: ScaleConfig;
  targetCount: number;
  selectedOnly: boolean;
  inspectorOpen: boolean;
  midiRefFileName: string | null;
  midiRefCount: number;
  onChangeParams: (next: AutoPitchParams) => void;
  onImportMidiRef: (file: File) => void;
  onClearMidiRef: () => void;
  onCancel: () => void;
  onOk: () => void;
}

export const AutoPitchDialog: React.FC<AutoPitchDialogProps> = ({
  params,
  scale,
  targetCount,
  selectedOnly,
  inspectorOpen,
  midiRefFileName,
  midiRefCount,
  onChangeParams,
  onImportMidiRef,
  onClearMidiRef,
  onCancel,
  onOk,
}) => {
  const midiInputRef = useRef<HTMLInputElement>(null);
  const scaleName = `${NOTE_NAMES[((scale.root % 12) + 12) % 12]} - ${SCALE_LABELS[scale.type]}`;

  return (
    <div
      className={`fixed ${inspectorOpen ? 'right-[276px]' : 'right-4'} bottom-[88px] z-40 w-[320px] rounded-[6px] bg-[#2a292d] border border-white/15 shadow-[0_18px_48px_rgba(0,0,0,0.65)] overflow-hidden select-none text-[#e7e6ea]`}
      role="dialog"
      aria-label="Automatic Pitch Correction"
    >
      {/* Header matching Vovious dark matte dialog bar */}
      <div className="px-3.5 py-2.5 bg-[#36353a] border-b border-black/50 flex items-center justify-between">
        <span className="text-[12px] font-semibold tracking-[-0.01em] text-zinc-100">
          Automatic Pitch Correction
        </span>
        <span className="text-[10px] text-zinc-400 font-mono-num">
          {selectedOnly ? `${targetCount} selected` : `All (${targetCount})`}
        </span>
      </div>

      {/* Controls body */}
      <div className="px-4 py-3.5 space-y-3.5">
        {/* Notes slider */}
        <DialogSlider
          label="Notes"
          value={params.notesPct}
          min={0}
          max={100}
          step={1}
          display={`${Math.round(params.notesPct)} %`}
          onChange={(v) => onChangeParams({ ...params, notesPct: v })}
        />

        {/* Amount slider */}
        <DialogSlider
          label="Amount"
          value={params.amountPct}
          min={0}
          max={100}
          step={1}
          display={`${Math.round(params.amountPct)} %`}
          onChange={(v) => onChangeParams({ ...params, amountPct: v })}
        />

        {/* Min Note Length slider */}
        <DialogSlider
          label="Min Note Length"
          value={params.minNoteLengthSec}
          min={0}
          max={1}
          step={0.01}
          display={`${params.minNoteLengthSec.toFixed(2)} sec`}
          onChange={(v) => onChangeParams({ ...params, minNoteLengthSec: v })}
        />

        {/* Checkboxes matching Vovious video */}
        <div className="pt-1 space-y-2.5">
          <DialogCheckbox
            checked={params.snapToScale}
            label={`Snap To Scale (${scaleName})`}
            onChange={() => onChangeParams({ ...params, snapToScale: !params.snapToScale })}
          />

          <div className="flex items-center justify-between gap-2">
            <DialogCheckbox
              checked={params.snapToMidiRef}
              disabled={midiRefCount === 0}
              label={
                midiRefFileName
                  ? `Snap To Midi Reference (${midiRefCount})`
                  : 'Snap To Midi Reference'
              }
              onChange={() => {
                if (midiRefCount > 0) {
                  onChangeParams({ ...params, snapToMidiRef: !params.snapToMidiRef });
                } else {
                  midiInputRef.current?.click();
                }
              }}
            />

            <input
              ref={midiInputRef}
              type="file"
              accept=".mid,.midi"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportMidiRef(file);
                e.target.value = '';
              }}
            />

            {midiRefFileName ? (
              <button
                type="button"
                onClick={onClearMidiRef}
                title={`Gỡ ${midiRefFileName}`}
                className="p-1 rounded-[3px] text-zinc-400 hover:text-rose-300 hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => midiInputRef.current?.click()}
                title="Nhập file MIDI mẫu (.mid)"
                className="px-1.5 py-0.5 rounded-[3px] bg-[#212024] hover:bg-[#3e3d43] border border-white/10 text-[10px] text-zinc-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Upload className="w-2.5 h-2.5" />
                .mid
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Footer buttons: Cancel / OK */}
      <div className="px-4 py-2.5 bg-[#242327] border-t border-black/45 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="h-7 px-4 rounded-[4px] bg-[#36353a] hover:bg-[#434248] border border-black/45 text-[11.5px] font-medium text-zinc-200 transition-colors cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onOk}
          className="h-7 px-5 rounded-[4px] bg-[#4c4b52] hover:bg-[#5c5b63] border border-white/20 text-[11.5px] font-semibold text-white transition-colors cursor-pointer"
        >
          OK
        </button>
      </div>
    </div>
  );
};

const DialogSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step, display, onChange }) => (
  <div className="space-y-1.5">
    <div className="text-[11.5px] font-medium text-zinc-200">{label}</div>
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="vov-slider flex-1"
      />
      <span className="w-[58px] text-right font-mono-num text-[11px] font-medium text-zinc-100 shrink-0">
        {display}
      </span>
    </div>
  </div>
);

const DialogCheckbox: React.FC<{
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: () => void;
}> = ({ checked, label, disabled, onChange }) => (
  <button
    type="button"
    onClick={onChange}
    className={`inline-flex items-center gap-2 text-[11.5px] text-left cursor-pointer transition-colors ${
      disabled && !checked
        ? 'text-zinc-500 hover:text-zinc-300'
        : 'text-zinc-200 hover:text-white'
    }`}
  >
    <span
      className={`w-4 h-4 rounded-[3px] border flex items-center justify-center shrink-0 transition-colors ${
        checked
          ? 'bg-[#6b6972] border-zinc-200 text-white'
          : disabled
            ? 'bg-[#212024] border-zinc-600/60'
            : 'bg-[#212024] border-zinc-500/80'
      }`}
    >
      {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
    </span>
    <span className="truncate">{label}</span>
  </button>
);
