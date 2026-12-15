import React, { useState, useEffect, Suspense, lazy, useRef, useMemo, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  ActiveTab,
  DemoSession,
  GuideBarConfig,
  GuideBarId,
  MachineProfile,
  PatternData,
  PatternRow,
  PatternTableExtrasData,
  PortalView,
  PricingCatalog,
  RackTensionRow,
  SafetyConfig,
  UserProfile,
} from './types';
import { patternLibrary, defaultSafetyConfig } from './data/patternLibrary';
import { Navbar } from './components/Navbar';
import { SimulationModeShell } from './components/gpu/SimulationModeShell';
import { PortalHeader } from './components/portal/PortalHeader';
import { LandingPage } from './components/portal/LandingPage';
import { PricingPage } from './components/portal/PricingPage';
import { WikiPage } from './components/portal/WikiPage';
import { AuthPortalScreen } from './components/auth/AuthPortalScreen';
import { SiteLoginScreen } from './components/SiteLoginScreen';
import {
  savePatternToCloud,
  deletePatternFromCloud,
  subscribeToCloudPatterns,
  seedDefaultPatternsIfNeeded,
  getCachedPatterns,
  getDeletedPatternIds,
  sortPatternsBySaveTime,
  normalizePatternData,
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
import { detectGpuCapability } from './components/gpu/gpuUtils';
import { Check, AlertCircle } from 'lucide-react';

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

const TabLoadingFallback = () => (
  <div className="w-full py-12 flex items-center justify-center text-xs font-medium text-slate-400">
    <div className="flex items-center gap-2.5 bg-[#111827] border border-slate-800 px-4 py-2 rounded-lg">
      <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-700 border-t-sky-500 animate-spin" />
      <span>Yükleniyor...</span>
    </div>
  </div>
);

const MAX_UNDO_HISTORY = 60;

const TAB_LABELS: Record<ActiveTab, string> = {
  simulation: 'Simülasyon',
  editor: 'Editör',
  machine: 'Makine',
  library: 'Kütüphane',
  analysis: 'Analiz',
  table: 'Tablo',
  logs: 'Loglar',
  admin: 'Yönetici Paneli',
};

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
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

  // Live Pricing Catalog from Firestore
  const [pricingCatalog, setPricingCatalog] = useState<PricingCatalog>(DEFAULT_PRICING_CATALOG);

  // Tamper-resistant 15-minute Demo Session
  const [demoSession, setDemoSession] = useState<DemoSession | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [demoRemainingMs, setDemoRemainingMs] = useState<number>(0);
  const [demoExpired, setDemoExpired] = useState<boolean>(false);

  // CAD Workspace State (All existing pattern/machine state preserved!)
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    try {
      const saved = localStorage.getItem('warpknitt_active_tab');
      if (
        saved &&
        ['simulation', 'editor', 'machine', 'library', 'analysis', 'table', 'logs', 'admin'].includes(
          saved
        )
      ) {
        return saved as ActiveTab;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'simulation';
  });

  useEffect(() => {
    try {
      localStorage.setItem('warpknitt_active_tab', activeTab);
    } catch {
      // Ignore quota errors
    }
  }, [activeTab]);

  const [customPatterns, setCustomPatterns] = useState<PatternData[]>(() => {
    const cached = getCachedPatterns();
    if (cached && cached.length > 0) return cached;
    return [];
  });
  const [deletedPatternIds, setDeletedPatternIds] = useState<string[]>(() =>
    getDeletedPatternIds()
  );

  const [currentPattern, setCurrentPattern] = useState<PatternData>(() => {
    const saved = localStorage.getItem('warpknitt_current_pattern');
    if (saved) {
      try {
        const parsed = normalizePatternData(JSON.parse(saved));
        if (parsed && Array.isArray(parsed.rows) && parsed.rows.length > 0) {
          if (!parsed.createdAt) {
            parsed.createdAt = '02.11.2026 10:14';
          }
          return parsed;
        }
      } catch (e) {
        console.error('Failed to parse saved pattern', e);
      }
    }
    return patternLibrary[0];
  });

  const [history, setHistory] = useState<PatternRow[][]>([currentPattern.rows]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const [modalMode, setModalMode] = useState<'export' | 'import' | null>(null);
  const [isSafetyModalOpen, setIsSafetyModalOpen] = useState<boolean>(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState<boolean>(false);
  const [shareLoadedNotice, setShareLoadedNotice] = useState<string | null>(null);
  const [guardNotice, setGuardNotice] = useState<string | null>(null);

  const [fabricWidthCm, setFabricWidthCm] = useState<number>(() => {
    const saved = localStorage.getItem('warpknitt_fabric_width_cm');
    if (saved) {
      const val = parseFloat(saved);
      if (!isNaN(val) && val > 0) return Math.round(val * 10) / 10;
    }
    return 410;
  });

  useEffect(() => {
    try {
      localStorage.setItem('warpknitt_fabric_width_cm', fabricWidthCm.toString());
    } catch {
      // Ignore
    }
  }, [fabricWidthCm]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem('warpknitt_current_pattern', JSON.stringify(currentPattern));
      } catch {
        // Ignore
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [currentPattern]);

  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem('warpknitt_custom_patterns', JSON.stringify(customPatterns));
      } catch {
        // Ignore
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [customPatterns]);

  const hasCheckedSeedRef = useRef(false);
  const handledShareIdRef = useRef<string | null>(null);
  const didMountTabRef = useRef(false);
  const currentPatternRef = useRef(currentPattern);
  currentPatternRef.current = currentPattern;

  const isAdmin = useMemo(() => isProfileAdmin(userProfile), [userProfile]);
  const isMemberActive = useMemo(() => isProfileCadActive(userProfile), [userProfile]);
  const isDemoActive = useMemo(
    () => !isMemberActive && Boolean(demoSession) && demoRemainingMs > 0 && !demoExpired,
    [isMemberActive, demoSession, demoRemainingMs, demoExpired]
  );
  const canAccessCad = isMemberActive || isDemoActive;
  const canUse3D = isAdmin || isDemoActive || Boolean(userProfile?.permissions?.canUse3D);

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

  // Subscribe to public pricing catalog
  useEffect(() => {
    return subscribeToPricingCatalog(setPricingCatalog);
  }, []);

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

  // Check existing demo session on boot
  useEffect(() => {
    getExistingDemoSession()
      .then(({ session, serverNowMs }) => {
        setClockOffsetMs(serverNowMs - Date.now());
        if (session) {
          setDemoSession(session);
          const rem = Math.max(0, session.expiresAtMs - serverNowMs);
          setDemoRemainingMs(rem);
          setDemoExpired(rem <= 0);
        }
      })
      .catch(() => {});
  }, []);

  // Live 1-second ticker for 15-minute demo countdown
  useEffect(() => {
    if (!demoSession || isMemberActive) return;
    const tick = () => {
      const authNow = Date.now() + clockOffsetMs;
      const rem = Math.max(0, demoSession.expiresAtMs - authNow);
      setDemoRemainingMs(rem);
      if (rem <= 0 && !demoExpired) {
        setDemoExpired(true);
        setInCadWorkspace(false);
        setPortalView('pricing');
        setAuthNotice(
          '15 dakikalık ücretsiz demo süreniz sona erdi. Kaldığınız yerden devam etmek için bir üyelik paketi seçin veya üye girişi yapın.'
        );
        logActivityEvent({
          type: 'demo_expired',
          actionTitle: '15 Dk Demo Süresi Doldu',
          details: `Demo oturumu tamamlandı (${demoSession.clientId})`,
          tabName: 'Demo',
          updatePresence: false,
        }).catch(() => {});
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [demoSession, clockOffsetMs, isMemberActive, demoExpired]);

  const handleStartDemo = useCallback(async () => {
    if (isMemberActive) {
      setInCadWorkspace(true);
      return;
    }
    const gpu = detectGpuCapability();
    const { session, serverNowMs, isExpired } = await startOrResumeDemoSession(gpu.rendererName);
    setClockOffsetMs(serverNowMs - Date.now());
    setDemoSession(session);
    const rem = Math.max(0, session.expiresAtMs - serverNowMs);
    setDemoRemainingMs(rem);
    setDemoExpired(isExpired || rem <= 0);

    if (isExpired || rem <= 0) {
      setAuthNotice(
        'Bu cihazda 15 dakikalık ücretsiz demo hakkı daha önce tamamlandı. Devam etmek için hesap açabilir veya paket seçebilirsiniz.'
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
      details: `GPU: ${gpu.rendererName} · Kalan: ${formatCountdown(rem)}`,
      tabName: 'Simülasyon',
      updatePresence: true,
    }).catch(() => {});
  }, [isMemberActive]);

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

  // Real-time synchronization of preserved cloud patterns (reads work in both Member & Demo mode!)
  useEffect(() => {
    if (!inCadWorkspace || !canAccessCad) return;
    setIsSyncing(true);

    const unsub = subscribeToCloudPatterns((cloudPatterns, syncedDeletedIds) => {
      setIsSyncing(false);
      setDeletedPatternIds(syncedDeletedIds);
      setCustomPatterns(cloudPatterns);
      if (!hasCheckedSeedRef.current && isMemberActive) {
        hasCheckedSeedRef.current = true;
        if (cloudPatterns.length === 0 && syncedDeletedIds.length === 0) {
          seedDefaultPatternsIfNeeded(patternLibrary).catch(() => {});
        }
      }
    });

    return () => {
      unsub();
    };
  }, [inCadWorkspace, canAccessCad, isMemberActive]);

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
      const safePat = normalizePatternData(pattern) || patternLibrary[0];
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
    []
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

  const handleOpenSaveModal = () => {
    if (isDemoActive || !userProfile?.permissions?.canSavePatterns) {
      showGuardToast(
        isDemoActive
          ? '15 dakikalık demo modunda bulut kütüphanesine kayıt kapalıdır. Tam erişim için üyelik paketlerini inceleyin.'
          : 'Hesabınızda bulut desen kaydetme yetkisi bulunmuyor.'
      );
      return;
    }
    setIsSaveModalOpen(true);
  };

  const handleSavePatternToLibrary = (newPattern: PatternData) => {
    if (isDemoActive || !userProfile?.permissions?.canSavePatterns) {
      showGuardToast('Bulut desen kaydetme yetkiniz bulunmuyor.');
      return;
    }
    const isUpdate = allPatterns.some((p) => p.id === newPattern.id);
    setCurrentPattern(newPattern);
    setDeletedPatternIds((prev) => prev.filter((id) => id !== newPattern.id));
    setCustomPatterns((prev) =>
      sortPatternsBySaveTime([newPattern, ...prev.filter((p) => p.id !== newPattern.id)])
    );
    setIsSyncing(true);
    savePatternToCloud(newPattern)
      .catch((err) => console.error('Cloud save error:', err))
      .finally(() => setIsSyncing(false));

    const repeatCols = (newPattern.safety?.maxAllowedNeedleNumber ?? 15) + 1;
    logActivityEvent({
      type: 'pattern_saved',
      actionTitle: isUpdate ? 'Desen Güncellendi' : 'Yeni Desen Kaydedildi',
      details: `Kategori: ${newPattern.category || 'Genel'} · ${newPattern.rows.length} kurs · ${repeatCols}İ rapor`,
      patternId: newPattern.id,
      patternTitle: newPattern.title,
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
        const nextPat = normalizePatternData(remaining[0]) || remaining[0];
        setCurrentPattern(nextPat);
        setHistory([nextPat.rows]);
        setHistoryIndex(0);
      }
    }

    deletePatternFromCloud(id).catch((err) => {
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

  const demoCountdownLabel = isDemoActive ? formatCountdown(demoRemainingMs) : undefined;

  if (!siteGateChecked || !authReady) {
    return (
      <div className="min-h-screen bg-[#070A12] text-slate-400 flex items-center justify-center font-sans text-xs">
        <div className="flex items-center gap-2.5 bg-[#0F172A] border border-slate-800 px-4 py-2.5 rounded-lg">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-700 border-t-sky-500 animate-spin" />
          <span>WARPKNITT CAD başlatılıyor...</span>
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
      <div className="min-h-screen bg-[#070A12] text-slate-100 flex flex-col font-sans selection:bg-sky-600 selection:text-white">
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
    <div className="min-h-screen bg-[#070A12] text-slate-100 flex flex-col font-sans selection:bg-sky-600 selection:text-white">
      {shareLoadedNotice && (
        <div className="bg-emerald-950/95 border border-emerald-700 text-emerald-100 px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 fixed top-14 left-1/2 transform -translate-x-1/2 z-50 shadow-2xl">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{shareLoadedNotice}</span>
        </div>
      )}

      {guardNotice && (
        <div className="bg-amber-950/95 border border-amber-700 text-amber-100 px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 fixed top-14 left-1/2 transform -translate-x-1/2 z-50 shadow-2xl">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{guardNotice}</span>
        </div>
      )}

      <Navbar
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
        onOpenSaveToLibrary={handleOpenSaveModal}
        onToggleFullscreen={toggleAppFullscreen}
        isFullscreen={isFullscreen}
        fabricWidthCm={fabricWidthCm}
        onChangeFabricWidth={handleChangeFabricWidth}
        isSyncing={isSyncing}
        onLogout={handleManualLogout}
        isAdmin={isAdmin}
        isDemoMode={isDemoActive}
        demoRemainingLabel={demoCountdownLabel}
        userProfile={userProfile}
        onOpenPortal={(view) => {
          setPortalView(view);
          setInCadWorkspace(false);
        }}
      />

      <main className="flex-1 pb-20 sm:pb-3">
        <Suspense fallback={<TabLoadingFallback />}>
          {activeTab === 'machine' && (
            <MachineSettingsTab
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
              onNavigateToLogs={() => {
                if (isAdmin) setActiveTab('admin');
              }}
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
              onSelectPattern={handleSelectPattern}
              onSaveCurrentToLibrary={handleOpenSaveModal}
              onDeletePattern={handleDeleteCustomPattern}
            />
          )}

          {activeTab === 'analysis' && (
            <AnalysisTab
              pattern={currentPattern}
              fabricWidthCm={fabricWidthCm}
              onChangeMachine={handleUpdateMachine}
              onOpenSafetySettings={() => setIsSafetyModalOpen(true)}
            />
          )}

          {activeTab === 'table' && (
            <PatternTableTab
              pattern={currentPattern}
              fabricWidthCm={fabricWidthCm}
              onUpdateTableExtras={handleUpdateTableExtras}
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
              onSelectPatternById={(patId) => {
                const found = allPatterns.find((p) => p.id === patId);
                if (found) handleSelectPattern(found);
              }}
              onForceLogoutAll={handleForceLogoutAll}
            />
          )}
        </Suspense>
      </main>

      <Suspense fallback={null}>
        {modalMode !== null && (
          <ExportImportModal
            isOpen={modalMode !== null}
            onClose={() => setModalMode(null)}
            mode={modalMode || 'export'}
            currentPattern={currentPattern}
            onImportPattern={(pat) => {
              const safePat = normalizePatternData(pat) || patternLibrary[0];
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
            currentPattern={currentPattern}
            allPatterns={allPatterns}
            onSavePattern={handleSavePatternToLibrary}
          />
        )}
      </Suspense>
    </div>
  );
}
