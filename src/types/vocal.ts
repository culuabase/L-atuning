export type EditorTool =
  | 'select'
  | 'pitch'
  | 'vibrato'
  | 'transition'
  | 'split'
  | 'formant'
  | 'sibilance';

export type SnapMode = 'scale' | 'chromatic' | 'free';

export type ScaleType =
  | 'major'
  | 'minor'
  | 'harmonic_minor'
  | 'pentatonic_major'
  | 'pentatonic_minor'
  | 'dorian'
  | 'mixolydian'
  | 'chromatic';

export type AppView = 'editor' | 'ai' | 'ara';

export interface PitchPoint {
  time: number; // seconds relative to buffer start
  midi: number; // continuous MIDI pitch (e.g. 60.24 = C4 + 24 cents)
  amplitude: number; // normalized 0..1
  voiced: boolean;
}

export interface VocalNote {
  id: string;
  startTime: number; // seconds
  endTime: number; // seconds
  originalMidi: number; // median detected MIDI pitch (float, e.g. 60.28)
  targetMidi: number; // user/macro/AI target MIDI pitch (float, e.g. 60.0)
  vibratoDepthCents: number; // detected vibrato depth in cents
  vibratoScale: number; // multiplier 0..2 (1 = natural, 0 = flat, 1.5 = wider)
  driftFlatten: number; // 0..1 (0 = original drift/scoop, 1 = flat center)
  transitionMs: number; // 0..220ms glide speed into note
  formantShift: number; // -12..+12 semitones
  gainDb: number; // -12..+12 dB
  sibilanceGainDb: number; // -18..+6 dB
  isUnvoiced: boolean; // breath/sibilance segment (skip pitch correction by default)
  pitchCurve: PitchPoint[]; // time-aligned F0 frames inside note
  rmsEnvelope: number[]; // normalized 0..1 amplitude samples across note
  vowelHint?: string; // optional phonetic hint (demo or detected)
}

export interface ScaleConfig {
  root: number; // 0=C .. 11=B
  type: ScaleType;
}

export interface MacroTuningParams {
  correctionAmount: number; // 0..100 %
  driftSmooth: number; // 0..100 %
  transitionSpeedMs: number; // 0..220 ms (lower = harder tune)
  vibratoKeep: number; // 0..100 %
  humanize: number; // 0..100 %
  formantLock: boolean;
}

export interface TuningPreset {
  id: string;
  name: string;
  description: string;
  macros: MacroTuningParams;
}

export interface AISuggestionNote {
  id: string;
  recommendedTargetMidi: number;
  recommendedVibratoScale: number;
  recommendedDriftFlatten: number;
  recommendedFormantShift: number;
  reason: string;
}

export interface AITuningResult {
  detectedKeyRoot: number;
  detectedScaleType: ScaleType;
  confidence: string;
  overallSummary: string;
  styleTag: string;
  recommendedMacros: MacroTuningParams;
  notes: AISuggestionNote[];
}

export interface DemoStemMeta {
  id: string;
  title: string;
  genre: string;
  bpm: number;
  keyRoot: number;
  scaleType: ScaleType;
  durationSec: number;
  description: string;
}
