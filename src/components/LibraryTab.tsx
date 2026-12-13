import React, { useState, useMemo } from 'react';
import { PatternData, GuideBarId } from '../types';
import { Search, CheckCircle2, ArrowRight, BookmarkPlus, Trash2, Share2, Copy, Check } from 'lucide-react';
import { PatternThumbnail } from './PatternThumbnail';
import { createSharedPatternLink } from '../services/loggingService';

interface LibraryTabProps {
  currentPatternId: string;
  allPatterns: PatternData[];
  onSelectPattern: (pattern: PatternData) => void;
  onSaveCurrentToLibrary: () => void;
  onDeletePattern?: (id: string) => void;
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

export const LibraryTab: React.FC<LibraryTabProps> = ({
  currentPatternId,
  allPatterns,
  onSelectPattern,
  onSaveCurrentToLibrary,
  onDeletePattern,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Tümü');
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

  const filteredPatterns = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (Array.isArray(allPatterns) ? allPatterns : []).filter((pat) => {
      if (!pat || !pat.id) return false;
      const matchesSearch =
        q === '' ||
        (pat.title || '').toLowerCase().includes(q) ||
        (pat.description || '').toLowerCase().includes(q);
      const matchesCategory =
        selectedCategory === 'Tümü' || pat.category === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [allPatterns, searchTerm, selectedCategory]);

  return (
    <div className="w-full max-w-[1600px] mx-auto px-2 sm:px-3 py-2 space-y-2.5">
      {shareToast && (
        <div className="bg-emerald-950/95 border border-emerald-700 text-emerald-100 px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 fixed top-14 right-3 z-50 shadow-2xl max-w-sm">
          <div className="flex items-center gap-1.5 min-w-0">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">{shareToast.msg}</span>
          </div>
          {shareToast.link && (
            <button
              type="button"
              onClick={() => {
                if (navigator.clipboard) navigator.clipboard.writeText(shareToast.link!);
              }}
              className="p-1.5 hover:bg-emerald-900 rounded text-emerald-300 hover:text-white shrink-0 cursor-pointer"
              title="Tekrar Kopyala"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Search & Category Strip */}
      <section className="bg-[#111827] border border-slate-800 rounded-xl p-2 sm:p-2.5 space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Desen ara..."
              className="w-full h-10 sm:h-9 bg-[#0B0F17] border border-slate-700 rounded-lg pl-9 pr-3 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <button
            type="button"
            onClick={onSaveCurrentToLibrary}
            className="h-10 sm:h-9 px-3 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <BookmarkPlus className="w-4 h-4" />
            <span>Kaydet</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#0B0F17] text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      {/* Pattern Cards Grid */}
      {filteredPatterns.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-8 text-center space-y-2.5">
          <p className="text-xs font-medium text-slate-400">
            {allPatterns.length === 0
              ? 'Kayıtlı desen yok.'
              : 'Eşleşen desen bulunamadı.'}
          </p>
          {(searchTerm !== '' || selectedCategory !== 'Tümü') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedCategory('Tümü');
              }}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              Filtreyi Temizle
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
          {filteredPatterns.map((pat) => {
            const isActive = pat.id === currentPatternId;
            const guideBars = pat.guideBars || {};
            const activeGbCount = Object.keys(guideBars).filter(
              (k) => guideBars[k as GuideBarId]?.active
            ).length;
            const courseCount = Array.isArray(pat.rows) ? pat.rows.length : 0;

            return (
              <div
                key={pat.id}
                className={`group rounded-xl border p-2.5 flex flex-col justify-between transition-colors ${
                  isActive
                    ? 'bg-[#111827] border-blue-500'
                    : 'bg-[#111827] border-slate-800 hover:border-slate-700'
                }`}
              >
                <div
                  onClick={() => onSelectPattern(pat)}
                  className="flex gap-2.5 items-start cursor-pointer"
                >
                  <PatternThumbnail pattern={pat} />

                  <div className="flex-1 min-w-0 space-y-1">
                    <span className="text-[11px] font-medium text-slate-400 block truncate">
                      {pat.category}
                    </span>

                    <h3
                      className="text-sm font-bold text-white tracking-tight truncate"
                      title={pat.title}
                    >
                      {pat.title}
                    </h3>

                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono tabular-nums">
                      <span>{courseCount}K</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeGbCount} Tarak</span>
                      <span aria-hidden="true">·</span>
                      <span>{pat.machine?.gauge || 'E22'}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 mt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                  <span className="font-mono tabular-nums text-[10px] text-slate-500 truncate">
                    {pat.createdAt || ''}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSharePattern(pat)}
                      className="h-9 sm:h-8 px-2 text-slate-300 hover:text-white bg-[#0B0F17] hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium"
                      title="Paylaş"
                    >
                      <Share2 className="w-3.5 h-3.5 text-slate-400" />
                      <span className="hidden xs:inline">Paylaş</span>
                    </button>

                    {onDeletePattern &&
                      (confirmDeleteId === pat.id ? (
                        <div className="flex items-center gap-1 bg-rose-950/90 border border-rose-700 rounded-lg px-2 h-9 sm:h-8">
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
                            className="text-xs text-slate-300 hover:text-white pl-1.5 border-l border-rose-800 cursor-pointer"
                          >
                            İptal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(pat.id)}
                          className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-rose-400 bg-[#0B0F17] border border-slate-800 rounded-lg transition-colors cursor-pointer"
                          title="Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ))}

                    <button
                      type="button"
                      onClick={() => onSelectPattern(pat)}
                      className={`h-9 sm:h-8 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-emerald-600 text-white'
                          : 'bg-blue-600 hover:bg-blue-500 text-white'
                      }`}
                    >
                      {isActive ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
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
    </div>
  );
};
