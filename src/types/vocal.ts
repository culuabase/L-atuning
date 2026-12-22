export type EditorTool =
  | 'select'
  | 'pitch'
  | 'time'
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

export type TimeDisplayMode = 'beats' | 'time';

export type GridDivision = '1/4' | '1/8' | '1/16' | '1/32' | 'off';

export type DoubleClickSnapMode = 'pitch_center' | 'scale_note' | 'zero_cents' | 'flatten';

export interface MainVoiceSettings {
  pitchShiftSt: number; // -12..+12 semitones global transpose
  formantShiftSt: number; // -12..+12 semitones global formant shift
  volumePct: number; // 0..150 %
  pan: number; // -100..+100
}

export interface CycleRange {
  start: number;
  end: number;
  enabled: boolean;
}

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
  originalMidi: number; // median detected MIDI pitch
  targetMidi: number; // user/macro/AI target MIDI pitch
  vibratoDepthCents: number; // detected vibrato depth in cents
  vibratoScale: number; // multiplier 0..2
  driftFlatten: number; // 0..1
  transitionMs: number; // 0..220ms glide speed into note
  formantShift: number; // -12..+12 semitones
  gainDb: number; // -12..+12 dB
  sibilanceGainDb: number; // -18..+6 dB
  isUnvoiced: boolean;
  pitchCurve: PitchPoint[];
  rmsEnvelope: number[];
  vowelHint?: string;
}

export interface ScaleConfig {
  root: number; // 0=C .. 11=B
  type: ScaleType;
}

export interface MacroTuningParams {
  correctionAmount: number; // 0..100 %
  driftSmooth: number; // 0..100 %
  transitionSpeedMs: number; // 0..220 ms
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
