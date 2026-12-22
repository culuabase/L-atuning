export interface MidiRefNote {
  startTime: number;
  endTime: number;
  midi: number;
}

interface RawMidiEvent {
  tick: number;
  type: 'noteOn' | 'noteOff' | 'tempo';
  midi?: number;
  velocity?: number;
  tempoUsPerQuarter?: number;
}

function readVarLen(view: DataView, pos: { i: number }, end: number): number {
  let value = 0;
  let byte = 0;
  do {
    if (pos.i >= end) return value;
    byte = view.getUint8(pos.i++);
    value = (value << 7) | (byte & 0x7f);
  } while (byte & 0x80);
  return value;
}

/**
 * Lightweight browser-native Standard MIDI File (.mid) parser.
 * Supports Format 0 & 1, multi-track merge, and tempo meta-events.
 */
export function parseMidiFile(buffer: ArrayBuffer): MidiRefNote[] {
  const view = new DataView(buffer);
  if (view.byteLength < 14) return [];

  const headerId =
    String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (headerId !== 'MThd') return [];

  const headerLen = view.getUint32(4, false);
  const trackCount = view.getUint16(10, false);
  const division = view.getUint16(12, false);
  const ticksPerQuarter = division & 0x8000 ? 480 : Math.max(1, division);

  const allEvents: RawMidiEvent[] = [];
  let offset = 8 + headerLen;

  for (let trk = 0; trk < trackCount && offset + 8 <= view.byteLength; trk++) {
    const chunkId = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const chunkLen = view.getUint32(offset + 4, false);
    const trackStart = offset + 8;
    const trackEnd = Math.min(view.byteLength, trackStart + chunkLen);
    offset = trackEnd;

    if (chunkId !== 'MTrk') continue;

    const pos = { i: trackStart };
    let tick = 0;
    let runningStatus = 0;

    while (pos.i < trackEnd) {
      const delta = readVarLen(view, pos, trackEnd);
      tick += delta;
      if (pos.i >= trackEnd) break;

      let status = view.getUint8(pos.i);
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos.i++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        // Meta event
        if (pos.i >= trackEnd) break;
        const metaType = view.getUint8(pos.i++);
        const len = readVarLen(view, pos, trackEnd);
        if (metaType === 0x51 && len === 3 && pos.i + 3 <= trackEnd) {
          const usPerQ =
            (view.getUint8(pos.i) << 16) |
            (view.getUint8(pos.i + 1) << 8) |
            view.getUint8(pos.i + 2);
          allEvents.push({ tick, type: 'tempo', tempoUsPerQuarter: usPerQ });
        }
        pos.i += len;
      } else if (status === 0xf0 || status === 0xf7) {
        // SysEx
        const len = readVarLen(view, pos, trackEnd);
        pos.i += len;
      } else {
        const msgType = status & 0xf0;
        if (msgType === 0x90) {
          if (pos.i + 2 > trackEnd) break;
          const midi = view.getUint8(pos.i++);
          const velocity = view.getUint8(pos.i++);
          if (velocity > 0) {
            allEvents.push({ tick, type: 'noteOn', midi, velocity });
          } else {
            allEvents.push({ tick, type: 'noteOff', midi });
          }
        } else if (msgType === 0x80) {
          if (pos.i + 2 > trackEnd) break;
          const midi = view.getUint8(pos.i++);
          pos.i++; // velocity
          allEvents.push({ tick, type: 'noteOff', midi });
        } else if (msgType === 0xc0 || msgType === 0xd0) {
          pos.i += 1;
        } else {
          pos.i += 2;
        }
      }
    }
  }

  // Sort chronologically (tempo events before note events on same tick)
  allEvents.sort((a, b) => {
    if (a.tick !== b.tick) return a.tick - b.tick;
    if (a.type === 'tempo' && b.type !== 'tempo') return -1;
    if (b.type === 'tempo' && a.type !== 'tempo') return 1;
    return 0;
  });

  // Convert ticks to seconds using tempo map
  let currentTempoUs = 500000; // default 120 BPM
  let lastTick = 0;
  let currentTimeSec = 0;
  const activeNotes = new Map<number, number[]>();
  const notes: MidiRefNote[] = [];

  for (const ev of allEvents) {
    const dtTicks = ev.tick - lastTick;
    if (dtTicks > 0) {
      currentTimeSec += (dtTicks / ticksPerQuarter) * (currentTempoUs / 1_000_000);
      lastTick = ev.tick;
    }

    if (ev.type === 'tempo' && ev.tempoUsPerQuarter) {
      currentTempoUs = ev.tempoUsPerQuarter;
    } else if (ev.type === 'noteOn' && ev.midi !== undefined) {
      const stack = activeNotes.get(ev.midi) ?? [];
      stack.push(currentTimeSec);
      activeNotes.set(ev.midi, stack);
    } else if (ev.type === 'noteOff' && ev.midi !== undefined) {
      const stack = activeNotes.get(ev.midi);
      if (stack && stack.length > 0) {
        const startTime = stack.shift()!;
        if (currentTimeSec - startTime > 0.015) {
          notes.push({ startTime, endTime: currentTimeSec, midi: ev.midi });
        }
      }
    }
  }

  notes.sort((a, b) => a.startTime - b.startTime);
  return notes;
}

/**
 * Finds the best matching MIDI reference note overlapping or nearest to a vocal note midpoint.
 */
export function findReferenceMidiForNote(
  startTime: number,
  endTime: number,
  midiRefNotes: MidiRefNote[]
): number | null {
  if (midiRefNotes.length === 0) return null;
  const mid = (startTime + endTime) / 2;

  let bestOverlap = 0;
  let bestMidi: number | null = null;
  for (const ref of midiRefNotes) {
    const overlap = Math.min(endTime, ref.endTime) - Math.max(startTime, ref.startTime);
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestMidi = ref.midi;
    }
  }
  if (bestMidi !== null) return bestMidi;

  // Fallback to closest reference note within 0.45s
  let bestDist = 0.45;
  for (const ref of midiRefNotes) {
    const refMid = (ref.startTime + ref.endTime) / 2;
    const d = Math.abs(refMid - mid);
    if (d < bestDist) {
      bestDist = d;
      bestMidi = ref.midi;
    }
  }
  return bestMidi;
}

function writeVarLen(value: number): number[] {
  const bytes: number[] = [];
  let v = Math.max(0, Math.floor(value));
  bytes.push(v & 0x7f);
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

/**
 * Encodes voiced vocal notes into a downloadable Standard MIDI File (Format 0, .mid)
 * ready to drag directly into Cubase, FL Studio, or Ableton Live.
 */
export function encodeNotesToMidiBlob(
  notes: Array<{ startTime: number; endTime: number; targetMidi: number; isUnvoiced: boolean; gainDb?: number }>,
  bpm: number,
  globalPitchShiftSt = 0
): Blob {
  const ppq = 480;
  const safeBpm = Math.max(40, Math.min(240, bpm || 120));
  const tempoUs = Math.round(60_000_000 / safeBpm);
  const secToTicks = (s: number) => Math.max(0, Math.round((s * safeBpm * ppq) / 60));

  interface OutEv {
    tick: number;
    order: number;
    bytes: number[];
  }
  const events: OutEv[] = [];

  // Set Tempo meta event at tick 0
  events.push({
    tick: 0,
    order: 0,
    bytes: [0xff, 0x51, 0x03, (tempoUs >> 16) & 0xff, (tempoUs >> 8) & 0xff, tempoUs & 0xff],
  });

  // Track Name meta event
  const title = 'LuaTuning Melody';
  events.push({
    tick: 0,
    order: 1,
    bytes: [0xff, 0x03, title.length, ...Array.from(title).map((c) => c.charCodeAt(0))],
  });

  for (const n of notes) {
    if (n.isUnvoiced) continue;
    const midi = Math.max(0, Math.min(127, Math.round(n.targetMidi + globalPitchShiftSt)));
    const vel = Math.max(36, Math.min(127, Math.round(96 + (n.gainDb ?? 0) * 2.5)));
    const startTick = secToTicks(n.startTime);
    const endTick = Math.max(startTick + 12, secToTicks(n.endTime));
    events.push({ tick: startTick, order: 3, bytes: [0x90, midi, vel] });
    events.push({ tick: endTick, order: 2, bytes: [0x80, midi, 0] });
  }

  events.sort((a, b) => (a.tick !== b.tick ? a.tick - b.tick : a.order - b.order));

  const trackData: number[] = [];
  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    trackData.push(...writeVarLen(delta), ...ev.bytes);
    prevTick = ev.tick;
  }
  // End of Track
  trackData.push(0x00, 0xff, 0x2f, 0x00);

  const trackLen = trackData.length;
  const out = new Uint8Array(14 + 8 + trackLen);
  const view = new DataView(out.buffer);
  // MThd header
  out.set([0x4d, 0x54, 0x68, 0x64], 0);
  view.setUint32(4, 6, false);
  view.setUint16(8, 0, false); // Format 0
  view.setUint16(10, 1, false); // 1 track
  view.setUint16(12, ppq, false);
  // MTrk chunk
  out.set([0x4d, 0x54, 0x72, 0x6b], 14);
  view.setUint32(18, trackLen, false);
  out.set(trackData, 22);

  return new Blob([out], { type: 'audio/midi' });
}

