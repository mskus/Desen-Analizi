import React, { useEffect, useMemo, useState } from 'react';
import {
  ActiveTab,
  GuideBarId,
  PatternData,
  PlanTier,
  PortalView,
  SaveSyncStatus,
  SupportTicket,
  ThemePaletteId,
  UiScaleMode,
  UserProfile,
  UserRole,
} from '../types';
import {
  DEFAULT_THEME_PALETTE,
  DEFAULT_UI_SCALE,
  THEME_PALETTES,
  UiAppearancePrefs,
} from '../utils/themePalettes';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_STATUS_LABELS,
  submitSupportTicket,
  subscribeToMySupportTickets,
} from '../services/supportService';
import { CadSidebarSection, CadWorkspaceLayout } from './ui/StudioPrimitives';
import {
  Palette,
  User,
  Library,
  ShieldCheck,
  Check,
  Search,
  FolderOpen,
  Edit3,
  Trash2,
  BookmarkPlus,
  Download,
  Upload,
  Save,
  LogOut,
  CreditCard,
  BookOpen,
  RotateCcw,
  Eye,
  Clock,
  CheckCircle2,
  XCircle,
  Home,
  SlidersHorizontal,
  History,
  LifeBuoy,
  Send,
  MessageSquare,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { patternLibrary } from '../data/patternLibrary';

interface SettingsTabProps {
  appearance: UiAppearancePrefs;
  onChangeAppearance: (partial: Partial<UiAppearancePrefs>) => void;
  userProfile: UserProfile | null;
  isDemoMode: boolean;
  isSuperAdmin?: boolean;
  demoRemainingLabel?: string;
  currentPattern: PatternData;
  allPatterns: PatternData[];
  fabricWidthCm: number;
  saveStatus: SaveSyncStatus;
  hasUnsavedChanges: boolean;
  onSaveWorkspace?: () => void;
  onSelectPattern: (pattern: PatternData) => void;
  onOpenInEditor: (pattern: PatternData) => void;
  onSaveCurrentToLibrary: () => void;
  onDeletePattern?: (patternId: string) => void;
  onOpenVersionHistory?: (pattern: PatternData) => void;
  onOpenExport: () => void;
  onOpenImport: () => void;
  onOpenSafetySettings: () => void;
  onOpenPortal?: (view: PortalView) => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onLogout?: () => void;
}

type SettingsSection = 'appearance' | 'account' | 'patterns' | 'support' | 'workspace';

const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Süper Yönetici',
  admin: 'Yönetici',
  pro: 'Pro Tasarımcı',
  starter: 'Atölye Üyesi',
  viewer: 'İzleyici (Salt Okunur)',
  suspended: 'Askıya Alınmış',
};

const PLAN_LABELS: Record<PlanTier, string> = {
  demo: '15 Dk Demo',
  atolye: 'Atölye 2D',
  pro: 'Profesyonel 3D CAD',
  kurumsal: 'Kurumsal Fabrika',
};

const SCALE_OPTIONS: Array<{
  id: UiScaleMode;
  label: string;
  hint: string;
}> = [
  { id: 'compact', label: 'Kompakt', hint: 'Daha fazla veri ve alan' },
  { id: 'standard', label: 'Standart', hint: 'Dengeli CAD görünümü' },
  { id: 'comfortable', label: 'Rahat / Büyük', hint: 'Daha büyük yazı ve ikonlar' },
];

const GUIDE_BAR_IDS: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];

const BUILTIN_IDS = new Set(patternLibrary.map((p) => p.id));

function formatDateTr(iso?: string | null): string {
  if (!iso) return 'Belirtilmemiş';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  appearance,
  onChangeAppearance,
  userProfile,
  isDemoMode,
  isSuperAdmin = false,
  demoRemainingLabel,
  currentPattern,
  allPatterns,
  fabricWidthCm,
  saveStatus,
  hasUnsavedChanges,
  onSaveWorkspace,
  onSelectPattern,
  onOpenInEditor,
  onSaveCurrentToLibrary,
  onDeletePattern,
  onOpenVersionHistory,
  onOpenExport,
  onOpenImport,
  onOpenSafetySettings,
  onOpenPortal,
  onNavigateTab,
  onLogout,
}) => {
  const [section, setSection] = useState<SettingsSection>('appearance');
  const [patternSearch, setPatternSearch] = useState('');
  const [patternScope, setPatternScope] = useState<'saved' | 'all'>('saved');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Support tickets state
  const [myTickets, setMyTickets] = useState<SupportTicket[]>([]);
  const [supportName, setSupportName] = useState(userProfile?.displayName || '');
  const [supportEmail, setSupportEmail] = useState(userProfile?.email || '');
  const [supportCategory, setSupportCategory] = useState<SupportTicket['category']>('technical');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSubmitting, setSupportSubmitting] = useState(false);
  const [supportSuccess, setSupportSuccess] = useState<string | null>(null);
  const [supportError, setSupportError] = useState<string | null>(null);

  useEffect(() => {
    if (userProfile?.displayName && !supportName) setSupportName(userProfile.displayName);
    if (userProfile?.email && !supportEmail) setSupportEmail(userProfile.email);
  }, [userProfile, supportName, supportEmail]);

  useEffect(() => {
    const unsub = subscribeToMySupportTickets(userProfile?.uid, setMyTickets);
    return () => unsub();
  }, [userProfile?.uid]);

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupportError(null);
    setSupportSuccess(null);
    setSupportSubmitting(true);
    try {
      await submitSupportTicket({
        uid: userProfile?.uid,
        name: supportName || userProfile?.displayName || 'Kullanıcı',
        email: supportEmail || userProfile?.email || '',
        company: userProfile?.company,
        phone: userProfile?.phone,
        subject: supportSubject,
        category: supportCategory,
        message: supportMessage,
        source: 'settings',
      });
      setSupportSubject('');
      setSupportMessage('');
      setSupportSuccess('Destek talebiniz iletildi. Süper yönetici yanıtladığında burada anında görüntülenecektir.');
    } catch (err) {
      setSupportError(err instanceof Error ? err.message : 'Destek talebi gönderilemedi.');
    } finally {
      setSupportSubmitting(false);
    }
  };

  const activePalette = useMemo(
    () => THEME_PALETTES.find((p) => p.id === appearance.theme) || THEME_PALETTES[0],
    [appearance.theme]
  );

  const savedCustomPatterns = useMemo(
    () => allPatterns.filter((p) => !BUILTIN_IDS.has(p.id)),
    [allPatterns]
  );

  const displayedPatterns = useMemo(() => {
    const base = patternScope === 'saved' ? savedCustomPatterns : allPatterns;
    const q = patternSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
    );
  }, [allPatterns, savedCustomPatterns, patternScope, patternSearch]);

  const canDelete = Boolean(
    onDeletePattern && !isDemoMode && userProfile?.permissions?.canDeletePatterns !== false
  );

  const permissionsList = useMemo(() => {
    const p = userProfile?.permissions;
    return [
      { label: '3D Kumaş & 3D Tarak Simülasyonu', allowed: Boolean(p?.canUse3D) && !isDemoMode },
      { label: 'Kütüphaneye Desen Kaydetme', allowed: Boolean(p?.canSavePatterns) && !isDemoMode },
      { label: 'Kayıtlı Desen Silme', allowed: Boolean(p?.canDeletePatterns) && !isDemoMode },
      { label: 'Makine Profili & Planlayıcı', allowed: Boolean(p?.canManageMachines) },
      { label: 'PDF / CSV / JSON Dışa Aktarım', allowed: Boolean(p?.canExport) && !isDemoMode },
      { label: 'Yönetici Konsolu & Kullanıcılar', allowed: Boolean(p?.canManageUsers) },
    ];
  }, [userProfile, isDemoMode]);

  const settingsSidebar = (
    <>
      <CadSidebarSection title="Ayar Bölümleri">
        <div className="space-y-1">
          {(
            [
              { id: 'appearance', label: 'Görünüm & Renk Paleti', icon: Palette },
              { id: 'account', label: 'Hesap & Üyelik', icon: User },
              {
                id: 'patterns',
                label: 'Kaydettiğim Desenler',
                icon: Library,
                count: savedCustomPatterns.length,
              },
              {
                id: 'support',
                label: 'Destek Taleplerim',
                icon: LifeBuoy,
                count: myTickets.filter((t) => t.status === 'answered').length || undefined,
              },
              { id: 'workspace', label: 'Çalışma Alanı & Emniyet', icon: SlidersHorizontal },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full h-9 px-3 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'bg-[#151B26] hover:bg-[#293241] text-[#A7B7CC] hover:text-[#F1F5F9] border border-[#324056]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {'count' in item && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'opacity-90' : 'text-[#7C90AA]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Aktif Tercihler">
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Renk Paleti</span>
            <span className="font-semibold text-[#E0FBFC] truncate max-w-[130px]">
              {activePalette.name.split(' ')[0]}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Yazı Boyutu</span>
            <span className="font-semibold text-[#F1F5F9]">
              {SCALE_OPTIONS.find((s) => s.id === appearance.scale)?.label}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Özel Desen</span>
            <span className="font-mono text-[#98C1D9] tabular-nums">
              {savedCustomPatterns.length} / {allPatterns.length}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Kayıt Durumu</span>
            <span
              className={`font-semibold ${
                hasUnsavedChanges
                  ? 'text-[#EE6C4D]'
                  : saveStatus === 'saved'
                  ? 'text-emerald-400'
                  : 'text-[#A7B7CC]'
              }`}
            >
              {hasUnsavedChanges
                ? 'Kaydedilmemiş'
                : saveStatus === 'saved'
                ? 'Kaydedildi'
                : 'Hazır'}
            </span>
          </div>
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Hızlı İşlemler">
        <div className="space-y-1.5">
          {onSaveWorkspace && (
            <button
              type="button"
              onClick={onSaveWorkspace}
              className={`w-full h-9 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                hasUnsavedChanges
                  ? 'bg-[#EE6C4D] hover:bg-[#F27D60] text-white'
                  : 'bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC]'
              }`}
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>{hasUnsavedChanges ? 'Değişiklikleri Kaydet' : 'Çalışma Alanını Kaydet'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSafetySettings}
            className="w-full h-8 px-3 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#F1F5F9] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <ShieldCheck className="w-4 h-4 text-[#98C1D9]" />
            <span>Emniyet Sınırları</span>
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="w-full h-8 px-3 rounded-lg bg-[#151B26] hover:bg-rose-950/60 border border-[#324056] text-rose-300 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Oturumu Kapat</span>
            </button>
          )}
        </div>
      </CadSidebarSection>
    </>
  );

  return (
    <CadWorkspaceLayout
      title="Ayarlar & Hesap"
      subtitle="Renk paletleri, hesap ve kayıtlı desenler"
      meta={`${activePalette.name.split(' ')[0]} · ${savedCustomPatterns.length} kayıtlı desen`}
      sidebar={settingsSidebar}
      mobileTriggerLabel="Ayar Menüleri"
    >
      <div className="space-y-5 font-sans">
        {/* ================================================================
            SECTION 1: GÖRÜNÜM & RENK PALETLERİ
        ================================================================ */}
        {section === 'appearance' && (
          <div className="space-y-5">
            <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#253042]">
                <div>
                  <h1 className="font-display text-lg font-bold text-[#F1F5F9]">
                    Göz Dostu Renk Paletleri &amp; Arayüz Teması (8 Tema)
                  </h1>
                  <p className="text-xs text-[#A7B7CC] mt-1">
                    Uzun mesailerde gözü yormayan, düşük parlamalı 8 VS Code ilhamlı çalışma teması.
                    Seçiminiz tüm ekranlara ve simülasyon zeminine anında uygulanır; tarak iplik renkleriniz (GB1–GB6) korunur.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeAppearance({
                      theme: DEFAULT_THEME_PALETTE,
                      scale: DEFAULT_UI_SCALE,
                      highContrastBorders: false,
                    })
                  }
                  className="h-9 px-3.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#98C1D9]" />
                  <span>Standart Palete Dön</span>
                </button>
              </div>

              {/* 8 Eye-Friendly VS Code-Inspired Palette Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
                {THEME_PALETTES.map((palette) => {
                  const selected = appearance.theme === palette.id;
                  return (
                    <button
                      key={palette.id}
                      type="button"
                      onClick={() => onChangeAppearance({ theme: palette.id as ThemePaletteId })}
                      aria-pressed={selected}
                      className={`text-left rounded-xl p-4 border transition-colors cursor-pointer flex flex-col justify-between gap-3.5 ${
                        selected
                          ? 'bg-[#293241] border-[#EE6C4D] ring-1 ring-[#EE6C4D]/40'
                          : 'bg-[#151B26] border-[#324056] hover:border-[#98C1D9]'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#F1F5F9] truncate">
                              {palette.name}
                            </div>
                            <div className="text-xs text-[#98C1D9] mt-0.5">
                              {palette.badge} · {palette.mode === 'light' ? 'Aydınlık' : 'Koyu'}
                            </div>
                          </div>
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border ${
                              selected
                                ? 'bg-[#EE6C4D] border-[#EE6C4D] text-white'
                                : 'border-[#324056] text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        </div>

                        <p className="text-xs text-[#A7B7CC] leading-relaxed">
                          {palette.description}
                        </p>
                      </div>

                      {/* 4-Color Reference Swatch Strip */}
                      <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#253042]">
                        {palette.swatches.map((hex, idx) => (
                          <div key={hex + idx} className="space-y-1 text-center">
                            <div
                              className="h-7 w-full rounded-md border border-black/20"
                              style={{ backgroundColor: hex }}
                              title={palette.swatchLabels[idx]}
                            />
                            <div className="font-mono text-[10px] text-[#A7B7CC] tabular-nums">
                              {hex}
                            </div>
                          </div>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Readability & UI Scale Controls */}
            <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
              <div className="pb-3 border-b border-[#253042]">
                <h2 className="font-display text-base font-bold text-[#F1F5F9]">
                  Okunabilirlik, Yazı Boyutu &amp; Kontrast
                </h2>
                <p className="text-xs text-[#A7B7CC] mt-0.5">
                  Menü başlıklarını, düğmeleri, tabloları ve ikonları ekran mesafenize göre büyütün veya sıkılaştırın.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {SCALE_OPTIONS.map((opt) => {
                    const active = appearance.scale === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeAppearance({ scale: opt.id })}
                        className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#3D5A80] border-[#98C1D9] text-[#E0FBFC]'
                            : 'bg-[#151B26] border-[#324056] hover:border-[#98C1D9] text-[#F1F5F9]'
                        }`}
                      >
                        <div className="text-sm font-bold">{opt.label}</div>
                        <div
                          className={`text-xs mt-1 ${
                            active ? 'opacity-90' : 'text-[#A7B7CC]'
                          }`}
                        >
                          {opt.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="lg:col-span-5 bg-[#151B26] border border-[#324056] rounded-xl p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F1F5F9] flex items-center gap-2">
                      <Eye className="w-4 h-4 text-[#98C1D9] shrink-0" />
                      <span>Belirgin Panel Çizgileri</span>
                    </div>
                    <p className="text-xs text-[#A7B7CC] mt-0.5">
                      Menü ve tablo kenarlıklarını daha net görünür hale getirir.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={appearance.highContrastBorders}
                    onClick={() =>
                      onChangeAppearance({
                        highContrastBorders: !appearance.highContrastBorders,
                      })
                    }
                    className={`h-8 px-3.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      appearance.highContrastBorders
                        ? 'bg-[#EE6C4D] border-[#EE6C4D] text-white'
                        : 'bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {appearance.highContrastBorders ? 'Açık' : 'Kapalı'}
                  </button>
                </div>
              </div>

              {/* Clean Live Readability Preview Strip */}
              <div className="bg-[#151B26] border border-[#324056] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs text-[#98C1D9] font-semibold">Canlı Okunabilirlik Önizlemesi</div>
                  <div className="text-sm font-bold text-[#F1F5F9] tabular-nums">
                    {currentPattern.title} · {fabricWidthCm} cm · {currentPattern.machine?.gauge || 'E22'} · {currentPattern.rows.length} Kurs
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('simulation')}
                    className="h-9 px-3.5 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Simülasyona Git
                  </button>
                  {onSaveWorkspace && (
                    <button
                      type="button"
                      onClick={onSaveWorkspace}
                      className="h-9 px-3.5 rounded-lg bg-[#EE6C4D] hover:bg-[#F27D60] text-white text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Tercihleri Kaydet
                    </button>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ================================================================
            SECTION 2: HESAP & ÜYELİK BİLGİLERİ
        ================================================================ */}
        {section === 'account' && (
          <div className="space-y-5">
            <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#253042]">
                <div>
                  <h1 className="font-display text-lg font-bold text-[#F1F5F9]">
                    Hesap Bilgileri &amp; Üyelik Detayları
                  </h1>
                  <p className="text-xs text-[#A7B7CC] mt-0.5">
                    Aktif oturum kimliğiniz, lisans paketiniz, yetkileriniz ve kullanım süreniz.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenPortal && (
                    <button
                      type="button"
                      onClick={() => onOpenPortal('pricing')}
                      className="h-9 px-3.5 rounded-lg bg-[#EE6C4D] hover:bg-[#F27D60] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>Paketleri İncele</span>
                    </button>
                  )}
                  {onLogout && (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="h-9 px-3.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <LogOut className="w-4 h-4 text-rose-300" />
                      <span>Çıkış Yap</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
                <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#324056] space-y-1">
                  <div className="text-[#7C90AA]">Ad Soyad</div>
                  <div className="text-sm font-bold text-[#F1F5F9]">
                    {userProfile?.displayName || 'Demo Kullanıcısı'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#324056] space-y-1">
                  <div className="text-[#7C90AA]">E-posta Adresi</div>
                  <div className="text-sm font-mono font-semibold text-[#E0FBFC] truncate">
                    {userProfile?.email || 'Oturum bilgisi yok'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#324056] space-y-1">
                  <div className="text-[#7C90AA]">Firma / Atölye</div>
                  <div className="text-sm font-semibold text-[#F1F5F9]">
                    {userProfile?.company || 'Belirtilmemiş'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#324056] space-y-1">
                  <div className="text-[#7C90AA]">Hesap Rolü</div>
                  <div className="text-sm font-bold text-[#98C1D9]">
                    {userProfile ? ROLE_LABELS[userProfile.role] : 'Demo'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#324056] space-y-1">
                  <div className="text-[#7C90AA]">Aktif Lisans Paketi</div>
                  <div className="text-sm font-bold text-[#E0FBFC]">
                    {isDemoMode
                      ? '15 Dakikalık Demo'
                      : userProfile
                      ? PLAN_LABELS[userProfile.plan]
                      : 'Demo'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#324056] space-y-1">
                  <div className="text-[#7C90AA]">
                    {isDemoMode ? 'Kalan Demo Süresi' : 'Lisans Bitiş / Durum'}
                  </div>
                  <div className="text-sm font-mono font-bold text-[#F1F5F9] tabular-nums flex items-center gap-1.5">
                    {isDemoMode && <Clock className="w-4 h-4 text-[#EE6C4D]" />}
                    <span>
                      {isDemoMode
                        ? demoRemainingLabel || 'Aktif'
                        : userProfile?.expiresAt
                        ? formatDateTr(userProfile.expiresAt)
                        : userProfile?.status === 'active'
                        ? 'Aktif (Süresiz)'
                        : userProfile?.status || 'Aktif'}
                    </span>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#324056] space-y-1">
                  <div className="text-[#7C90AA]">Giriş Yöntemi</div>
                  <div className="text-sm font-semibold text-[#F1F5F9]">
                    {userProfile?.authProvider === 'google'
                      ? 'Google Hesabı'
                      : 'E-posta & Parola'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#324056] space-y-1">
                  <div className="text-[#7C90AA]">Kayıt Tarihi</div>
                  <div className="text-sm font-mono text-[#F1F5F9] tabular-nums">
                    {formatDateTr(userProfile?.createdAt)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#324056] space-y-1">
                  <div className="text-[#7C90AA]">Son Giriş</div>
                  <div className="text-sm font-mono text-[#F1F5F9] tabular-nums">
                    {formatDateTr(userProfile?.lastLoginAt)}
                  </div>
                </div>
              </div>
            </section>

            {/* Module Permissions Summary */}
            <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-[#F1F5F9]">
                Modül &amp; Yetki Özeti
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {permissionsList.map((perm) => (
                  <div
                    key={perm.label}
                    className="px-3.5 py-2.5 rounded-lg bg-[#151B26] border border-[#324056] flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-[#F1F5F9]">{perm.label}</span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold shrink-0 ${
                        perm.allowed ? 'text-emerald-400' : 'text-[#7C90AA]'
                      }`}
                    >
                      {perm.allowed ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <XCircle className="w-4 h-4" />
                      )}
                      <span>{perm.allowed ? 'Açık' : 'Kapalı'}</span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ================================================================
            SECTION 3: KAYDETTİĞİM DESENLER
        ================================================================ */}
        {section === 'patterns' && (
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#253042]">
              <div>
                <h1 className="font-display text-lg font-bold text-[#F1F5F9]">
                  Kaydettiğim Desenler ({savedCustomPatterns.length})
                </h1>
                <p className="text-xs text-[#A7B7CC] mt-0.5">
                  Kütüphaneye kaydettiğiniz tüm özel desenlere tek ekrandan ulaşın, açın, düzenleyin veya dışa aktarın.
                </p>
              </div>
              <button
                type="button"
                onClick={onSaveCurrentToLibrary}
                className="h-9 px-3.5 rounded-lg bg-[#EE6C4D] hover:bg-[#F27D60] text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <BookmarkPlus className="w-4 h-4" />
                <span>Aktif Deseni Kaydet</span>
              </button>
            </div>

            {/* Filter & Search Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="inline-flex items-center gap-1 p-1 bg-[#151B26] border border-[#324056] rounded-lg">
                <button
                  type="button"
                  onClick={() => setPatternScope('saved')}
                  className={`h-8 px-3 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    patternScope === 'saved'
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#A7B7CC] hover:text-[#F1F5F9]'
                  }`}
                >
                  Kaydettiklerim ({savedCustomPatterns.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPatternScope('all')}
                  className={`h-8 px-3 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    patternScope === 'all'
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#A7B7CC] hover:text-[#F1F5F9]'
                  }`}
                >
                  Tüm Kütüphane ({allPatterns.length})
                </button>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#7C90AA] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={patternSearch}
                  onChange={(e) => setPatternSearch(e.target.value)}
                  placeholder="Desen adı veya kategori ara..."
                  className="w-full h-9 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg pl-9 pr-3 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                />
              </div>
            </div>

            {/* Patterns Table / Empty State */}
            {displayedPatterns.length === 0 ? (
              <div className="py-12 px-4 text-center rounded-xl bg-[#151B26] border border-[#324056] space-y-3">
                <div className="text-sm font-bold text-[#F1F5F9]">
                  {patternScope === 'saved' && savedCustomPatterns.length === 0
                    ? 'Henüz kaydettiğiniz özel bir desen yok'
                    : 'Arama kriterine uygun desen bulunamadı'}
                </div>
                <p className="text-xs text-[#A7B7CC] max-w-md mx-auto">
                  {patternScope === 'saved' && savedCustomPatterns.length === 0
                    ? 'Üzerinde çalıştığınız aktif deseni Kütüphaneye kaydederek burada arşivleyebilirsiniz.'
                    : 'Farklı bir arama kelimesi deneyin veya Tüm Kütüphane sekmesine geçin.'}
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onSaveCurrentToLibrary}
                    className="h-9 px-4 rounded-lg bg-[#EE6C4D] hover:bg-[#F27D60] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <BookmarkPlus className="w-4 h-4" />
                    <span>Aktif Deseni Kaydet</span>
                  </button>
                  {patternScope === 'saved' && (
                    <button
                      type="button"
                      onClick={() => setPatternScope('all')}
                      className="h-9 px-4 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-semibold text-[#F1F5F9] cursor-pointer"
                    >
                      Hazır Şablonları Göster
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#324056]">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#151B26] border-b border-[#324056] text-[#A7B7CC]">
                      <th className="py-3 px-4 font-semibold">Desen Adı &amp; Kategori</th>
                      <th className="py-3 px-3 font-semibold">Kurs / Fayn</th>
                      <th className="py-3 px-3 font-semibold">Aktif Taraklar</th>
                      <th className="py-3 px-3 font-semibold">Güncelleme</th>
                      <th className="py-3 px-4 font-semibold text-right">İşlemler</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#253042]">
                    {displayedPatterns.map((pat) => {
                      const isCurrent = pat.id === currentPattern.id;
                      const isCustom = !BUILTIN_IDS.has(pat.id);
                      const activeBars = GUIDE_BAR_IDS.filter((gb) => pat.guideBars?.[gb]?.active);
                      const isOtherOwner = Boolean(
                        isSuperAdmin &&
                          pat.ownerEmail &&
                          userProfile?.email &&
                          pat.ownerEmail.toLowerCase() !== userProfile.email.toLowerCase()
                      );
                      return (
                        <tr
                          key={pat.id}
                          className={`transition-colors ${
                            isCurrent ? 'bg-[#3D5A80]/20' : 'hover:bg-[#293241]/60'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#F1F5F9] flex items-center gap-2 flex-wrap">
                              <span>{pat.title}</span>
                              {isCustom && (
                                <span className="px-1.5 py-0.5 rounded bg-[#151B26] border border-[#324056] font-mono text-[10px] text-[#E0FBFC]">
                                  v{pat.version || 1}
                                </span>
                              )}
                              {isCurrent && (
                                <span className="text-[11px] font-mono text-[#98C1D9]">
                                  (Aktif)
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#7C90AA] mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span>{pat.category || 'Genel'} · {isCustom ? 'Özel Kayıt' : 'Standart Şablon'}</span>
                              {isOtherOwner && pat.ownerEmail && (
                                <span className="text-amber-300 font-mono">
                                  · Sahip: {pat.ownerEmail}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-[#E0FBFC] tabular-nums whitespace-nowrap">
                            {pat.rows.length}K · {pat.machine?.gauge || 'E22'}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {activeBars.map((gb) => (
                                <span
                                  key={gb}
                                  className="inline-flex items-center gap-1 font-mono text-[11px] text-[#F1F5F9]"
                                >
                                  <span
                                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                                    style={{ backgroundColor: pat.guideBars[gb]?.color || '#76ABAE' }}
                                  />
                                  <span>{gb}</span>
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-[#A7B7CC] tabular-nums whitespace-nowrap">
                            {formatDateTr(pat.updatedAt)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              {isCustom && onOpenVersionHistory && (
                                <button
                                  type="button"
                                  onClick={() => onOpenVersionHistory(pat)}
                                  className="h-8 px-2.5 rounded-lg bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#98C1D9] hover:text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                  title="Sürüm Geçmişi"
                                >
                                  <History className="w-3.5 h-3.5" />
                                  <span>Sürümler</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onSelectPattern(pat)}
                                className="h-8 px-2.5 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                                <span>Aç</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenInEditor(pat)}
                                className="h-8 px-2.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#F1F5F9] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-[#98C1D9]" />
                                <span>Düzenle</span>
                              </button>
                              {isCustom && canDelete && (
                                confirmDeleteId === pat.id ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeletePattern?.(pat.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="h-8 px-2.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-700 text-rose-200 text-xs font-semibold cursor-pointer"
                                  >
                                    Silmeyi Onayla
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(pat.id)}
                                    title="Deseni Sil"
                                    className="w-8 h-8 rounded-lg bg-[#151B26] hover:bg-rose-950/60 border border-[#324056] text-[#A7B7CC] hover:text-rose-300 flex items-center justify-center cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* ================================================================
            SECTION 4: DESTEK TALEPLERİM & İLETİŞİM
        ================================================================ */}
        {section === 'support' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <form
              onSubmit={handleSupportSubmit}
              className="xl:col-span-5 bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4"
            >
              <div className="pb-3 border-b border-[#253042]">
                <h1 className="font-display text-lg font-bold text-[#F1F5F9] flex items-center gap-2">
                  <LifeBuoy className="w-4 h-4 text-[#98C1D9]" />
                  <span>Yeni Destek Talebi Oluştur</span>
                </h1>
                <p className="text-xs text-[#A7B7CC] mt-1">
                  Desen, makine ayarı veya üyelik sorularınızı doğrudan süper yönetici ekibine iletin.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[#A7B7CC] mb-1 font-semibold">Ad Soyad *</label>
                    <input
                      type="text"
                      required
                      value={supportName}
                      onChange={(e) => setSupportName(e.target.value)}
                      placeholder="Adınız Soyadınız"
                      className="w-full h-9 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[#A7B7CC] mb-1 font-semibold">E-posta *</label>
                    <input
                      type="email"
                      required
                      value={supportEmail}
                      onChange={(e) => setSupportEmail(e.target.value)}
                      placeholder="ornek@firma.com"
                      className="w-full h-9 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[#A7B7CC] mb-1 font-semibold">Konu Kategorisi</label>
                  <select
                    value={supportCategory}
                    onChange={(e) => setSupportCategory(e.target.value as SupportTicket['category'])}
                    className="w-full h-9 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 text-[#F1F5F9] focus:outline-none"
                  >
                    {(Object.entries(SUPPORT_CATEGORY_LABELS) as [SupportTicket['category'], string][]).map(
                      ([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[#A7B7CC] mb-1 font-semibold">Başlık *</label>
                  <input
                    type="text"
                    required
                    value={supportSubject}
                    onChange={(e) => setSupportSubject(e.target.value)}
                    placeholder="Örn. E22 Makinede GB4 Tahar Oranı Hakkında"
                    className="w-full h-9 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[#A7B7CC] mb-1 font-semibold">Mesajınız *</label>
                  <textarea
                    rows={5}
                    required
                    value={supportMessage}
                    onChange={(e) => setSupportMessage(e.target.value)}
                    placeholder="Karşılaştığınız durumu veya teknik talebinizi detaylı yazın..."
                    className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg p-3 text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none resize-none"
                  />
                </div>
              </div>

              {supportError && (
                <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800/80 text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{supportError}</span>
                </div>
              )}

              {supportSuccess && (
                <div className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/80 text-emerald-200 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{supportSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={supportSubmitting}
                className="w-full h-10 px-4 rounded-lg bg-[#EE6C4D] hover:bg-[#F27D60] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {supportSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Destek Talebini Gönder</span>
              </button>
            </form>

            <div className="xl:col-span-7 bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
              <div className="pb-3 border-b border-[#253042] flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#F1F5F9] flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#98C1D9]" />
                    <span>Gönderdiğim Destek Talepleri ({myTickets.length})</span>
                  </h2>
                  <p className="text-xs text-[#A7B7CC] mt-0.5">
                    Süper yönetici tarafından verilen yanıtlar burada canlı olarak görünür.
                  </p>
                </div>
              </div>

              {myTickets.length === 0 ? (
                <div className="py-10 text-center rounded-xl bg-[#151B26] border border-[#324056] text-xs text-[#A7B7CC]">
                  Henüz destek talebi göndermediniz. Soldaki formdan bize hemen ulaşabilirsiniz.
                </div>
              ) : (
                <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                  {myTickets.map((t) => (
                    <div
                      key={t.id}
                      className="p-4 rounded-xl bg-[#151B26] border border-[#324056] space-y-3 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-sm text-[#F1F5F9]">{t.subject}</div>
                          <div className="text-[11px] text-[#98C1D9] mt-0.5">
                            {SUPPORT_CATEGORY_LABELS[t.category]} · {formatDateTr(t.createdAt)}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold border ${
                            t.status === 'answered'
                              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/70'
                              : t.status === 'closed'
                              ? 'bg-[#293241] text-[#A7B7CC] border-[#324056]'
                              : 'bg-amber-950/60 text-amber-300 border-amber-700/70'
                          }`}
                        >
                          {SUPPORT_STATUS_LABELS[t.status]}
                        </span>
                      </div>

                      <p className="text-[#A7B7CC] whitespace-pre-wrap leading-relaxed">{t.message}</p>

                      {Array.isArray(t.replies) && t.replies.length > 0 ? (
                        <div className="space-y-2 pt-2 border-t border-[#253042]">
                          {t.replies.map((rep) => (
                            <div
                              key={rep.id}
                              className="p-3 rounded-lg bg-[#293241] border border-[#3D5A80]/60 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold text-[#E0FBFC]">
                                  {rep.senderName || 'Süper Yönetici Yanıtı'}
                                </span>
                                <span className="font-mono text-[#7C90AA]">
                                  {new Date(rep.createdAt).toLocaleString('tr-TR')}
                                </span>
                              </div>
                              <p className="text-[#F1F5F9] whitespace-pre-wrap leading-relaxed">
                                {rep.message}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : t.adminReply ? (
                        <div className="p-3 rounded-lg bg-[#293241] border border-[#3D5A80]/60 space-y-1">
                          <div className="text-[11px] font-semibold text-[#E0FBFC]">
                            Süper Yönetici Yanıtı
                          </div>
                          <p className="text-[#F1F5F9] whitespace-pre-wrap leading-relaxed">
                            {t.adminReply}
                          </p>
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#7C90AA] italic">
                          Talebiniz süper yönetici tarafından inceleniyor...
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            SECTION 5: ÇALIŞMA ALANI, VERİ & EMNİYET
        ================================================================ */}
        {section === 'workspace' && (
          <div className="space-y-5">
            <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
              <div className="pb-3 border-b border-[#253042]">
                <h1 className="font-display text-lg font-bold text-[#F1F5F9]">
                  Çalışma Alanı, Manuel Kayıt &amp; Emniyet
                </h1>
                <p className="text-xs text-[#A7B7CC] mt-0.5">
                  Değişiklikler yalnızca siz Kaydet düğmesine bastığınızda hesabınıza kalıcı olarak yazılır.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="p-4 rounded-xl bg-[#151B26] border border-[#324056] space-y-2">
                  <div className="text-xs text-[#98C1D9] font-semibold">Aktif Çalışma Belgesi</div>
                  <div className="text-base font-bold text-[#F1F5F9]">{currentPattern.title}</div>
                  <div className="text-xs font-mono text-[#A7B7CC] tabular-nums">
                    {fabricWidthCm} cm · {currentPattern.machine?.gauge || 'E22'} · {currentPattern.rows.length} Kurs
                  </div>
                  {onSaveWorkspace && (
                    <button
                      type="button"
                      onClick={onSaveWorkspace}
                      className="mt-2 h-9 px-4 rounded-lg bg-[#EE6C4D] hover:bg-[#F27D60] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Save className="w-4 h-4" />
                      <span>Çalışma Alanını Şimdi Kaydet</span>
                    </button>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-[#151B26] border border-[#324056] space-y-2.5">
                  <div className="text-xs text-[#98C1D9] font-semibold">Dosya, Emniyet &amp; Yardım</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={onOpenSafetySettings}
                      className="h-9 px-3 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#EE6C4D]" />
                      <span>Emniyet Sınırları</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenImport}
                      className="h-9 px-3 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Upload className="w-4 h-4 text-[#98C1D9]" />
                      <span>İçe Aktar</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenExport}
                      className="h-9 px-3 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Download className="w-4 h-4 text-[#98C1D9]" />
                      <span>Dışa Aktar</span>
                    </button>
                    {onOpenPortal && (
                      <button
                        type="button"
                        onClick={() => onOpenPortal('wiki')}
                        className="h-9 px-3 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <BookOpen className="w-4 h-4 text-[#98C1D9]" />
                        <span>Kullanım Kılavuzu</span>
                      </button>
                    )}
                    {onOpenPortal && (
                      <button
                        type="button"
                        onClick={() => onOpenPortal('landing')}
                        className="col-span-2 h-9 px-3 rounded-lg bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-xs font-semibold text-[#A7B7CC] hover:text-[#F1F5F9] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <Home className="w-4 h-4 text-[#98C1D9]" />
                        <span>Ana Sayfa / Portal Ekranına Dön</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </CadWorkspaceLayout>
  );
};
