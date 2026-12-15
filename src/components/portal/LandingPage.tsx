import React, { useState } from 'react';
import { PortalView, PricingCatalog, SupportTicket } from '../../types';
import heroCadImg from '../../assets/images/hero_warpknitt_3d_cad_1797343751827.jpg';
import raschelLoomImg from '../../assets/images/raschel_loom_hero_1797367644583.jpg';
import warpFabricImg from '../../assets/images/warp_knitted_fabric_1797367642109.jpg';
import yarnBeamsImg from '../../assets/images/textile_warp_beams_1797367642653.jpg';
import { submitSupportTicket, SUPPORT_CATEGORY_LABELS } from '../../services/supportService';
import {
  Play,
  ArrowRight,
  Layers,
  Cog,
  Sliders,
  Table2,
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Mail,
  Building2,
  ShieldCheck,
  BookOpen,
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
  pricingCatalog,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>('sales');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);
    setSubmitting(true);
    try {
      await submitSupportTicket({
        name,
        email,
        company,
        phone,
        category,
        subject,
        message,
        source: 'landing',
      });
      setName('');
      setEmail('');
      setCompany('');
      setPhone('');
      setSubject('');
      setMessage('');
      setSubmitSuccess(
        'Mesajınız destek ekibimize ve süper yönetici paneline iletildi. En kısa sürede sizinle iletişime geçeceğiz.'
      );
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Mesaj gönderilirken bir hata oluştu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#151B26] text-[#F1F5F9]">
      {/* HERO SECTION — Pure Textile Engineering & Warp Knitting Craftsmanship */}
      <section className="border-b border-[#253042]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="text-xs font-mono tracking-[0.14em] text-[#98C1D9] font-semibold">
                ÇÖZGÜLÜ ÖRME DESEN, TAHAR VE ÜRETİM PLANLAMA PLATFORMU
              </div>

              <h1
                className="font-bold tracking-tight text-[#F1F5F9] leading-[1.08]"
                style={{ fontSize: 'clamp(2rem, 3.5vw, 3.25rem)' }}
              >
                Raşel ve Triko Tezgahları İçin Numune Öncesi Kusursuz Desen Mühendisliği
              </h1>

              <p className="text-base text-[#A7B7CC] leading-relaxed max-w-xl">
                Tezgaha çözgü leventi takmadan önce GB1–GB6 tarak hareketlerini, tahar dizilimlerini, dtex iplik kalınlıklarını ve iğne kancası ilmek bağlantılarını doğrudan üretim gerçekliğinde görün ve doğrulayın.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!demoExpired ? (
                  <button
                    type="button"
                    onClick={onStartDemo}
                    className="px-6 py-3.5 rounded-xl bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-sm font-bold transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>15 Dakikalık Demoyu Başlat</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('pricing')}
                    className="px-6 py-3.5 rounded-xl bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-sm font-bold transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <span>Üyelik Paketlerini İncele</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate('pricing')}
                  className="px-5 py-3.5 rounded-xl bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] text-sm font-semibold transition-colors cursor-pointer"
                >
                  Paketler &amp; Fiyatlandırma
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('wiki')}
                  className="px-4 py-3.5 rounded-xl bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#A7B7CC] hover:text-[#F1F5F9] text-sm font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Kullanım Kılavuzu</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#253042] text-xs">
                <div>
                  <div className="font-mono font-bold text-base text-[#E0FBFC]">GB1–GB6</div>
                  <div className="text-[#7C90AA] mt-0.5">Çok Taraklı Örme</div>
                </div>
                <div>
                  <div className="font-mono font-bold text-base text-[#E0FBFC]">E14–E40</div>
                  <div className="text-[#7C90AA] mt-0.5">Fayn &amp; İğne Hesabı</div>
                </div>
                <div>
                  <div className="font-mono font-bold text-base text-[#E0FBFC]">480 Kurs</div>
                  <div className="text-[#7C90AA] mt-0.5">Rack &amp; Sarfiyat Tablosu</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl overflow-hidden border border-[#324056] bg-[#1D2432]">
                <img
                  src={raschelLoomImg}
                  alt="Endüstriyel raşel çözgülü örme makinesi üretim hattı"
                  className="w-full aspect-video object-cover block"
                />
                <div className="px-4 py-3 border-t border-[#324056] bg-[#10151F] flex flex-wrap items-center justify-between gap-2 text-xs text-[#A7B7CC]">
                  <span className="font-medium text-[#E0FBFC]">
                    Raşel · Triko · Jakarlı Tül · Teknik Örme &amp; Halı Kumaşları
                  </span>
                  <span className="font-mono text-[#98C1D9] font-semibold">TMK TEKSTİL</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* TEXTILE SHOWCASE GALLERY — Real Application & Fabric Structure Photos */}
      <section className="border-b border-[#253042] bg-[#10151F]/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="text-xs font-mono tracking-[0.12em] text-[#98C1D9] font-semibold mb-1">
                SEKTÖREL UYGULAMA ALANLARI
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-[#F1F5F9]">
                İplikten Bitmiş Kumaşa Tüm Örme Süreci Tek Stüdyoda
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-[#1D2432] border border-[#324056] rounded-2xl overflow-hidden flex flex-col">
              <img
                src={warpFabricImg}
                alt="Çözgülü örme spacer file ve kadife kumaş dokusu"
                className="w-full aspect-[4/3] object-cover block"
              />
              <div className="p-5 space-y-2 flex-1">
                <div className="text-xs font-mono text-[#98C1D9] font-semibold">
                  KUMAŞ DOKUSU &amp; İLMEK ANALİZİ
                </div>
                <h3 className="text-base font-bold text-[#F1F5F9]">
                  Tül, Kadife, Halı ve Teknik File Yapıları
                </h3>
                <p className="text-xs text-[#A7B7CC] leading-relaxed">
                  Kapalı ve açık ilmeklerin, gözenek açıklıklarının ve çok katmanlı lif kalınlıklarının kumaş yüzeyi üzerindeki gerçek etkisini üretim öncesi görün.
                </p>
              </div>
            </div>

            <div className="bg-[#1D2432] border border-[#324056] rounded-2xl overflow-hidden flex flex-col">
              <img
                src={yarnBeamsImg}
                alt="Çözgülü örme cağlığı ve polyester iplik bobinleri"
                className="w-full aspect-[4/3] object-cover block"
              />
              <div className="p-5 space-y-2 flex-1">
                <div className="text-xs font-mono text-[#98C1D9] font-semibold">
                  LEVENT &amp; HEDEF TEL PLANLAMA
                </div>
                <h3 className="text-base font-bold text-[#F1F5F9]">
                  Eşit Tel Dağıtımlı Tahar ve Cağlık Uyumu
                </h3>
                <p className="text-xs text-[#A7B7CC] leading-relaxed">
                  Elimizdeki çözgü leventindeki tel sayısına ve kumaş enine göre tüm taraklara eşit tel dağıtan tahar dizilimini saniyeler içinde hesaplayın.
                </p>
              </div>
            </div>

            <div className="bg-[#1D2432] border border-[#324056] rounded-2xl overflow-hidden flex flex-col">
              <img
                src={heroCadImg}
                alt="WARPKNITT tarak hareketleri ve ilmek bağlantı simülasyonu"
                className="w-full aspect-[4/3] object-cover block"
              />
              <div className="p-5 space-y-2 flex-1">
                <div className="text-xs font-mono text-[#98C1D9] font-semibold">
                  TARAK SALINIMI &amp; İĞNE HAREKETİ
                </div>
                <h3 className="text-base font-bold text-[#F1F5F9]">
                  İğne Kırmadan Güvenli Tezgah Başlangıcı
                </h3>
                <p className="text-xs text-[#A7B7CC] leading-relaxed">
                  GB1–GB6 tarak raylarının iğne aralarından geçişini adım adım takip edin; aşırı atlama ve tarak çakışmalarını henüz desen aşamasında yakalayın.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* TEXTILE ENGINEERING MODULES */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="text-xs font-mono tracking-[0.12em] text-[#98C1D9] font-semibold mb-1">
              TEKNİK YETENEKLER
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-[#F1F5F9]">
              Çözgülü Örme Fabrikaları ve Desen Odaları İçin Bütünleşik Araçlar
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-2xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#98C1D9]">
              <span className="font-mono text-xs font-semibold">01 · KUMAŞ &amp; İLMEK İNCELEME</span>
              <Layers className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              Gerçek dtex ve Katman Sırasıyla İlmek Yapısı
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Her tarağa ayrı dtex numarası, renk ve geçirgenlik tanımlayın. Ön yüz ilmek başları (overlap) ile arka yüz bağlantılarını (underlap) tek bir tarağı izole ederek kolayca doğrulayın.
            </p>
          </div>

          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-2xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#98C1D9]">
              <span className="font-mono text-xs font-semibold">02 · TARAK &amp; İĞNE UYUMU</span>
              <Cog className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              GB1–GB6 Tarak Rayları ve Kanca Yatırım Kontrolü
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Tarak raylarının yükseklik farkını, yanal kayma (shog) mesafesini ve kurs ilerleyişini canlı olarak izleyin. Makine operatörüne geçmeden önce tarak salınım emniyetinden emin olun.
            </p>
          </div>

          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-2xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#E0FBFC]">
              <span className="font-mono text-xs font-semibold">03 · ZİNCİR EDİTÖRÜ &amp; PLANLAYICI</span>
              <Sliders className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              Oran Korumalı Eşit Tel &amp; Taar Planlayıcı
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Standart zincir notasyonlarıyla desen yazın; yeni makine iğne sayısına geçerken tüm taraklara eşit tel dağıtan otomatik tahar planlamasıyla levent hazırlığını hızlandırın.
            </p>
          </div>

          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-2xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#EE6C4D]">
              <span className="font-mono text-xs font-semibold">04 · MAKİNE PROFİLİ &amp; ÜRETİM KARTI</span>
              <Table2 className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              Kesin İğne Hesabı, Rack Tansiyon ve Gramaj Analizi
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Tezgah faynını (E14–E40), çalışma enini ve kesin toplam iğne sayısını kaydedin; 480 kurs (rack) iplik sarfiyatı, m² gramaj tahmini ve üretim raporlarını PDF/CSV olarak alın.
            </p>
          </div>
        </div>
      </section>

      {/* CONTACT & SUPPORT SECTION (#iletisim) */}
      <section id="iletisim" className="border-t border-[#253042] bg-[#10151F]/70 scroll-mt-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div>
                <div className="text-xs font-mono tracking-[0.12em] text-[#98C1D9] font-semibold mb-1.5">
                  İLETİŞİM &amp; TEKNİK DESTEK
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#F1F5F9] leading-tight">
                  Desen Odanız veya Tezgah Kurulumunuz İçin Bize Ulaşın
                </h2>
                <p className="text-sm text-[#A7B7CC] mt-3 leading-relaxed">
                  Özel fabrika lisanslaması, mevcut tezgahlarınıza göre makine profili tanımlama, tahar danışmanlığı veya teknik destek için mesaj bırakabilirsiniz. Tüm talepler doğrudan yönetici destek paneline düşer ve hızla yanıtlanır.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-4 rounded-xl bg-[#1D2432] border border-[#324056] flex items-start gap-3">
                  <Mail className="w-4 h-4 text-[#98C1D9] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[#F1F5F9]">Doğrudan Destek &amp; Lisans E-postası</div>
                    <div className="font-mono text-[#E0FBFC] mt-0.5">
                      {pricingCatalog.supportEmail || 'msafakkus@gmail.com'}
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#1D2432] border border-[#324056] flex items-start gap-3">
                  <Building2 className="w-4 h-4 text-[#98C1D9] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[#F1F5F9]">Kurumsal Uygulama &amp; Eğitim</div>
                    <div className="text-[#A7B7CC] mt-0.5 leading-relaxed">
                      Raşel ve triko desen departmanlarınız için çok kullanıcılı hesap kurulumu ve ekip eğitimi.
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#1D2432] border border-[#324056] flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-[#EE6C4D] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[#F1F5F9]">Hesap İçi Canlı Yanıt Takibi</div>
                    <div className="text-[#A7B7CC] mt-0.5 leading-relaxed">
                      Üye girişi yaptıktan sonra Ayarlar &gt; Destek Taleplerim ekranından gönderdiğiniz mesajları ve yönetici yanıtlarını canlı takip edebilirsiniz.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="lg:col-span-7 bg-[#1D2432] border border-[#324056] rounded-2xl p-6 sm:p-8 space-y-4"
            >
              <div className="border-b border-[#253042] pb-3">
                <h3 className="text-lg font-bold text-[#F1F5F9]">Destek &amp; İletişim Formu</h3>
                <p className="text-xs text-[#A7B7CC] mt-0.5">
                  Formu doldurduğunuzda talebiniz anında süper yönetici destek kutusuna iletilir.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">Ad Soyad *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Örn. Mehmet Kaya"
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">E-posta Adresi *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@tekstil.com"
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">Firma / Fabrika Adı</label>
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Örn. Anadolu Örme Tekstil A.Ş."
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">Telefon</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="05XX XXX XX XX"
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">Talep Türü</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 text-sm text-[#F1F5F9] focus:outline-none"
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
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">Konu *</label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Örn. Kurumsal Paket veya Desen Desteği"
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-semibold text-[#A7B7CC] mb-1.5">Mesajınız *</label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Makine tipiniz (Raşel/Triko), fayn değeri, kullanıcı sayınız veya sorunuz hakkında bilgi yazın..."
                  className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg p-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none resize-none"
                />
              </div>

              {submitError && (
                <div className="p-3.5 rounded-lg bg-rose-950/50 border border-rose-800/80 text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {submitSuccess && (
                <div className="p-3.5 rounded-lg bg-emerald-950/50 border border-emerald-800/80 text-emerald-200 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{submitSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-5 rounded-xl bg-[#EE6C4D] hover:bg-[#E05A3B] disabled:opacity-60 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Mesajı Gönder</span>
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* QUIET FOOTER */}
      <footer className="border-t border-[#253042] bg-[#10151F]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#7C90AA]">
          <div className="font-semibold text-[#A7B7CC]">
            WARPKNITT · Çözgülü Örme Desen Tasarım ve Üretim Planlama Platformu
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => onNavigate('pricing')} className="hover:text-[#F1F5F9] cursor-pointer transition-colors">
              Fiyatlandırma
            </button>
            <button type="button" onClick={() => onNavigate('wiki')} className="hover:text-[#F1F5F9] cursor-pointer transition-colors">
              Kullanım Kılavuzu
            </button>
            <a href="#iletisim" className="hover:text-[#F1F5F9] transition-colors">
              İletişim
            </a>
            <button type="button" onClick={() => onNavigate('login')} className="hover:text-[#F1F5F9] cursor-pointer transition-colors">
              Üye Girişi
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
