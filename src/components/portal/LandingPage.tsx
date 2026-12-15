import React from 'react';
import { PortalView, PricingCatalog } from '../../types';
import heroCadImg from '../../assets/images/hero_warpknitt_3d_cad_1797343751827.jpg';
import {
  Play,
  ArrowRight,
  Layers,
  Cog,
  Sliders,
  Table2,
  Cpu,
} from 'lucide-react';

interface LandingPageProps {
  onNavigate: (view: PortalView) => void;
  onStartDemo: () => void;
  demoExpired?: boolean;
  pricingCatalog: PricingCatalog;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigate,
  onStartDemo,
  demoExpired = false,
}) => {
  return (
    <div className="bg-[#070A12] text-slate-100">
      {/* HERO SECTION — Strictly focused on the Warp Knitting CAD Platform */}
      <section className="border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="text-xs font-mono uppercase tracking-[0.18em] text-sky-400 font-semibold">
                ÇÖZGÜLÜ ÖRME CAD &amp; 3D SİMÜLASYON PLATFORMU
              </div>

              <h1
                className="font-bold tracking-tight text-white leading-[1.08]"
                style={{ fontSize: 'clamp(2.1rem, 3.6vw, 3.35rem)' }}
              >
                Çözgülü Örme Desen Tasarımı, 3D İlmek Yapısı ve Canlı Tarak Kinematiği
              </h1>

              <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                GB1–GB6 tarak hareketlerini, tahar dizilimlerini ve iğne kancalarında oluşan ilmek yapısını doğrudan tarayıcıda GPU destekli 2D ve 3D olarak simüle edin.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!demoExpired ? (
                  <button
                    type="button"
                    onClick={onStartDemo}
                    className="px-6 py-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>15 Dakikalık Demoyu Başlat</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('pricing')}
                    className="px-6 py-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <span>Paketleri İncele</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate('wiki')}
                  className="px-5 py-3 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
                >
                  Kullanım Kılavuzu
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-xl overflow-hidden border border-slate-800 bg-[#0F172A]">
                <img
                  src={heroCadImg}
                  alt="WARPKNITT 3D çözgülü örme kumaş ve tarak simülasyonu"
                  className="w-full aspect-video object-cover block"
                />
                <div className="px-4 py-3 border-t border-slate-800 bg-[#0B1120] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <span className="flex items-center gap-2 font-medium">
                    <Cpu className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>WebGL2 GPU · 3D İlmek Topolojisi · Canlı İğne Örme Simülasyonu</span>
                  </span>
                  <span className="font-mono text-sky-400">GB1–GB6</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PLATFORM MODULES — Strictly Warp-Knitting Engineering Capabilities */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="mb-8">
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Örme Tasarım ve Simülasyon Modülleri
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-sky-400">
              <span className="font-mono text-xs font-semibold">01. 3D KUMAŞ &amp; İLMEK GÖRÜNÜMÜ</span>
              <Layers className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-white">
              Gerçek 3D İlmek Topolojisi ve Lif Kalınlığı
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Kapalı ve açık ilmekleri, ön/arka yüz bağlantıları (overlap / underlap), atlama ipliklerini ve her tarağın dtex kalınlığını 360° döndürerek inceleyin.
            </p>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-sky-400">
              <span className="font-mono text-xs font-semibold">02. 3D TARAK &amp; İĞNE KİNEMATİĞİ</span>
              <Cog className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-white">
              İğne Hareketleriyle Eş Zamanlı Canlı Kumaş Örme
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              GB1–GB6 tarak raylarının iğne aralarından salınım ve kayma hareketini, ipliklerin iğne kancasına yatırılışını ve iğne yatağı altında kumaşın kurs kurs örülüşünü izleyin.
            </p>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-emerald-400">
              <span className="font-mono text-xs font-semibold">03. EDİTÖR &amp; HEDEF TEL PLANLAYICI</span>
              <Sliders className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-white">
              Oran Korumalı Taar Planlama ve Çakışma Kontrolü
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Zincir hareket kodlarını görsel editörde düzenleyin; farklı makine iğne sayılarına geçerken tarak dizim oranlarını koruyun ve atlama kaynaklı tarak çakışmalarını önleyin.
            </p>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-amber-400">
              <span className="font-mono text-xs font-semibold">04. MAKİNE PROFİLİ &amp; ÜRETİM TABLOSU</span>
              <Table2 className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-white">
              Kesin İğne Hesabı, Rack Tansiyon ve Rapor Çıktısı
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Makine fayn (E18–E36), çalışma eni ve kesin toplam iğne sayısını kaydedin; iplik tüketimi, gramaj analizi ve kurs hareket tablolarını PDF/CSV olarak dışa aktarın.
            </p>
          </div>
        </div>
      </section>

      {/* QUIET FOOTER */}
      <footer className="border-t border-slate-800/90 bg-[#060910]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
          <div className="font-semibold text-slate-200">
            WARPKNITT CAD · Çözgülü Örme Tasarım ve 3D Simülasyon Platformu
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => onNavigate('pricing')} className="hover:text-white cursor-pointer">
              Fiyatlandırma
            </button>
            <button type="button" onClick={() => onNavigate('wiki')} className="hover:text-white cursor-pointer">
              Kullanım Kılavuzu
            </button>
            <button type="button" onClick={() => onNavigate('login')} className="hover:text-white cursor-pointer">
              Üye Girişi
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
