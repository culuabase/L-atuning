import React, { useRef } from 'react';
import {
  Mic,
  Pause,
  Play,
  Redo2,
  Repeat,
  SkipBack,
  Square,
  Undo2,
  Upload,
} from 'lucide-react';
import { DEMO_STEMS } from '../audio/vocalSynth';
import { formatBarBeat, formatTimecode } from '../audio/musicTheory';
import { SnapMode } from '../types/vocal';

interface TransportBarProps {
  snapMode: SnapMode;
  onChangeSnap: (mode: SnapMode) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  isLooping: boolean;
  onToggleLoop: () => void;
  bypass: boolean;
  onToggleBypass: () => void;
  currentTime: number;
  duration: number;
  bpm: number;
  onChangeBpm: (bpm: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  activeStemId: string;
  onSelectStem: (stemId: string) => void;
  customFileName: string | null;
  onImportFile: (file: File) => void;
  isRecording: boolean;
  onToggleRecord: () => void;
  isProcessing: boolean;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  snapMode,
  onChangeSnap,
  isPlaying,
  onTogglePlay,
  onStop,
  isLooping,
  onToggleLoop,
  bypass,
  onToggleBypass,
  currentTime,
  duration,
  bpm,
  onChangeBpm,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  activeStemId,
  onSelectStem,
  customFileName,
  onImportFile,
  isRecording,
  onToggleRecord,
  isProcessing,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="shrink-0 bg-[#13161C] border-b border-white/[0.08] px-4 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      {/* Left: Transport + Timecode */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="flex items-center bg-[#0D0F13] rounded-lg p-0.5 border border-white/[0.06]">
          <button
            type="button"
            onClick={onStop}
            title="Về đầu (0)"
            className="p-1.5 text-[#98A2B3] hover:text-white rounded transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            title="Phát / Tạm dừng (Space)"
            className={`p-1.5 rounded transition-colors cursor-pointer ${
              isPlaying
                ? 'bg-orange-500 text-[#11141A]'
                : 'text-white hover:bg-white/10'
            }`}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleLoop}
            title="Lặp lại (L)"
            className={`p-1.5 rounded transition-colors cursor-pointer ${
              isLooping
                ? 'text-orange-400 bg-orange-500/15'
                : 'text-[#98A2B3] hover:text-white'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-3 px-3 py-1 bg-[#0D0F13] border border-white/[0.06] rounded-lg font-mono-num text-[12px]">
          <span className="text-[#F1F4F9] min-w-[66px]">{formatTimecode(currentTime)}</span>
          <span className="text-white/20">|</span>
          <span className="text-orange-400 min-w-[44px]">{formatBarBeat(currentTime, bpm)}</span>
          <span className="text-white/20">|</span>
          <label className="flex items-center gap-1 text-[#98A2B3]">
            <input
              type="number"
              min={50}
              max={200}
              value={bpm}
              onChange={(e) => onChangeBpm(Math.max(50, Math.min(200, Number(e.target.value) || 108)))}
              className="w-10 bg-transparent text-[#E6E9EF] text-right focus:outline-none focus:text-orange-400"
            />
            <span className="text-[11px] text-[#667085]">BPM</span>
          </label>
        </div>

        <span className="hidden xl:inline text-[11px] text-[#667085] font-mono-num whitespace-nowrap">
          / {formatTimecode(duration)}
        </span>
      </div>

      {/* Right: Audio Source, Record, Bypass, Undo, Snap */}
      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        <select
          value={customFileName ? 'custom' : activeStemId}
          onChange={(e) => {
            if (e.target.value !== 'custom') onSelectStem(e.target.value);
          }}
          aria-label="Chọn bản thu vocal mẫu"
          className="h-8 px-2.5 text-[12px] bg-[#0D0F13] border border-white/[0.08] text-[#E6E9EF] rounded-md focus:outline-none focus:border-orange-500/60 max-w-[180px] truncate cursor-pointer"
        >
          {customFileName && <option value="custom">{customFileName}</option>}
          {DEMO_STEMS.map((stem) => (
            <option key={stem.id} value={stem.id}>
              {stem.title}
            </option>
          ))}
        </select>

        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportFile(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          title="Nhập file âm thanh (WAV, MP3, FLAC, OGG)"
          className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium bg-[#1C212A] hover:bg-[#252B36] text-[#E4E7EC] border border-white/[0.08] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Nhập Audio</span>
        </button>

        <button
          type="button"
          onClick={onToggleRecord}
          title={isRecording ? 'Dừng thu âm' : 'Thu âm micro trực tiếp'}
          className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isRecording
              ? 'bg-red-500/20 border-red-500/60 text-red-300'
              : 'bg-[#1C212A] hover:bg-[#252B36] border-white/[0.08] text-[#E4E7EC]'
          }`}
        >
          {isRecording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
          <span className="hidden lg:inline">{isRecording ? 'Dừng' : 'Thu âm'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleBypass}
          title="So sánh gốc / đã chỉnh (Bypass)"
          className={`h-8 px-2.5 text-[12px] font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            bypass
              ? 'bg-teal-500/15 border-teal-500/50 text-teal-300'
              : 'bg-[#1C212A] hover:bg-[#252B36] border-white/[0.08] text-[#98A2B3]'
          }`}
        >
          {bypass ? 'Đang nghe Gốc' : 'Bypass'}
        </button>

        <div className="flex items-center bg-[#0D0F13] border border-white/[0.06] rounded-md p-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Hoàn tác (Ctrl+Z)"
            className="p-1.5 text-[#98A2B3] hover:text-white disabled:opacity-30 rounded cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Làm lại (Ctrl+Y)"
            className="p-1.5 text-[#98A2B3] hover:text-white disabled:opacity-30 rounded cursor-pointer disabled:cursor-not-allowed"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <select
          value={snapMode}
          onChange={(e) => onChangeSnap(e.target.value as SnapMode)}
          aria-label="Chế độ khóa nốt"
          className="h-8 px-2 text-[12px] bg-[#0D0F13] border border-white/[0.08] text-[#E6E9EF] rounded-md focus:outline-none focus:border-orange-500/60 cursor-pointer"
        >
          <option value="scale">Khóa Scale</option>
          <option value="chromatic">Nửa cung</option>
          <option value="free">Tự do</option>
        </select>

        {isProcessing && (
          <span className="text-[11px] text-orange-400 whitespace-nowrap">Đang cập nhật</span>
        )}
      </div>
    </div>
  );
};
