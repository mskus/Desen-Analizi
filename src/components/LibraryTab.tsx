import React, { useState, useMemo, useEffect } from 'react';
import { PatternData, GuideBarId } from '../types';
import {
  Search,
  CheckCircle2,
  ArrowRight,
  BookmarkPlus,
  Trash2,
  Share2,
  Copy,
  Check,
  X,
  History,
  Star,
  Tag,
  Plus,
  MoreHorizontal,
} from 'lucide-react';
import { PatternThumbnail } from './PatternThumbnail';
import { createSharedPatternLink } from '../services/loggingService';
import { CadWorkspaceLayout, CadSidebarSection } from './ui/StudioPrimitives';
import { patternLibrary } from '../data/patternLibrary';

interface LibraryTabProps {
  currentPatternId: string;
  allPatterns: PatternData[];
  isSuperAdmin?: boolean;
  currentUserEmail?: string;
  onSelectPattern: (pattern: PatternData) => void;
  onSaveCurrentToLibrary: () => void;
  onDeletePattern?: (id: string) => void;
  onOpenVersionHistory?: (pattern: PatternData) => void;
  onUpdatePatternMetadata?: (
    pattern: PatternData,
    updates: { isFavorite?: boolean; tags?: string[] }
  ) => void;
}

const CATEGORIES = [
  'Tümü',
  'Halı & Zemin',
  'Bukle & Havlı',
  'Pelüş / Kadife',
  'Rölyef & Jakar',
  'Otomotiv Halısı',
  'Teknik',
  'Geometrik',
];

type SortOption = 'recent' | 'alpha' | 'courses' | 'favorites';
type BarRangeOption = 'all' | '1-2' | '3-4' | '5-6';

const SORT_OPTIONS: { id: SortOption; label: string }[] = [
  { id: 'recent', label: 'Varsayılan Sıra' },
  { id: 'favorites', label: 'Favoriler Önce' },
  { id: 'alpha', label: 'İsme Göre (A–Z)' },
  { id: 'courses', label: 'Kurs Sayısı (Çoktan Aza)' },
];

type LibraryScopeOption = 'all' | 'mine' | 'builtin';

const BUILTIN_IDS = new Set(patternLibrary.map((p) => p.id));

export const LibraryTab: React.FC<LibraryTabProps> = ({
  currentPatternId,
  allPatterns,
  isSuperAdmin = false,
  currentUserEmail,
  onSelectPattern,
  onSaveCurrentToLibrary,
  onDeletePattern,
  onOpenVersionHistory,
  onUpdatePatternMetadata,
}) => {
  const [libraryScope, setLibraryScope] = useState<LibraryScopeOption>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Tümü');
  const [selectedGauge, setSelectedGauge] = useState<string>('Tümü');
  const [barRange, setBarRange] = useState<BarRangeOption>('all');
  const [onlyFavorites, setOnlyFavorites] = useState<boolean>(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openMenuPatternId, setOpenMenuPatternId] = useState<string | null>(null);
  const [shareToast, setShareToast] = useState<{ msg: string; link?: string } | null>(null);
  const [tagDraftByPattern, setTagDraftByPattern] = useState<Record<string, string>>({});
  const [addingTagForId, setAddingTagForId] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuPatternId) return;
    const closeMenu = () => {
      setOpenMenuPatternId(null);
      setConfirmDeleteId(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    document.addEventListener('mousedown', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuPatternId]);

  const handleSharePattern = (pat: PatternData) => {
    try {
      const { url } = createSharedPatternLink(pat);
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(url).catch(() => {});
      }
      setShareToast({
        msg: `"${pat.title}" linki kopyalandı`,
        link: url,
      });
      setTimeout(() => setShareToast(null), 3600);

      if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ url })) {
        navigator
          .share({
            title: pat.title,
            text: `Warp Knitting Deseni: ${pat.title}`,
            url,
          })
          .catch(() => {});
      }
    } catch (err) {
      console.error('Share link generation failed', err);
    }
  };

  const handleConfirmDelete = (pat: PatternData) => {
    if (!onDeletePattern) return;
    onDeletePattern(pat.id);
    setConfirmDeleteId(null);
  };

  const handleAddTag = (pat: PatternData) => {
    const raw = (tagDraftByPattern[pat.id] || '').trim();
    if (!raw || !onUpdatePatternMetadata) return;
    const currentTags = Array.isArray(pat.tags) ? pat.tags : [];
    const exists = currentTags.some((t) => t.toLowerCase() === raw.toLowerCase());
    if (!exists) {
      onUpdatePatternMetadata(pat, { tags: [...currentTags, raw] });
    }
    setTagDraftByPattern((prev) => ({ ...prev, [pat.id]: '' }));
    setAddingTagForId(null);
  };

  const handleRemoveTag = (pat: PatternData, tagToRemove: string) => {
    if (!onUpdatePatternMetadata) return;
    const nextTags = (pat.tags || []).filter((t) => t !== tagToRemove);
    onUpdatePatternMetadata(pat, { tags: nextTags });
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { Tümü: allPatterns.length };
    allPatterns.forEach((p) => {
      const c = p.category || 'Teknik';
      counts[c] = (counts[c] || 0) + 1;
    });
    return counts;
  }, [allPatterns]);

  const availableGauges = useMemo(() => {
    const set = new Set<string>();
    allPatterns.forEach((p) => {
      if (p.machine?.gauge) set.add(p.machine.gauge);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [allPatterns]);

  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    allPatterns.forEach((p) => {
      (p.tags || []).forEach((t) => {
        const clean = t.trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'tr'));
  }, [allPatterns]);

  const availableOwners = useMemo(() => {
    if (!isSuperAdmin) return [];
    const set = new Set<string>();
    allPatterns.forEach((p) => {
      if (p.ownerEmail) set.add(p.ownerEmail);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [allPatterns, isSuperAdmin]);

  const favoriteCount = useMemo(
    () => allPatterns.filter((p) => Boolean(p.isFavorite)).length,
    [allPatterns]
  );

  const scopeCounts = useMemo(() => {
    const valid = Array.isArray(allPatterns) ? allPatterns.filter((p) => p && p.id) : [];
    const mine = valid.filter((p) => !BUILTIN_IDS.has(p.id)).length;
    const builtin = valid.filter((p) => BUILTIN_IDS.has(p.id)).length;
    return { all: valid.length, mine, builtin };
  }, [allPatterns]);

  const filteredPatterns = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = (Array.isArray(allPatterns) ? allPatterns : []).filter((pat) => {
      if (!pat || !pat.id) return false;
      const isBuiltin = BUILTIN_IDS.has(pat.id);
      if (libraryScope === 'mine' && isBuiltin) return false;
      if (libraryScope === 'builtin' && !isBuiltin) return false;

      const guideBars = pat.guideBars || {};
      const activeGbCount = Object.keys(guideBars).filter(
        (k) => guideBars[k as GuideBarId]?.active
      ).length;

      if (onlyFavorites && !pat.isFavorite) return false;
      if (selectedCategory !== 'Tümü' && pat.category !== selectedCategory) return false;
      if (selectedGauge !== 'Tümü' && (pat.machine?.gauge || '') !== selectedGauge) return false;

      if (barRange === '1-2' && (activeGbCount < 1 || activeGbCount > 2)) return false;
      if (barRange === '3-4' && (activeGbCount < 3 || activeGbCount > 4)) return false;
      if (barRange === '5-6' && activeGbCount < 5) return false;

      if (selectedTag && !(pat.tags || []).some((t) => t === selectedTag)) return false;

      if (isSuperAdmin && ownerFilter !== 'all') {
        if (ownerFilter === '__mine__') {
          if (
            !pat.ownerEmail ||
            !currentUserEmail ||
            pat.ownerEmail.toLowerCase() !== currentUserEmail.toLowerCase()
          ) {
            return false;
          }
        } else if ((pat.ownerEmail || '').toLowerCase() !== ownerFilter.toLowerCase()) {
          return false;
        }
      }

      if (q !== '') {
        const tagMatch = (pat.tags || []).some((t) => t.toLowerCase().includes(q));
        const textMatch =
          (pat.title || '').toLowerCase().includes(q) ||
          (pat.description || '').toLowerCase().includes(q) ||
          (pat.category || '').toLowerCase().includes(q) ||
          (pat.machine?.gauge || '').toLowerCase().includes(q) ||
          (pat.ownerEmail || '').toLowerCase().includes(q);
        if (!tagMatch && !textMatch) return false;
      }

      return true;
    });

    if (sortBy === 'favorites') {
      return [...list].sort((a, b) => {
        if (Boolean(a.isFavorite) !== Boolean(b.isFavorite)) {
          return a.isFavorite ? -1 : 1;
        }
        return (a.title || '').localeCompare(b.title || '', 'tr');
      });
    }
    if (sortBy === 'alpha') {
      return [...list].sort((a, b) => (a.title || '').localeCompare(b.title || '', 'tr'));
    }
    if (sortBy === 'courses') {
      return [...list].sort((a, b) => (b.rows?.length || 0) - (a.rows?.length || 0));
    }
    return list;
  }, [
    allPatterns,
    libraryScope,
    searchTerm,
    selectedCategory,
    selectedGauge,
    barRange,
    onlyFavorites,
    selectedTag,
    ownerFilter,
    isSuperAdmin,
    currentUserEmail,
    sortBy,
  ]);

  const hasActiveFilters =
    libraryScope !== 'all' ||
    searchTerm !== '' ||
    selectedCategory !== 'Tümü' ||
    selectedGauge !== 'Tümü' ||
    barRange !== 'all' ||
    onlyFavorites ||
    selectedTag !== null ||
    ownerFilter !== 'all';

  const resetAllFilters = () => {
    setLibraryScope('all');
    setSearchTerm('');
    setSelectedCategory('Tümü');
    setSelectedGauge('Tümü');
    setBarRange('all');
    setOnlyFavorites(false);
    setSelectedTag(null);
    setOwnerFilter('all');
  };

  const librarySidebar = (
    <>
      <CadSidebarSection title="Kütüphane İşlemleri">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onSaveCurrentToLibrary}
            className="w-full h-8 px-2.5 bg-[#EE6C4D] hover:bg-[#E05A3B] text-white rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
            <span>Aktif Deseni Kaydet</span>
          </button>
          <button
            type="button"
            onClick={() => setOnlyFavorites((prev) => !prev)}
            className={`w-full h-7.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              onlyFavorites
                ? 'bg-amber-950/60 text-amber-200 border-amber-600/80'
                : 'bg-[#151B26] text-[#A7B7CC] hover:text-white border-[#324056]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Star
                className={`w-3.5 h-3.5 ${
                  onlyFavorites ? 'text-amber-400 fill-amber-400' : 'text-[#98C1D9]'
                }`}
              />
              <span>Yalnızca Favoriler</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums">{favoriteCount}</span>
          </button>
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Gelişmiş Arama & Filtre">
        <div className="space-y-1.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#7C90AA] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Ad, etiket, fayn, açıklama..."
              className="w-full h-8 bg-[#151B26] border border-[#324056] rounded-lg pl-8 pr-7 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Aramayı temizle"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7C90AA] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <div>
              <label className="block text-[10px] text-[#7C90AA] mb-1">Fayn (Gauge)</label>
              <select
                value={selectedGauge}
                onChange={(e) => setSelectedGauge(e.target.value)}
                className="w-full h-8 bg-[#151B26] border border-[#324056] rounded-lg px-2 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
              >
                <option value="Tümü">Tüm Faynlar</option>
                {availableGauges.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-[#7C90AA] mb-1">Tarak Sayısı</label>
              <select
                value={barRange}
                onChange={(e) => setBarRange(e.target.value as BarRangeOption)}
                className="w-full h-8 bg-[#151B26] border border-[#324056] rounded-lg px-2 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
              >
                <option value="all">Tümü</option>
                <option value="1-2">1–2 Tarak</option>
                <option value="3-4">3–4 Tarak</option>
                <option value="5-6">5–6 Tarak</option>
              </select>
            </div>
          </div>

          {isSuperAdmin && availableOwners.length > 0 && (
            <div>
              <label className="block text-[10px] text-[#7C90AA] mb-1">Hesap Sahibi</label>
              <select
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                className="w-full h-8 bg-[#151B26] border border-[#324056] rounded-lg px-2 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
              >
                <option value="all">Tüm Hesaplar</option>
                <option value="__mine__">Yalnızca Benim Desenlerim</option>
                {availableOwners.map((email) => (
                  <option key={email} value={email}>
                    {email}
                  </option>
                ))}
              </select>
            </div>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="w-full h-7 rounded-md bg-[#293241] hover:bg-[#323E52] text-[11px] font-semibold text-[#E0FBFC] border border-[#324056] cursor-pointer transition-colors"
            >
              Tüm Filtreleri Temizle
            </button>
          )}
        </div>
      </CadSidebarSection>

      {availableTags.length > 0 && (
        <CadSidebarSection title="Etiketler">
          <div className="flex flex-wrap gap-1.5">
            {availableTags.map(({ tag, count }) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag((prev) => (prev === tag ? null : tag))}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]'
                      : 'bg-[#151B26] text-[#A7B7CC] border-[#324056] hover:text-white'
                  }`}
                >
                  <Tag className="w-3 h-3 shrink-0" />
                  <span>{tag}</span>
                  <span className="font-mono text-[10px] opacity-75">{count}</span>
                </button>
              );
            })}
          </div>
        </CadSidebarSection>
      )}

      <CadSidebarSection title="Sıralama">
        <div className="space-y-1">
          {SORT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSortBy(opt.id)}
              className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium transition-colors cursor-pointer ${
                sortBy === opt.id
                  ? 'bg-[#3D5A80] text-[#E0FBFC] font-semibold'
                  : 'bg-[#151B26] text-[#A7B7CC] hover:text-white border border-[#253042]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Kategoriler">
        <div className="space-y-1">
          {CATEGORIES.map((cat) => {
            const count = categoryCounts[cat] || 0;
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3D5A80] text-[#E0FBFC] font-semibold'
                    : 'bg-[#151B26] text-[#A7B7CC] hover:text-white border border-[#253042]'
                }`}
              >
                <span className="truncate">{cat}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-[#E0FBFC]' : 'text-[#7C90AA]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </CadSidebarSection>
    </>
  );

  return (
    <CadWorkspaceLayout
      title="Desen Kütüphanesi"
      meta={`${filteredPatterns.length} / ${allPatterns.length} desen`}
      sidebar={librarySidebar}
      mobileTriggerLabel="Filtre & Arama"
    >
      {shareToast && (
        <div className="bg-[#1D2432] border border-[#98C1D9]/60 text-[#E0FBFC] px-3.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 fixed top-14 right-3 z-50 shadow-2xl max-w-sm">
          <div className="flex items-center gap-2 min-w-0">
            <Check className="w-4 h-4 text-[#98C1D9] shrink-0" />
            <span className="truncate">{shareToast.msg}</span>
          </div>
          {shareToast.link && (
            <button
              type="button"
              onClick={() => {
                if (navigator.clipboard) navigator.clipboard.writeText(shareToast.link!);
              }}
              className="p-1.5 hover:bg-[#293241] rounded text-[#98C1D9] hover:text-white shrink-0 cursor-pointer"
              title="Tekrar Kopyala"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Kayıt Kaynağı Sekme Şeridi (Kayıtlılarım / Tüm Kütüphane / Hazır Şablonlar) */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#151B26] border border-[#324056]">
          {(
            [
              { id: 'all', label: 'Tüm Kütüphane', count: scopeCounts.all },
              { id: 'mine', label: 'Kayıtlılarım', count: scopeCounts.mine },
              { id: 'builtin', label: 'Hazır Şablonlar', count: scopeCounts.builtin },
            ] as const
          ).map((scope) => {
            const active = libraryScope === scope.id;
            return (
              <button
                key={scope.id}
                type="button"
                onClick={() => setLibraryScope(scope.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'text-[#A7B7CC] hover:text-white hover:bg-[#1D2432]'
                }`}
              >
                <span>{scope.label}</span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">
                  {scope.count}
                </span>
              </button>
            );
          })}
        </div>

        <span className="text-[11px] font-mono text-[#7C90AA]">
          {filteredPatterns.length} desen listeleniyor
        </span>
      </div>

      {filteredPatterns.length === 0 ? (
        <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-[#A7B7CC]">
            {allPatterns.length === 0
              ? 'Henüz kayıtlı desen bulunmuyor.'
              : libraryScope === 'mine' && scopeCounts.mine === 0
              ? 'Henüz kullanıcı hesabınıza kaydedilmiş özel desen yok. Sol veya üst menüdeki Kaydet butonuyla ilk deseninizi kaydedebilirsiniz.'
              : 'Arama ve filtre kriterlerinize uygun desen bulunamadı.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-4 py-2 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              Filtreyi Temizle
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
          {filteredPatterns.map((pat) => {
            const isActive = pat.id === currentPatternId;
            const guideBars = pat.guideBars || {};
            const activeGbCount = Object.keys(guideBars).filter(
              (k) => guideBars[k as GuideBarId]?.active
            ).length;
            const courseCount = Array.isArray(pat.rows) ? pat.rows.length : 0;
            const isCustomCloud = !BUILTIN_IDS.has(pat.id);
            const isOtherOwner = Boolean(
              isSuperAdmin &&
                pat.ownerEmail &&
                currentUserEmail &&
                pat.ownerEmail.toLowerCase() !== currentUserEmail.toLowerCase()
            );
            const patTags = Array.isArray(pat.tags) ? pat.tags : [];

            return (
              <div
                key={pat.id}
                className={`group rounded-xl border p-3 flex flex-col justify-between transition-colors ${
                  isActive
                    ? 'bg-[#1D2432] border-[#98C1D9]'
                    : 'bg-[#1D2432] border-[#324056] hover:border-[#4F6584]'
                }`}
              >
                <div className="space-y-2.5">
                  <div
                    onClick={() => onSelectPattern(pat)}
                    className="cursor-pointer space-y-2"
                  >
                    <PatternThumbnail pattern={pat} className="w-full h-28" />

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-medium text-[#98C1D9] truncate">
                          {pat.category}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {isCustomCloud && (
                            <span className="px-1.5 py-0.5 rounded bg-[#151B26] border border-[#324056] font-mono text-[10px] font-bold text-[#E0FBFC]">
                              v{pat.version || 1}
                            </span>
                          )}
                          {onUpdatePatternMetadata && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdatePatternMetadata(pat, { isFavorite: !pat.isFavorite });
                              }}
                              title={pat.isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                              className={`p-1 rounded-md border transition-colors cursor-pointer ${
                                pat.isFavorite
                                  ? 'bg-amber-950/60 border-amber-500/70 text-amber-400'
                                  : 'bg-[#151B26] border-[#324056] text-[#7C90AA] hover:text-amber-300'
                              }`}
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${pat.isFavorite ? 'fill-amber-400' : ''}`}
                              />
                            </button>
                          )}
                        </div>
                      </div>

                      <h3
                        className="text-sm font-bold text-[#F1F5F9] tracking-tight truncate group-hover:text-[#E0FBFC] transition-colors"
                        title={pat.title}
                      >
                        {pat.title}
                      </h3>

                      <div className="flex items-center gap-1.5 text-[11px] text-[#A7B7CC] font-mono tabular-nums">
                        <span>{courseCount}K</span>
                        <span aria-hidden="true" className="text-[#4F617B]">·</span>
                        <span>{activeGbCount} Tarak</span>
                        <span aria-hidden="true" className="text-[#4F617B]">·</span>
                        <span>{pat.machine?.gauge || 'E22'}</span>
                      </div>

                      {isOtherOwner && pat.ownerEmail && (
                        <div
                          className="text-[10px] font-mono text-amber-300 truncate"
                          title={`Sahip: ${pat.ownerEmail}`}
                        >
                          Sahip: {pat.ownerEmail}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Tags Row */}
                  {(patTags.length > 0 || onUpdatePatternMetadata) && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1">
                      {patTags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#151B26] border border-[#324056] text-[10px] font-medium text-[#A7B7CC]"
                        >
                          <span
                            onClick={() => setSelectedTag(tag)}
                            className="cursor-pointer hover:text-white"
                          >
                            #{tag}
                          </span>
                          {onUpdatePatternMetadata && (
                            <button
                              type="button"
                              onClick={() => handleRemoveTag(pat, tag)}
                              aria-label={`${tag} etiketini kaldır`}
                              className="text-[#7C90AA] hover:text-rose-300 cursor-pointer"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </span>
                      ))}

                      {onUpdatePatternMetadata &&
                        (addingTagForId === pat.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleAddTag(pat);
                            }}
                            className="inline-flex items-center gap-1"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={tagDraftByPattern[pat.id] || ''}
                              onChange={(e) =>
                                setTagDraftByPattern((prev) => ({
                                  ...prev,
                                  [pat.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setAddingTagForId(null);
                              }}
                              placeholder="Etiket..."
                              className="w-20 h-5 px-1.5 rounded bg-[#10151F] border border-[#98C1D9] text-[10px] text-[#F1F5F9] focus:outline-none"
                            />
                            <button
                              type="submit"
                              className="h-5 px-1.5 rounded bg-[#3D5A80] text-[#E0FBFC] text-[10px] font-semibold cursor-pointer"
                            >
                              Ekle
                            </button>
                            <button
                              type="button"
                              onClick={() => setAddingTagForId(null)}
                              className="text-[#7C90AA] hover:text-white cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAddingTagForId(pat.id)}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-dashed border-[#324056] hover:border-[#98C1D9] text-[10px] text-[#7C90AA] hover:text-[#E0FBFC] cursor-pointer transition-colors"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            <span>Etiket</span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                <div className="pt-2.5 mt-3 border-t border-[#253042] flex items-center justify-between gap-2">
                  <span className="font-mono tabular-nums text-[10px] text-[#7C90AA] truncate">
                    {pat.createdAt || ''}
                  </span>

                  <div className="flex items-center gap-1.5 relative">
                    <div
                      className="relative"
                      onMouseDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setOpenMenuPatternId((prev) => (prev === pat.id ? null : pat.id));
                        }}
                        aria-expanded={openMenuPatternId === pat.id}
                        aria-label="Desen seçenekleri"
                        title="Diğer işlemler (Sürümler, Paylaş, Sil)"
                        className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-all cursor-pointer ${
                          openMenuPatternId === pat.id
                            ? 'bg-[#293241] border-[#98C1D9] text-white opacity-100'
                            : 'bg-[#151B26] hover:bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
                        }`}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      {openMenuPatternId === pat.id && (
                        <div className="absolute right-0 bottom-9 z-30 w-44 bg-[#1D2432] border border-[#3D5A80]/70 rounded-xl shadow-2xl py-1 text-xs wk-animate-fade">
                          {isCustomCloud && onOpenVersionHistory && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuPatternId(null);
                                onOpenVersionHistory(pat);
                              }}
                              className="w-full px-3 py-2 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5 text-[#98C1D9]" />
                              <span>Sürüm Geçmişi</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuPatternId(null);
                              handleSharePattern(pat);
                            }}
                            className="w-full px-3 py-2 text-left text-[#F1F5F9] hover:bg-[#293241] flex items-center gap-2 cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5 text-[#98C1D9]" />
                            <span>Bağlantıyı Paylaş</span>
                          </button>

                          {onDeletePattern && (
                            <>
                              <div className="my-1 border-t border-[#253042]" />
                              {confirmDeleteId === pat.id ? (
                                <div className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 bg-rose-950/60">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleConfirmDelete(pat);
                                      setOpenMenuPatternId(null);
                                    }}
                                    className="px-2 py-1 rounded bg-rose-700 hover:bg-rose-600 text-white font-bold text-[11px] cursor-pointer"
                                  >
                                    Onayla
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 text-[#A7B7CC] hover:text-white text-[11px] cursor-pointer"
                                  >
                                    İptal
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(pat.id)}
                                  className="w-full px-3 py-2 text-left text-rose-300 hover:bg-rose-950/50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Deseni Sil</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectPattern(pat)}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#293241] border border-[#98C1D9]/60 text-[#E0FBFC]'
                          : 'bg-[#EE6C4D] hover:bg-[#F27D60] text-white'
                      }`}
                    >
                      {isActive ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#98C1D9]" />
                          <span>Aktif</span>
                        </>
                      ) : (
                        <>
                          <span>Aç</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </CadWorkspaceLayout>
  );
};

