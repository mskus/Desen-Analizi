import React, { useState, useEffect, useRef } from 'react';
import { Lock, Eye, EyeOff, ShieldAlert, ArrowRight, RotateCcw } from 'lucide-react';
import {
  verifySitePasscode,
  getLoginRateLimitState,
  recordFailedLoginAttempt,
  resetLoginAttempts,
} from '../services/siteAuthService';

interface SiteLoginScreenProps {
  onAuthenticated: () => void;
  onFailedAttempt?: (failedCount: number, isLocked: boolean) => void;
  noticeMessage?: string | null;
}

export const SiteLoginScreen: React.FC<SiteLoginScreenProps> = ({
  onAuthenticated,
  onFailedAttempt,
  noticeMessage,
}) => {
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [lockSeconds, setLockSeconds] = useState<number>(
    () => getLoginRateLimitState().remainingSeconds
  );
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const next = getLoginRateLimitState().remainingSeconds;
      setLockSeconds(next);
      if (next <= 0) {
        setErrorMsg(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChecking) return;

    const rateState = getLoginRateLimitState();
    if (rateState.isLocked) {
      setLockSeconds(rateState.remainingSeconds);
      setErrorMsg(`Çok fazla hatalı deneme. ${rateState.remainingSeconds} sn sonra tekrar deneyin.`);
      return;
    }

    const trimmed = passcode.trim();
    if (!trimmed) {
      setErrorMsg('Lütfen giriş şifresini yazın.');
      inputRef.current?.focus();
      return;
    }

    setIsChecking(true);
    setErrorMsg(null);
    try {
      const ok = await verifySitePasscode(trimmed);
      if (ok) {
        resetLoginAttempts();
        setPasscode('');
        onAuthenticated();
      } else {
        const nextLimit = recordFailedLoginAttempt();
        setPasscode('');
        if (onFailedAttempt) {
          onFailedAttempt(nextLimit.failedCount, nextLimit.isLocked);
        }
        if (nextLimit.isLocked) {
          setLockSeconds(nextLimit.remainingSeconds);
          setErrorMsg(
            `Çok fazla hatalı deneme. Güvenlik nedeniyle ${nextLimit.remainingSeconds} sn bekleyin.`
          );
        } else {
          const left = Math.max(1, nextLimit.maxAttempts - nextLimit.failedCount);
          setErrorMsg(`Hatalı şifre. Kalan deneme hakkı: ${left}`);
        }
        inputRef.current?.focus();
      }
    } finally {
      setIsChecking(false);
    }
  };

  const isLocked = lockSeconds > 0;

  return (
    <div className="min-h-screen w-full bg-[#070A12] text-slate-100 flex items-center justify-center px-4 py-8 font-sans selection:bg-blue-600 selection:text-white">
      <div className="w-full max-w-md bg-[#111827] border border-slate-800 rounded-xl p-6 sm:p-8 shadow-2xl space-y-6">
        {/* Brand & Title */}
        <div className="space-y-2 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#0B0F17] border border-slate-700 flex items-center justify-center mx-auto text-blue-400">
            <Lock className="w-5 h-5" />
          </div>
          <p className="text-xs font-semibold tracking-widest uppercase text-slate-400">
            TMK TEKSTİL · WARPKNITT CAD
          </p>
          <h1 className="text-xl font-bold text-white tracking-tight">Ana Erişim Şifresi</h1>
          <p className="text-xs text-slate-400">
            Platform şu anda demo aşamasındadır. Siteye devam etmek için ana erişim şifresini girin.
          </p>
        </div>

        {/* Optional Forced-Logout / Cleanup Notice */}
        {noticeMessage && (
          <div className="bg-[#0B0F17] border border-amber-800/70 rounded-lg px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2">
            <RotateCcw className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{noticeMessage}</span>
          </div>
        )}

        {/* Password Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="site-passcode-input"
              className="block text-xs font-medium text-slate-300"
            >
              Erişim Şifresi
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                id="site-passcode-input"
                type={showPasscode ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="current-password"
                autoFocus
                disabled={isLocked || isChecking}
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Şifreyi girin"
                className={`w-full h-12 bg-[#0B0F17] border rounded-lg pl-4 pr-11 text-base font-mono font-semibold tracking-widest text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:text-slate-500 focus:outline-none transition-colors disabled:opacity-60 ${
                  errorMsg
                    ? 'border-rose-500 focus:border-rose-500'
                    : 'border-slate-700 focus:border-blue-500'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPasscode((prev) => !prev)}
                aria-label={showPasscode ? 'Şifreyi gizle' : 'Şifreyi göster'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-white rounded-md transition-colors cursor-pointer"
              >
                {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-400 flex items-center gap-1.5 pt-1"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isLocked || isChecking}
            className="w-full h-12 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
          >
            <span>
              {isLocked
                ? `Bekleyin (${lockSeconds} sn)`
                : isChecking
                ? 'Doğrulanıyor...'
                : 'Giriş Yap'}
            </span>
            {!isLocked && !isChecking && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        <p className="text-[11px] text-slate-500 text-center pt-2 border-t border-slate-800/80">
          Yetkisiz erişimler ve giriş denemeleri kayıt altına alınır.
        </p>
      </div>
    </div>
  );
};
