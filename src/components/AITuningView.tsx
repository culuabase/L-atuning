import React, { useState } from 'react';
import { AlertCircle, ArrowRight, Check, Eye, Loader2, Sparkles } from 'lucide-react';
import { NOTE_NAMES, SCALE_LABELS, midiToNoteName } from '../audio/musicTheory';
import { AITuningResult, ScaleConfig, VocalNote } from '../types/vocal';

interface AITuningViewProps {
  notes: VocalNote[];
  scale: ScaleConfig;
  bpm: number;
  aiResult: AITuningResult | null;
  onResultChange: (res: AITuningResult | null) => void;
  onPreviewOnGrid: (res: AITuningResult) => void;
  onApplyAll: (res: AITuningResult) => void;
}

const STYLES = [
  'Pop thương mại hiện đại',
  'Ballad cảm xúc (giữ tự nhiên)',
  'R&B / Neo-Soul mượt mà',
  'Hip-Hop / Melodic Trap (Hard Tune)',
  'Indie / Acoustic mộc',
];

export const AITuningView: React.FC<AITuningViewProps> = ({
  notes,
  scale,
  bpm,
  aiResult,
  onResultChange,
  onPreviewOnGrid,
  onApplyAll,
}) => {
  const [style, setStyle] = useState(STYLES[0]);
  const [instructions, setInstructions] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appliedFlash, setAppliedFlash] = useState(false);

  const pitchedNotes = notes.filter((n) => !n.isUnvoiced);
  const avgErrorCents =
    pitchedNotes.length > 0
      ? Math.round(
          pitchedNotes.reduce(
            (sum, n) => sum + Math.abs((n.originalMidi - Math.round(n.originalMidi)) * 100),
            0
          ) / pitchedNotes.length
        )
      : 0;

  const runAnalysis = async () => {
    setIsLoading(true);
    setError(null);
    setAppliedFlash(false);

    try {
      const response = await fetch('/api/ai-tune', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notes: pitchedNotes.map((n) => ({
            id: n.id,
            startTime: n.startTime,
            endTime: n.endTime,
            originalMidi: n.originalMidi,
            targetMidi: n.targetMidi,
            vibratoDepthCents: n.vibratoDepthCents,
            isUnvoiced: n.isUnvoiced,
          })),
          currentScale: scale,
          bpm,
          style,
          producerInstructions: instructions.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Không thể phân tích AI lúc này.');
      }

      onResultChange(data as AITuningResult);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Lỗi kết nối tới máy chủ AI.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleApply = () => {
    if (!aiResult) return;
    onApplyAll(aiResult);
    setAppliedFlash(true);
    setTimeout(() => setAppliedFlash(false), 2600);
  };

  const suggMap = new Map(aiResult?.notes.map((n) => [n.id, n]) ?? []);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#0E1014]">
      <div className="max-w-[1320px] mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left column: Summary + Note-by-note diff table */}
        <div className="lg:col-span-8 space-y-6">
          <div>
            <h1 className="text-[24px] font-bold tracking-tight text-[#F1F4F9]">
              AI Vocal Tuning
            </h1>
            <p className="text-[14px] text-[#98A2B3] mt-1.5 max-w-2xl leading-relaxed">
              Phân tích đường cong cao độ, độ rung và cụm câu hát từ Audio Engine để đề xuất chỉnh tông tự nhiên như một producer phòng thu thực thụ.
            </p>
          </div>

          {/* Quick plain-text session metrics (zero pills, tabular numerals) */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 border-y border-white/[0.08] text-[13px] font-mono-num">
            <div>
              <span className="text-[#667085] font-sans mr-2">Tổng số nốt:</span>
              <span className="text-[#F1F4F9]">{pitchedNotes.length}</span>
            </div>
            <div>
              <span className="text-[#667085] font-sans mr-2">Độ lệch trung bình gốc:</span>
              <span className={avgErrorCents > 22 ? 'text-orange-400' : 'text-[#F1F4F9]'}>
                ±{avgErrorCents} cents
              </span>
            </div>
            <div>
              <span className="text-[#667085] font-sans mr-2">Tông hiện tại:</span>
              <span className="text-[#F1F4F9]">
                {NOTE_NAMES[scale.root]} {SCALE_LABELS[scale.type]}
              </span>
            </div>
            <div>
              <span className="text-[#667085] font-sans mr-2">Nhịp:</span>
              <span className="text-[#F1F4F9]">{bpm} BPM</span>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-3 p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-[13px] text-red-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {aiResult && (
            <div className="p-5 rounded-lg bg-[#14171D] border border-white/[0.08] space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-[12px] text-teal-400 font-medium">
                    {aiResult.styleTag} · {aiResult.confidence}
                  </div>
                  <h2 className="text-[16px] font-semibold text-[#F1F4F9]">
                    Đề xuất giọng: {NOTE_NAMES[((aiResult.detectedKeyRoot % 12) + 12) % 12]}{' '}
                    {SCALE_LABELS[aiResult.detectedScaleType] ?? aiResult.detectedScaleType}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onPreviewOnGrid(aiResult)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium bg-[#1D222B] hover:bg-[#262C37] text-[#E4E7EC] border border-white/[0.08] cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Xem trước trên lưới</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleApply}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-[12px] font-semibold bg-orange-500 hover:bg-orange-400 text-[#11141A] cursor-pointer whitespace-nowrap"
                  >
                    {appliedFlash ? <Check className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                    <span>{appliedFlash ? 'Đã áp dụng' : 'Áp dụng toàn bộ'}</span>
                  </button>
                </div>
              </div>

              <p className="text-[13px] text-[#CBD5E1] leading-relaxed">
                {aiResult.overallSummary}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-3 border-t border-white/[0.06] text-[12px]">
                <div>
                  <div className="text-[#667085]">Kéo tông</div>
                  <div className="font-mono-num text-[#F1F4F9] mt-0.5">
                    {Math.round(aiResult.recommendedMacros.correctionAmount)}%
                  </div>
                </div>
                <div>
                  <div className="text-[#667085]">Mượt Drift</div>
                  <div className="font-mono-num text-[#F1F4F9] mt-0.5">
                    {Math.round(aiResult.recommendedMacros.driftSmooth)}%
                  </div>
                </div>
                <div>
                  <div className="text-[#667085]">Chuyển nốt</div>
                  <div className="font-mono-num text-[#F1F4F9] mt-0.5">
                    {Math.round(aiResult.recommendedMacros.transitionSpeedMs)} ms
                  </div>
                </div>
                <div>
                  <div className="text-[#667085]">Giữ Vibrato</div>
                  <div className="font-mono-num text-[#F1F4F9] mt-0.5">
                    {Math.round(aiResult.recommendedMacros.vibratoKeep)}%
                  </div>
                </div>
                <div>
                  <div className="text-[#667085]">Humanize</div>
                  <div className="font-mono-num text-[#F1F4F9] mt-0.5">
                    {Math.round(aiResult.recommendedMacros.humanize)}%
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Note-by-note Table */}
          <div className="rounded-lg bg-[#14171D] border border-white/[0.08] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
              <h3 className="text-[13px] font-semibold text-[#E4E7EC]">
                Bảng phân tích chi tiết từng nốt
              </h3>
              <span className="text-[11px] text-[#667085] font-mono-num">
                {pitchedNotes.length} nốt hữu thanh
              </span>
            </div>

            {pitchedNotes.length === 0 ? (
              <div className="p-10 text-center text-[13px] text-[#667085]">
                Chưa có bản thu vocal nào. Hãy quay lại tab Chỉnh sửa để chọn bản mẫu hoặc nhập file audio.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="bg-[#101318] text-[#667085] border-b border-white/[0.06]">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Thời điểm</th>
                      <th className="py-2.5 px-3 font-medium">Nốt gốc</th>
                      <th className="py-2.5 px-3 font-medium text-right">Lệch gốc</th>
                      <th className="py-2.5 px-3 font-medium text-right">Vibrato</th>
                      <th className="py-2.5 px-3 font-medium">Mục tiêu AI</th>
                      <th className="py-2.5 px-4 font-medium">Nhận xét xử lý</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {pitchedNotes.map((n) => {
                      const origCents = Math.round((n.originalMidi - Math.round(n.originalMidi)) * 100);
                      const sugg = suggMap.get(n.id);
                      return (
                        <tr key={n.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-2.5 px-4 font-mono-num text-[#98A2B3] whitespace-nowrap">
                            {n.startTime.toFixed(2)}s – {n.endTime.toFixed(2)}s
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[#F1F4F9] font-medium whitespace-nowrap">
                            {midiToNoteName(n.originalMidi)}
                          </td>
                          <td
                            className={`py-2.5 px-3 font-mono-num text-right whitespace-nowrap ${
                              Math.abs(origCents) > 25 ? 'text-orange-400' : 'text-[#98A2B3]'
                            }`}
                          >
                            {origCents > 0 ? `+${origCents}` : origCents}c
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-right text-[#98A2B3] whitespace-nowrap">
                            {n.vibratoDepthCents}c
                          </td>
                          <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                            {sugg ? (
                              <span className="text-teal-400 font-medium">
                                {midiToNoteName(sugg.recommendedTargetMidi)}{' '}
                                {(() => {
                                  const sc = Math.round(
                                    (sugg.recommendedTargetMidi - Math.round(sugg.recommendedTargetMidi)) * 100
                                  );
                                  return sc !== 0 ? `${sc > 0 ? '+' : ''}${sc}c` : '0c';
                                })()}
                              </span>
                            ) : (
                              <span className="text-[#475467]">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-[#CBD5E1]">
                            {sugg ? sugg.reason : 'Chưa phân tích AI'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right column: Producer AI Controls */}
        <div className="lg:col-span-4 space-y-6">
          <div className="p-5 rounded-lg bg-[#14171D] border border-white/[0.08] space-y-5">
            <h2 className="text-[14px] font-semibold text-[#F1F4F9]">
              Thiết lập định hướng mix vocal
            </h2>

            <div className="space-y-2">
              <label className="block text-[12px] text-[#98A2B3]">Phong cách xử lý</label>
              <div className="space-y-1.5">
                {STYLES.map((item) => {
                  const active = style === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setStyle(item)}
                      className={`w-full text-left px-3 py-2 rounded-md text-[13px] transition-colors cursor-pointer border ${
                        active
                          ? 'bg-orange-500/15 border-orange-500/50 text-orange-200 font-medium'
                          : 'bg-[#0E1014] border-white/[0.06] text-[#98A2B3] hover:text-white hover:bg-[#191D25]'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="producer-notes" className="block text-[12px] text-[#98A2B3]">
                Ghi chú riêng cho producer AI (tùy chọn)
              </label>
              <textarea
                id="producer-notes"
                rows={4}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Ví dụ: Giữ nguyên cảm xúc luyến ở đầu câu, khóa chặt nốt ngân cuối điệp khúc, tránh cảm giác robot."
                className="w-full px-3 py-2.5 text-[13px] bg-[#0E1014] border border-white/[0.08] rounded-md text-[#F1F4F9] placeholder:text-[#475467] focus:outline-none focus:border-orange-500/60 resize-none"
              />
            </div>

            <button
              type="button"
              onClick={runAnalysis}
              disabled={isLoading || pitchedNotes.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-[13px] font-semibold bg-orange-500 hover:bg-orange-400 disabled:opacity-45 disabled:cursor-not-allowed text-[#11141A] transition-colors cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang phân tích cao độ...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Phân tích AI Tuning</span>
                </>
              )}
            </button>

            <p className="text-[11px] text-[#667085] leading-relaxed">
              Dữ liệu gửi đi chỉ gồm thông số nốt (cao độ, thời lượng, độ rung) đã tách từ Audio Engine, không tải lên file âm thanh thô nên phản hồi nhanh và bảo mật.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
