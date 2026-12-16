import React, { useEffect, useRef, useState } from 'react';
import {
  ActiveTab,
  PatternData,
  SaveSyncStatus,
  SimulationEngineMode,
} from '../../types';
import { TechnicalAnalysisResult } from '../../utils/technicalAnalysisHelper';
import {
  AdvisorRecommendation,
  PatternAdvisorReport,
} from '../../utils/patternAdvisor';
import { SmartAdvisorPopover } from './SmartAdvisorPopover';
import {
  AlertTriangle,
  BookmarkPlus,
  Box,
  Check,
  ChevronDown,
  Cog,
  Cpu,
  Download,
  FileSpreadsheet,
  FileText,
  Focus,
  FolderOpen,
  HelpCircle,
  History,
  LayoutTemplate,
  Loader2,
  Lock,
  Maximize2,
  Pencil,
  Redo2,
  Save,
  Search,
  Star,
  Undo2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { ShortcutsPopover } from './ShortcutsPopover';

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
  pageQuickControls?: React.ReactNode;
  brandName?: string;
  logoUrl?: string;
  // CAD Command Center additions
  recentPatterns?: PatternData[];
  onSelectPattern?: (pattern: PatternData) => void;
  onQuickRenamePattern?: (newTitle: string) => void;
  onOpenVersionHistory?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  technicalAnalysis?: TechnicalAnalysisResult;
  advisorReport?: PatternAdvisorReport;
  onApplyAdvisorFix?: (recommendation: AdvisorRecommendation, useSecondary?: boolean) => void;
  onApplyAllSafeFixes?: () => void;
  onOpenSafetySettings?: () => void;
  viewFocusMode?: 'macro' | 'full';
  onToggleViewFocusMode?: () => void;
  loupeEnabled?: boolean;
  onToggleLoupe?: () => void;
  onOpenHelpGuide?: () => void;
  favoritePatterns?: PatternData[];
  onToggleFavorite?: (pattern: PatternData) => void;
}

const MODULE_CONTEXT_TITLES: Partial<Record<ActiveTab, string>> = {
  editor: 'Desen Editörü',
  library: 'Desen Kütüphanesi',
  machine: 'Makine Profili',
  planner: 'Hedef Tel Planlayıcı',
  combs: 'Tarak & İplikler',
  table: '4 Adımlı Makine Tablosu',
  analysis: 'Teknik Analiz & Gerilim',
  settings: 'Ayarlar & Hesap',
  admin: 'Yönetim Konsolu',
  logs: 'Sistem Logları',
};

type HeaderPopoverId = 'pattern' | 'favorites' | 'health' | 'save' | null;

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
  pageQuickControls,
  brandName = 'WARPKNITT',
  logoUrl,
  recentPatterns = [],
  onSelectPattern,
  onQuickRenamePattern,
  onOpenVersionHistory,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  technicalAnalysis,
  advisorReport,
  onApplyAdvisorFix,
  onApplyAllSafeFixes,
  onOpenSafetySettings,
  viewFocusMode = 'full',
  onToggleViewFocusMode,
  loupeEnabled = false,
  onToggleLoupe,
  onOpenHelpGuide,
  favoritePatterns = [],
  onToggleFavorite,
}) => {
  const [openPopover, setOpenPopover] = useState<HeaderPopoverId>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(currentPattern.title);

  const headerRef = useRef<HTMLElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const isSaving = saveStatus === 'saving' || isSyncing;

  useEffect(() => {
    setRenameDraft(currentPattern.title);
    setIsRenaming(false);
  }, [currentPattern.id, currentPattern.title]);

  useEffect(() => {
    if (isRenaming) {
      requestAnimationFrame(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      });
    }
  }, [isRenaming]);

  useEffect(() => {
    if (!openPopover) return;
    const handleOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
        setIsRenaming(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenPopover(null);
        setIsRenaming(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openPopover]);

  const togglePopover = (id: Exclude<HeaderPopoverId, null>) => {
    setOpenPopover((prev) => {
      const next = prev === id ? null : id;
      if (next !== 'pattern') setIsRenaming(false);
      return next;
    });
  };

  const handleCommitRename = () => {
    const trimmed = renameDraft.trim();
    if (trimmed && trimmed !== currentPattern.title) {
      onQuickRenamePattern?.(trimmed);
    }
    setIsRenaming(false);
  };

  // Compute Live Health Badge summary from advisorReport (preferred) or technicalAnalysis
  const alerts = technicalAnalysis?.alerts ?? [];
  const criticalCount = advisorReport
    ? advisorReport.criticalCount
    : alerts.filter((a) => a.severity === 'error').length;
  const warningCount = advisorReport
    ? advisorReport.warningCount + advisorReport.tipCount
    : alerts.filter((a) => a.severity === 'warning').length;
  const isBlocked = advisorReport
    ? advisorReport.status === 'critical'
    : criticalCount > 0 || technicalAnalysis?.readinessStatus === 'blocked';
  const isCaution = advisorReport
    ? !isBlocked && warningCount > 0
    : !isBlocked && (warningCount > 0 || technicalAnalysis?.readinessStatus === 'caution');
  const cautionDisplayCount = warningCount;

  const switcherPatterns = recentPatterns.slice(0, 7);

  return (
    <header
      ref={headerRef}
      data-tour="top-bar"
      aria-label="CAD Komuta Merkezi Üst Çubuğu"
      className="sticky top-0 z-40 h-12 shrink-0 bg-[#1D2432]/95 backdrop-blur-md border-b border-[#324056] px-2 sm:px-3 flex items-center justify-between gap-1.5 sm:gap-2 select-none"
    >
      {/* LEFT: Brand Emblem + Clickable Pattern Switcher + Global Undo/Redo */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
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

        {/* Active Pattern Quick Switcher Dropdown */}
        <div className="relative min-w-0">
          <button
            type="button"
            onClick={() => togglePopover('pattern')}
            aria-expanded={openPopover === 'pattern'}
            aria-haspopup="menu"
            title={
              hasUnsavedChanges
                ? `${currentPattern.title} · Kaydedilmemiş değişiklikler (Değiştirmek veya düzenlemek için tıklayın)`
                : `${currentPattern.title} · Hızlı desen değiştirici ve seçenekler`
            }
            className={`h-8 flex items-center gap-1.5 sm:gap-2 rounded-lg px-2 sm:px-2.5 min-w-0 border cursor-pointer wk-press ${
              openPopover === 'pattern'
                ? 'bg-[#253042] border-[#98C1D9]/65 text-white'
                : 'bg-[#151B26] hover:bg-[#1E2736] border-[#324056] text-[#F1F5F9]'
            }`}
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
            <span className="text-xs font-bold truncate max-w-[92px] sm:max-w-[140px] xl:max-w-[190px]">
              {currentPattern.title}
            </span>
            <span className="hidden 2xl:inline text-[11px] font-mono text-[#A7B7CC] tabular-nums whitespace-nowrap">
              · {currentPattern.machine?.gauge || 'E22'} · {fabricWidthCm} cm ·{' '}
              {currentPattern.rows.length}K
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#98C1D9] shrink-0 transition-transform ${
                openPopover === 'pattern' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openPopover === 'pattern' && (
            <div className="absolute left-0 top-[calc(100%+6px)] w-80 max-w-[calc(100vw-16px)] bg-[#1D2432]/95 backdrop-blur-md border border-[#324056] rounded-xl shadow-2xl overflow-hidden z-50 text-xs wk-animate-popover">
              {/* Active Pattern Header & Quick Inline Rename */}
              <div className="px-3 py-2.5 bg-[#151B26] border-b border-[#253042] space-y-2">
                {isRenaming ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={renameInputRef}
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCommitRename();
                        if (e.key === 'Escape') {
                          setRenameDraft(currentPattern.title);
                          setIsRenaming(false);
                        }
                      }}
                      placeholder="Desen adı..."
                      className="flex-1 min-w-0 h-7 px-2 rounded-md bg-[#10151F] border border-[#98C1D9] text-xs font-semibold text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCommitRename}
                      title="Adı Kaydet"
                      className="h-7 w-7 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameDraft(currentPattern.title);
                        setIsRenaming(false);
                      }}
                      title="Vazgeç"
                      className="h-7 w-7 rounded-md bg-[#293241] hover:bg-[#323E52] text-[#A7B7CC] inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#F1F5F9] truncate">
                        {currentPattern.title}
                      </div>
                      <div className="text-[11px] font-mono text-[#8EA2BA] tabular-nums">
                        {currentPattern.machine?.gauge || 'E22'} · {fabricWidthCm} cm ·{' '}
                        {currentPattern.rows.length} Kurs
                      </div>
                    </div>
                    {onQuickRenamePattern && (
                      <button
                        type="button"
                        onClick={() => {
                          setRenameDraft(currentPattern.title);
                          setIsRenaming(true);
                        }}
                        className="h-7 px-2 rounded-md bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[11px] font-semibold text-[#E0FBFC] inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                      >
                        <Pencil className="w-3 h-3 text-[#98C1D9]" />
                        <span>Adı Düzenle</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {onOpenVersionHistory && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenPopover(null);
                        onOpenVersionHistory();
                      }}
                      className="h-7.5 px-2 rounded-lg bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[11px] font-semibold text-[#E2ECF5] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <History className="w-3.5 h-3.5 text-[#98C1D9]" />
                      <span>Versiyon Geçmişi</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setOpenPopover(null);
                      setActiveTab('library');
                    }}
                    className="h-7.5 px-2 rounded-lg bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[11px] font-semibold text-[#E2ECF5] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#98C1D9]" />
                    <span>Tüm Kütüphane</span>
                  </button>
                </div>
              </div>

              {/* Recent Patterns Quick Switch List */}
              <div className="py-1.5">
                <div className="px-3 pb-1 text-[11px] font-semibold text-[#8EA2BA] flex items-center justify-between">
                  <span>Son Kullanılan Desenler</span>
                  <span className="font-mono text-[10px] tabular-nums">
                    {switcherPatterns.length} kayıt
                  </span>
                </div>
                <div className="max-h-60 overflow-y-auto divide-y divide-[#253042]/50">
                  {switcherPatterns.map((pat) => {
                    const isCurrent = pat.id === currentPattern.id;
                    return (
                      <button
                        key={pat.id}
                        type="button"
                        onClick={() => {
                          setOpenPopover(null);
                          if (!isCurrent) onSelectPattern?.(pat);
                        }}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isCurrent
                            ? 'bg-[#293241]/70 text-[#E0FBFC]'
                            : 'hover:bg-[#253042] text-[#E2ECF5]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate text-xs">{pat.title}</div>
                          <div className="text-[11px] font-mono text-[#8EA2BA] tabular-nums">
                            {pat.machine?.gauge || 'E22'} · {pat.rows?.length || 0} Kurs
                            {pat.category ? ` · ${pat.category}` : ''}
                          </div>
                        </div>
                        {isCurrent && (
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                  {switcherPatterns.length === 0 && (
                    <div className="px-3 py-3 text-center text-[#7C90AA]">
                      Kayıtlı desen bulunamadı.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Global Undo / Redo Mini Controls (accessible on ALL tabs) */}
        {(onUndo || onRedo) && (
          <div
            className="hidden sm:inline-flex items-center bg-[#151B26] border border-[#324056] rounded-lg p-0.5 shrink-0"
            role="group"
            aria-label="Geri Al ve İleri Al"
          >
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Geri Al (Ctrl+Z)"
              aria-label="Geri Al"
              className="h-7 w-7 rounded-md hover:bg-[#293241] disabled:opacity-30 disabled:hover:bg-transparent text-[#E2ECF5] inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed wk-press"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="İleri Al (Ctrl+Y)"
              aria-label="İleri Al"
              className="h-7 w-7 rounded-md hover:bg-[#293241] disabled:opacity-30 disabled:hover:bg-transparent text-[#E2ECF5] inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed wk-press"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* CENTER: Contextual Mode Tabs & Quick Simulation Tools */}
      <div
        className={`flex items-center justify-center gap-1.5 min-w-0 ${
          activeTab === 'planner' ? 'flex-1 mx-2' : ''
        }`}
      >
        {activeTab === 'simulation' ? (
          <div data-tour="sim-modes" className="flex items-center gap-1.5 min-w-0">
            <div
              role="tablist"
              aria-label="Simülasyon Görünüm Modları"
              className="flex items-center gap-0.5 bg-[#151B26] border border-[#324056] p-0.5 rounded-lg overflow-x-auto no-scrollbar"
            >
              {(
                [
                  { id: 'standard_2d', label: 'Kumaş 2D', shortLabel: '2D', icon: LayoutTemplate, locked: false },
                  { id: 'gpu_2d', label: 'Vektör 2D', shortLabel: 'Vektör', icon: Cpu, locked: false },
                  { id: 'fabric_3d', label: '3D Kumaş', shortLabel: '3D', icon: Box, locked: !canUse3D },
                  { id: 'kinematics_3d', label: '3D Tarak', shortLabel: 'Tarak', icon: Cog, locked: !canUse3D },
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
                    <span className="hidden lg:inline">{item.label}</span>
                    <span className="lg:hidden">{item.shortLabel}</span>
                    {item.locked && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Simulation Contextual Quick Tools: [Makro / Tüm Kumaş] & [Büyüteç (Loupe)] */}
            <div className="hidden md:inline-flex items-center gap-1 shrink-0">
              {onToggleViewFocusMode && (
                <button
                  type="button"
                  onClick={onToggleViewFocusMode}
                  aria-pressed={viewFocusMode === 'macro'}
                  title={
                    viewFocusMode === 'macro'
                      ? 'Tüm Kumaş görünümüne dön (yatay tam sığdır)'
                      : 'Makro odak görünümüne geç (ilmek detayı)'
                  }
                  className={`h-8 px-2 lg:px-2.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    viewFocusMode === 'macro'
                      ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/65'
                      : 'bg-[#151B26] hover:bg-[#293241] text-[#C8D5E5] hover:text-white border-[#324056]'
                  }`}
                >
                  {viewFocusMode === 'macro' ? (
                    <Focus className="w-3.5 h-3.5 text-[#E0FBFC] shrink-0" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                  )}
                  <span className="hidden lg:inline">
                    {viewFocusMode === 'macro' ? 'Makro' : 'Tüm Kumaş'}
                  </span>
                </button>
              )}

              {onToggleLoupe && (
                <button
                  type="button"
                  onClick={onToggleLoupe}
                  aria-pressed={loupeEnabled}
                  title="4x Büyüteç Aracını Aç/Kapat (L)"
                  className={`h-8 px-2 lg:px-2.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    loupeEnabled
                      ? 'bg-sky-700/80 text-white border-sky-400/75'
                      : 'bg-[#151B26] hover:bg-[#293241] text-[#C8D5E5] hover:text-white border-[#324056]'
                  }`}
                >
                  <ZoomIn className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden lg:inline">Büyüteç</span>
                </button>
              )}
            </div>

            {pageQuickControls && (
              <div className="hidden 2xl:flex items-center gap-1.5 shrink-0">
                {pageQuickControls}
              </div>
            )}
          </div>
        ) : pageQuickControls ? (
          <div
            className={`hidden md:flex items-center gap-1.5 overflow-x-auto no-scrollbar ${
              activeTab === 'planner' ? 'w-full' : ''
            }`}
          >
            {pageQuickControls}
          </div>
        ) : activeTab === 'combs' || activeTab === 'machine' ? null : (
          <div className="hidden lg:inline-flex items-center px-3 py-1 rounded-lg bg-[#151B26] border border-[#253042] text-xs font-semibold text-[#98C1D9] whitespace-nowrap">
            {MODULE_CONTEXT_TITLES[activeTab] || 'Stüdyo'}
          </div>
        )}
      </div>

      {/* RIGHT-CENTER & RIGHT: Health Badge + Shortcuts + Help + Search + Save/Export */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {/* Live Pattern Health & Smart Engineering Advisor Badge (visible on every tab) */}
        {(advisorReport || technicalAnalysis) && (
          <div className="relative">
            <button
              type="button"
              data-tour="advisor-badge"
              onClick={() => togglePopover('health')}
              aria-expanded={openPopover === 'health'}
              aria-haspopup="dialog"
              title="Canlı Desen Sağlık & Akıllı Mühendislik Asistanı"
              className={`h-8 px-2 lg:px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 wk-press ${
                isBlocked
                  ? 'bg-rose-950/75 hover:bg-rose-900/80 border-rose-600/75 text-rose-200 wk-pulse-soft'
                  : isCaution
                  ? 'bg-amber-950/70 hover:bg-amber-900/75 border-amber-600/70 text-amber-200'
                  : 'bg-[#151B26] hover:bg-[#1E293B] border-emerald-700/60 text-emerald-300'
              }`}
            >
              {isBlocked ? (
                <>
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
                  </span>
                  <span className="font-mono tabular-nums">{Math.max(1, criticalCount)}</span>
                  <span className="hidden lg:inline">Kritik</span>
                </>
              ) : isCaution ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="font-mono tabular-nums">{cautionDisplayCount}</span>
                  <span className="hidden lg:inline">Öneri</span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  <span className="hidden lg:inline">Hazır</span>
                </>
              )}
            </button>

            {openPopover === 'health' && advisorReport && (
              <SmartAdvisorPopover
                report={advisorReport}
                onApplyFix={(rec, useSecondary) => {
                  onApplyAdvisorFix?.(rec, useSecondary);
                  if (rec.fixType === 'jump_to_course' && !useSecondary) {
                    setOpenPopover(null);
                  }
                }}
                onApplyAllSafeFixes={() => {
                  onApplyAllSafeFixes?.();
                }}
                onOpenAnalysisTab={() => {
                  setOpenPopover(null);
                  setActiveTab('analysis');
                }}
                onOpenSafetySettings={
                  onOpenSafetySettings
                    ? () => {
                        setOpenPopover(null);
                        onOpenSafetySettings();
                      }
                    : undefined
                }
              />
            )}
          </div>
        )}

        <ShortcutsPopover activeTab={activeTab} />

        {/* Interactive Help & Guided Tour Button */}
        {onOpenHelpGuide && (
          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              onOpenHelpGuide();
            }}
            title="Yardım, Kullanım Kılavuzu & Adım Adım Ekran Turu"
            aria-label="Yardım ve Kullanım Kılavuzu"
            className="h-8 px-2 lg:px-2.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-medium text-[#F1F5F9] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 wk-press"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
            <span className="hidden xl:inline">Rehber</span>
          </button>
        )}

        {/* Gold-Toned Favorites Quick Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => togglePopover('favorites')}
            aria-expanded={openPopover === 'favorites'}
            aria-haspopup="menu"
            title="Favori Desenler"
            className={`h-8 px-2 lg:px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 wk-press ${
              openPopover === 'favorites' || currentPattern.isFavorite
                ? 'bg-gradient-to-b from-amber-500/20 to-amber-700/15 border-amber-400/70 text-amber-200 hover:border-amber-300'
                : 'bg-gradient-to-b from-amber-950/50 to-[#1D2432] border-amber-500/45 text-amber-300 hover:border-amber-400/75 hover:text-amber-200'
            }`}
          >
            <Star
              className={`w-3.5 h-3.5 shrink-0 ${
                currentPattern.isFavorite
                  ? 'text-amber-400 fill-amber-400'
                  : 'text-amber-400 fill-amber-400/40'
              }`}
            />
            <span className="hidden xl:inline">Favoriler</span>
            <span className="font-mono text-[11px] text-amber-300 tabular-nums">
              {favoritePatterns.length}
            </span>
          </button>

          {openPopover === 'favorites' && (
            <div className="absolute right-0 top-[calc(100%+6px)] w-72 sm:w-80 bg-[#1D2432]/96 backdrop-blur-md border border-amber-500/45 rounded-xl shadow-2xl overflow-hidden z-50 text-xs wk-animate-popover">
              <div className="p-2.5 border-b border-[#253042] bg-gradient-to-r from-amber-950/35 to-[#151B26] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-amber-200">
                  <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                  <span>Favori Desenler ({favoritePatterns.length})</span>
                </div>
                {onToggleFavorite && (
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(currentPattern)}
                    className={`h-6.5 px-2 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors inline-flex items-center gap-1 ${
                      currentPattern.isFavorite
                        ? 'bg-amber-950/70 border-amber-500/60 text-amber-200 hover:bg-amber-900/70'
                        : 'bg-[#293241] border-amber-500/50 text-amber-300 hover:bg-amber-950/60'
                    }`}
                  >
                    <Star
                      className={`w-3 h-3 ${
                        currentPattern.isFavorite ? 'fill-amber-400 text-amber-400' : 'text-amber-300'
                      }`}
                    />
                    <span>{currentPattern.isFavorite ? 'Çıkar' : 'Bu Deseni Ekle'}</span>
                  </button>
                )}
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-[#253042]/60">
                {favoritePatterns.map((pat) => {
                  const isCurrent = pat.id === currentPattern.id;
                  return (
                    <div
                      key={pat.id}
                      className={`px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                        isCurrent ? 'bg-amber-950/25' : 'hover:bg-[#253042]/70'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setOpenPopover(null);
                          if (!isCurrent) onSelectPattern?.(pat);
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="font-semibold text-[#F1F5F9] truncate flex items-center gap-1.5">
                          <span className="truncate">{pat.title}</span>
                          {isCurrent && (
                            <span className="text-[10px] font-mono text-amber-300 shrink-0">Aktif</span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-[#8EA2BA] tabular-nums">
                          {pat.machine?.gauge || 'E22'} · {pat.rows?.length || 0}K
                          {pat.category ? ` · ${pat.category}` : ''}
                        </div>
                      </button>
                      {onToggleFavorite && (
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(pat)}
                          title="Favorilerden çıkar"
                          className="p-1.5 rounded-md hover:bg-[#151B26] text-amber-400 cursor-pointer shrink-0"
                        >
                          <Star className="w-3.5 h-3.5 fill-amber-400" />
                        </button>
                      )}
                    </div>
                  );
                })}
                {favoritePatterns.length === 0 && (
                  <div className="px-4 py-5 text-center text-[#8EA2BA] space-y-2">
                    <div>Henüz favori desen işaretlenmedi.</div>
                    {onToggleFavorite && (
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(currentPattern)}
                        className="h-7 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Star className="w-3 h-3 text-amber-400" />
                        <span>Aktif Deseni Favorilere Ekle</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              onOpenCommandPalette();
            }}
            title="Hızlı Komut & Desen Arama (Ctrl+K)"
            className="h-8 px-2 lg:px-2.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-medium text-[#F1F5F9] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 wk-press"
          >
            <Search className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
            <span className="hidden lg:inline">Ara</span>
            <kbd className="hidden 2xl:inline px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#151B26] border border-[#324056] text-[#A7B7CC]">
              Ctrl+K
            </kbd>
          </button>
        )}

        {/* Unified Save & Export Dropdown */}
        <div className="relative">
          <button
            type="button"
            data-tour="save-export"
            onClick={() => togglePopover('save')}
            aria-expanded={openPopover === 'save'}
            className={`h-8 px-2 sm:px-2.5 lg:px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border whitespace-nowrap shrink-0 wk-press ${
              openPopover === 'save'
                ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/70'
                : 'bg-[#3D5A80] hover:bg-[#4A6C96] text-[#E0FBFC] border-[#98C1D9]/40'
            }`}
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Save className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden lg:inline">Kaydet &amp; Dışa Aktar</span>
            <span className="hidden sm:inline lg:hidden">Kaydet</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-80 shrink-0" />
          </button>

          {openPopover === 'save' && (
            <div className="absolute right-0 top-[calc(100%+6px)] w-60 bg-[#1D2432]/95 backdrop-blur-md border border-[#324056] rounded-xl shadow-2xl py-1.5 z-50 text-xs wk-animate-popover">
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
                    setOpenPopover(null);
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
                    setOpenPopover(null);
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
                    setOpenPopover(null);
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
                    setOpenPopover(null);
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
                  setOpenPopover(null);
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
                  setOpenPopover(null);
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
      </div>
    </header>
  );
};
