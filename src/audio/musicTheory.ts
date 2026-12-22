import { MacroTuningParams, ScaleConfig, ScaleType, TuningPreset, VocalNote } from '../types/vocal';

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export const SCALE_INTERVALS: Record<ScaleType, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
  pentatonic_major: [0, 2, 4, 7, 9],
  pentatonic_minor: [0, 3, 5, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

export const SCALE_LABELS: Record<ScaleType, string> = {
  major: 'Trưởng (Major)',
  minor: 'Thứ tự nhiên (Minor)',
  harmonic_minor: 'Thứ hòa thanh (Harmonic)',
  pentatonic_major: 'Ngũ cung trưởng',
  pentatonic_minor: 'Ngũ cung thứ',
  dorian: 'Dorian',
  mixolydian: 'Mixolydian',
  chromatic: 'Chromatic (Tự do)',
};

export const TUNING_PRESETS: TuningPreset[] = [
  {
    id: 'natural-pop',
    name: 'Tự nhiên (Pop)',
    description: 'Giữ nguyên cảm xúc và độ rung nhẹ, nắn gọn các nốt lệch.',
    macros: {
      correctionAmount: 72,
      driftSmooth: 38,
      transitionSpeedMs: 65,
      vibratoKeep: 88,
      humanize: 28,
      formantLock: true,
    },
  },
  {
    id: 'studio-clean',
    name: 'Phòng thu sạch',
    description: 'Chính xác chuẩn thương mại như Melodyne/Vovious chỉnh tay kỹ.',
    macros: {
      correctionAmount: 90,
      driftSmooth: 62,
      transitionSpeedMs: 38,
      vibratoKeep: 74,
      humanize: 14,
      formantLock: true,
    },
  },
  {
    id: 'rnb-smooth',
    name: 'R&B mượt',
    description: 'Giữ kỹ thuật luyến láy (runs & scoops), cân bằng tâm nốt êm.',
    macros: {
      correctionAmount: 65,
      driftSmooth: 25,
      transitionSpeedMs: 110,
      vibratoKeep: 95,
      humanize: 35,
      formantLock: true,
    },
  },
  {
    id: 'hard-trap',
    name: 'Hard Tune (Trap)',
    description: 'Chuyển nốt tức thì, giảm rung tối đa tạo hiệu ứng đặc trưng.',
    macros: {
      correctionAmount: 100,
      driftSmooth: 92,
      transitionSpeedMs: 4,
      vibratoKeep: 12,
      humanize: 0,
      formantLock: true,
    },
  },
  {
    id: 'warm-ballad',
    name: 'Ballad ấm',
    description: 'Nhẹ nhàng, bảo toàn hơi thở và vibrato dài cuối câu hát.',
    macros: {
      correctionAmount: 55,
      driftSmooth: 20,
      transitionSpeedMs: 95,
      vibratoKeep: 100,
      humanize: 45,
      formantLock: true,
    },
  },
];

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number): number {
  if (freq <= 0) return 0;
  return 69 + 12 * Math.log2(freq / 440);
}

export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const noteIdx = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[noteIdx]}${octave}`;
}

export function isPitchClassInScale(pitchClass: number, scale: ScaleConfig): boolean {
  const normalized = (((pitchClass - scale.root) % 12) + 12) % 12;
  return SCALE_INTERVALS[scale.type].includes(normalized);
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function snapMidiToScale(midi: number, scale: ScaleConfig): number {
  if (scale.type === 'chromatic') {
    return Math.round(midi);
  }
  const intervals = SCALE_INTERVALS[scale.type];
  const baseOctave = Math.floor(midi / 12);
  let best = Math.round(midi);
  let bestDist = Infinity;

  for (let oct = baseOctave - 1; oct <= baseOctave + 1; oct++) {
    for (const iv of intervals) {
      const candidate = oct * 12 + scale.root + iv;
      const dist = Math.abs(candidate - midi);
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }
  }
  return best;
}

export function centsBetween(aMidi: number, bMidi: number): number {
  return (aMidi - bMidi) * 100;
}

export function formatScaleName(scale: ScaleConfig): string {
  return `${NOTE_NAMES[((scale.root % 12) + 12) % 12]} ${SCALE_LABELS[scale.type]}`;
}

/**
 * Real pitch-class duration histogram key/scale auto-detector (Krumhansl-inspired).
 */
export function detectKeyAndScale(notes: VocalNote[]): {
  scale: ScaleConfig;
  confidence: number;
} {
  const pitched = notes.filter((n) => !n.isUnvoiced && n.endTime - n.startTime > 0.05);
  if (pitched.length === 0) {
    return { scale: { root: 0, type: 'major' }, confidence: 0 };
  }

  const histogram = new Array<number>(12).fill(0);
  let totalWeight = 0;

  for (const n of pitched) {
    const dur = Math.max(0.05, n.endTime - n.startTime);
    const pc = ((Math.round(n.originalMidi) % 12) + 12) % 12;
    histogram[pc] += dur;
    totalWeight += dur;
  }

  // Krumhansl-Schmuckler major & minor profiles
  const majorProfile = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const minorProfile = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  const correlate = (profile: number[], root: number) => {
    let meanH = 0;
    let meanP = 0;
    for (let i = 0; i < 12; i++) {
      meanH += histogram[(i + root) % 12];
      meanP += profile[i];
    }
    meanH /= 12;
    meanP /= 12;

    let num = 0;
    let denH = 0;
    let denP = 0;
    for (let i = 0; i < 12; i++) {
      const dh = histogram[(i + root) % 12] - meanH;
      const dp = profile[i] - meanP;
      num += dh * dp;
      denH += dh * dh;
      denP += dp * dp;
    }
    return denH > 0 && denP > 0 ? num / Math.sqrt(denH * denP) : 0;
  };

  let bestScore = -2;
  let bestRoot = 0;
  let bestType: ScaleType = 'major';

  for (let root = 0; root < 12; root++) {
    const maj = correlate(majorProfile, root);
    if (maj > bestScore) {
      bestScore = maj;
      bestRoot = root;
      bestType = 'major';
    }
    const min = correlate(minorProfile, root);
    if (min > bestScore) {
      bestScore = min;
      bestRoot = root;
      bestType = 'minor';
    }
  }

  const confidence = Math.max(0.25, Math.min(0.99, (bestScore + 1) / 2));
  void totalWeight;
  return { scale: { root: bestRoot, type: bestType }, confidence };
}

/**
 * Computes effective note target pitch applying macro settings cleanly (deterministic DSP).
 */
export function computeMacroTargetNotes(
  notes: VocalNote[],
  scale: ScaleConfig,
  macros: MacroTuningParams,
  onlyIds?: Set<string>
): VocalNote[] {
  const amt = macros.correctionAmount / 100;
  const drift = macros.driftSmooth / 100;
  const vibScale = macros.vibratoKeep / 100;
  const humanize = macros.humanize / 100;

  return notes.map((note, idx) => {
    if (note.isUnvoiced) return note;
    if (onlyIds && onlyIds.size > 0 && !onlyIds.has(note.id)) return note;

    const snapped = snapMidiToScale(note.originalMidi, scale);
    // Subtle deterministic musical humanization so chords/phrases breathe naturally
    const jitter = humanize > 0 ? Math.sin(idx * 2.17 + note.startTime * 5.3) * 0.08 * humanize : 0;
    const blendedTarget = note.originalMidi + (snapped - note.originalMidi) * amt + jitter;

    return {
      ...note,
      targetMidi: blendedTarget,
      driftFlatten: drift,
      vibratoScale: vibScale,
      transitionMs: macros.transitionSpeedMs,
      formantShift: macros.formantLock ? 0 : note.formantShift,
    };
  });
}

export function formatTimecode(seconds: number): string {
  const s = Math.max(0, seconds);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const hundredths = Math.floor((s - Math.floor(s)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function formatBarBeat(seconds: number, bpm: number): string {
  const beats = (Math.max(0, seconds) * bpm) / 60;
  const bar = Math.floor(beats / 4) + 1;
  const beat = Math.floor(beats % 4) + 1;
  const sub = Math.floor((beats - Math.floor(beats)) * 4) + 1;
  return `${bar}.${beat}.${sub}`;
}
