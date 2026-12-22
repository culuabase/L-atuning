import React from 'react';
import { Download } from 'lucide-react';
import { AppView } from '../types/vocal';

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onExportWav: () => void;
  isExporting: boolean;
  hasAudio: boolean;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'editor', label: 'Chỉnh sửa' },
  { id: 'ai', label: 'AI Tuning' },
  { id: 'ara', label: 'Cubase & ARA' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onSelectView,
  onExportWav,
  isExporting,
  hasAudio,
}) => {
  return (
    <header className="h-14 shrink-0 px-6 bg-[#11141A] border-b border-white/[0.08] flex items-center justify-between gap-8">
      {/* Zone 1: Single-element brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectView('editor')}
        className="text-[17px] font-bold tracking-tight text-[#F1F4F9] hover:text-orange-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 rounded"
      >
        LửaTuning
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav className="flex items-center gap-6">
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`relative py-4 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-white ${
                isActive ? 'text-white' : 'text-[#98A2B3] hover:text-[#E4E7EC]'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-orange-500" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onExportWav}
          disabled={!hasAudio || isExporting}
          className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-semibold text-[#11141A] bg-orange-500 hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isExporting ? 'Đang xuất...' : 'Xuất WAV'}</span>
        </button>
      </div>
    </header>
  );
};
