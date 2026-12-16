import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, getDocFromServer } from 'firebase/firestore';
import { db } from '../firebase';
import { UserProfile } from '../types';
import { isProfileAdmin, isProfileCadActive } from '../services/authService';

const LICENSE_SESSION_STORAGE_KEY = 'warpknitt_license_session_id_v1';
const VERIFY_INTERVAL_MS = 60_000;
const SERVER_TIMEOUT_MS = 10_000;

let inMemorySessionId: string | null = null;

function generateSecureSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `wks_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `wks_${hex}`;
}

/**
 * Returns a tab-bound license session identifier used to detect concurrent logins
 * from another device or browser session. Stored in JS memory + sessionStorage
 * (never localStorage) so page reloads stay valid while other devices conflict.
 */
export function getCurrentLicenseSessionId(): string {
  if (inMemorySessionId) return inMemorySessionId;
  try {
    const existing = typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem(LICENSE_SESSION_STORAGE_KEY)
      : null;
    if (existing && existing.startsWith('wks_') && existing.length >= 16) {
      inMemorySessionId = existing;
      return existing;
    }
  } catch {
    // Fallback to in-memory only
  }
  const fresh = generateSecureSessionId();
  inMemorySessionId = fresh;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(LICENSE_SESSION_STORAGE_KEY, fresh);
    }
  } catch {
    // Ignore restricted sessionStorage
  }
  return fresh;
}

export function clearLicenseSessionId(): void {
  inMemorySessionId = null;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(LICENSE_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

export type LicenseLockReason =
  | 'offline'
  | 'server_unreachable'
  | 'license_expired'
  | 'account_suspended'
  | 'session_conflict'
  | 'license_inactive'
  | null;

export interface OnlineLicenseGuardState {
  isLocked: boolean;
  isOnline: boolean;
  isVerified: boolean;
  isChecking: boolean;
  lockReason: LicenseLockReason;
  lockTitle: string;
  lockMessage: string;
  lastVerifiedAt: number | null;
  verifyNow: () => Promise<boolean>;
}

const LOCK_COPY: Record<Exclude<LicenseLockReason, null>, { title: string; message: string }> = {
  offline: {
    title: 'İnternet Bağlantısı Kesildi',
    message:
      'WARPKNITT Pro yalnızca aktif internet bağlantısı ve canlı lisans doğrulaması ile çalışır. İnternet bağlantınız geri geldiğinde çalışma alanınız otomatik olarak açılacaktır.',
  },
  server_unreachable: {
    title: 'Lisans Sunucusuna Erişilemiyor',
    message:
      'Canlı lisans doğrulama sunucusu ile bağlantı kurulamadı. Ağ bağlantınızı veya güvenlik duvarı ayarlarınızı kontrol edip yeniden doğrulayın.',
  },
  license_expired: {
    title: 'Lisans Süresi Doldu',
    message:
      'Hesabınıza tanımlı lisansın süresi sona erdi. Çalışmaya devam etmek için lisansınızı yenileyin veya yönetici ile iletişime geçin.',
  },
  account_suspended: {
    title: 'Hesap Askıya Alındı',
    message:
      'Bu kullanıcı hesabı yönetici tarafından askıya alınmıştır. CAD çalışma alanı ve dışa aktarım araçları kilitlendi.',
  },
  session_conflict: {
    title: 'Başka Cihazdan Giriş Yapıldı',
    message:
      'Bu hesapla başka bir cihazdan veya tarayıcı oturumundan yeni giriş tespit edildi. Tek oturum güvenliği gereği bu pencere kilitlendi.',
  },
  license_inactive: {
    title: 'Aktif Lisans Doğrulanamadı',
    message:
      'Hesabınızın aktif lisans durumu sunucuda doğrulanamadı. Lütfen yeniden giriş yapın veya lisans durumunuzu kontrol edin.',
  },
};

export interface UseOnlineLicenseGuardOptions {
  /** Only enforce Firestore server verification when CAD workspace is active. */
  enabled?: boolean;
  /** Wait until initial ensureUserProfile has written activeSessionId before checking session conflict. */
  sessionReady?: boolean;
}

/**
 * Live online connectivity + server-authoritative Firestore license & single-session guard.
 * - Immediately locks when navigator.onLine becomes false.
 * - Verifies directly via getDocFromServer (never cache) every 60s and on tab focus (visibilitychange).
 * - Automatically unlocks once internet returns and live server verification succeeds.
 */
export function useOnlineLicenseGuard(
  uid: string | null | undefined,
  isMemberActive: boolean,
  options?: UseOnlineLicenseGuardOptions
): OnlineLicenseGuardState {
  const enabled = options?.enabled ?? true;
  const sessionReady = options?.sessionReady ?? true;

  const initialOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

  const [isOnline, setIsOnline] = useState<boolean>(initialOnline);
  const [lockReason, setLockReason] = useState<LicenseLockReason>(
    initialOnline ? null : 'offline'
  );
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [lastVerifiedAt, setLastVerifiedAt] = useState<number | null>(null);

  const inFlightRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const verifyNow = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (mountedRef.current) {
        setIsOnline(false);
        setLockReason('offline');
        setIsVerified(false);
      }
      return false;
    }

    if (!enabled || !uid || !sessionReady) {
      return true;
    }

    if (inFlightRef.current) {
      return lockReason === null;
    }

    inFlightRef.current = true;
    if (mountedRef.current) {
      setIsChecking(true);
    }

    try {
      const serverPromise = getDocFromServer(doc(db, 'users', uid));
      const timeoutPromise = new Promise<never>((_, reject) => {
        window.setTimeout(() => reject(new Error('LICENSE_SERVER_TIMEOUT')), SERVER_TIMEOUT_MS);
      });

      const snap = await Promise.race([serverPromise, timeoutPromise]);

      if (!mountedRef.current) return false;

      if (!snap.exists()) {
        setIsOnline(true);
        setLockReason('license_inactive');
        setIsVerified(false);
        return false;
      }

      const profile = snap.data() as UserProfile;

      // 1. Account suspension check (applies to every account)
      if (profile.status === 'suspended' || profile.role === 'suspended') {
        setIsOnline(true);
        setLockReason('account_suspended');
        setIsVerified(false);
        return false;
      }

      // 2. Active single-session ID match check
      const localSessionId = getCurrentLicenseSessionId();
      if (
        profile.activeSessionId &&
        typeof profile.activeSessionId === 'string' &&
        profile.activeSessionId !== localSessionId
      ) {
        setIsOnline(true);
        setLockReason('session_conflict');
        setIsVerified(false);
        return false;
      }

      // 3. License expiry & active status check (admins remain active unless suspended/conflict)
      if (!isProfileAdmin(profile)) {
        if (profile.status === 'expired') {
          setIsOnline(true);
          setLockReason('license_expired');
          setIsVerified(false);
          return false;
        }
        if (profile.expiresAt) {
          const expMs = Date.parse(profile.expiresAt);
          if (!Number.isNaN(expMs) && expMs < Date.now()) {
            setIsOnline(true);
            setLockReason('license_expired');
            setIsVerified(false);
            return false;
          }
        }
        if (isMemberActive && !isProfileCadActive(profile)) {
          setIsOnline(true);
          setLockReason('license_inactive');
          setIsVerified(false);
          return false;
        }
      }

      // Verified cleanly against live Firestore server
      setIsOnline(true);
      setLockReason(null);
      setIsVerified(true);
      setLastVerifiedAt(Date.now());
      return true;
    } catch {
      if (!mountedRef.current) return false;
      const nowOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setIsOnline(!nowOffline);
      setLockReason(nowOffline ? 'offline' : 'server_unreachable');
      setIsVerified(false);
      return false;
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setIsChecking(false);
      }
    }
  }, [enabled, uid, sessionReady, isMemberActive, lockReason]);

  // Listen immediately to browser online/offline transitions
  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      setLockReason('offline');
      setIsVerified(false);
    };

    const handleOnline = () => {
      setIsOnline(true);
      if (enabled && uid && sessionReady) {
        void verifyNow();
      } else {
        setLockReason(null);
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [enabled, uid, sessionReady, verifyNow]);

  // Initial check + 60-second periodic verification + visibilitychange re-verification
  useEffect(() => {
    if (!enabled || !uid || !sessionReady) {
      return;
    }

    void verifyNow();

    const intervalId = window.setInterval(() => {
      void verifyNow();
    }, VERIFY_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void verifyNow();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, uid, sessionReady, verifyNow]);

  const isLocked = !isOnline || lockReason !== null;
  const activeReason: Exclude<LicenseLockReason, null> | null = !isOnline
    ? 'offline'
    : lockReason;
  const copy = activeReason
    ? LOCK_COPY[activeReason]
    : { title: '', message: '' };

  return {
    isLocked,
    isOnline,
    isVerified,
    isChecking,
    lockReason: activeReason,
    lockTitle: copy.title,
    lockMessage: copy.message,
    lastVerifiedAt,
    verifyNow,
  };
}
