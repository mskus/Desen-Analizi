import {
  collection,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { GuideBarId, PatternData, PatternVersionEntry } from '../types';
import {
  createCarpetGuideBars,
  createThreadingArray,
  defaultMachine,
  defaultSafetyConfig,
} from '../data/patternLibrary';

const CACHED_PATTERNS_KEY = 'warpknitt_cached_patterns';
const DELETED_IDS_STORAGE_KEY = 'warpknitt_deleted_pattern_ids';
export const SYSTEM_DELETED_DOC_ID = '__system_deleted_ids__';
export const SUPER_ADMIN_OWNER_EMAIL = 'msafakkus@gmail.com';

export interface PatternSyncUserContext {
  uid: string;
  email: string;
  isSuperAdmin: boolean;
}

function getCacheKey(uid?: string): string {
  return uid ? `${CACHED_PATTERNS_KEY}_${uid}` : CACHED_PATTERNS_KEY;
}

function getDeletedKey(uid?: string): string {
  return uid ? `${DELETED_IDS_STORAGE_KEY}_${uid}` : DELETED_IDS_STORAGE_KEY;
}

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export function parsePatternTimestamp(
  pat: Pick<PatternData, 'updatedAt' | 'createdAt'>
): number {
  const candidates = [pat.updatedAt, pat.createdAt];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const str = raw.trim();
    if (!str) continue;

    // 1. Turkish format: DD.MM.YYYY or DD.MM.YYYY HH:mm(:ss)
    const trMatch = str.match(
      /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/
    );
    if (trMatch) {
      const day = parseInt(trMatch[1], 10);
      const month = parseInt(trMatch[2], 10) - 1;
      const year = parseInt(trMatch[3], 10);
      const hour = trMatch[4] ? parseInt(trMatch[4], 10) : 0;
      const minute = trMatch[5] ? parseInt(trMatch[5], 10) : 0;
      const second = trMatch[6] ? parseInt(trMatch[6], 10) : 0;
      const ms = new Date(year, month, day, hour, minute, second).getTime();
      if (!Number.isNaN(ms)) return ms;
    }

    // 2. Standard ISO / RFC date string
    const parsed = Date.parse(str);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export function sortPatternsBySaveTime(patterns: PatternData[]): PatternData[] {
  return [...patterns].sort((a, b) => parsePatternTimestamp(b) - parsePatternTimestamp(a));
}

export function getDeletedPatternIds(uid?: string): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getDeletedKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function saveDeletedPatternIdsLocal(ids: string[], uid?: string): string[] {
  const unique = Array.from(
    new Set(
      ids.filter(
        (id) =>
          typeof id === 'string' && id.trim().length > 0 && id !== SYSTEM_DELETED_DOC_ID
      )
    )
  );
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(getDeletedKey(uid), JSON.stringify(unique));
    } catch {
      // Ignore storage quota
    }
  }
  return unique;
}

export function normalizePatternData(raw: unknown): PatternData | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<PatternData>;
  if (typeof p.id !== 'string' || !p.id.trim() || p.id === SYSTEM_DELETED_DOC_ID) return null;

  const baseGuideBars = createCarpetGuideBars();
  const rawGuideBars = (
    p.guideBars && typeof p.guideBars === 'object' ? p.guideBars : {}
  ) as Partial<PatternData['guideBars']>;
  const guideBars = { ...baseGuideBars };
  (['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'] as GuideBarId[]).forEach((gbId) => {
    const merged = {
      ...baseGuideBars[gbId],
      ...(rawGuideBars[gbId] || {}),
      id: gbId,
    };
    if (!Array.isArray(merged.threadingArray) || merged.threadingArray.length === 0) {
      merged.threadingArray = createThreadingArray(merged.threading || 'Full');
    }
    guideBars[gbId] = merged;
  });

  return {
    ...(p as PatternData),
    id: p.id,
    title: typeof p.title === 'string' && p.title.trim() ? p.title : p.id,
    category:
      typeof p.category === 'string' && p.category.trim()
        ? p.category
        : 'Halı & Zemin',
    description: typeof p.description === 'string' ? p.description : '',
    difficulty:
      p.difficulty === 'Kolay' ||
      p.difficulty === 'Orta' ||
      p.difficulty === 'İleri'
        ? p.difficulty
        : 'Orta',
    createdAt: typeof p.createdAt === 'string' ? p.createdAt : '',
    rows: Array.isArray(p.rows) ? p.rows : [],
    guideBars,
    machine: {
      ...defaultMachine,
      ...(p.machine && typeof p.machine === 'object' ? p.machine : {}),
    },
    safety: {
      ...defaultSafetyConfig,
      ...(p.safety && typeof p.safety === 'object' ? p.safety : {}),
    },
    repeatX: typeof p.repeatX === 'number' && p.repeatX > 0 ? p.repeatX : 1,
    repeatY: typeof p.repeatY === 'number' && p.repeatY > 0 ? p.repeatY : 1,
    version:
      typeof p.version === 'number' && p.version >= 1 ? Math.floor(p.version) : 1,
    versionNote: typeof p.versionNote === 'string' ? p.versionNote : '',
    tags: Array.isArray(p.tags)
      ? Array.from(
          new Set(
            p.tags
              .filter((t): t is string => typeof t === 'string')
              .map((t) => t.trim().slice(0, 32))
              .filter(Boolean)
          )
        ).slice(0, 16)
      : [],
    isFavorite: Boolean(p.isFavorite),
    ownerUid: typeof p.ownerUid === 'string' ? p.ownerUid : undefined,
    ownerEmail: typeof p.ownerEmail === 'string' ? p.ownerEmail : undefined,
  };
}

export function getCachedPatterns(uid?: string): PatternData[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getCacheKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const deletedSet = new Set(getDeletedPatternIds(uid));
    const valid = parsed
      .map((item) => normalizePatternData(item))
      .filter((item): item is PatternData => item !== null && !deletedSet.has(item.id));
    return sortPatternsBySaveTime(valid);
  } catch {
    return [];
  }
}

export function saveCachedPatterns(patterns: PatternData[], uid?: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      getCacheKey(uid),
      JSON.stringify(sortPatternsBySaveTime(patterns))
    );
  } catch {
    // Ignore storage quota
  }
}

export function getClientAuthorId(): string {
  if (typeof window === 'undefined') return 'author_default';
  let id = localStorage.getItem('warpknitt_client_author_id');
  if (!id) {
    id = `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem('warpknitt_client_author_id', id);
  }
  return id;
}

/**
 * Saves a pattern to the user's private cloud library (or preserves original owner when super_admin edits)
 * and records an immutable version snapshot in patterns/{patternId}/versions/{versionId}.
 */
export async function savePatternToCloud(
  pattern: PatternData,
  userCtx?: PatternSyncUserContext | null,
  options?: {
    preserveTimestamp?: boolean;
    preserveVersion?: boolean;
    versionNote?: string;
    skipVersionSnapshot?: boolean;
  }
): Promise<PatternData> {
  const path = `patterns/${pattern.id}`;
  const uid = userCtx?.uid || '';
  const email = (userCtx?.email || '').trim().toLowerCase();

  try {
    let existingVersion = typeof pattern.version === 'number' && pattern.version >= 1 ? pattern.version : 0;
    let existingOwnerUid = pattern.ownerUid;
    let existingOwnerEmail = pattern.ownerEmail;

    if (uid) {
      try {
        const existingSnap = await getDoc(doc(db, 'patterns', pattern.id));
        if (existingSnap.exists()) {
          const data = existingSnap.data() as Partial<PatternData>;
          if (typeof data.version === 'number' && data.version >= 1) {
            existingVersion = Math.max(existingVersion, Math.floor(data.version));
          }
          if (typeof data.ownerUid === 'string' && data.ownerUid.trim()) {
            existingOwnerUid = data.ownerUid;
          }
          if (typeof data.ownerEmail === 'string' && data.ownerEmail.trim()) {
            existingOwnerEmail = data.ownerEmail;
          }
        }
      } catch {
        // Ignore missing doc or transient read miss before write
      }
    }

    // Preserve target owner when super_admin edits another user's pattern; otherwise bind to current user
    const resolvedOwnerUid =
      userCtx?.isSuperAdmin && existingOwnerUid && existingOwnerUid !== 'common_library'
        ? existingOwnerUid
        : uid || existingOwnerUid || 'local_user';
    const resolvedOwnerEmail =
      userCtx?.isSuperAdmin && existingOwnerEmail
        ? existingOwnerEmail.toLowerCase()
        : email || (existingOwnerEmail ? existingOwnerEmail.toLowerCase() : '');

    const authorId =
      resolvedOwnerUid && resolvedOwnerUid !== 'common_library'
        ? resolvedOwnerUid
        : pattern.authorId && pattern.authorId !== 'common_library'
        ? pattern.authorId
        : uid || 'local_user';

    const nextVersion = options?.preserveVersion
      ? Math.max(1, existingVersion || 1)
      : Math.max(1, existingVersion + 1);

    const nowIso = new Date().toISOString();
    const effectiveUpdatedAt = options?.preserveTimestamp ? pattern.updatedAt : nowIso;
    const resolvedVersionNote = (
      options?.versionNote ??
      pattern.versionNote ??
      (nextVersion === 1 ? 'İlk kayıt' : `Sürüm v${nextVersion}`)
    )
      .trim()
      .slice(0, 300);

    const patternToSave: PatternData = {
      ...pattern,
      authorId,
      ownerUid: resolvedOwnerUid,
      ...(resolvedOwnerEmail ? { ownerEmail: resolvedOwnerEmail } : {}),
      version: nextVersion,
      versionNote: resolvedVersionNote,
      tags: Array.isArray(pattern.tags) ? pattern.tags.slice(0, 16) : [],
      isFavorite: Boolean(pattern.isFavorite),
      createdAt: pattern.createdAt || nowIso,
      ...(effectiveUpdatedAt ? { updatedAt: effectiveUpdatedAt } : {}),
    };

    const patternDoc = stripUndefined({
      id: patternToSave.id,
      authorId,
      ownerUid: resolvedOwnerUid,
      ...(resolvedOwnerEmail ? { ownerEmail: resolvedOwnerEmail } : {}),
      version: nextVersion,
      versionNote: resolvedVersionNote,
      tags: patternToSave.tags || [],
      isFavorite: Boolean(patternToSave.isFavorite),
      title: patternToSave.title,
      category: patternToSave.category || 'Halı & Zemin',
      description: patternToSave.description || '',
      difficulty: patternToSave.difficulty || 'Orta',
      thumbnail: patternToSave.thumbnail || '',
      createdAt: patternToSave.createdAt,
      ...(effectiveUpdatedAt ? { updatedAt: effectiveUpdatedAt } : {}),
      rows: patternToSave.rows,
      guideBars: patternToSave.guideBars,
      machine: patternToSave.machine,
      safety: patternToSave.safety,
      repeatX: Math.min(8, Math.max(1, patternToSave.repeatX || 1)),
      repeatY: Math.min(8, Math.max(1, patternToSave.repeatY || 1)),
      ...(patternToSave.mayDensity !== undefined ? { mayDensity: patternToSave.mayDensity } : {}),
      ...(patternToSave.rackTensionRows !== undefined
        ? { rackTensionRows: patternToSave.rackTensionRows }
        : {}),
      ...(patternToSave.isRackManualOverride !== undefined
        ? { isRackManualOverride: patternToSave.isRackManualOverride }
        : {}),
      ...(patternToSave.rackNote !== undefined ? { rackNote: patternToSave.rackNote } : {}),
      ...(patternToSave.tableExtras !== undefined ? { tableExtras: patternToSave.tableExtras } : {}),
    });

    // If this pattern ID was previously marked deleted for this user, restore it locally
    const currentDeleted = getDeletedPatternIds(uid);
    if (currentDeleted.includes(patternToSave.id)) {
      saveDeletedPatternIdsLocal(
        currentDeleted.filter((id) => id !== patternToSave.id),
        uid
      );
    }

    // Update user-scoped local cache immediately
    const cached = getCachedPatterns(uid);
    const updated = sortPatternsBySaveTime([
      patternToSave,
      ...cached.filter((p) => p.id !== patternToSave.id),
    ]);
    saveCachedPatterns(updated, uid);

    if (uid) {
      await setDoc(doc(db, 'patterns', patternToSave.id), patternDoc);

      if (!options?.skipVersionSnapshot) {
        const versionId = `v${nextVersion}_${Date.now().toString(36)}`;
        const versionEntry = stripUndefined({
          id: versionId,
          patternId: patternToSave.id,
          version: nextVersion,
          note: resolvedVersionNote,
          savedAt: nowIso,
          savedByUid: uid,
          savedByEmail: email || resolvedOwnerEmail || 'kullanici',
          snapshot: patternDoc,
        });
        await setDoc(
          doc(db, 'patterns', patternToSave.id, 'versions', versionId),
          versionEntry
        );
      }
    }

    return patternToSave;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function updatePatternMetadataInCloud(
  pattern: PatternData,
  updates: { isFavorite?: boolean; tags?: string[] },
  userCtx?: PatternSyncUserContext | null
): Promise<PatternData> {
  return savePatternToCloud(
    {
      ...pattern,
      ...(updates.isFavorite !== undefined ? { isFavorite: updates.isFavorite } : {}),
      ...(updates.tags !== undefined ? { tags: updates.tags } : {}),
    },
    userCtx,
    {
      preserveTimestamp: true,
      preserveVersion: true,
      skipVersionSnapshot: true,
    }
  );
}

export async function fetchPatternVersions(patternId: string): Promise<PatternVersionEntry[]> {
  const path = `patterns/${patternId}/versions`;
  try {
    const q = query(
      collection(db, 'patterns', patternId, 'versions'),
      orderBy('version', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    const entries: PatternVersionEntry[] = [];
    snap.forEach((d) => {
      const data = d.data() as Partial<PatternVersionEntry>;
      if (!data || !data.snapshot) return;
      const normalizedSnapshot = normalizePatternData(data.snapshot);
      if (!normalizedSnapshot) return;
      entries.push({
        id: data.id || d.id,
        patternId: data.patternId || patternId,
        version: typeof data.version === 'number' ? data.version : 1,
        note: typeof data.note === 'string' ? data.note : '',
        savedAt: typeof data.savedAt === 'string' ? data.savedAt : '',
        savedByUid: typeof data.savedByUid === 'string' ? data.savedByUid : '',
        savedByEmail: typeof data.savedByEmail === 'string' ? data.savedByEmail : '',
        snapshot: normalizedSnapshot,
      });
    });
    return entries.sort((a, b) => {
      if (b.version !== a.version) return b.version - a.version;
      return Date.parse(b.savedAt || '0') - Date.parse(a.savedAt || '0');
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export async function restorePatternVersion(
  patternId: string,
  versionEntry: PatternVersionEntry,
  userCtx: PatternSyncUserContext
): Promise<PatternData> {
  const existingDoc = await getDoc(doc(db, 'patterns', patternId));
  const currentData = existingDoc.exists() ? (existingDoc.data() as Partial<PatternData>) : undefined;
  const restoredBase: PatternData = {
    ...versionEntry.snapshot,
    id: patternId,
    ownerUid: currentData?.ownerUid || versionEntry.snapshot.ownerUid || userCtx.uid,
    ownerEmail: currentData?.ownerEmail || versionEntry.snapshot.ownerEmail || userCtx.email,
    version: typeof currentData?.version === 'number' ? currentData.version : versionEntry.version,
  };
  return savePatternToCloud(restoredBase, userCtx, {
    versionNote: `v${versionEntry.version} sürümünden geri yüklendi`,
  });
}

/**
 * Deletes a pattern owned by the user (or any pattern if super_admin).
 * Built-in templates are hidden locally per-user without affecting other users.
 */
export async function deletePatternFromCloud(
  patternId: string,
  userCtx?: PatternSyncUserContext | null
): Promise<void> {
  const path = `patterns/${patternId}`;
  const uid = userCtx?.uid;
  try {
    saveDeletedPatternIdsLocal([...getDeletedPatternIds(uid), patternId], uid);
    const cached = getCachedPatterns(uid);
    saveCachedPatterns(
      cached.filter((p) => p.id !== patternId),
      uid
    );

    if (!uid) return;

    const targetRef = doc(db, 'patterns', patternId);
    const snap = await getDoc(targetRef);
    if (!snap.exists()) return;

    const data = snap.data() as Partial<PatternData>;
    const canDeleteDoc =
      userCtx?.isSuperAdmin || (data.ownerUid && data.ownerUid === uid);
    if (!canDeleteDoc) return;

    // Clean up up to 40 version snapshots before deleting parent doc
    try {
      const versSnap = await getDocs(
        query(collection(db, 'patterns', patternId, 'versions'), limit(40))
      );
      await Promise.all(versSnap.docs.map((vd) => deleteDoc(vd.ref)));
    } catch {
      // Ignore if no version subcollection exists
    }

    await deleteDoc(targetRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Real-time subscription scoped by user ownership:
 * - Regular users: strictly receive only their own cloud patterns (`ownerUid == uid`).
 * - Super admin (`msafakkus@gmail.com`): views all cloud patterns across accounts AND
 *   safely claims any legacy/unowned active patterns without deleting anything.
 */
export function subscribeToCloudPatterns(
  userCtx: PatternSyncUserContext | null | undefined,
  onUpdate: (patterns: PatternData[], deletedIds: string[]) => void
): () => void {
  if (!userCtx?.uid) {
    onUpdate([], []);
    return () => {};
  }

  const path = 'patterns';
  const migratedIds = new Set<string>();

  const patternsQuery = userCtx.isSuperAdmin
    ? query(collection(db, 'patterns'), limit(500))
    : query(
        collection(db, 'patterns'),
        where('ownerUid', '==', userCtx.uid),
        limit(300)
      );

  const unsub = onSnapshot(
    patternsQuery,
    (snap) => {
      const patterns: PatternData[] = [];

      snap.forEach((d) => {
        if (d.id === SYSTEM_DELETED_DOC_ID) return;
        const raw = d.data() as Record<string, unknown>;
        const normalized = normalizePatternData(raw);
        if (!normalized) return;

        // Preserve & assign any legacy/unowned active patterns to msafakkus@gmail.com
        const needsOwnershipClaim =
          userCtx.isSuperAdmin &&
          (!raw.ownerUid ||
            !raw.ownerEmail ||
            raw.authorId === 'common_library' ||
            typeof raw.version !== 'number');

        if (needsOwnershipClaim && !migratedIds.has(d.id)) {
          migratedIds.add(d.id);
          const claimedOwnerUid =
            typeof raw.ownerUid === 'string' && raw.ownerUid.trim()
              ? raw.ownerUid
              : userCtx.uid;
          const claimedOwnerEmail =
            typeof raw.ownerEmail === 'string' && raw.ownerEmail.trim()
              ? raw.ownerEmail.toLowerCase()
              : userCtx.email.toLowerCase() || SUPER_ADMIN_OWNER_EMAIL;
          const claimedVersion =
            typeof raw.version === 'number' && raw.version >= 1
              ? Math.floor(raw.version)
              : 1;

          normalized.ownerUid = claimedOwnerUid;
          normalized.ownerEmail = claimedOwnerEmail;
          normalized.authorId = claimedOwnerUid;
          normalized.version = claimedVersion;

          setDoc(
            doc(db, 'patterns', d.id),
            {
              ownerUid: claimedOwnerUid,
              ownerEmail: claimedOwnerEmail,
              authorId: claimedOwnerUid,
              version: claimedVersion,
              versionNote:
                typeof raw.versionNote === 'string' && raw.versionNote
                  ? raw.versionNote
                  : 'İlk kayıt',
            },
            { merge: true }
          )
            .then(async () => {
              // Ensure legacy pattern has an initial v1 snapshot if none exists
              try {
                const existingVers = await getDocs(
                  query(collection(db, 'patterns', d.id, 'versions'), limit(1))
                );
                if (existingVers.empty) {
                  const snapshotData = stripUndefined({
                    ...raw,
                    id: normalized.id,
                    authorId: claimedOwnerUid,
                    ownerUid: claimedOwnerUid,
                    ownerEmail: claimedOwnerEmail,
                    version: claimedVersion,
                  });
                  await setDoc(doc(db, 'patterns', d.id, 'versions', 'v1_initial'), {
                    id: 'v1_initial',
                    patternId: d.id,
                    version: claimedVersion,
                    note: 'Mevcut aktif desen devralındı',
                    savedAt: normalized.updatedAt || normalized.createdAt || new Date().toISOString(),
                    savedByUid: claimedOwnerUid,
                    savedByEmail: claimedOwnerEmail,
                    snapshot: snapshotData,
                  });
                }
              } catch {
                // Ignore version bootstrap error
              }
            })
            .catch(() => {});
        }

        patterns.push(normalized);
      });

      const localDeleted = getDeletedPatternIds(userCtx.uid);
      const deletedSet = new Set(localDeleted);
      const visiblePatterns = sortPatternsBySaveTime(
        patterns.filter((p) => !deletedSet.has(p.id))
      );

      saveCachedPatterns(visiblePatterns, userCtx.uid);
      onUpdate(visiblePatterns, localDeleted);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
  return unsub;
}
