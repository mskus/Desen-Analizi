import React, { useEffect, useRef, useState } from 'react';
import {
  ActiveTab,
  PatternData,
  SaveSyncStatus,
  SimulationEngineMode,
} from '../../types';
import {
  BookmarkPlus,
  Box,
  ChevronDown,
  Cog,
  Cpu,
  Download,
  FileSpreadsheet,
  FileText,
  LayoutTemplate,
  Loader2,
  Lock,
  Save,
  Search,
  Upload,
} from 'lucide-react';

interface CadTopBarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  currentPattern: PatternData;
  fabricWidthCm: number;
  simEngineMode: SimulationEngineMode;
  onSelectSimEngine: (mode: SimulationEngineMode) => void;
  canUse3D: boolean;
  isSyncing?: boolean;
  saveStatus?: SaveSyncStatus;
  hasUnsavedChanges?: boolean;
  onSaveWorkspace?: () => void;
  onOpenSaveAsNew?: () => void;
  onDownloadPatternPdf?: () => void;
  onDownloadDetailedPdf?: () => void;
  onOpenExport: () => void;
  onOpenImport: () => void;
  onOpenCommandPalette?: () => void;
  brandName?: string;
  logoUrl?: string;
}

const MODULE_CONTEXT_TITLES: Partial<Record<ActiveTab, string>> = {
  editor: 'Desen Editörü',
  library: 'Desen Kütüphanesi',
  table: '4 Adımlı Makine Tablosu',
  analysis: 'Teknik Analiz & Gerilim',
  settings: 'Ayarlar & Hesap',
  admin: 'Yönetim Konsolu',
  logs: 'Sistem Logları',
};

export const CadTopBar: React.FC<CadTopBarProps> = ({
  activeTab,
  setActiveTab,
  currentPattern,
  fabricWidthCm,
  simEngineMode,
  onSelectSimEngine,
  canUse3D,
  isSyncing = false,
  saveStatus = 'idle',
  hasUnsavedChanges = false,
  onSaveWorkspace,
  onOpenSaveAsNew,
  onDownloadPatternPdf,
  onDownloadDetailedPdf,
  onOpenExport,
  onOpenImport,
  onOpenCommandPalette,
  brandName = 'WARPKNITT',
  logoUrl,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownWrapRef = useRef<HTMLDivElement | null>(null);
  const isSaving = saveStatus === 'saving' || isSyncing;

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (dropdownWrapRef.current && !dropdownWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [dropdownOpen]);

  const isMachineGroup =
    activeTab === 'machine' || activeTab === 'planner' || activeTab === 'combs';

  return (
    <header
      aria-label="Üst Bağlam Çubuğu"
      className="sticky top-0 z-40 h-12 shrink-0 bg-[#1D2432] border-b border-[#324056] px-2.5 sm:px-3.5 flex items-center justify-between gap-2 sm:gap-3 select-none"
    >
      {/* LEFT: Brand Emblem + Active Pattern Summary */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => setActiveTab('simulation')}
          title={`${brandName} Stüdyo`}
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90 transition-opacity overflow-hidden"
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={brandName}
              className="w-7 h-7 object-contain rounded-md"
            />
          ) : (
            <svg viewBox="0 0 64 64" fill="none" className="w-7 h-7">
              <rect
                x="2"
                y="2"
                width="60"
                height="60"
                rx="14"
                fill="var(--wk-canvas, #16181c)"
                stroke="var(--wk-border, #313640)"
                strokeWidth="2.5"
              />
              <path
                d="M 14 20 L 22 44 C 23 47 26.5 47 27.5 44 L 32 31"
                stroke="#62CFA8"
                strokeWidth="6.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M 32 31 L 36.5 44 C 37.5 47 41 47 42 44 L 50 20"
                stroke="#D9A76A"
                strokeWidth="6.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M 27.5 20 L 32 31 L 36.5 20"
                stroke="#5B9BD5"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </button>

        <div
          className="flex items-center gap-2 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 py-1 min-w-0"
          title={
            hasUnsavedChanges
              ? 'Kaydedilmemiş değişiklikler var (Kaydetmek için Ctrl+S)'
              : 'Çalışma alanı güncel'
          }
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isSaving
                ? 'bg-amber-400 animate-pulse'
                : hasUnsavedChanges
                ? 'bg-amber-400'
                : 'bg-emerald-400'
            }`}
          />
          <span className="text-xs font-bold text-[#F1F5F9] truncate max-w-[115px] sm:max-w-[180px] md:max-w-[230px]">
            {currentPattern.title}
          </span>
          <span className="hidden md:inline text-xs font-mono text-[#A7B7CC] tabular-nums whitespace-nowrap">
            · {currentPattern.machine?.gauge || 'E22'} · {fabricWidthCm} cm ·{' '}
            {currentPattern.rows.length} Kurs
          </span>
        </div>
      </div>

      {/* CENTER: Contextual Sub-View Tabs */}
      <div className="flex items-center justify-center min-w-0">
        {activeTab === 'simulation' ? (
          <div
            role="tablist"
            aria-label="Simülasyon Görünüm Modları"
            className="flex items-center gap-0.5 bg-[#151B26] border border-[#324056] p-0.5 rounded-lg overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'standard_2d', label: 'Kumaş 2D', shortLabel: '2D', icon: LayoutTemplate, locked: false },
                { id: 'gpu_2d', label: 'Vektör 2D', shortLabel: 'Vektör', icon: Cpu, locked: false },
                { id: 'fabric_3d', label: '3D Kumaş', shortLabel: '3D Kumaş', icon: Box, locked: !canUse3D },
                { id: 'kinematics_3d', label: '3D Tarak', shortLabel: '3D Tarak', icon: Cog, locked: !canUse3D },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = simEngineMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectSimEngine(item.id)}
                  className={`h-7 px-2 sm:px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#293241] text-[#F1F5F9] border border-[#98C1D9]/50'
                      : 'text-[#A7B7CC] hover:text-[#F1F5F9] border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden md:inline">{item.label}</span>
                  <span className="md:hidden">{item.shortLabel}</span>
                  {item.locked && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                </button>
              );
            })}
          </div>
        ) : isMachineGroup ? (
          <div
            role="tablist"
            aria-label="Makine ve Planlama Alt Modülleri"
            className="flex items-center gap-0.5 bg-[#151B26] border border-[#324056] p-0.5 rounded-lg overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'machine', label: 'Makine Profili', shortLabel: 'Profil' },
                { id: 'planner', label: 'Hedef Tel Planlayıcı', shortLabel: 'Hedef Tel' },
                { id: 'combs', label: 'Tarak & İplikler', shortLabel: 'Tarak & İplik' },
              ] as const
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(item.id)}
                  className={`h-7 px-2.5 rounded-md text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#293241] text-[#F1F5F9] border border-[#98C1D9]/50'
                      : 'text-[#A7B7CC] hover:text-[#F1F5F9] border border-transparent'
                  }`}
                >
                  <span className="hidden md:inline">{item.label}</span>
                  <span className="md:hidden">{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="hidden lg:inline-flex items-center px-3 py-1 rounded-lg bg-[#151B26] border border-[#253042] text-xs font-semibold text-[#98C1D9]">
            {MODULE_CONTEXT_TITLES[activeTab] || 'Stüdyo'}
          </div>
        )}
      </div>

      {/* RIGHT: Quick Command Search + Unified Kaydet & Dışa Aktar Dropdown */}
      <div className="flex items-center gap-1.5 shrink-0 relative" ref={dropdownWrapRef}>
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="Hızlı Komut & Desen Arama (Ctrl+K)"
            className="h-8 px-2 sm:px-2.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-medium text-[#F1F5F9] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Search className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
            <span className="hidden sm:inline">Ara</span>
            <kbd className="hidden lg:inline px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#151B26] border border-[#324056] text-[#A7B7CC]">
              Ctrl+K
            </kbd>
          </button>
        )}

        <button
          type="button"
          onClick={() => setDropdownOpen((v) => !v)}
          aria-expanded={dropdownOpen}
          className={`h-8 px-2.5 sm:px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors border ${
            dropdownOpen
              ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/70'
              : 'bg-[#3D5A80] hover:bg-[#4A6C96] text-[#E0FBFC] border-[#98C1D9]/40'
          }`}
        >
          {isSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Save className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="hidden sm:inline">Kaydet &amp; Dışa Aktar</span>
          <span className="sm:hidden">Kaydet</span>
          <ChevronDown className="w-3.5 h-3.5 opacity-80 shrink-0" />
        </button>

        {dropdownOpen && (
          <div className="absolute right-0 top-[calc(100%+6px)] w-60 bg-[#1D2432] border border-[#324056] rounded-xl shadow-2xl py-1.5 z-50 text-xs wk-animate-fade">
            <div className="px-3 py-1.5 border-b border-[#253042] flex items-center justify-between gap-2">
              <span className="font-bold text-[#F1F5F9]">Kayıt &amp; Dışa Aktar</span>
              <span className="text-[11px] font-mono text-[#98C1D9]">
                {hasUnsavedChanges ? 'Kaydedilmemiş' : saveStatus === 'saved' ? 'Güncel' : 'Hazır'}
              </span>
            </div>

            {onSaveWorkspace && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setDropdownOpen(false);
                  onSaveWorkspace();
                }}
                className="w-full px-3 py-2 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <Save className="w-3.5 h-3.5 text-[#98C1D9]" />
                  <span>Hızlı Kaydet</span>
                </span>
                <kbd className="text-[10px] font-mono text-[#A7B7CC]">Ctrl+S</kbd>
              </button>
            )}

            {onOpenSaveAsNew && (
              <button
                type="button"
                onClick={() => {
                  setDropdownOpen(false);
                  onOpenSaveAsNew();
                }}
                className="w-full px-3 py-2 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-[#98C1D9]" />
                <span>Farklı Kaydet</span>
              </button>
            )}

            <div className="my-1 border-t border-[#253042]" />

            {onDownloadPatternPdf && (
              <button
                type="button"
                onClick={() => {
                  setDropdownOpen(false);
                  onDownloadPatternPdf();
                }}
                className="w-full px-3 py-2 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#98C1D9]" />
                <span>PDF Kaydet</span>
              </button>
            )}

            {onDownloadDetailedPdf && (
              <button
                type="button"
                onClick={() => {
                  setDropdownOpen(false);
                  onDownloadDetailedPdf();
                }}
                className="w-full px-3 py-2 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer font-medium"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#98C1D9]" />
                <span>Detaylı Teknik PDF</span>
              </button>
            )}

            <div className="my-1 border-t border-[#253042]" />

            <button
              type="button"
              onClick={() => {
                setDropdownOpen(false);
                onOpenImport();
              }}
              className="w-full px-3 py-2 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#98C1D9]" />
              <span>İçe Aktar (JSON)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDropdownOpen(false);
                onOpenExport();
              }}
              className="w-full px-3 py-2 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#98C1D9]" />
              <span>Dışa Aktar (JSON / CSV)</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
