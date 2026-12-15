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
    <div className="min-h-screen w-full bg-[#151B26] text-[#F1F5F9] flex items-center justify-center px-4 py-8 font-sans selection:bg-[#3D5A80] selection:text-[#E0FBFC]">
      <div className="w-full max-w-md bg-[#1D2432] border border-[#324056] rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="space-y-2.5 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#293241] border border-[#3D5A80]/70 flex items-center justify-center mx-auto text-[#E0FBFC]">
            <Lock className="w-5 h-5" />
          </div>
          <p className="text-xs font-medium text-[#98C1D9]">
            TMK Tekstil · WARPKNITT Studio
          </p>
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            Ana Erişim Şifresi
          </h1>
          <p className="text-xs text-[#A7B7CC] leading-relaxed">
            Platform şu anda demo aşamasındadır. Devam etmek için ana erişim şifresini girin.
          </p>
        </div>

        {noticeMessage && (
          <div className="bg-[#293241] border border-amber-500/50 rounded-xl px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2">
            <RotateCcw className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{noticeMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="site-passcode-input"
              className="block text-xs font-semibold text-[#E2ECF5]"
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
                className={`w-full h-12 bg-[#151B26] border rounded-xl pl-4 pr-11 text-base font-mono font-semibold tracking-widest text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:text-[#7C90AA] focus:outline-none transition-colors disabled:opacity-60 ${
                  errorMsg
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-[#3B4C66] focus:border-[#98C1D9]'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPasscode((prev) => !prev)}
                aria-label={showPasscode ? 'Şifreyi gizle' : 'Şifreyi göster'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[#A7B7CC] hover:text-white rounded-lg transition-colors cursor-pointer"
              >
                {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-300 flex items-center gap-1.5 pt-1"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isLocked || isChecking}
            className="w-full h-12 bg-[#EE6C4D] hover:bg-[#F27D60] disabled:bg-[#293241] disabled:text-[#7C90AA] text-white rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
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

        <p className="text-[11px] text-[#7C90AA] text-center pt-3 border-t border-[#324056]">
          Yetkisiz erişimler ve giriş denemeleri kayıt altına alınır.
        </p>
      </div>
    </div>
  );
};
