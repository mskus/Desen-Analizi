import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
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
const DEMO_LOCAL_KEY = 'warpknitt_demo_session_v1';
const DEMO_CLIENT_KEY = 'warpknitt_demo_client_id';

export const DEFAULT_PRICING_CATALOG: PricingCatalog = {
  tiers: [
    {
      id: 'atolye',
      name: 'Atölye',
      audience: 'Küçük ölçekli çözgülü örme atölyeleri için',
      monthlyPriceTry: 1490,
      yearlyPriceTry: 14900,
      limits: {
        gpu2D: 'GPU Hızlandırmalı 2D',
        threeDViewer: 'Temel Önizleme',
        kinematics3D: 'Dahil Değil',
        cloudPatterns: '50 Bulut Desen',
        machineProfiles: '5 Makine Profili',
        exports: 'JSON & PNG Dışa Aktarım',
        teamSeats: '1 Kullanıcı',
      },
      features: [
        'GPU WebGL2 hızlandırmalı 2D kumaş ve teknik simülasyon',
        'İnteraktif hareket editörü ve otomatik çakışma tespiti',
        'Hedef Tel & Taar Planlayıcı (Oranı Koru algoritması)',
        '5 makine profili ve kesin iğne hesabı',
      ],
    },
    {
      id: 'pro',
      name: 'Profesyonel 3D CAD',
      audience: 'Seri üretim yapan desen departmanları için',
      monthlyPriceTry: 2990,
      yearlyPriceTry: 29900,
      highlighted: true,
      limits: {
        gpu2D: 'GPU Hızlandırmalı 2D (60 FPS)',
        threeDViewer: 'Tam 3D Kumaş & İlmek',
        kinematics3D: '3D GB1–GB6 & İğne Animasyonu',
        cloudPatterns: 'Sınırsız Bulut Desen',
        machineProfiles: 'Sınırsız Makine Profili',
        exports: 'PDF, CSV, JSON & Yüksek Çözünürlük PNG',
        teamSeats: '3 Kullanıcı',
      },
      features: [
        'Tüm 3D GPU modları: 3D Kumaş İnceleme + GB1–GB6 Tarak & İğne Kinematik',
        'Gerçek dtex/renk/katman sırası ile fiziksel 3D lif görselleştirme',
        'Sınırsız bulut desen kütüphanesi ve makine profili senkronizasyonu',
        'Üretime hazır PDF/CSV hareket tablosu ve rack tansiyon raporu',
      ],
    },
    {
      id: 'kurumsal',
      name: 'Kurumsal Fabrika',
      audience: 'Çok makineli tekstil tesisleri ve Ar-Ge merkezleri için',
      monthlyPriceTry: 6490,
      yearlyPriceTry: 64900,
      limits: {
        gpu2D: 'GPU Hızlandırmalı 2D (60 FPS)',
        threeDViewer: 'Tam 3D Kumaş & İlmek',
        kinematics3D: '3D GB1–GB6 & İğne Animasyonu',
        cloudPatterns: 'Sınırsız + Kurumsal Arşiv',
        machineProfiles: 'Sınırsız Fabrika Makinesi',
        exports: 'Tüm Formatlar + Paylaşım Takibi',
        teamSeats: '10+ Kullanıcı & Rol Matrisi',
      },
      features: [
        'Profesyonel 3D CAD paketindeki tüm tasarım ve GPU 3D araçları',
        'Çoklu yönetici, rol ve modül bazlı yetkilendirme kontrol paneli',
        'Gmail entegrasyonlu kurumsal bildirim ve hesap davet merkezi',
        'Canlı cihaz izleme, güvenlik uyarı logları ve öncelikli destek',
      ],
    },
  ],
  bankName: 'Ziraat Bankası / Garanti BBVA (Admin Panelinden Güncellenebilir)',
  iban: 'TR00 0000 0000 0000 0000 0000 00',
  accountHolder: 'TMK TEKSTİL — WARPKNITT CAD',
  supportEmail: 'msafakkus@gmail.com',
  updatedAt: new Date().toISOString(),
};

export function getOrCreateDemoClientId(): string {
  try {
    const existing = localStorage.getItem(DEMO_CLIENT_KEY) || localStorage.getItem('warpknitt_client_id');
    if (existing && /^[a-zA-Z0-9_-]{6,120}$/.test(existing)) {
      localStorage.setItem(DEMO_CLIENT_KEY, existing);
      return existing;
    }
    const created = `demo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEMO_CLIENT_KEY, created);
    return created;
  } catch {
    return `demo_mem_${Date.now().toString(36)}`;
  }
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

export async function getExistingDemoSession(): Promise<{ session: DemoSession | null; serverNowMs: number }> {
  const clientId = getOrCreateDemoClientId();
  const serverNowMs = await fetchAuthoritativeNowMs();

  let localSession: DemoSession | null = null;
  try {
    const raw = localStorage.getItem(DEMO_LOCAL_KEY);
    if (raw) {
      localSession = JSON.parse(raw) as DemoSession;
    }
  } catch {
    localSession = null;
  }

  try {
    const snap = await getDoc(doc(db, 'demo_sessions', clientId));
    if (snap.exists()) {
      const cloudSession = snap.data() as DemoSession;
      try {
        localStorage.setItem(DEMO_LOCAL_KEY, JSON.stringify(cloudSession));
      } catch {
        // Ignore storage quota
      }
      return { session: cloudSession, serverNowMs };
    }
  } catch {
    // Fallback to local cache
  }

  return { session: localSession, serverNowMs };
}

export async function startOrResumeDemoSession(gpuRenderer?: string): Promise<{
  session: DemoSession;
  serverNowMs: number;
  isExpired: boolean;
}> {
  const clientId = getOrCreateDemoClientId();
  const { session: existing, serverNowMs } = await getExistingDemoSession();

  if (existing) {
    const updated: DemoSession = {
      ...existing,
      lastSeenAt: new Date(serverNowMs).toISOString(),
    };
    try {
      await updateDoc(doc(db, 'demo_sessions', clientId), {
        lastSeenAt: updated.lastSeenAt,
      });
    } catch {
      // Ignore if offline
    }
    return {
      session: updated,
      serverNowMs,
      isExpired: serverNowMs >= existing.expiresAtMs,
    };
  }

  const created: DemoSession = {
    clientId,
    startedAtMs: serverNowMs,
    expiresAtMs: serverNowMs + DEMO_DURATION_MS,
    lastSeenAt: new Date(serverNowMs).toISOString(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : '',
    gpuRenderer: gpuRenderer?.slice(0, 120) || '',
  };

  try {
    localStorage.setItem(DEMO_LOCAL_KEY, JSON.stringify(created));
  } catch {
    // Ignore storage errors
  }

  try {
    await setDoc(doc(db, 'demo_sessions', clientId), created);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `demo_sessions/${clientId}`);
  }

  return { session: created, serverNowMs, isExpired: false };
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
