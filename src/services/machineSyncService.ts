import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  limit,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { MachineProfile, SavedMachineProfile } from '../types';
import { defaultMachine } from '../data/patternLibrary';

const CACHED_MACHINES_KEY = 'warpknitt_saved_machines_v1';

function normalizeSavedMachine(raw: unknown): SavedMachineProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<SavedMachineProfile>;
  if (typeof item.id !== 'string' || !item.id.trim()) return null;
  if (typeof item.name !== 'string' || !item.name.trim()) return null;

  const rawMachine = (item.machine && typeof item.machine === 'object'
    ? item.machine
    : {}) as Partial<MachineProfile>;

  const widthCm =
    typeof item.widthCm === 'number' && Number.isFinite(item.widthCm) && item.widthCm >= 10
      ? Math.max(10, Math.min(2000, Math.round(item.widthCm * 10) / 10))
      : rawMachine.workingWidthMm && rawMachine.workingWidthMm > 0
      ? Math.round((rawMachine.workingWidthMm / 10) * 10) / 10
      : 410;

  const mergedMachine: MachineProfile = {
    ...defaultMachine,
    ...rawMachine,
    workingWidthMm: Math.round(widthCm * 10),
    workingWidthInch: Math.round((widthCm / 2.54) * 10) / 10,
  };

  if (
    mergedMachine.totalNeedles !== undefined &&
    (!Number.isFinite(mergedMachine.totalNeedles) || mergedMachine.totalNeedles < 1)
  ) {
    delete mergedMachine.totalNeedles;
  } else if (mergedMachine.totalNeedles !== undefined) {
    mergedMachine.totalNeedles = Math.max(1, Math.min(50000, Math.round(mergedMachine.totalNeedles)));
  }

  return {
    id: item.id.trim().slice(0, 128),
    name: item.name.trim().slice(0, 120),
    widthCm,
    machine: mergedMachine,
    ownerUid: typeof item.ownerUid === 'string' && item.ownerUid.trim() ? item.ownerUid.trim().slice(0, 128) : undefined,
    createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt.slice(0, 60) : new Date().toISOString(),
    updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt.slice(0, 60) : undefined,
  };
}

function sortSavedMachines(list: SavedMachineProfile[]): SavedMachineProfile[] {
  return [...list].sort((a, b) => {
    const tA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
    const tB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
    return tB - tA;
  });
}

function persistLocalCache(list: SavedMachineProfile[]) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CACHED_MACHINES_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedSavedMachines(): SavedMachineProfile[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CACHED_MACHINES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const normalized = parsed
      .map((item) => normalizeSavedMachine(item))
      .filter((item): item is SavedMachineProfile => item !== null);
    return sortSavedMachines(normalized);
  } catch {
    return [];
  }
}

export function createMachineSlugId(name: string): string {
  const normalized = name
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `m_${normalized || 'makine'}_${Date.now().toString(36)}`;
}

export function subscribeToSavedMachines(
  onUpdate: (machines: SavedMachineProfile[]) => void
): () => void {
  if (!auth.currentUser) {
    return () => {};
  }
  const q = query(collection(db, 'machines'), limit(100));
  const unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      const items: SavedMachineProfile[] = [];
      snapshot.forEach((docSnap) => {
        const norm = normalizeSavedMachine({ id: docSnap.id, ...docSnap.data() });
        if (norm) items.push(norm);
      });
      const sorted = sortSavedMachines(items);
      persistLocalCache(sorted);
      onUpdate(sorted);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'machines');
    }
  );
  return unsubscribe;
}

export async function saveMachineProfileToCloud(
  profile: SavedMachineProfile
): Promise<SavedMachineProfile> {
  const safe = normalizeSavedMachine(profile);
  if (!safe) {
    throw new Error('Geçersiz makine profili.');
  }

  // Update local cache immediately for instant UI responsiveness
  const current = getCachedSavedMachines();
  const next = sortSavedMachines([safe, ...current.filter((m) => m.id !== safe.id)]);
  persistLocalCache(next);

  const path = `machines/${safe.id}`;
  try {
    const cleanMachine: Record<string, unknown> = { ...safe.machine };
    if (cleanMachine.totalNeedles === undefined) {
      delete cleanMachine.totalNeedles;
    }
    const currentUid = auth.currentUser?.uid || '';
    const payload: Record<string, unknown> = {
      id: safe.id,
      name: safe.name,
      widthCm: safe.widthCm,
      machine: cleanMachine,
      ownerUid: safe.ownerUid || currentUid,
      createdAt: safe.createdAt,
    };
    if (safe.updatedAt) {
      payload.updatedAt = safe.updatedAt;
    }
    await setDoc(doc(db, 'machines', safe.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
  return safe;
}

export async function deleteMachineProfileFromCloud(id: string): Promise<void> {
  const current = getCachedSavedMachines();
  persistLocalCache(current.filter((m) => m.id !== id));

  const path = `machines/${id}`;
  try {
    await deleteDoc(doc(db, 'machines', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
