import React, { useEffect, useRef, useState } from 'react';
import {
  ActiveTab,
  PatternData,
  PortalView,
  UserProfile,
} from '../types';
import { NumericInput } from './common/NumericInput';
import {
  Download,
  Upload,
  ShieldAlert,
  Maximize2,
  Minimize2,
  BarChart3,
  Table2,
  LogOut,
  ShieldCheck,
  BookOpen,
  Home,
  CreditCard,
  Clock,
  Search,
  Settings,
  FolderOpen,
  UserCircle2,
  MoreHorizontal,
  X,
  PenTool,
  PlaySquare,
  Factory,
  Target,
  Layers,
} from 'lucide-react';

export interface CadNavTabDef {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  group: 'design' | 'production';
  icon: React.ComponentType<{ className?: string }>;
}

export const DESIGN_MODULE_TABS: CadNavTabDef[] = [
  { id: 'simulation', label: 'Simülasyon', shortLabel: 'Simüle', group: 'design', icon: PlaySquare },
  { id: 'editor', label: 'Desen Editörü', shortLabel: 'Editör', group: 'design', icon: PenTool },
  { id: 'library', label: 'Desen Kütüphanesi', shortLabel: 'Desenler', group: 'design', icon: BookOpen },
];

export const PRODUCTION_MODULE_TABS: CadNavTabDef[] = [
  { id: 'machine', label: 'Makine Profili', shortLabel: 'Makine', group: 'production', icon: Factory },
  { id: 'planner', label: 'Hedef Tel Planlayıcı', shortLabel: 'Hedef Tel', group: 'production', icon: Target },
  { id: 'combs', label: 'Tarak & İplikler', shortLabel: 'Tarak', group: 'production', icon: Layers },
  { id: 'table', label: 'Desen Tablosu', shortLabel: 'Tablo', group: 'production', icon: Table2 },
  { id: 'analysis', label: 'Desen Analizi', shortLabel: 'Analiz', group: 'production', icon: BarChart3 },
];

export const CAD_MODULE_TABS: CadNavTabDef[] = [
  ...DESIGN_MODULE_TABS,
  ...PRODUCTION_MODULE_TABS,
];

type RailPopoverId = 'patterns' | 'profile' | null;

export interface CadLeftRailProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  currentPattern: PatternData;
  allPatterns: PatternData[];
  onSelectPattern: (pattern: PatternData) => void;
  fabricWidthCm: number;
  onChangeFabricWidth: (widthCm: number) => void;
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  onOpenExport: () => void;
  onOpenImport: () => void;
  onOpenSafetySettings: () => void;
  onOpenCommandPalette?: () => void;
  isAdmin?: boolean;
  isDemoMode?: boolean;
  demoRemainingLabel?: string;
  userProfile?: UserProfile | null;
  onOpenPortal?: (view: PortalView) => void;
  onLogout?: () => void;
  brandName?: string;
  logoUrl?: string;
}

/**
 * Compact 64px Left CAD Activity Rail (Desktop) + Mobile Bottom Dock.
 * Grouped into Design (Simüle, Editör, Desenler), Production (Makine, Tablo, Analiz), and System (Ayarlar, Yönetim).
 * Save, Export, and Sub-view Tabs live in CadTopBar.
 */
export const CadLeftRail: React.FC<CadLeftRailProps> = ({
  activeTab,
  setActiveTab,
  currentPattern,
  allPatterns,
  onSelectPattern,
  fabricWidthCm,
  onChangeFabricWidth,
  onToggleFullscreen,
  isFullscreen = false,
  onOpenExport,
  onOpenImport,
  onOpenSafetySettings,
  onOpenCommandPalette,
  isAdmin = false,
  isDemoMode = false,
  demoRemainingLabel,
  userProfile,
  onOpenPortal,
  onLogout,
}) => {
  const [openPopover, setOpenPopover] = useState<RailPopoverId>(null);
  const [patternSearch, setPatternSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const railRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openPopover) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inRail = railRef.current && railRef.current.contains(target);
      const inPopover = popoverRef.current && popoverRef.current.contains(target);
      if (!inRail && !inPopover) {
        setOpenPopover(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPopover(null);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openPopover]);

  const togglePopover = (id: Exclude<RailPopoverId, null>) => {
    setOpenPopover((prev) => (prev === id ? null : id));
    if (id === 'patterns') setPatternSearch('');
  };

  const filteredPatterns = allPatterns.filter((p) => {
    const q = patternSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q) ||
      (p.machine?.gauge || '').toLowerCase().includes(q)
    );
  });


  const profileMenuContent = (onClose: () => void) => (
    <div className="py-1.5 text-xs">
      <div className="px-3 py-2 border-b border-[#253042] space-y-0.5">
        <div className="font-bold text-[#F1F5F9] truncate">
          {userProfile?.displayName || 'Kullanıcı Hesabı'}
        </div>
        <div className="text-[11px] font-mono text-[#98C1D9] truncate">
          {userProfile?.email || 'Oturum açık'}
        </div>
        {isDemoMode && demoRemainingLabel && (
          <div className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-300 pt-0.5">
            <Clock className="w-3 h-3" />
            <span>Demo: {demoRemainingLabel}</span>
          </div>
        )}
      </div>

      {/* Çalışma Eni */}
      <div className="px-3 py-2 border-b border-[#253042] flex items-center justify-between gap-2">
        <span className="text-[#A7B7CC]">Kumaş Eni (cm)</span>
        <NumericInput
          value={fabricWidthCm}
          min={50}
          max={600}
          integer
          fallbackValue={410}
          onChange={onChangeFabricWidth}
          ariaLabel="Kumaş Eni (cm)"
          className="w-16 h-6.5 bg-[#151B26] border border-[#324056] rounded px-2 text-right font-mono text-xs font-bold text-[#E0FBFC]"
        />
      </div>

      {onOpenCommandPalette && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenCommandPalette();
          }}
          className="w-full px-3 py-1.5 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Hızlı Arama</span>
          </span>
          <kbd className="text-[10px] font-mono text-[#7C90AA]">Ctrl+K</kbd>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenImport();
        }}
        className="w-full px-3 py-1.5 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
      >
        <Upload className="w-3.5 h-3.5 text-[#98C1D9]" />
        <span>İçe Aktar (JSON)</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenExport();
        }}
        className="w-full px-3 py-1.5 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-[#98C1D9]" />
        <span>Dışa Aktar (JSON/CSV)</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenSafetySettings();
        }}
        className="w-full px-3 py-1.5 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
      >
        <ShieldAlert className="w-3.5 h-3.5 text-[#98C1D9]" />
        <span>Emniyet Sınırları</span>
      </button>

      {onOpenPortal && (
        <>
          <div className="my-1 border-t border-[#253042]" />
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPortal('wiki');
            }}
            className="w-full px-3 py-1.5 text-left text-[#A7B7CC] hover:text-white hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Kullanım Kılavuzu</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPortal('pricing');
            }}
            className="w-full px-3 py-1.5 text-left text-[#A7B7CC] hover:text-white hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Paketler &amp; Lisans</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPortal('landing');
            }}
            className="w-full px-3 py-1.5 text-left text-[#A7B7CC] hover:text-white hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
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
              onClose();
              onLogout();
            }}
            className="w-full px-3 py-1.5 text-left font-medium text-rose-300 hover:bg-rose-950/50 flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Oturumu Kapat</span>
          </button>
        </>
      )}
    </div>
  );

  return (
    <>
      <aside
        ref={railRef}
        aria-label="CAD Sol Çubuk"
        className="hidden sm:flex flex-col justify-between items-center w-[64px] shrink-0 bg-[#19202D] border-r border-[#324056] sticky top-12 h-[calc(100vh-48px)] py-1.5 px-1 select-none z-30"
      >
        {/* TOP: Desen Seç + 3 Logical Module Groups */}
        <div className="flex flex-col items-center gap-0.5 w-full min-h-0 overflow-y-auto no-scrollbar">
          {/* Desen Seç */}
          <button
            type="button"
            onClick={() => togglePopover('patterns')}
            title={`Aktif Desen: ${currentPattern.title} (Değiştirmek için tıklayın)`}
            aria-expanded={openPopover === 'patterns'}
            className={`w-full py-1.5 px-0.5 rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer shrink-0 ${
              openPopover === 'patterns'
                ? 'bg-[#3D5A80] text-[#E0FBFC]'
                : 'text-[#A7B7CC] hover:text-white hover:bg-[#242E40]'
            }`}
          >
            <FolderOpen className="w-4 h-4 text-[#98C1D9] shrink-0" />
            <span className="leading-none">Desen</span>
          </button>

          {/* Grup 1: Tasarım (Simüle · Editör · Desenler) */}
          <div className="w-9 h-px bg-[#324056] my-1 shrink-0" title="Tasarım" />

          {DESIGN_MODULE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                title={`Tasarım · ${tab.label}`}
                aria-current={active ? 'page' : undefined}
                className={`w-full py-1.5 px-0.5 rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/45'
                    : 'text-[#A7B7CC] hover:text-[#F1F5F9] hover:bg-[#242E40] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="leading-none">{tab.shortLabel}</span>
              </button>
            );
          })}

          {/* Grup 2: Üretim (Makine Profili · Hedef Tel · Tarak & İplikler · Tablo · Analiz) */}
          <div className="w-9 h-px bg-[#324056] my-1 shrink-0" title="Üretim" />

          {PRODUCTION_MODULE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                title={`Üretim · ${tab.label}`}
                aria-current={active ? 'page' : undefined}
                className={`w-full py-1.5 px-0.5 rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/45'
                    : 'text-[#A7B7CC] hover:text-[#F1F5F9] hover:bg-[#242E40] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="leading-none text-center">{tab.shortLabel}</span>
              </button>
            );
          })}

          {/* Grup 3: Sistem (Ayarlar · Yönetim) */}
          <div className="w-9 h-px bg-[#324056] my-1 shrink-0" title="Sistem" />

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            title="Ayarlar, Renk Paletleri & Hesap"
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            className={`w-full py-1.5 px-0.5 rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer shrink-0 ${
              activeTab === 'settings'
                ? 'bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/45'
                : 'text-[#A7B7CC] hover:text-[#F1F5F9] hover:bg-[#242E40] border border-transparent'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span className="leading-none">Ayarlar</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              title="Yönetici Konsolu"
              aria-current={activeTab === 'admin' ? 'page' : undefined}
              className={`w-full py-1.5 px-0.5 rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer shrink-0 ${
                activeTab === 'admin'
                  ? 'bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/45'
                  : 'text-[#98C1D9] hover:text-white hover:bg-[#242E40] border border-transparent'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="leading-none">Yönetim</span>
            </button>
          )}
        </div>

        {/* BOTTOM: Tam Ekran · Profil */}
        <div className="flex flex-col items-center gap-0.5 w-full pt-1.5 border-t border-[#253042] shrink-0">
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Tam Ekrandan Çık' : 'Ekranı Genişlet (Tam Ekran)'}
              className={`w-full py-1.5 px-0.5 rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                isFullscreen
                  ? 'bg-[#3D5A80] text-[#E0FBFC]'
                  : 'text-[#A7B7CC] hover:text-white hover:bg-[#242E40]'
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4 shrink-0" />
              ) : (
                <Maximize2 className="w-4 h-4 shrink-0" />
              )}
              <span className="leading-none">{isFullscreen ? 'Çık' : 'Genişlet'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => togglePopover('profile')}
            title={userProfile?.email || 'Hesap & Araçlar'}
            aria-expanded={openPopover === 'profile'}
            className={`w-full py-1.5 px-0.5 rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
              openPopover === 'profile'
                ? 'bg-[#3D5A80] text-[#E0FBFC]'
                : 'text-[#A7B7CC] hover:text-white hover:bg-[#242E40]'
            }`}
          >
            <UserCircle2 className="w-4 h-4 text-[#98C1D9] shrink-0" />
            <span className="leading-none">Profil</span>
          </button>
        </div>

        {/* FLOATING RIGHT-ANCHORED POPOVER FOR RAIL CONTROLS */}
        {openPopover && (
          <div
            ref={popoverRef}
            className="fixed left-[68px] z-50 w-72 max-h-[75vh] flex flex-col bg-[#1D2432] border border-[#3D5A80]/70 rounded-xl shadow-2xl overflow-hidden wk-animate-fade"
            style={{
              bottom: openPopover === 'profile' ? '8px' : 'auto',
              top: openPopover === 'patterns' ? '56px' : 'auto',
            }}
          >
            {openPopover === 'patterns' && (
              <>
                <div className="px-3 py-2 border-b border-[#253042] flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-bold text-[#E0FBFC]">Desen Seç</span>
                  <span className="text-[10px] font-mono text-[#7C90AA]">
                    {allPatterns.length} desen
                  </span>
                </div>
                <div className="p-2 border-b border-[#253042] shrink-0">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#7C90AA] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={patternSearch}
                      onChange={(e) => setPatternSearch(e.target.value)}
                      placeholder="Desen adı veya kategori ara..."
                      className="w-full h-8 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg pl-8 pr-3 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                      autoFocus
                    />
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-1.5 space-y-1 divide-y divide-[#253042]/50">
                  {filteredPatterns.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[#7C90AA]">
                      Desen bulunamadı
                    </div>
                  ) : (
                    filteredPatterns.map((pat) => {
                      const isCurrent = pat.id === currentPattern.id;
                      return (
                        <button
                          key={pat.id}
                          type="button"
                          onClick={() => {
                            onSelectPattern(pat);
                            setOpenPopover(null);
                          }}
                          className={`w-full text-left p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                            isCurrent
                              ? 'bg-[#3D5A80]/40 text-[#E0FBFC]'
                              : 'hover:bg-[#293241] text-[#F1F5F9]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{pat.title}</div>
                            <div className="text-[10px] text-[#98C1D9] mt-0.5">
                              {pat.category || 'Genel'} · {pat.rows.length}K · {pat.machine?.gauge || 'E22'}
                            </div>
                          </div>
                          {isCurrent && (
                            <span className="w-2 h-2 rounded-full bg-[#EE6C4D] shrink-0" />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}

            {openPopover === 'profile' && profileMenuContent(() => setOpenPopover(null))}
          </div>
        )}
      </aside>

      {/* MOBILE BOTTOM CAD MODULE BAR (< sm) — single scrollable row */}
      <nav
        aria-label="Mobil CAD Modülleri"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#1D2432]/96 border-t border-[#324056] pb-safe"
      >
        <div className="flex items-center overflow-x-auto no-scrollbar gap-1 px-1.5 py-1">
          {CAD_MODULE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 min-w-[56px] min-h-[44px] px-1.5 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                  active ? 'bg-[#3D5A80] text-[#E0FBFC]' : 'text-[#A7B7CC] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-[60px]">{tab.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Desen ve Hesap Menüsü"
            className="shrink-0 min-w-[54px] min-h-[44px] px-2 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-[#E0FBFC] bg-[#293241] border border-[#324056] cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4 shrink-0" />
            <span>Menü</span>
          </button>
        </div>
      </nav>

      {/* MOBILE QUICK MENU DRAWER (< sm) */}
      {mobileMenuOpen && (
        <div
          className="sm:hidden fixed inset-0 z-50 bg-[#0B1018]/80 flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[82vh] overflow-y-auto bg-[#1D2432] border-t border-[#3D5A80]/70 rounded-t-2xl p-3 space-y-3 wk-animate-sheet pb-safe"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#253042]">
              <span className="text-xs font-bold text-[#E0FBFC]">Desen &amp; Hesap</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="w-7 h-7 rounded-md bg-[#293241] flex items-center justify-center text-[#A7B7CC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#98C1D9]">Aktif Desen</label>
              <select
                value={currentPattern.id}
                onChange={(e) => {
                  const found = allPatterns.find((p) => p.id === e.target.value);
                  if (found) {
                    onSelectPattern(found);
                    setMobileMenuOpen(false);
                  }
                }}
                className="w-full h-8 bg-[#151B26] border border-[#324056] rounded-md px-2 text-xs text-[#F1F5F9]"
              >
                {allPatterns.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setActiveTab('settings');
                }}
                className="h-9 rounded-lg bg-[#293241] border border-[#324056] text-xs font-semibold text-[#E0FBFC] flex items-center justify-center gap-1.5"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Ayarlar</span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setActiveTab('admin');
                  }}
                  className="h-9 rounded-lg bg-[#293241] border border-[#324056] text-xs font-semibold text-[#98C1D9] flex items-center justify-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Yönetim</span>
                </button>
              )}
            </div>

            <div className="rounded-lg bg-[#151B26] border border-[#253042] overflow-hidden">
              {profileMenuContent(() => setMobileMenuOpen(false))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
