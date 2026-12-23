import {
  doc,
  setDoc,
  onSnapshot,
  collection,
  getDocs,
  deleteDoc,
  query,
  limit,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

// Baseline epoch for admin-triggered global session invalidation.
export const MIN_SITE_AUTH_EPOCH = 2026121501;

const MIGRATED_EPOCH_KEY = 'warpknitt_security_cleanup_epoch';

// Explicitly preserved localStorage keys: NEVER touch patterns, machines, or user settings!
const PRESERVED_LOCAL_KEYS = new Set<string>([
  'warpknitt_current_pattern',
  'warpknitt_custom_patterns',
  'warpknitt_deleted_pattern_ids',
  'warpknitt_saved_machines',
  'warpknitt_fabric_width_cm',
  'warpknitt_active_tab',
  'warpknitt_client_author_id',
  MIGRATED_EPOCH_KEY,
]);

export interface SiteSecurityConfig {
  authEpoch: number;
  updatedAt: string;
  reason?: string;
}

export function clearAuthenticatedSession(): void {
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem('warpknitt_site_auth_session_v2');
      sessionStorage.removeItem('warpknitt_logs_unlocked');
    } catch {
      // Ignore
    }
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem('warpknitt_logs_unlocked');
    } catch {
      // Ignore
    }
  }
}

/**
 * Clears browser cookies, Cache Storage, Service Worker caches, and stale auth/temp storage
 * while strictly PRESERVING all saved patterns, machine profiles, and user settings.
 */
export async function clearBrowserCacheAndCookiesPreservingData(): Promise<void> {
  // 1. Expire all accessible cookies across root and current path
  if (typeof document !== 'undefined' && document.cookie) {
    try {
      const cookies = document.cookie.split(';');
      const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
      const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
      for (const rawCookie of cookies) {
        const eqIdx = rawCookie.indexOf('=');
        const name = (eqIdx > -1 ? rawCookie.slice(0, eqIdx) : rawCookie).trim();
        if (!name) continue;
        const expiry = 'expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0';
        document.cookie = `${name}=; ${expiry}; path=/`;
        if (pathname && pathname !== '/') {
          document.cookie = `${name}=; ${expiry}; path=${pathname}`;
        }
        if (hostname && hostname.includes('.')) {
          document.cookie = `${name}=; ${expiry}; path=/; domain=${hostname}`;
          document.cookie = `${name}=; ${expiry}; path=/; domain=.${hostname}`;
        }
      }
    } catch {
      // Ignore cookie errors in restricted iframes
    }
  }

  // 2. Clear sessionStorage auth, lock, and cached session keys
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem('warpknitt_site_auth_session_v2');
      sessionStorage.removeItem('warpknitt_logs_unlocked');
      sessionStorage.removeItem('warpknitt_session_location_v2');
      sessionStorage.removeItem('warpknitt_session_id');
      sessionStorage.removeItem('warpknitt_session_start');
    } catch {
      // Ignore
    }
  }

  // 3. Remove only non-preserved auth/cache keys from localStorage (NEVER touch patterns/machines/settings)
  if (typeof localStorage !== 'undefined') {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (!PRESERVED_LOCAL_KEYS.has(k)) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        localStorage.removeItem(k);
      }
    } catch {
      // Ignore
    }
  }

  // 4. Clear browser Cache Storage API entries
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cacheNames = await window.caches.keys();
      await Promise.all(cacheNames.map((name) => window.caches.delete(name)));
    } catch {
      // Ignore
    }
  }

  // 5. Unregister any stale service workers so fresh assets always load
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    } catch {
      // Ignore
    }
  }
}

/**
 * Ensures returning browsers run a one-time cache + cookie + session cleanup
 * whenever an admin advances the global security epoch.
 */
export async function enforceEpochCleanupIfNeeded(requiredEpoch: number): Promise<boolean> {
  const effectiveEpoch = Math.max(MIN_SITE_AUTH_EPOCH, Math.floor(requiredEpoch || 0));
  if (typeof localStorage === 'undefined') return false;
  try {
    const prevStr = localStorage.getItem(MIGRATED_EPOCH_KEY);
    if (!prevStr) {
      localStorage.setItem(MIGRATED_EPOCH_KEY, String(effectiveEpoch));
      return false;
    }
    const prevEpoch = parseInt(prevStr, 10) || 0;
    if (prevEpoch < effectiveEpoch) {
      await clearBrowserCacheAndCookiesPreservingData();
      localStorage.setItem(MIGRATED_EPOCH_KEY, String(effectiveEpoch));
      return true;
    }
  } catch {
    // Ignore storage access errors
  }
  return false;
}

/**
 * Subscribes in real time to the global site security epoch in Firestore (`site_security/gate`).
 * Whenever an admin forces global logout, every active browser receives the new epoch immediately.
 */
export function subscribeToSiteSecurityEpoch(
  onEpoch: (config: SiteSecurityConfig) => void
): () => void {
  const gateRef = doc(db, 'site_security', 'gate');
  return onSnapshot(
    gateRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<SiteSecurityConfig>;
        const remoteEpoch =
          typeof data.authEpoch === 'number' && Number.isFinite(data.authEpoch)
            ? data.authEpoch
            : MIN_SITE_AUTH_EPOCH;
        onEpoch({
          authEpoch: Math.max(MIN_SITE_AUTH_EPOCH, remoteEpoch),
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
          reason: typeof data.reason === 'string' ? data.reason : undefined,
        });
      } else {
        onEpoch({
          authEpoch: MIN_SITE_AUTH_EPOCH,
          updatedAt: new Date().toISOString(),
        });
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'site_security/gate');
      onEpoch({
        authEpoch: MIN_SITE_AUTH_EPOCH,
        updatedAt: new Date().toISOString(),
      });
    }
  );
}

/**
 * Forces ALL currently connected devices across the world to clear cookies/caches,
 * drop out of live presence, and sign out of their account sessions.
 * NEVER touches patterns, machines, or historical logs.
 */
export async function triggerGlobalForceLogout(
  reason = 'Yönetici tarafından tüm oturumlar kapatıldı ve önbellek temizlendi.'
): Promise<number> {
  const nextEpoch = Math.max(MIN_SITE_AUTH_EPOCH + 1, Date.now());
  const gateRef = doc(db, 'site_security', 'gate');

  const payload: SiteSecurityConfig = {
    authEpoch: nextEpoch,
    updatedAt: new Date().toISOString(),
    reason: reason.slice(0, 200),
  };

  try {
    await setDoc(gateRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'site_security/gate');
    throw error;
  }

  // Clear all active_users presence docs so kicked devices disappear from live list immediately
  try {
    const activeSnap = await getDocs(query(collection(db, 'active_users'), limit(150)));
    const deletes: Promise<void>[] = [];
    activeSnap.forEach((d) => {
      deletes.push(deleteDoc(doc(db, 'active_users', d.id)).catch(() => {}));
    });
    await Promise.all(deletes);
  } catch {
    // Non-fatal
  }

  return nextEpoch;
}
