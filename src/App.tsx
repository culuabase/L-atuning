import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analyzeAudioBuffer, mergeVocalNotes, splitVocalNote } from './audio/pitchDetector';
import {
  computeMacroTargetNotes,
  detectKeyAndScale,
  snapMidiToScale,
} from './audio/musicTheory';
import { encodeAudioBufferToWav, renderProcessedBuffer } from './audio/psolaEngine';
import { DEMO_STEMS, generateDemoVocalBuffer } from './audio/vocalSynth';
import { AITuningView } from './components/AITuningView';
import { CubaseAraView } from './components/CubaseAraView';
import { InspectorPanel } from './components/InspectorPanel';
import { PitchCanvas } from './components/PitchCanvas';
import { TopBar } from './components/TopBar';
import { TransportBar } from './components/TransportBar';
import { consumeNextExportVersion, peekVersionInfo } from './config/version';
import {
  AITuningResult,
  AppView,
  CycleRange,
  DoubleClickSnapMode,
  EditorTool,
  GridDivision,
  MacroTuningParams,
  MainVoiceSettings,
  PitchPoint,
  ScaleConfig,
  TimeDisplayMode,
  VocalNote,
} from './types/vocal';

const DEFAULT_MACROS: MacroTuningParams = {
  correctionAmount: 0,
  driftSmooth: 0,
  transitionSpeedMs: 65,
  vibratoKeep: 100,
  humanize: 0,
  formantLock: true,
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('editor');
  const [activeTool, setActiveTool] = useState<EditorTool>('select');

  // Vovious View & Toolbar toggles
  const [showBlobs, setShowBlobs] = useState(true);
  const [showCurve, setShowCurve] = useState(true);
  const [showNoteLabels, setShowNoteLabels] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);

  // Vovious Time & Pitch Inspector state
  const [timeDisplayMode, setTimeDisplayMode] = useState<TimeDisplayMode>('beats');
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const [gridDivision, setGridDivision] = useState<GridDivision>('1/4');
  const [snapCycle, setSnapCycle] = useState(true);
  const [pitchMode, setPitchMode] = useState<'chromatic' | 'scale'>('chromatic');
  const [refA4, setRefA4] = useState(440);
  const [scale, setScale] = useState<ScaleConfig>({ root: 0, type: 'major' });
  const [showScaleColors, setShowScaleColors] = useState(false);
  const [snapToSemitones, setSnapToSemitones] = useState(false);
  const [doubleClickSnap, setDoubleClickSnap] = useState<DoubleClickSnapMode>('pitch_center');
  const [mainVoice, setMainVoice] = useState<MainVoiceSettings>({
    pitchShiftSt: 0,
    formantShiftSt: 0,
    volumePct: 100,
    pan: 0,
  });
  const [uiBrightness, setUiBrightness] = useState(-8);
  const [previewSound, setPreviewSound] = useState(true);

  const [macros, setMacros] = useState<MacroTuningParams>(DEFAULT_MACROS);
  const [nextExportTag, setNextExportTag] = useState<string>(() => peekVersionInfo().tag);

  const [activeStemId, setActiveStemId] = useState<string>(DEMO_STEMS[0].id);
  const [customFileName, setCustomFileName] = useState<string | null>(null);
  const [bpm, setBpm] = useState<number>(DEMO_STEMS[0].bpm);
  const [duration, setDuration] = useState<number>(DEMO_STEMS[0].durationSec);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [continuousCurve, setContinuousCurve] = useState<PitchPoint[]>([]);
  const [cycleRange, setCycleRange] = useState<CycleRange>({
    start: 0.4,
    end: 4.0,
    enabled: false,
  });

  const [notes, setNotes] = useState<VocalNote[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<VocalNote[][]>([]);
  const [future, setFuture] = useState<VocalNote[][]>([]);

  const [bypass, setBypass] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [beatFileName, setBeatFileName] = useState<string | null>(null);
  const [beatVolumePct, setBeatVolumePct] = useState<number>(65);
  const [aiResult, setAiResult] = useState<AITuningResult | null>(null);
  const [aiPreviewActive, setAiPreviewActive] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const panNodeRef = useRef<StereoPannerNode | null>(null);
  const beatGainRef = useRef<GainNode | null>(null);
  const rawBufferRef = useRef<AudioBuffer | null>(null);
  const beatBufferRef = useRef<AudioBuffer | null>(null);
  const processedBufferRef = useRef<AudioBuffer | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const beatSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playStartCtxTimeRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const renderTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const refreshNextExportTag = useCallback(() => {
    setNextExportTag(peekVersionInfo().tag);
  }, []);

  const ensureAudioGraph = useCallback(() => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner();
      const beatGain = ctx.createGain();
      gain.gain.value = mainVoice.volumePct / 100;
      pan.pan.value = mainVoice.pan / 100;
      beatGain.gain.value = beatVolumePct / 100;
      gain.connect(pan);
      pan.connect(ctx.destination);
      beatGain.connect(ctx.destination);
      audioCtxRef.current = ctx;
      gainNodeRef.current = gain;
      panNodeRef.current = pan;
      beatGainRef.current = beatGain;
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    return {
      ctx: audioCtxRef.current,
      gain: gainNodeRef.current!,
      pan: panNodeRef.current!,
      beatGain: beatGainRef.current!,
    };
  }, [beatVolumePct, mainVoice.pan, mainVoice.volumePct]);

  // Real-time Main Voice & Backing Beat volume/pan updates without restarting playback!
  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(mainVoice.volumePct / 100, audioCtxRef.current.currentTime, 0.02);
    }
    if (panNodeRef.current && audioCtxRef.current) {
      panNodeRef.current.pan.setTargetAtTime(mainVoice.pan / 100, audioCtxRef.current.currentTime, 0.02);
    }
    if (beatGainRef.current && audioCtxRef.current) {
      beatGainRef.current.gain.setTargetAtTime(beatVolumePct / 100, audioCtxRef.current.currentTime, 0.02);
    }
  }, [beatVolumePct, mainVoice.volumePct, mainVoice.pan]);

  const stopPlayback = useCallback(() => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.onended = null;
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch {
        // Already stopped
      }
      sourceNodeRef.current = null;
    }
    if (beatSourceRef.current) {
      try {
        beatSourceRef.current.stop();
        beatSourceRef.current.disconnect();
      } catch {
        // Already stopped
      }
      beatSourceRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  const startPlayback = useCallback(
    (startOffset: number) => {
      const buf = bypass ? rawBufferRef.current : processedBufferRef.current ?? rawBufferRef.current;
      if (!buf) return;
      stopPlayback();

      const { ctx, gain, beatGain } = ensureAudioGraph();
      const safeOffset = Math.max(0, Math.min(buf.duration - 0.02, startOffset));
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const loopOn = cycleRange.enabled && cycleRange.end > cycleRange.start + 0.1;
      if (loopOn) {
        src.loop = true;
        src.loopStart = cycleRange.start;
        src.loopEnd = Math.min(buf.duration, cycleRange.end);
      } else {
        src.loop = false;
      }

      src.connect(gain);
      src.start(0, safeOffset);

      if (beatBufferRef.current && safeOffset < beatBufferRef.current.duration - 0.02) {
        const beatSrc = ctx.createBufferSource();
        beatSrc.buffer = beatBufferRef.current;
        if (loopOn) {
          beatSrc.loop = true;
          beatSrc.loopStart = Math.min(beatBufferRef.current.duration - 0.05, cycleRange.start);
          beatSrc.loopEnd = Math.min(beatBufferRef.current.duration, cycleRange.end);
        }
        beatSrc.connect(beatGain);
        beatSrc.start(0, safeOffset);
        beatSourceRef.current = beatSrc;
      }

      sourceNodeRef.current = src;
      playStartCtxTimeRef.current = ctx.currentTime;
      playStartOffsetRef.current = safeOffset;
      setIsPlaying(true);

      src.onended = () => {
        if (sourceNodeRef.current === src && !src.loop) {
          sourceNodeRef.current = null;
          setIsPlaying(false);
          setCurrentTime(0);
          if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
        }
      };

      const tick = () => {
        if (!sourceNodeRef.current || !audioCtxRef.current) return;
        const elapsed = audioCtxRef.current.currentTime - playStartCtxTimeRef.current;
        const rawPos = playStartOffsetRef.current + elapsed;
        if (cycleRange.enabled && cycleRange.end > cycleRange.start + 0.1) {
          const loopLen = cycleRange.end - cycleRange.start;
          const pos =
            rawPos >= cycleRange.start
              ? cycleRange.start + ((rawPos - cycleRange.start) % loopLen)
              : rawPos;
          setCurrentTime(pos);
        } else {
          setCurrentTime(Math.min(buf.duration, rawPos));
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [bypass, cycleRange.enabled, cycleRange.end, cycleRange.start, ensureAudioGraph, stopPlayback]
  );

  // Re-render TD-PSOLA processed buffer smoothly on note, bypass, or Main Voice pitch/formant changes
  useEffect(() => {
    const raw = rawBufferRef.current;
    if (!raw) return;

    if (renderTimerRef.current) window.clearTimeout(renderTimerRef.current);
    setIsProcessing(true);

    renderTimerRef.current = window.setTimeout(() => {
      try {
        processedBufferRef.current = renderProcessedBuffer(
          raw,
          notes,
          bypass,
          mainVoice.pitchShiftSt,
          mainVoice.formantShiftSt
        );
        if (sourceNodeRef.current && audioCtxRef.current) {
          const curPos =
            playStartOffsetRef.current + (audioCtxRef.current.currentTime - playStartCtxTimeRef.current);
          const pos = Math.min(raw.duration, Math.max(0, curPos));
          startPlayback(pos);
        }
      } finally {
        setIsProcessing(false);
      }
    }, 90);

    return () => {
      if (renderTimerRef.current) window.clearTimeout(renderTimerRef.current);
    };
  }, [notes, bypass, mainVoice.pitchShiftSt, mainVoice.formantShiftSt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-analyze pitches when user adjusts Reference (A4)
  const reAnalyzeBuffer = useCallback(
    (buffer: AudioBuffer, newRefA4: number) => {
      const { notes: detected, pitchCurve, waveformPeaks: peaks } = analyzeAudioBuffer(buffer, newRefA4);
      setWaveformPeaks(peaks);
      setContinuousCurve(pitchCurve);
      setNotes(detected);
      processedBufferRef.current = renderProcessedBuffer(
        buffer,
        detected,
        bypass,
        mainVoice.pitchShiftSt,
        mainVoice.formantShiftSt
      );
      return detected;
    },
    [bypass, mainVoice.formantShiftSt, mainVoice.pitchShiftSt]
  );

  const handleChangeRefA4 = useCallback(
    (hz: number) => {
      setRefA4(hz);
      if (rawBufferRef.current) {
        reAnalyzeBuffer(rawBufferRef.current, hz);
      }
    },
    [reAnalyzeBuffer]
  );

  const loadAudioBuffer = useCallback(
    (buffer: AudioBuffer, options: { bpm: number; scale?: ScaleConfig; customName: string | null; label: string }) => {
      stopPlayback();
      rawBufferRef.current = buffer;
      setDuration(buffer.duration);
      setBpm(options.bpm);
      setCustomFileName(options.customName);
      setCurrentTime(0);
      setCycleRange({
        start: Math.min(0.4, buffer.duration * 0.05),
        end: Math.min(buffer.duration, Math.max(2.0, buffer.duration * 0.55)),
        enabled: false,
      });
      setSelectedIds(new Set());
      setHistory([]);
      setFuture([]);
      setAiResult(null);
      setAiPreviewActive(false);

      const detected = reAnalyzeBuffer(buffer, refA4);
      const detectedKey = options.scale ?? detectKeyAndScale(detected).scale;
      setScale(detectedKey);
      setMacros(DEFAULT_MACROS);

      showToast(`Đã phân tích ${options.label} · ${detected.filter((n) => !n.isUnvoiced).length} nốt`);
    },
    [reAnalyzeBuffer, refA4, showToast, stopPlayback]
  );

  const loadDemoStem = useCallback(
    async (stemId: string) => {
      const meta = DEMO_STEMS.find((s) => s.id === stemId) ?? DEMO_STEMS[0];
      setIsProcessing(true);
      try {
        const buffer = await generateDemoVocalBuffer(stemId);
        setActiveStemId(stemId);
        loadAudioBuffer(buffer, {
          bpm: meta.bpm,
          scale: { root: meta.keyRoot, type: meta.scaleType },
          customName: null,
          label: meta.title,
        });
      } finally {
        setIsProcessing(false);
      }
    },
    [loadAudioBuffer]
  );

  useEffect(() => {
    void loadDemoStem(DEMO_STEMS[0].id);
    return () => stopPlayback();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleImportFile = useCallback(
    async (file: File) => {
      setIsProcessing(true);
      try {
        const arr = await file.arrayBuffer();
        const { ctx } = ensureAudioGraph();
        const decoded = await ctx.decodeAudioData(arr);
        loadAudioBuffer(decoded, { bpm, customName: file.name, label: file.name });
      } catch {
        showToast('Không thể giải mã file audio này. Hãy thử WAV, MP3 hoặc OGG.');
      } finally {
        setIsProcessing(false);
      }
    },
    [bpm, ensureAudioGraph, loadAudioBuffer, showToast]
  );

  const handleImportBeat = useCallback(
    async (file: File) => {
      try {
        const arr = await file.arrayBuffer();
        const { ctx } = ensureAudioGraph();
        const decoded = await ctx.decodeAudioData(arr);
        beatBufferRef.current = decoded;
        setBeatFileName(file.name);
        showToast(`Đã nạp beat nền: ${file.name}`);
      } catch {
        showToast('Không thể giải mã file beat. Hãy thử WAV hoặc MP3.');
      }
    },
    [ensureAudioGraph, showToast]
  );

  const handleClearBeat = useCallback(() => {
    if (beatSourceRef.current) {
      try {
        beatSourceRef.current.stop();
        beatSourceRef.current.disconnect();
      } catch {
        // already stopped
      }
      beatSourceRef.current = null;
    }
    beatBufferRef.current = null;
    setBeatFileName(null);
  }, []);

  const handleToggleRecord = useCallback(async () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    try {
      stopPlayback();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;

      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        setIsProcessing(true);
        try {
          const arr = await blob.arrayBuffer();
          const decoded = await ensureAudioGraph().ctx.decodeAudioData(arr);
          loadAudioBuffer(decoded, { bpm, customName: 'Bản thu Micro mới', label: 'bản thu micro' });
        } catch {
          showToast('Không thể xử lý bản thu micro.');
        } finally {
          setIsProcessing(false);
        }
      };

      mr.start();
      setIsRecording(true);
      showToast('Đang thu âm micro... Nhấn lại để dừng và phân tích.');
    } catch {
      showToast('Không truy cập được micro. Vui lòng cấp quyền trên trình duyệt.');
    }
  }, [bpm, ensureAudioGraph, isRecording, loadAudioBuffer, showToast, stopPlayback]);

  const handleUpdateNotes = useCallback(
    (nextNotes: VocalNote[], commitHistory: boolean) => {
      if (commitHistory) {
        setHistory((prev) => [...prev.slice(-39), notes]);
        setFuture([]);
      }
      setNotes(nextNotes);
    },
    [notes]
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [notes, ...f]);
    setNotes(prev);
  }, [history, notes]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, notes]);
    setNotes(next);
  }, [future, notes]);

  const handleSplitNote = useCallback(
    (noteId: string, splitTime: number) => {
      const target = notes.find((n) => n.id === noteId);
      if (!target) return;
      const result = splitVocalNote(target, splitTime);
      if (!result) {
        showToast('Điểm cắt quá sát biên nốt.');
        return;
      }
      const next = notes.flatMap((n) => (n.id === noteId ? [result[0], result[1]] : [n]));
      handleUpdateNotes(next, true);
      setSelectedIds(new Set([result[0].id, result[1].id]));
    },
    [handleUpdateNotes, notes, showToast]
  );

  const handleQuickSnapSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    handleUpdateNotes(
      notes.map((n) =>
        selectedIds.has(n.id) && !n.isUnvoiced
          ? { ...n, targetMidi: snapMidiToScale(n.originalMidi, scale) }
          : n
      ),
      true
    );
  }, [handleUpdateNotes, notes, scale, selectedIds]);

  const handleQuickFlattenSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    handleUpdateNotes(
      notes.map((n) =>
        selectedIds.has(n.id) && !n.isUnvoiced
          ? { ...n, driftFlatten: 0.9, vibratoScale: Math.min(n.vibratoScale, 0.25) }
          : n
      ),
      true
    );
  }, [handleUpdateNotes, notes, selectedIds]);

  const handleQuickFormantStep = useCallback(
    (delta: number) => {
      if (selectedIds.size === 0) return;
      handleUpdateNotes(
        notes.map((n) =>
          selectedIds.has(n.id) && !n.isUnvoiced
            ? { ...n, formantShift: Math.max(-12, Math.min(12, n.formantShift + delta)) }
            : n
        ),
        true
      );
    },
    [handleUpdateNotes, notes, selectedIds]
  );

  const handleResetSelectedNotes = useCallback(() => {
    if (selectedIds.size === 0) return;
    handleUpdateNotes(
      notes.map((n) =>
        selectedIds.has(n.id)
          ? {
              ...n,
              targetMidi: n.originalMidi,
              vibratoScale: 1,
              driftFlatten: 0,
              transitionMs: 65,
              formantShift: 0,
              gainDb: 0,
              sibilanceGainDb: 0,
            }
          : n
      ),
      true
    );
  }, [handleUpdateNotes, notes, selectedIds]);

  const handleUpdateSelectedNotes = useCallback(
    (patch: Partial<VocalNote>) => {
      if (selectedIds.size === 0) return;
      handleUpdateNotes(
        notes.map((n) => (selectedIds.has(n.id) && !n.isUnvoiced ? { ...n, ...patch } : n)),
        true
      );
    },
    [handleUpdateNotes, notes, selectedIds]
  );

  const handleMergeSelectedNotes = useCallback(() => {
    const toMerge = notes.filter((n) => selectedIds.has(n.id) && !n.isUnvoiced);
    if (toMerge.length < 2) {
      showToast('Hãy chọn ít nhất 2 nốt để gộp.');
      return;
    }
    const merged = mergeVocalNotes(toMerge);
    if (!merged) return;
    const mergeIdSet = new Set(toMerge.map((n) => n.id));
    const next = notes.filter((n) => !mergeIdSet.has(n.id));
    next.push(merged);
    next.sort((a, b) => a.startTime - b.startTime);
    handleUpdateNotes(next, true);
    setSelectedIds(new Set([merged.id]));
    showToast(`Đã gộp ${toMerge.length} nốt thành 1.`);
  }, [handleUpdateNotes, notes, selectedIds, showToast]);

  const handleApplyQuickTune = useCallback(
    (nextMacros: MacroTuningParams) => {
      setMacros(nextMacros);
      const effectiveScale: ScaleConfig = pitchMode === 'scale' ? scale : { root: scale.root, type: 'chromatic' };
      const targetIds = selectedIds.size > 0 ? selectedIds : undefined;
      handleUpdateNotes(computeMacroTargetNotes(notes, effectiveScale, nextMacros, targetIds), false);
    },
    [handleUpdateNotes, notes, pitchMode, scale, selectedIds]
  );

  const handleResetAllNotes = useCallback(() => {
    setMacros(DEFAULT_MACROS);
    handleUpdateNotes(
      notes.map((n) => ({
        ...n,
        targetMidi: n.originalMidi,
        vibratoScale: 1,
        driftFlatten: 0,
        transitionMs: 65,
        formantShift: 0,
        gainDb: 0,
        sibilanceGainDb: 0,
      })),
      true
    );
    showToast('Đã đưa toàn bộ nốt về cao độ gốc.');
  }, [handleUpdateNotes, notes, showToast]);

  const handleApplyAIResult = useCallback(
    (res: AITuningResult) => {
      const map = new Map(res.notes.map((n) => [n.id, n]));
      setScale({ root: res.detectedKeyRoot, type: res.detectedScaleType });
      setPitchMode('scale');
      setMacros(res.recommendedMacros);
      const updated = notes.map((n) => {
        const s = map.get(n.id);
        if (!s || n.isUnvoiced) return n;
        return {
          ...n,
          targetMidi: s.recommendedTargetMidi,
          vibratoScale: Math.max(0, Math.min(2, s.recommendedVibratoScale)),
          driftFlatten: Math.max(0, Math.min(1, s.recommendedDriftFlatten)),
          formantShift: Math.max(-12, Math.min(12, s.recommendedFormantShift)),
          transitionMs: res.recommendedMacros.transitionSpeedMs,
        };
      });
      handleUpdateNotes(updated, true);
      setAiPreviewActive(false);
      setActiveView('editor');
      showToast('Đã áp dụng đề xuất AI Tuning.');
    },
    [handleUpdateNotes, notes, showToast]
  );

  const handleExportWav = useCallback(() => {
    const raw = rawBufferRef.current;
    if (!raw) return;
    setIsExporting(true);
    try {
      const info = consumeNextExportVersion();
      const rendered = renderProcessedBuffer(
        raw,
        notes,
        false,
        mainVoice.pitchShiftSt,
        mainVoice.formantShiftSt,
        { volumePct: mainVoice.volumePct, pan: mainVoice.pan }
      );
      const wavBlob = encodeAudioBufferToWav(rendered);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      const baseName = customFileName ? customFileName.replace(/\.[^/.]+$/, '') : activeStemId;
      a.download = `LuaTuning-${info.tag}-${baseName}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      refreshNextExportTag();
      showToast(`Đã xuất LuaTuning-${info.tag}-${baseName}.wav`);
    } finally {
      setIsExporting(false);
    }
  }, [activeStemId, customFileName, mainVoice.formantShiftSt, mainVoice.pan, mainVoice.pitchShiftSt, mainVoice.volumePct, notes, refreshNextExportTag, showToast]);

  const handleSeek = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(duration, time));
      setCurrentTime(clamped);
      if (isPlaying) startPlayback(clamped);
    },
    [duration, isPlaying, startPlayback]
  );

  const handleDoubleClickPlayToggle = useCallback(
    (time: number) => {
      if (isPlaying) {
        stopPlayback();
      } else {
        const clamped = Math.max(0, Math.min(duration, time));
        setCurrentTime(clamped);
        startPlayback(clamped);
      }
    },
    [duration, isPlaying, startPlayback, stopPlayback]
  );

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) stopPlayback();
    else {
      const startPos = cycleRange.enabled
        ? Math.max(cycleRange.start, currentTime >= cycleRange.end - 0.05 ? cycleRange.start : currentTime)
        : currentTime >= duration - 0.05
          ? 0
          : currentTime;
      startPlayback(startPos);
    }
  }, [currentTime, cycleRange, duration, isPlaying, startPlayback, stopPlayback]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && activeView === 'editor') {
        e.preventDefault();
        setSelectedIds(new Set(notes.filter((n) => !n.isUnvoiced).map((n) => n.id)));
      } else if (activeView === 'editor') {
        const k = e.key.toLowerCase();
        if (k === 'v') setActiveTool('select');
        else if (k === 'p') setActiveTool('pitch');
        else if (k === 'r') setActiveTool('time');
        else if (k === 'm') setActiveTool('vibrato');
        else if (k === 't') setActiveTool('transition');
        else if (k === 's') setActiveTool('split');
        else if (k === 'f') setActiveTool('formant');
        else if (k === 'b') setActiveTool('sibilance');
        else if (k === 'l') setCycleRange((prev) => ({ ...prev, enabled: !prev.enabled }));
        else if (k === 'g') handleMergeSelectedNotes();
        else if (e.key === 'Escape') setSelectedIds(new Set());
        else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.size > 0) {
          e.preventDefault();
          handleResetSelectedNotes();
        } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && selectedIds.size > 0) {
          e.preventDefault();
          const step = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 0.1 : 1);
          handleUpdateNotes(
            notes.map((n) =>
              selectedIds.has(n.id) && !n.isUnvoiced
                ? { ...n, targetMidi: Math.max(36, Math.min(88, n.targetMidi + step)) }
                : n
            ),
            true
          );
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, handleMergeSelectedNotes, handleRedo, handleResetSelectedNotes, handleTogglePlay, handleUndo, handleUpdateNotes, notes, selectedIds]);

  return (
    <div
      className="h-screen w-screen flex flex-col bg-[#222225] text-[#F4F4F5] overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('audio/')) void handleImportFile(file);
      }}
    >
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        onExportWav={handleExportWav}
        isExporting={isExporting}
        hasAudio={Boolean(rawBufferRef.current)}
      />

      {activeView === 'editor' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <TransportBar
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            showBlobs={showBlobs}
            onToggleBlobs={() => setShowBlobs((p) => !p)}
            showCurve={showCurve}
            onToggleCurve={() => setShowCurve((p) => !p)}
            showNoteLabels={showNoteLabels}
            onToggleNoteLabels={() => setShowNoteLabels((p) => !p)}
            isPlaying={isPlaying}
            onTogglePlay={handleTogglePlay}
            onStop={() => {
              stopPlayback();
              setCurrentTime(cycleRange.enabled ? cycleRange.start : 0);
            }}
            onSkipStart={() => handleSeek(0)}
            onSkipEnd={() => handleSeek(Math.max(0, duration - 0.1))}
            isLooping={cycleRange.enabled}
            onToggleLoop={() => setCycleRange((prev) => ({ ...prev, enabled: !prev.enabled }))}
            bypass={bypass}
            onToggleBypass={() => setBypass((p) => !p)}
            volumePct={mainVoice.volumePct}
            onChangeVolume={(volumePct) => setMainVoice((mv) => ({ ...mv, volumePct }))}
            inspectorOpen={inspectorOpen}
            onToggleInspector={() => setInspectorOpen((p) => !p)}
            canUndo={history.length > 0}
            canRedo={future.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            activeStemId={activeStemId}
            onSelectStem={(id) => void loadDemoStem(id)}
            customFileName={customFileName}
            onImportFile={(file) => void handleImportFile(file)}
            onImportBeat={(file) => void handleImportBeat(file)}
            hasBeat={Boolean(beatFileName)}
            isRecording={isRecording}
            onToggleRecord={() => void handleToggleRecord()}
            isProcessing={isProcessing}
          />

          <div className="flex-1 min-h-0 flex">
            <PitchCanvas
              notes={notes}
              continuousCurve={continuousCurve}
              selectedIds={selectedIds}
              onSelectIds={setSelectedIds}
              onUpdateNotes={handleUpdateNotes}
              onSplitNote={handleSplitNote}
              activeTool={activeTool}
              scale={scale}
              pitchMode={pitchMode}
              showScaleColors={showScaleColors}
              snapToSemitones={snapToSemitones}
              doubleClickSnap={doubleClickSnap}
              showBlobs={showBlobs}
              showCurve={showCurve}
              showNoteLabels={showNoteLabels}
              timeDisplayMode={timeDisplayMode}
              beatsPerBar={beatsPerBar}
              gridDivision={gridDivision}
              snapCycle={snapCycle}
              cycleRange={cycleRange}
              onChangeCycleRange={setCycleRange}
              refA4={refA4}
              uiBrightness={uiBrightness}
              duration={duration}
              bpm={bpm}
              currentTime={currentTime}
              onSeek={handleSeek}
              waveformPeaks={waveformPeaks}
              aiPreviewNotes={aiPreviewActive && aiResult ? aiResult.notes : null}
              bypass={bypass}
              previewSound={previewSound}
              onQuickSnapSelected={handleQuickSnapSelected}
              onQuickFlattenSelected={handleQuickFlattenSelected}
              onQuickResetSelected={handleResetSelectedNotes}
              onQuickFormantStep={handleQuickFormantStep}
              onQuickMergeSelected={handleMergeSelectedNotes}
              isPlaying={isPlaying}
              onDoubleClickPlayToggle={handleDoubleClickPlayToggle}
            />

            {inspectorOpen && (
              <InspectorPanel
                notes={notes}
                selectedIds={selectedIds}
                onUpdateSelectedNotes={handleUpdateSelectedNotes}
                onMergeSelected={handleMergeSelectedNotes}
                onResetSelected={handleResetSelectedNotes}
                macros={macros}
                onApplyQuickTune={handleApplyQuickTune}
                onResetAllNotes={handleResetAllNotes}
                timeDisplayMode={timeDisplayMode}
                onChangeTimeDisplay={setTimeDisplayMode}
                beatsPerBar={beatsPerBar}
                onChangeBeatsPerBar={setBeatsPerBar}
                bpm={bpm}
                onChangeBpm={setBpm}
                gridDivision={gridDivision}
                onChangeGridDivision={setGridDivision}
                snapCycle={snapCycle}
                onToggleSnapCycle={() => setSnapCycle((p) => !p)}
                pitchMode={pitchMode}
                onChangePitchMode={setPitchMode}
                refA4={refA4}
                onChangeRefA4={handleChangeRefA4}
                scale={scale}
                onChangeScale={setScale}
                showScaleColors={showScaleColors}
                onToggleShowScaleColors={() => setShowScaleColors((p) => !p)}
                snapToSemitones={snapToSemitones}
                onToggleSnapToSemitones={() => setSnapToSemitones((p) => !p)}
                doubleClickSnap={doubleClickSnap}
                onChangeDoubleClickSnap={setDoubleClickSnap}
                mainVoice={mainVoice}
                onChangeMainVoice={setMainVoice}
                beatFileName={beatFileName}
                beatVolumePct={beatVolumePct}
                onChangeBeatVolume={setBeatVolumePct}
                onClearBeat={handleClearBeat}
                uiBrightness={uiBrightness}
                onChangeUiBrightness={setUiBrightness}
                previewSound={previewSound}
                onTogglePreviewSound={() => setPreviewSound((p) => !p)}
                nextExportTag={nextExportTag}
              />
            )}
          </div>
        </div>
      )}

      {activeView === 'ai' && (
        <AITuningView
          notes={notes}
          scale={scale}
          bpm={bpm}
          aiResult={aiResult}
          onResultChange={setAiResult}
          onPreviewOnGrid={() => {
            setAiPreviewActive(true);
            setActiveView('editor');
          }}
          onApplyAll={handleApplyAIResult}
        />
      )}

      {activeView === 'ara' && (
        <CubaseAraView
          scale={scale}
          macros={macros}
          bpm={bpm}
          nextExportTag={nextExportTag}
          onExportVersionConsumed={(tag) => {
            refreshNextExportTag();
            showToast(`Đã tải gói nguồn LuaTuning-VST3-ARA2-${tag}.zip`);
          }}
        />
      )}

      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-[#18181B]/85 backdrop-blur-sm border-2 border-dashed border-purple-400 flex items-center justify-center pointer-events-none">
          <div className="text-center space-y-1">
            <div className="text-[18px] font-semibold text-white">
              Thả file âm thanh vocal vào đây
            </div>
            <div className="text-[13px] text-zinc-400">
              Hỗ trợ WAV, MP3, FLAC, OGG — phân tích tự động bằng YIN Hybrid Engine
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-20 z-40 px-4 py-2 rounded-md bg-[#18181B] border border-white/15 shadow-xl text-[12px] font-medium text-zinc-100 pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}
