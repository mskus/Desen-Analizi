import React, { useState } from 'react';
import { PortalView, UserProfile } from '../../types';
import {
  mapFirebaseAuthErrorTr,
  registerWithEmailAccount,
  resendVerificationEmail,
  sendAccountPasswordReset,
  signInWithEmailAccount,
  signInWithGoogleAccount,
  signOutAccount,
} from '../../services/authService';
import { logActivityEvent } from '../../services/loggingService';
import {
  Mail,
  Lock,
  User,
  Building2,
  Phone,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Play,
  ShieldCheck,
  ArrowRight,
  LogOut,
  KeyRound,
} from 'lucide-react';

interface AuthPortalScreenProps {
  mode: 'login' | 'register' | 'reset';
  onChangeMode: (view: PortalView) => void;
  onAuthenticated: (profile: UserProfile) => void;
  onStartDemo: () => void;
  currentProfile: UserProfile | null;
  noticeMessage?: string | null;
}

const GoogleSignInButton: React.FC<{
  label: string;
  onClick: () => void;
  disabled?: boolean;
}> = ({ label, onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="w-full h-11 px-4 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-60 text-[#1f1f1f] border border-slate-300 font-semibold text-sm flex items-center justify-center gap-3 transition-colors cursor-pointer"
  >
    <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0 block" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
    <span>{label}</span>
  </button>
);

export const AuthPortalScreen: React.FC<AuthPortalScreenProps> = ({
  mode,
  onChangeMode,
  onAuthenticated,
  onStartDemo,
  currentProfile,
  noticeMessage,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const getPasswordStrength = (pwd: string): { label: string; score: number; color: string } => {
    let score = 0;
    if (pwd.length >= 8) score++;
    if (/[A-Z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[^A-Za-z0-9]/.test(pwd)) score++;
    if (score <= 1) return { label: 'Zayıf', score, color: 'bg-rose-500' };
    if (score === 2) return { label: 'Orta', score, color: 'bg-amber-500' };
    if (score === 3) return { label: 'Güçlü', score, color: 'bg-sky-500' };
    return { label: 'Çok Güçlü', score, color: 'bg-emerald-500' };
  };

  const pwdStrength = getPasswordStrength(password);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const { profile } = await signInWithGoogleAccount(false);
      logActivityEvent({
        type: 'login_success',
        actionTitle: 'Google ile Güvenli Giriş',
        details: `${profile.email} (${profile.role} · ${profile.status})`,
        tabName: 'Giriş',
        updatePresence: true,
      }).catch(() => {});
      onAuthenticated(profile);
    } catch (err) {
      const msg = mapFirebaseAuthErrorTr(err);
      setErrorMsg(msg);
      logActivityEvent({
        type: 'login_failed',
        actionTitle: 'UYARI: Google Girişi Başarısız',
        details: msg,
        severity: 'warning',
        isWarning: true,
        tabName: 'Giriş',
        updatePresence: false,
      }).catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const { profile } = await signInWithEmailAccount(email, password);
      logActivityEvent({
        type: 'login_success',
        actionTitle: 'E-posta ile Güvenli Giriş',
        details: `${profile.email} (${profile.role} · ${profile.status})`,
        tabName: 'Giriş',
        updatePresence: true,
      }).catch(() => {});
      onAuthenticated(profile);
    } catch (err) {
      const msg = mapFirebaseAuthErrorTr(err);
      setErrorMsg(msg);
      logActivityEvent({
        type: 'login_failed',
        actionTitle: 'UYARI: Hatalı Üye Girişi Denemesi',
        details: `${email.trim().toLowerCase()} · ${msg}`,
        severity: 'warning',
        isWarning: true,
        tabName: 'Giriş',
        updatePresence: false,
      }).catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (displayName.trim().length < 2) {
      setErrorMsg('Lütfen ad ve soyadınızı girin.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Güvenliğiniz için parola en az 8 karakter olmalıdır.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Parolalar birbiriyle eşleşmiyor.');
      return;
    }

    setBusy(true);
    try {
      const { profile, verificationSent } = await registerWithEmailAccount({
        email,
        password,
        displayName,
        company,
        phone,
      });

      logActivityEvent({
        type: 'account_registered',
        actionTitle: 'Yeni Üye Hesabı Oluşturuldu',
        details: `${profile.email} · Firma: ${profile.company || 'Belirtilmedi'} · Durum: ${profile.status}`,
        tabName: 'Hesap Açma',
        updatePresence: false,
      }).catch(() => {});

      if (profile.status === 'active') {
        setSuccessMsg('Ön yetkilendirilmiş davetiniz eşleşti ve hesabınız aktifleştirildi.');
        onAuthenticated(profile);
      } else {
        setSuccessMsg(
          verificationSent
            ? `Hesabınız oluşturuldu ve ${profile.email} adresine doğrulama bağlantısı gönderildi. Yönetici onayından veya paket aktivasyonundan sonra CAD erişiminiz açılacaktır.`
            : 'Hesabınız oluşturuldu. Yönetici onayı veya paket seçimi sonrası CAD erişiminiz açılacaktır.'
        );
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthErrorTr(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!email.trim()) {
      setErrorMsg('Lütfen kayıtlı e-posta adresinizi girin.');
      return;
    }
    setBusy(true);
    try {
      await sendAccountPasswordReset(email);
      setSuccessMsg(`${email.trim()} adresine parola sıfırlama bağlantısı gönderildi.`);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthErrorTr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerify = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      await resendVerificationEmail();
      setSuccessMsg('Doğrulama e-postası tekrar gönderildi. Gelen kutunuzu veya spam klasörünüzü kontrol edin.');
    } catch (err) {
      setErrorMsg(mapFirebaseAuthErrorTr(err));
    } finally {
      setBusy(false);
    }
  };

  // Signed-in but awaiting approval / expired / suspended account state
  if (currentProfile && currentProfile.status !== 'active') {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#070A12] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg bg-[#0F172A] border border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-amber-400 font-semibold">
                {currentProfile.status === 'pending'
                  ? 'YETKİLENDİRME / ONAY BEKLENİYOR'
                  : currentProfile.status === 'expired'
                  ? 'ABONELİK SÜRESİ DOLDU'
                  : 'HESAP ASKIYA ALINDI'}
              </div>
              <h1 className="text-xl font-bold text-white mt-1">
                Hoş geldiniz, {currentProfile.displayName}
              </h1>
              <p className="text-xs text-slate-400 mt-1 font-mono">{currentProfile.email}</p>
            </div>
            <button
              type="button"
              onClick={() => signOutAccount()}
              className="px-3 py-1.5 rounded-lg bg-[#0B1120] border border-slate-700 hover:border-rose-700 text-slate-300 hover:text-rose-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Çıkış</span>
            </button>
          </div>

          <div className="bg-[#0B1120] border border-slate-800 rounded-lg p-4 text-sm text-slate-300 leading-relaxed space-y-2">
            {currentProfile.status === 'pending' && (
              <p>
                Hesabınız başarıyla oluşturuldu ancak henüz aktif bir lisans veya yönetici yetkilendirmesi atanmamış. Fiyatlandırma sayfasından paket talebi oluşturabilir veya hemen 15 dakikalık demo ile CAD ekranlarını inceleyebilirsiniz.
              </p>
            )}
            {currentProfile.status === 'expired' && (
              <p>
                Lisans süreniz sona erdi. Kayıtlı desen ve makine verileriniz güvenle saklanmaktadır; paketinizi yenilediğinizde çalışma alanınız kaldığı yerden açılır.
              </p>
            )}
            {currentProfile.status === 'suspended' && (
              <p>
                Hesabınız yönetici tarafından geçici olarak askıya alınmıştır. Detaylar için sistem yöneticisi ile iletişime geçin.
              </p>
            )}
            {!currentProfile.emailVerified && currentProfile.authProvider === 'password' && (
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2 text-xs text-amber-300">
                <span>E-posta adresiniz henüz doğrulanmadı.</span>
                <button
                  type="button"
                  onClick={handleResendVerify}
                  disabled={busy}
                  className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                >
                  Doğrulama Mailini Tekrar Gönder
                </button>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-200 text-xs">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-800 text-emerald-200 text-xs">
              {successMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onChangeMode('pricing')}
              className="py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Paket Seç / Talep Oluştur</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onStartDemo}
              className="py-2.5 px-4 rounded-lg bg-[#0B1120] hover:bg-slate-800 border border-slate-700 text-slate-200 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>15 Dk Demo Başlat</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#070A12] py-10 px-4 sm:px-6 flex items-center justify-center">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Auth Card */}
        <div className="lg:col-span-7 bg-[#0F172A] border border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-[0.16em] text-sky-400 font-semibold">
                GÜVENLİ KİMLİK DOĞRULAMA
              </div>
              <h1 className="text-2xl font-bold text-white mt-1">
                {mode === 'login' && 'WARPKNITT Üye & Yönetici Girişi'}
                {mode === 'register' && 'Yeni Kurumsal Hesap Aç'}
                {mode === 'reset' && 'Parola Sıfırlama'}
              </h1>
            </div>
            <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 bg-[#0B1120] border border-slate-800 p-1 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setSuccessMsg(null);
                onChangeMode('login');
              }}
              className={`py-2 rounded-md transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setSuccessMsg(null);
                onChangeMode('register');
              }}
              className={`py-2 rounded-md transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Hesap Aç
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setSuccessMsg(null);
                onChangeMode('reset');
              }}
              className={`py-2 rounded-md transition-colors cursor-pointer ${
                mode === 'reset' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Şifre Sıfırla
            </button>
          </div>

          {noticeMessage && (
            <div className="p-3.5 rounded-lg bg-amber-950/50 border border-amber-800/80 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{noticeMessage}</span>
            </div>
          )}

          {mode !== 'reset' && (
            <>
              <GoogleSignInButton
                label={mode === 'register' ? 'Google Hesabı ile Hızlı Kayıt Ol' : 'Google ile Giriş Yap'}
                onClick={handleGoogleLogin}
                disabled={busy}
              />

              <div className="relative flex items-center justify-center">
                <div className="border-t border-slate-800 w-full" />
                <span className="bg-[#0F172A] px-3 text-[11px] font-mono text-slate-500 uppercase whitespace-nowrap">
                  veya e-posta ile
                </span>
                <div className="border-t border-slate-800 w-full" />
              </div>
            </>
          )}

          {mode === 'login' && (
            <form onSubmit={handleEmailLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  E-posta Adresi
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="adiniz@firma.com"
                    className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-300">Parola</label>
                  <button
                    type="button"
                    onClick={() => onChangeMode('reset')}
                    className="text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    Şifremi Unuttum
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>E-posta ile Giriş Yap</span>
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Ad Soyad *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ad Soyad"
                      className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Firma / Atölye
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="Firma adı"
                      className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    E-posta Adresi *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="adiniz@firma.com"
                      className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Telefon
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="05XX XXX XX XX"
                      className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Parola (en az 8 karakter) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="En az 8 karakter"
                    className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg px-3 py-2 text-sm text-white focus:outline-none"
                  />
                  {password.length > 0 && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${pwdStrength.color}`}
                          style={{ width: `${Math.max(25, pwdStrength.score * 25)}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">
                        {pwdStrength.label}
                      </span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Parola Tekrar *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Parolayı tekrarlayın"
                    className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg px-3 py-2 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Hesabı Oluştur ve Doğrulama Maili Gönder</span>
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handlePasswordReset} className="space-y-4">
              <p className="text-xs text-slate-400 leading-relaxed">
                Kayıtlı e-posta adresinizi girin; güvenli parola yenileme bağlantısını adresinize iletelim.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  E-posta Adresi
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="adiniz@firma.com"
                    className="w-full bg-[#0B1120] border border-slate-700 focus:border-sky-500 rounded-lg pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Parola Sıfırlama Bağlantısı Gönder</span>
              </button>
            </form>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-lg bg-emerald-950/60 border border-emerald-800 text-emerald-200 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* Right Info / Demo / Security Panel */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-5">
          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-4">
            <div className="text-xs font-mono uppercase tracking-[0.16em] text-emerald-400 font-semibold">
              GÜVENLİ ROL TABANLI ERİŞİM
            </div>
            <h2 className="text-lg font-bold text-white">
              Paylaşımlı Şifre Yerine Bireysel Yetkilendirme
            </h2>
            <ul className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <li>• Yönetici ve ekip üyeleri kendi doğrulanmış Google veya E-posta hesaplarıyla giriş yapar.</li>
              <li>• Yönetici tarafından davet edilen e-postalar kayıt anında tanımlı rol ve paketle otomatik açılır.</li>
              <li>• Tüm desenler, makine profilleri ve denetim kayıtları veritabanı rol kurallarıyla korunur.</li>
            </ul>
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-4">
            <div className="text-xs font-mono uppercase tracking-[0.16em] text-amber-400 font-semibold">
              HESAP OLUŞTURMADAN İNCELE
            </div>
            <h2 className="text-lg font-bold text-white">15 Dakikalık Canlı CAD Demosu</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              GPU destekli 2D simülasyon, 3D kumaş görünümü ve 3D GB1–GB6 tarak kinematiğini hemen tarayıcınızda test edin.
            </p>
            <button
              type="button"
              onClick={onStartDemo}
              className="w-full py-2.5 px-4 rounded-lg bg-[#0B1120] hover:bg-slate-800 border border-slate-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current text-sky-400" />
              <span>15 Dk Demoyu Başlat</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
