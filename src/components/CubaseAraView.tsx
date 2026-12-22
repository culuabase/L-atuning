import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import {
  downloadCubaseVST3Zip,
  generateCubaseVST3ProjectFiles,
} from '../data/vstTemplates';
import { MacroTuningParams, ScaleConfig } from '../types/vocal';
import { consumeNextExportVersion } from '../config/version';

interface CubaseAraViewProps {
  scale: ScaleConfig;
  macros: MacroTuningParams;
  bpm: number;
  nextExportTag: string;
  onExportVersionConsumed: (tag: string) => void;
}

interface EngineStage {
  id: string;
  label: string;
  subtitle: string;
  role: string;
  details: string[];
}

const ENGINE_STAGES: EngineStage[] = [
  {
    id: 'host',
    label: 'Cubase DAW Host',
    subtitle: 'VST3 + ARA 2.x',
    role: 'Đồng bộ timeline, nhịp, vùng Audio Event và Undo/Redo gốc.',
    details: [
      'Đăng ký extension bằng ARA_EXTENDS_VST3 và JucePlugin_Enable_ARA=1.',
      'Cho phép gắn trực tiếp vào từng Audio Event trong Cubase (Audio → Extensions → LửaTuning).',
      'Lưu toàn bộ dữ liệu nốt chỉnh sửa vào thẳng file dự án .cpr.',
    ],
  },
  {
    id: 'reader',
    label: 'Zero-Copy AudioReader',
    subtitle: 'ARA AudioSource',
    role: 'Đọc tức thì toàn bộ buffer PCM mà không cần phát qua thời gian thực.',
    details: [
      'Sử dụng ARAAudioSourceReader truy xuất mẫu audio tốc độ cao.',
      'Tự động phát hiện khi người dùng cắt/dời event trong Cubase.',
      'Không phát sinh độ trễ ghi chép (transfer pass) như plugin kiểu cũ.',
    ],
  },
  {
    id: 'detector',
    label: 'YIN Hybrid Analyzer',
    subtitle: 'F0 + Sibilance',
    role: 'Phát hiện cao độ dưới 1 cent và tách riêng âm gió/hơi thở.',
    details: [
      'Tính hàm sai phân chuẩn hóa tích lũy (CMND) kèm nội suy parabol.',
      'Phân loại tự động đoạn vô thanh (ZCR cao) để bảo vệ phụ âm s, sh, t, k.',
      'Tạo cấu trúc VocalNoteEvent nhẹ cho giao diện 60–120fps.',
    ],
  },
  {
    id: 'psola',
    label: 'Dual-Path PSOLA Engine',
    subtitle: 'Formant Lock',
    role: 'Dịch cao độ độc lập với thời gian, giữ tự nhiên màu giọng.',
    details: [
      'Đường hữu thanh: Cửa sổ Hann chồng lấp hai pha (phase-coherent overlap-add).',
      'Đường vô thanh: Bypass âm gió giữ độ trong trẻo, kiểm soát gain riêng.',
      'Bù độ nghiêng phổ formant để giọng không bị méo (chipmunk/giant).',
    ],
  },
  {
    id: 'output',
    label: 'Lock-Free Render Output',
    subtitle: 'Realtime & Bounce',
    role: 'Xuất âm thanh trực tiếp ra kênh mix của Cubase an toàn đa luồng.',
    details: [
      'Không cấp phát bộ nhớ động (malloc/new) trong luồng xử lý âm thanh.',
      'Tự động chuyển giữa chế độ ARA 2 (biên tập sâu) và VST3 Insert (thu trực tiếp).',
      'Tích hợp bộ giới hạn mềm chống clip đỉnh.',
    ],
  },
];

export const CubaseAraView: React.FC<CubaseAraViewProps> = ({
  scale,
  macros,
  bpm,
  nextExportTag,
  onExportVersionConsumed,
}) => {
  const files = useMemo(
    () => generateCubaseVST3ProjectFiles(scale, macros, bpm, nextExportTag),
    [scale, macros, bpm, nextExportTag]
  );
  const [activeStageId, setActiveStageId] = useState<string>('host');
  const [activeFilePath, setActiveFilePath] = useState<string>(files[0].path);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const activeStage = ENGINE_STAGES.find((s) => s.id === activeStageId) ?? ENGINE_STAGES[0];
  const activeFile = files.find((f) => f.path === activeFilePath) ?? files[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const info = consumeNextExportVersion();
      await downloadCubaseVST3Zip(scale, macros, bpm, info.tag);
      onExportVersionConsumed(info.tag);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#0D0F13]">
      <div className="max-w-[1320px] mx-auto px-6 py-8 space-y-8">
        {/* Header & Primary Download */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-[24px] font-bold tracking-tight text-[#F1F4F9]">
              LửaTuning VST3 & Tích hợp Cubase ARA 2
            </h1>
            <p className="text-[14px] text-[#98A2B3] leading-relaxed">
              Xuất trọn bộ mã nguồn C++20 / JUCE 8 / ARA 2 SDK kèm workflow GitHub Actions tự tăng phiên bản và tự biên dịch <code className="font-mono-num text-[#CBD5E1]">LuaTuning.vst3</code> cho Windows và macOS. Phiên bản xuất kế tiếp: <span className="font-mono-num text-orange-400">{nextExportTag}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-[13px] font-semibold bg-orange-500 hover:bg-orange-400 text-[#11141A] transition-colors shrink-0 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{downloading ? 'Đang đóng gói...' : `Tải VST3 + ARA 2 (${nextExportTag})`}</span>
          </button>
        </div>

        {/* Interactive Signal Flow Diagram */}
        <section className="p-6 rounded-lg bg-[#14171D] border border-white/[0.08] space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#F1F4F9]">
              Sơ đồ luồng tín hiệu Audio Engine mới
            </h2>
            <span className="text-[12px] text-[#667085]">
              Nhấn từng khối để xem thông số kỹ thuật
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {ENGINE_STAGES.map((stage, idx) => {
              const active = stage.id === activeStageId;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setActiveStageId(stage.id)}
                  className={`relative text-left p-4 rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500/10 border-amber-500/60'
                      : 'bg-[#0E1014] border-white/[0.07] hover:border-white/20'
                  }`}
                >
                  <div className="text-[11px] font-mono-num text-[#667085] mb-1">
                    0{idx + 1}. {stage.subtitle}
                  </div>
                  <div className={`text-[13px] font-semibold ${active ? 'text-amber-300' : 'text-[#F1F4F9]'}`}>
                    {stage.label}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-white/[0.06] grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-4">
              <div className="text-[12px] text-[#667085]">Vai trò</div>
              <div className="text-[13px] text-[#E4E7EC] mt-1 leading-relaxed">
                {activeStage.role}
              </div>
            </div>
            <ul className="md:col-span-8 space-y-1.5 text-[13px] text-[#CBD5E1]">
              {activeStage.details.map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <span className="text-amber-500 mt-1.5 w-1.5 h-1.5 rounded-full shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Source Code Browser */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 rounded-lg bg-[#14171D] border border-white/[0.08] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-white/[0.06] text-[13px] font-semibold text-[#F1F4F9]">
              Danh sách mã nguồn C++20 / ARA 2
            </div>
            <div className="divide-y divide-white/[0.05] overflow-y-auto max-h-[460px]">
              {files.map((f) => {
                const active = f.path === activeFile.path;
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setActiveFilePath(f.path)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      active ? 'bg-[#1E232D]' : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <FileCode2
                        className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-amber-400' : 'text-[#667085]'}`}
                      />
                      <span
                        className={`text-[12px] font-mono-num truncate ${
                          active ? 'text-amber-300 font-medium' : 'text-[#E4E7EC]'
                        }`}
                      >
                        {f.path}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#667085] mt-1 pl-5">
                      {f.summary}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-lg bg-[#14171D] border border-white/[0.08] overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-4">
              <span className="text-[12px] font-mono-num text-[#CBD5E1] truncate">
                {activeFile.path}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] text-[#CBD5E1] hover:text-white bg-[#1D222B] hover:bg-[#272D38] cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-teal-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Đã sao chép' : 'Sao chép'}</span>
              </button>
            </div>
            <pre className="p-4 bg-[#0B0D11] text-[12px] leading-relaxed font-mono-num text-[#D0D7DE] overflow-auto max-h-[460px]">
              <code>{activeFile.content}</code>
            </pre>
          </div>
        </section>

        {/* 3-Step Cubase Integration Guide */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-8">
          <div className="p-5 rounded-lg bg-[#14171D] border border-white/[0.08] space-y-2">
            <div className="text-[12px] font-mono-num text-orange-400">01. Chuẩn bị hoặc Sync GitHub</div>
            <h3 className="text-[14px] font-semibold text-[#F1F4F9]">Dùng GitHub Actions tự build</h3>
            <p className="text-[13px] text-[#98A2B3] leading-relaxed">
              Push lên GitHub để workflow tự tăng phiên bản và biên dịch sẵn <code className="font-mono-num text-[#CBD5E1]">LuaTuning.vst3</code> cho Windows và macOS — không cần cài Visual Studio/Xcode.
            </p>
          </div>
          <div className="p-5 rounded-lg bg-[#14171D] border border-white/[0.08] space-y-2">
            <div className="text-[12px] font-mono-num text-orange-400">02. Tải bản build mới nhất</div>
            <h3 className="text-[14px] font-semibold text-[#F1F4F9]">Cài đặt vào thư mục VST3</h3>
            <p className="text-[13px] text-[#98A2B3] leading-relaxed">
              Vào tab <strong className="text-[#E4E7EC]">Actions</strong> trên GitHub, tải gói <code className="font-mono-num text-[#CBD5E1]">LuaTuning-VST3-ARA2</code> và chép vào thư mục VST3 của hệ thống.
            </p>
          </div>
          <div className="p-5 rounded-lg bg-[#14171D] border border-white/[0.08] space-y-2">
            <div className="text-[12px] font-mono-num text-orange-400">03. Mở trong Cubase</div>
            <h3 className="text-[14px] font-semibold text-[#F1F4F9]">Kích hoạt Audio Extension</h3>
            <p className="text-[13px] text-[#98A2B3] leading-relaxed">
              Trong Cubase 12/13/14+, chọn vocal clip → <strong className="text-[#E4E7EC]">Audio → Extensions → LửaTuning</strong> để đồng bộ trực tiếp không cần render chuyển tiếp.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
