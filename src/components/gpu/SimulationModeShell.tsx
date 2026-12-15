import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveTab,
  Fabric3DCameraPreset,
  GuideBarConfig,
  GuideBarId,
  Kinematics3DCameraPreset,
  MachineProfile,
  PatternData,
  PatternRow,
  SafetyConfig,
  SimulationEngineMode,
  SimulationWorkspacePrefs,
} from '../../types';
import { SimulationTab } from '../SimulationTab';
import { GUIDE_BAR_IDS, getPatternNeedleSpan } from './gpuUtils';
import { calculateGuideBarMetrics } from '../../utils/fabricCalculator';
import type { Gpu2DViewerActions } from './Gpu2DFabricViewport';
import type { Fabric3DViewerActions } from './Fabric3DViewer';
import type { Kinematics3DViewerActions, KinematicsTelemetry } from './NeedleKinematics3DViewer';
import {
  Cpu,
  Box,
  Cog,
  Lock,
  ArrowRight,
  Eye,
  LayoutTemplate,
  ArrowRightLeft,
  ArrowUpDown,
  Activity,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  PanelLeftClose,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Sun,
  Moon,
  RefreshCw,
} from 'lucide-react';

const Gpu2DFabricViewport = lazy(() =>
  import('./Gpu2DFabricViewport').then((m) => ({ default: m.Gpu2DFabricViewport }))
);
const Fabric3DViewer = lazy(() =>
  import('./Fabric3DViewer').then((m) => ({ default: m.Fabric3DViewer }))
);
const NeedleKinematics3DViewer = lazy(() =>
  import('./NeedleKinematics3DViewer').then((m) => ({ default: m.NeedleKinematics3DViewer }))
);

interface SimulationModeShellProps {
  pattern: PatternData;
  onChangeGuideBar: (id: GuideBarId, updated: GuideBarConfig) => void;
  onChangeRows: (newRows: PatternRow[]) => void;
  onChangeSafety?: (updatedSafety: SafetyConfig) => void;
  onChangeMachine?: (updatedMachine: MachineProfile) => void;
  onOpenSafetySettings?: () => void;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  fabricWidthCm: number;
  onChangeFabricWidth: (widthCm: number) => void;
  canUse3D: boolean;
  maxActiveGuideBars?: number;
  onOpenPricing?: () => void;
  simPrefs: SimulationWorkspacePrefs;
  onChangeSimPrefs: (partial: Partial<SimulationWorkspacePrefs>) => void;
  userEmail?: string;
}

const GpuLoader = () => (
  <div className="w-full h-[calc(100vh-14px)] min-h-[460px] bg-transparent flex items-center justify-center text-xs text-[#A7B7CC]">
    <div className="flex items-center gap-2.5 bg-[#1D2432] border border-[#324056] px-4 py-2.5 rounded-xl">
      <span className="w-3.5 h-3.5 rounded-full border-2 border-[#324056] border-t-[#98C1D9] animate-spin" />
      <span>Simülasyon sahnesi hazırlanıyor...</span>
    </div>
  </div>
);

const SCALE_PRESETS = [1, 2, 3, 4] as const;

export const SimulationModeShell: React.FC<SimulationModeShellProps> = ({
  pattern,
  onChangeGuideBar,
  onChangeRows,
  onChangeSafety,
  onChangeMachine,
  onOpenSafetySettings,
  activeTab,
  setActiveTab,
  onToggleFullscreen,
  isFullscreen,
  fabricWidthCm,
  onChangeFabricWidth,
  canUse3D,
  maxActiveGuideBars = 6,
  onOpenPricing,
  simPrefs,
  onChangeSimPrefs,
  userEmail,
}) => {
  const [fps, setFps] = useState<number>(60);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const customCanvasGetterRef = useRef<(() => HTMLCanvasElement | null) | null>(null);
  const gpu2dActionsRef = useRef<Gpu2DViewerActions | null>(null);
  const fabric3dActionsRef = useRef<Fabric3DViewerActions | null>(null);
  const kinematics3dActionsRef = useRef<Kinematics3DViewerActions | null>(null);

  const [kinematicsTelemetry, setKinematicsTelemetry] = useState<KinematicsTelemetry>({
    currentCourse: 0,
    totalCourses: Math.max(1, pattern.rows.length),
    phaseLabel: '1. İğne Yükselişi & Eski İlmek Açılması',
    warnings: [],
  });

  const registerCanvasCapture = (getter: (() => HTMLCanvasElement | null) | null) => {
    customCanvasGetterRef.current = getter;
  };

  // Real-time lightweight FPS measurement via requestAnimationFrame
  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      frames += 1;
      const elapsed = now - lastTime;
      if (elapsed >= 500) {
        const measured = Math.round((frames * 1000) / elapsed);
        setFps(measured);
        frames = 0;
        lastTime = now;
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const engineMode: SimulationEngineMode = simPrefs.engineMode || 'standard_2d';
  const visibleBars = simPrefs.visibleBars;
  const repeatX = Math.max(1, Math.min(4, simPrefs.repeatX || 1));
  const repeatY = Math.max(1, Math.min(4, simPrefs.repeatY || 2));
  const playbackSpeed = simPrefs.playbackSpeed || 1;
  const yarnThicknessScale = Math.max(
    0.2,
    Math.min(1.8, simPrefs.yarnThicknessScale ?? simPrefs.fabric3dThickness ?? 0.55)
  );

  const totalBaseCourses = Math.max(1, pattern.rows.length);
  const [isCoursePlaying, setIsCoursePlaying] = useState(false);

  const clampedCourseLimit = useMemo(() => {
    if (simPrefs.playbackCourseStep === null || simPrefs.playbackCourseStep === undefined) {
      return null;
    }
    if (simPrefs.playbackCourseStep >= totalBaseCourses) return null;
    return Math.max(1, Math.min(totalBaseCourses, Math.round(simPrefs.playbackCourseStep)));
  }, [simPrefs.playbackCourseStep, totalBaseCourses]);

  const effectivePattern = useMemo(() => {
    if (clampedCourseLimit === null) return pattern;
    return {
      ...pattern,
      rows: pattern.rows.slice(0, clampedCourseLimit),
    };
  }, [pattern, clampedCourseLimit]);

  const effectiveRepeatY = clampedCourseLimit !== null ? 1 : repeatY;

  useEffect(() => {
    if (!isCoursePlaying || engineMode === 'kinematics_3d') return;
    const stepMs = Math.max(180, Math.round(650 / Math.max(0.25, playbackSpeed)));
    const timer = window.setInterval(() => {
      const current =
        simPrefs.playbackCourseStep === null || simPrefs.playbackCourseStep === undefined
          ? 0
          : Math.max(0, Math.min(totalBaseCourses, Math.round(simPrefs.playbackCourseStep)));
      const next = current >= totalBaseCourses ? 1 : current + 1;
      onChangeSimPrefs({ playbackCourseStep: next });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [
    isCoursePlaying,
    engineMode,
    playbackSpeed,
    simPrefs.playbackCourseStep,
    totalBaseCourses,
    onChangeSimPrefs,
  ]);

  const handleRewindCourses = () => {
    setIsCoursePlaying(false);
    onChangeSimPrefs({ playbackCourseStep: 1 });
  };

  const handleStepBackCourse = () => {
    setIsCoursePlaying(false);
    const current = clampedCourseLimit ?? totalBaseCourses;
    onChangeSimPrefs({ playbackCourseStep: Math.max(1, current - 1) });
  };

  const handleToggleCoursePlay = () => {
    const nextPlaying = !isCoursePlaying;
    setIsCoursePlaying(nextPlaying);
    if (
      nextPlaying &&
      (simPrefs.playbackCourseStep === null ||
        simPrefs.playbackCourseStep === undefined ||
        simPrefs.playbackCourseStep >= totalBaseCourses)
    ) {
      onChangeSimPrefs({ playbackCourseStep: 1 });
    }
  };

  const handleStepForwardCourse = () => {
    setIsCoursePlaying(false);
    const current = clampedCourseLimit ?? 0;
    const next = Math.min(totalBaseCourses, current + 1);
    onChangeSimPrefs({ playbackCourseStep: next });
  };

  const handleShowAllCourses = () => {
    setIsCoursePlaying(false);
    onChangeSimPrefs({ playbackCourseStep: null });
  };

  useEffect(() => {
    if (engineMode === 'standard_2d') {
      customCanvasGetterRef.current = null;
    }
  }, [engineMode]);

  const activeGuideBarIds = useMemo(
    () => GUIDE_BAR_IDS.filter((gbId) => Boolean(pattern.guideBars?.[gbId]?.active)),
    [pattern.guideBars]
  );

  // Ensure activeThreadingBar always points to an active bar when available
  const selectedEditingBar: GuideBarId = useMemo(() => {
    if (
      simPrefs.activeThreadingBar &&
      pattern.guideBars?.[simPrefs.activeThreadingBar]?.active
    ) {
      return simPrefs.activeThreadingBar;
    }
    return activeGuideBarIds[0] || 'GB1';
  }, [simPrefs.activeThreadingBar, pattern.guideBars, activeGuideBarIds]);

  const needleSpan = useMemo(() => getPatternNeedleSpan(pattern), [pattern]);

  // Exact total wire count (toplam tel sayısı) per active guide bar across the full fabric width
  const guideBarWireMetrics = useMemo(() => {
    const map: Partial<Record<GuideBarId, ReturnType<typeof calculateGuideBarMetrics>>> = {};
    activeGuideBarIds.forEach((gbId) => {
      const cfg = pattern.guideBars?.[gbId];
      if (cfg) {
        map[gbId] = calculateGuideBarMetrics(
          gbId,
          cfg,
          pattern.rows,
          pattern.machine,
          pattern.safety,
          fabricWidthCm
        );
      }
    });
    return map;
  }, [activeGuideBarIds, pattern.guideBars, pattern.rows, pattern.machine, pattern.safety, fabricWidthCm]);

  const totalVisibleWires = useMemo(() => {
    return activeGuideBarIds.reduce((sum, gbId) => {
      if (visibleBars[gbId] === false) return sum;
      return sum + (guideBarWireMetrics[gbId]?.requiredYarnCount || 0);
    }, 0);
  }, [activeGuideBarIds, visibleBars, guideBarWireMetrics]);

  const selectEngineView = (mode: SimulationEngineMode) => {
    if (mode === 'kinematics_3d') setIsCoursePlaying(false);
    onChangeSimPrefs({
      engineMode: mode,
      displayMode: 'fabric',
    });
  };

  // Single click: select guide bar for threading editing
  const handleSelectGuideBar = (gbId: GuideBarId) => {
    onChangeSimPrefs({
      activeThreadingBar: gbId,
      isolateActiveBar: false,
      isolatedBar: null,
    });
  };

  // Double click: toggle guide bar passive/hidden vs active/visible in simulation
  const handleToggleGuideBarPassive = (gbId: GuideBarId) => {
    const isCurrentlyVisible = visibleBars[gbId] !== false;
    onChangeSimPrefs({
      isolatedBar: null,
      isolateActiveBar: false,
      visibleBars: {
        ...visibleBars,
        [gbId]: !isCurrentlyVisible,
      },
    });
  };

  const isLocked = (engineMode === 'fabric_3d' || engineMode === 'kinematics_3d') && !canUse3D;

  const fpsColorClass =
    fps >= 50 ? 'text-emerald-300' : fps >= 30 ? 'text-amber-300' : 'text-rose-300';

  const customViewportLabel =
    engineMode === 'gpu_2d'
      ? 'Ortografik 2D Simülasyon'
      : engineMode === 'fabric_3d'
      ? '3D Kumaş Simülasyonu'
      : engineMode === 'kinematics_3d'
      ? '3D Tarak & İğne Simülasyonu'
      : undefined;

  const customViewportSuffix =
    engineMode === 'gpu_2d'
      ? 'Vektor2D'
      : engineMode === 'fabric_3d'
      ? '3DKumas'
      : engineMode === 'kinematics_3d'
      ? '3DTarak'
      : undefined;

  const customViewport =
    engineMode === 'standard_2d' ? undefined : isLocked ? (
      <div className="w-full h-[calc(100vh-14px)] min-h-[460px] bg-transparent flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-[#293241] border border-amber-500/50 flex items-center justify-center text-amber-300">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1.5 max-w-md">
          <h3 className="font-display text-lg font-bold text-[#F1F5F9]">
            3D Kumaş ve Tarak Kinematik Yetkisi Gerekiyor
          </h3>
          <p className="text-xs text-[#A7B7CC] leading-relaxed">
            Mevcut hesabınızda 3D görünüm modülleri kapalıdır. Profesyonel 3D CAD paketine geçerek veya yöneticinizden 3D modül yetkisi talep ederek bu ekranları açabilirsiniz.
          </p>
        </div>
        {onOpenPricing && (
          <button
            type="button"
            onClick={onOpenPricing}
            className="h-9 px-4 rounded-lg bg-[#EE6C4D] hover:bg-[#F27D60] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
          >
            <span>Paketleri İncele</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    ) : (
      <Suspense fallback={<GpuLoader />}>
        {engineMode === 'gpu_2d' && (
          <Gpu2DFabricViewport
            pattern={effectivePattern}
            visibleBars={visibleBars}
            onToggleBar={handleToggleGuideBarPassive}
            repeatX={repeatX}
            repeatY={effectiveRepeatY}
            onChangeRepeatX={(v) => onChangeSimPrefs({ repeatX: v })}
            onChangeRepeatY={(v) => onChangeSimPrefs({ repeatY: v })}
            simPrefs={simPrefs}
            onChangeSimPrefs={onChangeSimPrefs}
            onRegisterCanvasCapture={registerCanvasCapture}
            actionsRef={gpu2dActionsRef}
          />
        )}
        {engineMode === 'fabric_3d' && (
          <Fabric3DViewer
            pattern={effectivePattern}
            visibleBars={visibleBars}
            onToggleBar={handleToggleGuideBarPassive}
            repeatX={repeatX}
            repeatY={effectiveRepeatY}
            onChangeRepeatX={(v) => onChangeSimPrefs({ repeatX: v })}
            onChangeRepeatY={(v) => onChangeSimPrefs({ repeatY: v })}
            simPrefs={simPrefs}
            onChangeSimPrefs={onChangeSimPrefs}
            onRegisterCanvasCapture={registerCanvasCapture}
            actionsRef={fabric3dActionsRef}
          />
        )}
        {engineMode === 'kinematics_3d' && (
          <NeedleKinematics3DViewer
            pattern={pattern}
            visibleBars={visibleBars}
            onToggleBar={handleToggleGuideBarPassive}
            playbackSpeed={playbackSpeed}
            onChangePlaybackSpeed={(v) => onChangeSimPrefs({ playbackSpeed: v })}
            repeatX={repeatX}
            repeatY={repeatY}
            simPrefs={simPrefs}
            onChangeSimPrefs={onChangeSimPrefs}
            onRegisterCanvasCapture={registerCanvasCapture}
            externalCourseStep={clampedCourseLimit}
            actionsRef={kinematics3dActionsRef}
            onTelemetryChange={setKinematicsTelemetry}
          />
        )}
      </Suspense>
    );

  // Mode-exclusive viewport controls rendered inside compact left sidebar ONLY for active engineMode
  const gpu2dZoomPercent = Math.round((simPrefs.gpu2dZoomFactor ?? 1) * 100);
  const fabric3dRenderStyle = simPrefs.fabric3dRenderStyle ?? 'realistic';
  const fabric3dPreset = simPrefs.fabric3dCameraPreset ?? 'front';
  const fabric3dZDepth = simPrefs.fabric3dZDepth ?? 1.2;
  const fabric3dLightAngle = simPrefs.fabric3dLightAngle ?? 42;
  const fabric3dAutoRotate = simPrefs.fabric3dAutoRotate ?? false;
  const fabric3dLightBackdrop = simPrefs.fabric3dLightBackdrop ?? false;
  const gpu2dLightBackdrop = simPrefs.gpu2dLightBackdrop ?? false;
  const kinematicsPlaying = simPrefs.kinematics3dPlaying ?? true;
  const kinematicsPreset = simPrefs.kinematics3dCameraPreset ?? 'front';
  const kinematicsLightBackdrop = simPrefs.kinematics3dLightBackdrop ?? false;

  // Compact Studio Left CAD Sidebar Sections
  const leftSidebarTop = (
    <>
      {/* 1. View Modes + Live FPS + Sidebar Collapse Toggle */}
      <div className="p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] font-semibold text-[#98C1D9]">Görünüm Modu</span>
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold tabular-nums ${fpsColorClass}`}
              title="Anlık ekran yenileme hızı (FPS)"
            >
              <Activity className="w-3 h-3 shrink-0" />
              <span>{fps} FPS</span>
            </span>
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="hidden lg:flex w-6 h-6 items-center justify-center rounded border border-[#324056] bg-[#293241] hover:bg-[#3D5A80] text-[#98C1D9] hover:text-[#E0FBFC] cursor-pointer transition-colors"
              title="Araç Panelini Daralt"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => selectEngineView('standard_2d')}
            className={`h-7.5 px-2 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
              engineMode === 'standard_2d'
                ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                : 'bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96]'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5 shrink-0" />
            <span>Kumaş 2D</span>
          </button>

          <button
            type="button"
            onClick={() => selectEngineView('gpu_2d')}
            className={`h-7.5 px-2 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
              engineMode === 'gpu_2d'
                ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                : 'bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5 shrink-0" />
            <span>Vektör 2D</span>
          </button>

          <button
            type="button"
            onClick={() => selectEngineView('fabric_3d')}
            className={`h-7.5 px-2 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
              engineMode === 'fabric_3d'
                ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                : 'bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96]'
            }`}
          >
            <Box className="w-3.5 h-3.5 shrink-0" />
            <span>3D Kumaş</span>
            {!canUse3D && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => selectEngineView('kinematics_3d')}
            className={`h-7.5 px-2 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
              engineMode === 'kinematics_3d'
                ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                : 'bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96]'
            }`}
          >
            <Cog className="w-3.5 h-3.5 shrink-0" />
            <span>3D Tarak</span>
            {!canUse3D && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
          </button>
        </div>
      </div>

      {/* 2. Pattern Scale (Width X, Height Y, & Global Yarn Thickness) */}
      <div className="p-2.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-[#98C1D9]">Desen Ölçeği &amp; İplik</span>
          <span className="font-mono text-[#E0FBFC] tabular-nums">
            {needleSpan * repeatX}İ · {pattern.rows.length * repeatY}K
          </span>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1 bg-[#293241] px-2 py-1 rounded-md border border-[#324056]">
            <span className="flex items-center gap-1 text-[11px] font-medium text-[#E2ECF5]">
              <ArrowRightLeft className="w-3 h-3 text-[#98C1D9] shrink-0" />
              <span>Genişlik</span>
            </span>
            <div className="flex items-center gap-0.5">
              {SCALE_PRESETS.map((rep) => (
                <button
                  key={rep}
                  type="button"
                  onClick={() => onChangeSimPrefs({ repeatX: rep })}
                  className={`min-w-[26px] h-6 px-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer tabular-nums ${
                    repeatX === rep
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#A7B7CC] hover:text-white hover:bg-[#323E52]'
                  }`}
                >
                  {rep}x
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1 bg-[#293241] px-2 py-1 rounded-md border border-[#324056]">
            <span className="flex items-center gap-1 text-[11px] font-medium text-[#E2ECF5]">
              <ArrowUpDown className="w-3 h-3 text-[#98C1D9] shrink-0" />
              <span>Yükseklik</span>
            </span>
            <div className="flex items-center gap-0.5">
              {SCALE_PRESETS.map((rep) => (
                <button
                  key={rep}
                  type="button"
                  onClick={() => onChangeSimPrefs({ repeatY: rep })}
                  className={`min-w-[26px] h-6 px-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer tabular-nums ${
                    repeatY === rep
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#A7B7CC] hover:text-white hover:bg-[#323E52]'
                  }`}
                >
                  {rep}x
                </button>
              ))}
            </div>
          </div>

          {/* Shared Global Fine Yarn Thickness Slider */}
          <div className="bg-[#293241] px-2 py-1 rounded-md border border-[#324056] space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#E2ECF5]">İplik Kalınlığı</span>
              <span className="font-mono text-[#E0FBFC] tabular-nums">
                {yarnThicknessScale.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1.8}
              step={0.05}
              value={yarnThicknessScale}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                onChangeSimPrefs({ yarnThicknessScale: v, fabric3dThickness: v });
              }}
              aria-label="İplik Kalınlığı"
              className="w-full h-1.5 accent-[#98C1D9] cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* 2.2 MODE-SPECIFIC CONTROLS (ONLY SHOWN FOR THE ACTIVE VIEWPORT MODE!) */}
      {engineMode === 'gpu_2d' && (
        <div className="p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#98C1D9]">Vektör 2D Kontrolleri</span>
            <span className="font-mono text-[#E0FBFC] tabular-nums">%{gpu2dZoomPercent}</span>
          </div>
          <div className="flex items-center justify-between gap-1 bg-[#151B26] p-1 rounded-md border border-[#324056]">
            <button
              type="button"
              onClick={() => gpu2dActionsRef.current?.zoomOut()}
              title="Uzaklaştır"
              className="h-6.5 px-2 rounded text-[#A7B7CC] hover:text-white hover:bg-[#293241] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => gpu2dActionsRef.current?.zoomIn()}
              title="Yakınlaştır"
              className="h-6.5 px-2 rounded text-[#A7B7CC] hover:text-white hover:bg-[#293241] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => gpu2dActionsRef.current?.fitView()}
              className="flex-1 h-6.5 px-2 rounded bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Sığdır</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeSimPrefs({ gpu2dLightBackdrop: !gpu2dLightBackdrop })}
              title={gpu2dLightBackdrop ? 'Koyu Zemin' : 'Açık Teknik Zemin'}
              className="h-6.5 px-2 rounded bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] cursor-pointer"
            >
              {gpu2dLightBackdrop ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      )}

      {engineMode === 'fabric_3d' && !isLocked && (
        <div className="p-2.5 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#98C1D9]">3D Kumaş Kontrolleri</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeSimPrefs({ fabric3dAutoRotate: !fabric3dAutoRotate })}
                title="360° Otomatik Döndür"
                className={`w-6 h-6 rounded flex items-center justify-center cursor-pointer ${
                  fabric3dAutoRotate
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'bg-[#293241] text-[#A7B7CC] hover:text-white'
                }`}
              >
                <RefreshCw className={`w-3 h-3 ${fabric3dAutoRotate ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onChangeSimPrefs({ fabric3dLightBackdrop: !fabric3dLightBackdrop })}
                title={fabric3dLightBackdrop ? 'Koyu Zemin' : 'Açık Teknik Zemin'}
                className="w-6 h-6 rounded bg-[#293241] text-[#A7B7CC] hover:text-white flex items-center justify-center cursor-pointer"
              >
                {fabric3dLightBackdrop ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['realistic', 'Gerçekçi'],
                ['topology', 'Topoloji'],
                ['wireframe', 'Kesit'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeSimPrefs({ fabric3dRenderStyle: id })}
                className={`h-6.5 rounded font-semibold cursor-pointer transition-colors ${
                  fabric3dRenderStyle === id
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'bg-[#151B26] text-[#A7B7CC] hover:bg-[#293241] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-5 gap-1">
            {(
              [
                ['front', 'Ön'],
                ['back', 'Arka'],
                ['iso', 'İzo'],
                ['side', 'Yan'],
                ['macro', 'Mikro'],
              ] as [Fabric3DCameraPreset, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => fabric3dActionsRef.current?.applyPreset(id)}
                className={`h-6 rounded font-semibold cursor-pointer transition-colors ${
                  fabric3dPreset === id
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'bg-[#151B26] text-[#A7B7CC] hover:bg-[#293241] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="bg-[#151B26] px-2 py-1 rounded border border-[#324056] space-y-0.5">
              <div className="flex justify-between text-[10px] text-[#A7B7CC]">
                <span>Derinlik</span>
                <span className="font-mono text-[#E0FBFC]">{fabric3dZDepth.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={2.0}
                step={0.1}
                value={fabric3dZDepth}
                onChange={(e) => onChangeSimPrefs({ fabric3dZDepth: parseFloat(e.target.value) })}
                className="w-full h-1 accent-[#98C1D9]"
              />
            </label>
            <label className="bg-[#151B26] px-2 py-1 rounded border border-[#324056] space-y-0.5">
              <div className="flex justify-between text-[10px] text-[#A7B7CC]">
                <span>Işık</span>
                <span className="font-mono text-[#E0FBFC]">{fabric3dLightAngle}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={10}
                value={fabric3dLightAngle}
                onChange={(e) => onChangeSimPrefs({ fabric3dLightAngle: parseInt(e.target.value, 10) })}
                className="w-full h-1 accent-[#EE6C4D]"
              />
            </label>
          </div>
        </div>
      )}

      {engineMode === 'kinematics_3d' && !isLocked && (
        <div className="p-2.5 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#98C1D9]">3D Tarak Kontrolleri</span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[#E0FBFC] tabular-nums">
                K {kinematicsTelemetry.currentCourse + 1}/{kinematicsTelemetry.totalCourses}
              </span>
              <button
                type="button"
                onClick={() =>
                  onChangeSimPrefs({ kinematics3dLightBackdrop: !kinematicsLightBackdrop })
                }
                title={kinematicsLightBackdrop ? 'Koyu Zemin' : 'Açık Teknik Zemin'}
                className="w-6 h-6 rounded bg-[#293241] text-[#A7B7CC] hover:text-white flex items-center justify-center cursor-pointer"
              >
                {kinematicsLightBackdrop ? (
                  <Moon className="w-3 h-3" />
                ) : (
                  <Sun className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={() => {
                onChangeSimPrefs({ kinematics3dPlaying: false });
                kinematics3dActionsRef.current?.jumpToCourse(kinematicsTelemetry.currentCourse - 1);
              }}
              title="Önceki Kurs"
              className="h-7 rounded bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] flex items-center justify-center cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeSimPrefs({ kinematics3dPlaying: !kinematicsPlaying })}
              className={`col-span-2 h-7 rounded font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                kinematicsPlaying
                  ? 'bg-[#EE6C4D] hover:bg-[#E05A3B] text-white'
                  : 'bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC]'
              }`}
            >
              {kinematicsPlaying ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>{kinematicsPlaying ? 'Duraklat' : 'Oynat'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeSimPrefs({ kinematics3dPlaying: false });
                kinematics3dActionsRef.current?.jumpToCourse(kinematicsTelemetry.currentCourse + 1);
              }}
              title="Sonraki Kurs"
              className="h-7 rounded bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] flex items-center justify-center cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0, kinematicsTelemetry.totalCourses - 1)}
            value={kinematicsTelemetry.currentCourse}
            onChange={(e) => {
              onChangeSimPrefs({ kinematics3dPlaying: false });
              kinematics3dActionsRef.current?.jumpToCourse(parseInt(e.target.value, 10));
            }}
            aria-label="3D Tarak Kurs Konumu"
            className="w-full h-1.5 accent-[#98C1D9] cursor-pointer"
          />

          <div className="flex items-center justify-between gap-1 bg-[#151B26] px-2 py-1 rounded border border-[#324056]">
            <span className="text-[#A7B7CC]">Hız</span>
            <div className="flex items-center gap-0.5">
              {[0.5, 1, 2, 3, 4].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => onChangeSimPrefs({ playbackSpeed: sp })}
                  className={`px-1.5 h-5.5 rounded font-mono text-[10px] font-semibold cursor-pointer ${
                    Math.abs(playbackSpeed - sp) < 0.05
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#A7B7CC] hover:text-white hover:bg-[#293241]'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-5 gap-1">
            {(
              [
                ['front', 'Tam'],
                ['knitting', 'Örme'],
                ['macro', 'İğne'],
                ['section', 'Kesit'],
                ['top', 'Üst'],
              ] as [Kinematics3DCameraPreset, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => kinematics3dActionsRef.current?.applyPreset(id)}
                className={`h-6 rounded font-semibold cursor-pointer transition-colors ${
                  kinematicsPreset === id
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'bg-[#151B26] text-[#A7B7CC] hover:bg-[#293241] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 2.5 Course-by-course Playback (hidden in kinematics_3d to avoid duplicate playback controls) */}
      {engineMode !== 'kinematics_3d' && (
        <div className="p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#98C1D9]">Kurs Akışı</span>
            <span className="font-mono text-[#E0FBFC] tabular-nums">
              {clampedCourseLimit !== null
                ? `K ${clampedCourseLimit} / ${totalBaseCourses}`
                : `Tümü (${totalBaseCourses}K)`}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-1">
            <button
              type="button"
              onClick={handleRewindCourses}
              title="İlk kursa sar (K1)"
              className="h-7 rounded-md bg-[#293241] border border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96] flex items-center justify-center cursor-pointer transition-colors"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleStepBackCourse}
              title="Önceki kurs (-1K)"
              className="h-7 rounded-md bg-[#293241] border border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96] flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleCoursePlay}
              title={isCoursePlaying ? 'Durdur' : 'Kurs kurs oynat'}
              className={`h-7 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                isCoursePlaying
                  ? 'bg-[#EE6C4D] border-[#EE6C4D] text-white'
                  : 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC] hover:bg-[#4A6C96]'
              }`}
            >
              {isCoursePlaying ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleStepForwardCourse}
              title="Sonraki kurs (+1K)"
              className="h-7 rounded-md bg-[#293241] border border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96] flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleShowAllCourses}
              title="Tüm kursları göster"
              className={`h-7 rounded-md border flex items-center justify-center cursor-pointer transition-colors text-[10px] font-semibold ${
                clampedCourseLimit === null && !isCoursePlaying
                  ? 'bg-[#3D5A80]/60 border-[#98C1D9]/50 text-[#E0FBFC]'
                  : 'bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96]'
              }`}
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          <input
            type="range"
            min={1}
            max={totalBaseCourses}
            value={clampedCourseLimit ?? totalBaseCourses}
            onChange={(e) => {
              setIsCoursePlaying(false);
              const val = Number(e.target.value);
              onChangeSimPrefs({
                playbackCourseStep: val >= totalBaseCourses ? null : val,
              });
            }}
            aria-label="Kurs adımı"
            className="w-full h-1.5 accent-[#98C1D9] cursor-pointer"
          />
        </div>
      )}

      {/* 3. Unified Active Guide Bars List (Single-click = Edit, Double-click = Passive/Active) */}
      <div className="p-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[11px] font-semibold text-[#98C1D9] flex items-center gap-1">
            <Eye className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Taraklar</span>
          </span>
          <span
            className="text-[11px] font-mono text-[#E0FBFC] tabular-nums"
            title="Görünür aktif tarakların toplam tel sayısı"
          >
            {totalVisibleWires.toLocaleString('tr-TR')} tel
          </span>
        </div>

        <div className="space-y-1">
          {activeGuideBarIds.map((gbId) => {
            const cfg = pattern.guideBars?.[gbId];
            const metrics = guideBarWireMetrics[gbId];
            const isVisible = visibleBars[gbId] !== false;
            const isSelected = selectedEditingBar === gbId;
            const wireCount = metrics?.requiredYarnCount ?? 0;

            return (
              <button
                key={gbId}
                type="button"
                onClick={() => handleSelectGuideBar(gbId)}
                onDoubleClick={(e) => {
                  e.preventDefault();
                  handleToggleGuideBarPassive(gbId);
                }}
                title={`${gbId}: ${wireCount.toLocaleString('tr-TR')} tel — Tek tık: Düzenle · Çift tık: ${
                  isVisible ? 'Pasif Yap' : 'Aktif Et'
                }`}
                className={`w-full px-2 py-1.5 rounded-md text-[11px] font-mono font-semibold flex items-center justify-between gap-2 border transition-colors cursor-pointer select-none ${
                  !isVisible
                    ? isSelected
                      ? 'bg-[#151B26] border-[#98C1D9]/60 text-[#7C90AA] line-through opacity-75'
                      : 'bg-[#151B26]/80 border-[#253042] text-[#7C90AA] line-through opacity-55 hover:opacity-85'
                    : isSelected
                    ? 'bg-[#3D5A80]/45 border-[#98C1D9] text-[#E0FBFC]'
                    : 'bg-[#293241] border-[#324056] text-[#E2ECF5] hover:border-[#4A6C96] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
                    style={{
                      backgroundColor: cfg?.color || '#98C1D9',
                      opacity: isVisible ? 1 : 0.3,
                    }}
                  />
                  <span>{gbId}</span>
                </span>
                <span
                  className={`tabular-nums ${
                    isVisible
                      ? isSelected
                        ? 'text-[#E0FBFC]'
                        : 'text-[#98C1D9]'
                      : 'text-[#7C90AA]'
                  }`}
                >
                  {wireCount.toLocaleString('tr-TR')} tel
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-[10px] text-[#7C90AA] leading-tight">
          Tek tık: Düzenle · Çift tık: Pasif / Aktif
        </p>
        {maxActiveGuideBars < 6 && (
          <p className="text-[10px] text-amber-300 leading-tight">
            Demo: En fazla {maxActiveGuideBars} aktif tarak kullanılabilir.
          </p>
        )}
      </div>
    </>
  );

  return (
    <div className="w-full">
      <SimulationTab
        pattern={pattern}
        onChangeGuideBar={onChangeGuideBar}
        onChangeRows={onChangeRows}
        onChangeSafety={onChangeSafety}
        onChangeMachine={onChangeMachine}
        onOpenSafetySettings={onOpenSafetySettings || (() => {})}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onToggleFullscreen={onToggleFullscreen}
        isFullscreen={isFullscreen}
        fabricWidthCm={fabricWidthCm}
        onChangeFabricWidth={onChangeFabricWidth}
        externalVisibleBars={visibleBars}
        onExternalVisibleBarsChange={(next) => onChangeSimPrefs({ visibleBars: next })}
        simPrefs={{
          ...simPrefs,
          displayMode: 'fabric',
          activeThreadingBar: selectedEditingBar,
        }}
        onChangeSimPrefs={onChangeSimPrefs}
        embeddedInShell={true}
        leftSidebarTop={leftSidebarTop}
        customViewport={customViewport}
        customViewportLabel={customViewportLabel}
        customViewportSuffix={customViewportSuffix}
        customViewportCanvasGetterRef={customCanvasGetterRef}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebarCollapsed={() => setSidebarCollapsed((v) => !v)}
        userEmail={userEmail}
      />
    </div>
  );
};

