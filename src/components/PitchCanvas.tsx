import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  GitFork,
  Magnet,
  Minus,
  MousePointer2,
  MoveVertical,
  Plus,
  RotateCcw,
  Scissors,
  Waves,
  Wind,
} from 'lucide-react';
import { playAuditionTone } from '../audio/auditionSynth';
import {
  isBlackKey,
  isPitchClassInScale,
  midiToFreq,
  midiToNoteName,
  snapMidiToScale,
} from '../audio/musicTheory';
import {
  AISuggestionNote,
  EditorTool,
  ScaleConfig,
  SnapMode,
  VocalNote,
} from '../types/vocal';

interface PitchCanvasProps {
  notes: VocalNote[];
  selectedIds: Set<string>;
  onSelectIds: (ids: Set<string>) => void;
  onUpdateNotes: (notes: VocalNote[], commitHistory: boolean) => void;
  onSplitNote: (noteId: string, splitTime: number) => void;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  snapMode: SnapMode;
  scale: ScaleConfig;
  duration: number;
  bpm: number;
  currentTime: number;
  onSeek: (time: number) => void;
  waveformPeaks: number[];
  aiPreviewNotes: AISuggestionNote[] | null;
  bypass: boolean;
  onQuickSnapSelected: () => void;
  onQuickFlattenSelected: () => void;
  onQuickResetSelected: () => void;
  onQuickFormantStep: (delta: number) => void;
}

const KEY_RAIL_W = 64;
const RULER_H = 38;
const SIBILANCE_LANE_H = 34;
const GRID_TOP = RULER_H + SIBILANCE_LANE_H;
const MIN_MIDI = 45; // A2
const MAX_MIDI = 79; // G5

const DOCK_TOOLS: {
  id: EditorTool;
  label: string;
  keyHint: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'select', label: 'Chọn', keyHint: 'V', icon: MousePointer2 },
  { id: 'pitch', label: 'Cao độ', keyHint: 'P', icon: MoveVertical },
  { id: 'vibrato', label: 'Ngân', keyHint: 'M', icon: Waves },
  { id: 'transition', label: 'Luyến', keyHint: 'T', icon: GitFork },
  { id: 'split', label: 'Cắt', keyHint: 'S', icon: Scissors },
  { id: 'formant', label: 'Formant', keyHint: 'F', icon: AudioWaveform },
  { id: 'sibilance', label: 'Hơi thở', keyHint: 'B', icon: Wind },
];

type HandleKind = 'body' | 'right' | 'formant' | 'gain' | 'transition' | 'vibrato';

type DragState =
  | { kind: 'playhead' }
  | { kind: 'marquee'; startX: number; startY: number; curX: number; curY: number }
  | { kind: 'pan'; startX: number; startY: number; origScrollX: number; origScrollY: number }
  | {
      kind: 'note-move';
      noteIds: string[];
      startClientX: number;
      startClientY: number;
      initial: Map<string, VocalNote>;
      lastAuditionMidi: number;
      changed: boolean;
    }
  | {
      kind: 'note-resize';
      noteId: string;
      startClientX: number;
      initialNote: VocalNote;
      changed: boolean;
    }
  | {
      kind: 'note-param';
      param: 'vibrato' | 'transition' | 'formant' | 'sibilance';
      noteIds: string[];
      startClientY: number;
      initial: Map<string, VocalNote>;
      changed: boolean;
    };

export const PitchCanvas: React.FC<PitchCanvasProps> = ({
  notes,
  selectedIds,
  onSelectIds,
  onUpdateNotes,
  onSplitNote,
  activeTool,
  onSelectTool,
  snapMode,
  scale,
  duration,
  bpm,
  currentTime,
  onSeek,
  waveformPeaks,
  aiPreviewNotes,
  bypass,
  onQuickSnapSelected,
  onQuickFlattenSelected,
  onQuickResetSelected,
  onQuickFormantStep,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 1000, height: 560 });
  const [pxPerSec, setPxPerSec] = useState(148);
  const [rowHeight, setRowHeight] = useState(23);
  const [scrollX, setScrollX] = useState(0);
  const [scrollY, setScrollY] = useState(110);
  const [hoverInfo, setHoverInfo] = useState<{
    note: VocalNote;
    handle: HandleKind;
    x: number;
    y: number;
  } | null>(null);
  const [splitCursor, setSplitCursor] = useState<{ noteId: string; time: number; x: number } | null>(
    null
  );
  const dragRef = useRef<DragState | null>(null);
  const notesRef = useRef(notes);
  notesRef.current = notes;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const voiced = notes.filter((n) => !n.isUnvoiced);
    if (voiced.length === 0) return;
    const avgMidi = voiced.reduce((sum, n) => sum + n.originalMidi, 0) / voiced.length;
    const totalH = (MAX_MIDI - MIN_MIDI + 1) * rowHeight;
    const avgY = (MAX_MIDI - avgMidi) * rowHeight;
    const viewH = Math.max(200, size.height - GRID_TOP);
    setScrollY(Math.max(0, Math.min(totalH - viewH, avgY - viewH / 2)));
  }, [duration]); // eslint-disable-line react-hooks/exhaustive-deps

  const timeToX = useCallback(
    (t: number) => KEY_RAIL_W + (t * pxPerSec - scrollX),
    [pxPerSec, scrollX]
  );

  const xToTime = useCallback(
    (x: number) => Math.max(0, Math.min(duration, (x - KEY_RAIL_W + scrollX) / pxPerSec)),
    [duration, pxPerSec, scrollX]
  );

  const midiToY = useCallback(
    (midi: number) => GRID_TOP + (MAX_MIDI - midi) * rowHeight - scrollY,
    [rowHeight, scrollY]
  );

  const yToMidi = useCallback(
    (y: number) => MAX_MIDI - (y - GRID_TOP + scrollY) / rowHeight,
    [rowHeight, scrollY]
  );

  const getNoteGeometry = useCallback(
    (note: VocalNote) => {
      const x1 = timeToX(note.startTime);
      const x2 = timeToX(note.endTime);
      const w = Math.max(10, x2 - x1);
      const displayMidi = bypass ? note.originalMidi : note.targetMidi;
      const yc = midiToY(displayMidi);
      const maxHalfH = Math.max(8, rowHeight * 0.68);
      return { x1, x2, w, xc: (x1 + x2) / 2, yc, maxHalfH, displayMidi };
    },
    [bypass, midiToY, rowHeight, timeToX]
  );

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(size.width * dpr));
    canvas.height = Math.max(1, Math.floor(size.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { width, height } = size;

    // 1. Studio matte charcoal background
    ctx.fillStyle = '#0D0F13';
    ctx.fillRect(0, 0, width, height);

    // 2. Piano-roll pitch grid clipped below sibilance lane
    ctx.save();
    ctx.beginPath();
    ctx.rect(KEY_RAIL_W, GRID_TOP, width - KEY_RAIL_W, height - GRID_TOP);
    ctx.clip();

    for (let m = MIN_MIDI; m <= MAX_MIDI; m++) {
      const yTop = midiToY(m + 0.5);
      if (yTop > height || yTop + rowHeight < GRID_TOP) continue;

      const inScale = isPitchClassInScale(m, scale);
      const isRoot = ((m - scale.root) % 12 + 12) % 12 === 0;
      const black = isBlackKey(m);

      if (isRoot) {
        ctx.fillStyle = 'rgba(249, 115, 22, 0.065)';
      } else if (!inScale) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      } else if (black) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.014)';
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.028)';
      }
      ctx.fillRect(KEY_RAIL_W, yTop, width - KEY_RAIL_W, rowHeight);

      ctx.strokeStyle = isRoot ? 'rgba(249, 115, 22, 0.18)' : 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(KEY_RAIL_W, Math.round(yTop + rowHeight) + 0.5);
      ctx.lineTo(width, Math.round(yTop + rowHeight) + 0.5);
      ctx.stroke();
    }

    // Vertical beat & bar grid
    const secPerBeat = 60 / Math.max(40, bpm);
    const totalBeats = Math.ceil(duration / secPerBeat) + 4;
    for (let b = 0; b <= totalBeats; b++) {
      const t = b * secPerBeat;
      const x = timeToX(t);
      if (x < KEY_RAIL_W - 2 || x > width + 2) continue;
      const isBar = b % 4 === 0;
      ctx.strokeStyle = isBar ? 'rgba(255, 255, 255, 0.095)' : 'rgba(255, 255, 255, 0.032)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, GRID_TOP);
      ctx.lineTo(Math.round(x) + 0.5, height);
      ctx.stroke();
    }

    // Vovious-style smooth glide connectors between adjacent voiced notes
    const sorted = [...notes].sort((a, b) => a.startTime - b.startTime);
    ctx.strokeStyle = bypass ? 'rgba(148, 163, 184, 0.32)' : 'rgba(249, 115, 22, 0.42)';
    ctx.lineWidth = 1.7;
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (prev.isUnvoiced || curr.isUnvoiced) continue;
      if (curr.startTime - prev.endTime > 0.28) continue;

      const x1 = timeToX(prev.endTime);
      const y1 = midiToY(bypass ? prev.originalMidi : prev.targetMidi);
      const x2 = timeToX(curr.startTime);
      const y2 = midiToY(bypass ? curr.originalMidi : curr.targetMidi);
      if (x2 < KEY_RAIL_W || x1 > width) continue;

      const cpFactor = Math.max(0.1, Math.min(0.9, curr.transitionMs / 160));
      const cpX = x1 + (x2 - x1) * (0.2 + cpFactor * 0.6);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(cpX, y1, x2 - (x2 - x1) * 0.2, y2, x2, y2);
      ctx.stroke();
    }

    // AI Preview ghost outlines
    if (aiPreviewNotes && aiPreviewNotes.length > 0) {
      const aiMap = new Map(aiPreviewNotes.map((a) => [a.id, a]));
      for (const note of sorted) {
        if (note.isUnvoiced) continue;
        const sugg = aiMap.get(note.id);
        if (!sugg) continue;
        const x1 = timeToX(note.startTime);
        const x2 = timeToX(note.endTime);
        const y = midiToY(sugg.recommendedTargetMidi);
        const blobH = rowHeight * 0.72;
        if (x2 < KEY_RAIL_W || x1 > width) continue;

        ctx.save();
        ctx.strokeStyle = 'rgba(20, 184, 166, 0.88)';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.5;
        ctx.fillStyle = 'rgba(20, 184, 166, 0.11)';
        ctx.beginPath();
        ctx.roundRect(x1, y - blobH / 2, Math.max(8, x2 - x1), blobH, 5);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Voiced note blobs (Vovious sleek waveform + direct on-note smart handles)
    for (const note of sorted) {
      if (note.isUnvoiced) continue;
      const { x1, x2, w, xc, yc, maxHalfH, displayMidi } = getNoteGeometry(note);
      if (x2 < KEY_RAIL_W - 24 || x1 > width + 24) continue;

      const isSelected = selectedIds.has(note.id);
      const isHovered = hoverInfo?.note.id === note.id;
      const origY = midiToY(note.originalMidi);
      const snapped = snapMidiToScale(displayMidi, scale);
      const centsOffScale = Math.abs((displayMidi - snapped) * 100);
      const isOffPitch = centsOffScale > 22 && scale.type !== 'chromatic';
      const shiftSt = note.targetMidi - note.originalMidi;

      // Original pitch reference trace when shifted
      if (!bypass && Math.abs(shiftSt) > 0.06) {
        ctx.save();
        ctx.strokeStyle = 'rgba(20, 184, 166, 0.58)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(x1, origY);
        ctx.lineTo(x2, origY);
        ctx.stroke();
        ctx.restore();
      }

      // Organic amplitude blob shape
      const env = note.rmsEnvelope.length > 1 ? note.rmsEnvelope : [0.45, 0.85, 0.72, 0.3];
      const gainScale = Math.max(0.65, Math.min(1.25, 1 + note.gainDb * 0.035));
      ctx.beginPath();
      for (let i = 0; i < env.length; i++) {
        const px = x1 + (i / Math.max(1, env.length - 1)) * w;
        const ampH = Math.max(4, env[i] * maxHalfH * gainScale);
        if (i === 0) ctx.moveTo(px, yc - ampH);
        else ctx.lineTo(px, yc - ampH);
      }
      for (let i = env.length - 1; i >= 0; i--) {
        const px = x1 + (i / Math.max(1, env.length - 1)) * w;
        const ampH = Math.max(4, env[i] * maxHalfH * gainScale);
        ctx.lineTo(px, yc + ampH);
      }
      ctx.closePath();

      // Flame-amber gradient fill for LửaTuning identity
      const grad = ctx.createLinearGradient(0, yc - maxHalfH, 0, yc + maxHalfH);
      if (isSelected) {
        if (bypass) {
          grad.addColorStop(0, 'rgba(203, 213, 225, 0.45)');
          grad.addColorStop(1, 'rgba(148, 163, 184, 0.32)');
        } else {
          grad.addColorStop(0, 'rgba(251, 146, 60, 0.56)');
          grad.addColorStop(1, 'rgba(234, 88, 12, 0.42)');
        }
        ctx.strokeStyle = bypass ? '#E2E8F0' : '#FDBA74';
        ctx.lineWidth = 1.8;
      } else if (isOffPitch) {
        grad.addColorStop(0, 'rgba(244, 63, 94, 0.34)');
        grad.addColorStop(1, 'rgba(225, 29, 72, 0.20)');
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.72)';
        ctx.lineWidth = 1.15;
      } else {
        grad.addColorStop(0, bypass ? 'rgba(148, 163, 184, 0.26)' : 'rgba(249, 115, 22, 0.32)');
        grad.addColorStop(1, bypass ? 'rgba(100, 116, 139, 0.18)' : 'rgba(217, 119, 6, 0.18)');
        ctx.strokeStyle = bypass ? 'rgba(148, 163, 184, 0.44)' : 'rgba(251, 146, 60, 0.56)';
        ctx.lineWidth = 1.1;
      }
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.stroke();

      // Continuous F0 pitch trace curve
      const curvePts = note.pitchCurve.filter((p) => p.voiced);
      if (curvePts.length >= 2) {
        const keepFactor = bypass ? 1 : note.vibratoScale * (1 - note.driftFlatten * 0.72);
        ctx.beginPath();
        curvePts.forEach((pt, idx) => {
          const px = timeToX(pt.time);
          const deviation = pt.midi - note.originalMidi;
          const mVal = bypass ? pt.midi : note.targetMidi + deviation * keepFactor;
          const py = midiToY(mVal);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = isSelected ? '#FFF7ED' : bypass ? '#E2E8F0' : '#FDE68A';
        ctx.lineWidth = isSelected ? 2 : 1.5;
        ctx.stroke();
      }

      // Note name + cents tag when wide enough
      if (w >= 42) {
        const label = midiToNoteName(displayMidi);
        const cents = Math.round((displayMidi - Math.round(displayMidi)) * 100);
        const text = cents !== 0 ? `${label} ${cents > 0 ? '+' : ''}${cents}` : label;
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.fillStyle = isSelected ? '#FFFFFF' : 'rgba(241, 245, 249, 0.8)';
        ctx.fillText(text, x1 + 6, yc - maxHalfH - 6);
      }

      // Formant shift indicator bar when modified
      if (Math.abs(note.formantShift) > 0.2 && !(isSelected || isHovered)) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.fillRect(xc - Math.min(12, w * 0.28), yc - maxHalfH - 2, Math.min(24, w * 0.56), 2);
      }

      // Vovious Direct On-Note Smart Handles (shown cleanly on selected or hovered blob!)
      if ((isSelected || isHovered) && w >= 28 && activeTool !== 'split') {
        // 1. Top Formant micro-bar (sky cyan)
        ctx.fillStyle = hoverInfo?.note.id === note.id && hoverInfo.handle === 'formant' ? '#7DD3FC' : '#38BDF8';
        ctx.beginPath();
        ctx.roundRect(xc - 11, yc - maxHalfH - 3, 22, 4, 2);
        ctx.fill();

        // 2. Bottom Gain micro-bar (warm gold)
        ctx.fillStyle = hoverInfo?.note.id === note.id && hoverInfo.handle === 'gain' ? '#FEF08A' : '#FBBF24';
        ctx.beginPath();
        ctx.roundRect(xc - 11, yc + maxHalfH - 1, 22, 4, 2);
        ctx.fill();

        // 3. Left Transition glide diamond
        ctx.fillStyle = hoverInfo?.note.id === note.id && hoverInfo.handle === 'transition' ? '#5EEAD4' : '#14B8A6';
        ctx.beginPath();
        ctx.moveTo(x1, yc - 4.5);
        ctx.lineTo(x1 + 4.5, yc);
        ctx.lineTo(x1, yc + 4.5);
        ctx.lineTo(x1 - 4.5, yc);
        ctx.closePath();
        ctx.fill();

        // 4. Right-top Vibrato node
        ctx.fillStyle = hoverInfo?.note.id === note.id && hoverInfo.handle === 'vibrato' ? '#FDBA74' : '#FB923C';
        ctx.beginPath();
        ctx.arc(x2 - 8, yc - maxHalfH + 5, 3.6, 0, Math.PI * 2);
        ctx.fill();

        // 5. Right Timing stretch edge bar
        ctx.fillStyle = hoverInfo?.note.id === note.id && hoverInfo.handle === 'right' ? '#FFFFFF' : '#FDE68A';
        ctx.fillRect(x2 - 2.5, yc - 7, 3, 14);
      }
    }

    // Split line guide
    if (activeTool === 'split' && splitCursor) {
      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.setLineDash([3, 2]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(splitCursor.x, RULER_H);
      ctx.lineTo(splitCursor.x, height);
      ctx.stroke();
      ctx.restore();
    }

    // Marquee selection box
    if (dragRef.current?.kind === 'marquee') {
      const m = dragRef.current;
      const rx = Math.min(m.startX, m.curX);
      const ry = Math.min(m.startY, m.curY);
      const rw = Math.abs(m.curX - m.startX);
      const rh = Math.abs(m.curY - m.startY);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.12)';
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.78)';
      ctx.lineWidth = 1;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
    }

    ctx.restore();

    // 3. Dedicated Sibilance / Breath Lane below ruler (Vovious signature!)
    ctx.fillStyle = '#11141B';
    ctx.fillRect(KEY_RAIL_W, RULER_H, width - KEY_RAIL_W, SIBILANCE_LANE_H);

    ctx.save();
    ctx.beginPath();
    ctx.rect(KEY_RAIL_W, RULER_H, width - KEY_RAIL_W, SIBILANCE_LANE_H);
    ctx.clip();

    for (const note of sorted) {
      if (!note.isUnvoiced) continue;
      const x1 = timeToX(note.startTime);
      const x2 = timeToX(note.endTime);
      const w = Math.max(8, x2 - x1);
      if (x2 < KEY_RAIL_W || x1 > width) continue;
      const isSelected = selectedIds.has(note.id);
      const yTop = RULER_H + 5;
      const h = SIBILANCE_LANE_H - 10;

      ctx.save();
      ctx.fillStyle = isSelected ? 'rgba(148, 163, 184, 0.34)' : 'rgba(148, 163, 184, 0.14)';
      ctx.beginPath();
      ctx.roundRect(x1, yTop, w, h, 4);
      ctx.fill();
      ctx.clip();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
      for (let hx = x1 - h; hx < x2 + h; hx += 6) {
        ctx.beginPath();
        ctx.moveTo(hx, yTop + h);
        ctx.lineTo(hx + h, yTop);
        ctx.stroke();
      }
      ctx.restore();

      ctx.strokeStyle = isSelected ? '#E2E8F0' : 'rgba(148, 163, 184, 0.34)';
      ctx.lineWidth = isSelected ? 1.4 : 1;
      ctx.beginPath();
      ctx.roundRect(x1, yTop, w, h, 4);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, GRID_TOP + 0.5);
    ctx.lineTo(width, GRID_TOP + 0.5);
    ctx.stroke();

    // 4. Top Timeline Ruler with Overview Waveform Peaks
    ctx.fillStyle = '#14171D';
    ctx.fillRect(KEY_RAIL_W, 0, width - KEY_RAIL_W, RULER_H);

    if (waveformPeaks.length > 0 && duration > 0) {
      ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
      for (let i = 0; i < waveformPeaks.length; i++) {
        const t = (i / waveformPeaks.length) * duration;
        const x = timeToX(t);
        if (x < KEY_RAIL_W || x > width) continue;
        const ph = waveformPeaks[i] * 14;
        ctx.fillRect(x, RULER_H - 9 - ph / 2, 1.5, Math.max(1, ph));
      }
    }

    ctx.font = '500 10px "JetBrains Mono", monospace';
    for (let b = 0; b <= totalBeats; b++) {
      const t = b * secPerBeat;
      const x = timeToX(t);
      if (x < KEY_RAIL_W - 10 || x > width + 20) continue;
      const isBar = b % 4 === 0;
      ctx.strokeStyle = isBar ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.09)';
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, isBar ? 0 : RULER_H - 10);
      ctx.lineTo(Math.round(x) + 0.5, RULER_H);
      ctx.stroke();
      if (isBar) {
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText(`${Math.floor(b / 4) + 1}`, x + 4, 13);
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, RULER_H + 0.5);
    ctx.lineTo(width, RULER_H + 0.5);
    ctx.stroke();

    // 5. Left Piano Rail + Sibilance Lane Label
    ctx.fillStyle = '#11141A';
    ctx.fillRect(0, GRID_TOP, KEY_RAIL_W, height - GRID_TOP);

    ctx.fillStyle = '#14171D';
    ctx.fillRect(0, RULER_H, KEY_RAIL_W, SIBILANCE_LANE_H);
    ctx.font = '500 10px "Manrope", sans-serif';
    ctx.fillStyle = '#98A2B3';
    ctx.fillText('Âm gió', 11, RULER_H + 21);

    for (let m = MIN_MIDI; m <= MAX_MIDI; m++) {
      const yTop = midiToY(m + 0.5);
      if (yTop > height || yTop + rowHeight < GRID_TOP) continue;

      const black = isBlackKey(m);
      const isC = m % 12 === 0;
      const inScale = isPitchClassInScale(m, scale);
      const isRoot = ((m - scale.root) % 12 + 12) % 12 === 0;

      if (black) {
        ctx.fillStyle = '#171B23';
        ctx.fillRect(0, yTop, KEY_RAIL_W * 0.68, rowHeight);
        ctx.fillStyle = '#222833';
        ctx.fillRect(KEY_RAIL_W * 0.68, yTop, KEY_RAIL_W * 0.32, rowHeight);
      } else {
        ctx.fillStyle = '#222833';
        ctx.fillRect(0, yTop, KEY_RAIL_W, rowHeight);
      }

      if (inScale) {
        ctx.fillStyle = isRoot ? '#F97316' : 'rgba(249, 115, 22, 0.36)';
        ctx.fillRect(KEY_RAIL_W - 4, yTop + 3, 3, Math.max(2, rowHeight - 6));
      }

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.moveTo(0, Math.round(yTop + rowHeight) + 0.5);
      ctx.lineTo(KEY_RAIL_W, Math.round(yTop + rowHeight) + 0.5);
      ctx.stroke();

      if (isC || isRoot || rowHeight >= 18) {
        ctx.font = isC || isRoot ? '600 10px "JetBrains Mono", monospace' : '400 9px "JetBrains Mono", monospace';
        ctx.fillStyle = isRoot ? '#FB923C' : isC ? '#E2E8F0' : 'rgba(148,163,184,0.62)';
        ctx.fillText(midiToNoteName(m), 8, yTop + rowHeight / 2 + 3.5);
      }
    }

    // Corner cap
    ctx.fillStyle = '#14171D';
    ctx.fillRect(0, 0, KEY_RAIL_W, RULER_H);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(KEY_RAIL_W + 0.5, 0);
    ctx.lineTo(KEY_RAIL_W + 0.5, height);
    ctx.stroke();

    // 6. Playhead
    const phX = timeToX(currentTime);
    if (phX >= KEY_RAIL_W && phX <= width) {
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(phX, 0);
      ctx.lineTo(phX, height);
      ctx.stroke();

      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.moveTo(phX - 6, 0);
      ctx.lineTo(phX + 6, 0);
      ctx.lineTo(phX + 6, 8);
      ctx.lineTo(phX, 14);
      ctx.lineTo(phX - 6, 8);
      ctx.closePath();
      ctx.fill();
    }
  }, [
    size,
    notes,
    selectedIds,
    hoverInfo,
    scale,
    duration,
    bpm,
    currentTime,
    rowHeight,
    waveformPeaks,
    aiPreviewNotes,
    bypass,
    activeTool,
    splitCursor,
    getNoteGeometry,
    midiToY,
    timeToX,
  ]);

  useEffect(() => {
    draw();
  }, [draw]);

  const hitTestNote = (x: number, y: number): { note: VocalNote; handle: HandleKind } | null => {
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      const { x1, x2, w, xc, yc, maxHalfH } = getNoteGeometry(n);

      if (n.isUnvoiced) {
        if (x >= x1 - 3 && x <= x2 + 3 && y >= RULER_H + 3 && y <= GRID_TOP - 3) {
          return { note: n, handle: 'body' };
        }
        continue;
      }

      if (y < GRID_TOP) continue;

      // Direct Vovious smart handles on visible wide notes when selected or hovering
      if ((selectedIds.has(n.id) || hoverInfo?.note.id === n.id) && w >= 28 && activeTool !== 'split') {
        if (Math.abs(x - xc) <= 13 && Math.abs(y - (yc - maxHalfH - 1)) <= 6) {
          return { note: n, handle: 'formant' };
        }
        if (Math.abs(x - xc) <= 13 && Math.abs(y - (yc + maxHalfH + 1)) <= 6) {
          return { note: n, handle: 'gain' };
        }
        if (Math.abs(x - x1) <= 7 && Math.abs(y - yc) <= 7) {
          return { note: n, handle: 'transition' };
        }
        if (Math.abs(x - (x2 - 8)) <= 7 && Math.abs(y - (yc - maxHalfH + 5)) <= 7) {
          return { note: n, handle: 'vibrato' };
        }
      }

      if (x < x1 - 3 || x > x2 + 7) continue;
      if (y >= yc - maxHalfH - 4 && y <= yc + maxHalfH + 4) {
        if (x >= x2 - 7 && x <= x2 + 7 && activeTool === 'select') {
          return { note: n, handle: 'right' };
        }
        return { note: n, handle: 'body' };
      }
    }
    return null;
  };

  const getLocalPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getLocalPos(e);
    canvasRef.current?.setPointerCapture(e.pointerId);

    if (e.button === 1) {
      dragRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origScrollX: scrollX,
        origScrollY: scrollY,
      };
      return;
    }

    if (x < KEY_RAIL_W && y > GRID_TOP) {
      playAuditionTone(Math.round(yToMidi(y)), 0.36, 0.2);
      return;
    }

    if (x >= KEY_RAIL_W && y <= RULER_H) {
      onSeek(xToTime(x));
      dragRef.current = { kind: 'playhead' };
      return;
    }

    const hit = hitTestNote(x, y);

    if (activeTool === 'split' && hit) {
      onSplitNote(hit.note.id, xToTime(x));
      return;
    }

    if (hit) {
      const { note, handle } = hit;
      let nextSelection = new Set(selectedIds);
      if (e.shiftKey) {
        if (nextSelection.has(note.id)) nextSelection.delete(note.id);
        else nextSelection.add(note.id);
      } else if (!nextSelection.has(note.id)) {
        nextSelection = new Set([note.id]);
      }
      onSelectIds(nextSelection);

      if (!note.isUnvoiced) {
        playAuditionTone(bypass ? note.originalMidi : note.targetMidi, 0.22, 0.14);
      }

      if (handle === 'right' && !note.isUnvoiced) {
        dragRef.current = {
          kind: 'note-resize',
          noteId: note.id,
          startClientX: e.clientX,
          initialNote: { ...note },
          changed: false,
        };
        return;
      }

      const initial = new Map<string, VocalNote>();
      for (const n of notes) {
        if (nextSelection.has(n.id)) initial.set(n.id, { ...n });
      }

      // Direct Vovious smart handles trigger parameter drags immediately without switching tools!
      if (handle === 'formant' || handle === 'gain' || handle === 'transition' || handle === 'vibrato') {
        dragRef.current = {
          kind: 'note-param',
          param: handle === 'gain' ? 'sibilance' : handle,
          noteIds: Array.from(nextSelection),
          startClientY: e.clientY,
          initial,
          changed: false,
        };
        return;
      }

      if (
        activeTool === 'vibrato' ||
        activeTool === 'transition' ||
        activeTool === 'formant' ||
        activeTool === 'sibilance'
      ) {
        dragRef.current = {
          kind: 'note-param',
          param: activeTool,
          noteIds: Array.from(nextSelection),
          startClientY: e.clientY,
          initial,
          changed: false,
        };
        return;
      }

      dragRef.current = {
        kind: 'note-move',
        noteIds: Array.from(nextSelection),
        startClientX: e.clientX,
        startClientY: e.clientY,
        initial,
        lastAuditionMidi: Math.round(note.targetMidi),
        changed: false,
      };
      return;
    }

    if (!e.shiftKey) onSelectIds(new Set());
    dragRef.current = { kind: 'marquee', startX: x, startY: y, curX: x, curY: y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getLocalPos(e);
    const drag = dragRef.current;

    if (!drag) {
      const hit = hitTestNote(x, y);
      if (hit) {
        setHoverInfo({ note: hit.note, handle: hit.handle, x, y });
        setSplitCursor(activeTool === 'split' ? { noteId: hit.note.id, time: xToTime(x), x } : null);
      } else {
        setHoverInfo(null);
        setSplitCursor(null);
      }
      return;
    }

    if (drag.kind === 'playhead') {
      onSeek(xToTime(x));
      return;
    }

    if (drag.kind === 'pan') {
      const maxX = Math.max(0, duration * pxPerSec - (size.width - KEY_RAIL_W) + 80);
      const maxY = Math.max(0, (MAX_MIDI - MIN_MIDI + 1) * rowHeight - (size.height - GRID_TOP));
      setScrollX(Math.max(0, Math.min(maxX, drag.origScrollX - (e.clientX - drag.startX))));
      setScrollY(Math.max(0, Math.min(maxY, drag.origScrollY - (e.clientY - drag.startY))));
      return;
    }

    if (drag.kind === 'marquee') {
      drag.curX = x;
      drag.curY = y;
      const rx1 = Math.min(drag.startX, drag.curX);
      const rx2 = Math.max(drag.startX, drag.curX);
      const ry1 = Math.min(drag.startY, drag.curY);
      const ry2 = Math.max(drag.startY, drag.curY);
      const inside = new Set<string>();
      for (const n of notesRef.current) {
        const nx1 = timeToX(n.startTime);
        const nx2 = timeToX(n.endTime);
        const ny = n.isUnvoiced ? RULER_H + SIBILANCE_LANE_H / 2 : midiToY(bypass ? n.originalMidi : n.targetMidi);
        if (nx2 >= rx1 && nx1 <= rx2 && ny >= ry1 && ny <= ry2) inside.add(n.id);
      }
      onSelectIds(inside);
      draw();
      return;
    }

    if (drag.kind === 'note-resize') {
      const dt = (e.clientX - drag.startClientX) / pxPerSec;
      const newEnd = Math.min(duration, Math.max(drag.initialNote.startTime + 0.08, drag.initialNote.endTime + dt));
      drag.changed = true;
      onUpdateNotes(
        notesRef.current.map((n) => (n.id === drag.noteId ? { ...n, endTime: newEnd } : n)),
        false
      );
      return;
    }

    if (drag.kind === 'note-param') {
      const dy = drag.startClientY - e.clientY;
      drag.changed = true;
      onUpdateNotes(
        notesRef.current.map((n) => {
          const orig = drag.initial.get(n.id);
          if (!orig) return n;
          if (drag.param === 'vibrato') {
            return { ...n, vibratoScale: Math.max(0, Math.min(2, orig.vibratoScale + dy * 0.012)) };
          }
          if (drag.param === 'transition') {
            return { ...n, transitionMs: Math.max(0, Math.min(220, Math.round(orig.transitionMs + dy * 1.1))) };
          }
          if (drag.param === 'formant') {
            return { ...n, formantShift: Math.max(-12, Math.min(12, Number((orig.formantShift + dy * 0.08).toFixed(1)))) };
          }
          if (n.isUnvoiced) {
            return { ...n, sibilanceGainDb: Math.max(-18, Math.min(6, Number((orig.sibilanceGainDb + dy * 0.14).toFixed(1)))) };
          }
          return { ...n, gainDb: Math.max(-12, Math.min(12, Number((orig.gainDb + dy * 0.12).toFixed(1)))) };
        }),
        false
      );
      return;
    }

    if (drag.kind === 'note-move') {
      const dy = drag.startClientY - e.clientY;
      const dx = e.clientX - drag.startClientX;
      const deltaSemitones = dy / rowHeight;
      const deltaTime = activeTool === 'select' && !e.shiftKey ? dx / pxPerSec : 0;
      const effectiveSnap: SnapMode = e.shiftKey ? 'free' : snapMode;

      drag.changed = true;
      let auditionMidi: number | null = null;

      const updated = notesRef.current.map((n) => {
        const orig = drag.initial.get(n.id);
        if (!orig) return n;
        if (orig.isUnvoiced) {
          const shiftT = Math.max(-orig.startTime, Math.min(duration - orig.endTime, deltaTime));
          return { ...n, startTime: orig.startTime + shiftT, endTime: orig.endTime + shiftT };
        }
        let newTarget = orig.targetMidi + deltaSemitones;
        if (effectiveSnap === 'scale') newTarget = snapMidiToScale(newTarget, scale);
        else if (effectiveSnap === 'chromatic') newTarget = Math.round(newTarget);
        newTarget = Math.max(MIN_MIDI, Math.min(MAX_MIDI, newTarget));

        const shiftT = activeTool === 'select' ? Math.max(-orig.startTime, Math.min(duration - orig.endTime, deltaTime)) : 0;
        if (auditionMidi === null) auditionMidi = Math.round(newTarget);
        return {
          ...n,
          targetMidi: newTarget,
          startTime: orig.startTime + shiftT,
          endTime: orig.endTime + shiftT,
        };
      });

      if (auditionMidi !== null && auditionMidi !== drag.lastAuditionMidi) {
        drag.lastAuditionMidi = auditionMidi;
        playAuditionTone(auditionMidi, 0.14, 0.12);
      }

      onUpdateNotes(updated, false);
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (
      drag &&
      (drag.kind === 'note-move' || drag.kind === 'note-resize' || drag.kind === 'note-param') &&
      drag.changed
    ) {
      onUpdateNotes([...notesRef.current], true);
    }
    draw();
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const hit = hitTestNote(e.clientX - rect.left, e.clientY - rect.top);
    if (!hit || hit.note.isUnvoiced) return;
    const snapped = snapMidiToScale(hit.note.originalMidi, scale);
    onUpdateNotes(
      notes.map((n) => (n.id === hit.note.id ? { ...n, targetMidi: snapped } : n)),
      true
    );
    playAuditionTone(snapped, 0.24, 0.16);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      setPxPerSec((prev) => Math.max(60, Math.min(480, prev * (e.deltaY > 0 ? 0.88 : 1.14))));
    } else if (e.shiftKey) {
      const maxX = Math.max(0, duration * pxPerSec - (size.width - KEY_RAIL_W) + 80);
      setScrollX((prev) => Math.max(0, Math.min(maxX, prev + e.deltaY)));
    } else {
      const maxY = Math.max(0, (MAX_MIDI - MIN_MIDI + 1) * rowHeight - (size.height - GRID_TOP));
      const maxX = Math.max(0, duration * pxPerSec - (size.width - KEY_RAIL_W) + 80);
      setScrollY((prev) => Math.max(0, Math.min(maxY, prev + e.deltaY * 0.65)));
      if (Math.abs(e.deltaX) > 0) setScrollX((prev) => Math.max(0, Math.min(maxX, prev + e.deltaX)));
    }
  };

  // Focus note for bottom cent-deviation meter
  const focusNote =
    hoverInfo?.note ??
    notes.find((n) => selectedIds.has(n.id) && !n.isUnvoiced) ??
    null;
  const focusCents =
    focusNote && !focusNote.isUnvoiced
      ? Math.round((focusNote.targetMidi - Math.round(focusNote.targetMidi)) * 100)
      : 0;
  const meterPercent = Math.max(0, Math.min(100, 50 + focusCents));

  const cursorClass =
    activeTool === 'split'
      ? 'cursor-crosshair'
      : hoverInfo?.handle === 'right'
        ? 'cursor-ew-resize'
        : hoverInfo?.handle === 'formant' ||
            hoverInfo?.handle === 'gain' ||
            hoverInfo?.handle === 'vibrato' ||
            hoverInfo?.handle === 'transition' ||
            activeTool === 'pitch' ||
            activeTool === 'vibrato' ||
            activeTool === 'formant' ||
            activeTool === 'sibilance'
          ? 'cursor-ns-resize'
          : 'cursor-default';

  const handleLabelMap: Record<HandleKind, string> = {
    body: '',
    right: 'Kéo độ dài nốt',
    formant: 'Kéo Formant',
    gain: 'Kéo Âm lượng',
    transition: 'Kéo độ luyến',
    vibrato: 'Kéo độ rung',
  };

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0 min-h-0 bg-[#0D0F13] overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        style={{ width: size.width, height: size.height }}
        className={`block ${cursorClass}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setHoverInfo(null);
          setSplitCursor(null);
        }}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
      />

      {/* Minimal contextual tooltip */}
      {hoverInfo && !dragRef.current && (
        <div
          className="pointer-events-none absolute z-20 px-2.5 py-1.5 rounded-md bg-[#11141A]/95 border border-white/15 shadow-lg text-[11px] font-mono-num text-[#E6E9EF] whitespace-nowrap"
          style={{
            left: Math.min(size.width - 210, Math.max(KEY_RAIL_W + 8, hoverInfo.x + 14)),
            top: Math.max(RULER_H + 8, hoverInfo.y - 46),
          }}
        >
          {hoverInfo.note.isUnvoiced ? (
            <span>Âm gió · {hoverInfo.note.sibilanceGainDb > 0 ? `+${hoverInfo.note.sibilanceGainDb}` : hoverInfo.note.sibilanceGainDb} dB</span>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-orange-400 font-semibold">
                {midiToNoteName(hoverInfo.note.targetMidi)}
              </span>
              <span className="text-white/25">·</span>
              <span>{focusCents > 0 ? `+${focusCents}` : focusCents}c</span>
              <span className="text-white/25">·</span>
              <span className="text-[#98A2B3]">{Math.round(midiToFreq(hoverInfo.note.targetMidi))} Hz</span>
              {handleLabelMap[hoverInfo.handle] && (
                <>
                  <span className="text-white/25">·</span>
                  <span className="text-sky-300 font-sans">{handleLabelMap[hoverInfo.handle]}</span>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Vovious Live Cent-Deviation Meter (bottom-left) */}
      <div className="absolute left-[76px] bottom-3 z-20 hidden md:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-[#13161D]/92 border border-white/[0.08] backdrop-blur-md">
        <span className="text-[11px] font-mono-num font-semibold text-orange-400 min-w-[28px]">
          {focusNote && !focusNote.isUnvoiced ? midiToNoteName(focusNote.targetMidi) : '—'}
        </span>
        <div className="relative w-28 h-2 rounded-full bg-[#222732] overflow-hidden">
          <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/30" />
          <div
            className="absolute top-0 bottom-0 w-2 rounded-full bg-orange-500 transition-transform duration-75"
            style={{ left: `calc(${meterPercent}% - 4px)` }}
          />
        </div>
        <span className="text-[11px] font-mono-num text-[#CBD5E1] min-w-[38px] text-right">
          {focusNote && !focusNote.isUnvoiced ? `${focusCents > 0 ? '+' : ''}${focusCents}c` : '0c'}
        </span>
      </div>

      {/* Vovious Floating Selection Quick-Action Strip */}
      {selectedIds.size > 0 && (
        <div className="absolute left-1/2 -translate-x-1/2 bottom-[60px] z-20 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#151921]/95 border border-white/[0.12] shadow-xl backdrop-blur-md">
          <span className="px-2 text-[11px] font-mono-num text-[#98A2B3] whitespace-nowrap">
            {selectedIds.size} nốt
          </span>
          <span className="h-4 w-px bg-white/10" />
          <button
            type="button"
            onClick={onQuickSnapSelected}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-orange-300 hover:bg-orange-500/15 rounded cursor-pointer whitespace-nowrap"
          >
            <Magnet className="w-3 h-3" />
            <span>Khóa Scale</span>
          </button>
          <button
            type="button"
            onClick={onQuickFlattenSelected}
            className="px-2.5 py-1 text-[11px] font-medium text-[#E4E7EC] hover:bg-white/10 rounded cursor-pointer whitespace-nowrap"
          >
            Phẳng Drift
          </button>
          <button
            type="button"
            onClick={() => onQuickFormantStep(-1)}
            className="px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/15 rounded cursor-pointer whitespace-nowrap"
          >
            Formant -
          </button>
          <button
            type="button"
            onClick={() => onQuickFormantStep(1)}
            className="px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/15 rounded cursor-pointer whitespace-nowrap"
          >
            Formant +
          </button>
          <button
            type="button"
            onClick={onQuickResetSelected}
            className="px-2.5 py-1 text-[11px] font-medium text-[#98A2B3] hover:text-white hover:bg-white/10 rounded cursor-pointer whitespace-nowrap"
          >
            Về gốc
          </button>
        </div>
      )}

      {/* Vovious Floating Bottom Center Tool Dock */}
      <div className="absolute left-1/2 -translate-x-1/2 bottom-3 z-20 flex items-center gap-0.5 p-1 rounded-xl bg-[#13161D]/95 border border-white/[0.12] shadow-2xl backdrop-blur-md">
        {DOCK_TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool.id)}
              title={`${tool.label} (${tool.keyHint})`}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-orange-500 text-[#11141A] font-semibold'
                  : 'text-[#98A2B3] hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tool.label}</span>
            </button>
          );
        })}
      </div>

      {/* Zoom Controls (bottom-right) */}
      <div className="absolute right-3 bottom-3 z-20 flex items-center gap-1 bg-[#13161D]/92 border border-white/[0.08] rounded-lg p-1 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setPxPerSec((p) => Math.max(60, p * 0.8))}
          title="Thu nhỏ ngang"
          className="p-1 text-[#98A2B3] hover:text-white rounded cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setPxPerSec(148);
            setRowHeight(23);
            setScrollX(0);
          }}
          title="Đặt lại góc nhìn"
          className="p-1 text-[#98A2B3] hover:text-white rounded cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => setPxPerSec((p) => Math.min(480, p * 1.25))}
          title="Phóng to ngang"
          className="p-1 text-[#98A2B3] hover:text-white rounded cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {aiPreviewNotes && (
        <div className="absolute right-3 top-[82px] z-20 px-3 py-1.5 rounded-md bg-teal-500/15 border border-teal-500/40 text-teal-200 text-[12px] font-medium">
          Xem trước AI Tuning (viền xanh nét đứt)
        </div>
      )}
    </div>
  );
};
