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
  major: 'Major',
  minor: 'Minor',
  harmonic_minor: 'Harmonic Minor',
  pentatonic_major: 'Pentatonic Maj',
  pentatonic_minor: 'Pentatonic Min',
  dorian: 'Dorian',
  mixolydian: 'Mixolydian',
  chromatic: 'Chromatic',
};

export interface DetectedScaleCandidate {
  scale: ScaleConfig;
  label: string;
  confidence: number; // 0..1
  inScaleRatio: number; // 0..1 of total voiced duration
}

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
    description: 'Chính xác chuẩn thương mại như Vovious/Melodyne chỉnh kỹ.',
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

export function midiToFreq(midi: number, refA4 = 440): number {
  return refA4 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number, refA4 = 440): number {
  if (freq <= 0 || refA4 <= 0) return 0;
  return 69 + 12 * Math.log2(freq / refA4);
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

/**
 * Vovious-authentic ultra-saturated pitch/expression color mapping:
 * electric blue-indigo (#3E00FF) -> royal purple (#8A00C9) -> hot magenta (#D6007A) -> vivid crimson (#F50040).
 */
export function midiToVoviousColor(
  midi: number,
  deviationIntensity = 0
): {
  top: string;
  mid: string;
  bottom: string;
  solid: string;
  border: string;
} {
  // Clamp around typical vocal register C3 (48) -> A4 (69) -> G5 (79)
  const pitchNorm = Math.max(0, Math.min(1, (midi - 53) / 17));
  // Expressive/unstable notes subtly warm toward magenta/crimson just like Vovious
  const exprShift = Math.max(0, Math.min(1, deviationIntensity)) * 0.48;
  const t = Math.max(0, Math.min(1, pitchNorm * 0.62 + exprShift * 0.85));

  // Piecewise RGB interpolation matching Vovious reference hues cleanly
  const stops: Array<[number, number, number, number]> = [
    [0.0, 62, 0, 255],   // electric blue-indigo (#3E00FF)
    [0.32, 92, 0, 240],  // vivid blue-violet (#5C00F0)
    [0.58, 146, 0, 198], // royal purple (#9200C6)
    [0.80, 206, 0, 134], // hot magenta (#CE0086)
    [1.0, 242, 0, 66],   // vivid crimson-pink (#F20042)
  ];

  let r = 146;
  let g = 0;
  let b = 198;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const c = stops[i + 1];
    if (t >= a[0] && t <= c[0]) {
      const u = (t - a[0]) / Math.max(1e-5, c[0] - a[0]);
      r = Math.round(a[1] + (c[1] - a[1]) * u);
      g = Math.round(a[2] + (c[2] - a[2]) * u);
      b = Math.round(a[3] + (c[3] - a[3]) * u);
      break;
    }
  }

  const rHi = Math.min(255, r + 14);
  const gHi = Math.min(255, g + 10);
  const bHi = Math.min(255, b + 12);
  const rLo = Math.max(0, r - 18);
  const bLo = Math.max(0, b - 16);

  return {
    top: `rgba(${rHi}, ${gHi}, ${bHi}, 0.92)`,
    mid: `rgba(${r}, ${g}, ${b}, 0.95)`,
    bottom: `rgba(${rLo}, ${g}, ${bLo}, 0.92)`,
    solid: `rgb(${r}, ${g}, ${b})`,
    border: `rgba(${Math.min(255, r + 48)}, ${Math.min(255, g + 35)}, ${Math.min(255, b + 40)}, 0.65)`,
  };
}

export function formatScaleName(scale: ScaleConfig): string {
  return `${NOTE_NAMES[((scale.root % 12) + 12) % 12]} ${SCALE_LABELS[scale.type]}`;
}

/**
 * Ranks top K matching keys/scales using Krumhansl-Schmuckler correlation combined with
 * actual in-scale duration coverage (matching Vovious "Show Detected Scales").
 */
export function detectTopScales(notes: VocalNote[], topK = 6): DetectedScaleCandidate[] {
  const pitched = notes.filter((n) => !n.isUnvoiced && n.endTime - n.startTime > 0.04);
  if (pitched.length === 0) {
    return [
      { scale: { root: 0, type: 'major' }, label: 'C Major', confidence: 0, inScaleRatio: 0 },
    ];
  }

  const histogram = new Array<number>(12).fill(0);
  let totalDur = 0;
  for (const n of pitched) {
    const dur = Math.max(0.04, n.endTime - n.startTime);
    const pc = ((Math.round(n.originalMidi) % 12) + 12) % 12;
    histogram[pc] += dur;
    totalDur += dur;
  }

  const profiles: Record<'major' | 'minor' | 'harmonic_minor', number[]> = {
    major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    minor: [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
    harmonic_minor: [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 2.20, 4.10],
  };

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

  const candidates: DetectedScaleCandidate[] = [];
  (['major', 'minor', 'harmonic_minor'] as const).forEach((type) => {
    for (let root = 0; root < 12; root++) {
      const corr = correlate(profiles[type], root);
      const scale: ScaleConfig = { root, type };
      let inScaleDur = 0;
      for (let pc = 0; pc < 12; pc++) {
        if (isPitchClassInScale(pc, scale)) inScaleDur += histogram[pc];
      }
      const inScaleRatio = totalDur > 0 ? inScaleDur / totalDur : 0;
      const confidence = Math.max(0, Math.min(0.99, ((corr + 1) / 2) * 0.62 + inScaleRatio * 0.38));
      candidates.push({
        scale,
        label: formatScaleName(scale),
        confidence,
        inScaleRatio,
      });
    }
  });

  candidates.sort((a, b) => b.confidence - a.confidence);
  return candidates.slice(0, topK);
}

export function detectKeyAndScale(notes: VocalNote[]): {
  scale: ScaleConfig;
  confidence: number;
} {
  const top = detectTopScales(notes, 1)[0];
  return { scale: top.scale, confidence: top.confidence };
}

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

export function formatBarBeat(seconds: number, bpm: number, beatsPerBar = 4): string {
  const beats = (Math.max(0, seconds) * bpm) / 60;
  const bar = Math.floor(beats / beatsPerBar) + 1;
  const beat = Math.floor(beats % beatsPerBar) + 1;
  const sub = Math.floor((beats - Math.floor(beats)) * 4) + 1;
  return `${bar}.${beat}.${sub}`;
}
