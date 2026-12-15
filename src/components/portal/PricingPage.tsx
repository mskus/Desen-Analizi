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
  Sparkles,
  TrendingDown,
  MessageSquare,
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
  // Default to yearly billing to spotlight annual savings ("2 Ay Ücretsiz · %17 İndirim")
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('yearly');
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
  }, [userProfile, fullName, email, company, phone]);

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
  const activeAnnualSavings = Math.max(0, activeTier.monthlyPriceTry * 12 - activeTier.yearlyPriceTry);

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
    <div className="bg-[#151B26] text-[#F1F5F9] py-12 lg:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
        {/* Header & Annual Spotlight Billing Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#253042] pb-8">
          <div className="max-w-2xl space-y-2.5">
            <div className="inline-flex items-center gap-2 text-xs font-mono tracking-[0.12em] text-[#98C1D9] font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-[#EE6C4D]" />
              <span>ÜRETİM ÖLÇEĞİNİZE GÖRE LİSANSLAMA</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F1F5F9]">
              Raşel &amp; Çözgülü Örme Atölyeniz İçin Doğru Planı Seçin
            </h1>
            <p className="text-sm sm:text-base text-[#A7B7CC] leading-relaxed">
              Numune hatalarını ve makine duruşlarını tezgaha geçmeden önce ortadan kaldırın. Yıllık planda <strong className="text-[#E0FBFC]">2 ay ücretsiz</strong> avantajıyla tüm yıl kesintisiz tasarım yapın.
            </p>
          </div>

          <div className="flex flex-col items-start lg:items-end gap-2 shrink-0">
            <div className="flex items-center gap-1 bg-[#1D2432] border border-[#324056] p-1.5 rounded-xl">
              <button
                type="button"
                onClick={() => setBillingCycle('yearly')}
                className={`px-4 py-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-2 ${
                  billingCycle === 'yearly'
                    ? 'bg-[#EE6C4D] text-white shadow-sm'
                    : 'text-[#A7B7CC] hover:text-[#F1F5F9]'
                }`}
              >
                <span>Yıllık Ödeme</span>
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                    billingCycle === 'yearly'
                      ? 'bg-white/20 text-white'
                      : 'bg-[#3D5A80]/50 text-[#E0FBFC]'
                  }`}
                >
                  2 Ay Ücretsiz · %17 İndirim
                </span>
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  billingCycle === 'monthly'
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'text-[#A7B7CC] hover:text-[#F1F5F9]'
                }`}
              >
                Aylık Ödeme
              </button>
            </div>
            <div className="text-[11px] font-mono text-[#98C1D9] flex items-center gap-1.5">
              <TrendingDown className="w-3.5 h-3.5 text-emerald-400" />
              <span>Yıllık planda 12 ay kullanım için yalnızca 10 ay ödersiniz</span>
            </div>
          </div>
        </div>

        {/* 3 Tier Cards — Annual Savings Spotlight */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {catalog.tiers.map((tier) => {
            const isYearly = billingCycle === 'yearly';
            const price = isYearly ? tier.yearlyPriceTry : tier.monthlyPriceTry;
            const monthlyEquivalent = Math.round(tier.yearlyPriceTry / 12);
            const annualSavings = Math.max(0, tier.monthlyPriceTry * 12 - tier.yearlyPriceTry);
            const isSelected = selectedPlan === tier.id;
            const isRecommended = Boolean(tier.highlighted);

            return (
              <div
                key={tier.id}
                className={`rounded-2xl p-6 flex flex-col justify-between gap-6 border transition-all relative ${
                  isRecommended
                    ? 'bg-[#293241] border-[#EE6C4D] ring-1 ring-[#EE6C4D]/40 lg:-translate-y-1 shadow-xl'
                    : isSelected
                    ? 'bg-[#1D2432] border-[#98C1D9]'
                    : 'bg-[#1D2432] border-[#324056] hover:border-[#3D5A80]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold text-[#F1F5F9]">{tier.name}</h2>
                      <p className="text-xs text-[#A7B7CC] mt-1 leading-relaxed">{tier.audience}</p>
                    </div>
                    {isRecommended && (
                      <span className="text-[11px] font-mono font-bold text-white bg-[#EE6C4D] px-2.5 py-1 rounded-md shrink-0">
                        En Çok Tercih Edilen
                      </span>
                    )}
                  </div>

                  {/* Price Block */}
                  <div className="pt-4 border-t border-[#253042] space-y-1.5">
                    {isYearly ? (
                      <>
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-3xl sm:text-4xl font-mono font-bold text-[#F1F5F9] tabular-nums">
                            {monthlyEquivalent.toLocaleString('tr-TR')} ₺
                          </span>
                          <span className="text-xs text-[#A7B7CC]">/ ay (yıllık fatura)</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs font-mono tabular-nums flex-wrap">
                          <span className="text-[#7C90AA] line-through">
                            {(tier.monthlyPriceTry * 12).toLocaleString('tr-TR')} ₺
                          </span>
                          <span className="text-[#E0FBFC] font-bold">
                            Yıllık {price.toLocaleString('tr-TR')} ₺ + KDV
                          </span>
                        </div>
                        {annualSavings > 0 && (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-950/50 border border-emerald-700/60 text-emerald-300 text-[11px] font-mono font-semibold tabular-nums">
                            <span>Yıllık {annualSavings.toLocaleString('tr-TR')} ₺ Tasarruf (2 Ay Bedava)</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl sm:text-4xl font-mono font-bold text-[#F1F5F9] tabular-nums">
                            {price.toLocaleString('tr-TR')} ₺
                          </span>
                          <span className="text-xs text-[#A7B7CC]">/ ay + KDV</span>
                        </div>
                        <div className="text-xs text-[#98C1D9] font-mono">
                          Yıllık öderseniz aylık {monthlyEquivalent.toLocaleString('tr-TR')} ₺&apos;ye gelir
                        </div>
                      </>
                    )}
                  </div>

                  {/* Key Limits Snapshot */}
                  <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-[#151B26] border border-[#324056] text-[11px]">
                    <div>
                      <div className="text-[#7C90AA]">Tarak &amp; Desen</div>
                      <div className="font-semibold text-[#E0FBFC] mt-0.5">{tier.limits.cloudPatterns}</div>
                    </div>
                    <div>
                      <div className="text-[#7C90AA]">Kullanıcı Sayısı</div>
                      <div className="font-semibold text-[#E0FBFC] mt-0.5">{tier.limits.teamSeats}</div>
                    </div>
                  </div>

                  <ul className="space-y-2.5 text-sm text-[#A7B7CC]">
                    {tier.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-[#98C1D9] shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlan(tier.id);
                      document.getElementById('checkout-panel')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className={`w-full py-3 px-4 rounded-xl text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                      isRecommended || isSelected
                        ? 'bg-[#EE6C4D] hover:bg-[#E05A3B] text-white'
                        : 'bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC]'
                    }`}
                  >
                    <span>
                      {isSelected
                        ? `${tier.name} Seçildi — Hemen Başla`
                        : `${tier.name} ile Başla`}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <div className="text-[11px] text-center text-[#7C90AA]">
                    Anında kurumsal fatura · İstediğiniz zaman plan yükseltme
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Textile Engineering Comparison Matrix */}
        <div className="bg-[#1D2432] border border-[#324056] rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#253042] flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[#F1F5F9]">
                Paketlerin Tekstil Mühendisliği &amp; Üretim Karşılaştırması
              </h2>
              <p className="text-xs text-[#A7B7CC] mt-0.5">
                Ücretsiz 15 dakikalık demo hesaplarında en fazla 2 tarak aktiftir; lisanslı paketlerde 6 tarak (GB1–GB6) tam kapasite çalışır.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartDemo}
              className="h-9 px-3.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-semibold text-[#E0FBFC] flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current text-[#EE6C4D]" />
              <span>Önce 15 Dk Demo ile Dene</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#324056] bg-[#151B26] text-[#A7B7CC]">
                  <th className="py-3.5 px-6 font-semibold">Üretim Yeteneği / Modül</th>
                  <th className="py-3.5 px-4 font-semibold text-[#A7B7CC]">Demo (Ücretsiz)</th>
                  {catalog.tiers.map((t) => (
                    <th
                      key={t.id}
                      className={`py-3.5 px-4 font-semibold ${
                        t.highlighted ? 'text-[#EE6C4D]' : 'text-[#F1F5F9]'
                      }`}
                    >
                      {t.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#253042] text-[#A7B7CC]">
                {[
                  { key: 'guideBars', demo: 'En Fazla 2 Tarak', fixed: { atolye: 'Tam 6 Tarak (GB1–GB6)', pro: 'Tam 6 Tarak (GB1–GB6)', kurumsal: 'Tam 6 Tarak (GB1–GB6)' } },
                  { key: 'gpu2D', label: 'Kumaş & İlmek Yüzeyi', demo: 'Temel Ön İzleme' },
                  { key: 'threeDViewer', label: 'Çok Katmanlı Lif & Doku İnceleme', demo: 'Kısıtlı' },
                  { key: 'kinematics3D', label: 'Tarak Salınımı & İğne Kancası Hareketi', demo: 'Kısıtlı' },
                  { key: 'cloudPatterns', label: 'Özel Desen Arşivi & Sürüm Kontrolü', demo: 'Yalnızca Örnek Desenler' },
                  { key: 'machineProfiles', label: 'Makine Fayn & İğne Profili', demo: 'Salt Okunur' },
                  { key: 'exports', label: 'Tahar Kartı, PDF/CSV & PNG Çıktısı', demo: 'Kapalı' },
                  { key: 'teamSeats', label: 'Ekip Koltuğu & Yetki Matrisi', demo: 'Tek Oturum (15 Dk)' },
                ].map((row) => (
                  <tr key={row.key} className="hover:bg-[#293241]/50 transition-colors">
                    <td className="py-3 px-6 font-medium text-[#F1F5F9]">
                      {row.label || 'Aktif Tarak Rayı Kapasitesi'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#7C90AA] tabular-nums">
                      {row.demo}
                    </td>
                    {catalog.tiers.map((t) => (
                      <td
                        key={t.id}
                        className={`py-3 px-4 font-mono text-xs tabular-nums ${
                          t.highlighted ? 'text-[#E0FBFC] font-semibold' : 'text-[#A7B7CC]'
                        }`}
                      >
                        {'fixed' in row && row.fixed
                          ? row.fixed[t.id as keyof typeof row.fixed]
                          : t.limits[row.key as keyof typeof t.limits]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Hybrid Payment & Activation Panel (iyzico + Havale/EFT) */}
        <div id="checkout-panel" className="bg-[#1D2432] border border-[#324056] rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#253042]">
            <div>
              <div className="text-xs font-mono tracking-[0.12em] text-[#98C1D9] font-semibold">
                PAKET AKTİVASYONU VE ÖDEME
              </div>
              <h2 className="text-2xl font-bold text-[#F1F5F9] mt-1 font-mono tabular-nums">
                {activeTier.name} — {activeAmount.toLocaleString('tr-TR')} ₺ /{' '}
                {billingCycle === 'yearly' ? 'Yıl' : 'Ay'}
              </h2>
              {billingCycle === 'yearly' && activeAnnualSavings > 0 && (
                <div className="text-xs text-emerald-400 font-semibold mt-1">
                  Yıllık planda {activeAnnualSavings.toLocaleString('tr-TR')} ₺ indirim kazancınız uygulanıyor.
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 bg-[#151B26] border border-[#324056] p-1 rounded-lg self-start">
              <button
                type="button"
                onClick={() => {
                  setPaymentTab('iyzico');
                  setSubmitError(null);
                }}
                className={`px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  paymentTab === 'iyzico'
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'text-[#A7B7CC] hover:text-[#F1F5F9]'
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
                className={`px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  paymentTab === 'bank_transfer'
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'text-[#A7B7CC] hover:text-[#F1F5F9]'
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
                <div className="bg-[#151B26] border border-[#324056] rounded-xl p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-[#F1F5F9]">
                      iyzico ile Güvenli Ödeme (3D Secure)
                    </div>
                    <ShieldCheck className="w-4 h-4 text-[#98C1D9] shrink-0" />
                  </div>
                  <p className="text-xs text-[#A7B7CC] leading-relaxed">
                    Türkiye&apos;deki tüm Visa, Mastercard ve Troy kredi/banka kartlarıyla tek çekim veya 12 aya varan taksit seçenekleriyle ödeme yapabilirsiniz.
                  </p>
                  <div className="text-[11px] font-mono text-[#98C1D9] pt-1 border-t border-[#253042]">
                    3D Secure · Visa · Mastercard · Troy · 1–12 Taksit
                  </div>
                  <div
                    className={`text-xs rounded-lg p-3 border ${
                      iyzicoConfigured
                        ? 'bg-emerald-950/35 border-emerald-800/70 text-emerald-200'
                        : 'bg-amber-950/35 border-amber-800/70 text-amber-200'
                    }`}
                  >
                    {iyzicoConfigured
                      ? 'iyzico sanal POS aktif. Formu gönderdiğinizde güvenli iyzico 3D Secure ödeme ekranına yönlendirileceksiniz.'
                      : 'iyzico sanal POS anahtarları tanımlanırken kurumsal Havale / EFT sekmesinden başvurunuzu anında iletip hesabınızı aktif edebilirsiniz.'}
                  </div>
                </div>
              ) : (
                <div className="bg-[#151B26] border border-[#324056] rounded-xl p-5 space-y-4">
                  <div className="text-sm font-bold text-[#F1F5F9]">Kurumsal Havale / EFT Hesap Bilgileri</div>
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <div className="text-[#7C90AA]">Banka</div>
                      <div className="text-[#F1F5F9] font-medium mt-0.5">{catalog.bankName}</div>
                    </div>
                    <div>
                      <div className="text-[#7C90AA]">Hesap Sahibi</div>
                      <div className="text-[#F1F5F9] font-medium mt-0.5">{catalog.accountHolder}</div>
                    </div>
                    <div>
                      <div className="text-[#7C90AA]">IBAN</div>
                      <div className="mt-1 flex items-center justify-between gap-2 bg-[#10151F] border border-[#324056] rounded-lg px-3 py-2">
                        <span className="font-mono text-[#E0FBFC] font-semibold break-all">
                          {catalog.iban}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyIban}
                          className="text-[#A7B7CC] hover:text-[#F1F5F9] shrink-0 cursor-pointer"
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
                    <div className="pt-2 border-t border-[#253042] text-[#A7B7CC] leading-relaxed">
                      Açıklama kısmına e-posta adresinizi yazın. Talebiniz onaylandığında hesabınız beklemeden açılır.
                    </div>
                  </div>
                </div>
              )}

              <div className="bg-[#151B26] border border-[#324056] rounded-xl p-4 flex items-center justify-between gap-3 text-xs">
                <span className="text-[#A7B7CC] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#98C1D9] shrink-0" />
                  <span>Özel fabrika teklifi mi gerekiyor?</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('landing');
                    window.setTimeout(() => {
                      document.getElementById('iletisim')?.scrollIntoView({ behavior: 'smooth' });
                    }, 120);
                  }}
                  className="text-[#EE6C4D] hover:text-[#F27D60] font-semibold cursor-pointer shrink-0"
                >
                  Bize Yazın →
                </button>
              </div>
            </div>

            {/* Right form */}
            <form
              onSubmit={paymentTab === 'bank_transfer' ? handleBankTransferSubmit : handleIyzicoCheckout}
              className="lg:col-span-7 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#A7B7CC] mb-1.5">
                    Ad Soyad *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Örn. Ahmet Yılmaz"
                    className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#A7B7CC] mb-1.5">
                    Kurumsal / Hesap E-postası *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@firma.com"
                    className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#A7B7CC] mb-1.5">
                    Firma / Atölye Adı
                  </label>
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Örn. TMK Tekstil San. Tic."
                    className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#A7B7CC] mb-1.5">
                    Telefon
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="05XX XXX XX XX"
                    className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
              </div>

              {paymentTab === 'bank_transfer' && (
                <div>
                  <label className="block text-xs font-semibold text-[#A7B7CC] mb-1.5">
                    Dekont Referans No / Fatura Notu
                  </label>
                  <textarea
                    rows={3}
                    value={referenceNote}
                    onChange={(e) => setReferenceNote(e.target.value)}
                    placeholder="Havale gönderen adı, dekont numarası veya kurumsal fatura vergi bilgisi..."
                    className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none resize-none"
                  />
                </div>
              )}

              {submitError && (
                <div className="p-3.5 rounded-lg bg-rose-950/50 border border-rose-800/80 text-rose-200 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {submitSuccess && (
                <div className="p-3.5 rounded-lg bg-emerald-950/50 border border-emerald-800/80 text-emerald-200 text-xs flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{submitSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-5 rounded-xl bg-[#EE6C4D] hover:bg-[#E05A3B] disabled:opacity-60 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {paymentTab === 'bank_transfer'
                    ? `${activeTier.name} (${billingCycle === 'yearly' ? 'Yıllık' : 'Aylık'}) Aktivasyon Talebini Gönder`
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
