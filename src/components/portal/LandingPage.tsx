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
    <div className="bg-[#151B26] text-[#F1F5F9]">
      {/* HERO SECTION — Strictly focused on the Warp Knitting CAD Platform */}
      <section className="border-b border-[#253042]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="text-xs font-mono tracking-[0.14em] text-[#98C1D9] font-semibold">
                Çözgülü Örme CAD &amp; 3D Simülasyon Platformu
              </div>

              <h1
                className="font-bold tracking-tight text-[#F1F5F9] leading-[1.08]"
                style={{ fontSize: 'clamp(2.1rem, 3.6vw, 3.35rem)' }}
              >
                Çözgülü Örme Desen Tasarımı, 3D İlmek Yapısı ve Canlı Tarak Kinematiği
              </h1>

              <p className="text-base text-[#A7B7CC] leading-relaxed max-w-xl">
                GB1–GB6 tarak hareketlerini, tahar dizilimlerini ve iğne kancalarında oluşan ilmek yapısını doğrudan tarayıcıda GPU destekli 2D ve 3D olarak simüle edin.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!demoExpired ? (
                  <button
                    type="button"
                    onClick={onStartDemo}
                    className="px-6 py-3 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>15 Dakikalık Demoyu Başlat</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('pricing')}
                    className="px-6 py-3 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <span>Paketleri İncele</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate('wiki')}
                  className="px-5 py-3 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#E0FBFC] text-sm font-semibold transition-colors cursor-pointer"
                >
                  Kullanım Kılavuzu
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-xl overflow-hidden border border-[#324056] bg-[#1D2432]">
                <img
                  src={heroCadImg}
                  alt="WARPKNITT 3D çözgülü örme kumaş ve tarak simülasyonu"
                  className="w-full aspect-video object-cover block"
                />
                <div className="px-4 py-3 border-t border-[#324056] bg-[#10151F] flex flex-wrap items-center justify-between gap-2 text-xs text-[#A7B7CC]">
                  <span className="flex items-center gap-2 font-medium">
                    <Cpu className="w-4 h-4 text-[#98C1D9] shrink-0" />
                    <span>WebGPU / WebGL2 · 3D İlmek Topolojisi · Canlı İğne Örme Simülasyonu</span>
                  </span>
                  <span className="font-mono text-[#E0FBFC] font-semibold">GB1–GB6</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PLATFORM MODULES — Strictly Warp-Knitting Engineering Capabilities */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#F1F5F9]">
              Örme Tasarım ve Simülasyon Modülleri
            </h2>
            <p className="text-sm text-[#A7B7CC] mt-1">
              Endüstriyel çözgülü örme mühendisliği için bütünleşik stüdyo araçları
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#98C1D9]">
              <span className="font-mono text-xs font-semibold">01 · 3D Kumaş &amp; İlmek Görünümü</span>
              <Layers className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              Gerçek 3D İlmek Topolojisi ve Lif Kalınlığı
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Kapalı ve açık ilmekleri, ön/arka yüz bağlantıları (overlap / underlap), atlama ipliklerini ve her tarağın dtex kalınlığını 360° döndürerek inceleyin.
            </p>
          </div>

          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#98C1D9]">
              <span className="font-mono text-xs font-semibold">02 · 3D Tarak &amp; İğne Kinematiği</span>
              <Cog className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              İğne Hareketleriyle Eş Zamanlı Canlı Kumaş Örme
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              GB1–GB6 tarak raylarının iğne aralarından salınım ve kayma hareketini, ipliklerin iğne kancasına yatırılışını ve iğne yatağı altında kumaşın kurs kurs örülüşünü izleyin.
            </p>
          </div>

          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#E0FBFC]">
              <span className="font-mono text-xs font-semibold">03 · Editör &amp; Hedef Tel Planlayıcı</span>
              <Sliders className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              Oran Korumalı Taar Planlama ve Çakışma Kontrolü
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Zincir hareket kodlarını görsel editörde düzenleyin; farklı makine iğne sayılarına geçerken tarak dizim oranlarını koruyun ve atlama kaynaklı tarak çakışmalarını önleyin.
            </p>
          </div>

          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#EE6C4D]">
              <span className="font-mono text-xs font-semibold">04 · Makine Profili &amp; Üretim Tablosu</span>
              <Table2 className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              Kesin İğne Hesabı, Rack Tansiyon ve Rapor Çıktısı
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Makine fayn (E18–E36), çalışma eni ve kesin toplam iğne sayısını kaydedin; iplik tüketimi, gramaj analizi ve kurs hareket tablolarını PDF/CSV olarak dışa aktarın.
            </p>
          </div>
        </div>
      </section>

      {/* QUIET FOOTER */}
      <footer className="border-t border-[#253042] bg-[#10151F]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#7C90AA]">
          <div className="font-semibold text-[#A7B7CC]">
            WARPKNITT CAD · Çözgülü Örme Tasarım ve 3D Simülasyon Platformu
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => onNavigate('pricing')} className="hover:text-[#F1F5F9] cursor-pointer transition-colors">
              Fiyatlandırma
            </button>
            <button type="button" onClick={() => onNavigate('wiki')} className="hover:text-[#F1F5F9] cursor-pointer transition-colors">
              Kullanım Kılavuzu
            </button>
            <button type="button" onClick={() => onNavigate('login')} className="hover:text-[#F1F5F9] cursor-pointer transition-colors">
              Üye Girişi
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
