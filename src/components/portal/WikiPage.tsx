import React, { useMemo, useState } from 'react';
import { PortalView } from '../../types';
import { WIKI_ARTICLES } from '../../data/wikiContent';
import {
  Search,
  BookOpen,
  Clock,
  Lightbulb,
  Play,
  ArrowRight,
  ArrowLeft,
  X,
  Tag,
  MessageSquare,
  Keyboard,
} from 'lucide-react';

interface WikiPageProps {
  onNavigate: (view: PortalView) => void;
  onStartDemo: () => void;
}

const POPULAR_SEARCH_TAGS = ['kısayol', 'tahar', 'hedef tel', 'rack', 'fayn', 'dtex', 'sürüm', 'ilmek'];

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
      const inTags = art.tags.some((t) => t.toLowerCase().includes(q));
      const inSections = art.sections.some(
        (s) =>
          s.heading.toLowerCase().includes(q) ||
          s.body.toLowerCase().includes(q) ||
          (s.tip && s.tip.toLowerCase().includes(q)) ||
          s.bullets?.some((b) => b.toLowerCase().includes(q))
      );
      const inShortcuts = art.shortcutGroups?.some(
        (g) =>
          g.title.toLowerCase().includes(q) ||
          g.subtitle.toLowerCase().includes(q) ||
          g.items.some(
            (it) =>
              it.action.toLowerCase().includes(q) ||
              (it.detail && it.detail.toLowerCase().includes(q)) ||
              it.keys.some((k) => k.toLowerCase().includes(q))
          )
      );
      return inTitle || inSummary || inTags || inSections || Boolean(inShortcuts);
    });
  }, [searchQuery, selectedCategory]);

  const activeArticle =
    filteredArticles.find((a) => a.id === selectedArticleId) ||
    filteredArticles[0] ||
    WIKI_ARTICLES[0];

  const activeIndex = filteredArticles.findIndex((a) => a.id === activeArticle.id);
  const prevArticle = activeIndex > 0 ? filteredArticles[activeIndex - 1] : null;
  const nextArticle =
    activeIndex >= 0 && activeIndex < filteredArticles.length - 1
      ? filteredArticles[activeIndex + 1]
      : null;

  return (
    <div className="bg-[#151B26] text-[#F1F5F9] py-10 lg:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-7">
        {/* Top Search & Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#253042] pb-6">
          <div className="max-w-2xl">
            <div className="text-xs font-mono tracking-[0.14em] text-[#98C1D9] font-semibold mb-2">
              KULLANIM KILAVUZU &amp; ÖRME MÜHENDİSLİĞİ REHBERİ
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-[#F1F5F9]">
              WARPKNITT Dokümantasyon ve Eğitim Merkezi
            </h1>
            <p className="text-sm text-[#A7B7CC] mt-2 leading-relaxed">
              Tarak ve iğne hareketleri, zincir notasyonu, hedef tel &amp; taar planlama, fayn/iğne hesabı, rack tansiyon tabloları ve sürüm yönetimi hakkında kapsamlı teknik rehberler.
            </p>
          </div>

          <div className="w-full lg:w-96 space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#7C90AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Konu, terim veya işlem ara (örn. tahar, rack, E22)..."
                aria-label="Kılavuzda ara"
                className="w-full bg-[#1D2432] border border-[#324056] focus:border-[#98C1D9] rounded-xl pl-10 pr-10 py-2.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7C90AA] hover:text-[#F1F5F9] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[#7C90AA] flex items-center gap-1">
                <Tag className="w-3 h-3" /> Hızlı Ara:
              </span>
              {POPULAR_SEARCH_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSearchQuery(tag)}
                  className="px-2 py-0.5 rounded bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[#98C1D9] hover:text-[#E0FBFC] cursor-pointer transition-colors"
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Category Filter Bar + Match Count */}
        <div className="flex flex-wrap items-center justify-between gap-3">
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

          <div className="text-xs font-mono text-[#98C1D9] tabular-nums">
            {filteredArticles.length} / {WIKI_ARTICLES.length} konu listeleniyor
          </div>
        </div>

        {/* Main 2-Column Wiki Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Article Sidebar */}
          <aside className="lg:col-span-4 space-y-2.5">
            {filteredArticles.length === 0 ? (
              <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-6 text-xs text-[#A7B7CC] space-y-3">
                <div>&ldquo;{searchQuery}&rdquo; aramasıyla eşleşen kılavuz başlığı bulunamadı.</div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('Tümü');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#3D5A80] text-[#E0FBFC] font-semibold cursor-pointer"
                >
                  Tüm Konuları Göster
                </button>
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
                        ? 'bg-[#293241] border-[#EE6C4D]'
                        : 'bg-[#1D2432] border-[#324056] hover:border-[#3D5A80]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#98C1D9]">
                      <span>{art.category}</span>
                      <span className="text-[#7C90AA] flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" /> {art.readMinutes} dk
                      </span>
                    </div>
                    <div className="text-sm font-bold text-[#F1F5F9] mt-1.5 leading-snug">
                      {art.title}
                    </div>
                    <div className="text-xs text-[#A7B7CC] mt-1 line-clamp-2 leading-relaxed">
                      {art.summary}
                    </div>
                  </button>
                );
              })
            )}
          </aside>

          {/* Article Reader */}
          <article className="lg:col-span-8 bg-[#1D2432] border border-[#324056] rounded-2xl p-6 sm:p-8 space-y-7">
            <div className="border-b border-[#253042] pb-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#98C1D9] font-semibold">
                <BookOpen className="w-3.5 h-3.5" />
                <span>{activeArticle.category}</span>
                <span className="text-[#324056]">·</span>
                <span className="text-[#A7B7CC] tabular-nums">{activeArticle.readMinutes} dk okuma</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#F1F5F9] leading-tight">
                {activeArticle.title}
              </h2>
              <p className="text-sm text-[#A7B7CC] leading-relaxed">{activeArticle.summary}</p>

              {/* In-article quick section links */}
              {activeArticle.sections.length > 1 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activeArticle.sections.map((sec, idx) => (
                    <a
                      key={idx}
                      href={`#wiki-sec-${idx}`}
                      className="px-2.5 py-1 rounded-md bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[11px] text-[#98C1D9] hover:text-[#E0FBFC] transition-colors"
                    >
                      {idx + 1}. {sec.heading}
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-6">
              {activeArticle.sections.map((sec, idx) => (
                <section id={`wiki-sec-${idx}`} key={idx} className="space-y-3 scroll-mt-16">
                  <h3 className="text-lg font-bold text-[#F1F5F9]">{sec.heading}</h3>
                  <p className="text-sm text-[#A7B7CC] leading-relaxed">{sec.body}</p>
                  {sec.bullets && sec.bullets.length > 0 && (
                    <ul className="space-y-2 pl-5 list-disc text-sm text-[#A7B7CC]">
                      {sec.bullets.map((b, bIdx) => (
                        <li key={bIdx} className="leading-relaxed">
                          {b}
                        </li>
                      ))}
                    </ul>
                  )}
                  {sec.tip && (
                    <div className="bg-[#151B26] border border-[#3D5A80]/70 rounded-xl p-4 flex items-start gap-3 text-xs text-[#E0FBFC]">
                      <Lightbulb className="w-4 h-4 text-[#EE6C4D] shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{sec.tip}</span>
                    </div>
                  )}
                </section>
              ))}

              {activeArticle.shortcutGroups && activeArticle.shortcutGroups.length > 0 && (
                <div className="space-y-5 pt-2">
                  {activeArticle.shortcutGroups.map((group) => (
                    <section
                      key={group.id}
                      className="rounded-xl border border-[#324056] bg-[#151B26] overflow-hidden"
                    >
                      <div className="px-4 py-3 border-b border-[#253042] bg-[#19202D] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Keyboard className="w-4 h-4 text-[#98C1D9] shrink-0" />
                          <h4 className="text-sm font-bold text-[#F1F5F9]">{group.title}</h4>
                        </div>
                        <span className="text-xs text-[#A7B7CC]">{group.subtitle}</span>
                      </div>
                      <div className="divide-y divide-[#253042]">
                        {group.items.map((item, sIdx) => (
                          <div
                            key={sIdx}
                            className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#1D2432]/70 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F1F5F9]">{item.action}</div>
                              {item.detail && (
                                <div className="text-xs text-[#A7B7CC] mt-0.5">{item.detail}</div>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {item.keys.map((k, kIdx) => (
                                <React.Fragment key={kIdx}>
                                  {kIdx > 0 && k !== '–' && item.keys[kIdx - 1] !== '–' && (
                                    <span className="text-[11px] text-[#7C90AA] font-mono">+</span>
                                  )}
                                  {k === '–' ? (
                                    <span className="text-[11px] text-[#7C90AA] font-mono px-0.5">–</span>
                                  ) : (
                                    <kbd className="min-w-[26px] h-6.5 px-2 inline-flex items-center justify-center rounded-md bg-[#293241] border border-[#3B4C66] border-b-2 text-xs font-mono font-bold text-[#E0FBFC] whitespace-nowrap">
                                      {k}
                                    </kbd>
                                  )}
                                </React.Fragment>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>

            {/* Article Prev / Next Stepper */}
            {(prevArticle || nextArticle) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-[#253042]">
                {prevArticle ? (
                  <button
                    type="button"
                    onClick={() => setSelectedArticleId(prevArticle.id)}
                    className="p-3.5 rounded-xl bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-left cursor-pointer transition-colors"
                  >
                    <div className="text-[11px] text-[#7C90AA] flex items-center gap-1">
                      <ArrowLeft className="w-3 h-3" /> Önceki Konu
                    </div>
                    <div className="text-xs font-bold text-[#F1F5F9] mt-1 line-clamp-1">
                      {prevArticle.title}
                    </div>
                  </button>
                ) : (
                  <div />
                )}

                {nextArticle && (
                  <button
                    type="button"
                    onClick={() => setSelectedArticleId(nextArticle.id)}
                    className="p-3.5 rounded-xl bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-right cursor-pointer transition-colors"
                  >
                    <div className="text-[11px] text-[#7C90AA] flex items-center justify-end gap-1">
                      Sonraki Konu <ArrowRight className="w-3 h-3" />
                    </div>
                    <div className="text-xs font-bold text-[#F1F5F9] mt-1 line-clamp-1">
                      {nextArticle.title}
                    </div>
                  </button>
                )}
              </div>
            )}

            <div className="pt-5 border-t border-[#253042] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#A7B7CC]">
                Aradığınız özel bir desen veya makine ayarı mı var? Ekibimize doğrudan sorabilirsiniz.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('landing');
                    window.setTimeout(() => {
                      document.getElementById('iletisim')?.scrollIntoView({ behavior: 'smooth' });
                    }, 120);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#E0FBFC] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#98C1D9]" />
                  <span>Destek / İletişim</span>
                </button>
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
                  className="px-4 py-2 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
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
