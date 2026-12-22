import { VocalNote } from '../types/vocal';

/**
 * Pure TypeScript Dual-Path Time-Domain Granular Pitch Shifter (TD-PSOLA inspired)
 * preserving exact note duration independently of pitch shift, plus per-note
 * drift flattening, vibrato scaling, transition glide, formant EQ tilt,
 * unvoiced sibilance bypass, touching-note crossfade smoothing, and stereo
 * equal-power pan / gain WAV export.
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
        const smooth = u * u * (3 - 2 * u);
        desiredMidi = prevNote.targetMidi + (desiredMidi - prevNote.targetMidi) * smooth;
      }
    }
  }

  return Math.max(-12, Math.min(12, desiredMidi - localOrig));
}

function readLinear(data: Float32Array, pos: number): number {
  if (pos < 0 || pos >= data.length - 1) return 0;
  const i = Math.floor(pos);
  const f = pos - i;
  return data[i] + (data[i + 1] - data[i]) * f;
}

export interface ExportMixOptions {
  volumePct?: number; // 0..150
  pan?: number; // -100..+100
  normalize?: boolean;
  beatBuffer?: AudioBuffer | null;
  beatVolumePct?: number; // 0..120
}

/**
 * Renders the full processed AudioBuffer from the source AudioBuffer and current VocalNotes.
 * Uses overlap-add Hann-windowed dual-phase granular pitch shifting for clean artifact-free audio.
 */
export function renderProcessedBuffer(
  source: AudioBuffer,
  notes: VocalNote[],
  bypass: boolean,
  globalPitchShiftSt = 0,
  globalFormantShiftSt = 0,
  exportMix?: ExportMixOptions
): AudioBuffer {
  const sampleRate = source.sampleRate;
  const len = source.length;
  const pan = exportMix?.pan ?? 0;
  const volScale = (exportMix?.volumePct ?? 100) / 100;
  const beatBuf = exportMix?.beatBuffer ?? null;
  const beatScale = (exportMix?.beatVolumePct ?? 0) / 100;
  const hasStereoBeat = Boolean(beatBuf && beatBuf.numberOfChannels >= 2);
  const isStereoOut = Math.abs(pan) > 0.5 || hasStereoBeat;

  const ctx = new OfflineAudioContext(isStereoOut ? 2 : 1, len, sampleRate);
  const outBuf = ctx.createBuffer(isStereoOut ? 2 : 1, len, sampleRate);
  const srcData = source.getChannelData(0);
  const work = new Float32Array(len);

  if (bypass || notes.length === 0) {
    work.set(srcData);
  } else {
    work.set(srcData);

    const sorted = [...notes].sort((a, b) => a.startTime - b.startTime);
    const grainSamples = Math.round(sampleRate * 0.044);
    const baseFadeSamples = Math.round(sampleRate * 0.012);

    for (let idx = 0; idx < sorted.length; idx++) {
      const note = sorted[idx];
      const prev = idx > 0 ? sorted[idx - 1] : null;
      const next = idx < sorted.length - 1 ? sorted[idx + 1] : null;

      const startIdx = Math.max(0, Math.floor(note.startTime * sampleRate));
      const endIdx = Math.min(len, Math.ceil(note.endTime * sampleRate));
      const segLen = endIdx - startIdx;
      if (segLen <= 16) continue;

      if (note.isUnvoiced) {
        const gain = Math.pow(10, (note.sibilanceGainDb + note.gainDb) / 20);
        for (let i = startIdx; i < endIdx; i++) {
          work[i] = srcData[i] * gain;
        }
        continue;
      }

      const totalGain = Math.pow(10, note.gainDb / 20);
      const totalFormant = note.formantShift + globalFormantShiftSt;
      const maxShiftAbs =
        Math.abs(note.targetMidi - note.originalMidi + globalPitchShiftSt) +
        note.driftFlatten * 0.5 +
        Math.abs(note.vibratoScale - 1) * 0.5 +
        Math.abs(totalFormant) * 0.1;

      if (maxShiftAbs < 0.02 && Math.abs(note.gainDb) < 0.1) {
        continue;
      }

      const touchingPrev = prev !== null && !prev.isUnvoiced && note.startTime - prev.endTime < 0.02;
      const touchingNext = next !== null && !next.isUnvoiced && next.startTime - note.endTime < 0.02;
      const fadeIn = touchingPrev ? Math.min(segLen / 4, Math.round(sampleRate * 0.005)) : baseFadeSamples;
      const fadeOut = touchingNext ? Math.min(segLen / 4, Math.round(sampleRate * 0.005)) : baseFadeSamples;

      let phase = 0;
      const effectiveShiftForTilt = note.targetMidi - note.originalMidi + globalPitchShiftSt;
      const tiltAmount = Math.max(-0.48, Math.min(0.48, (totalFormant - effectiveShiftForTilt * 0.45) * 0.032));
      let prevFilt = 0;

      for (let k = 0; k < segLen; k++) {
        const i = startIdx + k;
        const t = i / sampleRate;
        const shiftSt = Math.max(-18, Math.min(18, computeShiftSemitonesAt(note, prev, t) + globalPitchShiftSt));
        const ratio = Math.pow(2, shiftSt / 12);

        const rateDiff = ratio - 1;
        phase = (phase + Math.abs(rateDiff)) % grainSamples;
        const p1 = phase / grainSamples;
        const p2 = (p1 + 0.5) % 1;

        const w1 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p1);
        const w2 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p2);

        const sign = rateDiff >= 0 ? 1 : -1;
        const readOffset1 = (p1 - 0.5) * grainSamples * sign;
        const readOffset2 = (p2 - 0.5) * grainSamples * sign;

        const s1 = readLinear(srcData, i + readOffset1);
        const s2 = readLinear(srcData, i + readOffset2);
        let shifted = Math.abs(rateDiff) < 0.002 ? srcData[i] : s1 * w1 + s2 * w2;

        if (Math.abs(tiltAmount) > 0.005) {
          const hp = shifted - prevFilt;
          prevFilt = shifted * 0.7 + prevFilt * 0.3;
          shifted = shifted + hp * tiltAmount * 1.35;
        }

        shifted *= totalGain;

        let mix = 1;
        if (k < fadeIn) mix = k / Math.max(1, fadeIn);
        else if (k > segLen - fadeOut) mix = (segLen - k) / Math.max(1, fadeOut);

        work[i] = srcData[i] * (1 - mix) + shifted * mix;
      }
    }
  }

  // Apply export volume & optional peak normalization
  let peak = 0;
  for (let i = 0; i < len; i++) {
    work[i] *= volScale;
    const a = Math.abs(work[i]);
    if (a > peak) peak = a;
  }

  if (exportMix?.normalize && peak > 1e-4) {
    const scale = 0.94 / peak;
    for (let i = 0; i < len; i++) work[i] *= scale;
  } else if (peak > 0.96) {
    const scale = 0.95 / peak;
    for (let i = 0; i < len; i++) work[i] *= scale;
  }

  if (isStereoOut) {
    // Equal-power stereo panning
    const panAngle = ((pan + 100) / 200) * (Math.PI / 2);
    const lGain = Math.cos(panAngle);
    const rGain = Math.sin(panAngle);
    const outL = outBuf.getChannelData(0);
    const outR = outBuf.getChannelData(1);
    const beatL = beatBuf ? beatBuf.getChannelData(0) : null;
    const beatR = beatBuf ? beatBuf.getChannelData(Math.min(1, beatBuf.numberOfChannels - 1)) : null;
    const beatRatio = beatBuf ? beatBuf.sampleRate / sampleRate : 1;
    let maxMixPeak = 0;

    for (let i = 0; i < len; i++) {
      let l = work[i] * lGain;
      let r = work[i] * rGain;
      if (beatL && beatR && beatScale > 0) {
        const bp = i * beatRatio;
        l += readLinear(beatL, bp) * beatScale;
        r += readLinear(beatR, bp) * beatScale;
      }
      outL[i] = l;
      outR[i] = r;
      const p = Math.max(Math.abs(l), Math.abs(r));
      if (p > maxMixPeak) maxMixPeak = p;
    }
    if (maxMixPeak > 0.96) {
      const s = 0.95 / maxMixPeak;
      for (let i = 0; i < len; i++) {
        outL[i] *= s;
        outR[i] *= s;
      }
    }
  } else {
    const outM = outBuf.getChannelData(0);
    if (beatBuf && beatScale > 0) {
      const beatM = beatBuf.getChannelData(0);
      const beatRatio = beatBuf.sampleRate / sampleRate;
      let maxMixPeak = 0;
      for (let i = 0; i < len; i++) {
        const v = work[i] + readLinear(beatM, i * beatRatio) * beatScale;
        outM[i] = v;
        if (Math.abs(v) > maxMixPeak) maxMixPeak = Math.abs(v);
      }
      if (maxMixPeak > 0.96) {
        const s = 0.95 / maxMixPeak;
        for (let i = 0; i < len; i++) outM[i] *= s;
      }
    } else {
      outM.set(work);
    }
  }

  return outBuf;
}

/**
 * Encodes a mono or stereo AudioBuffer into a downloadable 16-bit PCM WAV Blob.
 */
export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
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

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) channels.push(buffer.getChannelData(ch));

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const s = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}
