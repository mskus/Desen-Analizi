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

// Minimum forced-logout epoch for this security rollout.
// Any existing browser session without a valid auth token at or above this epoch
// is automatically logged out and has its cookies/caches cleaned on load.
export const MIN_SITE_AUTH_EPOCH = 2026121501;

const SITE_AUTH_SALT = 'warpknitt_gate_v2::';
// Salted SHA-256 digest of the configured site access passcode
const SITE_PASSCODE_DIGEST =
  '5871f0aedf10d1f7d433d4402267b54c32f21dc19e836ba79f4dbec2addd7ba9';

const SESSION_AUTH_KEY = 'warpknitt_site_auth_session_v2';
const MIGRATED_EPOCH_KEY = 'warpknitt_security_cleanup_epoch';
const ATTEMPTS_KEY = 'warpknitt_login_attempts_v1';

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

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30 * 1000;

export interface SiteSecurityConfig {
  authEpoch: number;
  updatedAt: string;
  reason?: string;
}

// Pure-JS FIPS 180-4 SHA-256 fallback for non-HTTPS LAN environments
function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;
  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let msg = ascii + '\x80';
  while ((msg.length % 64) - 56) msg += '\x00';
  for (let i = 0; i < msg.length; i++) {
    const j = msg.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const bytes = new TextEncoder().encode(input);
      const buf = await window.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Use fallback below
  }
  return sha256Fallback(input);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifySitePasscode(rawInput: string): Promise<boolean> {
  const cleaned = rawInput.trim();
  if (!cleaned) return false;
  const digest = await sha256Hex(`${SITE_AUTH_SALT}${cleaned}`);
  return timingSafeEqual(digest, SITE_PASSCODE_DIGEST);
}

// Rate-limiting helper for failed login attempts
interface AttemptState {
  count: number;
  lockedUntil: number;
}

export function getLoginRateLimitState(): {
  isLocked: boolean;
  remainingSeconds: number;
  failedCount: number;
  maxAttempts: number;
} {
  let state: AttemptState = { count: 0, lockedUntil: 0 };
  if (typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(ATTEMPTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AttemptState;
        if (parsed && typeof parsed.count === 'number') {
          state = parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  const now = Date.now();
  if (state.lockedUntil > now) {
    return {
      isLocked: true,
      remainingSeconds: Math.ceil((state.lockedUntil - now) / 1000),
      failedCount: state.count,
      maxAttempts: MAX_FAILED_ATTEMPTS,
    };
  }
  return {
    isLocked: false,
    remainingSeconds: 0,
    failedCount: state.lockedUntil > 0 ? 0 : state.count,
    maxAttempts: MAX_FAILED_ATTEMPTS,
  };
}

export function recordFailedLoginAttempt(): {
  isLocked: boolean;
  remainingSeconds: number;
  failedCount: number;
  maxAttempts: number;
} {
  const current = getLoginRateLimitState();
  const nextCount = current.failedCount + 1;
  const lockedUntil = nextCount >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCKOUT_DURATION_MS : 0;
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(
        ATTEMPTS_KEY,
        JSON.stringify({ count: nextCount, lockedUntil })
      );
    } catch {
      // Ignore
    }
  }
  return {
    isLocked: lockedUntil > 0,
    remainingSeconds: lockedUntil > 0 ? Math.ceil(LOCKOUT_DURATION_MS / 1000) : 0,
    failedCount: nextCount,
    maxAttempts: MAX_FAILED_ATTEMPTS,
  };
}

export function resetLoginAttempts(): void {
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(ATTEMPTS_KEY);
    } catch {
      // Ignore
    }
  }
}

// Compute a deterministic per-epoch session proof token (never stores the passcode)
async function buildSessionProof(epoch: number): Promise<string> {
  return sha256Hex(`${SITE_PASSCODE_DIGEST}::epoch::${epoch}`);
}

export async function saveAuthenticatedSession(epoch: number): Promise<void> {
  const safeEpoch = Math.max(MIN_SITE_AUTH_EPOCH, Math.floor(epoch));
  const proof = await buildSessionProof(safeEpoch);
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(
        SESSION_AUTH_KEY,
        JSON.stringify({
          epoch: safeEpoch,
          proof,
          signedInAt: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore private mode errors
    }
  }
}

export async function isSessionValidForEpoch(requiredEpoch: number): Promise<boolean> {
  const effectiveRequired = Math.max(MIN_SITE_AUTH_EPOCH, Math.floor(requiredEpoch || 0));
  if (typeof sessionStorage === 'undefined') return false;
  try {
    const raw = sessionStorage.getItem(SESSION_AUTH_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { epoch?: number; proof?: string };
    if (
      !parsed ||
      typeof parsed.epoch !== 'number' ||
      typeof parsed.proof !== 'string' ||
      parsed.epoch < effectiveRequired
    ) {
      return false;
    }
    const expected = await buildSessionProof(parsed.epoch);
    return timingSafeEqual(parsed.proof, expected);
  } catch {
    return false;
  }
}

export function clearAuthenticatedSession(): void {
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(SESSION_AUTH_KEY);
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
      sessionStorage.removeItem(SESSION_AUTH_KEY);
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

  // 5. Unregister any stale service workers so fresh auth-gated assets always load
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
 * Ensures every returning browser runs a one-time cache + cookie + session cleanup
 * whenever the required security epoch advances.
 */
export async function enforceEpochCleanupIfNeeded(requiredEpoch: number): Promise<boolean> {
  const effectiveEpoch = Math.max(MIN_SITE_AUTH_EPOCH, Math.floor(requiredEpoch || 0));
  if (typeof localStorage === 'undefined') return false;
  try {
    const prevStr = localStorage.getItem(MIGRATED_EPOCH_KEY);
    const prevEpoch = prevStr ? parseInt(prevStr, 10) || 0 : 0;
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
 * drop out of live presence, and re-authenticate with the site password.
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
