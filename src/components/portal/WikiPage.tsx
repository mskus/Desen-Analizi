import React, { useMemo, useState } from 'react';
import { PortalView } from '../../types';
import { WIKI_ARTICLES } from '../../data/wikiContent';
import { Search, BookOpen, Clock, Lightbulb, Play, ArrowRight } from 'lucide-react';

interface WikiPageProps {
  onNavigate: (view: PortalView) => void;
  onStartDemo: () => void;
}

export const WikiPage: React.FC<WikiPageProps> = ({ onNavigate, onStartDemo }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Tümü');
  const [selectedArticleId, setSelectedArticleId] = useState<string>(WIKI_ARTICLES[0].id);

  const categories = useMemo(() => {
    const uniq = Array.from(new Set(WIKI_ARTICLES.map((a) => a.category)));
    return ['Tümü', ...uniq];
  }, []);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return WIKI_ARTICLES.filter((art) => {
      if (selectedCategory !== 'Tümü' && art.category !== selectedCategory) return false;
      if (!q) return true;
      const inTitle = art.title.toLowerCase().includes(q);
      const inSummary = art.summary.toLowerCase().includes(q);
      const inSections = art.sections.some(
        (s) =>
          s.heading.toLowerCase().includes(q) ||
          s.body.toLowerCase().includes(q) ||
          s.bullets?.some((b) => b.toLowerCase().includes(q))
      );
      return inTitle || inSummary || inSections;
    });
  }, [searchQuery, selectedCategory]);

  const activeArticle =
    filteredArticles.find((a) => a.id === selectedArticleId) ||
    filteredArticles[0] ||
    WIKI_ARTICLES[0];

  return (
    <div className="bg-[#151B26] text-[#F1F5F9] py-10 lg:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        {/* Top Search & Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#253042] pb-6">
          <div className="max-w-2xl">
            <div className="text-xs font-mono tracking-[0.14em] text-[#98C1D9] font-semibold mb-2">
              Kullanım Kılavuzu &amp; Teknik Wiki
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-[#F1F5F9]">
              WARPKNITT CAD Dokümantasyon Merkezi
            </h1>
            <p className="text-sm text-[#A7B7CC] mt-2">
              GPU hızlandırmalı 2D/3D modları, tarak kinematiği, hedef tel planlama ve rol yetkilendirme rehberleri.
            </p>
          </div>

          <div className="w-full lg:w-80 relative">
            <Search className="w-4 h-4 text-[#7C90AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Konu, modül veya özellik ara..."
              className="w-full bg-[#1D2432] border border-[#324056] focus:border-[#98C1D9] rounded-lg pl-10 pr-4 py-2.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
            />
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-[#3D5A80] border-[#98C1D9]/40 text-[#E0FBFC]'
                  : 'bg-[#1D2432] border-[#324056] text-[#A7B7CC] hover:text-[#F1F5F9] hover:border-[#3D5A80]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Main 2-Column Wiki Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Article Sidebar */}
          <aside className="lg:col-span-4 space-y-2">
            {filteredArticles.length === 0 ? (
              <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 text-xs text-[#A7B7CC]">
                Aramanızla eşleşen kılavuz başlığı bulunamadı.
              </div>
            ) : (
              filteredArticles.map((art) => {
                const isActive = activeArticle.id === art.id;
                return (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => setSelectedArticleId(art.id)}
                    className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#293241] border-[#98C1D9]/60'
                        : 'bg-[#1D2432] border-[#324056] hover:border-[#3D5A80]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#98C1D9]">
                      <span>{art.category}</span>
                      <span className="text-[#7C90AA] flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" /> {art.readMinutes} dk
                      </span>
                    </div>
                    <div className="text-sm font-bold text-[#F1F5F9] mt-1.5">{art.title}</div>
                    <div className="text-xs text-[#A7B7CC] mt-1 line-clamp-2">{art.summary}</div>
                  </button>
                );
              })
            )}
          </aside>

          {/* Article Reader */}
          <article className="lg:col-span-8 bg-[#1D2432] border border-[#324056] rounded-xl p-6 sm:p-8 space-y-7">
            <div className="border-b border-[#253042] pb-5">
              <div className="flex items-center gap-2 text-xs font-mono text-[#98C1D9] font-semibold">
                <BookOpen className="w-3.5 h-3.5" />
                <span>{activeArticle.category}</span>
                <span className="text-[#324056]">·</span>
                <span className="text-[#A7B7CC] tabular-nums">{activeArticle.readMinutes} dk okuma</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#F1F5F9] mt-2">
                {activeArticle.title}
              </h2>
              <p className="text-sm text-[#A7B7CC] mt-2 leading-relaxed">{activeArticle.summary}</p>
            </div>

            <div className="space-y-6">
              {activeArticle.sections.map((sec, idx) => (
                <section key={idx} className="space-y-3">
                  <h3 className="text-lg font-bold text-[#F1F5F9]">{sec.heading}</h3>
                  <p className="text-sm text-[#A7B7CC] leading-relaxed">{sec.body}</p>
                  {sec.bullets && sec.bullets.length > 0 && (
                    <ul className="space-y-2 pl-4 list-disc text-sm text-[#A7B7CC]">
                      {sec.bullets.map((b, bIdx) => (
                        <li key={bIdx} className="leading-relaxed">
                          {b}
                        </li>
                      ))}
                    </ul>
                  )}
                  {sec.tip && (
                    <div className="bg-[#151B26] border border-[#3D5A80]/70 rounded-lg p-4 flex items-start gap-3 text-xs text-[#E0FBFC]">
                      <Lightbulb className="w-4 h-4 text-[#98C1D9] shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{sec.tip}</span>
                    </div>
                  )}
                </section>
              ))}
            </div>

            <div className="pt-6 border-t border-[#253042] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#A7B7CC]">
                Bu özellikleri doğrudan tarayıcı üzerinde denemek ister misiniz?
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="px-4 py-2 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>15 Dk Demo Başlat</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('pricing')}
                  className="px-4 py-2 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#E0FBFC] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span>Paketleri Gör</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
};
