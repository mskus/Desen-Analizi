import React, { useState, useEffect, Suspense, lazy, useRef, useMemo, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  ActiveTab,
  DemoSession,
  GuideBarConfig,
  GuideBarId,
  MachineProfile,
  MachineWorkspacePrefs,
  PatternData,
  PatternRow,
  PatternTableExtrasData,
  PortalView,
  PricingCatalog,
  RackTensionRow,
  SafetyConfig,
  SaveSyncStatus,
  SimulationWorkspacePrefs,
  SiteBrandingSeoConfig,
  UserProfile,
  UserWorkspaceState,
} from './types';
import { patternLibrary, defaultSafetyConfig } from './data/patternLibrary';
import { CadLeftRail } from './components/Navbar';
import { CadTopBar } from './components/ui/CadTopBar';
import { SimulationModeShell } from './components/gpu/SimulationModeShell';
import { getPatternNeedleSpan } from './components/gpu/gpuUtils';
import { buildHighResPatternPdf } from './utils/pdfReport';
import { buildTechnicalDossierPdf } from './utils/technicalReportPdf';
import { renderOffscreenPatternPreviewCanvas } from './utils/patternOffscreenCanvas';
import {
  buildTechnicalDossierParamsFromPattern,
  computeTechnicalAnalysis,
} from './utils/technicalAnalysisHelper';
import { PortalHeader } from './components/portal/PortalHeader';
import { LandingPage } from './components/portal/LandingPage';
import { PricingPage } from './components/portal/PricingPage';
import { WikiPage } from './components/portal/WikiPage';
import { AuthPortalScreen } from './components/auth/AuthPortalScreen';
import { SiteLoginScreen } from './components/SiteLoginScreen';
import { CommandPaletteModal } from './components/ui/CommandPaletteModal';
import {
  savePatternToCloud,
  deletePatternFromCloud,
  subscribeToCloudPatterns,
  getCachedPatterns,
  getDeletedPatternIds,
  sortPatternsBySaveTime,
  normalizePatternData,
  updatePatternMetadataInCloud,
  PatternSyncUserContext,
} from './services/patternSyncService';
import {
  logSiteVisit,
  logSiteExit,
  trackSharedLinkOpened,
  startPresencePing,
  logActivityEvent,
  logPatternEditedDebounced,
  updatePresenceContext,
  removeCurrentPresenceDoc,
  logLoginScreenViewed,
  logLoginScreenAbandoned,
  resetLoginAbandonGuard,
} from './services/loggingService';
import {
  MIN_SITE_AUTH_EPOCH,
  clearAuthenticatedSession,
  clearBrowserCacheAndCookiesPreservingData,
  enforceEpochCleanupIfNeeded,
  isSessionValidForEpoch,
  saveAuthenticatedSession,
  subscribeToSiteSecurityEpoch,
  triggerGlobalForceLogout,
} from './services/siteAuthService';
import {
  ensureUserProfile,
  isProfileAdmin,
  isProfileCadActive,
  isSuperAdminEmail,
  signOutAccount,
  subscribeToAuthState,
  subscribeToUserProfile,
} from './services/authService';
import {
  DEFAULT_PRICING_CATALOG,
  getExistingDemoSession,
  startOrResumeDemoSession,
  subscribeToPricingCatalog,
} from './services/membershipService';
import {
  DEFAULT_MACHINE_PREFS,
  DEFAULT_SIMULATION_PREFS,
  DEFAULT_VISIBLE_BARS,
  loadLocalSimDisplayPrefs,
  loadUserWorkspace,
  saveLocalSimDisplayPrefs,
  saveUserWorkspaceToCloud,
} from './services/userWorkspaceService';
import { resolvePatternTableSettings } from './utils/patternTableCalc';
import { detectGpuCapability } from './components/gpu/gpuUtils';
import {
  applyUiAppearanceToDocument,
  loadLocalUiAppearance,
  saveLocalUiAppearance,
  UiAppearancePrefs,
} from './utils/themePalettes';
import {
  applySiteConfigToHead,
  DEFAULT_SITE_CONFIG,
  subscribeToSiteConfig,
} from './services/siteConfigService';
import {
  Check,
  AlertCircle,
  Undo2,
  Redo2,
  ShieldCheck,
  Eye,
  BookmarkPlus,
  RotateCcw,
} from 'lucide-react';

const MachineProfileTab = lazy(() =>
  import('./components/MachineProfileTab').then((m) => ({ default: m.MachineProfileTab }))
);
const WirePlannerTab = lazy(() =>
  import('./components/WirePlannerTab').then((m) => ({ default: m.WirePlannerTab }))
);
const CombsYarnsTab = lazy(() =>
  import('./components/CombsYarnsTab').then((m) => ({ default: m.CombsYarnsTab }))
);
const MachineSettingsTab = lazy(() =>
  import('./components/MachineSettingsTab').then((m) => ({ default: m.MachineSettingsTab }))
);
const InteractiveEditorTab = lazy(() =>
  import('./components/InteractiveEditorTab').then((m) => ({ default: m.InteractiveEditorTab }))
);
const AnalysisTab = lazy(() =>
  import('./components/AnalysisTab').then((m) => ({ default: m.AnalysisTab }))
);
const PatternTableTab = lazy(() =>
  import('./components/PatternTableTab').then((m) => ({ default: m.PatternTableTab }))
);
const LibraryTab = lazy(() =>
  import('./components/LibraryTab').then((m) => ({ default: m.LibraryTab }))
);
const SettingsTab = lazy(() =>
  import('./components/SettingsTab').then((m) => ({ default: m.SettingsTab }))
);
const AccessLogsTab = lazy(() =>
  import('./components/AccessLogsTab').then((m) => ({ default: m.AccessLogsTab }))
);
const AdminConsoleTab = lazy(() =>
  import('./components/admin/AdminConsoleTab').then((m) => ({ default: m.AdminConsoleTab }))
);
const ExportImportModal = lazy(() =>
  import('./components/ExportImportModal').then((m) => ({ default: m.ExportImportModal }))
);
const SafetySettingsModal = lazy(() =>
  import('./components/SafetySettingsModal').then((m) => ({ default: m.SafetySettingsModal }))
);
const SavePatternModal = lazy(() =>
  import('./components/SavePatternModal').then((m) => ({ default: m.SavePatternModal }))
);
const PatternVersionHistoryModal = lazy(() =>
  import('./components/PatternVersionHistoryModal').then((m) => ({
    default: m.PatternVersionHistoryModal,
  }))
);

const TabLoadingFallback = () => (
  <div className="w-full py-12 flex items-center justify-center text-xs font-medium text-[#A7B7CC]">
    <div className="flex items-center gap-2.5 bg-[#1D2432] border border-[#324056] px-4 py-2.5 rounded-xl">
      <span className="w-3.5 h-3.5 rounded-full border-2 border-[#324056] border-t-[#98C1D9] animate-spin" />
      <span>Modül yükleniyor...</span>
    </div>
  </div>
);

const MAX_UNDO_HISTORY = 60;

const TAB_LABELS: Record<ActiveTab, string> = {
  simulation: 'Simülasyon',
  editor: 'Editör',
  machine: 'Makine Profili',
  planner: 'Hedef Tel Planlayıcı',
  combs: 'Tarak & İplikler',
  library: 'Kütüphane',
  analysis: 'Analiz',
  table: 'Tablo',
  settings: 'Ayarlar',
  logs: 'Loglar',
  admin: 'Yönetici Paneli',
};

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

const GUIDE_BAR_ORDER: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];

function clampPatternToMaxGuideBars(pattern: PatternData, maxActiveBars = 2): PatternData {
  if (!pattern?.guideBars || maxActiveBars <= 0) return pattern;
  let activeCount = 0;
  let changed = false;
  const nextBars = { ...pattern.guideBars } as Record<GuideBarId, GuideBarConfig>;

  for (const id of GUIDE_BAR_ORDER) {
    const bar = nextBars[id];
    if (!bar) continue;
    if (bar.active) {
      if (activeCount < maxActiveBars) {
        activeCount += 1;
      } else {
        nextBars[id] = { ...bar, active: false };
        changed = true;
      }
    }
  }

  return changed ? { ...pattern, guideBars: nextBars } : pattern;
}

export default function App() {
  // Site-wide Master Password Gate (protects entire demo site with 19921992)
  const [siteGateChecked, setSiteGateChecked] = useState(false);
  const [siteGateUnlocked, setSiteGateUnlocked] = useState(false);
  const [siteAuthEpoch, setSiteAuthEpoch] = useState<number>(MIN_SITE_AUTH_EPOCH);
  const [siteGateNotice, setSiteGateNotice] = useState<string | null>(null);
  const gateEnteredAtRef = useRef<number>(Date.now());
  const gateFailedAttemptsRef = useRef<number>(0);
  const gateViewedLoggedRef = useRef<boolean>(false);

  // Portal & Auth state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [portalView, setPortalView] = useState<PortalView>('landing');
  const [inCadWorkspace, setInCadWorkspace] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Live Pricing Catalog & Branding/SEO Config from Firestore
  const [pricingCatalog, setPricingCatalog] = useState<PricingCatalog>(DEFAULT_PRICING_CATALOG);
  const [siteConfig, setSiteConfig] = useState<SiteBrandingSeoConfig>(DEFAULT_SITE_CONFIG);

  // Tamper-resistant 15-minute Demo Session
  const [demoSession, setDemoSession] = useState<DemoSession | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [demoRemainingMs, setDemoRemainingMs] = useState<number>(0);
  const [demoExpired, setDemoExpired] = useState<boolean>(false);

  // Layer A: Shared In-Memory Workspace State (survives ALL screen/tab switches; ZERO automatic persistent saves!)
  const [activeTab, setActiveTab] = useState<ActiveTab>('simulation');

  const [customPatterns, setCustomPatterns] = useState<PatternData[]>([]);
  const [deletedPatternIds, setDeletedPatternIds] = useState<string[]>([]);

  const [currentPattern, setCurrentPattern] = useState<PatternData>(() => patternLibrary[0]);

  const [history, setHistory] = useState<PatternRow[][]>([patternLibrary[0].rows]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const [modalMode, setModalMode] = useState<'export' | 'import' | null>(null);
  const [isSafetyModalOpen, setIsSafetyModalOpen] = useState<boolean>(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState<boolean>(false);
  const [saveModalMode, setSaveModalMode] = useState<'save' | 'new'>('save');
  const [versionHistoryPattern, setVersionHistoryPattern] = useState<PatternData | null>(null);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [shareLoadedNotice, setShareLoadedNotice] = useState<string | null>(null);
  const [guardNotice, setGuardNotice] = useState<string | null>(null);

  const [fabricWidthCm, setFabricWidthCm] = useState<number>(410);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // Shared In-Memory Simulation, 3D, GPU2D, Kinematics, Editor & Machine State
  // Default is 1x 1x & horizontal fit; user overrides persist in localStorage
  const [simPrefs, setSimPrefs] = useState<SimulationWorkspacePrefs>(() => {
    const savedDisplay = loadLocalSimDisplayPrefs();
    return {
      ...DEFAULT_SIMULATION_PREFS,
      ...savedDisplay,
      showAdvancedTools: true,
      viewFocusMode: 'full',
      visibleBars: { ...DEFAULT_VISIBLE_BARS },
    };
  });
  const [machinePrefs, setMachinePrefs] = useState<MachineWorkspacePrefs>(() => ({
    ...DEFAULT_MACHINE_PREFS,
    selectedPlannerGbs: [...DEFAULT_MACHINE_PREFS.selectedPlannerGbs],
  }));
  const [uiAppearance, setUiAppearance] = useState<UiAppearancePrefs>(() =>
    loadLocalUiAppearance()
  );

  useEffect(() => {
    applyUiAppearanceToDocument(uiAppearance);
    saveLocalUiAppearance(uiAppearance);
  }, [uiAppearance]);

  const handleChangeUiAppearance = useCallback((partial: Partial<UiAppearancePrefs>) => {
    setUiAppearance((prev) => ({ ...prev, ...partial }));
  }, []);

  // Layer B: Explicit Manual Save Tracking (ZERO debounce / ZERO auto-save / ZERO pagehide flush)
  const [saveStatus, setSaveStatus] = useState<SaveSyncStatus>('idle');
  const [savedBaselineHash, setSavedBaselineHash] = useState<string>('');

  const handleChangeSimPrefs = useCallback((partial: Partial<SimulationWorkspacePrefs>) => {
    saveLocalSimDisplayPrefs(partial);
    setSimPrefs((prev) => ({
      ...prev,
      ...partial,
      visibleBars: partial.visibleBars ? { ...partial.visibleBars } : prev.visibleBars,
    }));
  }, []);

  const handleChangeMachinePrefs = useCallback((partial: Partial<MachineWorkspacePrefs>) => {
    setMachinePrefs((prev) => ({
      ...prev,
      ...partial,
      selectedPlannerGbs: partial.selectedPlannerGbs
        ? [...partial.selectedPlannerGbs]
        : prev.selectedPlannerGbs,
    }));
  }, []);

  const handledShareIdRef = useRef<string | null>(null);
  const didMountTabRef = useRef(false);
  const currentPatternRef = useRef(currentPattern);
  currentPatternRef.current = currentPattern;

  const authDemoUser = useMemo(
    () =>
      firebaseUser && firebaseUser.uid && firebaseUser.email
        ? { uid: firebaseUser.uid, email: firebaseUser.email }
        : null,
    [firebaseUser]
  );

  const isAdmin = useMemo(() => isProfileAdmin(userProfile), [userProfile]);
  const isSuperAdmin = useMemo(
    () =>
      Boolean(
        isAdmin &&
          (userProfile?.role === 'super_admin' ||
            isSuperAdminEmail(userProfile?.email || firebaseUser?.email))
      ),
    [isAdmin, userProfile?.role, userProfile?.email, firebaseUser?.email]
  );
  const isMemberActive = useMemo(() => isProfileCadActive(userProfile), [userProfile]);
  const isDemoActive = useMemo(
    () =>
      Boolean(authDemoUser) &&
      !isMemberActive &&
      Boolean(demoSession) &&
      demoSession?.uid === authDemoUser?.uid &&
      demoRemainingMs > 0 &&
      !demoExpired,
    [authDemoUser, isMemberActive, demoSession, demoRemainingMs, demoExpired]
  );
  const isDemoConstrained = !isAdmin && (isDemoActive || userProfile?.plan === 'demo');
  const patternUserCtx = useMemo<PatternSyncUserContext | null>(
    () =>
      firebaseUser?.uid
        ? {
            uid: firebaseUser.uid,
            email: firebaseUser.email || userProfile?.email || '',
            isSuperAdmin,
          }
        : null,
    [firebaseUser?.uid, firebaseUser?.email, userProfile?.email, isSuperAdmin]
  );
  const canAccessCad = isMemberActive || isDemoActive;
  const canUse3D = isAdmin || isDemoActive || Boolean(userProfile?.permissions?.canUse3D);

  // Scope cached patterns and hidden IDs strictly to the signed-in account
  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!uid) {
      setCustomPatterns([]);
      setDeletedPatternIds([]);
      return;
    }
    setCustomPatterns(getCachedPatterns(uid) || []);
    setDeletedPatternIds(getDeletedPatternIds(uid));
  }, [firebaseUser?.uid]);

  // Enforce max 2 active guide bars whenever a demo account is active
  useEffect(() => {
    if (!isDemoConstrained) return;
    setCurrentPattern((prev) => clampPatternToMaxGuideBars(prev, 2));
  }, [isDemoConstrained]);

  const showGuardToast = useCallback((msg: string) => {
    setGuardNotice(msg);
    window.setTimeout(() => setGuardNotice(null), 4200);
  }, []);

  // Subscribe to global site security epoch & enforce master passcode gate
  useEffect(() => {
    let active = true;
    const unsub = subscribeToSiteSecurityEpoch(async (config) => {
      if (!active) return;
      setSiteAuthEpoch(config.authEpoch);
      const didClean = await enforceEpochCleanupIfNeeded(config.authEpoch);
      if (!active) return;
      const valid = await isSessionValidForEpoch(config.authEpoch);
      if (!active) return;
      if (valid) {
        setSiteGateUnlocked(true);
        setSiteGateNotice(null);
      } else {
        clearAuthenticatedSession();
        setSiteGateUnlocked(false);
        if (didClean || config.reason) {
          setSiteGateNotice(
            config.reason || 'Güvenlik güncellemesi nedeniyle oturum yenilendi. Lütfen ana şifre ile giriş yapın.'
          );
        }
      }
      setSiteGateChecked(true);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Log master password screen view & warn if user leaves without entering the password
  useEffect(() => {
    if (!siteGateChecked || siteGateUnlocked) return;

    gateEnteredAtRef.current = Date.now();
    gateFailedAttemptsRef.current = 0;
    resetLoginAbandonGuard();

    if (!gateViewedLoggedRef.current) {
      gateViewedLoggedRef.current = true;
      logLoginScreenViewed().catch(() => {});
    }

    const handleAbandon = () => {
      logLoginScreenAbandoned({
        failedAttempts: gateFailedAttemptsRef.current,
        enteredAtMs: gateEnteredAtRef.current,
      });
    };

    window.addEventListener('beforeunload', handleAbandon);
    window.addEventListener('pagehide', handleAbandon);

    return () => {
      window.removeEventListener('beforeunload', handleAbandon);
      window.removeEventListener('pagehide', handleAbandon);
    };
  }, [siteGateChecked, siteGateUnlocked]);

  // Subscribe to public pricing catalog & site branding/SEO config
  useEffect(() => {
    return subscribeToPricingCatalog(setPricingCatalog);
  }, []);

  useEffect(() => {
    return subscribeToSiteConfig(setSiteConfig);
  }, []);

  useEffect(() => {
    applySiteConfigToHead(siteConfig);
  }, [siteConfig]);

  // Subscribe to Firebase Auth & real-time UserProfile
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    const unsubAuth = subscribeToAuthState(async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      setFirebaseUser(user);
      if (user) {
        const ensured = await ensureUserProfile(user);
        setUserProfile(ensured);
        if (isProfileCadActive(ensured)) {
          setInCadWorkspace(true);
        }
        unsubProfile = subscribeToUserProfile(user.uid, (liveProfile) => {
          if (liveProfile) {
            setUserProfile(liveProfile);
          }
        });
      } else {
        setUserProfile(null);
      }
      setAuthReady(true);
    });

    return () => {
      if (unsubProfile) unsubProfile();
      unsubAuth();
    };
  }, []);

  // Compute deterministic snapshot hash of editable workspace state (switching top-level tabs does NOT save or dirty state)
  const computeWorkspaceStateHash = useCallback(
    (params: {
      fabricWidthCm: number;
      pattern: PatternData;
      simulation: SimulationWorkspacePrefs;
      machinePrefs: MachineWorkspacePrefs;
      uiAppearance: UiAppearancePrefs;
    }) => {
      const { thumbnail: _thumb, ...patternWithoutThumb } = params.pattern;
      return JSON.stringify({
        fabricWidthCm: params.fabricWidthCm,
        activePatternId: params.pattern.id,
        pattern: patternWithoutThumb,
        simulation: params.simulation,
        machinePrefs: params.machinePrefs,
        uiAppearance: params.uiAppearance,
      });
    },
    []
  );

  const currentWorkspaceHash = useMemo(
    () =>
      computeWorkspaceStateHash({
        fabricWidthCm,
        pattern: currentPattern,
        simulation: simPrefs,
        machinePrefs,
        uiAppearance,
      }),
    [computeWorkspaceStateHash, fabricWidthCm, currentPattern, simPrefs, machinePrefs, uiAppearance]
  );

  // Initialize clean baseline hash once on first mount
  useEffect(() => {
    setSavedBaselineHash((prev) => prev || currentWorkspaceHash);
  }, [currentWorkspaceHash]);

  const hasUnsavedChanges = Boolean(savedBaselineHash) && currentWorkspaceHash !== savedBaselineHash;

  // Reflect dirty state cleanly without EVER writing automatically
  useEffect(() => {
    setSaveStatus((prev) => {
      if (prev === 'saving') return prev;
      if (hasUnsavedChanges) return 'dirty';
      return prev === 'dirty' ? 'idle' : prev;
    });
  }, [hasUnsavedChanges]);

  // Hydrate ONLY the last manually saved workspace record from Firebase on login (never from localStorage)
  useEffect(() => {
    let cancelled = false;
    const uid = firebaseUser?.uid || null;
    if (!uid) {
      setSaveStatus('idle');
      return;
    }

    loadUserWorkspace(uid)
      .then((ws) => {
        if (cancelled) return;
        if (ws) {
          const rawSnapshot =
            ws.currentPatternSnapshot &&
            Array.isArray(ws.currentPatternSnapshot.rows) &&
            ws.currentPatternSnapshot.rows.length > 0
              ? ws.currentPatternSnapshot
              : null;

          const restoredPattern = rawSnapshot
            ? isDemoConstrained
              ? clampPatternToMaxGuideBars(rawSnapshot, 2)
              : rawSnapshot
            : currentPatternRef.current;

          setActiveTab(ws.activeTab);
          setFabricWidthCm(ws.fabricWidthCm);
          const localSimOverrides = loadLocalSimDisplayPrefs();
          setSimPrefs({
            ...ws.simulation,
            ...localSimOverrides,
            showAdvancedTools: true,
            viewFocusMode: 'full',
          });
          setMachinePrefs(ws.machinePrefs);

          let nextAppearance: UiAppearancePrefs = loadLocalUiAppearance();
          if (ws.uiTheme || ws.uiScale || typeof ws.highContrastBorders === 'boolean') {
            nextAppearance = {
              theme: ws.uiTheme || nextAppearance.theme,
              scale: ws.uiScale || nextAppearance.scale,
              highContrastBorders:
                typeof ws.highContrastBorders === 'boolean'
                  ? ws.highContrastBorders
                  : nextAppearance.highContrastBorders,
            };
            setUiAppearance(nextAppearance);
          }

          if (rawSnapshot) {
            setCurrentPattern(restoredPattern);
            setHistory([restoredPattern.rows]);
            setHistoryIndex(0);
          }

          const baseline = computeWorkspaceStateHash({
            fabricWidthCm: ws.fabricWidthCm,
            pattern: restoredPattern,
            simulation: ws.simulation,
            machinePrefs: ws.machinePrefs,
            uiAppearance: nextAppearance,
          });
          setSavedBaselineHash(baseline);
          setSaveStatus('saved');
        } else {
          // No manual save exists yet in Firebase: keep clean defaults as baseline
          setSaveStatus('idle');
        }
      })
      .catch(() => {
        // Ignore read error on boot; user can still work in memory and save explicitly
      });

    return () => {
      cancelled = true;
    };
  }, [firebaseUser?.uid, computeWorkspaceStateHash]);

  const buildWorkspacePayload = useCallback(
    (uid: string): UserWorkspaceState => ({
      uid,
      activeTab,
      fabricWidthCm,
      activePatternId: currentPattern.id,
      currentPatternSnapshot: currentPattern,
      simulation: simPrefs,
      machinePrefs,
      uiTheme: uiAppearance.theme,
      uiScale: uiAppearance.scale,
      highContrastBorders: uiAppearance.highContrastBorders,
      updatedAt: new Date().toISOString(),
    }),
    [activeTab, fabricWidthCm, currentPattern, simPrefs, machinePrefs, uiAppearance]
  );

  // Explicit Manual Save ONLY — invoked strictly when the user clicks the KAYDET button!
  const handleManualSaveWorkspace = useCallback(async () => {
    if (!firebaseUser?.uid) {
      showGuardToast(
        'Ayarları kalıcı olarak kaydetmek için üye hesabınızla giriş yapmanız gerekiyor.'
      );
      return;
    }

    const state = buildWorkspacePayload(firebaseUser.uid);
    const hashToCommit = computeWorkspaceStateHash({
      fabricWidthCm: state.fabricWidthCm,
      pattern: currentPattern,
      simulation: state.simulation,
      machinePrefs: state.machinePrefs,
      uiAppearance,
    });

    try {
      setSaveStatus('saving');
      await saveUserWorkspaceToCloud(firebaseUser.uid, state);
      setSavedBaselineHash(hashToCommit);
      setSaveStatus('saved');
      setShareLoadedNotice('Tüm ayarlarınız ve seçimleriniz kalıcı olarak kaydedildi.');
      window.setTimeout(() => setShareLoadedNotice(null), 3000);
    } catch (err) {
      console.error('Manual workspace cloud save failed:', err);
      setSaveStatus('error');
      showGuardToast('Kayıt sırasında hata oluştu. Lütfen tekrar Kaydet butonuna basın.');
    }
  }, [
    firebaseUser?.uid,
    buildWorkspacePayload,
    computeWorkspaceStateHash,
    currentPattern,
    uiAppearance,
    showGuardToast,
  ]);

  const currentUserEmail = firebaseUser?.email || userProfile?.email || '';

  const downloadPdfBlob = useCallback((blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }, []);

  const handleDownloadPatternPdf = useCallback(async () => {
    if (isDemoActive || !userProfile?.permissions?.canExport) {
      showGuardToast(
        isDemoActive
          ? 'Demo modunda PDF dışa aktarım kapalıdır. Üyelik paketleriyle dışa aktarımı açabilirsiniz.'
          : 'Hesabınızda dışa aktarım yetkisi bulunmuyor.'
      );
      return;
    }
    try {
      const safeSlug = (currentPattern.title || 'desen')
        .toLowerCase()
        .replace(/[^a-z0-9çğıöşü_-]+/gi, '_');
      const sourceCanvas = renderOffscreenPatternPreviewCanvas(
        currentPattern,
        simPrefs.repeatX,
        simPrefs.repeatY
      );
      const analysis = computeTechnicalAnalysis({
        pattern: currentPattern,
        fabricWidthCm,
      });
      const blob = await buildHighResPatternPdf({
        sourceCanvas,
        fileName: `${safeSlug}_desen_raporu.pdf`,
        reportKindLabel: 'KUMAŞ SİMÜLASYONU',
        pattern: currentPattern,
        rows: currentPattern.rows,
        guideBarsState: currentPattern.guideBars,
        activeBars: analysis.activeBars,
        needleCols: getPatternNeedleSpan(currentPattern),
        guideBarCalculations: analysis.barCalculations,
        userEmail: currentUserEmail,
      });
      downloadPdfBlob(blob, `${safeSlug}_desen_raporu.pdf`);
      setShareLoadedNotice('Desen PDF raporu indirildi.');
      window.setTimeout(() => setShareLoadedNotice(null), 2800);
    } catch (err) {
      console.error('Pattern PDF export failed:', err);
      showGuardToast('PDF oluşturulurken bir hata oluştu.');
    }
  }, [
    isDemoActive,
    userProfile?.permissions?.canExport,
    showGuardToast,
    currentPattern,
    simPrefs.repeatX,
    simPrefs.repeatY,
    fabricWidthCm,
    currentUserEmail,
    downloadPdfBlob,
  ]);

  const handleDownloadDetailedPdf = useCallback(async () => {
    if (isDemoActive || !userProfile?.permissions?.canExport) {
      showGuardToast(
        isDemoActive
          ? 'Demo modunda detaylı teknik PDF kapalıdır. Üyelik paketleriyle dışa aktarımı açabilirsiniz.'
          : 'Hesabınızda dışa aktarım yetkisi bulunmuyor.'
      );
      return;
    }
    try {
      const safeSlug = (currentPattern.title || 'desen')
        .toLowerCase()
        .replace(/[^a-z0-9çğıöşü_-]+/gi, '_');
      const dossierParams = buildTechnicalDossierParamsFromPattern({
        pattern: currentPattern,
        fabricWidthCm,
        userEmail: currentUserEmail,
      });
      const blob = await buildTechnicalDossierPdf(dossierParams);
      downloadPdfBlob(blob, `${safeSlug}_detayli_teknik_rapor.pdf`);
      setShareLoadedNotice('Detaylı teknik PDF raporu indirildi.');
      window.setTimeout(() => setShareLoadedNotice(null), 2800);
    } catch (err) {
      console.error('Detailed PDF export failed:', err);
      showGuardToast('Detaylı PDF oluşturulurken bir hata oluştu.');
    }
  }, [
    isDemoActive,
    userProfile?.permissions?.canExport,
    showGuardToast,
    currentPattern,
    fabricWidthCm,
    currentUserEmail,
    downloadPdfBlob,
  ]);

  // Check existing email-authenticated demo session whenever Firebase user changes (NO guest demo!)
  useEffect(() => {
    if (!authDemoUser) {
      setDemoSession(null);
      setDemoRemainingMs(0);
      setDemoExpired(false);
      return;
    }

    let cancelled = false;
    getExistingDemoSession(authDemoUser)
      .then(({ session, serverNowMs }) => {
        if (cancelled) return;
        setClockOffsetMs(serverNowMs - Date.now());
        if (session) {
          setDemoSession(session);
          const rem = Math.max(0, session.expiresAtMs - serverNowMs);
          setDemoRemainingMs(rem);
          setDemoExpired(rem <= 0);
        } else {
          setDemoSession(null);
          setDemoRemainingMs(0);
          setDemoExpired(false);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [authDemoUser]);

  // Live 1-second ticker + periodic 60s server re-verification for tamper-resistant 15-minute demo countdown
  useEffect(() => {
    if (!demoSession || isMemberActive || !authDemoUser) return;
    const tick = () => {
      const authNow = Date.now() + clockOffsetMs;
      const rem = Math.max(0, demoSession.expiresAtMs - authNow);
      setDemoRemainingMs(rem);
      if (rem <= 0 && !demoExpired) {
        setDemoExpired(true);
        setInCadWorkspace(false);
        setPortalView('pricing');
        setAuthNotice(
          '15 dakikalık ücretsiz demo süreniz sona erdi. Kaldığınız yerden devam etmek için bir üyelik paketi seçin.'
        );
        logActivityEvent({
          type: 'demo_expired',
          actionTitle: '15 Dk Demo Süresi Doldu',
          details: `Demo oturumu tamamlandı (${authDemoUser.email})`,
          tabName: 'Demo',
          updatePresence: false,
        }).catch(() => {});
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    const serverReverifyInterval = window.setInterval(() => {
      getExistingDemoSession(authDemoUser)
        .then(({ session, serverNowMs }) => {
          setClockOffsetMs(serverNowMs - Date.now());
          if (session) {
            setDemoSession(session);
            const rem = Math.max(0, session.expiresAtMs - serverNowMs);
            setDemoRemainingMs(rem);
            if (rem <= 0) setDemoExpired(true);
          }
        })
        .catch(() => {});
    }, 60_000);

    return () => {
      window.clearInterval(interval);
      window.clearInterval(serverReverifyInterval);
    };
  }, [demoSession, clockOffsetMs, isMemberActive, demoExpired, authDemoUser]);

  const handleStartDemo = useCallback(async () => {
    if (isMemberActive) {
      setInCadWorkspace(true);
      return;
    }

    // Strict email-authenticated-only 15-minute demo (no guest or anonymous access)
    if (!authDemoUser) {
      setAuthNotice(
        '15 dakikalık ücretsiz demo erişimi yalnızca e-posta veya Google hesabıyla giriş yapan kullanıcılara açıktır. Lütfen giriş yapın veya ücretsiz hesap oluşturun.'
      );
      setPortalView('login');
      return;
    }

    const gpu = detectGpuCapability();
    const { session, serverNowMs, isExpired, requiresAuth } = await startOrResumeDemoSession(
      authDemoUser,
      gpu.rendererName
    );

    if (requiresAuth || !session) {
      setAuthNotice(
        'Demo oturumu başlatmak için geçerli bir e-posta hesabıyla giriş yapmanız gerekiyor.'
      );
      setPortalView('login');
      return;
    }

    setClockOffsetMs(serverNowMs - Date.now());
    setDemoSession(session);
    const rem = Math.max(0, session.expiresAtMs - serverNowMs);
    setDemoRemainingMs(rem);
    setDemoExpired(isExpired || rem <= 0);

    if (isExpired || rem <= 0) {
      setAuthNotice(
        `${authDemoUser.email} hesabı için 15 dakikalık demo süresi daha önce tamamlandı. Devam etmek için üyelik paketi seçebilirsiniz.`
      );
      setPortalView('pricing');
      return;
    }

    setAuthNotice(null);
    setActiveTab('simulation');
    setInCadWorkspace(true);
    logActivityEvent({
      type: 'demo_started',
      actionTitle: '15 Dk Demo Başlatıldı',
      details: `${authDemoUser.email} · GPU: ${gpu.rendererName} · Kalan: ${formatCountdown(rem)}`,
      tabName: 'Simülasyon',
      updatePresence: true,
    }).catch(() => {});
  }, [isMemberActive, authDemoUser]);

  const handleManualLogout = useCallback(async () => {
    const tabLabel = TAB_LABELS[activeTab] || 'Simülasyon';
    if (firebaseUser) {
      await logActivityEvent({
        type: 'manual_logout',
        actionTitle: 'Güvenli Çıkış Yapıldı',
        details: `${userProfile?.email || firebaseUser.email || 'Kullanıcı'} çıkış yaptı (${tabLabel})`,
        tabName: tabLabel,
        updatePresence: false,
      }).catch(() => {});
      await removeCurrentPresenceDoc();
      await signOutAccount();
    }
    setInCadWorkspace(false);
    setPortalView('landing');
    setAuthNotice(null);
  }, [activeTab, firebaseUser, userProfile]);

  const handleForceLogoutAll = useCallback(async () => {
    if (!isAdmin) return;
    await logActivityEvent({
      type: 'forced_logout',
      actionTitle: 'Yönetici Tüm Cihazlardan Çıkış Başlattı',
      details:
        'Tüm cihazların oturumu kapatıldı ve önbellek/çerez temizliği tetiklendi (desen ve ayarlar korundu)',
      tabName: 'Yönetici Paneli',
      updatePresence: false,
    }).catch(() => {});
    await triggerGlobalForceLogout(
      'Yönetici tüm oturumları yeniledi. Lütfen Google veya e-posta hesabınızla tekrar giriş yapın.'
    );
    await clearBrowserCacheAndCookiesPreservingData();
    clearAuthenticatedSession();
    await signOutAccount();
    gateViewedLoggedRef.current = false;
    setSiteGateUnlocked(false);
    setSiteGateNotice('Tüm oturumlar kapatıldı ve önbellek temizlendi. Ana şifre ile tekrar giriş yapabilirsiniz.');
    setInCadWorkspace(false);
    setPortalView('landing');
    setAuthNotice('Tüm oturumlar kapatıldı ve önbellek temizlendi. Tekrar giriş yapabilirsiniz.');
  }, [isAdmin]);

  // Log site visit & presence heartbeat when inside CAD workspace
  useEffect(() => {
    if (!inCadWorkspace || !canAccessCad) return;

    const initialTabLabel = TAB_LABELS[activeTab] || 'Simülasyon';
    const initialPat = currentPatternRef.current;
    updatePresenceContext({
      currentTab: initialTabLabel,
      currentPatternId: initialPat?.id,
      currentPatternTitle: initialPat?.title,
      lastAction: userProfile
        ? `${userProfile.email} çalışma alanına girdi`
        : '15 dk demo oturumu aktif',
    });

    const visitTimer = setTimeout(() => {
      logSiteVisit(initialTabLabel, initialPat?.title).catch(() => {});
    }, 600);
    const stopPresence = startPresencePing();

    const handleExit = () => {
      logSiteExit().catch(() => {});
    };

    window.addEventListener('beforeunload', handleExit);
    window.addEventListener('pagehide', handleExit);

    return () => {
      clearTimeout(visitTimer);
      stopPresence();
      window.removeEventListener('beforeunload', handleExit);
      window.removeEventListener('pagehide', handleExit);
    };
  }, [inCadWorkspace, canAccessCad, userProfile]);

  // Track tab switches
  useEffect(() => {
    if (!inCadWorkspace || !canAccessCad) return;
    const tabLabel = TAB_LABELS[activeTab] || activeTab;
    const pat = currentPatternRef.current;
    updatePresenceContext({
      currentTab: tabLabel,
      currentPatternId: pat?.id,
      currentPatternTitle: pat?.title,
    });
    if (!didMountTabRef.current) {
      didMountTabRef.current = true;
      return;
    }
    logActivityEvent({
      type: 'tab_changed',
      actionTitle: 'Sekme Değiştirildi',
      details: `${tabLabel} ekranına geçildi`,
      tabName: tabLabel,
      patternId: pat?.id,
      patternTitle: pat?.title,
    }).catch(() => {});
  }, [activeTab, inCadWorkspace, canAccessCad]);

  // Real-time synchronization of per-account cloud patterns (super_admin sees all accounts and claims legacy patterns)
  useEffect(() => {
    if (!inCadWorkspace || !canAccessCad || !patternUserCtx) return;
    setIsSyncing(true);

    const unsub = subscribeToCloudPatterns(patternUserCtx, (cloudPatterns, syncedDeletedIds) => {
      setIsSyncing(false);
      setDeletedPatternIds(syncedDeletedIds);
      setCustomPatterns(cloudPatterns);
    });

    return () => {
      unsub();
    };
  }, [inCadWorkspace, canAccessCad, patternUserCtx]);

  const allPatterns = useMemo(() => {
    const deletedIdSet = new Set(deletedPatternIds);
    const cloudIds = new Set(customPatterns.map((p) => p.id));
    const missingDefaults = patternLibrary.filter(
      (p) => !cloudIds.has(p.id) && !deletedIdSet.has(p.id)
    );
    return sortPatternsBySaveTime([...customPatterns, ...missingDefaults]);
  }, [customPatterns, deletedPatternIds]);

  const applySelectedPattern = useCallback(
    (pattern: PatternData, switchToSimulation: boolean, shouldLogOpen = false) => {
      const normalized = normalizePatternData(pattern) || patternLibrary[0];
      const safePat = isDemoConstrained ? clampPatternToMaxGuideBars(normalized, 2) : normalized;
      setCurrentPattern(safePat);
      setHistory([safePat.rows]);
      setHistoryIndex(0);
      if (safePat.machine?.workingWidthMm && safePat.machine.workingWidthMm > 0) {
        setFabricWidthCm(Math.round((safePat.machine.workingWidthMm / 10) * 10) / 10);
      }
      if (switchToSimulation) {
        setActiveTab('simulation');
      }
      updatePresenceContext({
        currentPatternId: safePat.id,
        currentPatternTitle: safePat.title,
      });
      if (shouldLogOpen) {
        logActivityEvent({
          type: 'pattern_opened',
          actionTitle: 'Desen Açıldı',
          details: `${safePat.category || 'Genel'} · ${safePat.rows.length} kurs · ${safePat.machine?.gauge || 'E18'}`,
          patternId: safePat.id,
          patternTitle: safePat.title,
        }).catch(() => {});
      }
    },
    [isDemoConstrained]
  );

  // Handle shared pattern URL params (?patId=xxx&stoken=yyy)
  useEffect(() => {
    if (!inCadWorkspace || !canAccessCad) return;
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const patId = urlParams.get('patId');
    const stoken = urlParams.get('stoken');

    if (!patId || handledShareIdRef.current === patId) return;

    const found = allPatterns.find((p) => p.id === patId);
    if (found) {
      handledShareIdRef.current = patId;
      applySelectedPattern(found, true, false);
      setShareLoadedNotice(`Paylaşılan desen yüklendi: ${found.title}`);
      const t = window.setTimeout(() => setShareLoadedNotice(null), 3800);
      if (stoken) {
        trackSharedLinkOpened(stoken, patId, found.title).catch((err) =>
          console.error('Track share opened error:', err)
        );
      }
      return () => window.clearTimeout(t);
    }
  }, [allPatterns, applySelectedPattern, inCadWorkspace, canAccessCad]);

  const handleSelectPattern = useCallback(
    (pattern: PatternData) => applySelectedPattern(pattern, true, true),
    [applySelectedPattern]
  );

  const handleOpenSaveModal = (mode: 'save' | 'new' = 'save') => {
    if (isDemoActive || !userProfile?.permissions?.canSavePatterns) {
      showGuardToast(
        isDemoActive
          ? '15 dakikalık demo modunda bulut kütüphanesine kayıt kapalıdır. Tam erişim için üyelik paketlerini inceleyin.'
          : 'Hesabınızda bulut desen kaydetme yetkisi bulunmuyor.'
      );
      return;
    }
    setSaveModalMode(mode);
    setIsSaveModalOpen(true);
  };

  const handleUpdatePatternMetadata = useCallback(
    (pattern: PatternData, updates: { isFavorite?: boolean; tags?: string[] }) => {
      if (isDemoActive || !userProfile?.permissions?.canSavePatterns) {
        showGuardToast('Demo modunda desen etiketleri veya favoriler buluta kaydedilemez.');
        return;
      }
      const optimistic: PatternData = {
        ...pattern,
        ...(updates.isFavorite !== undefined ? { isFavorite: updates.isFavorite } : {}),
        ...(updates.tags !== undefined ? { tags: updates.tags } : {}),
      };
      if (currentPatternRef.current.id === pattern.id) {
        setCurrentPattern(optimistic);
      }
      setCustomPatterns((prev) =>
        sortPatternsBySaveTime([optimistic, ...prev.filter((p) => p.id !== optimistic.id)])
      );
      updatePatternMetadataInCloud(pattern, updates, patternUserCtx)
        .then((saved) => {
          setCustomPatterns((prev) =>
            sortPatternsBySaveTime([saved, ...prev.filter((p) => p.id !== saved.id)])
          );
          if (currentPatternRef.current.id === saved.id) {
            setCurrentPattern((curr) => (curr.id === saved.id ? saved : curr));
          }
        })
        .catch(() => {
          showGuardToast('Desen etiketi/favorisi güncellenemedi.');
        });
    },
    [isDemoActive, userProfile?.permissions?.canSavePatterns, patternUserCtx, showGuardToast]
  );

  const handleSavePatternToLibrary = (newPattern: PatternData, versionNote?: string) => {
    if (isDemoActive || !userProfile?.permissions?.canSavePatterns) {
      showGuardToast('Bulut desen kaydetme yetkiniz bulunmuyor.');
      return;
    }
    const isUpdate = allPatterns.some((p) => p.id === newPattern.id);
    const preparedPattern = isDemoConstrained
      ? clampPatternToMaxGuideBars(newPattern, 2)
      : newPattern;

    setCurrentPattern(preparedPattern);
    setDeletedPatternIds((prev) => prev.filter((id) => id !== preparedPattern.id));
    setCustomPatterns((prev) =>
      sortPatternsBySaveTime([preparedPattern, ...prev.filter((p) => p.id !== preparedPattern.id)])
    );
    setIsSyncing(true);
    savePatternToCloud(preparedPattern, patternUserCtx, { versionNote })
      .then((savedPat) => {
        setCurrentPattern((curr) => (curr.id === savedPat.id ? savedPat : curr));
        setCustomPatterns((prev) =>
          sortPatternsBySaveTime([savedPat, ...prev.filter((p) => p.id !== savedPat.id)])
        );
      })
      .catch((err) => {
        console.error('Cloud save error:', err);
        showGuardToast('Desen buluta kaydedilemedi. Yetkilerinizi kontrol edin.');
      })
      .finally(() => setIsSyncing(false));

    const repeatCols = (preparedPattern.safety?.maxAllowedNeedleNumber ?? 15) + 1;
    logActivityEvent({
      type: 'pattern_saved',
      actionTitle: isUpdate ? 'Desen Güncellendi' : 'Yeni Desen Kaydedildi',
      details: `Kategori: ${preparedPattern.category || 'Genel'} · ${preparedPattern.rows.length} kurs · ${repeatCols}İ rapor${
        versionNote ? ` · Not: ${versionNote}` : ''
      }`,
      patternId: preparedPattern.id,
      patternTitle: preparedPattern.title,
    }).catch(() => {});
  };

  const handleDeleteCustomPattern = (id: string) => {
    if (isDemoActive || !userProfile?.permissions?.canDeletePatterns) {
      showGuardToast(
        isDemoActive
          ? 'Demo modunda mevcut kayıtlı desenler silinemez.'
          : 'Hesabınızda desen silme yetkisi bulunmuyor.'
      );
      return;
    }
    const target = allPatterns.find((p) => p.id === id);
    setDeletedPatternIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setCustomPatterns((prev) => prev.filter((p) => p.id !== id));

    if (currentPattern.id === id) {
      const remaining = allPatterns.filter((p) => p.id !== id);
      if (remaining.length > 0) {
        const nextNorm = normalizePatternData(remaining[0]) || remaining[0];
        const nextPat = isDemoConstrained ? clampPatternToMaxGuideBars(nextNorm, 2) : nextNorm;
        setCurrentPattern(nextPat);
        setHistory([nextPat.rows]);
        setHistoryIndex(0);
      }
    }

    deletePatternFromCloud(id, patternUserCtx).catch((err) => {
      console.error('Cloud delete error:', err);
    });

    logActivityEvent({
      type: 'pattern_deleted',
      actionTitle: 'Desen Silindi',
      details: target
        ? `"${target.title}" (${target.category || 'Genel'}) kütüphaneden silindi`
        : `ID: ${id} kütüphaneden silindi`,
      patternId: id,
      patternTitle: target?.title || id,
    }).catch(() => {});
  };

  const handleUpdateRows = (newRows: PatternRow[]) => {
    const sliced = history.slice(0, historyIndex + 1);
    sliced.push(newRows);
    const bounded =
      sliced.length > MAX_UNDO_HISTORY
        ? sliced.slice(sliced.length - MAX_UNDO_HISTORY)
        : sliced;
    setHistory(bounded);
    setHistoryIndex(bounded.length - 1);

    setCurrentPattern((prev) => ({
      ...prev,
      rows: newRows,
    }));

    const pat = currentPatternRef.current;
    logPatternEditedDebounced(
      pat.id,
      pat.title,
      `${newRows.length} kurs · Hareket tablosu düzenlendi`
    );
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const newIdx = historyIndex - 1;
      setHistoryIndex(newIdx);
      setCurrentPattern((prev) => ({
        ...prev,
        rows: history[newIdx],
      }));
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const newIdx = historyIndex + 1;
      setHistoryIndex(newIdx);
      setCurrentPattern((prev) => ({
        ...prev,
        rows: history[newIdx],
      }));
    }
  };

  const handleUpdateGuideBar = (id: GuideBarId, updated: GuideBarConfig) => {
    if (isDemoConstrained && updated.active) {
      const otherActiveCount = GUIDE_BAR_ORDER.filter(
        (barId) =>
          barId !== id && Boolean(currentPatternRef.current.guideBars?.[barId]?.active)
      ).length;
      if (otherActiveCount >= 2) {
        showGuardToast('Demo hesaplarda en fazla 2 tarak aktif edilebilir.');
        return;
      }
    }
    setCurrentPattern((prev) => ({
      ...prev,
      guideBars: {
        ...prev.guideBars,
        [id]: updated,
      },
    }));
  };

  const handleChangeFabricWidth = (widthCm: number, preserveTotalNeedles = false) => {
    const safeCm = Math.max(10, Math.min(2000, Math.round(widthCm * 10) / 10));
    setFabricWidthCm(safeCm);
    setCurrentPattern((prev) => ({
      ...prev,
      machine: {
        ...prev.machine,
        workingWidthMm: Math.round(safeCm * 10),
        workingWidthInch: Math.round((safeCm / 2.54) * 10) / 10,
        ...(preserveTotalNeedles ? {} : { totalNeedles: undefined }),
      },
    }));
  };

  const handleUpdateMachine = (updatedMachine: MachineProfile) => {
    if (
      updatedMachine.workingWidthMm &&
      updatedMachine.workingWidthMm > 0 &&
      updatedMachine.workingWidthMm !== currentPattern.machine.workingWidthMm
    ) {
      const nextCm = Math.round((updatedMachine.workingWidthMm / 10) * 10) / 10;
      setFabricWidthCm(nextCm);
    }
    setCurrentPattern((prev) => ({
      ...prev,
      machine: updatedMachine,
    }));
  };

  const handleUpdateSafety = (updatedSafety: SafetyConfig) => {
    setCurrentPattern((prev) => ({
      ...prev,
      safety: updatedSafety,
    }));
  };

  const handleUpdateTableExtras = (
    mayDensity: string,
    rackTensionRows: RackTensionRow[],
    isRackManualOverride: boolean,
    rackNote?: string,
    tableExtras?: PatternTableExtrasData
  ) => {
    setCurrentPattern((prev) => ({
      ...prev,
      mayDensity,
      rackTensionRows,
      isRackManualOverride,
      ...(rackNote !== undefined ? { rackNote } : {}),
      ...(tableExtras !== undefined ? { tableExtras } : {}),
    }));
  };

  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    return typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false;
  });

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleAppFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.error('Fullscreen request failed', err);
      });
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  };

  // Global Studio Keyboard Shortcuts inside CAD Workspace (Ctrl+K Command Palette, Ctrl+S Explicit Manual Save)
  useEffect(() => {
    if (!inCadWorkspace || !canAccessCad) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleManualSaveWorkspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inCadWorkspace, canAccessCad, handleManualSaveWorkspace]);

  const demoCountdownLabel = isDemoActive ? formatCountdown(demoRemainingMs) : undefined;

  if (!siteGateChecked || !authReady) {
    return (
      <div className="min-h-screen bg-[#151B26] text-[#A7B7CC] flex items-center justify-center font-sans text-xs">
        <div className="flex items-center gap-2.5 bg-[#1D2432] border border-[#324056] px-4 py-2.5 rounded-xl">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-[#324056] border-t-[#98C1D9] animate-spin" />
          <span>WARPKNITT Studio başlatılıyor...</span>
        </div>
      </div>
    );
  }

  // SITE-WIDE MASTER PASSWORD LOCK (19921992) — Blocks entire site while in demo
  if (!siteGateUnlocked) {
    return (
      <SiteLoginScreen
        noticeMessage={siteGateNotice}
        onFailedAttempt={(failedCount, isLocked) => {
          gateFailedAttemptsRef.current = failedCount;
          logActivityEvent({
            type: 'login_failed',
            actionTitle: isLocked
              ? 'UYARI: Çok Fazla Hatalı Ana Şifre Denemesi (Kilitlendi)'
              : 'UYARI: Hatalı Ana Şifre Denemesi',
            details: `Site ana şifre ekranında ${failedCount}. hatalı deneme yapıldı${
              isLocked ? ' · Geçici kilit uygulandı' : ''
            }`,
            tabName: 'Şifre Ekranı',
            severity: isLocked ? 'danger' : 'warning',
            isWarning: true,
            updatePresence: true,
          }).catch(() => {});
        }}
        onAuthenticated={async () => {
          await saveAuthenticatedSession(siteAuthEpoch);
          resetLoginAbandonGuard();
          gateViewedLoggedRef.current = false;
          setSiteGateNotice(null);
          setSiteGateUnlocked(true);
          logActivityEvent({
            type: 'login_success',
            actionTitle: 'Site Ana Şifresi Doğrulandı',
            details: 'Ana erişim şifresi ile platforma giriş yapıldı',
            tabName: 'Şifre Ekranı',
            severity: 'info',
            isWarning: false,
            updatePresence: true,
          }).catch(() => {});
        }}
      />
    );
  }

  // PUBLIC PORTAL VIEW (Landing / Pricing / Wiki / Login / Register / Reset)
  if (!inCadWorkspace || !canAccessCad) {
    return (
      <div className="min-h-screen bg-[#151B26] text-[#F1F5F9] flex flex-col font-sans selection:bg-[#3D5A80] selection:text-[#E0FBFC]">
        <PortalHeader
          activeView={portalView}
          onNavigate={(v) => {
            setAuthNotice(null);
            setPortalView(v);
          }}
          onStartDemo={handleStartDemo}
          isDemoActive={isDemoActive}
          demoRemainingLabel={demoCountdownLabel}
          userProfile={userProfile}
          canEnterCad={canAccessCad}
          onEnterCad={() => setInCadWorkspace(true)}
          brandName={siteConfig.brandName}
          logoUrl={siteConfig.logoUrl}
        />

        <main className="flex-1">
          {portalView === 'landing' && (
            <LandingPage
              onNavigate={setPortalView}
              onStartDemo={handleStartDemo}
              demoExpired={demoExpired && !isMemberActive}
              pricingCatalog={pricingCatalog}
            />
          )}

          {portalView === 'pricing' && (
            <PricingPage
              catalog={pricingCatalog}
              userProfile={userProfile}
              onNavigate={setPortalView}
              onStartDemo={handleStartDemo}
            />
          )}

          {portalView === 'wiki' && (
            <WikiPage onNavigate={setPortalView} onStartDemo={handleStartDemo} />
          )}

          {(portalView === 'login' || portalView === 'register' || portalView === 'reset') && (
            <AuthPortalScreen
              mode={portalView}
              onChangeMode={setPortalView}
              onAuthenticated={(profile) => {
                setUserProfile(profile);
                if (isProfileCadActive(profile)) {
                  setAuthNotice(null);
                  setInCadWorkspace(true);
                }
              }}
              onStartDemo={handleStartDemo}
              currentProfile={userProfile}
              noticeMessage={authNotice}
            />
          )}
        </main>
      </div>
    );
  }

  // PROTECTED CAD WORKSPACE (Authenticated Active Members, Admin, or 15-Minute Demo)
  return (
    <div className="min-h-screen bg-[#151B26] text-[#F1F5F9] flex flex-col font-sans selection:bg-[#3D5A80] selection:text-[#E0FBFC]">
      {shareLoadedNotice && (
        <div className="bg-[#1D2432]/95 border border-emerald-500/70 text-emerald-100 px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 fixed top-3 left-1/2 transform -translate-x-1/2 z-50 shadow-2xl wk-animate-fade">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{shareLoadedNotice}</span>
        </div>
      )}

      {guardNotice && (
        <div className="bg-[#1D2432]/95 border border-[#EE6C4D]/80 text-[#FDECE8] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 fixed top-3 left-1/2 transform -translate-x-1/2 z-50 shadow-2xl wk-animate-fade">
          <AlertCircle className="w-4 h-4 text-[#EE6C4D] shrink-0" />
          <span>{guardNotice}</span>
        </div>
      )}

      <CadTopBar
        activeTab={activeTab}
        setActiveTab={(tab) => {
          if ((tab === 'admin' || tab === 'logs') && !isAdmin) {
            showGuardToast('Yönetici konsolu ve sistem logları yalnızca yetkili yöneticilere açıktır.');
            return;
          }
          setActiveTab(tab);
        }}
        currentPattern={currentPattern}
        fabricWidthCm={fabricWidthCm}
        simEngineMode={simPrefs.engineMode || 'standard_2d'}
        onSelectSimEngine={(mode) =>
          handleChangeSimPrefs({
            engineMode: mode,
            displayMode: 'fabric',
          })
        }
        canUse3D={canUse3D}
        isSyncing={isSyncing}
        saveStatus={saveStatus}
        hasUnsavedChanges={hasUnsavedChanges}
        onSaveWorkspace={handleManualSaveWorkspace}
        onOpenSaveAsNew={() => handleOpenSaveModal('new')}
        onDownloadPatternPdf={handleDownloadPatternPdf}
        onDownloadDetailedPdf={handleDownloadDetailedPdf}
        onOpenExport={() => {
          if (isDemoActive || !userProfile?.permissions?.canExport) {
            showGuardToast(
              isDemoActive
                ? 'Demo modunda dışa aktarım kapalıdır. Üyelik paketleriyle PDF/CSV/JSON dışa aktarımı açabilirsiniz.'
                : 'Hesabınızda dışa aktarım yetkisi bulunmuyor.'
            );
            return;
          }
          setModalMode('export');
        }}
        onOpenImport={() => setModalMode('import')}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        pageQuickControls={(() => {
          const activeBarIds = GUIDE_BAR_ORDER.filter(
            (id) => currentPattern.guideBars?.[id]?.active
          );
          if (activeTab === 'simulation') {
            const isDefaultScale =
              (simPrefs.repeatX ?? 1) === 1 &&
              (simPrefs.repeatY ?? 1) === 1 &&
              (simPrefs.isAutoZoom ?? true);
            return (
              <div className="inline-flex items-center gap-1.5">
                {!isDefaultScale && (
                  <button
                    type="button"
                    onClick={() =>
                      handleChangeSimPrefs({
                        repeatX: 1,
                        repeatY: 1,
                        isAutoZoom: true,
                        gpu2dZoomFactor: 1,
                      })
                    }
                    title="Ölçeği varsayılan 1x·1x ve yatay sığdır haline sıfırla"
                    className="h-7 px-2 rounded-md bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[11px] font-mono font-semibold text-[#98C1D9] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>1x·1x</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsSafetyModalOpen(true)}
                  title="Emniyet Limitleri"
                  className="h-7 px-2 rounded-md bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[11px] font-semibold text-[#C8D5E5] hover:text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#98C1D9]" />
                  <span>Emniyet</span>
                </button>
              </div>
            );
          }

          if (activeTab === 'editor') {
            const currentEdGb = simPrefs.editorActiveGbId || activeBarIds[0] || 'GB3';
            return (
              <div className="inline-flex items-center gap-1.5 bg-[#151B26] border border-[#324056] rounded-lg px-1.5 py-0.5">
                <div className="inline-flex items-center gap-0.5">
                  {activeBarIds.map((gbId) => {
                    const gbColor = currentPattern.guideBars[gbId]?.color || '#98C1D9';
                    const isSel = currentEdGb === gbId;
                    return (
                      <button
                        key={gbId}
                        type="button"
                        onClick={() => handleChangeSimPrefs({ editorActiveGbId: gbId })}
                        className={`h-6 px-1.5 rounded text-[11px] font-mono font-bold cursor-pointer transition-colors whitespace-nowrap inline-flex items-center gap-1 ${
                          isSel
                            ? 'bg-[#293241] text-white border border-[#98C1D9]/60'
                            : 'text-[#8EA2BA] hover:text-white border border-transparent'
                        }`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: gbColor }}
                        />
                        <span>{gbId}</span>
                      </button>
                    );
                  })}
                </div>
                <span className="h-4 w-px bg-[#253042]" />
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={historyIndex <= 0}
                  title="Geri Al (Ctrl+Z)"
                  className="h-6 w-6 rounded hover:bg-[#293241] disabled:opacity-30 text-[#C8D5E5] inline-flex items-center justify-center cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={historyIndex >= history.length - 1}
                  title="İleri Al (Ctrl+Y)"
                  className="h-6 w-6 rounded hover:bg-[#293241] disabled:opacity-30 text-[#C8D5E5] inline-flex items-center justify-center cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <span className="h-4 w-px bg-[#253042]" />
                <button
                  type="button"
                  onClick={() =>
                    handleChangeSimPrefs({
                      editorIsLivePreviewOpen: !(simPrefs.editorIsLivePreviewOpen ?? true),
                    })
                  }
                  title="Canlı Önizleme Penceresini Aç/Kapat"
                  className={`h-6 px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    simPrefs.editorIsLivePreviewOpen ?? true
                      ? 'bg-[#3D5A80]/60 text-[#E0FBFC]'
                      : 'text-[#8EA2BA] hover:text-white'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  <span className="hidden xl:inline">Önizle</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsSafetyModalOpen(true)}
                  title="Emniyet Limitleri"
                  className="h-6 px-2 rounded text-[11px] font-semibold text-[#C8D5E5] hover:bg-[#293241] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#98C1D9]" />
                  <span className="hidden xl:inline">Emniyet</span>
                </button>
              </div>
            );
          }

          if (activeTab === 'table') {
            const tblSettings = resolvePatternTableSettings(currentPattern);
            const curLoopW = tblSettings.loopWidth || 1;
            const handleQuickLoopWidth = (w: number) => {
              const nextSettings = { ...tblSettings, loopWidth: w };
              setCurrentPattern((prev) => ({
                ...prev,
                tableExtras: {
                  ...(prev.tableExtras || {}),
                  settings: nextSettings,
                },
              }));
            };
            return (
              <div className="inline-flex items-center gap-1.5 bg-[#151B26] border border-[#324056] rounded-lg px-2 py-0.5">
                <span className="text-[11px] text-[#8EA2BA] font-medium whitespace-nowrap">İlmek:</span>
                {[1, 2].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => handleQuickLoopWidth(w)}
                    className={`h-6 px-2 rounded text-[11px] font-mono font-bold cursor-pointer whitespace-nowrap transition-colors ${
                      curLoopW === w
                        ? 'bg-[#3D5A80] text-[#E0FBFC]'
                        : 'text-[#A7B7CC] hover:text-white hover:bg-[#293241]'
                    }`}
                  >
                    +{w}İ
                  </button>
                ))}
                <span className="h-4 w-px bg-[#253042]" />
                <button
                  type="button"
                  onClick={() => setIsSafetyModalOpen(true)}
                  className="h-6 px-2 rounded text-[11px] font-semibold text-[#C8D5E5] hover:bg-[#293241] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#98C1D9]" />
                  <span>Emniyet</span>
                </button>
              </div>
            );
          }

          if (activeTab === 'machine' || activeTab === 'planner' || activeTab === 'combs') {
            return (
              <div className="inline-flex items-center gap-1.5 bg-[#151B26] border border-[#324056] rounded-lg px-1.5 py-0.5">
                <div className="inline-flex items-center gap-0.5">
                  {(
                    [
                      { id: 'machine', label: 'Makine' },
                      { id: 'planner', label: 'Planlayıcı' },
                      { id: 'combs', label: 'Taraklar' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`h-6 px-2 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                        activeTab === t.id
                          ? 'bg-[#293241] text-[#E0FBFC] border border-[#98C1D9]/45'
                          : 'text-[#8EA2BA] hover:text-white border border-transparent'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <span className="h-4 w-px bg-[#253042]" />
                <select
                  aria-label="Hızlı Fayn Seçimi"
                  value={currentPattern.machine.gauge}
                  onChange={(e) =>
                    handleUpdateMachine({ ...currentPattern.machine, gauge: e.target.value })
                  }
                  className="h-6 bg-[#10151F] border border-[#324056] rounded px-1.5 text-[11px] font-mono font-bold text-[#E0FBFC] focus:outline-none focus:border-[#98C1D9] cursor-pointer"
                >
                  {['E14', 'E18', 'E20', 'E22', 'E24', 'E28', 'E32', 'E36'].map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <label className="hidden xl:inline-flex items-center gap-1 text-[11px] text-[#8EA2BA] whitespace-nowrap">
                  <span>En</span>
                  <input
                    type="number"
                    min={10}
                    max={1000}
                    value={Math.round(fabricWidthCm)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 10) handleChangeFabricWidth(v);
                    }}
                    className="w-14 h-6 bg-[#10151F] border border-[#324056] rounded px-1.5 text-[11px] font-mono font-bold text-[#F1F5F9] text-right focus:outline-none focus:border-[#98C1D9]"
                  />
                  <span className="text-[10px]">cm</span>
                </label>
                <label className="hidden xl:inline-flex items-center gap-1 text-[11px] text-[#8EA2BA] whitespace-nowrap">
                  <span>RPM</span>
                  <input
                    type="number"
                    min={100}
                    max={3500}
                    step={50}
                    value={currentPattern.machine.rpm}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 100) {
                        handleUpdateMachine({ ...currentPattern.machine, rpm: Math.min(3500, Math.round(v)) });
                      }
                    }}
                    className="w-14 h-6 bg-[#10151F] border border-[#324056] rounded px-1.5 text-[11px] font-mono font-bold text-[#F1F5F9] text-right focus:outline-none focus:border-[#98C1D9]"
                  />
                </label>
              </div>
            );
          }

          if (activeTab === 'analysis') {
            return (
              <div className="inline-flex items-center gap-2 bg-[#151B26] border border-[#324056] rounded-lg px-2 py-0.5">
                <label className="inline-flex items-center gap-1 text-[11px] text-[#8EA2BA] whitespace-nowrap">
                  <span>Kumaş Eni</span>
                  <input
                    type="number"
                    min={10}
                    max={1000}
                    value={Math.round(fabricWidthCm)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 10) handleChangeFabricWidth(v);
                    }}
                    className="w-14 h-6 bg-[#10151F] border border-[#324056] rounded px-1.5 text-[11px] font-mono font-bold text-[#F1F5F9] text-right focus:outline-none focus:border-[#98C1D9]"
                  />
                  <span className="text-[10px]">cm</span>
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] text-[#8EA2BA] whitespace-nowrap">
                  <span>RPM</span>
                  <input
                    type="number"
                    min={100}
                    max={3500}
                    step={50}
                    value={currentPattern.machine.rpm}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 100) {
                        handleUpdateMachine({ ...currentPattern.machine, rpm: Math.min(3500, Math.round(v)) });
                      }
                    }}
                    className="w-14 h-6 bg-[#10151F] border border-[#324056] rounded px-1.5 text-[11px] font-mono font-bold text-[#F1F5F9] text-right focus:outline-none focus:border-[#98C1D9]"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setIsSafetyModalOpen(true)}
                  className="h-6 px-2 rounded text-[11px] font-semibold text-[#C8D5E5] hover:bg-[#293241] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#98C1D9]" />
                  <span>Emniyet</span>
                </button>
              </div>
            );
          }

          if (activeTab === 'library') {
            return (
              <div className="inline-flex items-center gap-2 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 py-0.5">
                <span className="text-[11px] font-mono text-[#98C1D9] tabular-nums whitespace-nowrap">
                  {allPatterns.length} Desen
                </span>
                <span className="h-4 w-px bg-[#253042]" />
                <button
                  type="button"
                  onClick={() => handleOpenSaveModal('new')}
                  className="h-6 px-2 rounded bg-[#3D5A80]/70 hover:bg-[#3D5A80] text-[#E0FBFC] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Yeni Desen Kaydet</span>
                </button>
              </div>
            );
          }

          if (activeTab === 'settings') {
            return (
              <div className="inline-flex items-center gap-1.5 bg-[#151B26] border border-[#324056] rounded-lg px-1.5 py-0.5">
                <span className="text-[11px] text-[#8EA2BA] px-1 whitespace-nowrap">Ölçek:</span>
                {(
                  [
                    { id: 'compact', label: 'Kompakt' },
                    { id: 'standard', label: 'Standart' },
                    { id: 'comfortable', label: 'Rahat' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleChangeUiAppearance({ scale: s.id })}
                    className={`h-6 px-2 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      uiAppearance.scale === s.id
                        ? 'bg-[#3D5A80] text-[#E0FBFC]'
                        : 'text-[#8EA2BA] hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
                <span className="h-4 w-px bg-[#253042]" />
                <button
                  type="button"
                  onClick={() =>
                    handleChangeUiAppearance({
                      highContrastBorders: !uiAppearance.highContrastBorders,
                    })
                  }
                  className={`h-6 px-2 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    uiAppearance.highContrastBorders
                      ? 'bg-emerald-900/70 text-emerald-200 border border-emerald-600/50'
                      : 'text-[#8EA2BA] hover:text-white'
                  }`}
                >
                  Kontrast
                </button>
              </div>
            );
          }

          return undefined;
        })()}
        brandName={siteConfig.brandName}
        logoUrl={siteConfig.logoUrl}
      />

      <div className="flex-1 flex min-w-0">
        <CadLeftRail
          activeTab={activeTab}
          setActiveTab={(tab) => {
            if ((tab === 'admin' || tab === 'logs') && !isAdmin) {
              showGuardToast('Yönetici konsolu ve sistem logları yalnızca yetkili yöneticilere açıktır.');
              return;
            }
            setActiveTab(tab);
          }}
          currentPattern={currentPattern}
          allPatterns={allPatterns}
          onSelectPattern={(pat) => applySelectedPattern(pat, false, true)}
          fabricWidthCm={fabricWidthCm}
          onChangeFabricWidth={handleChangeFabricWidth}
          onToggleFullscreen={toggleAppFullscreen}
          isFullscreen={isFullscreen}
          onOpenExport={() => {
            if (isDemoActive || !userProfile?.permissions?.canExport) {
              showGuardToast(
                isDemoActive
                  ? 'Demo modunda dışa aktarım kapalıdır. Üyelik paketleriyle PDF/CSV/JSON dışa aktarımı açabilirsiniz.'
                  : 'Hesabınızda dışa aktarım yetkisi bulunmuyor.'
              );
              return;
            }
            setModalMode('export');
          }}
          onOpenImport={() => setModalMode('import')}
          onOpenSafetySettings={() => setIsSafetyModalOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          isAdmin={isAdmin}
          isDemoMode={isDemoActive}
          demoRemainingLabel={demoCountdownLabel}
          userProfile={userProfile}
          onOpenPortal={(view) => {
            setPortalView(view);
            setInCadWorkspace(false);
          }}
          onLogout={handleManualLogout}
          brandName={siteConfig.brandName}
          logoUrl={siteConfig.logoUrl}
        />

        <main className="flex-1 min-w-0 pb-16 sm:pb-2">
          <Suspense fallback={<TabLoadingFallback />}>
          {activeTab === 'machine' && (
            <MachineProfileTab
              machine={currentPattern.machine}
              onChangeMachine={handleUpdateMachine}
              guideBars={currentPattern.guideBars}
              onChangeGuideBar={handleUpdateGuideBar}
              safety={currentPattern.safety}
              onChangeSafety={handleUpdateSafety}
              rows={currentPattern.rows}
              onChangeRows={handleUpdateRows}
              fabricWidthCm={fabricWidthCm}
              onChangeFabricWidth={handleChangeFabricWidth}
              machinePrefs={machinePrefs}
              onChangeMachinePrefs={handleChangeMachinePrefs}
              maxActiveGuideBars={isDemoConstrained ? 2 : 6}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'planner' && (
            <WirePlannerTab
              machine={currentPattern.machine}
              onChangeMachine={handleUpdateMachine}
              guideBars={currentPattern.guideBars}
              onChangeGuideBar={handleUpdateGuideBar}
              safety={currentPattern.safety}
              onChangeSafety={handleUpdateSafety}
              rows={currentPattern.rows}
              onChangeRows={handleUpdateRows}
              fabricWidthCm={fabricWidthCm}
              onChangeFabricWidth={handleChangeFabricWidth}
              machinePrefs={machinePrefs}
              onChangeMachinePrefs={handleChangeMachinePrefs}
              maxActiveGuideBars={isDemoConstrained ? 2 : 6}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'combs' && (
            <CombsYarnsTab
              machine={currentPattern.machine}
              onChangeMachine={handleUpdateMachine}
              guideBars={currentPattern.guideBars}
              onChangeGuideBar={handleUpdateGuideBar}
              safety={currentPattern.safety}
              onChangeSafety={handleUpdateSafety}
              rows={currentPattern.rows}
              onChangeRows={handleUpdateRows}
              fabricWidthCm={fabricWidthCm}
              onChangeFabricWidth={handleChangeFabricWidth}
              machinePrefs={machinePrefs}
              onChangeMachinePrefs={handleChangeMachinePrefs}
              maxActiveGuideBars={isDemoConstrained ? 2 : 6}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'editor' && (
            <InteractiveEditorTab
              pattern={currentPattern}
              onChangeRows={handleUpdateRows}
              onUndo={handleUndo}
              onRedo={handleRedo}
              canUndo={historyIndex > 0}
              canRedo={historyIndex < history.length - 1}
              onOpenSafetySettings={() => setIsSafetyModalOpen(true)}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              onToggleFullscreen={toggleAppFullscreen}
              isFullscreen={isFullscreen}
              fabricWidthCm={fabricWidthCm}
              onChangeFabricWidth={handleChangeFabricWidth}
              simPrefs={simPrefs}
              onChangeSimPrefs={handleChangeSimPrefs}
            />
          )}

          {activeTab === 'simulation' && (
            <SimulationModeShell
              pattern={currentPattern}
              onChangeGuideBar={handleUpdateGuideBar}
              onChangeRows={handleUpdateRows}
              onChangeSafety={handleUpdateSafety}
              onChangeMachine={handleUpdateMachine}
              onOpenSafetySettings={() => setIsSafetyModalOpen(true)}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              onToggleFullscreen={toggleAppFullscreen}
              isFullscreen={isFullscreen}
              fabricWidthCm={fabricWidthCm}
              onChangeFabricWidth={handleChangeFabricWidth}
              canUse3D={canUse3D}
              maxActiveGuideBars={isDemoConstrained ? 2 : 6}
              simPrefs={simPrefs}
              onChangeSimPrefs={handleChangeSimPrefs}
              userEmail={currentUserEmail}
              onOpenPricing={() => {
                setPortalView('pricing');
                setInCadWorkspace(false);
              }}
            />
          )}

          {activeTab === 'library' && (
            <LibraryTab
              currentPatternId={currentPattern.id}
              allPatterns={allPatterns}
              isSuperAdmin={isSuperAdmin}
              currentUserEmail={firebaseUser?.email || userProfile?.email || ''}
              onSelectPattern={handleSelectPattern}
              onSaveCurrentToLibrary={() => handleOpenSaveModal('save')}
              onDeletePattern={handleDeleteCustomPattern}
              onOpenVersionHistory={(pat) => setVersionHistoryPattern(pat)}
              onUpdatePatternMetadata={handleUpdatePatternMetadata}
            />
          )}

          {activeTab === 'analysis' && (
            <AnalysisTab
              pattern={currentPattern}
              fabricWidthCm={fabricWidthCm}
              onChangeMachine={handleUpdateMachine}
              onOpenSafetySettings={() => setIsSafetyModalOpen(true)}
              userEmail={currentUserEmail}
            />
          )}

          {activeTab === 'table' && (
            <PatternTableTab
              pattern={currentPattern}
              fabricWidthCm={fabricWidthCm}
              onUpdateTableExtras={handleUpdateTableExtras}
              userEmail={currentUserEmail}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsTab
              appearance={uiAppearance}
              onChangeAppearance={handleChangeUiAppearance}
              userProfile={userProfile}
              isDemoMode={isDemoActive}
              demoRemainingLabel={demoCountdownLabel}
              currentPattern={currentPattern}
              allPatterns={allPatterns}
              fabricWidthCm={fabricWidthCm}
              saveStatus={saveStatus}
              hasUnsavedChanges={hasUnsavedChanges}
              onSaveWorkspace={handleManualSaveWorkspace}
              onOpenPortal={(view) => {
                setPortalView(view);
                setInCadWorkspace(false);
              }}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onLogout={handleManualLogout}
            />
          )}

          {activeTab === 'logs' && isAdmin && (
            <AccessLogsTab
              onSelectPatternById={(patId) => {
                const found = allPatterns.find((p) => p.id === patId);
                if (found) handleSelectPattern(found);
              }}
              onForceLogoutAll={handleForceLogoutAll}
            />
          )}

          {activeTab === 'admin' && isAdmin && userProfile && (
            <AdminConsoleTab
              currentProfile={userProfile}
              pricingCatalog={pricingCatalog}
              siteConfig={siteConfig}
              onSelectPatternById={(patId) => {
                const found = allPatterns.find((p) => p.id === patId);
                if (found) handleSelectPattern(found);
              }}
              onForceLogoutAll={handleForceLogoutAll}
            />
          )}
        </Suspense>
        </main>
      </div>

      <Suspense fallback={null}>
        {modalMode !== null && (
          <ExportImportModal
            isOpen={modalMode !== null}
            onClose={() => setModalMode(null)}
            mode={modalMode || 'export'}
            currentPattern={currentPattern}
            userEmail={currentUserEmail}
            onImportPattern={(pat) => {
              const normalized = normalizePatternData(pat) || patternLibrary[0];
              const safePat = isDemoConstrained
                ? clampPatternToMaxGuideBars(normalized, 2)
                : normalized;
              setCurrentPattern(safePat);
              setHistory([safePat.rows]);
              setHistoryIndex(0);
              logActivityEvent({
                type: 'pattern_imported',
                actionTitle: 'Desen İçe Aktarıldı',
                details: `${safePat.rows.length} kurs JSON profili yüklendi`,
                patternId: safePat.id,
                patternTitle: safePat.title,
              }).catch(() => {});
            }}
          />
        )}

        {isSafetyModalOpen && (
          <SafetySettingsModal
            isOpen={isSafetyModalOpen}
            onClose={() => setIsSafetyModalOpen(false)}
            safety={currentPattern.safety || defaultSafetyConfig}
            onChangeSafety={handleUpdateSafety}
            rows={currentPattern.rows}
            onChangeRows={handleUpdateRows}
            onNavigateToLogs={() => {
              setIsSafetyModalOpen(false);
              if (isAdmin) setActiveTab('admin');
            }}
          />
        )}

        {isSaveModalOpen && (
          <SavePatternModal
            isOpen={isSaveModalOpen}
            onClose={() => setIsSaveModalOpen(false)}
            mode={saveModalMode}
            currentPattern={currentPattern}
            allPatterns={allPatterns}
            currentUserUid={firebaseUser?.uid || ''}
            currentUserEmail={firebaseUser?.email || userProfile?.email || ''}
            isSuperAdmin={isSuperAdmin}
            onSavePattern={handleSavePatternToLibrary}
          />
        )}

        {versionHistoryPattern && (
          <PatternVersionHistoryModal
            isOpen={Boolean(versionHistoryPattern)}
            onClose={() => setVersionHistoryPattern(null)}
            pattern={versionHistoryPattern}
            userCtx={patternUserCtx}
            canRestore={!isDemoActive && (isSuperAdmin || Boolean(userProfile?.permissions?.canSavePatterns))}
            onOpenPreview={(snapshot) => applySelectedPattern(snapshot, true, false)}
            onRestored={(restoredPat) => {
              const safePat = isDemoConstrained
                ? clampPatternToMaxGuideBars(restoredPat, 2)
                : restoredPat;
              setCurrentPattern(safePat);
              setHistory([safePat.rows]);
              setHistoryIndex(0);
              setCustomPatterns((prev) =>
                sortPatternsBySaveTime([safePat, ...prev.filter((p) => p.id !== safePat.id)])
              );
              setShareLoadedNotice(`"${safePat.title}" v${safePat.version || 1} sürümüne döndürüldü.`);
              window.setTimeout(() => setShareLoadedNotice(null), 3200);
            }}
          />
        )}
      </Suspense>

      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        activeTab={activeTab}
        onNavigateTab={(tab) => {
          if ((tab === 'admin' || tab === 'logs') && !isAdmin) {
            showGuardToast('Yönetici konsolu ve sistem logları yalnızca yetkili yöneticilere açıktır.');
            return;
          }
          setActiveTab(tab);
        }}
        patterns={allPatterns}
        currentPatternId={currentPattern.id}
        onSelectPattern={(pat) => applySelectedPattern(pat, false, true)}
        onSelectSimEngine={(mode) =>
          handleChangeSimPrefs({ engineMode: mode, displayMode: 'fabric' })
        }
        onSaveWorkspace={handleManualSaveWorkspace}
        onOpenSaveToLibrary={handleOpenSaveModal}
        onOpenExport={() => {
          if (isDemoActive || !userProfile?.permissions?.canExport) {
            showGuardToast(
              isDemoActive
                ? 'Demo modunda dışa aktarım kapalıdır. Üyelik paketleriyle PDF/CSV/JSON dışa aktarımı açabilirsiniz.'
                : 'Hesabınızda dışa aktarım yetkisi bulunmuyor.'
            );
            return;
          }
          setModalMode('export');
        }}
        onOpenImport={() => setModalMode('import')}
        onOpenSafety={() => setIsSafetyModalOpen(true)}
        onToggleFullscreen={toggleAppFullscreen}
        isAdmin={isAdmin}
      />
    </div>
  );
}
