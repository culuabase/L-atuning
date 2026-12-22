import React, { useRef } from 'react';
import {
  Activity,
  ArrowLeftRight,
  ArrowUpDown,
  Equal,
  GitCommitHorizontal,
  Mic,
  MousePointer2,
  Music2,
  PanelRight,
  Play,
  Redo2,
  Repeat,
  Scissors,
  SkipBack,
  SkipForward,
  Square,
  Tag,
  Undo2,
  Upload,
} from 'lucide-react';
import { DEMO_STEMS } from '../audio/vocalSynth';
import { EditorTool } from '../types/vocal';

interface TransportBarProps {
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  showBlobs: boolean;
  onToggleBlobs: () => void;
  showCurve: boolean;
  onToggleCurve: () => void;
  showNoteLabels: boolean;
  onToggleNoteLabels: () => void;
  autoPitchOpen: boolean;
  onToggleAutoPitch: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onSkipStart: () => void;
  onSkipEnd: () => void;
  isLooping: boolean;
  onToggleLoop: () => void;
  bypass: boolean;
  onToggleBypass: () => void;
  abSlot: 'A' | 'B';
  onSwitchAbSlot: (slot: 'A' | 'B') => void;
  volumePct: number;
  onChangeVolume: (vol: number) => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  activeStemId: string;
  onSelectStem: (stemId: string) => void;
  customFileName: string | null;
  onImportFile: (file: File) => void;
  onImportBeat: (file: File) => void;
  hasBeat: boolean;
  isRecording: boolean;
  onToggleRecord: () => void;
  isProcessing: boolean;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  activeTool,
  onSelectTool,
  showBlobs,
  onToggleBlobs,
  showCurve,
  onToggleCurve,
  showNoteLabels,
  onToggleNoteLabels,
  autoPitchOpen,
  onToggleAutoPitch,
  isPlaying,
  onTogglePlay,
  onStop,
  onSkipStart,
  onSkipEnd,
  isLooping,
  onToggleLoop,
  bypass,
  onToggleBypass,
  abSlot,
  onSwitchAbSlot,
  volumePct,
  onChangeVolume,
  inspectorOpen,
  onToggleInspector,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  activeStemId,
  onSelectStem,
  customFileName,
  onImportFile,
  onImportBeat,
  hasBeat,
  isRecording,
  onToggleRecord,
  isProcessing,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const beatFileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="shrink-0 h-11 px-3 bg-[#323034] border-b border-black/55 flex items-center justify-between gap-3 overflow-x-auto">
      {/* Left: Exact Vovious Transport + Mode + View + Notes + Edit */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Transport Cluster */}
        <div className="flex items-center gap-0.5">
          <IconBtn title="Dừng" onClick={onStop}>
            <Square className="w-3.5 h-3.5" />
          </IconBtn>
          <IconBtn title="Về đầu" onClick={onSkipStart}>
            <SkipBack className="w-3.5 h-3.5" />
          </IconBtn>
          <IconBtn title="Phát / Tạm dừng (Space)" active={isPlaying} onClick={onTogglePlay}>
            <Play className={`w-3.5 h-3.5 ${isPlaying ? 'fill-current' : ''}`} />
          </IconBtn>
          <IconBtn title="Tới cuối" onClick={onSkipEnd}>
            <SkipForward className="w-3.5 h-3.5" />
          </IconBtn>
          <IconBtn title="Lặp chu kỳ Cycle (L)" active={isLooping} onClick={onToggleLoop}>
            <Repeat className="w-3.5 h-3.5" />
          </IconBtn>
        </div>

        {/* Mode group */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-zinc-400">Mode</span>
          <div className="flex items-center bg-[#262629] rounded p-0.5 border border-black/40">
            <ModeBtn
              title="Main Tool — Chuột thông minh (V)"
              active={activeTool === 'select'}
              onClick={() => onSelectTool('select')}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
            </ModeBtn>
            <ModeBtn
              title="Cao độ (P)"
              active={activeTool === 'pitch'}
              onClick={() => onSelectTool('pitch')}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </ModeBtn>
            <ModeBtn
              title="Thời gian / Dịch ngang (R)"
              active={activeTool === 'time'}
              onClick={() => onSelectTool('time')}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </ModeBtn>
            <ModeBtn
              title="Đường luyến (T)"
              active={activeTool === 'transition'}
              onClick={() => onSelectTool('transition')}
            >
              <GitCommitHorizontal className="w-3.5 h-3.5" />
            </ModeBtn>
            <ModeBtn
              title="Cắt nốt (S)"
              active={activeTool === 'split'}
              onClick={() => onSelectTool('split')}
            >
              <Scissors className="w-3.5 h-3.5" />
            </ModeBtn>
            <ModeBtn
              title="Độ rung / Làm phẳng (M)"
              active={activeTool === 'vibrato'}
              onClick={() => onSelectTool('vibrato')}
            >
              <Equal className="w-3.5 h-3.5" />
            </ModeBtn>
          </div>
        </div>

        {/* View group (Blobs & Curve toggles — signature Vovious!) */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-zinc-400">View</span>
          <div className="flex items-center bg-[#262629] rounded p-0.5 border border-black/40">
            <ModeBtn
              title="Hiện / Ẩn khối nốt"
              active={showBlobs}
              onClick={onToggleBlobs}
            >
              <span className="w-3.5 h-2 rounded-full border-[1.5px] border-current block" />
            </ModeBtn>
            <ModeBtn
              title="Hiện / Ẩn đường cao độ trắng"
              active={showCurve}
              onClick={onToggleCurve}
            >
              <Activity className="w-3.5 h-3.5" />
            </ModeBtn>
            <ModeBtn
              title="Hiện / Ẩn tên nốt và cents"
              active={showNoteLabels}
              onClick={onToggleNoteLabels}
            >
              <Tag className="w-3 h-3" />
            </ModeBtn>
          </div>
        </div>

        {/* Notes -> Vovious Automatic Pitch Correction Popover (±) */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-zinc-400">Notes</span>
          <ModeBtn
            title="Automatic Pitch Correction (±)"
            active={autoPitchOpen}
            onClick={onToggleAutoPitch}
            bordered
          >
            <span className="text-[12px] font-semibold leading-none">±</span>
          </ModeBtn>
        </div>

        {/* Bypass / Compare */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-zinc-400">Edit</span>
          <button
            type="button"
            onClick={onToggleBypass}
            title="So sánh âm thanh gốc / đã chỉnh"
            className={`px-2 py-1 rounded-[3px] text-[11px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
              bypass
                ? 'bg-orange-500/20 border-orange-500/60 text-orange-200'
                : 'bg-[#262629] border-black/45 text-zinc-300 hover:text-white'
            }`}
          >
            {bypass ? 'Original' : 'Tuned'}
          </button>

          {/* A / B instant take comparison */}
          <div className="flex items-center bg-[#262629] rounded-[3px] p-0.5 border border-black/45">
            {(['A', 'B'] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => onSwitchAbSlot(slot)}
                title={`Chuyển bản so sánh ${slot} (tự lưu bản hiện tại)`}
                className={`w-6 h-5 rounded-[2px] text-[10.5px] font-semibold transition-colors cursor-pointer ${
                  abSlot === slot
                    ? 'bg-[#6c6a72] text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {slot}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Source + Undo/Redo + Vovious Wedge Volume + Panel Toggle */}
      <div className="flex items-center gap-2 shrink-0">
        {isProcessing && (
          <span className="text-[11px] text-orange-300 whitespace-nowrap">Analyzing...</span>
        )}

        <select
          value={customFileName ? 'custom' : activeStemId}
          onChange={(e) => {
            if (e.target.value !== 'custom') onSelectStem(e.target.value);
          }}
          aria-label="Chọn vocal mẫu"
          className="h-7 px-2 text-[11px] bg-[#262629] border border-black/40 text-zinc-200 rounded focus:outline-none max-w-[140px] truncate cursor-pointer"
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
        <IconBtn title="Nhập file Vocal" onClick={() => fileRef.current?.click()}>
          <Upload className="w-3.5 h-3.5" />
        </IconBtn>
        <input
          ref={beatFileRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportBeat(file);
            e.target.value = '';
          }}
        />
        <IconBtn
          title={hasBeat ? 'Đổi beat nền (đã nạp)' : 'Nạp beat / instrumental nền'}
          active={hasBeat}
          onClick={() => beatFileRef.current?.click()}
        >
          <Music2 className={`w-3.5 h-3.5 ${hasBeat ? 'text-sky-300' : ''}`} />
        </IconBtn>
        <IconBtn
          title={isRecording ? 'Dừng thu âm' : 'Thu âm micro'}
          active={isRecording}
          onClick={onToggleRecord}
        >
          <Mic className={`w-3.5 h-3.5 ${isRecording ? 'text-rose-400' : ''}`} />
        </IconBtn>

        <div className="flex items-center">
          <IconBtn title="Hoàn tác (Ctrl+Z)" disabled={!canUndo} onClick={onUndo}>
            <Undo2 className="w-3.5 h-3.5" />
          </IconBtn>
          <IconBtn title="Làm lại (Ctrl+Y)" disabled={!canRedo} onClick={onRedo}>
            <Redo2 className="w-3.5 h-3.5" />
          </IconBtn>
        </div>

        {/* Vovious Iconic Output Gain Wedge Slider */}
        <label
          title={`Âm lượng đầu ra: ${volumePct}%`}
          className="hidden sm:flex items-center relative w-20 h-4 cursor-pointer"
        >
          <svg viewBox="0 0 80 14" className="w-20 h-3.5 overflow-visible">
            <polygon points="0,13 80,1 80,13" fill="rgba(0,0,0,0.45)" />
            <clipPath id="wedgeClip">
              <polygon points="0,13 80,1 80,13" />
            </clipPath>
            <rect
              x="0"
              y="0"
              width={Math.min(80, (volumePct / 150) * 80)}
              height="14"
              fill="#D4D4D8"
              clipPath="url(#wedgeClip)"
            />
          </svg>
          <input
            type="range"
            min={0}
            max={150}
            value={volumePct}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            className="absolute inset-0 opacity-0 cursor-pointer"
          />
        </label>

        <IconBtn
          title="Ẩn / Hiện bảng Inspector"
          active={inspectorOpen}
          onClick={onToggleInspector}
        >
          <PanelRight className="w-4 h-4" />
        </IconBtn>
      </div>
    </div>
  );
};

const IconBtn: React.FC<{
  title: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}> = ({ title, onClick, active, disabled, children }) => (
  <button
    type="button"
    title={title}
    disabled={disabled}
    onClick={onClick}
    className={`w-7 h-7 flex items-center justify-center rounded transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
      active
        ? 'bg-zinc-600/70 text-white'
        : 'text-zinc-300 hover:text-white hover:bg-white/10'
    }`}
  >
    {children}
  </button>
);

const ModeBtn: React.FC<{
  title: string;
  active: boolean;
  onClick: () => void;
  bordered?: boolean;
  children: React.ReactNode;
}> = ({ title, active, onClick, bordered, children }) => (
  <button
    type="button"
    title={title}
    onClick={onClick}
    className={`w-7 h-6 flex items-center justify-center rounded-[3px] transition-colors cursor-pointer ${
      bordered ? 'border border-black/45' : ''
    } ${
      active
        ? 'bg-[#6c6a72] text-white shadow-inner'
        : 'text-zinc-400 hover:text-zinc-100'
    }`}
  >
    {children}
  </button>
);
