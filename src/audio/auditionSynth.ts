import { midiToFreq } from './musicTheory';

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext {
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new AudioContext();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume();
  }
  return sharedCtx;
}

/**
 * Plays a warm, brief formant-filtered vocal reference tone when clicking piano keys
 * or dragging a note blob vertically.
 */
export function playAuditionTone(midi: number, durationSec = 0.28, volume = 0.16, refA4 = 440): void {
  try {
    const ctx = getCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(midi, refA4), now);

    const oscHarm = ctx.createOscillator();
    oscHarm.type = 'sawtooth';
    oscHarm.frequency.setValueAtTime(midiToFreq(midi, refA4), now);

    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.22;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.Q.value = 2.0;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume, now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(filter);
    oscHarm.connect(harmGain);
    harmGain.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);

    osc.start(now);
    oscHarm.start(now);
    osc.stop(now + durationSec + 0.03);
    oscHarm.stop(now + durationSec + 0.03);
  } catch {
    // Ignore autoplay errors before user interaction
  }
}
