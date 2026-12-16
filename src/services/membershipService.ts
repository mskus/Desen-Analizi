import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  limit,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AccountInvite,
  DemoSession,
  PlanTier,
  PricingCatalog,
  SubscriptionRequest,
  UserPermissions,
  UserProfile,
  UserRole,
} from '../types';
import { getDefaultPermissionsForRole, normalizeInviteId } from './authService';

export const DEMO_DURATION_MS = 15 * 60 * 1000;
const DEMO_LOCAL_KEY = 'warpknitt_demo_session_v2';

export const DEFAULT_PRICING_CATALOG: PricingCatalog = {
  tiers: [
    {
      id: 'atolye',
      name: 'Atölye Başlangıç',
      audience: 'Tek veya az makineli çözgülü örme atölyeleri için',
      monthlyPriceTry: 1490,
      yearlyPriceTry: 14900,
      limits: {
        gpu2D: '6 Tarak Kumaş & İlmek Yüzeyi',
        threeDViewer: 'Standart Örme Ön İzleme',
        kinematics3D: 'Dahil Değil',
        cloudPatterns: '50 Özel Desen & Sürüm',
        machineProfiles: '5 Makine Profili',
        exports: 'JSON & Yüksek Çözünürlük PNG',
        teamSeats: '1 Tasarımcı Hesabı',
      },
      features: [
        'Çözgülü örme kumaş yüzeyi ve gözenek dokusu simülasyonu',
        'Hareket zincir editörü ve otomatik tarak çakışma uyarısı',
        'Hedef Tel & Taar Planlayıcı (Oranı Koru algoritması)',
        '5 makine profili ve kesin toplam iğne sayısı hesabı',
      ],
    },
    {
      id: 'pro',
      name: 'Profesyonel Tasarım Stüdyosu',
      audience: 'Seri üretim yapan desen, Ar-Ge ve numune departmanları için',
      monthlyPriceTry: 2990,
      yearlyPriceTry: 29900,
      highlighted: true,
      limits: {
        gpu2D: 'Tam Kumaş, Vektör & İlmek',
        threeDViewer: 'Gerçek Lif & Katman İnceleme',
        kinematics3D: 'GB1–GB6 Tarak & İğne Hareketi',
        cloudPatterns: 'Sınırsız Desen & Sürüm Kontrolü',
        machineProfiles: 'Sınırsız Makine Profili',
        exports: 'PDF, CSV, JSON & PNG Çıktısı',
        teamSeats: '3 Tasarımcı & Mühendis',
      },
      features: [
        'Gerçek dtex, renk ve katman sırasıyla tam kumaş & tarak kinematiği',
        'GB1–GB6 tarak salınımı, iğne kancası yatırımı ve ilmek oluşumu analizi',
        'Sınırsız özel desen arşivi ve adım adım sürüm geçmişi geri yükleme',
        'Üretime hazır PDF/CSV tahar kartı ve rack tansiyon üretim raporu',
      ],
    },
    {
      id: 'kurumsal',
      name: 'Kurumsal Fabrika',
      audience: 'Çok makineli raşel/triko tesisleri ve tekstil grupları için',
      monthlyPriceTry: 6490,
      yearlyPriceTry: 64900,
      limits: {
        gpu2D: 'Tam Kumaş, Vektör & İlmek',
        threeDViewer: 'Gerçek Lif & Katman İnceleme',
        kinematics3D: 'GB1–GB6 Tarak & İğne Hareketi',
        cloudPatterns: 'Sınırsız Kurumsal Desen Arşivi',
        machineProfiles: 'Sınırsız Fabrika Makinesi',
        exports: 'Tüm Üretim Çıktıları + Paylaşım',
        teamSeats: '10+ Kullanıcı & Rol Yetkisi',
      },
      features: [
        'Profesyonel Stüdyo paketindeki tüm örme tasarım ve kinematik araçları',
        'Çoklu yönetici, rol matrisi ve departman bazlı desen erişim kontrolü',
        'Kurumsal Gmail davet akışı ve canlı cihaz güvenlik denetimi',
        'Öncelikli tekstil mühendisliği ve desen uyarlama desteği',
      ],
    },
  ],
  bankName: 'Ziraat Bankası / Garanti BBVA (Admin Panelinden Güncellenebilir)',
  iban: 'TR00 0000 0000 0000 0000 0000 00',
  accountHolder: 'TMK TEKSTİL — WARPKNITT',
  supportEmail: 'msafakkus@gmail.com',
  updatedAt: new Date().toISOString(),
};

export interface DemoAuthUser {
  uid: string;
  email: string;
}

interface ServerDemoResponse {
  session: {
    uid: string;
    email: string;
    clientId: string;
    startedAtMs: number;
    expiresAtMs: number;
    serverSignature?: string;
  } | null;
  serverNowMs: number;
  remainingMs: number;
  isExpired: boolean;
  requiresAuth?: boolean;
  error?: string;
}

function getDemoLocalStorageKey(uid: string): string {
  return `${DEMO_LOCAL_KEY}_${uid}`;
}

async function fetchAuthoritativeNowMs(): Promise<number> {
  try {
    const res = await fetch('/api/demo/clock', { method: 'POST' });
    if (res.ok) {
      const data = (await res.json()) as { serverTimeMs?: number };
      if (typeof data.serverTimeMs === 'number' && data.serverTimeMs > 0) {
        return data.serverTimeMs;
      }
    }
  } catch {
    // Fall back to local clock if offline
  }
  return Date.now();
}

async function callServerDemoEndpoint(params: {
  uid: string;
  email: string;
  mode: 'check' | 'start';
  existing?: DemoSession | null;
}): Promise<ServerDemoResponse | null> {
  try {
    const res = await fetch('/api/demo/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: params.uid,
        email: params.email,
        mode: params.mode,
        existingStartedAtMs: params.existing?.startedAtMs,
        existingExpiresAtMs: params.existing?.expiresAtMs,
        existingSignature: params.existing?.serverSignature,
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerDemoResponse;
  } catch {
    return null;
  }
}

export async function getExistingDemoSession(
  authUser: DemoAuthUser | null
): Promise<{ session: DemoSession | null; serverNowMs: number; requiresAuth: boolean }> {
  const serverNowMs = await fetchAuthoritativeNowMs();

  if (!authUser || !authUser.uid || !authUser.email) {
    return { session: null, serverNowMs, requiresAuth: true };
  }

  const uid = authUser.uid;
  const email = authUser.email.trim().toLowerCase();

  let cloudSession: DemoSession | null = null;
  try {
    const snap = await getDoc(doc(db, 'demo_sessions', uid));
    if (snap.exists()) {
      cloudSession = snap.data() as DemoSession;
    }
  } catch {
    // Ignore read error when offline
  }

  let localSession: DemoSession | null = null;
  try {
    const raw = localStorage.getItem(getDemoLocalStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw) as DemoSession;
      if (parsed && parsed.uid === uid) {
        localSession = parsed;
      }
    }
  } catch {
    localSession = null;
  }

  const candidate = cloudSession || localSession;
  const serverResp = await callServerDemoEndpoint({
    uid,
    email,
    mode: 'check',
    existing: candidate,
  });

  if (serverResp) {
    if (serverResp.session) {
      const merged: DemoSession = {
        uid,
        email,
        clientId: uid,
        startedAtMs: serverResp.session.startedAtMs,
        expiresAtMs: serverResp.session.expiresAtMs,
        lastSeenAt: candidate?.lastSeenAt || new Date(serverResp.serverNowMs).toISOString(),
        userAgent: candidate?.userAgent || '',
        gpuRenderer: candidate?.gpuRenderer || '',
        serverSignature: serverResp.session.serverSignature,
      };
      try {
        localStorage.setItem(getDemoLocalStorageKey(uid), JSON.stringify(merged));
      } catch {
        // Ignore quota errors
      }
      return { session: merged, serverNowMs: serverResp.serverNowMs, requiresAuth: false };
    }
    return { session: null, serverNowMs: serverResp.serverNowMs, requiresAuth: false };
  }

  return { session: candidate, serverNowMs, requiresAuth: false };
}

export async function startOrResumeDemoSession(
  authUser: DemoAuthUser | null,
  gpuRenderer?: string
): Promise<{
  session: DemoSession | null;
  serverNowMs: number;
  isExpired: boolean;
  requiresAuth: boolean;
}> {
  if (!authUser || !authUser.uid || !authUser.email) {
    const serverNowMs = await fetchAuthoritativeNowMs();
    return { session: null, serverNowMs, isExpired: false, requiresAuth: true };
  }

  const uid = authUser.uid;
  const email = authUser.email.trim().toLowerCase();
  const { session: existing } = await getExistingDemoSession(authUser);

  const serverResp = await callServerDemoEndpoint({
    uid,
    email,
    mode: 'start',
    existing,
  });

  const serverNowMs = serverResp?.serverNowMs ?? (await fetchAuthoritativeNowMs());

  const authoritativeStart =
    serverResp?.session?.startedAtMs ?? existing?.startedAtMs ?? serverNowMs;
  const authoritativeExpiry =
    serverResp?.session?.expiresAtMs ??
    existing?.expiresAtMs ??
    authoritativeStart + DEMO_DURATION_MS;
  const signature = serverResp?.session?.serverSignature ?? existing?.serverSignature ?? '';

  const sessionObj: DemoSession = {
    uid,
    email,
    clientId: uid,
    startedAtMs: authoritativeStart,
    expiresAtMs: Math.min(authoritativeExpiry, authoritativeStart + DEMO_DURATION_MS),
    lastSeenAt: new Date(serverNowMs).toISOString(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : '',
    gpuRenderer: (gpuRenderer || existing?.gpuRenderer || '').slice(0, 120),
    serverSignature: signature,
  };

  try {
    localStorage.setItem(getDemoLocalStorageKey(uid), JSON.stringify(sessionObj));
  } catch {
    // Ignore storage quota
  }

  try {
    const existingSnap = await getDoc(doc(db, 'demo_sessions', uid));
    if (existingSnap.exists()) {
      await updateDoc(doc(db, 'demo_sessions', uid), {
        lastSeenAt: sessionObj.lastSeenAt,
        gpuRenderer: sessionObj.gpuRenderer || '',
      });
    } else {
      await setDoc(doc(db, 'demo_sessions', uid), {
        ...sessionObj,
        startedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `demo_sessions/${uid}`);
  }

  const isExpired = serverNowMs >= sessionObj.expiresAtMs;
  return { session: sessionObj, serverNowMs, isExpired, requiresAuth: false };
}

export function subscribeToPricingCatalog(callback: (catalog: PricingCatalog) => void): () => void {
  return onSnapshot(
    doc(db, 'pricing_config', 'catalog'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<PricingCatalog>;
        callback({
          ...DEFAULT_PRICING_CATALOG,
          ...data,
          tiers: Array.isArray(data.tiers) && data.tiers.length > 0 ? data.tiers : DEFAULT_PRICING_CATALOG.tiers,
        });
      } else {
        callback(DEFAULT_PRICING_CATALOG);
      }
    },
    () => {
      callback(DEFAULT_PRICING_CATALOG);
    }
  );
}

export async function savePricingCatalog(catalog: PricingCatalog, adminEmail: string): Promise<void> {
  const payload: PricingCatalog = {
    ...catalog,
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail,
  };
  await setDoc(doc(db, 'pricing_config', 'catalog'), payload);
}

export async function createSubscriptionRequest(params: {
  uid?: string;
  email: string;
  fullName: string;
  company?: string;
  phone?: string;
  plan: PlanTier;
  billingCycle: 'monthly' | 'yearly';
  amountTry: number;
  paymentMethod: 'bank_transfer' | 'iyzico';
  referenceNote?: string;
}): Promise<SubscriptionRequest> {
  const id = `subreq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const req: SubscriptionRequest = {
    id,
    uid: params.uid || '',
    email: params.email.trim().toLowerCase(),
    fullName: params.fullName.trim(),
    company: params.company?.trim() || '',
    phone: params.phone?.trim() || '',
    plan: params.plan === 'demo' ? 'pro' : params.plan,
    billingCycle: params.billingCycle,
    amountTry: params.amountTry,
    paymentMethod: params.paymentMethod,
    referenceNote: params.referenceNote?.trim() || '',
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'subscription_requests', id), req);
  return req;
}

export function subscribeToAllUsers(callback: (users: UserProfile[]) => void): () => void {
  const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => d.data() as UserProfile));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'users');
      callback([]);
    }
  );
}

export async function adminUpdateUserProfile(
  uid: string,
  updates: Partial<Pick<UserProfile, 'role' | 'plan' | 'status' | 'permissions' | 'expiresAt' | 'notes' | 'company'>>
): Promise<void> {
  await updateDoc(doc(db, 'users', uid), {
    ...updates,
    updatedAt: new Date().toISOString(),
  });
}

export function subscribeToAccountInvites(callback: (invites: AccountInvite[]) => void): () => void {
  const q = query(collection(db, 'account_invites'), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => d.data() as AccountInvite));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'account_invites');
      callback([]);
    }
  );
}

export async function adminCreateAccountInvite(params: {
  email: string;
  displayName?: string;
  company?: string;
  role: UserRole;
  plan: PlanTier;
  durationDays: number;
  permissions?: UserPermissions;
  invitedBy: string;
}): Promise<AccountInvite> {
  const email = params.email.trim().toLowerCase();
  const id = normalizeInviteId(email);
  const invite: AccountInvite = {
    id,
    email,
    displayName: params.displayName?.trim() || '',
    company: params.company?.trim() || '',
    role: params.role,
    plan: params.plan,
    durationDays: params.durationDays,
    permissions: params.permissions || getDefaultPermissionsForRole(params.role),
    invitedBy: params.invitedBy,
    createdAt: new Date().toISOString(),
    claimed: false,
  };
  await setDoc(doc(db, 'account_invites', id), invite);
  return invite;
}

export async function adminDeleteAccountInvite(inviteId: string): Promise<void> {
  await deleteDoc(doc(db, 'account_invites', inviteId));
}

export function subscribeToSubscriptionRequests(
  callback: (requests: SubscriptionRequest[]) => void
): () => void {
  const q = query(collection(db, 'subscription_requests'), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => d.data() as SubscriptionRequest));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'subscription_requests');
      callback([]);
    }
  );
}

export async function adminProcessSubscriptionRequest(params: {
  request: SubscriptionRequest;
  decision: 'approved' | 'rejected';
  adminEmail: string;
  durationDays?: number;
  adminNote?: string;
  matchedUserUid?: string;
}): Promise<{ expiresAtIso?: string }> {
  const nowIso = new Date().toISOString();
  const days = params.durationDays ?? (params.request.billingCycle === 'yearly' ? 365 : 30);
  const expiresAtIso = new Date(Date.now() + days * 86400000).toISOString();

  await updateDoc(doc(db, 'subscription_requests', params.request.id), {
    status: params.decision,
    processedAt: nowIso,
    processedBy: params.adminEmail,
    adminNote: params.adminNote || '',
  });

  if (params.decision === 'approved') {
    const roleForPlan: UserRole =
      params.request.plan === 'kurumsal' || params.request.plan === 'pro' ? 'pro' : 'starter';
    const permissions = getDefaultPermissionsForRole(roleForPlan);

    const targetUid = params.matchedUserUid || params.request.uid;
    if (targetUid) {
      await updateDoc(doc(db, 'users', targetUid), {
        role: roleForPlan,
        plan: params.request.plan,
        status: 'active',
        permissions,
        expiresAt: expiresAtIso,
        updatedAt: nowIso,
      });
    } else {
      // Pre-authorize invite so when they register with this email they activate automatically
      await adminCreateAccountInvite({
        email: params.request.email,
        displayName: params.request.fullName,
        company: params.request.company,
        role: roleForPlan,
        plan: params.request.plan,
        durationDays: days,
        permissions,
        invitedBy: params.adminEmail,
      });
    }
    return { expiresAtIso };
  }

  return {};
}

export function subscribeToDemoSessions(callback: (sessions: DemoSession[]) => void): () => void {
  const q = query(collection(db, 'demo_sessions'), orderBy('startedAtMs', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => d.data() as DemoSession));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'demo_sessions');
      callback([]);
    }
  );
}
