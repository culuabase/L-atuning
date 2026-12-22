import { VocalNote } from '../types/vocal';

/**
 * Pure TypeScript Dual-Path Time-Domain Granular Pitch Shifter (TD-PSOLA inspired)
 * preserving exact note duration independently of pitch shift, plus per-note
 * drift flattening, vibrato scaling, transition glide, formant EQ tilt, and
 * unvoiced sibilance bypass.
 */
function sampleCurveMidiAt(note: VocalNote, time: number): number {
  const pts = note.pitchCurve;
  if (!pts.length) return note.originalMidi;
  if (time <= pts[0].time) return pts[0].voiced ? pts[0].midi : note.originalMidi;
  if (time >= pts[pts.length - 1].time) {
    const last = pts[pts.length - 1];
    return last.voiced ? last.midi : note.originalMidi;
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (time >= a.time && time <= b.time) {
      if (!a.voiced || !b.voiced) return note.originalMidi;
      const frac = (time - a.time) / Math.max(1e-5, b.time - a.time);
      return a.midi + (b.midi - a.midi) * frac;
    }
  }
  return note.originalMidi;
}

/**
 * Computes the desired continuous pitch shift (in semitones) at sample timestamp `t`.
 */
export function computeShiftSemitonesAt(note: VocalNote, prevNote: VocalNote | null, t: number): number {
  if (note.isUnvoiced) return 0;
  const origCenter = note.originalMidi;
  const targetCenter = note.targetMidi;
  const baseShift = targetCenter - origCenter;

  // Estimate local pitch deviation from center (contains scoop, drift & vibrato)
  const localOrig = sampleCurveMidiAt(note, t);
  const deviation = localOrig - origCenter;

  // Flatten drift & scale vibrato smoothly
  const keepFactor = note.vibratoScale * (1 - note.driftFlatten * 0.72);
  const desiredDeviation = deviation * keepFactor;
  let desiredMidi = targetCenter + desiredDeviation;

  // Transition glide smoothing from previous note
  if (prevNote && !prevNote.isUnvoiced && note.transitionMs > 0) {
    const gap = note.startTime - prevNote.endTime;
    if (gap < 0.22) {
      const transSec = Math.min(note.endTime - note.startTime, note.transitionMs / 1000);
      const elapsed = t - note.startTime;
      if (elapsed >= 0 && elapsed < transSec) {
        const u = elapsed / Math.max(0.002, transSec);
        // Smoothstep S-curve
        const smooth = u * u * (3 - 2 * u);
        desiredMidi = prevNote.targetMidi + (desiredMidi - prevNote.targetMidi) * smooth;
      }
    }
  }

  return Math.max(-12, Math.min(12, desiredMidi - localOrig + baseShift * 0));
}

function readLinear(data: Float32Array, pos: number): number {
  if (pos < 0 || pos >= data.length - 1) return 0;
  const i = Math.floor(pos);
  const f = pos - i;
  return data[i] + (data[i + 1] - data[i]) * f;
}

/**
 * Renders the full processed AudioBuffer from the source AudioBuffer and current VocalNotes.
 * Uses overlap-add Hann-windowed dual-phase granular pitch shifting for clean artifact-free audio.
 */
export function renderProcessedBuffer(
  source: AudioBuffer,
  notes: VocalNote[],
  bypass: boolean
): AudioBuffer {
  const sampleRate = source.sampleRate;
  const len = source.length;
  const ctx = new OfflineAudioContext(1, len, sampleRate);
  const outBuf = ctx.createBuffer(1, len, sampleRate);
  const srcData = source.getChannelData(0);
  const outData = outBuf.getChannelData(0);

  if (bypass || notes.length === 0) {
    outData.set(srcData);
    return outBuf;
  }

  // Copy original untouched regions first so silence/untracked tails stay pristine
  outData.set(srcData);

  const sorted = [...notes].sort((a, b) => a.startTime - b.startTime);

  // Dual-tap overlap-add pitch shifter per note region (Hann-windowed, ~42ms grain)
  const grainSamples = Math.round(sampleRate * 0.044);
  const crossfadeSamples = Math.round(sampleRate * 0.012);

  for (let idx = 0; idx < sorted.length; idx++) {
    const note = sorted[idx];
    const prev = idx > 0 ? sorted[idx - 1] : null;
    const startIdx = Math.max(0, Math.floor(note.startTime * sampleRate));
    const endIdx = Math.min(len, Math.ceil(note.endTime * sampleRate));
    const segLen = endIdx - startIdx;
    if (segLen <= 16) continue;

    if (note.isUnvoiced) {
      // Independent sibilance/breath gain (zero pitch shift!)
      const gain = Math.pow(10, (note.sibilanceGainDb + note.gainDb) / 20);
      for (let i = startIdx; i < endIdx; i++) {
        outData[i] = srcData[i] * gain;
      }
      continue;
    }

    const totalGain = Math.pow(10, note.gainDb / 20);
    // Quick check if note has near-zero pitch shift & no formant/gain change
    const maxShiftAbs =
      Math.abs(note.targetMidi - note.originalMidi) +
      note.driftFlatten * 0.5 +
      Math.abs(note.vibratoScale - 1) * 0.5 +
      Math.abs(note.formantShift) * 0.1;

    if (maxShiftAbs < 0.02 && Math.abs(note.gainDb) < 0.1) {
      continue;
    }

    // Dual-head phase-coherent overlap-add shifter
    let phase = 0;
    // Simple 1-pole formant tilt compensation coefficient
    const tiltAmount = Math.max(-0.45, Math.min(0.45, (note.formantShift - (note.targetMidi - note.originalMidi) * 0.45) * 0.032));
    let prevFilt = 0;

    for (let k = 0; k < segLen; k++) {
      const i = startIdx + k;
      const t = i / sampleRate;
      const shiftSt = computeShiftSemitonesAt(note, prev, t);
      const ratio = Math.pow(2, shiftSt / 12);

      const rateDiff = ratio - 1;
      phase = (phase + Math.abs(rateDiff)) % grainSamples;
      const p1 = phase / grainSamples;
      const p2 = (p1 + 0.5) % 1;

      // Hann windows sum cleanly to 1.0
      const w1 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p1);
      const w2 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p2);

      const sign = rateDiff >= 0 ? 1 : -1;
      const readOffset1 = (p1 - 0.5) * grainSamples * sign;
      const readOffset2 = (p2 - 0.5) * grainSamples * sign;

      const s1 = readLinear(srcData, i + readOffset1);
      const s2 = readLinear(srcData, i + readOffset2);
      let shifted = Math.abs(rateDiff) < 0.002 ? srcData[i] : s1 * w1 + s2 * w2;

      // Gentle spectral tilt for formant shift simulation
      if (Math.abs(tiltAmount) > 0.005) {
        const hp = shifted - prevFilt;
        prevFilt = shifted * 0.7 + prevFilt * 0.3;
        shifted = shifted + hp * tiltAmount * 1.35;
      }

      shifted *= totalGain;

      // Edge crossfade with untouched audio to prevent clicks
      let mix = 1;
      if (k < crossfadeSamples) mix = k / crossfadeSamples;
      else if (k > segLen - crossfadeSamples) mix = (segLen - k) / crossfadeSamples;

      outData[i] = srcData[i] * (1 - mix) + shifted * mix;
    }
  }

  // Soft peak limiter to avoid digital clipping
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const a = Math.abs(outData[i]);
    if (a > peak) peak = a;
  }
  if (peak > 0.96) {
    const scale = 0.95 / peak;
    for (let i = 0; i < len; i++) outData[i] *= scale;
  }

  return outBuf;
}

/**
 * Encodes an AudioBuffer into a downloadable 16-bit PCM WAV Blob.
 */
export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = 1;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const bytesPerSample = 2;
  const dataSize = samples.length * numChannels * bytesPerSample;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}
