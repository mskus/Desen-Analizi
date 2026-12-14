import React, { useState, useEffect, Suspense, lazy, useRef, useMemo, useCallback } from 'react';
import { ActiveTab, PatternData, PatternRow, GuideBarConfig, GuideBarId, MachineProfile, SafetyConfig, RackTensionRow, PatternTableExtrasData } from './types';
import { patternLibrary, defaultSafetyConfig } from './data/patternLibrary';
import { Navbar } from './components/Navbar';
import { SimulationTab } from './components/SimulationTab';
import {
  savePatternToCloud,
  deletePatternFromCloud,
  subscribeToCloudPatterns,
  getClientAuthorId,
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
  sendPresencePing,
} from './services/loggingService';
import {
  MIN_SITE_AUTH_EPOCH,
  subscribeToSiteSecurityEpoch,
  enforceEpochCleanupIfNeeded,
  isSessionValidForEpoch,
  saveAuthenticatedSession,
  clearAuthenticatedSession,
  clearBrowserCacheAndCookiesPreservingData,
  triggerGlobalForceLogout,
} from './services/siteAuthService';
import { SiteLoginScreen } from './components/SiteLoginScreen';
import { Check } from 'lucide-react';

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
      <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-700 border-t-blue-500 animate-spin" />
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
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    try {
      const saved = localStorage.getItem('warpknitt_active_tab');
      if (saved && ['simulation', 'editor', 'machine', 'library', 'analysis', 'table', 'logs'].includes(saved)) {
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
      // Ignore quota/private mode errors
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

  const [fabricWidthCm, setFabricWidthCm] = useState<number>(() => {
    const saved = localStorage.getItem('warpknitt_fabric_width_cm');
    if (saved) {
      const val = parseFloat(saved);
      if (!isNaN(val) && val > 0) return Math.round(val * 10) / 10;
    }
    return 410; // Default: 410 cm
  });

  useEffect(() => {
    try {
      localStorage.setItem('warpknitt_fabric_width_cm', fabricWidthCm.toString());
    } catch {
      // Ignore storage errors
    }
  }, [fabricWidthCm]);

  // Debounced persistence prevents synchronous JSON.stringify lag during rapid edits
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem('warpknitt_current_pattern', JSON.stringify(currentPattern));
      } catch {
        // Ignore quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [currentPattern]);

  const [currentAuthorId] = useState<string>(() => getClientAuthorId());
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem('warpknitt_custom_patterns', JSON.stringify(customPatterns));
      } catch {
        // Ignore quota errors
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [customPatterns]);

  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [isSiteAuthenticated, setIsSiteAuthenticated] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const requiredAuthEpochRef = useRef<number>(MIN_SITE_AUTH_EPOCH);
  const isSiteAuthRef = useRef<boolean>(false);
  isSiteAuthRef.current = isSiteAuthenticated;

  const hasCheckedSeedRef = useRef(false);
  const handledShareIdRef = useRef<string | null>(null);
  const didMountTabRef = useRef(false);
  const currentPatternRef = useRef(currentPattern);
  currentPatternRef.current = currentPattern;
  const loginScreenEnteredAtRef = useRef<number>(Date.now());
  const loginFailedCountRef = useRef<number>(0);
  const loginScreenLoggedRef = useRef<boolean>(false);

  // Real-time global security epoch check: kicks out stale sessions and cleans cookies/cache while preserving all patterns & settings
  useEffect(() => {
    let active = true;
    const unsubEpoch = subscribeToSiteSecurityEpoch(async (cfg) => {
      if (!active) return;
      requiredAuthEpochRef.current = cfg.authEpoch;

      const didCleanup = await enforceEpochCleanupIfNeeded(cfg.authEpoch);
      const valid = await isSessionValidForEpoch(cfg.authEpoch);
      if (!active) return;

      if (!valid) {
        if (isSiteAuthRef.current) {
          await removeCurrentPresenceDoc();
          await clearBrowserCacheAndCookiesPreservingData();
          if (!active) return;
          setIsSiteAuthenticated(false);
          setAuthNotice(
            cfg.reason ||
              'Tüm oturumlar kapatıldı ve önbellek temizlendi. Lütfen şifre ile tekrar giriş yapın.'
          );
        } else if (didCleanup) {
          setIsSiteAuthenticated(false);
          setAuthNotice(
            'Tarayıcı önbelleği ve çerezler temizlendi. Devam etmek için erişim şifresiyle giriş yapın.'
          );
        } else {
          setIsSiteAuthenticated(false);
        }
      } else {
        setIsSiteAuthenticated(true);
      }
      setAuthChecked(true);
    });

    return () => {
      active = false;
      unsubEpoch();
    };
  }, []);

  // Track anyone landing on the initial password screen + mark leaving without logging in as a WARNING
  useEffect(() => {
    if (!authChecked || isSiteAuthenticated) {
      loginScreenLoggedRef.current = false;
      return;
    }

    loginScreenEnteredAtRef.current = Date.now();
    loginFailedCountRef.current = 0;
    resetLoginAbandonGuard();

    if (!loginScreenLoggedRef.current) {
      loginScreenLoggedRef.current = true;
      logLoginScreenViewed().catch(() => {});
    }

    const heartbeat = window.setInterval(() => {
      sendPresencePing(false);
    }, 25000);

    const handleAbandon = () => {
      if (isSiteAuthRef.current) return;
      logLoginScreenAbandoned({
        failedAttempts: loginFailedCountRef.current,
        enteredAtMs: loginScreenEnteredAtRef.current,
      });
    };

    window.addEventListener('beforeunload', handleAbandon);
    window.addEventListener('pagehide', handleAbandon);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('beforeunload', handleAbandon);
      window.removeEventListener('pagehide', handleAbandon);
    };
  }, [authChecked, isSiteAuthenticated]);

  const handleSiteAuthenticated = useCallback(async () => {
    resetLoginAbandonGuard();
    loginScreenLoggedRef.current = false;
    const failedBeforeSuccess = loginFailedCountRef.current;
    loginFailedCountRef.current = 0;

    await saveAuthenticatedSession(requiredAuthEpochRef.current);
    setAuthNotice(null);
    setIsSiteAuthenticated(true);
    const tabLabel = TAB_LABELS[activeTab] || 'Simülasyon';
    const pat = currentPatternRef.current;
    logActivityEvent({
      type: 'login_success',
      actionTitle: 'Şifreli Giriş Başarılı',
      details:
        failedBeforeSuccess > 0
          ? `Erişim şifresi doğrulandı (${failedBeforeSuccess} hatalı deneme sonrası) · ${tabLabel}`
          : `Erişim şifresi doğrulandı · ${tabLabel}`,
      severity: 'info',
      isWarning: false,
      tabName: tabLabel,
      patternId: pat?.id,
      patternTitle: pat?.title,
    }).catch(() => {});
  }, [activeTab]);

  const handleFailedSiteLogin = useCallback((failedCount: number, isLocked: boolean) => {
    loginFailedCountRef.current = failedCount;
    logActivityEvent({
      type: 'login_failed',
      actionTitle: isLocked
        ? 'UYARI: Çoklu Hatalı Şifre (Kilitlendi)'
        : 'UYARI: Hatalı Şifre Denemesi',
      details: isLocked
        ? `UYARI: İlk şifre ekranında ${failedCount}. hatalı deneme yapıldı — güvenlik kilidi (30 sn) devreye girdi`
        : `UYARI: İlk şifre ekranında ${failedCount}. hatalı şifre denemesi yapıldı`,
      severity: isLocked ? 'danger' : 'warning',
      isWarning: true,
      tabName: 'Şifre Ekranı',
      updatePresence: true,
    }).catch(() => {});
  }, []);

  const handleManualLogout = useCallback(async () => {
    const tabLabel = TAB_LABELS[activeTab] || 'Simülasyon';
    await logActivityEvent({
      type: 'manual_logout',
      actionTitle: 'Oturum Kapatıldı',
      details: `Kullanıcı güvenli çıkış yaptı (${tabLabel})`,
      tabName: tabLabel,
      updatePresence: false,
    }).catch(() => {});
    await removeCurrentPresenceDoc();
    clearAuthenticatedSession();
    setIsSiteAuthenticated(false);
    setAuthNotice('Güvenli çıkış yapıldı. Tekrar girmek için şifreyi girin.');
  }, [activeTab]);

  const handleForceLogoutAll = useCallback(async () => {
    await logActivityEvent({
      type: 'forced_logout',
      actionTitle: 'Herkes Siteden Çıkarıldı',
      details: 'Yönetici tüm cihazların oturumunu kapattı ve önbellek/çerez temizliği başlattı (desen ve ayarlar korundu)',
      tabName: 'Loglar',
      updatePresence: false,
    }).catch(() => {});
    await triggerGlobalForceLogout(
      'Tüm cihazların oturumu kapatıldı ve önbellek/çerezler temizlendi. Devam etmek için şifre ile giriş yapın.'
    );
    await clearBrowserCacheAndCookiesPreservingData();
    setIsSiteAuthenticated(false);
    setAuthNotice(
      'Tüm cihazlardan çıkış yaptırıldı ve önbellek/çerezler temizlendi. Şifre ile tekrar giriş yapabilirsiniz.'
    );
  }, []);

  // Log site visit & start presence heartbeat ONLY when authenticated
  useEffect(() => {
    if (!isSiteAuthenticated) return;

    const initialTabLabel = TAB_LABELS[activeTab] || 'Simülasyon';
    const initialPat = currentPatternRef.current;
    updatePresenceContext({
      currentTab: initialTabLabel,
      currentPatternId: initialPat?.id,
      currentPatternTitle: initialPat?.title,
      lastAction: 'Siteye giriş yaptı',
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
  }, [isSiteAuthenticated]);

  // Track live tab navigation in presence + activity logs ONLY when authenticated
  useEffect(() => {
    if (!isSiteAuthenticated) return;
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
  }, [activeTab, isSiteAuthenticated]);

  // Real-time synchronization of universal shared community patterns ONLY when authenticated
  useEffect(() => {
    if (!isSiteAuthenticated) return;
    setIsSyncing(true);

    const unsub = subscribeToCloudPatterns((cloudPatterns, syncedDeletedIds) => {
      setIsSyncing(false);
      setDeletedPatternIds(syncedDeletedIds);
      setCustomPatterns(cloudPatterns);
      if (!hasCheckedSeedRef.current) {
        hasCheckedSeedRef.current = true;
        if (cloudPatterns.length === 0 && syncedDeletedIds.length === 0) {
          seedDefaultPatternsIfNeeded(patternLibrary).catch(() => {});
        }
      }
    });

    return () => {
      unsub();
    };
  }, [isSiteAuthenticated]);

  // Memoized merged pattern list: cloud patterns + non-deleted defaults, newest save first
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

  // Handle URL share parameters (?patId=xxx&stoken=yyy) once per patId (only after site login)
  useEffect(() => {
    if (!isSiteAuthenticated) return;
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
  }, [allPatterns, applySelectedPattern, isSiteAuthenticated]);

  const handleSelectPattern = useCallback(
    (pattern: PatternData) => applySelectedPattern(pattern, true, true),
    [applySelectedPattern]
  );

  const handleSavePatternToLibrary = (newPattern: PatternData) => {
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
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#070A12] text-slate-400 flex items-center justify-center font-sans text-xs">
        <div className="flex items-center gap-2.5 bg-[#111827] border border-slate-800 px-4 py-2.5 rounded-lg">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-700 border-t-blue-500 animate-spin" />
          <span>Oturum kontrol ediliyor...</span>
        </div>
      </div>
    );
  }

  if (!isSiteAuthenticated) {
    return (
      <SiteLoginScreen
        onAuthenticated={handleSiteAuthenticated}
        onFailedAttempt={handleFailedSiteLogin}
        noticeMessage={authNotice}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#070A12] text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* Share Link Loaded Toast Banner */}
      {shareLoadedNotice && (
        <div className="bg-emerald-950/95 border border-emerald-700 text-emerald-100 px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 fixed top-14 left-1/2 transform -translate-x-1/2 z-50 shadow-2xl">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{shareLoadedNotice}</span>
        </div>
      )}

      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        currentPattern={currentPattern}
        allPatterns={allPatterns}
        onSelectPattern={(pat) => applySelectedPattern(pat, false, true)}
        onOpenExport={() => setModalMode('export')}
        onOpenImport={() => setModalMode('import')}
        onOpenSafetySettings={() => setIsSafetyModalOpen(true)}
        onOpenSaveToLibrary={() => setIsSaveModalOpen(true)}
        onToggleFullscreen={toggleAppFullscreen}
        isFullscreen={isFullscreen}
        fabricWidthCm={fabricWidthCm}
        onChangeFabricWidth={handleChangeFabricWidth}
        isSyncing={isSyncing}
        onLogout={handleManualLogout}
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
              onNavigateToLogs={() => setActiveTab('logs')}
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
            <SimulationTab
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
            />
          )}

          {activeTab === 'library' && (
            <LibraryTab
              currentPatternId={currentPattern.id}
              allPatterns={allPatterns}
              onSelectPattern={handleSelectPattern}
              onSaveCurrentToLibrary={() => setIsSaveModalOpen(true)}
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

          {activeTab === 'logs' && (
            <AccessLogsTab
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
              setActiveTab('logs');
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
