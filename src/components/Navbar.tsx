import React, { useEffect, useRef, useState } from 'react';
import { ActiveTab, PatternData, PortalView, SaveSyncStatus, SimulationEngineMode, UserProfile } from '../types';
import { NumericInput } from './common/NumericInput';
import {
  Download,
  Upload,
  ShieldAlert,
  BookmarkPlus,
  Cpu,
  Sliders,
  Maximize2,
  Minimize2,
  Library,
  BarChart3,
  Table2,
  Edit3,
  MoreHorizontal,
  LogOut,
  ShieldCheck,
  BookOpen,
  Home,
  CreditCard,
  Clock,
  Save,
  Loader2,
  Check,
  AlertCircle,
  Search,
  ChevronDown,
  Box,
  Cog,
  LayoutTemplate,
  Settings,
} from 'lucide-react';

interface NavbarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  currentPattern: PatternData;
  allPatterns: PatternData[];
  onSelectPattern: (pattern: PatternData) => void;
  onOpenExport: () => void;
  onOpenImport: () => void;
  onOpenSafetySettings: () => void;
  onOpenSaveToLibrary: () => void;
  onOpenCommandPalette?: () => void;
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  fabricWidthCm: number;
  onChangeFabricWidth: (widthCm: number) => void;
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
  simEngineMode?: SimulationEngineMode;
  onSelectSimEngineMode?: (mode: SimulationEngineMode) => void;
}

export interface CadNavTabDef {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const CAD_MODULE_TABS: CadNavTabDef[] = [
  { id: 'simulation', label: 'Simülasyon', shortLabel: 'Simülasyon', icon: Cpu },
  { id: 'editor', label: 'Desen Editörü', shortLabel: 'Editör', icon: Edit3 },
  { id: 'library', label: 'Kütüphane', shortLabel: 'Kütüphane', icon: Library },
  { id: 'machine', label: 'Makine & Plan', shortLabel: 'Makine', icon: Sliders },
  { id: 'analysis', label: 'Analiz & Gerilim', shortLabel: 'Analiz', icon: BarChart3 },
  { id: 'table', label: 'Desen Tablosu', shortLabel: 'Tablo', icon: Table2 },
];

type CadTopMenuId = 'file' | 'view' | 'tools' | 'account' | null;

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  currentPattern,
  allPatterns,
  onSelectPattern,
  onOpenExport,
  onOpenImport,
  onOpenSafetySettings,
  onOpenSaveToLibrary,
  onOpenCommandPalette,
  onToggleFullscreen,
  isFullscreen = false,
  fabricWidthCm,
  onChangeFabricWidth,
  isSyncing = false,
  saveStatus = 'idle',
  hasUnsavedChanges = false,
  onSaveWorkspace,
  onLogout,
  isAdmin = false,
  isDemoMode = false,
  demoRemainingLabel,
  userProfile,
  onOpenPortal,
  simEngineMode = 'standard_2d',
  onSelectSimEngineMode,
}) => {
  const [openMenu, setOpenMenu] = useState<CadTopMenuId>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const isSaving = saveStatus === 'saving' || isSyncing;

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openMenu]);

  const toggleMenu = (id: Exclude<CadTopMenuId, null>) => {
    setOpenMenu((prev) => (prev === id ? null : id));
  };

  const handlePickViewMode = (mode: SimulationEngineMode) => {
    setOpenMenu(null);
    setActiveTab('simulation');
    onSelectSimEngineMode?.(mode);
  };

  const saveLabel = isSaving
    ? 'Kaydediliyor...'
    : saveStatus === 'error'
    ? 'Kayıt Hatası'
    : hasUnsavedChanges
    ? 'Kaydedilmemiş'
    : saveStatus === 'saved'
    ? 'Kaydedildi'
    : 'Hazır';

  const saveToneClass =
    saveStatus === 'error'
      ? 'text-rose-400'
      : hasUnsavedChanges
      ? 'text-[#F5A894]'
      : saveStatus === 'saved'
      ? 'text-emerald-400'
      : 'text-[#A7B7CC]';

  const activeModuleMeta =
    activeTab === 'admin'
      ? { label: 'Yönetici Konsolu' }
      : activeTab === 'settings'
      ? { label: 'Ayarlar & Hesap' }
      : CAD_MODULE_TABS.find((t) => t.id === activeTab) || CAD_MODULE_TABS[0];

  return (
    <>
      <header
        ref={menuContainerRef}
        className="bg-[#293241] border-b border-[#324056] sticky top-0 z-40 select-none"
      >
        <div className="w-full px-2.5 sm:px-3.5 h-12 flex items-center justify-between gap-2">
          {/* LEFT: CAD Brand + Classic CAD Pull-Down Menu Bar (Dosya · Görünüm · Araçlar · Ayarlar) */}
          <div className="flex items-center gap-1.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('simulation')}
              title="WARPKNITT CAD Studio"
              className="flex items-center gap-2 pr-1.5 py-1 rounded-lg hover:bg-[#323E52] transition-colors cursor-pointer shrink-0"
            >
              <span className="w-7 h-7 rounded-lg bg-[#3D5A80] border border-[#98C1D9]/35 flex items-center justify-center text-[#E0FBFC] font-mono text-xs font-bold">
                WK
              </span>
              <span className="hidden md:inline font-display text-sm font-bold tracking-wide text-[#F1F5F9]">
                WARPKNITT
              </span>
            </button>

            <span className="hidden sm:inline-block h-5 w-px bg-[#3B4C66] mx-0.5" aria-hidden="true" />

            {/* Desktop CAD Pull-down Menus */}
            <nav className="hidden sm:flex items-center gap-1 text-[13px]" aria-label="CAD Üst Menü">
              {/* DOSYA */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => toggleMenu('file')}
                  aria-expanded={openMenu === 'file'}
                  className={`h-8 px-3 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    openMenu === 'file'
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#D6E3F0] hover:bg-[#323E52] hover:text-white'
                  }`}
                >
                  <span>Dosya</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                </button>
                {openMenu === 'file' && (
                  <div className="absolute left-0 top-full mt-1 w-60 bg-[#1D2432] border border-[#3D5A80]/70 rounded-xl shadow-2xl py-1.5 z-50 wk-animate-fade">
                    {onSaveWorkspace && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onSaveWorkspace();
                        }}
                        disabled={isSaving}
                        className="w-full px-3 py-2 text-left text-xs font-semibold text-[#F1F5F9] hover:bg-[#293241] flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <span className="flex items-center gap-2">
                          <Save className="w-3.5 h-3.5 text-[#EE6C4D]" />
                          <span>Çalışma Alanını Kaydet</span>
                        </span>
                        <kbd className="text-[10px] font-mono text-[#7C90AA]">Ctrl+S</kbd>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenSaveToLibrary();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5 text-[#98C1D9]" />
                      <span>Kütüphaneye Farklı Kaydet</span>
                    </button>
                    <div className="my-1 border-t border-[#253042]" />
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenImport();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#98C1D9]" />
                      <span>Desen İçe Aktar (JSON/CSV)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenExport();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#98C1D9]" />
                      <span>Desen Dışa Aktar</span>
                    </button>
                    {onOpenPortal && (
                      <>
                        <div className="my-1 border-t border-[#253042]" />
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenPortal('landing');
                          }}
                          className="w-full px-3 py-2 text-left text-xs text-[#A7B7CC] hover:text-white hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                        >
                          <Home className="w-3.5 h-3.5 text-[#98C1D9]" />
                          <span>Ana Sayfa / Portal</span>
                        </button>
                      </>
                    )}
                    {onLogout && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onLogout();
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-rose-300 hover:bg-rose-950/50 flex items-center gap-2 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Oturumu Kapat</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* GÖRÜNÜM (All GPU View Modes) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => toggleMenu('view')}
                  aria-expanded={openMenu === 'view'}
                  className={`h-8 px-3 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    openMenu === 'view'
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#D6E3F0] hover:bg-[#323E52] hover:text-white'
                  }`}
                >
                  <span>Görünüm</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                </button>
                {openMenu === 'view' && (
                  <div className="absolute left-0 top-full mt-1 w-60 bg-[#1D2432] border border-[#3D5A80]/70 rounded-xl shadow-2xl py-1.5 z-50 wk-animate-fade">
                    <div className="px-3 py-1 text-[11px] font-semibold text-[#7C90AA]">
                      Simülasyon Görünümleri
                    </div>
                    {[
                      { id: 'standard_2d' as const, label: 'Kumaş 2D', icon: LayoutTemplate },
                      { id: 'gpu_2d' as const, label: 'Vektör 2D', icon: Cpu },
                      { id: 'fabric_3d' as const, label: '3D Kumaş', icon: Box },
                      { id: 'kinematics_3d' as const, label: '3D Tarak & İğne', icon: Cog },
                    ].map((vm) => {
                      const VmIcon = vm.icon;
                      const isCurrent = activeTab === 'simulation' && simEngineMode === vm.id;
                      return (
                        <button
                          key={vm.id}
                          type="button"
                          onClick={() => handlePickViewMode(vm.id)}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            isCurrent
                              ? 'bg-[#3D5A80]/40 text-[#E0FBFC] font-semibold'
                              : 'text-[#F1F5F9] hover:bg-[#293241]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <VmIcon className="w-3.5 h-3.5 text-[#98C1D9]" />
                            <span>{vm.label}</span>
                          </span>
                          {isCurrent && <Check className="w-3.5 h-3.5 text-[#E0FBFC]" />}
                        </button>
                      );
                    })}
                    <div className="my-1 border-t border-[#253042]" />
                    {onOpenCommandPalette && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onOpenCommandPalette();
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Search className="w-3.5 h-3.5 text-[#98C1D9]" />
                          <span>Komut Paleti</span>
                        </span>
                        <kbd className="text-[10px] font-mono text-[#7C90AA]">Ctrl+K</kbd>
                      </button>
                    )}
                    {onToggleFullscreen && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onToggleFullscreen();
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                      >
                        {isFullscreen ? (
                          <Minimize2 className="w-3.5 h-3.5 text-[#98C1D9]" />
                        ) : (
                          <Maximize2 className="w-3.5 h-3.5 text-[#98C1D9]" />
                        )}
                        <span>{isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran Modu'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* ARAÇLAR */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => toggleMenu('tools')}
                  aria-expanded={openMenu === 'tools'}
                  className={`h-8 px-3 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    openMenu === 'tools'
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#D6E3F0] hover:bg-[#323E52] hover:text-white'
                  }`}
                >
                  <span>Araçlar</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                </button>
                {openMenu === 'tools' && (
                  <div className="absolute left-0 top-full mt-1 w-60 bg-[#1D2432] border border-[#3D5A80]/70 rounded-xl shadow-2xl py-1.5 z-50 wk-animate-fade">
                    <div className="px-3 py-1 text-[11px] font-semibold text-[#7C90AA]">
                      CAD Çalışma Modülleri
                    </div>
                    {CAD_MODULE_TABS.map((mod) => {
                      const ModIcon = mod.icon;
                      const isCurrent = activeTab === mod.id;
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            setActiveTab(mod.id);
                          }}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            isCurrent
                              ? 'bg-[#3D5A80]/40 text-[#E0FBFC] font-semibold'
                              : 'text-[#F1F5F9] hover:bg-[#293241]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <ModIcon className="w-3.5 h-3.5 text-[#98C1D9]" />
                            <span>{mod.label}</span>
                          </span>
                          {isCurrent && <Check className="w-3.5 h-3.5 text-[#E0FBFC]" />}
                        </button>
                      );
                    })}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          setActiveTab('admin');
                        }}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                          activeTab === 'admin'
                            ? 'bg-[#3D5A80]/40 text-[#E0FBFC] font-semibold'
                            : 'text-[#F1F5F9] hover:bg-[#293241]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#98C1D9]" />
                          <span>Yönetici Konsolu</span>
                        </span>
                        {activeTab === 'admin' && <Check className="w-3.5 h-3.5 text-[#E0FBFC]" />}
                      </button>
                    )}
                    <div className="my-1 border-t border-[#253042]" />
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenSafetySettings();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-[#EE6C4D]" />
                      <span>Emniyet &amp; İğne Sınırları</span>
                    </button>
                    {onOpenPortal && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenPortal('wiki');
                          }}
                          className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-[#98C1D9]" />
                          <span>Kullanım Kılavuzu</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenPortal('pricing');
                          }}
                          className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5 text-[#98C1D9]" />
                          <span>Paketler &amp; Lisans</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Direct AYARLAR button */}
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setActiveTab('settings');
                }}
                className={`h-8 px-3 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'settings'
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'text-[#D6E3F0] hover:bg-[#323E52] hover:text-white'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Ayarlar</span>
              </button>
            </nav>

            {/* Active Module Breadcrumb Tag */}
            <span className="hidden xl:inline-flex items-center gap-1.5 ml-1 pl-2.5 border-l border-[#3B4C66] text-xs font-semibold text-[#98C1D9] whitespace-nowrap">
              <span>{activeModuleMeta.label}</span>
            </span>
          </div>

          {/* CENTER / RIGHT: Pattern Document Bar + Fabric Width + Quick Search + Manual Save */}
          <div className="flex items-center gap-1.5 min-w-0">
            {/* Active Pattern Document Picker */}
            <select
              value={currentPattern.id}
              onChange={(e) => {
                const found = allPatterns.find((p) => p.id === e.target.value);
                if (found) onSelectPattern(found);
              }}
              aria-label="Aktif Desen"
              title={currentPattern.title}
              className="h-7.5 bg-[#151B26] border border-[#324056] hover:border-[#4A6C96] rounded-md px-2 text-xs text-[#F1F5F9] font-medium focus:outline-none focus:border-[#98C1D9] cursor-pointer max-w-[130px] sm:max-w-[175px] md:max-w-[210px] truncate"
            >
              {allPatterns.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#1D2432] text-[#F1F5F9]">
                  {p.title}
                </option>
              ))}
            </select>

            {/* Fabric Width cm */}
            <div
              className="hidden md:flex items-center gap-1 h-7.5 bg-[#151B26] border border-[#324056] rounded-md px-2 text-xs shrink-0"
              title="Kumaş Çalışma Eni (cm)"
            >
              <span className="text-[#7C90AA] font-medium">En</span>
              <NumericInput
                value={fabricWidthCm}
                min={50}
                max={600}
                integer
                fallbackValue={410}
                onChange={onChangeFabricWidth}
                ariaLabel="Kumaş Eni (cm)"
                className="w-10 bg-transparent text-right font-mono font-bold text-[#E0FBFC] focus:outline-none tabular-nums"
              />
              <span className="text-[#7C90AA] text-[11px]">cm</span>
            </div>

            {/* Command Palette Shortcut */}
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                title="Komut Paleti (Ctrl+K)"
                className="hidden lg:flex items-center gap-1.5 h-7.5 px-2 bg-[#151B26] hover:bg-[#1D2432] border border-[#324056] rounded-md text-xs text-[#A7B7CC] hover:text-[#E0FBFC] cursor-pointer transition-colors shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-[#98C1D9]" />
                <kbd className="font-mono text-[10px] text-[#7C90AA]">Ctrl+K</kbd>
              </button>
            )}

            {/* Demo Remaining Time */}
            {isDemoMode && demoRemainingLabel && (
              <span
                className="hidden xl:inline-flex items-center gap-1 text-[11px] font-mono text-[#F5A894] tabular-nums whitespace-nowrap shrink-0 px-1"
                title="15 dakikalık demo kalan süre"
              >
                <Clock className="w-3 h-3" />
                <span>{demoRemainingLabel}</span>
              </span>
            )}

            {/* Unboxed Save State Text */}
            <span
              className={`hidden xl:inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 px-1 ${saveToneClass}`}
            >
              {isSaving ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : saveStatus === 'error' ? (
                <AlertCircle className="w-3 h-3" />
              ) : !hasUnsavedChanges && saveStatus === 'saved' ? (
                <Check className="w-3 h-3" />
              ) : null}
              <span>{saveLabel}</span>
            </span>

            {/* Manual Save CTA (Strictly manual save only) */}
            {onSaveWorkspace && (
              <button
                type="button"
                onClick={onSaveWorkspace}
                disabled={isSaving}
                title={
                  hasUnsavedChanges
                    ? 'Kaydedilmemiş değişiklikleri buluta kaydet (Ctrl+S)'
                    : 'Çalışma alanını manuel kaydet (Ctrl+S)'
                }
                className={`h-7.5 px-2.5 sm:px-3 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  hasUnsavedChanges
                    ? 'bg-[#EE6C4D] hover:bg-[#F27D60] text-white'
                    : 'bg-[#3D5A80] hover:bg-[#4A6C96] text-[#E0FBFC]'
                }`}
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Save className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Kaydet</span>
              </button>
            )}

            {/* Fullscreen Toggle */}
            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                title={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran'}
                className="hidden sm:flex items-center justify-center w-8 h-8 rounded-lg bg-[#151B26] hover:bg-[#323E52] border border-[#324056] text-[#A7B7CC] hover:text-white cursor-pointer transition-colors shrink-0"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            )}

            {/* Mobile Quick Settings Shortcut (< sm) */}
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                setActiveTab('settings');
              }}
              aria-label="Ayarlar"
              title="Ayarlar & Renk Paletleri"
              className={`sm:hidden flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                activeTab === 'settings'
                  ? 'bg-[#3D5A80] border-[#98C1D9] text-[#E0FBFC]'
                  : 'bg-[#151B26] border-[#324056] text-[#A7B7CC] hover:text-white'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Mobile Quick Menu / Account Overflow */}
            <div className="relative">
              <button
                type="button"
                onClick={() => toggleMenu('account')}
                aria-label="Hesap ve hızlı işlemler"
                title={userProfile?.email || 'Menü'}
                className={`h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  openMenu === 'account'
                    ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                    : 'bg-[#151B26] border-[#324056] text-[#A7B7CC] hover:text-white hover:bg-[#323E52]'
                }`}
              >
                <MoreHorizontal className="w-4 h-4 shrink-0" />
                {userProfile?.displayName && (
                  <span className="hidden 2xl:inline max-w-[110px] truncate text-[#E2ECF5] font-semibold">
                    {userProfile.displayName}
                  </span>
                )}
              </button>

              {openMenu === 'account' && (
                <div className="absolute right-0 top-full mt-1 w-64 bg-[#1D2432] border border-[#3D5A80]/70 rounded-xl shadow-2xl py-1.5 z-50 wk-animate-fade">
                  {userProfile && (
                    <div className="px-3 py-2 border-b border-[#253042]">
                      <div className="text-xs font-bold text-[#F1F5F9] truncate">
                        {userProfile.displayName || 'Kullanıcı'}
                      </div>
                      <div className="text-[11px] font-mono text-[#7C90AA] truncate">
                        {userProfile.email}
                      </div>
                      {isDemoMode && demoRemainingLabel && (
                        <div className="text-[11px] font-mono text-[#F5A894] mt-1">
                          Demo Süresi: {demoRemainingLabel}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Mobile Fabric Width Control */}
                  <div className="md:hidden px-3 py-2 border-b border-[#253042] flex items-center justify-between gap-2">
                    <span className="text-xs text-[#A7B7CC]">Kumaş Eni (cm)</span>
                    <NumericInput
                      value={fabricWidthCm}
                      min={50}
                      max={600}
                      integer
                      fallbackValue={410}
                      onChange={onChangeFabricWidth}
                      ariaLabel="Kumaş Eni (cm)"
                      className="w-16 h-7 bg-[#151B26] border border-[#324056] rounded px-2 text-right font-mono text-xs font-bold text-[#E0FBFC]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setActiveTab('settings');
                    }}
                    className="w-full px-3 py-2.5 text-left text-xs font-semibold text-[#E0FBFC] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-[#EE6C4D]" />
                    <span>Ayarlar, Temalar &amp; Hesap</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenSaveToLibrary();
                    }}
                    className="w-full px-3 py-2.5 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                  >
                    <BookmarkPlus className="w-4 h-4 text-[#98C1D9]" />
                    <span>Kütüphaneye Kaydet</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenSafetySettings();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-[#EE6C4D]" />
                    <span>Emniyet &amp; İğne Sınırları</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenImport();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#98C1D9]" />
                    <span>İçe Aktar (JSON/CSV)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenExport();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#98C1D9]" />
                    <span>Dışa Aktar</span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        setActiveTab('admin');
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-[#E0FBFC] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-[#98C1D9]" />
                      <span>Yönetici Konsolu</span>
                    </button>
                  )}

                  {onOpenPortal && (
                    <>
                      <div className="my-1 border-t border-[#253042]" />
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onOpenPortal('wiki');
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-[#A7B7CC] hover:text-white hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-[#98C1D9]" />
                        <span>Kullanım Kılavuzu</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onOpenPortal('landing');
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-[#A7B7CC] hover:text-white hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                      >
                        <Home className="w-3.5 h-3.5 text-[#98C1D9]" />
                        <span>Ana Sayfa / Portal</span>
                      </button>
                    </>
                  )}

                  {onLogout && (
                    <>
                      <div className="my-1 border-t border-[#253042]" />
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onLogout();
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-rose-300 hover:bg-rose-950/50 flex items-center gap-2 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Oturumu Kapat</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* MOBILE BOTTOM CAD MODULE BAR (< sm) */}
      <nav
        aria-label="Mobil CAD Modülleri"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#1D2432]/96 border-t border-[#324056] pb-safe"
      >
        <div className="grid grid-cols-6 gap-0.5 px-1 py-1">
          {CAD_MODULE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[46px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'text-[#A7B7CC] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full px-0.5">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};

interface CadLeftRailProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  isAdmin?: boolean;
  onOpenSafetySettings: () => void;
  onOpenPortal?: (view: PortalView) => void;
  onLogout?: () => void;
}

/**
 * Persistent Desktop Far-Left CAD Activity / Module Dock Rail
 * Mirrors professional CAD suites (AutoCAD / SolidWorks / Blender) so every workspace
 * module is reachable via a slim vertical dock while keeping maximum vertical canvas space.
 */
export const CadLeftRail: React.FC<CadLeftRailProps> = ({
  activeTab,
  setActiveTab,
  isAdmin = false,
  onOpenSafetySettings,
  onOpenPortal,
  onLogout,
}) => {
  return (
    <aside
      aria-label="CAD Modül Çubuğu"
      className="hidden sm:flex flex-col justify-between items-center w-[76px] shrink-0 bg-[#19202D] border-r border-[#324056] sticky top-12 h-[calc(100vh-48px)] py-2.5 px-1.5 select-none z-30"
    >
      {/* Primary CAD Modules */}
      <div className="flex flex-col items-center gap-1 w-full">
        {CAD_MODULE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              title={tab.label}
              aria-current={active ? 'page' : undefined}
              className={`w-full py-2 px-1 rounded-lg flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/45'
                  : 'text-[#A7B7CC] hover:text-[#F1F5F9] hover:bg-[#242E40] border border-transparent'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="leading-tight truncate max-w-full">{tab.shortLabel}</span>
            </button>
          );
        })}

        <div className="w-9 h-px bg-[#324056] my-1" />

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          title="Ayarlar, Renk Paletleri & Hesap"
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          className={`w-full py-2 px-1 rounded-lg flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/45'
              : 'text-[#A7B7CC] hover:text-[#F1F5F9] hover:bg-[#242E40] border border-transparent'
          }`}
        >
          <Settings className="w-[18px] h-[18px] shrink-0" />
          <span className="leading-tight truncate max-w-full">Ayarlar</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            title="Yönetici Konsolu"
            aria-current={activeTab === 'admin' ? 'page' : undefined}
            className={`w-full py-2 px-1 rounded-lg flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              activeTab === 'admin'
                ? 'bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/45'
                : 'text-[#98C1D9] hover:text-white hover:bg-[#242E40] border border-transparent'
            }`}
          >
            <ShieldCheck className="w-[18px] h-[18px] shrink-0" />
            <span className="leading-tight truncate max-w-full">Yönetim</span>
          </button>
        )}
      </div>

      {/* Bottom CAD Quick Utilities */}
      <div className="flex flex-col items-center gap-1 w-full pt-2 border-t border-[#253042]">
        <button
          type="button"
          onClick={onOpenSafetySettings}
          title="Emniyet & İğne Sınırları"
          className="w-full py-1.5 rounded-lg flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#A7B7CC] hover:text-[#F1F5F9] hover:bg-[#242E40] transition-colors cursor-pointer"
        >
          <ShieldAlert className="w-4 h-4 text-[#EE6C4D]" />
          <span className="leading-none">Emniyet</span>
        </button>

        {onOpenPortal && (
          <button
            type="button"
            onClick={() => onOpenPortal('wiki')}
            title="Kullanım Kılavuzu"
            className="w-full py-1.5 rounded-lg flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#A7B7CC] hover:text-[#F1F5F9] hover:bg-[#242E40] transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-[#98C1D9]" />
            <span className="leading-none">Kılavuz</span>
          </button>
        )}

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            title="Oturumu Kapat"
            className="w-full py-1.5 rounded-lg flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#A7B7CC] hover:text-rose-300 hover:bg-rose-950/40 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="leading-none">Çıkış</span>
          </button>
        )}
      </div>
    </aside>
  );
};
