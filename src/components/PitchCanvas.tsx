import React, { useCallback, useEffect, useRef, useState } from 'react';
import { playAuditionTone } from '../audio/auditionSynth';
import {
  isPitchClassInScale,
  midiToFreq,
  midiToNoteName,
  midiToVoviousColor,
  snapMidiToScale,
} from '../audio/musicTheory';
import {
  AISuggestionNote,
  CycleRange,
  DoubleClickSnapMode,
  EditorTool,
  GridDivision,
  PitchPoint,
  ScaleConfig,
  TimeDisplayMode,
  VocalNote,
} from '../types/vocal';

interface PitchCanvasProps {
  notes: VocalNote[];
  continuousCurve: PitchPoint[];
  selectedIds: Set<string>;
  onSelectIds: (ids: Set<string>) => void;
  onUpdateNotes: (notes: VocalNote[], commitHistory: boolean) => void;
  onSplitNote: (noteId: string, splitTime: number) => void;
  activeTool: EditorTool;
  scale: ScaleConfig;
  pitchMode: 'chromatic' | 'scale';
  showScaleColors: boolean;
  snapToSemitones: boolean;
  doubleClickSnap: DoubleClickSnapMode;
  showBlobs: boolean;
  showCurve: boolean;
  showNoteLabels: boolean;
  timeDisplayMode: TimeDisplayMode;
  beatsPerBar: number;
  gridDivision: GridDivision;
  snapCycle: boolean;
  cycleRange: CycleRange;
  onChangeCycleRange: (range: CycleRange) => void;
  refA4: number;
  uiBrightness: number; // -30..+30
  duration: number;
  bpm: number;
  currentTime: number;
  onSeek: (time: number) => void;
  waveformPeaks: number[];
  aiPreviewNotes: AISuggestionNote[] | null;
  bypass: boolean;
  previewSound: boolean;
  onQuickSnapSelected: () => void;
  onQuickFlattenSelected: () => void;
  onQuickResetSelected: () => void;
  onQuickFormantStep: (delta: number) => void;
  onQuickMergeSelected: () => void;
  isPlaying: boolean;
  onDoubleClickPlayToggle: (timeSec: number) => void;
}

const KEY_RAIL_W = 52;
const RULER_H = 38;
const CYCLE_BAR_H = 12;
const MINIMAP_H = 74;
const MIN_MIDI = 44; // G#2
const MAX_MIDI = 80; // G#5

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function shiftHexLight(baseRgb: [number, number, number], deltaPct: number): string {
  const f = 1 + deltaPct / 100;
  const r = clamp(Math.round(baseRgb[0] * f), 10, 95);
  const g = clamp(Math.round(baseRgb[1] * f), 10, 95);
  const b = clamp(Math.round(baseRgb[2] * f), 10, 98);
  return `rgb(${r},${g},${b})`;
}

type DragState =
  | { kind: 'playhead' }
  | { kind: 'cycle-move'; startTime: number; origStart: number; origEnd: number }
  | { kind: 'cycle-left' }
  | { kind: 'cycle-right' }
  | { kind: 'marquee'; startX: number; startY: number; curX: number; curY: number }
  | { kind: 'pan'; startX: number; startY: number; origScrollX: number; origScrollY: number }
  | {
      kind: 'note-move';
      startClientX: number;
      startClientY: number;
      initial: Map<string, VocalNote>;
      lastAuditionMidi: number;
      changed: boolean;
    }
  | {
      kind: 'note-resize';
      side: 'left' | 'right';
      noteId: string;
      startClientX: number;
      initialNote: VocalNote;
      changed: boolean;
    }
  | {
      kind: 'note-param';
      param: 'vibrato' | 'transition' | 'formant' | 'sibilance';
      startClientY: number;
      initial: Map<string, VocalNote>;
      changed: boolean;
    };

type MinimapDrag =
  | { kind: 'pan'; startX: number; origScrollX: number }
  | { kind: 'left'; origEndTime: number }
  | { kind: 'right'; origStartTime: number };

export const PitchCanvas: React.FC<PitchCanvasProps> = ({
  notes,
  continuousCurve,
  selectedIds,
  onSelectIds,
  onUpdateNotes,
  onSplitNote,
  activeTool,
  scale,
  pitchMode,
  showScaleColors,
  snapToSemitones,
  doubleClickSnap,
  showBlobs,
  showCurve,
  showNoteLabels,
  timeDisplayMode,
  beatsPerBar,
  gridDivision,
  snapCycle,
  cycleRange,
  onChangeCycleRange,
  refA4,
  uiBrightness,
  duration,
  bpm,
  currentTime,
  onSeek,
  waveformPeaks,
  aiPreviewNotes,
  bypass,
  previewSound,
  onQuickSnapSelected,
  onQuickFlattenSelected,
  onQuickResetSelected,
  onQuickFormantStep,
  onQuickMergeSelected,
  onDoubleClickPlayToggle,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);

  const [size, setSize] = useState({ width: 1000, height: 520 });
  const [pxPerSec, setPxPerSec] = useState(215);
  const [rowHeight, setRowHeight] = useState(32);
  const [scrollX, setScrollX] = useState(0);
  const [scrollY, setScrollY] = useState(300);
  const [hoverInfo, setHoverInfo] = useState<{ note: VocalNote; x: number; y: number } | null>(null);
  const [hoverCursor, setHoverCursor] = useState<string>('default');
  const [splitCursorX, setSplitCursorX] = useState<number | null>(null);

  const dragRef = useRef<DragState | null>(null);
  const minimapDragRef = useRef<MinimapDrag | null>(null);
  const notesRef = useRef(notes);
  notesRef.current = notes;

  // Responsive canvas sizing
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

  const gridTop = RULER_H;
  const viewW = Math.max(120, size.width - KEY_RAIL_W);
  const viewH = Math.max(180, size.height - gridTop);
  const maxScrollX = Math.max(0, duration * pxPerSec - viewW + 40);
  const maxScrollY = Math.max(0, (MAX_MIDI - MIN_MIDI + 1) * rowHeight - viewH);

  // Auto-center vocal range vertically when stem duration changes
  const centerViewVertically = useCallback(() => {
    const voiced = notesRef.current.filter((n) => !n.isUnvoiced);
    if (voiced.length === 0) return;
    const avgMidi = voiced.reduce((s, n) => s + (bypass ? n.originalMidi : n.targetMidi), 0) / voiced.length;
    const avgY = (MAX_MIDI - avgMidi) * rowHeight;
    setScrollY(clamp(avgY - viewH / 2, 0, Math.max(0, (MAX_MIDI - MIN_MIDI + 1) * rowHeight - viewH)));
  }, [bypass, rowHeight, viewH]);

  useEffect(() => {
    centerViewVertically();
    setScrollX(0);
  }, [duration]); // eslint-disable-line react-hooks/exhaustive-deps

  const timeToX = useCallback((t: number) => KEY_RAIL_W + (t * pxPerSec - scrollX), [pxPerSec, scrollX]);
  const xToTime = useCallback(
    (x: number) => clamp((x - KEY_RAIL_W + scrollX) / pxPerSec, 0, duration),
    [duration, pxPerSec, scrollX]
  );
  const midiToY = useCallback(
    (midi: number) => gridTop + (MAX_MIDI - midi) * rowHeight - scrollY,
    [gridTop, rowHeight, scrollY]
  );
  const yToMidi = useCallback(
    (y: number) => MAX_MIDI - (y - gridTop + scrollY) / rowHeight,
    [gridTop, rowHeight, scrollY]
  );

  const gridStepSec = useCallback(() => {
    const secPerBeat = 60 / Math.max(40, bpm);
    switch (gridDivision) {
      case '1/4':
        return secPerBeat;
      case '1/8':
        return secPerBeat / 2;
      case '1/16':
        return secPerBeat / 4;
      case '1/32':
        return secPerBeat / 8;
      default:
        return 0;
    }
  }, [bpm, gridDivision]);

  const snapTime = useCallback(
    (t: number) => {
      const step = gridStepSec();
      if (!snapCycle || step <= 0) return clamp(t, 0, duration);
      return clamp(Math.round(t / step) * step, 0, duration);
    },
    [duration, gridStepSec, snapCycle]
  );

  // Vovious matte charcoal palette modulated live by UI Brightness slider!
  const bgCanvas = shiftHexLight([52, 52, 56], uiBrightness);
  const bgRail = shiftHexLight([46, 46, 49], uiBrightness);
  const bgRuler = shiftHexLight([44, 44, 47], uiBrightness);
  const bgDarkRow = shiftHexLight([44, 44, 48], uiBrightness);

  // Main Canvas Render
  const drawMain = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(size.width * dpr));
    canvas.height = Math.max(1, Math.floor(size.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { width, height } = size;

    // 1. Canvas matte background
    ctx.fillStyle = bgCanvas;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.beginPath();
    ctx.rect(KEY_RAIL_W, gridTop, width - KEY_RAIL_W, height - gridTop);
    ctx.clip();

    // 2. Horizontal pitch lanes (optional Show Scale Colors)
    for (let m = MIN_MIDI; m <= MAX_MIDI; m++) {
      const yTop = midiToY(m + 0.5);
      if (yTop > height || yTop + rowHeight < gridTop) continue;

      if (showScaleColors && scale.type !== 'chromatic') {
        const inScale = isPitchClassInScale(m, scale);
        const isRoot = ((m - scale.root) % 12 + 12) % 12 === 0;
        if (isRoot) {
          ctx.fillStyle = 'rgba(249, 115, 22, 0.14)';
        } else if (inScale) {
          ctx.fillStyle = 'rgba(139, 92, 246, 0.08)';
        } else {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        }
        ctx.fillRect(KEY_RAIL_W, yTop, width - KEY_RAIL_W, rowHeight);
      } else if (m % 12 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
        ctx.fillRect(KEY_RAIL_W, yTop, width - KEY_RAIL_W, rowHeight);
      }

      // Crisp hairline row divider (exact Vovious look)
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(KEY_RAIL_W, Math.round(yTop + rowHeight) + 0.5);
      ctx.lineTo(width, Math.round(yTop + rowHeight) + 0.5);
      ctx.stroke();
    }

    // 3. Background translucent ghost waveform silhouette (signature Vovious depth!)
    if (waveformPeaks.length > 1 && duration > 0) {
      const midY = gridTop + (height - gridTop) * 0.46;
      const maxAmpH = Math.min(200, (height - gridTop) * 0.38);

      ctx.beginPath();
      let started = false;
      for (let i = 0; i < waveformPeaks.length; i++) {
        const t = (i / (waveformPeaks.length - 1)) * duration;
        const x = timeToX(t);
        if (x < KEY_RAIL_W - 10 || x > width + 10) continue;
        const h = waveformPeaks[i] * maxAmpH;
        if (!started) {
          ctx.moveTo(x, midY - h);
          started = true;
        } else {
          ctx.lineTo(x, midY - h);
        }
      }
      for (let i = waveformPeaks.length - 1; i >= 0; i--) {
        const t = (i / (waveformPeaks.length - 1)) * duration;
        const x = timeToX(t);
        if (x < KEY_RAIL_W - 10 || x > width + 10) continue;
        const h = waveformPeaks[i] * maxAmpH;
        ctx.lineTo(x, midY + h);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
      ctx.fill();
    }

    // 4. Vertical beat & grid lines
    const secPerBeat = 60 / Math.max(40, bpm);
    const step = gridStepSec();
    if (timeDisplayMode === 'beats') {
      const subStep = step > 0 ? step : secPerBeat;
      const count = Math.ceil(duration / subStep) + 4;
      for (let i = 0; i <= count; i++) {
        const t = i * subStep;
        const x = timeToX(t);
        if (x < KEY_RAIL_W - 2 || x > width + 2) continue;
        const beatPos = t / secPerBeat;
        const isBar = Math.abs(beatPos % beatsPerBar) < 0.01 || Math.abs((beatPos % beatsPerBar) - beatsPerBar) < 0.01;
        const isBeat = Math.abs(beatPos - Math.round(beatPos)) < 0.01;
        ctx.strokeStyle = isBar
          ? 'rgba(0, 0, 0, 0.55)'
          : isBeat
            ? 'rgba(0, 0, 0, 0.34)'
            : 'rgba(255, 255, 255, 0.035)';
        ctx.lineWidth = isBar ? 1.2 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, gridTop);
        ctx.lineTo(Math.round(x) + 0.5, height);
        ctx.stroke();
      }
    } else {
      const tStep = 0.5;
      for (let t = 0; t <= duration + 1; t += tStep) {
        const x = timeToX(t);
        if (x < KEY_RAIL_W - 2 || x > width + 2) continue;
        const isSec = Math.abs(t - Math.round(t)) < 0.01;
        ctx.strokeStyle = isSec ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.04)';
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, gridTop);
        ctx.lineTo(Math.round(x) + 0.5, height);
        ctx.stroke();
      }
    }

    // 5. AI Preview ghost outlines if active
    const sorted = [...notes].sort((a, b) => a.startTime - b.startTime);
    if (aiPreviewNotes && aiPreviewNotes.length > 0) {
      const aiMap = new Map(aiPreviewNotes.map((a) => [a.id, a]));
      for (const note of sorted) {
        if (note.isUnvoiced) continue;
        const sugg = aiMap.get(note.id);
        if (!sugg) continue;
        const x1 = timeToX(note.startTime);
        const x2 = timeToX(note.endTime);
        const y = midiToY(sugg.recommendedTargetMidi);
        if (x2 < KEY_RAIL_W || x1 > width) continue;
        ctx.save();
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.9)';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.6;
        ctx.fillStyle = 'rgba(20, 184, 166, 0.14)';
        ctx.beginPath();
        ctx.roundRect(x1, y - rowHeight * 0.36, Math.max(8, x2 - x1), rowHeight * 0.72, 6);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 6. Vovious Vibrant Pitch-Warped Organic Note Blobs + subtle Sibilance ribbons
    if (showBlobs) {
      // Subtle translucent sibilance/breath ribbons along top edge
      for (const note of sorted) {
        if (!note.isUnvoiced) continue;
        const x1 = timeToX(note.startTime);
        const x2 = timeToX(note.endTime);
        if (x2 < KEY_RAIL_W || x1 > width) continue;
        ctx.save();
        ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.fillRect(x1, gridTop + 2, Math.max(4, x2 - x1), 11);
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.28)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let hx = x1; hx < x2; hx += 6) {
          ctx.moveTo(hx, gridTop + 13);
          ctx.lineTo(Math.min(x2, hx + 5), gridTop + 2);
        }
        ctx.stroke();
        ctx.restore();
      }

      for (const note of sorted) {
        if (note.isUnvoiced) continue;
        const x1 = timeToX(note.startTime);
        const x2 = timeToX(note.endTime);
        const w = Math.max(10, x2 - x1);
        if (x2 < KEY_RAIL_W - 24 || x1 > width + 24) continue;

        const displayMidi = bypass ? note.originalMidi : note.targetMidi;
        const yc = midiToY(displayMidi);
        const isSelected = selectedIds.has(note.id);
        const outOfScale =
          showScaleColors && pitchMode === 'scale' && !isPitchClassInScale(Math.round(displayMidi), scale);
        const maxHalfH = Math.max(10, rowHeight * 0.72);
        const color = midiToVoviousColor(displayMidi);
        const keepFactor = bypass ? 1 : note.vibratoScale * (1 - note.driftFlatten * 0.72);

        // Soft original pitch ghost line if modified
        if (!bypass && Math.abs(note.targetMidi - note.originalMidi) > 0.08) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(x1, midiToY(note.originalMidi));
          ctx.lineTo(x2, midiToY(note.originalMidi));
          ctx.stroke();
          ctx.restore();
        }

        // Build smooth pitch-warped Vovious organic silhouette hugging the pitch curve + RMS envelope
        const env = note.rmsEnvelope.length > 2 ? note.rmsEnvelope : [0.35, 0.85, 0.92, 0.78, 0.35];
        const voicedPts = note.pitchCurve.filter((p) => p.voiced);
        const gainScale = clamp(1 + note.gainDb * 0.032, 0.62, 1.25);
        const samples = clamp(Math.round(w / 9), 12, 34);

        const topPts: { x: number; y: number }[] = [];
        const botPts: { x: number; y: number }[] = [];

        let minY = Infinity;
        let maxY = -Infinity;

        for (let s = 0; s <= samples; s++) {
          const u = s / samples;
          const px = x1 + u * w;
          const t = note.startTime + u * (note.endTime - note.startTime);

          // Sample interpolated RMS amplitude
          const ePos = u * (env.length - 1);
          const ei = Math.floor(ePos);
          const ef = ePos - ei;
          const a0 = env[ei];
          const a1 = env[Math.min(env.length - 1, ei + 1)];
          const amp = a0 + (a1 - a0) * ef;

          // Sample local pitch contour so the blob physically ripples with vibrato & scoops (signature Vovious!)
          let localMidi = displayMidi;
          if (voicedPts.length >= 2) {
            let found = voicedPts[voicedPts.length - 1].midi;
            if (t <= voicedPts[0].time) found = voicedPts[0].midi;
            else {
              for (let k = 0; k < voicedPts.length - 1; k++) {
                const pA = voicedPts[k];
                const pB = voicedPts[k + 1];
                if (t >= pA.time && t <= pB.time) {
                  const frac = (t - pA.time) / Math.max(1e-5, pB.time - pA.time);
                  found = pA.midi + (pB.midi - pA.midi) * frac;
                  break;
                }
              }
            }
            const dev = clamp((found - note.originalMidi) * keepFactor, -0.85, 0.85);
            localMidi = displayMidi + dev;
          }

          const yMid = midiToY(localMidi);
          // Organic pinched/flared end-caps matching Vovious sculpted blobs
          const edgeDist = Math.min(u, 1 - u);
          const taper = edgeDist < 0.12 ? 0.54 + 0.46 * Math.sin((edgeDist / 0.12) * (Math.PI / 2)) : 1.0;
          // Gentle harmonic ripple blending pitch contour + amplitude
          const halfH = Math.max(5.5, (0.34 + amp * 0.66) * maxHalfH * gainScale * taper);

          const ty = yMid - halfH;
          const by = yMid + halfH;
          topPts.push({ x: px, y: ty });
          botPts.push({ x: px, y: by });
          if (ty < minY) minY = ty;
          if (by > maxY) maxY = by;
        }

        // Smooth quadratic Bezier closed blob contour
        ctx.beginPath();
        ctx.moveTo(topPts[0].x, topPts[0].y);
        for (let i = 1; i < topPts.length - 1; i++) {
          const mx = (topPts[i].x + topPts[i + 1].x) / 2;
          const my = (topPts[i].y + topPts[i + 1].y) / 2;
          ctx.quadraticCurveTo(topPts[i].x, topPts[i].y, mx, my);
        }
        const topLast = topPts[topPts.length - 1];
        ctx.lineTo(topLast.x, topLast.y);

        // Soft vertical rounded right cap
        const botLast = botPts[botPts.length - 1];
        ctx.quadraticCurveTo(topLast.x + 2.5, (topLast.y + botLast.y) / 2, botLast.x, botLast.y);

        for (let i = botPts.length - 2; i >= 1; i--) {
          const mx = (botPts[i].x + botPts[i - 1].x) / 2;
          const my = (botPts[i].y + botPts[i - 1].y) / 2;
          ctx.quadraticCurveTo(botPts[i].x, botPts[i].y, mx, my);
        }
        const botFirst = botPts[0];
        ctx.lineTo(botFirst.x, botFirst.y);
        // Soft vertical rounded left cap
        ctx.quadraticCurveTo(topPts[0].x - 2.5, (topPts[0].y + botFirst.y) / 2, topPts[0].x, topPts[0].y);
        ctx.closePath();

        // Rich vertical Vovious gradient fill
        const grad = ctx.createLinearGradient(0, minY, 0, maxY);
        if (bypass) {
          grad.addColorStop(0, 'rgba(148, 163, 184, 0.48)');
          grad.addColorStop(0.5, 'rgba(113, 113, 122, 0.36)');
          grad.addColorStop(1, 'rgba(82, 82, 91, 0.42)');
        } else {
          grad.addColorStop(0, color.top);
          grad.addColorStop(1, color.bottom);
        }
        ctx.fillStyle = grad;
        ctx.fill();

        if (isSelected) {
          ctx.save();
          ctx.shadowColor = 'rgba(255, 255, 255, 0.35)';
          ctx.shadowBlur = 8;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.9;
          ctx.stroke();
          ctx.restore();
        } else if (outOfScale) {
          ctx.strokeStyle = 'rgba(251, 146, 60, 0.85)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else {
          ctx.strokeStyle = bypass ? 'rgba(203, 213, 225, 0.4)' : 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        // Subtle horizontal pitch center line inside the blob (exact Vovious detail!)
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x1 + 3, yc);
        ctx.lineTo(x2 - 3, yc);
        ctx.stroke();

        // Selected edge grab ticks when using Main Tool
        if (isSelected && activeTool === 'select' && w >= 26) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
          ctx.fillRect(x1 + 1.5, yc - 5, 2, 10);
          ctx.fillRect(x2 - 3.5, yc - 5, 2, 10);
        }

        // Optional note name + cents label
        if (showNoteLabels && w >= 38) {
          const label = midiToNoteName(displayMidi);
          const cents = Math.round((displayMidi - Math.round(displayMidi)) * 100);
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.fillText(
            cents !== 0 ? `${label} ${cents > 0 ? '+' : ''}${cents}` : label,
            x1 + 6,
            minY - 4
          );
        }

        // Formant shift subtle indicator strip when shifted
        if (Math.abs(note.formantShift) > 0.2) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
          ctx.fillRect(x1 + 5, minY + 1, Math.max(8, w - 10), 2.5);
        }
      }
    }

    // 7. Vovious Signature Liquid-Smooth Continuous White Pitch Curve across all notes & leaps!
    if (showCurve) {
      const voicedNotes = sorted.filter((n) => !n.isUnvoiced);
      if (voicedNotes.length > 0) {
        const allPts: { x: number; y: number }[] = [];

        for (const note of voicedNotes) {
          const keepFactor = bypass ? 1 : note.vibratoScale * (1 - note.driftFlatten * 0.72);
          const pts = note.pitchCurve.filter((p) => p.voiced);
          if (pts.length === 0) {
            const m = bypass ? note.originalMidi : note.targetMidi;
            allPts.push({ x: timeToX(note.startTime), y: midiToY(m) });
            allPts.push({ x: timeToX(note.endTime), y: midiToY(m) });
            continue;
          }
          // Sample cleanly every frame (with gentle step cap for ultra crisp curves)
          for (const pt of pts) {
            const mVal = bypass ? pt.midi : note.targetMidi + (pt.midi - note.originalMidi) * keepFactor;
            allPts.push({ x: timeToX(pt.time), y: midiToY(mVal) });
          }
        }

        if (allPts.length >= 2) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
          ctx.lineWidth = 2.15;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(allPts[0].x, allPts[0].y);
          for (let i = 1; i < allPts.length - 1; i++) {
            const xc = (allPts[i].x + allPts[i + 1].x) / 2;
            const yc = (allPts[i].y + allPts[i + 1].y) / 2;
            ctx.quadraticCurveTo(allPts[i].x, allPts[i].y, xc, yc);
          }
          const last = allPts[allPts.length - 1];
          ctx.lineTo(last.x, last.y);
          ctx.stroke();
          ctx.restore();
        }
      } else if (continuousCurve.length >= 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        let active = false;
        for (const p of continuousCurve) {
          if (!p.voiced) {
            active = false;
            continue;
          }
          const x = timeToX(p.time);
          const y = midiToY(p.midi);
          if (!active) {
            ctx.moveTo(x, y);
            active = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. Split cursor guide
    if (activeTool === 'split' && splitCursorX !== null) {
      ctx.save();
      ctx.strokeStyle = '#FFFFFF';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(splitCursorX, gridTop);
      ctx.lineTo(splitCursorX, height);
      ctx.stroke();
      ctx.restore();
    }

    // 9. Marquee box
    if (dragRef.current?.kind === 'marquee') {
      const m = dragRef.current;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1;
      ctx.fillRect(
        Math.min(m.startX, m.curX),
        Math.min(m.startY, m.curY),
        Math.abs(m.curX - m.startX),
        Math.abs(m.curY - m.startY)
      );
      ctx.strokeRect(
        Math.min(m.startX, m.curX),
        Math.min(m.startY, m.curY),
        Math.abs(m.curX - m.startX),
        Math.abs(m.curY - m.startY)
      );
    }

    ctx.restore();

    // 10. Top Timeline Ruler + Draggable Cycle/Loop Bar
    ctx.fillStyle = bgRuler;
    ctx.fillRect(KEY_RAIL_W, 0, width - KEY_RAIL_W, RULER_H);

    ctx.font = '500 11px "JetBrains Mono", monospace';
    if (timeDisplayMode === 'beats') {
      const totalBeats = Math.ceil(duration / secPerBeat) + 4;
      for (let b = 0; b <= totalBeats; b++) {
        const t = b * secPerBeat;
        const x = timeToX(t);
        if (x < KEY_RAIL_W - 10 || x > width + 30) continue;
        const bar = Math.floor(b / beatsPerBar) + 1;
        const beat = (b % beatsPerBar) + 1;
        const isBar = beat === 1;
        ctx.fillStyle = isBar ? '#F1F5F9' : '#94A3B8';
        ctx.fillText(`${bar}.${beat}`, x + 4, 15);
      }
    } else {
      for (let t = 0; t <= duration + 1; t += 0.5) {
        const x = timeToX(t);
        if (x < KEY_RAIL_W - 10 || x > width + 30) continue;
        const isSec = Math.abs(t - Math.round(t)) < 0.01;
        ctx.fillStyle = isSec ? '#F1F5F9' : '#94A3B8';
        ctx.fillText(`${t.toFixed(1)}s`, x + 4, 15);
      }
    }

    // Cycle/Loop bar directly under ruler text (exact Vovious look!)
    const cy1 = Math.max(KEY_RAIL_W, timeToX(cycleRange.start));
    const cy2 = Math.min(width, timeToX(cycleRange.end));
    if (cy2 > cy1 + 4) {
      ctx.fillStyle = cycleRange.enabled ? 'rgba(212, 212, 216, 0.58)' : 'rgba(148, 163, 184, 0.25)';
      ctx.fillRect(cy1, RULER_H - CYCLE_BAR_H - 2, cy2 - cy1, CYCLE_BAR_H - 2);
      ctx.strokeStyle = cycleRange.enabled ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cy1, RULER_H - CYCLE_BAR_H - 2, cy2 - cy1, CYCLE_BAR_H - 2);
    }

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, RULER_H + 0.5);
    ctx.lineTo(width, RULER_H + 0.5);
    ctx.stroke();

    // 11. Left Minimalist Pitch Axis (exact Vovious clean labels!)
    ctx.fillStyle = bgRail;
    ctx.fillRect(0, gridTop, KEY_RAIL_W, height - gridTop);

    for (let m = MIN_MIDI; m <= MAX_MIDI; m++) {
      const yTop = midiToY(m + 0.5);
      if (yTop > height || yTop + rowHeight < gridTop) continue;
      const inScale = isPitchClassInScale(m, scale);
      const isRoot = ((m - scale.root) % 12 + 12) % 12 === 0;

      if (showScaleColors && !inScale && scale.type !== 'chromatic') {
        ctx.fillStyle = bgDarkRow;
        ctx.fillRect(0, yTop, KEY_RAIL_W, rowHeight);
      }

      ctx.font = isRoot ? '600 11px "Manrope", sans-serif' : '500 11px "Manrope", sans-serif';
      ctx.fillStyle = showScaleColors && isRoot ? '#FB923C' : 'rgba(226, 232, 240, 0.85)';
      ctx.fillText(midiToNoteName(m), 9, yTop + rowHeight / 2 + 4);

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.moveTo(0, Math.round(yTop + rowHeight) + 0.5);
      ctx.lineTo(KEY_RAIL_W, Math.round(yTop + rowHeight) + 0.5);
      ctx.stroke();
    }

    // Corner cap
    ctx.fillStyle = bgRuler;
    ctx.fillRect(0, 0, KEY_RAIL_W, RULER_H);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.moveTo(KEY_RAIL_W + 0.5, 0);
    ctx.lineTo(KEY_RAIL_W + 0.5, height);
    ctx.stroke();

    // 12. Playhead
    const phX = timeToX(currentTime);
    if (phX >= KEY_RAIL_W && phX <= width) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(phX, 0);
      ctx.lineTo(phX, height);
      ctx.stroke();
    }
  }, [
    size,
    bgCanvas,
    bgRail,
    bgRuler,
    bgDarkRow,
    gridTop,
    rowHeight,
    scale,
    showScaleColors,
    waveformPeaks,
    duration,
    bpm,
    timeDisplayMode,
    beatsPerBar,
    notes,
    continuousCurve,
    aiPreviewNotes,
    showBlobs,
    showCurve,
    showNoteLabels,
    selectedIds,
    bypass,
    activeTool,
    splitCursorX,
    cycleRange,
    currentTime,
    gridStepSec,
    midiToY,
    timeToX,
  ]);

  // Bottom Full-Width Minimap / Overview Navigator Render (exact Vovious!)
  const drawMinimap = useCallback(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(size.width * dpr));
    canvas.height = Math.max(1, Math.floor(MINIMAP_H * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = size.width;
    const h = MINIMAP_H;

    // Background
    ctx.fillStyle = shiftHexLight([34, 34, 37], uiBrightness);
    ctx.fillRect(0, 0, w, h);

    if (duration <= 0) return;

    // Neutral gray waveform across whole track
    if (waveformPeaks.length > 1) {
      const midY = h / 2;
      const amp = h * 0.38;
      ctx.fillStyle = 'rgba(161, 161, 170, 0.45)';
      ctx.beginPath();
      for (let i = 0; i < waveformPeaks.length; i++) {
        const x = (i / (waveformPeaks.length - 1)) * w;
        const y = midY - waveformPeaks[i] * amp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = waveformPeaks.length - 1; i >= 0; i--) {
        const x = (i / (waveformPeaks.length - 1)) * w;
        const y = midY + waveformPeaks[i] * amp;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Mini pitch-colored note bars overlaid
    for (const n of notes) {
      if (n.isUnvoiced) continue;
      const x1 = (n.startTime / duration) * w;
      const x2 = (n.endTime / duration) * w;
      const displayMidi = bypass ? n.originalMidi : n.targetMidi;
      const normY = 1 - clamp((displayMidi - MIN_MIDI) / (MAX_MIDI - MIN_MIDI), 0, 1);
      const y = 8 + normY * (h - 16);
      ctx.fillStyle = midiToVoviousColor(displayMidi).solid;
      ctx.beginPath();
      ctx.roundRect(x1, y - 2, Math.max(3, x2 - x1), 4, 1.5);
      ctx.fill();
    }

    // Crisp rounded-rectangle white viewport box
    const visStart = clamp(scrollX / pxPerSec, 0, duration);
    const visEnd = clamp((scrollX + viewW) / pxPerSec, 0, duration);
    const bx1 = (visStart / duration) * w;
    const bx2 = (visEnd / duration) * w;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 1.8;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.roundRect(bx1 + 1, 2, Math.max(14, bx2 - bx1 - 2), h - 4, 5);
    ctx.fill();
    ctx.stroke();

    // Playhead tick on minimap
    const phX = (currentTime / duration) * w;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(phX, 0);
    ctx.lineTo(phX, h);
    ctx.stroke();
  }, [size.width, uiBrightness, duration, waveformPeaks, notes, bypass, scrollX, pxPerSec, viewW, currentTime]);

  useEffect(() => {
    drawMain();
    drawMinimap();
  }, [drawMain, drawMinimap]);

  // Hit test voiced notes (body, left edge, right edge)
  const hitTestNote = (x: number, y: number): { note: VocalNote; edge: 'body' | 'left' | 'right' } | null => {
    if (y < gridTop || x < KEY_RAIL_W) return null;
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      if (n.isUnvoiced) continue;
      const x1 = timeToX(n.startTime);
      const x2 = timeToX(n.endTime);
      if (x < x1 - 7 || x > x2 + 7) continue;
      const yc = midiToY(bypass ? n.originalMidi : n.targetMidi);
      const halfH = Math.max(12, rowHeight * 0.78);
      if (y >= yc - halfH && y <= yc + halfH) {
        if (activeTool === 'select' && x2 - x1 > 18) {
          if (x >= x1 - 7 && x <= x1 + 7) return { note: n, edge: 'left' };
          if (x >= x2 - 7 && x <= x2 + 7) return { note: n, edge: 'right' };
        }
        return { note: n, edge: 'body' };
      }
    }
    return null;
  };

  const getLocal = (e: React.PointerEvent<HTMLCanvasElement>, el: HTMLCanvasElement | null) => {
    const rect = el!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleMainDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getLocal(e, canvasRef.current);
    canvasRef.current?.setPointerCapture(e.pointerId);

    if (e.button === 1) {
      dragRef.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, origScrollX: scrollX, origScrollY: scrollY };
      return;
    }

    // Left pitch rail click -> audition reference pitch
    if (x < KEY_RAIL_W && y >= gridTop) {
      playAuditionTone(Math.round(yToMidi(y)), 0.35, 0.18, refA4);
      return;
    }

    // Top Ruler / Cycle Bar interaction
    if (x >= KEY_RAIL_W && y <= RULER_H) {
      const cy1 = timeToX(cycleRange.start);
      const cy2 = timeToX(cycleRange.end);
      if (y >= RULER_H - CYCLE_BAR_H - 4 && x >= cy1 - 6 && x <= cy2 + 6) {
        if (Math.abs(x - cy1) <= 7) {
          dragRef.current = { kind: 'cycle-left' };
        } else if (Math.abs(x - cy2) <= 7) {
          dragRef.current = { kind: 'cycle-right' };
        } else {
          dragRef.current = {
            kind: 'cycle-move',
            startTime: xToTime(x),
            origStart: cycleRange.start,
            origEnd: cycleRange.end,
          };
        }
        return;
      }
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
      const { note, edge } = hit;
      let nextSelection = new Set(selectedIds);
      if (e.shiftKey) {
        if (nextSelection.has(note.id)) nextSelection.delete(note.id);
        else nextSelection.add(note.id);
      } else if (!nextSelection.has(note.id)) {
        nextSelection = new Set([note.id]);
      }
      onSelectIds(nextSelection);

      if (previewSound) {
        playAuditionTone(bypass ? note.originalMidi : note.targetMidi, 0.22, 0.14, refA4);
      }

      if (edge === 'left' || edge === 'right') {
        dragRef.current = {
          kind: 'note-resize',
          side: edge,
          noteId: note.id,
          startClientX: e.clientX,
          initialNote: { ...note },
          changed: false,
        };
        return;
      }

      const initial = new Map<string, VocalNote>();
      for (const n of notes) if (nextSelection.has(n.id)) initial.set(n.id, { ...n });

      if (
        activeTool === 'vibrato' ||
        activeTool === 'transition' ||
        activeTool === 'formant' ||
        activeTool === 'sibilance'
      ) {
        dragRef.current = {
          kind: 'note-param',
          param: activeTool,
          startClientY: e.clientY,
          initial,
          changed: false,
        };
        return;
      }

      dragRef.current = {
        kind: 'note-move',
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

  const handleMainMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getLocal(e, canvasRef.current);
    const drag = dragRef.current;

    if (!drag) {
      const hit = hitTestNote(x, y);
      setHoverInfo(hit ? { note: hit.note, x, y } : null);
      setSplitCursorX(activeTool === 'split' && hit ? x : null);

      if (x < KEY_RAIL_W && y >= gridTop) {
        setHoverCursor('pointer');
      } else if (x >= KEY_RAIL_W && y <= RULER_H) {
        const cy1 = timeToX(cycleRange.start);
        const cy2 = timeToX(cycleRange.end);
        if (y >= RULER_H - CYCLE_BAR_H - 4 && (Math.abs(x - cy1) <= 7 || Math.abs(x - cy2) <= 7)) {
          setHoverCursor('ew-resize');
        } else if (y >= RULER_H - CYCLE_BAR_H - 4 && x >= cy1 && x <= cy2) {
          setHoverCursor('grab');
        } else {
          setHoverCursor('text');
        }
      } else if (activeTool === 'split') {
        setHoverCursor('crosshair');
      } else if (activeTool === 'pitch' || activeTool === 'vibrato' || activeTool === 'formant' || activeTool === 'sibilance') {
        setHoverCursor(hit ? 'ns-resize' : 'default');
      } else if (activeTool === 'time') {
        setHoverCursor(hit ? 'ew-resize' : 'default');
      } else if (hit) {
        setHoverCursor(hit.edge === 'left' || hit.edge === 'right' ? 'ew-resize' : 'move');
      } else {
        setHoverCursor('default');
      }
      return;
    }

    if (drag.kind === 'playhead') {
      onSeek(xToTime(x));
      return;
    }
    if (drag.kind === 'cycle-left') {
      const s = snapTime(xToTime(x));
      onChangeCycleRange({ ...cycleRange, start: Math.min(cycleRange.end - 0.2, s) });
      return;
    }
    if (drag.kind === 'cycle-right') {
      const en = snapTime(xToTime(x));
      onChangeCycleRange({ ...cycleRange, end: Math.max(cycleRange.start + 0.2, en) });
      return;
    }
    if (drag.kind === 'cycle-move') {
      const dt = xToTime(x) - drag.startTime;
      const len = drag.origEnd - drag.origStart;
      const nextStart = snapTime(clamp(drag.origStart + dt, 0, duration - len));
      onChangeCycleRange({ ...cycleRange, start: nextStart, end: Math.min(duration, nextStart + len) });
      return;
    }
    if (drag.kind === 'pan') {
      setScrollX(clamp(drag.origScrollX - (e.clientX - drag.startX), 0, maxScrollX));
      setScrollY(clamp(drag.origScrollY - (e.clientY - drag.startY), 0, maxScrollY));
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
        if (n.isUnvoiced) continue;
        const nx1 = timeToX(n.startTime);
        const nx2 = timeToX(n.endTime);
        const ny = midiToY(bypass ? n.originalMidi : n.targetMidi);
        if (nx2 >= rx1 && nx1 <= rx2 && ny >= ry1 && ny <= ry2) inside.add(n.id);
      }
      onSelectIds(inside);
      drawMain();
      return;
    }
    if (drag.kind === 'note-resize') {
      const dt = (e.clientX - drag.startClientX) / pxPerSec;
      drag.changed = true;
      if (drag.side === 'left') {
        const newStart = clamp(drag.initialNote.startTime + dt, 0, drag.initialNote.endTime - 0.06);
        onUpdateNotes(notesRef.current.map((n) => (n.id === drag.noteId ? { ...n, startTime: newStart } : n)), false);
      } else {
        const newEnd = clamp(drag.initialNote.endTime + dt, drag.initialNote.startTime + 0.06, duration);
        onUpdateNotes(notesRef.current.map((n) => (n.id === drag.noteId ? { ...n, endTime: newEnd } : n)), false);
      }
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
            return { ...n, vibratoScale: clamp(orig.vibratoScale + dy * 0.012, 0, 2) };
          }
          if (drag.param === 'transition') {
            return { ...n, transitionMs: clamp(Math.round(orig.transitionMs + dy * 1.1), 0, 220) };
          }
          if (drag.param === 'formant') {
            return { ...n, formantShift: clamp(Number((orig.formantShift + dy * 0.08).toFixed(1)), -12, 12) };
          }
          return { ...n, gainDb: clamp(Number((orig.gainDb + dy * 0.12).toFixed(1)), -12, 12) };
        }),
        false
      );
      return;
    }
    if (drag.kind === 'note-move') {
      const dy = drag.startClientY - e.clientY;
      const dx = e.clientX - drag.startClientX;
      // Main Tool moves pitch & time freely; Pitch locks vertical; Time locks horizontal
      const deltaSt = activeTool === 'time' ? 0 : dy / rowHeight;
      const deltaT = activeTool === 'pitch' ? 0 : dx / pxPerSec;

      drag.changed = true;
      let auditionMidi: number | null = null;
      const updated = notesRef.current.map((n) => {
        const orig = drag.initial.get(n.id);
        if (!orig || orig.isUnvoiced) return n;
        let nextTarget = orig.targetMidi + deltaSt;
        if (!e.shiftKey) {
          if (pitchMode === 'scale') {
            nextTarget = snapMidiToScale(nextTarget, scale);
          } else if (snapToSemitones) {
            nextTarget = Math.round(nextTarget);
          }
        }
        nextTarget = clamp(nextTarget, MIN_MIDI, MAX_MIDI);
        const shiftT = clamp(deltaT, -orig.startTime, duration - orig.endTime);
        if (auditionMidi === null) auditionMidi = Math.round(nextTarget);
        return {
          ...n,
          targetMidi: nextTarget,
          startTime: orig.startTime + shiftT,
          endTime: orig.endTime + shiftT,
        };
      });

      if (previewSound && auditionMidi !== null && auditionMidi !== drag.lastAuditionMidi) {
        drag.lastAuditionMidi = auditionMidi;
        playAuditionTone(auditionMidi, 0.14, 0.12, refA4);
      }
      onUpdateNotes(updated, false);
    }
  };

  const handleMainUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (
      drag &&
      (drag.kind === 'note-move' || drag.kind === 'note-resize' || drag.kind === 'note-param') &&
      drag.changed
    ) {
      onUpdateNotes([...notesRef.current], true);
    }
    drawMain();
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < KEY_RAIL_W) return;

    const hit = y >= gridTop ? hitTestNote(x, y) : null;
    if (!hit || hit.note.isUnvoiced) {
      onDoubleClickPlayToggle(xToTime(x));
      return;
    }

    const n = hit.note;
    let patch: Partial<VocalNote>;
    if (doubleClickSnap === 'flatten') {
      patch = { targetMidi: snapMidiToScale(n.originalMidi, scale), driftFlatten: 0.9, vibratoScale: 0.25 };
    } else if (doubleClickSnap === 'zero_cents') {
      patch = { targetMidi: Math.round(n.originalMidi) };
    } else if (doubleClickSnap === 'scale_note') {
      patch = { targetMidi: snapMidiToScale(n.originalMidi, scale) };
    } else {
      // pitch_center
      patch = { targetMidi: pitchMode === 'scale' ? snapMidiToScale(n.originalMidi, scale) : Math.round(n.originalMidi) };
    }
    onUpdateNotes(notes.map((item) => (item.id === n.id ? { ...item, ...patch } : item)), true);
    if (previewSound && patch.targetMidi !== undefined) {
      playAuditionTone(patch.targetMidi, 0.22, 0.16, refA4);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      setPxPerSec((p) => clamp(p * (e.deltaY > 0 ? 0.88 : 1.14), 60, 620));
    } else if (e.shiftKey) {
      setScrollX((x) => clamp(x + e.deltaY, 0, maxScrollX));
    } else {
      setScrollY((y) => clamp(y + e.deltaY * 0.65, 0, maxScrollY));
      if (Math.abs(e.deltaX) > 0) setScrollX((x) => clamp(x + e.deltaX, 0, maxScrollX));
    }
  };

  // Minimap pointer interaction (pan or resize viewport)
  const handleMinimapDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x } = getLocal(e, minimapRef.current);
    minimapRef.current?.setPointerCapture(e.pointerId);
    const w = size.width;
    const visStart = clamp(scrollX / pxPerSec, 0, duration);
    const visEnd = clamp((scrollX + viewW) / pxPerSec, 0, duration);
    const bx1 = (visStart / duration) * w;
    const bx2 = (visEnd / duration) * w;

    if (Math.abs(x - bx1) <= 8) {
      minimapDragRef.current = { kind: 'left', origEndTime: visEnd };
    } else if (Math.abs(x - bx2) <= 8) {
      minimapDragRef.current = { kind: 'right', origStartTime: visStart };
    } else if (x >= bx1 && x <= bx2) {
      minimapDragRef.current = { kind: 'pan', startX: x, origScrollX: scrollX };
    } else {
      const targetTime = clamp((x / w) * duration, 0, duration);
      const visDur = viewW / pxPerSec;
      setScrollX(clamp((targetTime - visDur / 2) * pxPerSec, 0, maxScrollX));
      minimapDragRef.current = { kind: 'pan', startX: x, origScrollX: clamp((targetTime - visDur / 2) * pxPerSec, 0, maxScrollX) };
    }
  };

  const handleMinimapMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = minimapDragRef.current;
    if (!d) return;
    const { x } = getLocal(e, minimapRef.current);
    const w = Math.max(1, size.width);

    if (d.kind === 'pan') {
      const dt = ((x - d.startX) / w) * duration;
      setScrollX(clamp(d.origScrollX + dt * pxPerSec, 0, maxScrollX));
    } else if (d.kind === 'left') {
      const t = clamp((x / w) * duration, 0, d.origEndTime - 0.5);
      const newPx = clamp(viewW / (d.origEndTime - t), 60, 620);
      setPxPerSec(newPx);
      setScrollX(clamp(t * newPx, 0, Math.max(0, duration * newPx - viewW + 40)));
    } else if (d.kind === 'right') {
      const t = clamp((x / w) * duration, d.origStartTime + 0.5, duration);
      const newPx = clamp(viewW / (t - d.origStartTime), 60, 620);
      setPxPerSec(newPx);
      setScrollX(clamp(d.origStartTime * newPx, 0, Math.max(0, duration * newPx - viewW + 40)));
    }
  };

  const handleMinimapUp = () => {
    minimapDragRef.current = null;
  };

  const focusNote = hoverInfo?.note ?? notes.find((n) => selectedIds.has(n.id) && !n.isUnvoiced) ?? null;
  const focusCents =
    focusNote && !focusNote.isUnvoiced
      ? Math.round((focusNote.targetMidi - Math.round(focusNote.targetMidi)) * 100)
      : 0;

  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#222225] select-none">
      {/* Main Interactive Pitch Grid */}
      <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          style={{ width: size.width, height: size.height, cursor: hoverCursor }}
          className="block"
          onPointerDown={handleMainDown}
          onPointerMove={handleMainMove}
          onPointerUp={handleMainUp}
          onPointerLeave={() => {
            setHoverInfo(null);
            setSplitCursorX(null);
          }}
          onDoubleClick={handleDoubleClick}
          onWheel={handleWheel}
        />

        {/* Top-Right Auto-Center Icon (matches Vovious screenshot!) */}
        <button
          type="button"
          onClick={centerViewVertically}
          title="Căn giữa cao độ vocal"
          className="absolute right-3 top-[46px] z-20 w-7 h-7 flex items-center justify-center rounded bg-[#27272A]/85 hover:bg-[#3F3F46] border border-white/15 text-[#E4E4E7] cursor-pointer"
        >
          <span className="w-3.5 h-3.5 flex flex-col items-center justify-center gap-[2px]">
            <span className="w-3 h-[1.5px] bg-current" />
            <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-current" />
            <span className="w-3 h-[1.5px] bg-current" />
          </span>
        </button>

        {/* Inline Right Vertical Zoom Slider (exact Vovious look!) */}
        <div className="hidden md:flex flex-col items-center gap-2 absolute right-2.5 bottom-12 z-20">
          <div className="h-24 w-5 flex items-center justify-center rounded-full bg-black/30 border border-white/10">
            <input
              type="range"
              aria-label="Zoom dọc"
              min={16}
              max={54}
              value={rowHeight}
              onChange={(e) => setRowHeight(Number(e.target.value))}
              className="w-20 -rotate-90 accent-zinc-300 cursor-pointer"
            />
          </div>
        </div>

        {/* Inline Bottom-Right Horizontal Zoom Slider */}
        <div className="hidden md:flex items-center gap-2 absolute right-11 bottom-3 z-20 px-2.5 h-6 rounded-full bg-black/35 border border-white/10">
          <input
            type="range"
            aria-label="Zoom ngang"
            min={60}
            max={560}
            value={pxPerSec}
            onChange={(e) => setPxPerSec(Number(e.target.value))}
            className="w-24 accent-zinc-300 cursor-pointer"
          />
        </div>

        {/* Subtle Hover Info Readout */}
        {hoverInfo && !dragRef.current && (
          <div
            className="pointer-events-none absolute z-20 px-2.5 py-1 rounded bg-[#18181B]/95 border border-white/15 shadow-lg text-[11px] font-mono-num text-[#F4F4F5] whitespace-nowrap"
            style={{
              left: clamp(hoverInfo.x + 14, KEY_RAIL_W + 8, size.width - 210),
              top: Math.max(gridTop + 8, hoverInfo.y - 42),
            }}
          >
            {midiToNoteName(hoverInfo.note.targetMidi)} · {focusCents > 0 ? `+${focusCents}` : focusCents}c ·{' '}
            {Math.round(midiToFreq(hoverInfo.note.targetMidi, refA4))} Hz
          </div>
        )}

        {/* Quick-Edit Floating Bar when 1+ notes are selected */}
        {selectedIds.size > 0 && (
          <div className="absolute left-1/2 -translate-x-1/2 bottom-3 z-20 flex items-center gap-1 px-2 py-1 rounded-md bg-[#1F1F23]/95 border border-white/15 shadow-xl backdrop-blur-sm">
            <span className="px-2 text-[11px] font-mono-num text-zinc-300 whitespace-nowrap">
              {selectedIds.size} nốt
            </span>
            <span className="h-3.5 w-px bg-white/15" />
            <button
              type="button"
              onClick={onQuickSnapSelected}
              className="px-2 py-1 text-[11px] font-medium text-orange-300 hover:bg-white/10 rounded cursor-pointer whitespace-nowrap"
            >
              Khóa Scale
            </button>
            <button
              type="button"
              onClick={onQuickFlattenSelected}
              className="px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/10 rounded cursor-pointer whitespace-nowrap"
            >
              Phẳng Drift
            </button>
            <button
              type="button"
              onClick={() => onQuickFormantStep(-1)}
              className="px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-white/10 rounded cursor-pointer whitespace-nowrap"
            >
              Formant -
            </button>
            <button
              type="button"
              onClick={() => onQuickFormantStep(1)}
              className="px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-white/10 rounded cursor-pointer whitespace-nowrap"
            >
              Formant +
            </button>
            {selectedIds.size >= 2 && (
              <button
                type="button"
                onClick={onQuickMergeSelected}
                className="px-2 py-1 text-[11px] font-medium text-purple-300 hover:bg-white/10 rounded cursor-pointer whitespace-nowrap"
              >
                Gộp nốt (G)
              </button>
            )}
            <button
              type="button"
              onClick={onQuickResetSelected}
              className="px-2 py-1 text-[11px] font-medium text-zinc-400 hover:text-white hover:bg-white/10 rounded cursor-pointer whitespace-nowrap"
            >
              Gốc
            </button>
          </div>
        )}
      </div>

      {/* Bottom Full-Width Minimap / Overview Navigator Strip (exact Vovious!) */}
      <div className="shrink-0 h-[74px] border-t border-black/60 bg-[#222225] relative">
        <canvas
          ref={minimapRef}
          style={{ width: size.width, height: MINIMAP_H }}
          className="block cursor-grab active:cursor-grabbing"
          onPointerDown={handleMinimapDown}
          onPointerMove={handleMinimapMove}
          onPointerUp={handleMinimapUp}
          onDoubleClick={(e) => {
            if (e.button !== 0 || !minimapRef.current) return;
            const rect = minimapRef.current.getBoundingClientRect();
            const t = clamp(((e.clientX - rect.left) / Math.max(1, size.width)) * duration, 0, duration);
            onDoubleClickPlayToggle(t);
          }}
        />
      </div>
    </div>
  );
};
