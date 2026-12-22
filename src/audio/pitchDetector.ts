import { PitchPoint, VocalNote } from '../types/vocal';
import { freqToMidi } from './musicTheory';

/**
 * YIN-inspired fundamental frequency detector with cumulative mean normalized difference
 * and parabolic interpolation for sub-cent vocal pitch accuracy.
 */
function detectFrameYin(
  frame: Float32Array,
  sampleRate: number,
  minFreq = 75,
  maxFreq = 950,
  threshold = 0.16
): { freq: number; confidence: number } {
  const halfLen = Math.floor(frame.length / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(halfLen - 2, Math.floor(sampleRate / minFreq));
  if (maxTau <= minTau) return { freq: 0, confidence: 0 };

  const diff = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < halfLen; i++) {
      const d = frame[i] - frame[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }

  // Cumulative mean normalized difference function
  const cmnd = new Float32Array(maxTau + 1);
  cmnd[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += diff[tau];
    cmnd[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  // Find first dip below threshold
  let tauEstimate = -1;
  for (let tau = minTau; tau < maxTau; tau++) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 < maxTau && cmnd[tau + 1] < cmnd[tau]) {
        tau++;
      }
      tauEstimate = tau;
      break;
    }
  }

  // Fallback to global minimum if weak periodicity
  if (tauEstimate === -1) {
    let minVal = 1;
    let minIdx = -1;
    for (let tau = minTau; tau < maxTau; tau++) {
      if (cmnd[tau] < minVal) {
        minVal = cmnd[tau];
        minIdx = tau;
      }
    }
    if (minVal < 0.42 && minIdx > 0) {
      tauEstimate = minIdx;
    } else {
      return { freq: 0, confidence: 0 };
    }
  }

  // Parabolic interpolation around tauEstimate
  let betterTau = tauEstimate;
  if (tauEstimate > minTau && tauEstimate < maxTau) {
    const s0 = cmnd[tauEstimate - 1];
    const s1 = cmnd[tauEstimate];
    const s2 = cmnd[tauEstimate + 1];
    const denom = 2 * (s0 - 2 * s1 + s2);
    if (Math.abs(denom) > 1e-6) {
      betterTau = tauEstimate + (s0 - s2) / denom;
    }
  }

  const freq = sampleRate / betterTau;
  const confidence = Math.max(0, Math.min(1, 1 - cmnd[tauEstimate]));
  return { freq, confidence };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Analyzes any mono/stereo AudioBuffer into segmented VocalNote blobs with
 * continuous pitch curves, RMS envelopes, vibrato depth, and unvoiced sibilance detection.
 */
export function analyzeAudioBuffer(buffer: AudioBuffer): {
  notes: VocalNote[];
  pitchCurve: PitchPoint[];
  waveformPeaks: number[];
} {
  const sampleRate = buffer.sampleRate;
  const raw = buffer.getChannelData(0);
  const frameSize = 2048;
  const hopSize = 512; // ~11.6ms at 44.1kHz
  const numFrames = Math.max(0, Math.floor((raw.length - frameSize) / hopSize));

  // Build coarse waveform peaks for overview ruler
  const peakCount = Math.min(1200, Math.max(200, Math.floor(buffer.duration * 90)));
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

  // First pass: per-frame RMS, ZCR, and YIN pitch
  const pitchCurve: PitchPoint[] = [];
  const zcrList: number[] = [];
  const frameBuf = new Float32Array(frameSize);
  let maxRms = 1e-6;

  const tempRms: number[] = [];
  for (let f = 0; f < numFrames; f++) {
    const start = f * hopSize;
    let sumSq = 0;
    let zc = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = raw[start + i];
      frameBuf[i] = s;
      sumSq += s * s;
      if (i > 0 && (s >= 0) !== (frameBuf[i - 1] >= 0)) zc++;
    }
    const rms = Math.sqrt(sumSq / frameSize);
    if (rms > maxRms) maxRms = rms;
    tempRms.push(rms);
    zcrList.push(zc / frameSize);
  }

  const silenceThreshold = Math.max(0.014, maxRms * 0.085);

  for (let f = 0; f < numFrames; f++) {
    const start = f * hopSize;
    const time = (start + frameSize / 2) / sampleRate;
    const rms = tempRms[f];
    const normAmp = Math.min(1, rms / maxRms);
    const zcr = zcrList[f];

    if (rms < silenceThreshold) {
      pitchCurve.push({ time, midi: 0, amplitude: normAmp, voiced: false });
      continue;
    }

    // High ZCR indicates unvoiced consonant/sibilance ('s', 'sh', 't', breath)
    if (zcr > 0.19) {
      pitchCurve.push({ time, midi: 0, amplitude: normAmp, voiced: false });
      continue;
    }

    for (let i = 0; i < frameSize; i++) {
      frameBuf[i] = raw[start + i];
    }
    const { freq, confidence } = detectFrameYin(frameBuf, sampleRate);
    if (freq > 75 && freq < 950 && confidence > 0.56) {
      pitchCurve.push({
        time,
        midi: freqToMidi(freq),
        amplitude: normAmp,
        voiced: true,
      });
    } else {
      pitchCurve.push({ time, midi: 0, amplitude: normAmp, voiced: false });
    }
  }

  // Smooth single-frame octave glitches
  for (let i = 1; i < pitchCurve.length - 1; i++) {
    const prev = pitchCurve[i - 1];
    const curr = pitchCurve[i];
    const next = pitchCurve[i + 1];
    if (curr.voiced && prev.voiced && next.voiced) {
      const avg = (prev.midi + next.midi) / 2;
      if (Math.abs(curr.midi - avg) > 5 && Math.abs(prev.midi - next.midi) < 1.2) {
        curr.midi = avg;
      }
    }
  }

  // Segment frames into discrete VocalNote blobs (voiced notes + sibilance segments)
  const notes: VocalNote[] = [];
  const hopSec = hopSize / sampleRate;
  let noteCounter = 1;

  let i = 0;
  while (i < pitchCurve.length) {
    const p = pitchCurve[i];

    // Check unvoiced audible sibilance/breath
    if (!p.voiced) {
      if (p.amplitude > 0.12) {
        const segStart = i;
        while (
          i < pitchCurve.length &&
          !pitchCurve[i].voiced &&
          pitchCurve[i].amplitude > 0.08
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

    // Voiced note segmentation: break when pitch jumps > 0.85 semitone persistently or silence occurs
    const segStart = i;
    const seedPitches: number[] = [p.midi];
    let runningMedian = p.midi;
    i++;

    while (i < pitchCurve.length) {
      const curr = pitchCurve[i];
      if (!curr.voiced) {
        // Allow tiny 2-frame dropout bridge
        if (
          i + 2 < pitchCurve.length &&
          pitchCurve[i + 1].voiced &&
          Math.abs(pitchCurve[i + 1].midi - runningMedian) < 0.9
        ) {
          i++;
          continue;
        }
        break;
      }

      // Skip initial 3 frames of scoop before enforcing strict pitch-jump boundary
      const segLen = i - segStart;
      if (segLen > 4 && Math.abs(curr.midi - runningMedian) > 0.92) {
        // Verify jump is sustained for at least 2 frames
        const nextSustained =
          i + 1 < pitchCurve.length &&
          pitchCurve[i + 1].voiced &&
          Math.abs(pitchCurve[i + 1].midi - runningMedian) > 0.8;
        if (nextSustained) break;
      }

      seedPitches.push(curr.midi);
      if (segLen >= 2 && segLen <= 14) {
        runningMedian = median(seedPitches.slice(Math.min(2, seedPitches.length - 1)));
      }
      i++;
    }

    const segEnd = i;
    const slice = pitchCurve.slice(segStart, segEnd);
    const voicedSlice = slice.filter((pt) => pt.voiced);
    const dur = (segEnd - segStart) * hopSec;

    if (dur >= 0.065 && voicedSlice.length >= 4) {
      // Ignore first/last 15% when computing stable pitch center (excludes scoop)
      const trim = Math.floor(voicedSlice.length * 0.16);
      const coreSlice = voicedSlice.slice(trim, Math.max(trim + 2, voicedSlice.length - trim));
      const origMidi = median(coreSlice.map((pt) => pt.midi));

      // Estimate vibrato depth from deviation around median
      let sqSum = 0;
      for (const pt of coreSlice) {
        const cents = (pt.midi - origMidi) * 100;
        sqSum += cents * cents;
      }
      const vibRms = Math.sqrt(sqSum / coreSlice.length);
      const vibratoDepthCents = Math.round(Math.min(90, vibRms * 1.414));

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
        rmsEnvelope: slice.map((pt) => pt.amplitude),
      });
    }
  }

  return { notes, pitchCurve, waveformPeaks };
}

/**
 * Splits a single VocalNote cleanly at `splitTime` into two editable segments.
 */
export function splitVocalNote(note: VocalNote, splitTime: number): [VocalNote, VocalNote] | null {
  const minDur = 0.06;
  if (splitTime - note.startTime < minDur || note.endTime - splitTime < minDur) {
    return null;
  }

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
      leftCurve.length > 0 ? leftCurve.map((p) => p.amplitude) : note.rmsEnvelope.slice(0, Math.ceil(note.rmsEnvelope.length / 2)),
  };

  const rightNote: VocalNote = {
    ...note,
    id: `${note.id}-b-${Date.now().toString(36).slice(-3)}`,
    startTime: splitTime,
    originalMidi: rightOrig,
    targetMidi: note.isUnvoiced ? rightOrig : rightOrig + shiftDelta,
    pitchCurve: rightCurve.length > 0 ? rightCurve : note.pitchCurve,
    rmsEnvelope:
      rightCurve.length > 0 ? rightCurve.map((p) => p.amplitude) : note.rmsEnvelope.slice(Math.floor(note.rmsEnvelope.length / 2)),
  };

  return [leftNote, rightNote];
}
