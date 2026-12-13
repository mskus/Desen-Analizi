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
import { logSiteVisit, logSiteExit, trackSharedLinkOpened, startPresencePing } from './services/loggingService';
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

  const hasCheckedSeedRef = useRef(false);
  const handledShareIdRef = useRef<string | null>(null);

  // Log site visit after initial render & start presence heartbeat on boot
  useEffect(() => {
    const visitTimer = setTimeout(() => {
      logSiteVisit().catch(() => {});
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
  }, []);

  // Real-time synchronization of universal shared community patterns
  useEffect(() => {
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
  }, []);

  // Memoized merged pattern list: cloud patterns + non-deleted defaults, newest save first
  const allPatterns = useMemo(() => {
    const deletedIdSet = new Set(deletedPatternIds);
    const cloudIds = new Set(customPatterns.map((p) => p.id));
    const missingDefaults = patternLibrary.filter(
      (p) => !cloudIds.has(p.id) && !deletedIdSet.has(p.id)
    );
    return sortPatternsBySaveTime([...customPatterns, ...missingDefaults]);
  }, [customPatterns, deletedPatternIds]);

  const applySelectedPattern = useCallback((pattern: PatternData, switchToSimulation: boolean) => {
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
  }, []);

  // Handle URL share parameters (?patId=xxx&stoken=yyy) once per patId
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const patId = urlParams.get('patId');
    const stoken = urlParams.get('stoken');

    if (!patId || handledShareIdRef.current === patId) return;

    const found = allPatterns.find((p) => p.id === patId);
    if (found) {
      handledShareIdRef.current = patId;
      applySelectedPattern(found, true);
      setShareLoadedNotice(`Paylaşılan desen yüklendi: ${found.title}`);
      const t = window.setTimeout(() => setShareLoadedNotice(null), 3800);
      if (stoken) {
        trackSharedLinkOpened(stoken, patId, found.title).catch((err) =>
          console.error('Track share opened error:', err)
        );
      }
      return () => window.clearTimeout(t);
    }
  }, [allPatterns, applySelectedPattern]);

  const handleSelectPattern = useCallback(
    (pattern: PatternData) => applySelectedPattern(pattern, true),
    [applySelectedPattern]
  );

  const handleSavePatternToLibrary = (newPattern: PatternData) => {
    setCurrentPattern(newPattern);
    setDeletedPatternIds((prev) => prev.filter((id) => id !== newPattern.id));
    setCustomPatterns((prev) =>
      sortPatternsBySaveTime([newPattern, ...prev.filter((p) => p.id !== newPattern.id)])
    );
    setIsSyncing(true);
    savePatternToCloud(newPattern)
      .catch((err) => console.error('Cloud save error:', err))
      .finally(() => setIsSyncing(false));
  };

  const handleDeleteCustomPattern = (id: string) => {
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
        onSelectPattern={(pat) => applySelectedPattern(pat, false)}
        onOpenExport={() => setModalMode('export')}
        onOpenImport={() => setModalMode('import')}
        onOpenSafetySettings={() => setIsSafetyModalOpen(true)}
        onOpenSaveToLibrary={() => setIsSaveModalOpen(true)}
        onToggleFullscreen={toggleAppFullscreen}
        isFullscreen={isFullscreen}
        fabricWidthCm={fabricWidthCm}
        onChangeFabricWidth={handleChangeFabricWidth}
        isSyncing={isSyncing}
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
