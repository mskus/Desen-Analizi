import {
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, createGoogleAuthProvider, db, handleFirestoreError, OperationType } from '../firebase';
import { AccountInvite, PlanTier, UserPermissions, UserProfile, UserRole } from '../types';

export const SUPER_ADMIN_EMAILS = ['msafakkus@gmail.com'];

// In-memory cache ONLY for Google Workspace Gmail OAuth access token (never localStorage/sessionStorage!)
let cachedGmailAccessToken: string | null = null;
let cachedGmailTokenOwnerEmail: string | null = null;
let isSigningIn = false;

export function getGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function getGmailConnectedEmail(): string | null {
  return cachedGmailAccessToken ? cachedGmailTokenOwnerEmail : null;
}

export function clearGmailAccessToken(): void {
  cachedGmailAccessToken = null;
  cachedGmailTokenOwnerEmail = null;
}

export function normalizeInviteId(email: string): string {
  const clean = email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `inv_${clean.slice(0, 96)}`;
}

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return SUPER_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export function getDefaultPermissionsForRole(role: UserRole): UserPermissions {
  switch (role) {
    case 'super_admin':
    case 'admin':
      return {
        canUse3D: true,
        canSavePatterns: true,
        canDeletePatterns: true,
        canManageMachines: true,
        canExport: true,
        canViewLogs: true,
        canManageUsers: true,
      };
    case 'pro':
      return {
        canUse3D: true,
        canSavePatterns: true,
        canDeletePatterns: true,
        canManageMachines: true,
        canExport: true,
        canViewLogs: false,
        canManageUsers: false,
      };
    case 'starter':
      return {
        canUse3D: false,
        canSavePatterns: true,
        canDeletePatterns: false,
        canManageMachines: true,
        canExport: true,
        canViewLogs: false,
        canManageUsers: false,
      };
    case 'viewer':
    case 'suspended':
    default:
      return {
        canUse3D: false,
        canSavePatterns: false,
        canDeletePatterns: false,
        canManageMachines: false,
        canExport: false,
        canViewLogs: false,
        canManageUsers: false,
      };
  }
}

export function isProfileAdmin(profile: UserProfile | null): boolean {
  if (!profile) return false;
  if (isSuperAdminEmail(profile.email)) return true;
  return (profile.role === 'super_admin' || profile.role === 'admin') && profile.status === 'active';
}

export function isProfileCadActive(profile: UserProfile | null): boolean {
  if (!profile) return false;
  if (isProfileAdmin(profile)) return true;
  if (profile.role === 'suspended' || profile.status === 'suspended' || profile.status === 'pending') {
    return false;
  }
  if (profile.status === 'expired') return false;
  if (profile.expiresAt) {
    const expMs = Date.parse(profile.expiresAt);
    if (!Number.isNaN(expMs) && expMs < Date.now()) {
      return false;
    }
  }
  return profile.status === 'active';
}

async function fetchMatchingInvite(email: string): Promise<AccountInvite | null> {
  try {
    const inviteRef = doc(db, 'account_invites', normalizeInviteId(email));
    const snap = await getDoc(inviteRef);
    if (!snap.exists()) return null;
    const data = snap.data() as AccountInvite;
    if (data.claimed) return null;
    return data;
  } catch {
    return null;
  }
}

export async function ensureUserProfile(
  user: User,
  extra?: { displayName?: string; company?: string; phone?: string; authProvider?: 'google' | 'password' }
): Promise<UserProfile> {
  const userRef = doc(db, 'users', user.uid);
  const email = (user.email || '').trim().toLowerCase();
  const nowIso = new Date().toISOString();

  try {
    const existing = await getDoc(userRef);
    if (existing.exists()) {
      const data = existing.data() as UserProfile;
      const shouldUpgradeSuperAdmin = isSuperAdminEmail(email) && data.role !== 'super_admin';
      if (shouldUpgradeSuperAdmin) {
        const upgraded: UserProfile = {
          ...data,
          role: 'super_admin',
          plan: 'kurumsal',
          status: 'active',
          permissions: getDefaultPermissionsForRole('super_admin'),
          emailVerified: true,
          lastLoginAt: nowIso,
          updatedAt: nowIso,
        };
        await setDoc(userRef, upgraded, { merge: true });
        return upgraded;
      }

      // Safe non-privileged login metadata refresh
      try {
        await updateDoc(userRef, {
          lastLoginAt: nowIso,
          emailVerified: user.emailVerified,
          ...(user.photoURL ? { photoURL: user.photoURL } : {}),
        });
      } catch {
        // Ignore if rule denies non-essential update
      }
      return {
        ...data,
        lastLoginAt: nowIso,
        emailVerified: user.emailVerified,
      };
    }

    // New user creation: check super admin first, then pre-authorized invite
    const isSuper = isSuperAdminEmail(email);
    const invite = !isSuper && email ? await fetchMatchingInvite(email) : null;

    let role: UserRole = isSuper ? 'super_admin' : 'viewer';
    let plan: PlanTier = isSuper ? 'kurumsal' : 'demo';
    let status: UserProfile['status'] = isSuper ? 'active' : 'pending';
    let permissions: UserPermissions = getDefaultPermissionsForRole(role);
    let expiresAt: string | null = null;

    if (invite) {
      // Only non-admin roles can be self-claimed unless admin manually assigns; server/rules validate safe defaults
      role = invite.role === 'super_admin' || invite.role === 'admin' ? 'starter' : invite.role;
      plan = invite.plan;
      status = 'active';
      permissions = {
        ...getDefaultPermissionsForRole(role),
        ...invite.permissions,
        canManageUsers: false,
        canViewLogs: false,
        canDeletePatterns: false,
      };
      if (invite.durationDays > 0) {
        expiresAt = new Date(Date.now() + invite.durationDays * 86400000).toISOString();
      }
    }

    const newProfile: UserProfile = {
      uid: user.uid,
      email,
      displayName:
        extra?.displayName?.trim() ||
        invite?.displayName ||
        user.displayName ||
        email.split('@')[0] ||
        'Kullanıcı',
      company: extra?.company?.trim() || invite?.company || '',
      phone: extra?.phone?.trim() || '',
      photoURL: user.photoURL || '',
      emailVerified: user.emailVerified || isSuper,
      role,
      plan,
      status,
      permissions,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso,
      expiresAt,
      authProvider: extra?.authProvider || (user.providerData?.[0]?.providerId === 'google.com' ? 'google' : 'password'),
    };

    await setDoc(userRef, newProfile);
    return newProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    // Graceful fallback profile in memory if Firestore rules/network delay
    const isSuper = isSuperAdminEmail(email);
    const fallbackRole: UserRole = isSuper ? 'super_admin' : 'viewer';
    return {
      uid: user.uid,
      email,
      displayName: extra?.displayName || user.displayName || email || 'Kullanıcı',
      company: extra?.company || '',
      phone: extra?.phone || '',
      photoURL: user.photoURL || '',
      emailVerified: user.emailVerified || isSuper,
      role: fallbackRole,
      plan: isSuper ? 'kurumsal' : 'demo',
      status: isSuper ? 'active' : 'pending',
      permissions: getDefaultPermissionsForRole(fallbackRole),
      createdAt: nowIso,
      lastLoginAt: nowIso,
      expiresAt: null,
      authProvider: extra?.authProvider || 'google',
    };
  }
}

export function subscribeToAuthState(
  onUserChanged: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      clearGmailAccessToken();
    } else if (
      cachedGmailTokenOwnerEmail &&
      user.email &&
      cachedGmailTokenOwnerEmail.toLowerCase() !== user.email.toLowerCase()
    ) {
      clearGmailAccessToken();
    }
    onUserChanged(user);
  });
}

export function subscribeToUserProfile(
  uid: string,
  callback: (profile: UserProfile | null) => void
): () => void {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (snap.exists()) {
        callback(snap.data() as UserProfile);
      } else {
        callback(null);
      }
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }
  );
}

export async function signInWithGoogleAccount(
  requestGmailScopes = false
): Promise<{ user: User; profile: UserProfile; gmailToken: string | null }> {
  if (isSigningIn) {
    throw new Error('Giriş penceresi zaten açık. Lütfen açılan pencereyi tamamlayın.');
  }
  isSigningIn = true;
  try {
    const provider = createGoogleAuthProvider(requestGmailScopes);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);

    if (requestGmailScopes && credential?.accessToken) {
      cachedGmailAccessToken = credential.accessToken;
      cachedGmailTokenOwnerEmail = result.user.email || null;
    }

    const profile = await ensureUserProfile(result.user, { authProvider: 'google' });
    return {
      user: result.user,
      profile,
      gmailToken: requestGmailScopes ? cachedGmailAccessToken : null,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function connectAdminGmailAccount(): Promise<{ email: string; accessToken: string }> {
  const { user, gmailToken } = await signInWithGoogleAccount(true);
  if (!gmailToken) {
    throw new Error('Gmail erişim izni alınamadı. Lütfen açılır pencerede Gmail izinlerini onaylayın.');
  }
  return {
    email: user.email || '',
    accessToken: gmailToken,
  };
}

export async function registerWithEmailAccount(params: {
  email: string;
  password: string;
  displayName: string;
  company?: string;
  phone?: string;
}): Promise<{ user: User; profile: UserProfile; verificationSent: boolean }> {
  const email = params.email.trim().toLowerCase();
  const cred = await createUserWithEmailAndPassword(auth, email, params.password);
  if (params.displayName.trim()) {
    await updateProfile(cred.user, { displayName: params.displayName.trim() });
  }
  let verificationSent = false;
  try {
    await sendEmailVerification(cred.user);
    verificationSent = true;
  } catch {
    verificationSent = false;
  }
  const profile = await ensureUserProfile(cred.user, {
    displayName: params.displayName.trim(),
    company: params.company?.trim(),
    phone: params.phone?.trim(),
    authProvider: 'password',
  });
  return { user: cred.user, profile, verificationSent };
}

export async function signInWithEmailAccount(
  email: string,
  password: string
): Promise<{ user: User; profile: UserProfile }> {
  const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  const profile = await ensureUserProfile(cred.user, { authProvider: 'password' });
  return { user: cred.user, profile };
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Aktif kullanıcı oturumu bulunamadı.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function sendAccountPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function signOutAccount(): Promise<void> {
  clearGmailAccessToken();
  await signOut(auth);
}

export function mapFirebaseAuthErrorTr(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-posta adresi veya parola hatalı.';
    case 'auth/email-already-in-use':
      return 'Bu e-posta adresiyle zaten kayıtlı bir hesap var.';
    case 'auth/weak-password':
      return 'Parola en az 6 karakter olmalı ve güçlü seçilmelidir.';
    case 'auth/invalid-email':
      return 'Geçerli bir e-posta adresi girin.';
    case 'auth/too-many-requests':
      return 'Çok fazla deneme yapıldı. Lütfen kısa süre bekleyip tekrar deneyin.';
    case 'auth/popup-closed-by-user':
      return 'Google giriş penceresi kapatıldı.';
    case 'auth/popup-blocked':
      return 'Tarayıcı açılır pencereyi engelledi. Lütfen açılır pencerelere izin verin.';
    case 'auth/unauthorized-domain':
      return 'Bu alan adı henüz Firebase giriş listesinde yetkilendirilmemiş.';
    case 'auth/operation-not-allowed':
      return 'E-posta/parola girişi Firebase projesinde etkin değil. Google ile Giriş kullanabilirsiniz.';
    default:
      return error instanceof Error ? error.message : 'Kimlik doğrulama sırasında beklenmeyen bir hata oluştu.';
  }
}
