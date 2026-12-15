import React, { useState, useEffect, useRef } from 'react';
import { ActiveTab, PatternData, PortalView, SaveSyncStatus, UserProfile } from '../types';
import {
  Download,
  Upload,
  BookmarkPlus,
  Maximize2,
  Minimize2,
  Layers,
  Sliders,
  Grid,
  FolderKanban,
  Activity,
  Table2,
  MoreHorizontal,
  LogOut,
  ShieldCheck,
  Clock,
  Globe,
  BookOpen,
  Check,
  Loader2,
  AlertTriangle,
  Save,
  Search,
  Shield,
} from 'lucide-react';

interface NavbarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  currentPattern: PatternData;
  allPatterns?: PatternData[];
  onSelectPattern?: (pattern: PatternData) => void;
  onOpenExport: () => void;
  onOpenImport: () => void;
  onOpenSafetySettings?: () => void;
  onOpenSaveToLibrary?: () => void;
  onOpenCommandPalette?: () => void;
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  fabricWidthCm?: number;
  onChangeFabricWidth?: (widthCm: number) => void;
  isSyncing?: boolean;
  saveStatus?: SaveSyncStatus;
  hasUnsavedChanges?: boolean;
  onSaveWorkspace?: () => void;
  onLogout?: () => void;
  isAdmin?: boolean;
  isDemoMode?: boolean;
  demoRemainingLabel?: string;
  userProfile?: UserProfile | null;
  onOpenPortal?: (view: PortalView) => void;
}

const BASE_NAV_TABS: {
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  renderIcon: () => React.ReactNode;
}[] = [
  {
    id: 'simulation',
    label: 'Simülasyon',
    mobileLabel: 'Simül.',
    renderIcon: () => <Layers className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />,
  },
  {
    id: 'editor',
    label: 'Editör',
    mobileLabel: 'Editör',
    renderIcon: () => <Grid className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />,
  },
  {
    id: 'library',
    label: 'Kütüphane',
    mobileLabel: 'Desenler',
    renderIcon: () => <FolderKanban className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />,
  },
  {
    id: 'machine',
    label: 'Makine',
    mobileLabel: 'Makine',
    renderIcon: () => <Sliders className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />,
  },
  {
    id: 'analysis',
    label: 'Analiz',
    mobileLabel: 'Analiz',
    renderIcon: () => <Activity className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />,
  },
  {
    id: 'table',
    label: 'Tablo',
    mobileLabel: 'Tablo',
    renderIcon: () => <Table2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />,
  },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  currentPattern,
  allPatterns = [],
  onSelectPattern,
  onOpenExport,
  onOpenImport,
  onOpenSafetySettings,
  onOpenSaveToLibrary,
  onOpenCommandPalette,
  onToggleFullscreen,
  isFullscreen,
  fabricWidthCm = 410,
  onChangeFabricWidth,
  saveStatus = 'idle',
  hasUnsavedChanges = false,
  onSaveWorkspace,
  onLogout,
  isAdmin = false,
  isDemoMode = false,
  demoRemainingLabel,
  userProfile,
  onOpenPortal,
}) => {
  const [widthDraft, setWidthDraft] = useState<string>(String(fabricWidthCm));
  const [widthFocused, setWidthFocused] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const desktopMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!widthFocused) {
      setWidthDraft(String(fabricWidthCm));
    }
  }, [fabricWidthCm, widthFocused]);

  useEffect(() => {
    if (!workspaceMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      const inDesktop = desktopMenuRef.current?.contains(target);
      const inMobile = mobileMenuRef.current?.contains(target);
      if (!inDesktop && !inMobile) {
        setWorkspaceMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWorkspaceMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [workspaceMenuOpen]);

  const safePatterns = Array.isArray(allPatterns)
    ? allPatterns.filter((p): p is PatternData => Boolean(p && p.id))
    : [];

  const handleWidthInputChange = (raw: string) => {
    setWidthDraft(raw);
    if (!onChangeFabricWidth) return;
    const parsed = parseFloat(raw.replace(',', '.'));
    if (!Number.isNaN(parsed) && parsed >= 10 && parsed <= 2000) {
      onChangeFabricWidth(Math.round(parsed * 10) / 10);
    }
  };

  const handleWidthBlur = () => {
    if (!onChangeFabricWidth) return;
    const parsed = parseFloat(widthDraft.replace(',', '.'));
    if (Number.isNaN(parsed)) {
      setWidthDraft(String(fabricWidthCm));
      return;
    }
    const clamped = Math.max(10, Math.min(2000, Math.round(parsed * 10) / 10));
    setWidthDraft(String(clamped));
    if (clamped !== fabricWidthCm) {
      onChangeFabricWidth(clamped);
    }
  };

  const renderWorkspaceDropdown = () => (
    <div className="absolute right-0 mt-1.5 w-60 bg-[#1D2432] border border-[#3D5A80]/70 rounded-xl shadow-2xl py-1.5 z-50 wk-animate-fade">
      {userProfile && (
        <div className="px-3.5 py-2 border-b border-[#324056] mb-1">
          <div className="text-xs font-semibold text-[#F1F5F9] truncate">
            {userProfile.displayName}
          </div>
          <div className="text-[11px] font-mono text-[#98C1D9] truncate">{userProfile.email}</div>
        </div>
      )}

      {onOpenCommandPalette && (
        <button
          type="button"
          onClick={() => {
            setWorkspaceMenuOpen(false);
            onOpenCommandPalette();
          }}
          className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#E2ECF5] hover:bg-[#293241] flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <Search className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Hızlı Arama &amp; Komutlar</span>
          </span>
          <span className="text-[10px] font-mono text-[#7C90AA]">Ctrl+K</span>
        </button>
      )}

      {onOpenSaveToLibrary && (
        <button
          type="button"
          onClick={() => {
            setWorkspaceMenuOpen(false);
            onOpenSaveToLibrary();
          }}
          className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#E0FBFC] hover:bg-[#293241] flex items-center gap-2.5 cursor-pointer"
        >
          <BookmarkPlus className="w-3.5 h-3.5 text-[#98C1D9]" />
          <span>Kütüphaneye Kaydet</span>
        </button>
      )}

      {onOpenSafetySettings && (
        <button
          type="button"
          onClick={() => {
            setWorkspaceMenuOpen(false);
            onOpenSafetySettings();
          }}
          className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#E2ECF5] hover:bg-[#293241] flex items-center gap-2.5 cursor-pointer"
        >
          <Shield className="w-3.5 h-3.5 text-amber-400" />
          <span>Güvenlik Sınırları</span>
        </button>
      )}

      <div className="my-1 border-t border-[#324056]" />

      <button
        type="button"
        onClick={() => {
          setWorkspaceMenuOpen(false);
          onOpenImport();
        }}
        className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#E2ECF5] hover:bg-[#293241] flex items-center gap-2.5 cursor-pointer"
      >
        <Upload className="w-3.5 h-3.5 text-[#98C1D9]" />
        <span>Desen Yükle (JSON)</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setWorkspaceMenuOpen(false);
          onOpenExport();
        }}
        className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#E2ECF5] hover:bg-[#293241] flex items-center gap-2.5 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-[#98C1D9]" />
        <span>Desen İndir (JSON / CSV)</span>
      </button>

      {onToggleFullscreen && (
        <button
          type="button"
          onClick={() => {
            setWorkspaceMenuOpen(false);
            onToggleFullscreen();
          }}
          className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#E2ECF5] hover:bg-[#293241] flex items-center gap-2.5 cursor-pointer"
        >
          {isFullscreen ? (
            <Minimize2 className="w-3.5 h-3.5 text-[#98C1D9]" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5 text-[#98C1D9]" />
          )}
          <span>{isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran'}</span>
        </button>
      )}

      {isAdmin && (
        <>
          <div className="my-1 border-t border-[#324056]" />
          <button
            type="button"
            onClick={() => {
              setWorkspaceMenuOpen(false);
              setActiveTab('admin');
            }}
            className="w-full px-3.5 py-2 text-left text-xs font-semibold text-emerald-300 hover:bg-emerald-950/40 flex items-center gap-2.5 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Yönetici Paneli</span>
          </button>
        </>
      )}

      {onOpenPortal && (
        <>
          <div className="my-1 border-t border-[#324056]" />
          <button
            type="button"
            onClick={() => {
              setWorkspaceMenuOpen(false);
              onOpenPortal('wiki');
            }}
            className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#E2ECF5] hover:bg-[#293241] flex items-center gap-2.5 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Kullanım Kılavuzu</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setWorkspaceMenuOpen(false);
              onOpenPortal('landing');
            }}
            className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#E2ECF5] hover:bg-[#293241] flex items-center gap-2.5 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Ana Sayfa &amp; Paketler</span>
          </button>
        </>
      )}

      {onLogout && (
        <>
          <div className="my-1 border-t border-[#324056]" />
          <button
            type="button"
            onClick={() => {
              setWorkspaceMenuOpen(false);
              onLogout();
            }}
            className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-300 hover:bg-rose-950/50 flex items-center gap-2.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-400" />
            <span>{isDemoMode ? 'Demodan Çık' : 'Güvenli Çıkış'}</span>
          </button>
        </>
      )}
    </div>
  );

  return (
    <>
      <header className="bg-[#293241]/95 backdrop-blur-md border-b border-[#324056] text-[#F1F5F9] sticky top-0 z-40">
        {/* Desktop & Tablet Bar (sm+) */}
        <div className="hidden sm:flex max-w-[1680px] mx-auto px-3 lg:px-4 h-13 items-center justify-between gap-3">
          {/* Zone 1: Brand + Independent Module Navigation */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('simulation')}
              className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer group"
            >
              <span className="w-6 h-6 rounded-md bg-[#3D5A80] border border-[#98C1D9]/40 flex items-center justify-center font-mono text-[11px] font-bold text-[#E0FBFC] group-hover:border-[#E0FBFC]/70 transition-colors">
                W
              </span>
              <span className="font-display text-sm font-bold tracking-tight text-white">
                WARPKNITT
              </span>
            </button>

            <span className="h-4 w-px bg-[#3D5A80]/60 shrink-0" aria-hidden="true" />

            <nav className="flex items-center gap-0.5 overflow-x-auto no-scrollbar" aria-label="Ana menü">
              {BASE_NAV_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#3D5A80] text-[#E0FBFC]'
                        : 'text-[#A7B7CC] hover:text-white hover:bg-[#1D2432]/70'
                    }`}
                  >
                    {tab.renderIcon()}
                    <span>{tab.label}</span>
                  </button>
                );
              })}

              {isAdmin && (
                <>
                  <span className="h-4 w-px bg-[#3D5A80]/50 mx-1 shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => setActiveTab('admin')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'admin' || activeTab === 'logs'
                        ? 'bg-emerald-700 text-white'
                        : 'text-emerald-300/90 hover:text-emerald-200 hover:bg-emerald-950/50'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Yönetim</span>
                  </button>
                </>
              )}
            </nav>
          </div>

          {/* Zone 2: Active Project Context + Clean Manual Save + Overflow Menu */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            {isDemoMode && demoRemainingLabel && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenPortal?.('pricing')}
                  title="15 Dakikalık Demo — Paketleri görmek için tıklayın"
                  className="px-2.5 py-1 rounded-lg bg-[#1D2432] border border-amber-500/50 text-amber-200 text-xs font-mono font-semibold flex items-center gap-1.5 tabular-nums whitespace-nowrap shrink-0 cursor-pointer hover:border-amber-400"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>{demoRemainingLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPortal?.('login')}
                  className="px-2.5 py-1 rounded-lg bg-[#3D5A80] hover:bg-[#4A6C96] text-[#E0FBFC] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Üye Girişi
                </button>
              </div>
            )}

            {safePatterns.length > 0 && onSelectPattern && (
              <select
                id="quick-pattern-select"
                value={currentPattern?.id || ''}
                onChange={(e) => {
                  const found = safePatterns.find((p) => p.id === e.target.value);
                  if (found) onSelectPattern(found);
                }}
                title="Aktif Desen"
                className="h-8 bg-[#1D2432] border border-[#3B4C66] hover:border-[#98C1D9]/60 text-[#F1F5F9] text-xs font-medium rounded-lg px-2.5 focus:outline-none focus:border-[#98C1D9] max-w-[165px] lg:max-w-[205px] truncate cursor-pointer"
              >
                {safePatterns.map((pat) => (
                  <option key={pat.id} value={pat.id}>
                    {pat.title || pat.id} ({Array.isArray(pat.rows) ? pat.rows.length : 0}K)
                  </option>
                ))}
              </select>
            )}

            {onChangeFabricWidth && (
              <div className="hidden xl:flex items-center gap-1.5 h-8 bg-[#1D2432] px-2 rounded-lg border border-[#3B4C66] text-xs shrink-0">
                <span className="text-[11px] text-[#98C1D9] font-medium">En</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={widthDraft}
                  onFocus={() => setWidthFocused(true)}
                  onChange={(e) => handleWidthInputChange(e.target.value)}
                  onBlur={() => {
                    setWidthFocused(false);
                    handleWidthBlur();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                  aria-label="Kumaş Eni (cm)"
                  className="w-12 bg-[#151B26] border border-[#324056] rounded px-1 py-0.5 text-center font-mono font-semibold text-[#E0FBFC] focus:outline-none focus:border-[#98C1D9] tabular-nums text-xs"
                />
                <span className="text-[10px] text-[#7C90AA]">cm</span>
              </div>
            )}

            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                title="Hızlı Arama & Komutlar (Ctrl+K)"
                className="hidden lg:flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#1D2432] hover:bg-[#323E52] border border-[#3B4C66] text-[#A7B7CC] hover:text-[#E0FBFC] text-xs transition-colors cursor-pointer shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-[#98C1D9]" />
                <span className="font-mono text-[10px] text-[#7C90AA]">Ctrl+K</span>
              </button>
            )}

            {/* Clean Unboxed Save State Readout */}
            {(hasUnsavedChanges || saveStatus === 'saving' || saveStatus === 'saved' || saveStatus === 'error') && (
              <span
                title={
                  saveStatus === 'saving'
                    ? 'Ayarlarınız Firebase hesabınıza kaydediliyor...'
                    : saveStatus === 'error'
                    ? 'Kayıt başarısız oldu — Kaydet butonuna tekrar basın'
                    : hasUnsavedChanges
                    ? 'Kaydedilmemiş değişiklikler geçici bellekte tutuluyor. Kalıcı kayıt için Kaydet butonuna basın.'
                    : 'Tüm çalışma alanı ayarları kaydedildi'
                }
                className={`hidden md:inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 px-1 ${
                  saveStatus === 'saving'
                    ? 'text-[#98C1D9]'
                    : saveStatus === 'error'
                    ? 'text-rose-300'
                    : hasUnsavedChanges
                    ? 'text-[#F5A894]'
                    : 'text-emerald-300/90'
                }`}
              >
                {saveStatus === 'saving' && <Loader2 className="w-3 h-3 animate-spin" />}
                {saveStatus === 'error' && <AlertTriangle className="w-3 h-3" />}
                {saveStatus === 'saved' && !hasUnsavedChanges && <Check className="w-3 h-3" />}
                <span>
                  {saveStatus === 'saving'
                    ? 'Kaydediliyor'
                    : saveStatus === 'error'
                    ? 'Hata'
                    : hasUnsavedChanges
                    ? 'Kaydedilmedi'
                    : 'Kaydedildi'}
                </span>
              </span>
            )}

            {/* Explicit Manual KAYDET CTA — Coral accent when dirty, Steel Blue when clean */}
            {onSaveWorkspace && (
              <button
                type="button"
                onClick={onSaveWorkspace}
                disabled={saveStatus === 'saving'}
                title="Tüm ayarları ve seçimleri kalıcı olarak kaydet (Ctrl+S)"
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  hasUnsavedChanges || saveStatus === 'error'
                    ? 'bg-[#EE6C4D] hover:bg-[#F27D60] text-white shadow-sm'
                    : 'bg-[#3D5A80] hover:bg-[#4A6C96] text-[#E0FBFC]'
                }`}
              >
                {saveStatus === 'saving' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Kaydet</span>
              </button>
            )}

            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                title={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran'}
                className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 ${
                  isFullscreen
                    ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                    : 'bg-[#1D2432] text-[#A7B7CC] hover:text-white hover:bg-[#323E52] border-[#3B4C66]'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            {/* Consolidated Workspace Actions Menu (Eliminates 7-icon clutter) */}
            <div className="relative shrink-0" ref={desktopMenuRef}>
              <button
                type="button"
                onClick={() => setWorkspaceMenuOpen((prev) => !prev)}
                aria-label="Çalışma Alanı Menüsü"
                aria-expanded={workspaceMenuOpen}
                title="Dosya, Kütüphane, Kılavuz ve Hesap"
                className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  workspaceMenuOpen
                    ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                    : 'bg-[#1D2432] border-[#3B4C66] text-[#A7B7CC] hover:text-white hover:bg-[#323E52]'
                }`}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
              {workspaceMenuOpen && renderWorkspaceDropdown()}
            </div>
          </div>
        </div>

        {/* Mobile Compact Single-Row Top Bar (< sm) — respects 15% mobile sticky cap */}
        <div className="flex sm:hidden items-center gap-1.5 px-2.5 h-12">
          {safePatterns.length > 0 && onSelectPattern ? (
            <select
              aria-label="Aktif Desen"
              value={currentPattern?.id || ''}
              onChange={(e) => {
                const found = safePatterns.find((p) => p.id === e.target.value);
                if (found) onSelectPattern(found);
              }}
              className="flex-1 min-w-0 h-9 bg-[#1D2432] border border-[#3B4C66] text-[#F1F5F9] text-xs font-semibold rounded-lg px-2.5 focus:outline-none focus:border-[#98C1D9] truncate"
            >
              {safePatterns.map((pat) => (
                <option key={pat.id} value={pat.id}>
                  {pat.title || pat.id} ({Array.isArray(pat.rows) ? pat.rows.length : 0}K)
                </option>
              ))}
            </select>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('simulation')}
              className="flex-1 text-left font-display text-sm font-bold text-white truncate"
            >
              WARPKNITT
            </button>
          )}

          {isDemoMode && demoRemainingLabel && (
            <button
              type="button"
              onClick={() => onOpenPortal?.('pricing')}
              className="h-9 px-2 rounded-lg bg-[#1D2432] border border-amber-500/60 text-amber-200 font-mono text-[11px] font-bold tabular-nums shrink-0"
            >
              {demoRemainingLabel}
            </button>
          )}

          {onSaveWorkspace && (
            <button
              type="button"
              onClick={onSaveWorkspace}
              disabled={saveStatus === 'saving'}
              aria-label="Ayarları Kaydet"
              className={`h-9 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0 ${
                hasUnsavedChanges || saveStatus === 'error'
                  ? 'bg-[#EE6C4D] active:bg-[#D95A3C] text-white'
                  : 'bg-[#3D5A80] active:bg-[#334D6E] text-[#E0FBFC]'
              }`}
            >
              {saveStatus === 'saving' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{hasUnsavedChanges ? 'Kaydet*' : 'Kaydet'}</span>
            </button>
          )}

          <div className="relative shrink-0" ref={mobileMenuRef}>
            <button
              type="button"
              onClick={() => setWorkspaceMenuOpen((prev) => !prev)}
              aria-label="Diğer İşlemler"
              aria-expanded={workspaceMenuOpen}
              className="w-9 h-9 flex items-center justify-center bg-[#1D2432] border border-[#3B4C66] rounded-lg text-[#E2ECF5] active:bg-[#323E52]"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {workspaceMenuOpen && renderWorkspaceDropdown()}
          </div>
        </div>

        {activeTab === 'editor' && (
          <div
            id="editor-header-slot"
            className="border-t border-[#324056] px-2 sm:px-3 py-1.5 bg-[#1D2432]"
          />
        )}
      </header>

      {/* Fixed Mobile Bottom Navigation Bar (< sm) — 48px+ touch targets */}
      <nav
        aria-label="Alt menü"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-[#293241]/95 backdrop-blur-md border-t border-[#324056] pb-safe"
      >
        <div className="grid grid-cols-6">
          {BASE_NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[52px] px-1 transition-colors ${
                  isActive ? 'text-[#E0FBFC]' : 'text-[#A7B7CC] active:text-white'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-b-full bg-[#EE6C4D]" />
                )}
                {tab.renderIcon()}
                <span className="text-[10px] font-semibold leading-tight truncate max-w-full">
                  {tab.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
