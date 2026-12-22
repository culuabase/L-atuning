import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analyzeAudioBuffer, splitVocalNote } from './audio/pitchDetector';
import {
  NOTE_NAMES,
  SCALE_LABELS,
  TUNING_PRESETS,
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
import {
  consumeNextExportVersion,
  peekVersionInfo,
} from './config/version';
import {
  AITuningResult,
  AppView,
  EditorTool,
  MacroTuningParams,
  ScaleConfig,
  SnapMode,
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
  const [snapMode, setSnapMode] = useState<SnapMode>('scale');
  const [scale, setScale] = useState<ScaleConfig>({ root: 0, type: 'major' });
  const [macros, setMacros] = useState<MacroTuningParams>(DEFAULT_MACROS);

  const [nextExportTag, setNextExportTag] = useState<string>(() => peekVersionInfo().tag);

  const [activeStemId, setActiveStemId] = useState<string>(DEMO_STEMS[0].id);
  const [customFileName, setCustomFileName] = useState<string | null>(null);
  const [bpm, setBpm] = useState<number>(DEMO_STEMS[0].bpm);
  const [duration, setDuration] = useState<number>(DEMO_STEMS[0].durationSec);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);

  const [notes, setNotes] = useState<VocalNote[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<VocalNote[][]>([]);
  const [future, setFuture] = useState<VocalNote[][]>([]);

  const [bypass, setBypass] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [aiResult, setAiResult] = useState<AITuningResult | null>(null);
  const [aiPreviewActive, setAiPreviewActive] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const rawBufferRef = useRef<AudioBuffer | null>(null);
  const processedBufferRef = useRef<AudioBuffer | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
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

  const getAudioCtx = useCallback(() => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioContext();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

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

      const ctx = getAudioCtx();
      const safeOffset = Math.max(0, Math.min(buf.duration - 0.02, startOffset));
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = isLooping;
      src.connect(ctx.destination);
      src.start(0, safeOffset);

      sourceNodeRef.current = src;
      playStartCtxTimeRef.current = ctx.currentTime;
      playStartOffsetRef.current = safeOffset;
      setIsPlaying(true);

      src.onended = () => {
        if (sourceNodeRef.current === src && !isLooping) {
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
        const pos = playStartOffsetRef.current + elapsed;
        if (isLooping && buf.duration > 0) {
          setCurrentTime(pos % buf.duration);
        } else {
          setCurrentTime(Math.min(buf.duration, pos));
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [bypass, getAudioCtx, isLooping, stopPlayback]
  );

  useEffect(() => {
    const raw = rawBufferRef.current;
    if (!raw) return;

    if (renderTimerRef.current) window.clearTimeout(renderTimerRef.current);
    setIsProcessing(true);

    renderTimerRef.current = window.setTimeout(() => {
      try {
        processedBufferRef.current = renderProcessedBuffer(raw, notes, bypass);
        if (sourceNodeRef.current && audioCtxRef.current) {
          const curPos =
            playStartOffsetRef.current + (audioCtxRef.current.currentTime - playStartCtxTimeRef.current);
          const pos = raw.duration > 0 && isLooping ? curPos % raw.duration : Math.min(raw.duration, curPos);
          startPlayback(pos);
        }
      } finally {
        setIsProcessing(false);
      }
    }, 95);

    return () => {
      if (renderTimerRef.current) window.clearTimeout(renderTimerRef.current);
    };
  }, [notes, bypass]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadAudioBuffer = useCallback(
    (buffer: AudioBuffer, options: { bpm: number; scale?: ScaleConfig; customName: string | null; label: string }) => {
      stopPlayback();
      rawBufferRef.current = buffer;
      setDuration(buffer.duration);
      setBpm(options.bpm);
      setCustomFileName(options.customName);
      setCurrentTime(0);
      setSelectedIds(new Set());
      setHistory([]);
      setFuture([]);
      setAiResult(null);
      setAiPreviewActive(false);

      const { notes: detected, waveformPeaks: peaks } = analyzeAudioBuffer(buffer);
      setWaveformPeaks(peaks);
      setNotes(detected);

      const detectedKey = options.scale ?? detectKeyAndScale(detected).scale;
      setScale(detectedKey);
      setMacros(DEFAULT_MACROS);
      processedBufferRef.current = renderProcessedBuffer(buffer, detected, false);

      showToast(`Đã phân tích ${options.label} · ${detected.filter((n) => !n.isUnvoiced).length} nốt hữu thanh`);
    },
    [showToast, stopPlayback]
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
    return () => {
      stopPlayback();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleImportFile = useCallback(
    async (file: File) => {
      setIsProcessing(true);
      try {
        const arr = await file.arrayBuffer();
        const ctx = getAudioCtx();
        const decoded = await ctx.decodeAudioData(arr);
        loadAudioBuffer(decoded, {
          bpm,
          customName: file.name,
          label: file.name,
        });
      } catch {
        showToast('Không thể giải mã file audio này. Hãy thử WAV, MP3 hoặc OGG.');
      } finally {
        setIsProcessing(false);
      }
    },
    [bpm, getAudioCtx, loadAudioBuffer, showToast]
  );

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
          const decoded = await getAudioCtx().decodeAudioData(arr);
          loadAudioBuffer(decoded, {
            bpm,
            customName: 'Bản thu Micro mới',
            label: 'bản thu micro',
          });
        } catch {
          showToast('Không thể xử lý bản thu micro.');
        } finally {
          setIsProcessing(false);
        }
      };

      mr.start();
      setIsRecording(true);
      showToast('Đang thu âm micro... Nhấn Dừng để phân tích cao độ.');
    } catch {
      showToast('Không truy cập được micro. Vui lòng cấp quyền trên trình duyệt.');
    }
  }, [bpm, getAudioCtx, isRecording, loadAudioBuffer, showToast, stopPlayback]);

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
      showToast('Đã tách đôi khối nốt.');
    },
    [handleUpdateNotes, notes, showToast]
  );

  const handleAutoDetectKey = useCallback(() => {
    const { scale: detected, confidence } = detectKeyAndScale(notes);
    setScale(detected);
    showToast(
      `Đã dò tông: ${NOTE_NAMES[detected.root]} ${SCALE_LABELS[detected.type]} (${Math.round(confidence * 100)}%)`
    );
  }, [notes, showToast]);

  const handleChangeMacros = useCallback(
    (nextMacros: MacroTuningParams, applyNow: boolean) => {
      setMacros(nextMacros);
      if (applyNow) {
        const updated = computeMacroTargetNotes(
          notes,
          scale,
          nextMacros,
          selectedIds.size > 0 ? selectedIds : undefined
        );
        handleUpdateNotes(updated, true);
      }
    },
    [handleUpdateNotes, notes, scale, selectedIds]
  );

  const handleApplyPreset = useCallback(
    (presetId: string) => {
      const preset = TUNING_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      setMacros(preset.macros);
      const updated = computeMacroTargetNotes(notes, scale, preset.macros);
      handleUpdateNotes(updated, true);
      setAiPreviewActive(false);
      showToast(`Đã áp dụng mẫu: ${preset.name}`);
    },
    [handleUpdateNotes, notes, scale, showToast]
  );

  const handleUpdateSelectedNotes = useCallback(
    (patch: Partial<VocalNote>) => {
      if (selectedIds.size === 0) return;
      const updated = notes.map((n) => (selectedIds.has(n.id) ? { ...n, ...patch } : n));
      handleUpdateNotes(updated, true);
    },
    [handleUpdateNotes, notes, selectedIds]
  );

  const handleQuickSnapSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const updated = notes.map((n) =>
      selectedIds.has(n.id) && !n.isUnvoiced
        ? { ...n, targetMidi: snapMidiToScale(n.originalMidi, scale) }
        : n
    );
    handleUpdateNotes(updated, true);
    showToast('Đã khóa cao độ các nốt đang chọn vào Scale.');
  }, [handleUpdateNotes, notes, scale, selectedIds, showToast]);

  const handleQuickFlattenSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const updated = notes.map((n) =>
      selectedIds.has(n.id) && !n.isUnvoiced
        ? { ...n, driftFlatten: 0.85, vibratoScale: Math.min(n.vibratoScale, 0.35) }
        : n
    );
    handleUpdateNotes(updated, true);
    showToast('Đã làm phẳng drift & rung cho các nốt đang chọn.');
  }, [handleUpdateNotes, notes, selectedIds, showToast]);

  const handleQuickFormantStep = useCallback(
    (delta: number) => {
      if (selectedIds.size === 0) return;
      const updated = notes.map((n) =>
        selectedIds.has(n.id) && !n.isUnvoiced
          ? { ...n, formantShift: Math.max(-12, Math.min(12, n.formantShift + delta)) }
          : n
      );
      handleUpdateNotes(updated, true);
    },
    [handleUpdateNotes, notes, selectedIds]
  );

  const handleResetSelectedNotes = useCallback(() => {
    if (selectedIds.size === 0) return;
    const updated = notes.map((n) =>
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
    );
    handleUpdateNotes(updated, true);
    showToast('Đã khôi phục nốt về nguyên bản.');
  }, [handleUpdateNotes, notes, selectedIds, showToast]);

  const handleApplyAIResult = useCallback(
    (res: AITuningResult) => {
      const map = new Map(res.notes.map((n) => [n.id, n]));
      setScale({ root: res.detectedKeyRoot, type: res.detectedScaleType });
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
      showToast('Đã áp dụng cấu hình AI Tuning vào lưới vocal.');
    },
    [handleUpdateNotes, notes, showToast]
  );

  // Auto-increment build tag on every WAV export
  const handleExportWav = useCallback(() => {
    const raw = rawBufferRef.current;
    if (!raw) return;
    setIsExporting(true);
    try {
      const info = consumeNextExportVersion();
      const rendered = renderProcessedBuffer(raw, notes, false);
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
  }, [activeStemId, customFileName, notes, refreshNextExportTag, showToast]);

  const handleSeek = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(duration, time));
      setCurrentTime(clamped);
      if (isPlaying) startPlayback(clamped);
    },
    [duration, isPlaying, startPlayback]
  );

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) stopPlayback();
    else startPlayback(currentTime >= duration - 0.05 ? 0 : currentTime);
  }, [currentTime, duration, isPlaying, startPlayback, stopPlayback]);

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
      } else if (activeView === 'editor') {
        const k = e.key.toLowerCase();
        if (k === 'v') setActiveTool('select');
        else if (k === 'p') setActiveTool('pitch');
        else if (k === 'm') setActiveTool('vibrato');
        else if (k === 't') setActiveTool('transition');
        else if (k === 's') setActiveTool('split');
        else if (k === 'f') setActiveTool('formant');
        else if (k === 'b') setActiveTool('sibilance');
        else if (k === 'l') setIsLooping((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, handleRedo, handleTogglePlay, handleUndo]);

  const selectedNotes = useMemo(
    () => notes.filter((n) => selectedIds.has(n.id)),
    [notes, selectedIds]
  );

  return (
    <div
      className="h-screen w-screen flex flex-col bg-[#0D0F13] text-[#E8ECF2] overflow-hidden"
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
        if (file && file.type.startsWith('audio/')) {
          void handleImportFile(file);
        }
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
            snapMode={snapMode}
            onChangeSnap={setSnapMode}
            isPlaying={isPlaying}
            onTogglePlay={handleTogglePlay}
            onStop={() => {
              stopPlayback();
              setCurrentTime(0);
            }}
            isLooping={isLooping}
            onToggleLoop={() => setIsLooping((p) => !p)}
            bypass={bypass}
            onToggleBypass={() => setBypass((p) => !p)}
            currentTime={currentTime}
            duration={duration}
            bpm={bpm}
            onChangeBpm={setBpm}
            canUndo={history.length > 0}
            canRedo={future.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            activeStemId={activeStemId}
            onSelectStem={(id) => void loadDemoStem(id)}
            customFileName={customFileName}
            onImportFile={(file) => void handleImportFile(file)}
            isRecording={isRecording}
            onToggleRecord={() => void handleToggleRecord()}
            isProcessing={isProcessing}
          />

          <div className="flex-1 min-h-0 flex">
            <PitchCanvas
              notes={notes}
              selectedIds={selectedIds}
              onSelectIds={setSelectedIds}
              onUpdateNotes={handleUpdateNotes}
              onSplitNote={handleSplitNote}
              activeTool={activeTool}
              onSelectTool={setActiveTool}
              snapMode={snapMode}
              scale={scale}
              duration={duration}
              bpm={bpm}
              currentTime={currentTime}
              onSeek={handleSeek}
              waveformPeaks={waveformPeaks}
              aiPreviewNotes={aiPreviewActive && aiResult ? aiResult.notes : null}
              bypass={bypass}
              onQuickSnapSelected={handleQuickSnapSelected}
              onQuickFlattenSelected={handleQuickFlattenSelected}
              onQuickResetSelected={handleResetSelectedNotes}
              onQuickFormantStep={handleQuickFormantStep}
            />

            <InspectorPanel
              scale={scale}
              onChangeScale={setScale}
              onAutoDetectKey={handleAutoDetectKey}
              macros={macros}
              onChangeMacros={handleChangeMacros}
              onApplyPreset={handleApplyPreset}
              selectedNotes={selectedNotes}
              onUpdateSelectedNotes={handleUpdateSelectedNotes}
              onResetSelectedNotes={handleResetSelectedNotes}
              onOpenAIView={() => setActiveView('ai')}
              nextExportTag={nextExportTag}
            />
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
        <div className="fixed inset-0 z-50 bg-[#0D0F13]/85 backdrop-blur-sm border-2 border-dashed border-orange-500 flex items-center justify-center pointer-events-none">
          <div className="text-center space-y-1">
            <div className="text-[18px] font-semibold text-orange-400">
              Thả file âm thanh vocal vào đây
            </div>
            <div className="text-[13px] text-[#98A2B3]">
              Hỗ trợ WAV, MP3, FLAC, OGG — phân tích tự động bằng YIN Engine
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-16 z-40 px-4 py-2 rounded-md bg-[#1B2029] border border-white/15 shadow-xl text-[12px] font-medium text-[#F1F4F9] pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}
