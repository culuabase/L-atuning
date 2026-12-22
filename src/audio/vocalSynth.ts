import { DemoStemMeta } from '../types/vocal';
import { midiToFreq } from './musicTheory';

export const DEMO_STEMS: DemoStemMeta[] = [
  {
    id: 'pop-lead',
    title: 'Ánh Sáng (Pop Lead)',
    genre: 'Pop / Ballad hiện đại',
    bpm: 108,
    keyRoot: 0, // C Major
    scaleType: 'major',
    durationSec: 8.6,
    description: 'Câu hát điệp khúc sáng rõ, có độ lệch cao độ tự nhiên 15–38 cents và vibrato cuối câu.',
  },
  {
    id: 'rnb-ballad',
    title: 'Mưa Đêm (R&B Soul)',
    genre: 'R&B / Neo-Soul',
    bpm: 86,
    keyRoot: 9, // A Minor
    scaleType: 'minor',
    durationSec: 9.2,
    description: 'Giai điệu giàu luyến láy, scoop đầu nốt và vibrato sâu đầy cảm xúc.',
  },
  {
    id: 'trap-hook',
    title: 'Chạy Đua (Melodic Trap)',
    genre: 'Hip-Hop / Trap',
    bpm: 132,
    keyRoot: 6, // F# Minor
    scaleType: 'minor',
    durationSec: 7.4,
    description: 'Nhịp nhanh, nhiều nốt lệch tông rõ rệt — lý tưởng thử Hard Tune & AI Tuning.',
  },
  {
    id: 'acoustic-tenor',
    title: 'Biển Lặng (Acoustic)',
    genre: 'Indie / Acoustic',
    bpm: 76,
    keyRoot: 7, // G Major
    scaleType: 'major',
    durationSec: 8.8,
    description: 'Vocal nam trung trầm, ngân dài với drift cao độ mượt mà.',
  },
];

interface PhraseNote {
  start: number;
  dur: number;
  midi: number; // intended pitch
  detuneCents: number; // realistic human pitch deviation
  vibratoCents: number;
  vibratoHz: number;
  scoopCents: number;
  vowel: 'a' | 'e' | 'i' | 'o' | 'u';
  breathTail?: boolean;
  sibilantPrefix?: boolean;
}

const VOWEL_FORMANTS: Record<'a' | 'e' | 'i' | 'o' | 'u', [number, number, number]> = {
  a: [780, 1280, 2600],
  e: [480, 1950, 2700],
  i: [310, 2280, 3050],
  o: [460, 880, 2500],
  u: [320, 740, 2400],
};

function getPhrase(stemId: string): PhraseNote[] {
  switch (stemId) {
    case 'rnb-ballad':
      return [
        { start: 0.35, dur: 0.62, midi: 57, detuneCents: -22, vibratoCents: 18, vibratoHz: 5.2, scoopCents: -110, vowel: 'u', sibilantPrefix: true },
        { start: 1.05, dur: 0.55, midi: 60, detuneCents: 31, vibratoCents: 14, vibratoHz: 5.4, scoopCents: -60, vowel: 'a' },
        { start: 1.66, dur: 0.72, midi: 64, detuneCents: -28, vibratoCents: 26, vibratoHz: 5.6, scoopCents: -90, vowel: 'e' },
        { start: 2.52, dur: 0.42, midi: 62, detuneCents: 19, vibratoCents: 10, vibratoHz: 5.5, scoopCents: 35, vowel: 'o' },
        { start: 2.98, dur: 0.88, midi: 60, detuneCents: -18, vibratoCents: 34, vibratoHz: 5.3, scoopCents: -75, vowel: 'a', breathTail: true },
        { start: 4.15, dur: 0.58, midi: 59, detuneCents: -34, vibratoCents: 16, vibratoHz: 5.1, scoopCents: -80, vowel: 'i', sibilantPrefix: true },
        { start: 4.82, dur: 0.66, midi: 62, detuneCents: 24, vibratoCents: 22, vibratoHz: 5.4, scoopCents: -55, vowel: 'o' },
        { start: 5.56, dur: 0.52, midi: 65, detuneCents: -41, vibratoCents: 20, vibratoHz: 5.7, scoopCents: -95, vowel: 'a' },
        { start: 6.18, dur: 0.74, midi: 64, detuneCents: 27, vibratoCents: 28, vibratoHz: 5.3, scoopCents: 40, vowel: 'e' },
        { start: 7.05, dur: 1.35, midi: 57, detuneCents: -14, vibratoCents: 40, vibratoHz: 5.2, scoopCents: -65, vowel: 'a', breathTail: true },
      ];
    case 'trap-hook':
      return [
        { start: 0.25, dur: 0.34, midi: 61, detuneCents: 38, vibratoCents: 6, vibratoHz: 6.1, scoopCents: -40, vowel: 'a', sibilantPrefix: true },
        { start: 0.65, dur: 0.32, midi: 64, detuneCents: -44, vibratoCents: 8, vibratoHz: 6.0, scoopCents: 30, vowel: 'i' },
        { start: 1.04, dur: 0.44, midi: 66, detuneCents: 29, vibratoCents: 10, vibratoHz: 5.8, scoopCents: -50, vowel: 'e' },
        { start: 1.56, dur: 0.35, midi: 64, detuneCents: -36, vibratoCents: 6, vibratoHz: 6.0, scoopCents: 0, vowel: 'o' },
        { start: 1.98, dur: 0.56, midi: 61, detuneCents: 46, vibratoCents: 12, vibratoHz: 5.9, scoopCents: -65, vowel: 'a' },
        { start: 2.75, dur: 0.36, midi: 59, detuneCents: -27, vibratoCents: 8, vibratoHz: 5.8, scoopCents: -30, vowel: 'u', sibilantPrefix: true },
        { start: 3.18, dur: 0.38, midi: 61, detuneCents: 33, vibratoCents: 8, vibratoHz: 6.0, scoopCents: 25, vowel: 'a' },
        { start: 3.64, dur: 0.54, midi: 68, detuneCents: -48, vibratoCents: 14, vibratoHz: 5.7, scoopCents: -85, vowel: 'e' },
        { start: 4.30, dur: 0.34, midi: 66, detuneCents: 35, vibratoCents: 8, vibratoHz: 5.8, scoopCents: 0, vowel: 'i' },
        { start: 4.72, dur: 0.42, midi: 64, detuneCents: -29, vibratoCents: 10, vibratoHz: 5.8, scoopCents: -35, vowel: 'o' },
        { start: 5.25, dur: 0.36, midi: 61, detuneCents: 42, vibratoCents: 8, vibratoHz: 6.0, scoopCents: 20, vowel: 'a', sibilantPrefix: true },
        { start: 5.70, dur: 0.92, midi: 54, detuneCents: -23, vibratoCents: 18, vibratoHz: 5.5, scoopCents: -55, vowel: 'a', breathTail: true },
      ];
    case 'acoustic-tenor':
      return [
        { start: 0.40, dur: 0.92, midi: 55, detuneCents: -19, vibratoCents: 22, vibratoHz: 4.9, scoopCents: -70, vowel: 'o' },
        { start: 1.44, dur: 0.78, midi: 59, detuneCents: 26, vibratoCents: 18, vibratoHz: 5.0, scoopCents: -55, vowel: 'a' },
        { start: 2.34, dur: 1.05, midi: 62, detuneCents: -24, vibratoCents: 28, vibratoHz: 5.1, scoopCents: -85, vowel: 'e', breathTail: true },
        { start: 3.68, dur: 0.74, midi: 60, detuneCents: 32, vibratoCents: 20, vibratoHz: 5.0, scoopCents: 30, vowel: 'u', sibilantPrefix: true },
        { start: 4.54, dur: 0.85, midi: 59, detuneCents: -17, vibratoCents: 24, vibratoHz: 4.8, scoopCents: -50, vowel: 'a' },
        { start: 5.52, dur: 0.78, midi: 57, detuneCents: 29, vibratoCents: 18, vibratoHz: 5.0, scoopCents: -40, vowel: 'o' },
        { start: 6.42, dur: 1.65, midi: 55, detuneCents: -11, vibratoCents: 32, vibratoHz: 4.9, scoopCents: -60, vowel: 'a', breathTail: true },
      ];
    case 'pop-lead':
    default:
      return [
        { start: 0.30, dur: 0.56, midi: 60, detuneCents: -28, vibratoCents: 14, vibratoHz: 5.4, scoopCents: -75, vowel: 'a', sibilantPrefix: true },
        { start: 0.94, dur: 0.50, midi: 64, detuneCents: 34, vibratoCents: 12, vibratoHz: 5.5, scoopCents: -45, vowel: 'e' },
        { start: 1.52, dur: 0.68, midi: 67, detuneCents: -22, vibratoCents: 24, vibratoHz: 5.6, scoopCents: -60, vowel: 'i' },
        { start: 2.30, dur: 0.44, midi: 65, detuneCents: 29, vibratoCents: 12, vibratoHz: 5.4, scoopCents: 25, vowel: 'o' },
        { start: 2.82, dur: 0.74, midi: 64, detuneCents: -37, vibratoCents: 28, vibratoHz: 5.5, scoopCents: -55, vowel: 'a', breathTail: true },
        { start: 3.82, dur: 0.52, midi: 62, detuneCents: 26, vibratoCents: 14, vibratoHz: 5.3, scoopCents: -60, vowel: 'u', sibilantPrefix: true },
        { start: 4.42, dur: 0.58, midi: 65, detuneCents: -32, vibratoCents: 18, vibratoHz: 5.5, scoopCents: -50, vowel: 'e' },
        { start: 5.10, dur: 0.72, midi: 69, detuneCents: 39, vibratoCents: 26, vibratoHz: 5.7, scoopCents: -80, vowel: 'a' },
        { start: 5.94, dur: 0.54, midi: 67, detuneCents: -25, vibratoCents: 20, vibratoHz: 5.5, scoopCents: 30, vowel: 'o' },
        { start: 6.60, dur: 1.25, midi: 64, detuneCents: -16, vibratoCents: 34, vibratoHz: 5.4, scoopCents: -65, vowel: 'a', breathTail: true },
      ];
  }
}

/**
 * Generates a realistic multi-formant sung vocal stem AudioBuffer using OfflineAudioContext.
 * Combines glottal-like harmonic source, parallel vocal tract formant bandpass resonators,
 * smooth vibrato, natural pitch scoops, drift, and subtle breath/sibilance transients.
 */
export async function generateDemoVocalBuffer(stemId: string): Promise<AudioBuffer> {
  const meta = DEMO_STEMS.find((s) => s.id === stemId) ?? DEMO_STEMS[0];
  const sampleRate = 44100;
  const totalSamples = Math.ceil(meta.durationSec * sampleRate);
  const offline = new OfflineAudioContext(1, totalSamples, sampleRate);
  const phrase = getPhrase(stemId);

  // Create reusable white noise buffer for breath / sibilance
  const noiseLen = sampleRate * 2;
  const noiseBuffer = offline.createBuffer(1, noiseLen, sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }

  // Slight global warmth & air EQ
  const airFilter = offline.createBiquadFilter();
  airFilter.type = 'highshelf';
  airFilter.frequency.value = 4200;
  airFilter.gain.value = 2.5;

  const masterGain = offline.createGain();
  masterGain.gain.value = 0.62;
  airFilter.connect(masterGain);
  masterGain.connect(offline.destination);

  for (const n of phrase) {
    // Optional soft sibilant consonant prefix ('s'/'sh' breath burst)
    if (n.sibilantPrefix) {
      const sibSrc = offline.createBufferSource();
      sibSrc.buffer = noiseBuffer;
      const sibFilter = offline.createBiquadFilter();
      sibFilter.type = 'bandpass';
      sibFilter.frequency.value = 6200;
      sibFilter.Q.value = 2.8;
      const sibGain = offline.createGain();
      const sStart = Math.max(0.02, n.start - 0.085);
      sibGain.gain.setValueAtTime(0.0001, sStart);
      sibGain.gain.linearRampToValueAtTime(0.11, sStart + 0.022);
      sibGain.gain.exponentialRampToValueAtTime(0.0001, n.start + 0.015);
      sibSrc.connect(sibFilter);
      sibFilter.connect(sibGain);
      sibGain.connect(airFilter);
      sibSrc.start(sStart);
      sibSrc.stop(n.start + 0.03);
    }

    // Glottal pulse carrier (rich harmonic sawtooth + soft sub-fundamental triangle)
    const oscMain = offline.createOscillator();
    oscMain.type = 'sawtooth';
    const oscSub = offline.createOscillator();
    oscSub.type = 'triangle';

    const targetFreq = midiToFreq(n.midi + n.detuneCents / 100);
    const scoopFreq = midiToFreq(n.midi + (n.detuneCents + n.scoopCents) / 100);
    const endDriftFreq = midiToFreq(n.midi + (n.detuneCents - 11) / 100);

    oscMain.frequency.setValueAtTime(scoopFreq, n.start);
    oscMain.frequency.exponentialRampToValueAtTime(targetFreq, n.start + Math.min(0.11, n.dur * 0.28));
    oscMain.frequency.linearRampToValueAtTime(endDriftFreq, n.start + n.dur);

    oscSub.frequency.setValueAtTime(scoopFreq, n.start);
    oscSub.frequency.exponentialRampToValueAtTime(targetFreq, n.start + Math.min(0.11, n.dur * 0.28));
    oscSub.frequency.linearRampToValueAtTime(endDriftFreq, n.start + n.dur);

    // Delayed natural vibrato LFO
    const lfo = offline.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = n.vibratoHz;
    const lfoGain = offline.createGain();
    lfoGain.gain.setValueAtTime(0, n.start);
    const vibDelay = Math.min(0.18, n.dur * 0.3);
    lfoGain.gain.linearRampToValueAtTime(0, n.start + vibDelay);
    lfoGain.gain.linearRampToValueAtTime(n.vibratoCents, n.start + vibDelay + 0.22);
    lfo.connect(lfoGain);
    lfoGain.connect(oscMain.detune);
    lfoGain.connect(oscSub.detune);

    // Amplitude envelope with soft human breath attack & release
    const env = offline.createGain();
    env.gain.setValueAtTime(0.0001, n.start);
    env.gain.linearRampToValueAtTime(0.55, n.start + 0.042);
    env.gain.setValueAtTime(0.5, n.start + Math.max(0.05, n.dur - 0.11));
    env.gain.exponentialRampToValueAtTime(0.0001, n.start + n.dur + 0.05);

    const subMix = offline.createGain();
    subMix.gain.value = 0.28;
    const mainMix = offline.createGain();
    mainMix.gain.value = 0.72;

    oscMain.connect(mainMix);
    oscSub.connect(subMix);
    mainMix.connect(env);
    subMix.connect(env);

    // Parallel formant resonator bank (3 vocal tract formants)
    const formants = VOWEL_FORMANTS[n.vowel];
    const formantGains = [0.68, 0.36, 0.18];
    const formantQs = [7.2, 10.5, 13.0];

    formants.forEach((fFreq, idx) => {
      const bp = offline.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = fFreq;
      bp.Q.value = formantQs[idx];
      const fg = offline.createGain();
      fg.gain.value = formantGains[idx];
      env.connect(bp);
      bp.connect(fg);
      fg.connect(airFilter);
    });

    // Subtle breathiness layer mixed into vowel
    const brSrc = offline.createBufferSource();
    brSrc.buffer = noiseBuffer;
    const brFilter = offline.createBiquadFilter();
    brFilter.type = 'bandpass';
    brFilter.frequency.value = 2800;
    brFilter.Q.value = 1.6;
    const brGain = offline.createGain();
    brGain.gain.setValueAtTime(0.0001, n.start);
    brGain.gain.linearRampToValueAtTime(0.025, n.start + 0.05);
    brGain.gain.exponentialRampToValueAtTime(0.0001, n.start + n.dur + (n.breathTail ? 0.14 : 0.04));
    brSrc.connect(brFilter);
    brFilter.connect(brGain);
    brGain.connect(airFilter);

    oscMain.start(n.start);
    oscSub.start(n.start);
    lfo.start(n.start);
    brSrc.start(n.start);

    const stopAt = n.start + n.dur + 0.18;
    oscMain.stop(stopAt);
    oscSub.stop(stopAt);
    lfo.stop(stopAt);
    brSrc.stop(stopAt);
  }

  return await offline.startRendering();
}
