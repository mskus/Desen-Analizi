import React, { useState, useEffect } from 'react';
import { PlanTier, PortalView, PricingCatalog, UserProfile } from '../../types';
import { createSubscriptionRequest } from '../../services/membershipService';
import { logActivityEvent } from '../../services/loggingService';
import {
  Check,
  Building2,
  CreditCard,
  Copy,
  CheckCircle2,
  AlertCircle,
  Play,
  ArrowRight,
  Loader2,
  ShieldCheck,
} from 'lucide-react';

interface PricingPageProps {
  catalog: PricingCatalog;
  userProfile: UserProfile | null;
  onNavigate: (view: PortalView) => void;
  onStartDemo: () => void;
}

export const PricingPage: React.FC<PricingPageProps> = ({
  catalog,
  userProfile,
  onNavigate,
  onStartDemo,
}) => {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<PlanTier>('pro');
  const [paymentTab, setPaymentTab] = useState<'iyzico' | 'bank_transfer'>('iyzico');
  const [iyzicoConfigured, setIyzicoConfigured] = useState<boolean>(false);

  const [fullName, setFullName] = useState(userProfile?.displayName || '');
  const [email, setEmail] = useState(userProfile?.email || '');
  const [company, setCompany] = useState(userProfile?.company || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [referenceNote, setReferenceNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copiedIban, setCopiedIban] = useState(false);

  useEffect(() => {
    if (userProfile) {
      if (!fullName && userProfile.displayName) setFullName(userProfile.displayName);
      if (!email && userProfile.email) setEmail(userProfile.email);
      if (!company && userProfile.company) setCompany(userProfile.company);
      if (!phone && userProfile.phone) setPhone(userProfile.phone);
    }
  }, [userProfile]);

  useEffect(() => {
    fetch('/api/billing/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { iyzicoConfigured?: boolean } | null) => {
        if (data && typeof data.iyzicoConfigured === 'boolean') {
          setIyzicoConfigured(data.iyzicoConfigured);
        }
      })
      .catch(() => {});
  }, []);

  const activeTier =
    catalog.tiers.find((t) => t.id === selectedPlan) || catalog.tiers[1] || catalog.tiers[0];
  const activeAmount =
    billingCycle === 'yearly' ? activeTier.yearlyPriceTry : activeTier.monthlyPriceTry;

  const handleCopyIban = () => {
    navigator.clipboard?.writeText(catalog.iban).catch(() => {});
    setCopiedIban(true);
    window.setTimeout(() => setCopiedIban(false), 2000);
  };

  const handleBankTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    const cleanEmail = email.trim().toLowerCase();
    if (fullName.trim().length < 2) {
      setSubmitError('Lütfen ad ve soyadınızı girin.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSubmitError('Lütfen geçerli bir e-posta adresi girin.');
      return;
    }

    setSubmitting(true);
    try {
      await createSubscriptionRequest({
        uid: userProfile?.uid,
        email: cleanEmail,
        fullName: fullName.trim(),
        company: company.trim(),
        phone: phone.trim(),
        plan: activeTier.id,
        billingCycle,
        amountTry: activeAmount,
        paymentMethod: 'bank_transfer',
        referenceNote: referenceNote.trim(),
      });

      logActivityEvent({
        type: 'subscription_requested',
        actionTitle: 'Üyelik / Havale Talebi Gönderildi',
        details: `${activeTier.name} (${billingCycle === 'yearly' ? 'Yıllık' : 'Aylık'} · ${activeAmount.toLocaleString('tr-TR')} ₺) · ${cleanEmail}`,
        tabName: 'Fiyatlandırma',
        updatePresence: false,
      }).catch(() => {});

      setSubmitSuccess(
        `${activeTier.name} (${billingCycle === 'yearly' ? 'Yıllık' : 'Aylık'}) başvurunuz kaydedildi. Yönetici onayladığında hesabınız aktif olacak ve ${cleanEmail} adresine bilgi e-postası gönderilecektir.`
      );
      setReferenceNote('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Talep gönderilirken bir hata oluştu.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleIyzicoCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    const cleanEmail = email.trim().toLowerCase();
    if (fullName.trim().length < 2) {
      setSubmitError('Lütfen ad ve soyadınızı girin.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSubmitError('Kartlı ödeme oturumu için geçerli bir e-posta adresi girin.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: activeTier.id,
          billingCycle,
          email: cleanEmail,
          fullName: fullName.trim(),
          phone: phone.trim(),
          company: company.trim(),
        }),
      });
      const data = (await resp.json()) as {
        mode?: 'iyzico' | 'manual_required';
        paymentPageUrl?: string;
        message?: string;
        error?: string;
      };

      if (!resp.ok) {
        setSubmitError(data.error || 'iyzico ödeme oturumu başlatılamadı.');
        return;
      }

      if (data.mode === 'iyzico' && data.paymentPageUrl) {
        window.location.href = data.paymentPageUrl;
        return;
      }

      setSubmitError(
        data.message ||
          'iyzico sanal POS API anahtarları henüz aktif edilmemiş. Havale / EFT sekmesinden talebinizi anında iletebilirsiniz.'
      );
      setPaymentTab('bank_transfer');
    } catch {
      setSubmitError('Ödeme sunucusuna ulaşılamadı. Havale / EFT talep formunu kullanabilirsiniz.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#070A12] text-slate-100 py-12 lg:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
        {/* Header & Billing Toggle */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-slate-800 pb-8">
          <div className="max-w-2xl">
            <div className="text-xs font-mono uppercase tracking-[0.18em] text-sky-400 font-semibold mb-2">
              ÜYELİK PAKETLERİ VE LİSANSLAMA
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Üretim Ölçeğinize Uygun WARPKNITT CAD Lisansı
            </h1>
            <p className="text-sm sm:text-base text-slate-400 mt-3">
              iyzico güvenli 3D Secure kart ödemesi (taksit destekli) veya kurumsal Havale / EFT ile lisansınızı aktif edin.
            </p>
          </div>

          <div className="flex items-center gap-2 bg-[#0F172A] border border-slate-800 p-1 rounded-lg self-start md:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                billingCycle === 'monthly'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Aylık Ödeme
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                billingCycle === 'yearly'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Yıllık (2 Ay Avantajlı)
            </button>
          </div>
        </div>

        {/* 3 Tier Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {catalog.tiers.map((tier) => {
            const price = billingCycle === 'yearly' ? tier.yearlyPriceTry : tier.monthlyPriceTry;
            const isSelected = selectedPlan === tier.id;
            return (
              <div
                key={tier.id}
                className={`rounded-xl p-6 flex flex-col justify-between gap-6 border transition-colors ${
                  tier.highlighted
                    ? 'bg-[#0F172A] border-sky-500/70'
                    : 'bg-[#0F172A] border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold text-white">{tier.name}</h2>
                      <p className="text-xs text-slate-400 mt-1">{tier.audience}</p>
                    </div>
                    {tier.highlighted && (
                      <span className="text-[11px] font-mono font-semibold text-sky-400 bg-sky-950/80 border border-sky-800/80 px-2 py-0.5 rounded">
                        ÖNERİLEN
                      </span>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-800/90">
                    <div className="text-3xl font-mono font-bold text-white tabular-nums">
                      {price.toLocaleString('tr-TR')} ₺
                      <span className="text-xs font-sans font-normal text-slate-400">
                        {' '}
                        / {billingCycle === 'yearly' ? 'yıl' : 'ay'} + KDV
                      </span>
                    </div>
                    {billingCycle === 'yearly' && (
                      <div className="text-xs text-emerald-400 font-mono mt-1 tabular-nums">
                        Aylık ortalama {Math.round(tier.yearlyPriceTry / 12).toLocaleString('tr-TR')} ₺
                      </div>
                    )}
                  </div>

                  <ul className="space-y-2.5 text-sm text-slate-300">
                    {tier.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlan(tier.id);
                    document.getElementById('checkout-panel')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className={`w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                    isSelected
                      ? 'bg-sky-600 hover:bg-sky-500 text-white'
                      : 'bg-[#0B1120] hover:bg-slate-800 border border-slate-700 text-slate-200'
                  }`}
                >
                  <span>{isSelected ? 'Seçili Paket — Aşağıda Öde' : `${tier.name} Paketini Seç`}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Concrete Comparison Matrix */}
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
            <h2 className="text-base font-bold text-white">Teknik Özellik ve Limit Karşılaştırması</h2>
            <button
              type="button"
              onClick={onStartDemo}
              className="text-xs font-semibold text-sky-400 hover:text-sky-300 flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Önce 15 Dk Demo ile Dene</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B1120] text-slate-400">
                  <th className="py-3 px-6 font-semibold">Modül / Limit</th>
                  {catalog.tiers.map((t) => (
                    <th key={t.id} className="py-3 px-4 font-semibold text-white">
                      {t.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-slate-300">
                {[
                  { key: 'gpu2D', label: '2D Simülasyon Motoru' },
                  { key: 'threeDViewer', label: '3D Kumaş & İlmek Görünümü' },
                  { key: 'kinematics3D', label: '3D GB1–GB6 & İğne Kinematik' },
                  { key: 'cloudPatterns', label: 'Bulut Desen Kütüphanesi' },
                  { key: 'machineProfiles', label: 'Kayıtlı Makine Profili' },
                  { key: 'exports', label: 'Dışa Aktarım Formatları' },
                  { key: 'teamSeats', label: 'Kullanıcı & Yetki Matrisi' },
                ].map((row) => (
                  <tr key={row.key} className="hover:bg-slate-800/30">
                    <td className="py-3 px-6 font-medium text-slate-200">{row.label}</td>
                    {catalog.tiers.map((t) => (
                      <td key={t.id} className="py-3 px-4 font-mono text-xs text-slate-300">
                        {t.limits[row.key as keyof typeof t.limits]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Hybrid Payment & Activation Panel (iyzico + Havale/EFT) */}
        <div id="checkout-panel" className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 sm:p-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-800">
            <div>
              <div className="text-xs font-mono uppercase tracking-[0.16em] text-sky-400 font-semibold">
                PAKET ÖDEME VE AKTİVASYON
              </div>
              <h2 className="text-2xl font-bold text-white mt-1 font-mono tabular-nums">
                {activeTier.name} — {activeAmount.toLocaleString('tr-TR')} ₺ /{' '}
                {billingCycle === 'yearly' ? 'Yıl' : 'Ay'}
              </h2>
            </div>

            <div className="flex items-center gap-2 bg-[#0B1120] border border-slate-800 p-1 rounded-lg self-start">
              <button
                type="button"
                onClick={() => {
                  setPaymentTab('iyzico');
                  setSubmitError(null);
                }}
                className={`px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  paymentTab === 'iyzico'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>iyzico Kredi Kartı / Taksit</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentTab('bank_transfer');
                  setSubmitError(null);
                }}
                className={`px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  paymentTab === 'bank_transfer'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Havale / EFT &amp; Fatura</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6">
            {/* Left info box */}
            <div className="lg:col-span-5 space-y-4">
              {paymentTab === 'iyzico' ? (
                <div className="bg-[#0B1120] border border-slate-800 rounded-xl p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-white">
                      iyzico ile Güvenli Ödeme (3D Secure)
                    </div>
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Türkiye&apos;deki tüm Visa, Mastercard ve Troy kredi/banka kartlarıyla tek çekim veya 12 aya varan taksit seçenekleriyle ödeme yapabilirsiniz. Kart bilgileriniz PCI-DSS uyumlu iyzico altyapısında işlenir.
                  </p>
                  <div className="flex flex-wrap gap-2 text-[11px] font-mono text-slate-300">
                    <span className="px-2 py-1 rounded bg-[#070A12] border border-slate-800">
                      3D Secure
                    </span>
                    <span className="px-2 py-1 rounded bg-[#070A12] border border-slate-800">
                      Visa · Mastercard · Troy
                    </span>
                    <span className="px-2 py-1 rounded bg-[#070A12] border border-slate-800">
                      1–12 Taksit
                    </span>
                  </div>
                  <div
                    className={`text-xs rounded-lg p-3 border ${
                      iyzicoConfigured
                        ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                        : 'bg-amber-950/40 border-amber-800/80 text-amber-200'
                    }`}
                  >
                    {iyzicoConfigured
                      ? 'iyzico sanal POS aktif. Formu gönderdiğinizde güvenli iyzico 3D Secure ödeme ekranına yönlendirileceksiniz.'
                      : 'iyzico API anahtarları henüz sunucu ortamına tanımlanmamış. Anahtarlar girildiğinde kartla anında ödeme açılır; şimdilik Havale / EFT sekmesinden başvuru oluşturabilirsiniz.'}
                  </div>
                </div>
              ) : (
                <div className="bg-[#0B1120] border border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="text-sm font-bold text-white">Kurumsal Havale / EFT Hesap Bilgileri</div>
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <div className="text-slate-400">Banka</div>
                      <div className="text-slate-100 font-medium mt-0.5">{catalog.bankName}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Hesap Sahibi</div>
                      <div className="text-slate-100 font-medium mt-0.5">{catalog.accountHolder}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">IBAN</div>
                      <div className="mt-1 flex items-center justify-between gap-2 bg-[#070A12] border border-slate-800 rounded-lg px-3 py-2">
                        <span className="font-mono text-sky-400 font-semibold break-all">
                          {catalog.iban}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyIban}
                          className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
                          title="IBAN Kopyala"
                        >
                          {copiedIban ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-800 text-slate-400 leading-relaxed">
                      Açıklama kısmına e-posta adresinizi yazın. Talebiniz Yönetici Konsoluna anında düşer ve onaylandığında e-posta bildirimi alırsınız.
                    </div>
                  </div>
                </div>
              )}

              {!userProfile && (
                <div className="bg-[#0B1120] border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-300">Henüz hesabınız yok mu?</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('register')}
                    className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                  >
                    Ücretsiz Hesap Aç →
                  </button>
                </div>
              )}
            </div>

            {/* Right form */}
            <form
              onSubmit={paymentTab === 'bank_transfer' ? handleBankTransferSubmit : handleIyzicoCheckout}
              className="lg:col-span-7 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Ad Soyad *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Örn. Ahmet Yılmaz"
                    className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Kurumsal / Hesap E-postası *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@firma.com"
                    className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Firma / Atölye Adı
                  </label>
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Örn. TMK Tekstil San. Tic."
                    className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Telefon
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="05XX XXX XX XX"
                    className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              {paymentTab === 'bank_transfer' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Dekont Referans No / Fatura Notu
                  </label>
                  <textarea
                    rows={3}
                    value={referenceNote}
                    onChange={(e) => setReferenceNote(e.target.value)}
                    placeholder="Havale gönderen adı, dekont numarası veya kurumsal fatura vergi bilgisi..."
                    className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none resize-none"
                  />
                </div>
              )}

              {submitError && (
                <div className="p-3.5 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {submitSuccess && (
                <div className="p-3.5 rounded-lg bg-emerald-950/60 border border-emerald-800 text-emerald-200 text-xs flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{submitSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {paymentTab === 'bank_transfer'
                    ? `${activeTier.name} Havale / Aktivasyon Talebini Gönder`
                    : `${activeTier.name} — iyzico ile Güvenli Ödemeye Geç`}
                </span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
