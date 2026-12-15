import React, { useState, useEffect, useRef } from 'react';
import { ActiveTab, PatternData, PortalView, UserProfile } from '../types';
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
  MoreVertical,
  LogOut,
  ShieldCheck,
  Clock,
  Globe,
  BookOpen,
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
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  fabricWidthCm?: number;
  onChangeFabricWidth?: (widthCm: number) => void;
  isSyncing?: boolean;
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
  renderIcon: (active: boolean) => React.ReactNode;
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
  onOpenSaveToLibrary,
  onToggleFullscreen,
  isFullscreen,
  fabricWidthCm = 410,
  onChangeFabricWidth,
  onLogout,
  isAdmin = false,
  isDemoMode = false,
  demoRemainingLabel,
  userProfile,
  onOpenPortal,
}) => {
  const [widthDraft, setWidthDraft] = useState<string>(String(fabricWidthCm));
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setWidthDraft(String(fabricWidthCm));
  }, [fabricWidthCm]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [mobileMenuOpen]);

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

  return (
    <>
      <header className="bg-[#0F172A]/95 backdrop-blur-md border-b border-slate-800 text-slate-100 sticky top-0 z-40">
        {/* Desktop & Tablet Bar (sm+) */}
        <div className="hidden sm:flex max-w-[1600px] mx-auto px-3 h-12 items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('simulation')}
              className="text-sm font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              WARPKNITT
            </button>

            <span className="text-slate-700">|</span>

            <nav className="flex items-center gap-0.5 overflow-x-auto no-scrollbar" aria-label="Ana menü">
              {BASE_NAV_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/80'
                    }`}
                  >
                    {tab.renderIcon(isActive)}
                    <span>{tab.label}</span>
                  </button>
                );
              })}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    activeTab === 'admin' || activeTab === 'logs'
                      ? 'bg-emerald-600 text-white'
                      : 'text-emerald-400 hover:text-emerald-300 hover:bg-emerald-950/50'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Yönetim</span>
                </button>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 min-w-0 shrink-0">
            {isDemoMode && demoRemainingLabel && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenPortal?.('pricing')}
                  title="15 Dakikalık Demo — Paketleri görmek için tıklayın"
                  className="px-2.5 py-1 rounded-lg bg-amber-950/70 border border-amber-700/80 text-amber-300 text-xs font-mono font-semibold flex items-center gap-1.5 tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Demo · {demoRemainingLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPortal?.('login')}
                  title="Üye Girişi"
                  className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Üye Girişi
                </button>
              </>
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
                className="bg-[#111827] border border-slate-700 hover:border-slate-600 text-white text-xs font-medium rounded-lg px-2 py-1.5 focus:outline-none focus:border-sky-500 max-w-[170px] lg:max-w-[210px] truncate cursor-pointer"
              >
                {safePatterns.map((pat) => (
                  <option key={pat.id} value={pat.id}>
                    {pat.title || pat.id} ({Array.isArray(pat.rows) ? pat.rows.length : 0}K)
                  </option>
                ))}
              </select>
            )}

            {onChangeFabricWidth && (
              <div className="hidden lg:flex items-center gap-1 bg-[#111827] px-2 py-1 rounded-lg border border-slate-700 text-xs shrink-0">
                <span className="text-[11px] text-slate-400">En</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={widthDraft}
                  onChange={(e) => handleWidthInputChange(e.target.value)}
                  onBlur={handleWidthBlur}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                  aria-label="Kumaş Eni (cm)"
                  className="w-12 bg-[#0B0F17] border border-slate-700 rounded px-1 py-0.5 text-center font-mono font-bold text-emerald-400 focus:outline-none focus:border-sky-500 tabular-nums text-xs"
                />
                <span className="text-[10px] text-slate-500">cm</span>
              </div>
            )}

            {onOpenSaveToLibrary && (
              <button
                type="button"
                onClick={onOpenSaveToLibrary}
                title={isDemoMode ? 'Demo modunda kayıt kapalı — Paketleri inceleyin' : 'Kaydet'}
                className="px-2.5 py-1.5 bg-sky-600 hover:bg-sky-500 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Kaydet</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenImport}
              title="Dosya Yükle (JSON)"
              className="p-1.5 bg-[#111827] hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onOpenExport}
              title="Dosya İndir (JSON / CSV)"
              className="p-1.5 bg-[#111827] hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
            </button>

            {onOpenPortal && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenPortal('wiki')}
                  title="Kullanım Kılavuzu & Wiki"
                  className="p-1.5 bg-[#111827] hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded-lg transition-colors cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPortal('landing')}
                  title="Ana Sayfa / Portal"
                  className="p-1.5 bg-[#111827] hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded-lg transition-colors cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                title={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran'}
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  isFullscreen
                    ? 'bg-sky-600 text-white border-sky-500'
                    : 'bg-[#111827] text-slate-300 hover:text-white hover:bg-slate-800 border-slate-700'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title={
                  userProfile
                    ? `Güvenli Çıkış (${userProfile.email})`
                    : isDemoMode
                    ? 'Demodan Çık'
                    : 'Güvenli Çıkış'
                }
                className="p-1.5 bg-[#111827] hover:bg-rose-950/80 text-slate-300 hover:text-rose-300 border border-slate-700 hover:border-rose-800 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Mobile Compact Single-Row Top Bar (< sm) */}
        <div className="flex sm:hidden items-center gap-1.5 px-2 h-12">
          {safePatterns.length > 0 && onSelectPattern ? (
            <select
              aria-label="Aktif Desen"
              value={currentPattern?.id || ''}
              onChange={(e) => {
                const found = safePatterns.find((p) => p.id === e.target.value);
                if (found) onSelectPattern(found);
              }}
              className="flex-1 min-w-0 h-9 bg-[#111827] border border-slate-700 text-white text-xs font-semibold rounded-lg px-2 focus:outline-none focus:border-sky-500 truncate"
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
              className="flex-1 text-left text-xs font-bold text-white truncate"
            >
              WARPKNITT
            </button>
          )}

          {isDemoMode && demoRemainingLabel && (
            <button
              type="button"
              onClick={() => onOpenPortal?.('pricing')}
              className="h-9 px-2 rounded-lg bg-amber-950/80 border border-amber-700 text-amber-300 font-mono text-[11px] font-bold tabular-nums shrink-0"
            >
              {demoRemainingLabel}
            </button>
          )}

          {onOpenSaveToLibrary && (
            <button
              type="button"
              onClick={onOpenSaveToLibrary}
              aria-label="Deseni Kaydet"
              className="h-9 px-2.5 bg-sky-600 active:bg-sky-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Kaydet</span>
            </button>
          )}

          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Diğer İşlemler"
              aria-expanded={mobileMenuOpen}
              className="w-9 h-9 flex items-center justify-center bg-[#111827] border border-slate-700 rounded-lg text-slate-300 active:bg-slate-800"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {mobileMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-48 bg-[#111827] border border-slate-700 rounded-xl shadow-2xl py-1 z-50">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setActiveTab('admin');
                    }}
                    className="w-full px-3 py-2.5 text-left text-xs font-semibold text-emerald-400 hover:bg-slate-800 flex items-center gap-2.5"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Yönetici Paneli</span>
                  </button>
                )}
                {onOpenPortal && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenPortal('wiki');
                      }}
                      className="w-full px-3 py-2.5 text-left text-xs font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5"
                    >
                      <BookOpen className="w-4 h-4 text-sky-400" />
                      <span>Kullanım Kılavuzu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenPortal('landing');
                      }}
                      className="w-full px-3 py-2.5 text-left text-xs font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5"
                    >
                      <Globe className="w-4 h-4 text-slate-400" />
                      <span>Ana Sayfa / Paketler</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenImport();
                  }}
                  className="w-full px-3 py-2.5 text-left text-xs font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Upload className="w-4 h-4 text-slate-400" />
                  <span>Dosya Yükle</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenExport();
                  }}
                  className="w-full px-3 py-2.5 text-left text-xs font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Download className="w-4 h-4 text-sky-400" />
                  <span>Dosya İndir</span>
                </button>
                {onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full px-3 py-2.5 text-left text-xs font-medium text-rose-300 hover:bg-rose-950/60 border-t border-slate-800 flex items-center gap-2.5"
                  >
                    <LogOut className="w-4 h-4 text-rose-400" />
                    <span>{isDemoMode ? 'Demodan Çık' : 'Güvenli Çıkış'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {activeTab === 'editor' && (
          <div
            id="editor-header-slot"
            className="border-t border-slate-800/80 px-1.5 sm:px-2 py-1 bg-[#0F172A]"
          />
        )}
      </header>

      {/* Fixed Mobile Bottom Navigation Bar (< sm) */}
      <nav
        aria-label="Alt menü"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0F172A]/95 backdrop-blur-md border-t border-slate-800 pb-safe"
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
                  isActive ? 'text-sky-400' : 'text-slate-400 active:text-slate-200'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 inset-x-2.5 h-0.5 rounded-b-full bg-sky-500" />
                )}
                {tab.renderIcon(isActive)}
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
