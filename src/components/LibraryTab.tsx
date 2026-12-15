import React, { useState, useMemo } from 'react';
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

type SortOption = 'recent' | 'alpha' | 'courses';

const SORT_OPTIONS: { id: SortOption; label: string }[] = [
  { id: 'recent', label: 'Varsayılan Sıra' },
  { id: 'alpha', label: 'İsme Göre (A–Z)' },
  { id: 'courses', label: 'Kurs Sayısı (Çoktan Aza)' },
];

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
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Tümü');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [shareToast, setShareToast] = useState<{ msg: string; link?: string } | null>(null);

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

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { Tümü: allPatterns.length };
    allPatterns.forEach((p) => {
      const c = p.category || 'Teknik';
      counts[c] = (counts[c] || 0) + 1;
    });
    return counts;
  }, [allPatterns]);

  const filteredPatterns = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = (Array.isArray(allPatterns) ? allPatterns : []).filter((pat) => {
      if (!pat || !pat.id) return false;
      const matchesSearch =
        q === '' ||
        (pat.title || '').toLowerCase().includes(q) ||
        (pat.description || '').toLowerCase().includes(q) ||
        (pat.category || '').toLowerCase().includes(q);
      const matchesCategory =
        selectedCategory === 'Tümü' || pat.category === selectedCategory;
      return matchesSearch && matchesCategory;
    });

    if (sortBy === 'alpha') {
      return [...list].sort((a, b) => (a.title || '').localeCompare(b.title || '', 'tr'));
    }
    if (sortBy === 'courses') {
      return [...list].sort((a, b) => (b.rows?.length || 0) - (a.rows?.length || 0));
    }
    return list;
  }, [allPatterns, searchTerm, selectedCategory, sortBy]);

  const librarySidebar = (
    <>
      <CadSidebarSection title="Kütüphane İşlemleri">
        <button
          type="button"
          onClick={onSaveCurrentToLibrary}
          className="w-full h-9 px-3 bg-[#EE6C4D] hover:bg-[#E05A3B] text-white rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
          <span>Aktif Deseni Kaydet</span>
        </button>
      </CadSidebarSection>

      <CadSidebarSection title="Desen Ara">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#7C90AA] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Ad, kategori, açıklama..."
            className="w-full h-8.5 bg-[#151B26] border border-[#324056] rounded-lg pl-8 pr-7 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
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
      </CadSidebarSection>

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
        <div className="bg-[#1D2432] border border-[#98C1D9]/60 text-[#E0FBFC] px-3.5 py-2.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 fixed top-14 right-3 z-50 shadow-2xl max-w-sm">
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

      {filteredPatterns.length === 0 ? (
        <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-[#A7B7CC]">
            {allPatterns.length === 0
              ? 'Henüz kayıtlı desen bulunmuyor.'
              : 'Arama kriterlerinize uygun desen bulunamadı.'}
          </p>
          {(searchTerm !== '' || selectedCategory !== 'Tümü') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedCategory('Tümü');
              }}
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

            return (
              <div
                key={pat.id}
                className={`group rounded-xl border p-3 flex flex-col justify-between transition-colors ${
                  isActive
                    ? 'bg-[#1D2432] border-[#98C1D9]'
                    : 'bg-[#1D2432] border-[#324056] hover:border-[#4F6584]'
                }`}
              >
                <div
                  onClick={() => onSelectPattern(pat)}
                  className="flex gap-3 items-start cursor-pointer"
                >
                  <PatternThumbnail pattern={pat} />

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-medium text-[#98C1D9] truncate">
                        {pat.category}
                      </span>
                      {isCustomCloud && (
                        <span className="px-1.5 py-0.5 rounded bg-[#151B26] border border-[#324056] font-mono text-[10px] font-bold text-[#E0FBFC] shrink-0">
                          v{pat.version || 1}
                        </span>
                      )}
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
                      <div className="text-[10px] font-mono text-amber-300 truncate" title={`Sahip: ${pat.ownerEmail}`}>
                        Sahip: {pat.ownerEmail}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 mt-3 border-t border-[#253042] flex items-center justify-between gap-2">
                  <span className="font-mono tabular-nums text-[10px] text-[#7C90AA] truncate">
                    {pat.createdAt || ''}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {isCustomCloud && onOpenVersionHistory && (
                      <button
                        type="button"
                        onClick={() => onOpenVersionHistory(pat)}
                        className="w-8 h-8 flex items-center justify-center text-[#98C1D9] hover:text-white bg-[#151B26] hover:bg-[#293241] border border-[#324056] rounded-lg transition-colors cursor-pointer"
                        title="Sürüm Geçmişi"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSharePattern(pat)}
                      className="h-8 px-2.5 text-[#A7B7CC] hover:text-white bg-[#151B26] hover:bg-[#293241] border border-[#324056] rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium"
                      title="Paylaş"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span className="hidden xs:inline">Paylaş</span>
                    </button>

                    {onDeletePattern &&
                      (confirmDeleteId === pat.id ? (
                        <div className="flex items-center gap-1 bg-rose-950/90 border border-rose-700 rounded-lg px-2 h-8">
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(pat)}
                            className="text-xs font-bold text-rose-200 hover:text-white px-1 cursor-pointer"
                          >
                            Sil
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-xs text-[#A7B7CC] hover:text-white pl-1.5 border-l border-rose-800 cursor-pointer"
                          >
                            İptal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(pat.id)}
                          className="w-8 h-8 flex items-center justify-center text-[#7C90AA] hover:text-rose-400 bg-[#151B26] hover:bg-[#293241] border border-[#324056] rounded-lg transition-colors cursor-pointer"
                          title="Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ))}

                    <button
                      type="button"
                      onClick={() => onSelectPattern(pat)}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#293241] border border-[#98C1D9]/60 text-[#E0FBFC]'
                          : 'bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC]'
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
