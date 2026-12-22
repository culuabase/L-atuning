import { PitchPoint, VocalNote } from '../types/vocal';
import { freqToMidi } from './musicTheory';

/**
 * Enhanced Vovious-grade Hybrid YIN Pitch Detector:
 * - DC offset removal & gentle Hann pre-weighting
 * - Higher temporal hop resolution (~5.8ms at 44.1kHz) for silky continuous pitch curve
 * - Multi-candidate octave-error rejection (continuity bias)
 * - Parabolic sub-cent F0 interpolation
 * - Configurable A4 reference tuning (e.g. 432Hz / 440Hz / 442Hz)
 */
function detectFrameYinEnhanced(
  frame: Float32Array,
  sampleRate: number,
  prevMidi: number | null,
  refA4: number,
  minFreq = 72,
  maxFreq = 1020,
  threshold = 0.14
): { midi: number; confidence: number } {
  const halfLen = Math.floor(frame.length / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(halfLen - 2, Math.floor(sampleRate / minFreq));
  if (maxTau <= minTau) return { midi: 0, confidence: 0 };

  const diff = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < halfLen; i++) {
      const d = frame[i] - frame[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }

  // Cumulative mean normalized difference (CMND)
  const cmnd = new Float32Array(maxTau + 1);
  cmnd[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += diff[tau];
    cmnd[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  // Collect all local minima candidates for octave-error disambiguation
  const candidates: { tau: number; score: number; midi: number; cmndVal: number }[] = [];
  for (let tau = minTau + 1; tau < maxTau - 1; tau++) {
    const val = cmnd[tau];
    if (val < 0.36 && val <= cmnd[tau - 1] && val <= cmnd[tau + 1]) {
      let betterTau = tau;
      const s0 = cmnd[tau - 1];
      const s1 = cmnd[tau];
      const s2 = cmnd[tau + 1];
      const denom = 2 * (s0 - 2 * s1 + s2);
      if (Math.abs(denom) > 1e-6) {
        betterTau = tau + (s0 - s2) / denom;
      }
      const freq = sampleRate / betterTau;
      const midi = freqToMidi(freq, refA4);
      // Lower score is better; apply small continuity penalty if jumping far from previous voiced pitch
      let penalty = val;
      if (val >= threshold) penalty += 0.08;
      if (prevMidi !== null) {
        const dist = Math.abs(midi - prevMidi);
        if (dist > 9 && dist < 15) {
          penalty += 0.14; // Strong penalty against spurious octave flips
        } else if (dist < 4) {
          penalty -= 0.04; // Reward smooth melodic continuity
        }
      }
      candidates.push({ tau: betterTau, score: penalty, midi, cmndVal: val });
    }
  }

  if (candidates.length === 0) return { midi: 0, confidence: 0 };

  candidates.sort((a, b) => a.score - b.score);
  const best = candidates[0];
  const confidence = Math.max(0, Math.min(1, 1 - best.cmndVal));
  if (confidence < 0.54 || best.midi < 36 || best.midi > 88) {
    return { midi: 0, confidence: 0 };
  }

  return { midi: best.midi, confidence };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Analyzes any AudioBuffer into high-resolution continuous pitch contour,
 * segmented VocalNote blobs, sibilance/breath segments, and overview waveform peaks.
 */
export function analyzeAudioBuffer(
  buffer: AudioBuffer,
  refA4 = 440
): {
  notes: VocalNote[];
  pitchCurve: PitchPoint[];
  waveformPeaks: number[];
} {
  const sampleRate = buffer.sampleRate;
  const raw = buffer.getChannelData(0);
  const frameSize = 1536;
  const hopSize = 256; // ~5.8ms resolution -> silky Vovious white pitch curve!
  const numFrames = Math.max(0, Math.floor((raw.length - frameSize) / hopSize));

  // Overview waveform peaks for both background canvas & bottom minimap
  const peakCount = Math.min(1600, Math.max(320, Math.floor(buffer.duration * 140)));
  const blockSize = Math.max(1, Math.floor(raw.length / peakCount));
  const waveformPeaks: number[] = [];
  for (let i = 0; i < peakCount; i++) {
    let maxAbs = 0;
    const start = i * blockSize;
    const end = Math.min(raw.length, start + blockSize);
    for (let j = start; j < end; j += 2) {
      const a = Math.abs(raw[j]);
      if (a > maxAbs) maxAbs = a;
    }
    waveformPeaks.push(maxAbs);
  }

  // First pass: RMS, ZCR, and max RMS
  const rmsList = new Float32Array(numFrames);
  const zcrList = new Float32Array(numFrames);
  let maxRms = 1e-6;

  for (let f = 0; f < numFrames; f++) {
    const start = f * hopSize;
    let sumSq = 0;
    let zc = 0;
    let prev = raw[start];
    for (let i = 0; i < frameSize; i++) {
      const s = raw[start + i];
      sumSq += s * s;
      if (i > 0 && (s >= 0) !== (prev >= 0)) zc++;
      prev = s;
    }
    const rms = Math.sqrt(sumSq / frameSize);
    rmsList[f] = rms;
    if (rms > maxRms) maxRms = rms;
    zcrList[f] = zc / frameSize;
  }

  const silenceThreshold = Math.max(0.012, maxRms * 0.075);
  const frameBuf = new Float32Array(frameSize);
  const pitchCurve: PitchPoint[] = [];
  let prevVoicedMidi: number | null = null;
  let unvoicedGap = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * hopSize;
    const time = (start + frameSize / 2) / sampleRate;
    const rms = rmsList[f];
    const normAmp = Math.min(1, rms / maxRms);
    const zcr = zcrList[f];

    if (rms < silenceThreshold || zcr > 0.21) {
      pitchCurve.push({ time, midi: 0, amplitude: normAmp, voiced: false });
      unvoicedGap++;
      if (unvoicedGap > 18) prevVoicedMidi = null;
      continue;
    }

    // DC removal into scratch buffer
    let mean = 0;
    for (let i = 0; i < frameSize; i++) mean += raw[start + i];
    mean /= frameSize;
    for (let i = 0; i < frameSize; i++) frameBuf[i] = raw[start + i] - mean;

    const { midi, confidence } = detectFrameYinEnhanced(frameBuf, sampleRate, prevVoicedMidi, refA4);
    if (midi > 0 && confidence > 0.54) {
      pitchCurve.push({ time, midi, amplitude: normAmp, voiced: true });
      prevVoicedMidi = midi;
      unvoicedGap = 0;
    } else {
      pitchCurve.push({ time, midi: 0, amplitude: normAmp, voiced: false });
      unvoicedGap++;
      if (unvoicedGap > 18) prevVoicedMidi = null;
    }
  }

  // 3-point median despike filter + light gentle Gaussian smoothing for silky Vovious curve
  for (let i = 1; i < pitchCurve.length - 1; i++) {
    const a = pitchCurve[i - 1];
    const b = pitchCurve[i];
    const c = pitchCurve[i + 1];
    if (a.voiced && b.voiced && c.voiced) {
      const m = median([a.midi, b.midi, c.midi]);
      if (Math.abs(b.midi - m) > 0.65) {
        b.midi = m;
      } else {
        b.midi = a.midi * 0.16 + b.midi * 0.68 + c.midi * 0.16;
      }
    }
  }

  // Segment voiced notes & unvoiced sibilance blocks
  const notes: VocalNote[] = [];
  const hopSec = hopSize / sampleRate;
  let noteCounter = 1;

  let i = 0;
  while (i < pitchCurve.length) {
    const p = pitchCurve[i];

    if (!p.voiced) {
      if (p.amplitude > 0.11) {
        const segStart = i;
        while (
          i < pitchCurve.length &&
          !pitchCurve[i].voiced &&
          pitchCurve[i].amplitude > 0.075
        ) {
          i++;
        }
        const segEnd = i;
        const dur = (segEnd - segStart) * hopSec;
        if (dur >= 0.045) {
          const slice = pitchCurve.slice(segStart, segEnd);
          notes.push({
            id: `note-${noteCounter++}`,
            startTime: Math.max(0, slice[0].time - hopSec * 0.5),
            endTime: Math.min(buffer.duration, slice[slice.length - 1].time + hopSec * 0.5),
            originalMidi: 72,
            targetMidi: 72,
            vibratoDepthCents: 0,
            vibratoScale: 1,
            driftFlatten: 0,
            transitionMs: 65,
            formantShift: 0,
            gainDb: 0,
            sibilanceGainDb: 0,
            isUnvoiced: true,
            pitchCurve: slice,
            rmsEnvelope: slice.map((pt) => pt.amplitude),
          });
        }
        continue;
      }
      i++;
      continue;
    }

    const segStart = i;
    const seedPitches: number[] = [p.midi];
    let runningMedian = p.midi;
    i++;

    while (i < pitchCurve.length) {
      const curr = pitchCurve[i];
      if (!curr.voiced) {
        if (
          i + 4 < pitchCurve.length &&
          pitchCurve[i + 2].voiced &&
          Math.abs(pitchCurve[i + 2].midi - runningMedian) < 0.85
        ) {
          i++;
          continue;
        }
        break;
      }

      const segLen = i - segStart;
      // Ignore initial scoop frames before enforcing note boundary jump
      if (segLen > 8 && Math.abs(curr.midi - runningMedian) > 0.82) {
        const nextSustained =
          i + 2 < pitchCurve.length &&
          pitchCurve[i + 1].voiced &&
          pitchCurve[i + 2].voiced &&
          Math.abs(pitchCurve[i + 1].midi - runningMedian) > 0.72;
        if (nextSustained) break;
      }

      seedPitches.push(curr.midi);
      if (segLen >= 4 && segLen <= 28) {
        runningMedian = median(seedPitches.slice(Math.min(4, seedPitches.length - 1)));
      }
      i++;
    }

    const segEnd = i;
    const slice = pitchCurve.slice(segStart, segEnd);
    const voicedSlice = slice.filter((pt) => pt.voiced);
    const dur = (segEnd - segStart) * hopSec;

    if (dur >= 0.06 && voicedSlice.length >= 6) {
      const trim = Math.floor(voicedSlice.length * 0.16);
      const coreSlice = voicedSlice.slice(trim, Math.max(trim + 3, voicedSlice.length - trim));
      const origMidi = median(coreSlice.map((pt) => pt.midi));

      let sqSum = 0;
      for (const pt of coreSlice) {
        const cents = (pt.midi - origMidi) * 100;
        sqSum += cents * cents;
      }
      const vibratoDepthCents = Math.round(Math.min(95, Math.sqrt(sqSum / coreSlice.length) * 1.414));

      // Downsample envelope cleanly for silky organic blob contours
      const envPoints = Math.min(36, Math.max(12, slice.length));
      const rmsEnvelope: number[] = [];
      for (let e = 0; e < envPoints; e++) {
        const idx = Math.min(slice.length - 1, Math.floor((e / (envPoints - 1)) * (slice.length - 1)));
        rmsEnvelope.push(slice[idx].amplitude);
      }

      notes.push({
        id: `note-${noteCounter++}`,
        startTime: Math.max(0, slice[0].time - hopSec * 0.4),
        endTime: Math.min(buffer.duration, slice[slice.length - 1].time + hopSec * 0.6),
        originalMidi: origMidi,
        targetMidi: origMidi,
        vibratoDepthCents,
        vibratoScale: 1,
        driftFlatten: 0,
        transitionMs: 65,
        formantShift: 0,
        gainDb: 0,
        sibilanceGainDb: 0,
        isUnvoiced: false,
        pitchCurve: slice,
        rmsEnvelope,
      });
    }
  }

  return { notes, pitchCurve, waveformPeaks };
}

export function splitVocalNote(note: VocalNote, splitTime: number): [VocalNote, VocalNote] | null {
  const minDur = 0.055;
  if (splitTime - note.startTime < minDur || note.endTime - splitTime < minDur) return null;

  const leftCurve = note.pitchCurve.filter((p) => p.time <= splitTime);
  const rightCurve = note.pitchCurve.filter((p) => p.time >= splitTime);

  const calcMedian = (pts: PitchPoint[], fallback: number) => {
    const v = pts.filter((p) => p.voiced).map((p) => p.midi);
    return v.length >= 2 ? median(v) : fallback;
  };

  const leftOrig = calcMedian(leftCurve, note.originalMidi);
  const rightOrig = calcMedian(rightCurve, note.originalMidi);
  const shiftDelta = note.targetMidi - note.originalMidi;

  const leftNote: VocalNote = {
    ...note,
    id: `${note.id}-a-${Date.now().toString(36).slice(-3)}`,
    endTime: splitTime,
    originalMidi: leftOrig,
    targetMidi: note.isUnvoiced ? leftOrig : leftOrig + shiftDelta,
    pitchCurve: leftCurve.length > 0 ? leftCurve : note.pitchCurve,
    rmsEnvelope:
      leftCurve.length > 1
        ? leftCurve.map((p) => p.amplitude)
        : note.rmsEnvelope.slice(0, Math.ceil(note.rmsEnvelope.length / 2)),
  };

  const rightNote: VocalNote = {
    ...note,
    id: `${note.id}-b-${Date.now().toString(36).slice(-3)}`,
    startTime: splitTime,
    originalMidi: rightOrig,
    targetMidi: note.isUnvoiced ? rightOrig : rightOrig + shiftDelta,
    pitchCurve: rightCurve.length > 0 ? rightCurve : note.pitchCurve,
    rmsEnvelope:
      rightCurve.length > 1
        ? rightCurve.map((p) => p.amplitude)
        : note.rmsEnvelope.slice(Math.floor(note.rmsEnvelope.length / 2)),
  };

  return [leftNote, rightNote];
}

export function mergeVocalNotes(notesToMerge: VocalNote[]): VocalNote | null {
  const voiced = notesToMerge.filter((n) => !n.isUnvoiced).sort((a, b) => a.startTime - b.startTime);
  if (voiced.length < 2) return null;

  const first = voiced[0];
  const last = voiced[voiced.length - 1];
  const mergedCurve: PitchPoint[] = voiced
    .flatMap((n) => n.pitchCurve)
    .sort((a, b) => a.time - b.time);

  const voicedPitches = mergedCurve.filter((p) => p.voiced).map((p) => p.midi);
  const origMidi = voicedPitches.length > 0 ? median(voicedPitches) : first.originalMidi;

  let sqSum = 0;
  for (const m of voicedPitches) {
    const c = (m - origMidi) * 100;
    sqSum += c * c;
  }
  const vibratoDepthCents =
    voicedPitches.length > 0 ? Math.round(Math.min(95, Math.sqrt(sqSum / voicedPitches.length) * 1.414)) : 0;

  const totalDur = Math.max(0.01, last.endTime - first.startTime);
  const avgShift =
    voiced.reduce((acc, n) => acc + (n.targetMidi - n.originalMidi) * (n.endTime - n.startTime), 0) / totalDur;
  const avgFormant =
    voiced.reduce((acc, n) => acc + n.formantShift * (n.endTime - n.startTime), 0) / totalDur;
  const avgGain = voiced.reduce((acc, n) => acc + n.gainDb * (n.endTime - n.startTime), 0) / totalDur;

  const envPoints = Math.min(48, Math.max(16, mergedCurve.length));
  const rmsEnvelope: number[] = [];
  if (mergedCurve.length > 0) {
    for (let e = 0; e < envPoints; e++) {
      const idx = Math.min(mergedCurve.length - 1, Math.floor((e / (envPoints - 1)) * (mergedCurve.length - 1)));
      rmsEnvelope.push(mergedCurve[idx].amplitude);
    }
  } else {
    rmsEnvelope.push(...voiced.flatMap((n) => n.rmsEnvelope));
  }

  return {
    ...first,
    id: `merged-${Date.now().toString(36)}`,
    startTime: first.startTime,
    endTime: last.endTime,
    originalMidi: origMidi,
    targetMidi: origMidi + avgShift,
    vibratoDepthCents,
    formantShift: Number(avgFormant.toFixed(1)),
    gainDb: Number(avgGain.toFixed(1)),
    pitchCurve: mergedCurve,
    rmsEnvelope,
  };
}

