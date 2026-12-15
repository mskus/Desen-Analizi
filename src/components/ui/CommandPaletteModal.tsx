import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActiveTab, PatternData, SimulationEngineMode } from '../../types';
import {
  Search,
  Layers,
  Grid,
  FolderKanban,
  Sliders,
  Activity,
  Table2,
  ShieldCheck,
  Save,
  BookmarkPlus,
  Download,
  Upload,
  Maximize2,
  Cpu,
  Box,
  Cog,
  LayoutTemplate,
  ArrowRight,
  X,
  Settings,
  Crosshair,
} from 'lucide-react';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: ActiveTab;
  onNavigateTab: (tab: ActiveTab) => void;
  patterns: PatternData[];
  currentPatternId: string;
  onSelectPattern: (pattern: PatternData) => void;
  onSelectSimEngine?: (mode: SimulationEngineMode) => void;
  onSaveWorkspace?: () => void;
  onOpenSaveToLibrary?: () => void;
  onOpenExport?: () => void;
  onOpenImport?: () => void;
  onOpenSafety?: () => void;
  onToggleFullscreen?: () => void;
  isAdmin?: boolean;
}

interface CommandItem {
  id: string;
  group: 'Modüller' | 'Simülasyon Görünümleri' | 'İşlemler' | 'Desenler';
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  shortcut?: string;
  action: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  activeTab,
  onNavigateTab,
  patterns,
  currentPatternId,
  onSelectPattern,
  onSelectSimEngine,
  onSaveWorkspace,
  onOpenSaveToLibrary,
  onOpenExport,
  onOpenImport,
  onOpenSafety,
  onToggleFullscreen,
  isAdmin = false,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const allItems = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      {
        id: 'nav-simulation',
        group: 'Modüller',
        title: 'Simülasyon',
        subtitle: '2D Kumaş, Vektör 2D, 3D Kumaş ve 3D Tarak',
        icon: <Layers className="w-4 h-4 text-[#98C1D9]" />,
        shortcut: activeTab === 'simulation' ? 'Aktif' : undefined,
        action: () => onNavigateTab('simulation'),
      },
      {
        id: 'nav-editor',
        group: 'Modüller',
        title: 'Desen Editörü',
        subtitle: 'Zincir hareket diyagramı ve interaktif çizim',
        icon: <Grid className="w-4 h-4 text-[#98C1D9]" />,
        shortcut: activeTab === 'editor' ? 'Aktif' : undefined,
        action: () => onNavigateTab('editor'),
      },
      {
        id: 'nav-library',
        group: 'Modüller',
        title: 'Desen Kütüphanesi',
        subtitle: `${patterns.length} kayıtlı desen`,
        icon: <FolderKanban className="w-4 h-4 text-[#98C1D9]" />,
        shortcut: activeTab === 'library' ? 'Aktif' : undefined,
        action: () => onNavigateTab('library'),
      },
      {
        id: 'nav-machine',
        group: 'Modüller',
        title: 'Makine Profili',
        subtitle: 'Fayn, çalışma eni, RPM, enerji ve kayıtlı makineler',
        icon: <Sliders className="w-4 h-4 text-[#98C1D9]" />,
        shortcut: activeTab === 'machine' ? 'Aktif' : undefined,
        action: () => onNavigateTab('machine'),
      },
      {
        id: 'nav-planner',
        group: 'Modüller',
        title: 'Hedef Tel Planlayıcı',
        subtitle: 'Tel sayısı hedefi, çakışmasız blok planlama ve karşılaştırma',
        icon: <Crosshair className="w-4 h-4 text-[#98C1D9]" />,
        shortcut: activeTab === 'planner' ? 'Aktif' : undefined,
        action: () => onNavigateTab('planner'),
      },
      {
        id: 'nav-combs',
        group: 'Modüller',
        title: 'Tarak & İplikler',
        subtitle: 'GB1–GB6 iplik renk paletleri, dtex, tansiyon ve profiller',
        icon: <Layers className="w-4 h-4 text-[#98C1D9]" />,
        shortcut: activeTab === 'combs' ? 'Aktif' : undefined,
        action: () => onNavigateTab('combs'),
      },
      {
        id: 'nav-settings',
        group: 'Modüller',
        title: 'Ayarlar, Renk Paletleri & Hesap',
        subtitle: 'Tema paletleri, yazı boyutu, hesap bilgileri ve destek',
        icon: <Settings className="w-4 h-4 text-[#98C1D9]" />,
        shortcut: activeTab === 'settings' ? 'Aktif' : undefined,
        action: () => onNavigateTab('settings'),
      },
      {
        id: 'nav-analysis',
        group: 'Modüller',
        title: 'Analiz & Gerilim',
        subtitle: 'İğne yoğunluğu, tel tüketimi ve RPM gerilim eğrileri',
        icon: <Activity className="w-4 h-4 text-[#98C1D9]" />,
        shortcut: activeTab === 'analysis' ? 'Aktif' : undefined,
        action: () => onNavigateTab('analysis'),
      },
      {
        id: 'nav-table',
        group: 'Modüller',
        title: 'Desen Tablosu',
        subtitle: '4-adım ilmek tablosu, rack tansiyon ve CSV çıktısı',
        icon: <Table2 className="w-4 h-4 text-[#98C1D9]" />,
        shortcut: activeTab === 'table' ? 'Aktif' : undefined,
        action: () => onNavigateTab('table'),
      },
    ];

    if (isAdmin) {
      items.push({
        id: 'nav-admin',
        group: 'Modüller',
        title: 'Yönetici Paneli',
        subtitle: 'Kullanıcı yetkileri, lisanslar, Gmail ve denetim logları',
        icon: <ShieldCheck className="w-4 h-4 text-emerald-400" />,
        action: () => onNavigateTab('admin'),
      });
    }

    if (onSelectSimEngine) {
      items.push(
        {
          id: 'sim-2d',
          group: 'Simülasyon Görünümleri',
          title: '2D Kumaş Simülasyonu',
          subtitle: 'Yüksek çözünürlüklü 2D kumaş ve ilmek görünümü',
          icon: <LayoutTemplate className="w-4 h-4 text-[#E0FBFC]" />,
          action: () => {
            onNavigateTab('simulation');
            onSelectSimEngine('standard_2d');
          },
        },
        {
          id: 'sim-gpu2d',
          group: 'Simülasyon Görünümleri',
          title: 'Vektör 2D Görünüm',
          subtitle: 'Ortografik teknik iplik ve ilmek görünümü',
          icon: <Cpu className="w-4 h-4 text-[#E0FBFC]" />,
          action: () => {
            onNavigateTab('simulation');
            onSelectSimEngine('gpu_2d');
          },
        },
        {
          id: 'sim-3d',
          group: 'Simülasyon Görünümleri',
          title: '3D Kumaş & İlmek',
          subtitle: '360° döndürülebilir 3D kumaş topolojisi',
          icon: <Box className="w-4 h-4 text-[#E0FBFC]" />,
          action: () => {
            onNavigateTab('simulation');
            onSelectSimEngine('fabric_3d');
          },
        },
        {
          id: 'sim-kinematics',
          group: 'Simülasyon Görünümleri',
          title: '3D Tarak & İğne Kinematiği',
          subtitle: 'GB1–GB6 canlı tarak ve iğne örgü animasyonu',
          icon: <Cog className="w-4 h-4 text-[#E0FBFC]" />,
          action: () => {
            onNavigateTab('simulation');
            onSelectSimEngine('kinematics_3d');
          },
        }
      );
    }

    if (onSaveWorkspace) {
      items.push({
        id: 'act-save',
        group: 'İşlemler',
        title: 'Çalışma Alanını Kaydet',
        subtitle: 'Tüm ayarları ve seçimleri hesabınıza kalıcı kaydeder',
        icon: <Save className="w-4 h-4 text-[#EE6C4D]" />,
        shortcut: 'Ctrl+S',
        action: onSaveWorkspace,
      });
    }
    if (onOpenSaveToLibrary) {
      items.push({
        id: 'act-save-lib',
        group: 'İşlemler',
        title: 'Deseni Kütüphaneye Kaydet',
        subtitle: 'Ortak desen kütüphanesine yeni kayıt veya güncelleme',
        icon: <BookmarkPlus className="w-4 h-4 text-[#98C1D9]" />,
        action: onOpenSaveToLibrary,
      });
    }
    if (onOpenSafety) {
      items.push({
        id: 'act-safety',
        group: 'İşlemler',
        title: 'Güvenlik Sınırları',
        subtitle: 'Maksimum güvenli atlama ve çarpışma kuralları',
        icon: <ShieldCheck className="w-4 h-4 text-amber-400" />,
        action: onOpenSafety,
      });
    }
    if (onOpenImport) {
      items.push({
        id: 'act-import',
        group: 'İşlemler',
        title: 'JSON Desen Yükle',
        subtitle: 'Harici desen profili içe aktar',
        icon: <Upload className="w-4 h-4 text-[#98C1D9]" />,
        action: onOpenImport,
      });
    }
    if (onOpenExport) {
      items.push({
        id: 'act-export',
        group: 'İşlemler',
        title: 'JSON / CSV İndir',
        subtitle: 'Aktif desen verisini dışa aktar',
        icon: <Download className="w-4 h-4 text-[#98C1D9]" />,
        action: onOpenExport,
      });
    }
    if (onToggleFullscreen) {
      items.push({
        id: 'act-fs',
        group: 'İşlemler',
        title: 'Tam Ekran Aç / Kapat',
        subtitle: 'Çalışma alanını tam ekrana genişlet',
        icon: <Maximize2 className="w-4 h-4 text-[#98C1D9]" />,
        action: onToggleFullscreen,
      });
    }

    patterns.slice(0, 30).forEach((pat) => {
      items.push({
        id: `pat-${pat.id}`,
        group: 'Desenler',
        title: pat.title || pat.id,
        subtitle: `${pat.category || 'Genel'} · ${pat.rows?.length || 0}K · ${pat.machine?.gauge || 'E22'}`,
        icon: <ArrowRight className="w-3.5 h-3.5 text-[#7C90AA]" />,
        shortcut: pat.id === currentPatternId ? 'Aktif' : undefined,
        action: () => onSelectPattern(pat),
      });
    });

    return items;
  }, [
    activeTab,
    isAdmin,
    patterns,
    currentPatternId,
    onNavigateTab,
    onSelectPattern,
    onSelectSimEngine,
    onSaveWorkspace,
    onOpenSaveToLibrary,
    onOpenExport,
    onOpenImport,
    onOpenSafety,
    onToggleFullscreen,
  ]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    if (!q) return allItems.slice(0, 18);
    return allItems.filter(
      (item) =>
        item.title.toLocaleLowerCase('tr-TR').includes(q) ||
        (item.subtitle || '').toLocaleLowerCase('tr-TR').includes(q) ||
        item.group.toLocaleLowerCase('tr-TR').includes(q)
    );
  }, [allItems, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filteredItems.length > 0 ? (prev + 1) % filteredItems.length : 0
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filteredItems.length > 0 ? (prev - 1 + filteredItems.length) % filteredItems.length : 0
        );
      } else if (e.key === 'Enter' && filteredItems[selectedIndex]) {
        e.preventDefault();
        filteredItems[selectedIndex].action();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, filteredItems, selectedIndex, onClose]);

  if (!isOpen) return null;

  const grouped = filteredItems.reduce<Record<string, CommandItem[]>>((acc, item) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push(item);
    return acc;
  }, {});

  let flatIndex = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-3 bg-[#0B1018]/80 backdrop-blur-xs wk-animate-fade"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Hızlı Komut ve Desen Arama"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-[#1D2432] border border-[#3D5A80]/70 rounded-2xl shadow-2xl overflow-hidden wk-animate-sheet"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#324056] bg-[#293241]/80">
          <Search className="w-4 h-4 text-[#98C1D9] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Modül, desen, görünüm veya komut ara..."
            className="flex-1 bg-transparent text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg text-[#A7B7CC] hover:text-white hover:bg-[#323E52] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
          {filteredItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#A7B7CC]">
              &ldquo;{query}&rdquo; ile eşleşen komut veya desen bulunamadı.
            </div>
          ) : (
            Object.entries(grouped).map(([groupName, groupItems]) => (
              <div key={groupName} className="space-y-1">
                <div className="px-2.5 py-1 text-[11px] font-semibold text-[#7C90AA]">
                  {groupName}
                </div>
                {groupItems.map((item) => {
                  flatIndex += 1;
                  const idx = flatIndex;
                  const isHighlighted = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        item.action();
                        onClose();
                      }}
                      className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-[#3D5A80] text-[#E0FBFC]'
                          : 'text-[#E2ECF5] hover:bg-[#293241]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="shrink-0">{item.icon}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{item.title}</div>
                          {item.subtitle && (
                            <div
                              className={`text-[11px] truncate ${
                                isHighlighted ? 'text-[#E0FBFC]/80' : 'text-[#A7B7CC]'
                              }`}
                            >
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                      {item.shortcut && (
                        <span
                          className={`text-[10px] font-mono shrink-0 px-1.5 py-0.5 rounded ${
                            isHighlighted
                              ? 'bg-[#293241]/70 text-[#E0FBFC]'
                              : 'bg-[#151B26] text-[#98C1D9] border border-[#324056]'
                          }`}
                        >
                          {item.shortcut}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#324056] bg-[#151B26] flex items-center justify-between text-[11px] text-[#7C90AA]">
          <span>↑↓ Gezin · Enter Seç · Esc Kapat</span>
          <span className="font-mono text-[#98C1D9]">WARPKNITT Studio</span>
        </div>
      </div>
    </div>
  );
};
