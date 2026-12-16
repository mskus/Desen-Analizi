import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveTab,
  Fabric3DCameraPreset,
  Fabric3DRenderStyle,
  GuideBarConfig,
  GuideBarId,
  Kinematics3DCameraPreset,
  MachineProfile,
  PatternData,
  PatternRow,
  SafetyConfig,
  SimulationEngineMode,
  SimulationWorkspacePrefs,
  StitchVisualStyle,
} from '../../types';
import { SimulationTab } from '../SimulationTab';
import {
  buildFourStepCourseBundles,
  GUIDE_BAR_IDS,
  getPatternNeedleSpan,
  resolveStitchVisualStyle,
} from './gpuUtils';
import { calculateGuideBarMetrics } from '../../utils/fabricCalculator';
import type { Gpu2DViewerActions } from './Gpu2DFabricViewport';
import type { Fabric3DViewerActions } from './Fabric3DViewer';
import type { Kinematics3DViewerActions, KinematicsTelemetry } from './NeedleKinematics3DViewer';
import {
  Lock,
  ArrowRight,
  Eye,
  ArrowRightLeft,
  ArrowUpDown,
  Activity,
  Play,
  Pause,
  SkipBack,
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
  Layers,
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
  <div className="w-full h-[calc(100vh-124px)] lg:h-[calc(100vh-64px)] min-h-[440px] bg-transparent flex items-center justify-center text-xs text-[#A7B7CC]">
    <div className="flex items-center gap-2.5 bg-[#1D2432] border border-[#324056] px-4 py-2.5 rounded-xl">
      <span className="w-3.5 h-3.5 rounded-full border-2 border-[#324056] border-t-[#98C1D9] animate-spin" />
      <span>Simülasyon sahnesi hazırlanıyor...</span>
    </div>
  </div>
);

const SCALE_PRESETS = [1, 2, 3, 4] as const;
const SPEED_PRESETS = [0.1, 0.25, 0.5, 1, 2, 4] as const;

const STITCH_STYLE_OPTIONS: {
  id: StitchVisualStyle;
  label: string;
  title: string;
}[] = [
  {
    id: 'realistic_twist',
    label: 'Gerçekçi',
    title: 'Gerçekçi Bükümlü İplik: 3 katlı çok telli büküm dokusu, yumuşak sheen yansıması ve temas gölgesi',
  },
  {
    id: 'loop_topology',
    label: 'Açık / Kapalı',
    title: 'Açık / Kapalı İlmek Analizi: Kapalı ilmek, açık ilmek ve atlama ipliklerini netleştirir',
  },
  {
    id: 'technical_centerline',
    label: 'Merkez Çizgi',
    title: 'Teknik İlmek & Merkez Çizgisi: %35 saydam iplik gövdesi içinde parlak eksen çizgisi',
  },
  {
    id: 'xray_wireframe',
    label: 'İskelet',
    title: 'İskelet / Topoloji: Temiz tel kafes ve ilmek düğüm noktaları',
  },
];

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
  const repeatY = Math.max(1, Math.min(4, simPrefs.repeatY || 1));
  const playbackSpeed = simPrefs.playbackSpeed || 1;
  const yarnThicknessScale = Math.max(
    0.2,
    Math.min(1.8, simPrefs.yarnThicknessScale ?? simPrefs.fabric3dThickness ?? 0.55)
  );

  const fourStepCourseCount = useMemo(
    () => buildFourStepCourseBundles(pattern).bundles.length,
    [pattern]
  );
  const totalBaseCourses = Math.max(1, fourStepCourseCount || pattern.rows.length);
  const totalPlayableCourses = Math.max(1, totalBaseCourses * repeatY);
  const [isCoursePlaying, setIsCoursePlaying] = useState(false);

  const clampedCourseLimit = useMemo(() => {
    if (simPrefs.playbackCourseStep === null || simPrefs.playbackCourseStep === undefined) {
      return null;
    }
    if (simPrefs.playbackCourseStep >= totalPlayableCourses) return null;
    return Math.max(1, Math.min(totalPlayableCourses, Math.round(simPrefs.playbackCourseStep)));
  }, [simPrefs.playbackCourseStep, totalPlayableCourses]);

  // Smooth 60 FPS floating-point course reveal animator (zero geometry rebuilds during playback!)
  const [smoothCourseProgress, setSmoothCourseProgress] = useState<number | null>(
    clampedCourseLimit
  );
  const smoothProgressRef = useRef<number | null>(clampedCourseLimit);
  const playbackSpeedRef = useRef(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;

  useEffect(() => {
    if (engineMode === 'kinematics_3d') {
      smoothProgressRef.current = null;
      setSmoothCourseProgress(null);
      return;
    }

    if (isCoursePlaying) {
      let rafId = 0;
      let lastTime = performance.now();
      if (smoothProgressRef.current === null || smoothProgressRef.current >= totalPlayableCourses) {
        smoothProgressRef.current = 0.05;
      }

      const tick = (now: number) => {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        const speedMult = Math.max(0.1, playbackSpeedRef.current);
        let next = (smoothProgressRef.current ?? 0) + dt * 2.1 * speedMult;
        if (next > totalPlayableCourses + 0.35) {
          next = 0.05;
        }
        smoothProgressRef.current = next;
        setSmoothCourseProgress(Math.min(totalPlayableCourses, next));
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }

    // When paused on a specific course step, smoothly glide to target step instead of snapping abruptly
    if (clampedCourseLimit === null) {
      smoothProgressRef.current = null;
      setSmoothCourseProgress(null);
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    if (smoothProgressRef.current === null) {
      smoothProgressRef.current = Math.max(0, clampedCourseLimit - 0.65);
    }

    const glide = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const cur = smoothProgressRef.current ?? clampedCourseLimit;
      const diff = clampedCourseLimit - cur;
      if (Math.abs(diff) < 0.015) {
        smoothProgressRef.current = clampedCourseLimit;
        setSmoothCourseProgress(clampedCourseLimit);
        return;
      }
      const alpha = 1 - Math.exp(-dt * 14);
      const next = cur + diff * alpha;
      smoothProgressRef.current = next;
      setSmoothCourseProgress(next);
      rafId = requestAnimationFrame(glide);
    };

    rafId = requestAnimationFrame(glide);
    return () => cancelAnimationFrame(rafId);
  }, [isCoursePlaying, engineMode, clampedCourseLimit, totalPlayableCourses]);

  const activeDisplayedCourse = useMemo(() => {
    if (smoothCourseProgress !== null) {
      return Math.max(1, Math.min(totalPlayableCourses, Math.ceil(smoothCourseProgress)));
    }
    return clampedCourseLimit;
  }, [smoothCourseProgress, clampedCourseLimit, totalPlayableCourses]);

  const handleRewindCourses = () => {
    setIsCoursePlaying(false);
    smoothProgressRef.current = 0.15;
    onChangeSimPrefs({ playbackCourseStep: 1 });
  };

  const handleStepBackCourse = () => {
    setIsCoursePlaying(false);
    const current = activeDisplayedCourse ?? totalPlayableCourses;
    onChangeSimPrefs({ playbackCourseStep: Math.max(1, current - 1) });
  };

  const handleToggleCoursePlay = () => {
    const nextPlaying = !isCoursePlaying;
    setIsCoursePlaying(nextPlaying);
    if (nextPlaying) {
      if (
        smoothProgressRef.current === null ||
        smoothProgressRef.current >= totalPlayableCourses - 0.1
      ) {
        smoothProgressRef.current = 0.05;
      }
    } else if (smoothProgressRef.current !== null) {
      const pausedStep = Math.max(
        1,
        Math.min(totalPlayableCourses, Math.ceil(smoothProgressRef.current))
      );
      onChangeSimPrefs({
        playbackCourseStep: pausedStep >= totalPlayableCourses ? null : pausedStep,
      });
    }
  };

  const handleStepForwardCourse = () => {
    setIsCoursePlaying(false);
    const current = activeDisplayedCourse ?? 0;
    const next = Math.min(totalPlayableCourses, current + 1);
    onChangeSimPrefs({ playbackCourseStep: next >= totalPlayableCourses ? null : next });
  };

  const handleShowAllCourses = () => {
    setIsCoursePlaying(false);
    smoothProgressRef.current = null;
    setSmoothCourseProgress(null);
    onChangeSimPrefs({ playbackCourseStep: null });
  };

  // Space shortcut toggles course playback (unless typing inside an input/textarea/select)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      if (engineMode === 'kinematics_3d') {
        onChangeSimPrefs({ kinematics3dPlaying: !(simPrefs.kinematics3dPlaying ?? true) });
      } else {
        setIsCoursePlaying((prev) => {
          const nextPlaying = !prev;
          if (
            nextPlaying &&
            (smoothProgressRef.current === null ||
              smoothProgressRef.current >= totalPlayableCourses - 0.1)
          ) {
            smoothProgressRef.current = 0.05;
          }
          return nextPlaying;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [engineMode, simPrefs.kinematics3dPlaying, totalPlayableCourses, onChangeSimPrefs]);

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
      <div className="w-full h-[calc(100vh-124px)] lg:h-[calc(100vh-64px)] min-h-[440px] bg-transparent flex flex-col items-center justify-center p-6 text-center space-y-4">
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
            pattern={pattern}
            visibleBars={visibleBars}
            onToggleBar={handleToggleGuideBarPassive}
            repeatX={repeatX}
            repeatY={repeatY}
            onChangeRepeatX={(v) => onChangeSimPrefs({ repeatX: v })}
            onChangeRepeatY={(v) => onChangeSimPrefs({ repeatY: v })}
            simPrefs={simPrefs}
            onChangeSimPrefs={onChangeSimPrefs}
            onRegisterCanvasCapture={registerCanvasCapture}
            actionsRef={gpu2dActionsRef}
            activeCourseProgress={smoothCourseProgress}
          />
        )}
        {engineMode === 'fabric_3d' && (
          <Fabric3DViewer
            pattern={pattern}
            visibleBars={visibleBars}
            onToggleBar={handleToggleGuideBarPassive}
            repeatX={repeatX}
            repeatY={repeatY}
            onChangeRepeatX={(v) => onChangeSimPrefs({ repeatX: v })}
            onChangeRepeatY={(v) => onChangeSimPrefs({ repeatY: v })}
            simPrefs={simPrefs}
            onChangeSimPrefs={onChangeSimPrefs}
            onRegisterCanvasCapture={registerCanvasCapture}
            actionsRef={fabric3dActionsRef}
            activeCourseProgress={smoothCourseProgress}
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
  const stitchVisualStyle: StitchVisualStyle = resolveStitchVisualStyle(simPrefs);
  const handleSelectStitchVisualStyle = (nextStyle: StitchVisualStyle) => {
    const legacy3d: Fabric3DRenderStyle =
      nextStyle === 'xray_wireframe'
        ? 'wireframe'
        : nextStyle === 'loop_topology'
        ? 'topology'
        : 'realistic';
    onChangeSimPrefs({
      stitchVisualStyle: nextStyle,
      fabric3dRenderStyle: legacy3d,
    });
  };
  const fabric3dPreset = simPrefs.fabric3dCameraPreset ?? 'front';
  const fabric3dZDepth = simPrefs.fabric3dZDepth ?? 1.35;
  const fabric3dLightAngle = simPrefs.fabric3dLightAngle ?? 42;
  const fabric3dAutoRotate = simPrefs.fabric3dAutoRotate ?? false;
  const fabric3dLightBackdrop = simPrefs.fabric3dLightBackdrop ?? false;
  const gpu2dLightBackdrop = simPrefs.gpu2dLightBackdrop ?? false;
  const kinematicsPlaying = simPrefs.kinematics3dPlaying ?? true;
  const kinematicsPreset = simPrefs.kinematics3dCameraPreset ?? 'front';
  const kinematicsLightBackdrop = simPrefs.kinematics3dLightBackdrop ?? false;

  // Default Open Left Sidebar: Header + İlmek Stili + Taraklar + Desen Ölçeği & İplik
  const leftSidebarTop = (
    <>
      {/* 1. Compact Header + FPS + Sidebar Collapse Toggle */}
      <div className="px-2.5 py-2 flex items-center justify-between gap-1.5">
        <span className="text-xs font-bold text-[#F1F5F9]">Simülasyon</span>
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
            title="Araç Panelini Daralt ([)"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 1.5 Unified Stitch Visual Style Selector (Shared across 2D & 3D views) */}
      <div className="p-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[11px] font-semibold text-[#98C1D9] flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>İlmek Stili</span>
          </span>
          <span className="text-[10px] font-medium text-[#7C90AA]">
            2D &amp; 3D Ortak
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1">
          {STITCH_STYLE_OPTIONS.map((opt) => {
            const isActive = stitchVisualStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectStitchVisualStyle(opt.id)}
                title={opt.title}
                aria-pressed={isActive}
                className={`h-6.5 px-2 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer text-left flex items-center justify-between ${
                  isActive
                    ? 'bg-[#3D5A80] border-[#98C1D9] text-[#E0FBFC]'
                    : 'bg-[#1E2430] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96]'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isActive && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8] shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Unified Active Guide Bars List (Single-click = Edit, Double-click = Passive/Active) */}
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

      {/* 3. Pattern Scale (Width X, Height Y, & Global Yarn Thickness) */}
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
    </>
  );

  // Mode-exclusive viewport controls nested inside Gelişmiş Ayarlar accordion
  const modeAdvancedControls = (
    <>
      {engineMode === 'gpu_2d' && (
        <div className="space-y-1.5 pb-2 border-b border-[#253042]">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#98C1D9]">Vektör 2D Görünüm</span>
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
        <div className="space-y-1.5 pb-2 border-b border-[#253042] text-[11px]">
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
                className="w-full h-1 accent-[#98C1D9]"
              />
            </label>
          </div>
        </div>
      )}

      {engineMode === 'kinematics_3d' && !isLocked && (
        <div className="space-y-1.5 pb-2 border-b border-[#253042] text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#98C1D9]">3D Tarak Kamerası</span>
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

          <div className="bg-[#151B26] px-2 py-1 rounded border border-[#324056] space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#A7B7CC]">Örme Hızı</span>
              <span className="font-mono text-[#E0FBFC] tabular-nums">
                {playbackSpeed <= 0.25 ? `${playbackSpeed}x · Ağır Çekim` : `${playbackSpeed}x`}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-0.5">
              {SPEED_PRESETS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => onChangeSimPrefs({ playbackSpeed: sp })}
                  title={
                    sp <= 0.25
                      ? `${sp}x — Ağır Çekim İlmek İnceleme`
                      : `${sp}x Oynatma Hızı`
                  }
                  className={`h-5.5 rounded font-mono text-[10px] font-semibold cursor-pointer transition-colors ${
                    Math.abs(playbackSpeed - sp) < 0.02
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
    </>
  );

  // Floating Bottom-Center Course Playback Bar (all 4 modes)
  const playbackFloatingBar = isLocked ? undefined : engineMode === 'kinematics_3d' ? (
    <div className="inline-flex items-center gap-1.5 bg-[#1D2432]/92 backdrop-blur-xs border border-[#324056] rounded-full px-3 py-1.5 shadow-2xl text-xs max-w-full overflow-x-auto no-scrollbar">
      <button
        type="button"
        onClick={() => {
          onChangeSimPrefs({ kinematics3dPlaying: false });
          kinematics3dActionsRef.current?.jumpToCourse(0);
        }}
        title="İlk Kursa Sar"
        className="w-7 h-7 rounded-full bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] flex items-center justify-center cursor-pointer shrink-0"
      >
        <SkipBack className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => {
          onChangeSimPrefs({ kinematics3dPlaying: false });
          kinematics3dActionsRef.current?.jumpToCourse(kinematicsTelemetry.currentCourse - 1);
        }}
        title="Önceki Kurs (-1K)"
        className="w-7 h-7 rounded-full bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] flex items-center justify-center cursor-pointer shrink-0"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onChangeSimPrefs({ kinematics3dPlaying: !kinematicsPlaying })}
        title="Oynat / Durdur (Space)"
        className={`h-7 px-3 rounded-full font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
          kinematicsPlaying
            ? 'bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/60'
            : 'bg-[#293241] hover:bg-[#3D5A80] text-[#E0FBFC]'
        }`}
      >
        {kinematicsPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        <span>{kinematicsPlaying ? 'Durdur' : 'Oynat'}</span>
      </button>
      <button
        type="button"
        onClick={() => {
          onChangeSimPrefs({ kinematics3dPlaying: false });
          kinematics3dActionsRef.current?.jumpToCourse(kinematicsTelemetry.currentCourse + 1);
        }}
        title="Sonraki Kurs (+1K)"
        className="w-7 h-7 rounded-full bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] flex items-center justify-center cursor-pointer shrink-0"
      >
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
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
        className="w-24 sm:w-32 h-1.5 accent-[#98C1D9] cursor-pointer"
      />
      <span className="font-mono text-[11px] font-semibold text-[#E0FBFC] tabular-nums whitespace-nowrap">
        Kurs {kinematicsTelemetry.currentCourse + 1}/{kinematicsTelemetry.totalCourses}
      </span>
      <div
        className="hidden sm:flex items-center gap-0.5 bg-[#151B26] border border-[#324056] rounded-full px-1 py-0.5 shrink-0"
        title="Oynatma hızı (0.1x / 0.25x Ağır Çekim İlmek İnceleme)"
      >
        {SPEED_PRESETS.map((sp) => (
          <button
            key={sp}
            type="button"
            onClick={() => onChangeSimPrefs({ playbackSpeed: sp })}
            title={sp <= 0.25 ? `${sp}x — Ağır Çekim İlmek İnceleme` : `${sp}x Hız`}
            className={`px-1.5 h-5 rounded-full font-mono text-[10px] font-semibold cursor-pointer transition-colors ${
              Math.abs(playbackSpeed - sp) < 0.02
                ? 'bg-[#3D5A80] text-[#E0FBFC]'
                : 'text-[#A7B7CC] hover:text-white'
            }`}
          >
            {sp}x
          </button>
        ))}
      </div>
      <kbd className="hidden lg:inline px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#151B26] border border-[#324056] text-[#A7B7CC]">
        Space
      </kbd>
    </div>
  ) : (
    <div className="inline-flex items-center gap-1.5 bg-[#1D2432]/92 backdrop-blur-xs border border-[#324056] rounded-full px-3 py-1.5 shadow-2xl text-xs max-w-full overflow-x-auto no-scrollbar">
      <button
        type="button"
        onClick={handleRewindCourses}
        title="İlk kursa sar (K1)"
        className="w-7 h-7 rounded-full bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] flex items-center justify-center cursor-pointer shrink-0"
      >
        <SkipBack className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={handleStepBackCourse}
        title="Önceki kurs (-1K)"
        className="w-7 h-7 rounded-full bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] flex items-center justify-center cursor-pointer shrink-0"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={handleToggleCoursePlay}
        title="Kurs kurs oynat / durdur (Space)"
        className={`h-7 px-3 rounded-full font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
          isCoursePlaying
            ? 'bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/60'
            : 'bg-[#293241] hover:bg-[#3D5A80] text-[#E0FBFC]'
        }`}
      >
        {isCoursePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        <span>{isCoursePlaying ? 'Durdur' : 'Oynat'}</span>
      </button>
      <button
        type="button"
        onClick={handleStepForwardCourse}
        title="Sonraki kurs (+1K)"
        className="w-7 h-7 rounded-full bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] flex items-center justify-center cursor-pointer shrink-0"
      >
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
      <input
        type="range"
        min={1}
        max={totalPlayableCourses}
        value={activeDisplayedCourse ?? totalPlayableCourses}
        onChange={(e) => {
          setIsCoursePlaying(false);
          const val = Number(e.target.value);
          onChangeSimPrefs({
            playbackCourseStep: val >= totalPlayableCourses ? null : val,
          });
        }}
        aria-label="Kurs adımı"
        className="w-24 sm:w-32 h-1.5 accent-[#98C1D9] cursor-pointer"
      />
      <span className="font-mono text-[11px] font-semibold text-[#E0FBFC] tabular-nums whitespace-nowrap">
        {activeDisplayedCourse !== null
          ? `Kurs ${activeDisplayedCourse}/${totalPlayableCourses}`
          : `Tümü (${totalPlayableCourses}K)`}
      </span>
      <div
        className="hidden sm:flex items-center gap-0.5 bg-[#151B26] border border-[#324056] rounded-full px-1 py-0.5 shrink-0"
        title="Kurs akış hızı (0.1x / 0.25x Ağır Çekim)"
      >
        {[0.25, 0.5, 1, 2].map((sp) => (
          <button
            key={sp}
            type="button"
            onClick={() => onChangeSimPrefs({ playbackSpeed: sp })}
            title={sp <= 0.25 ? `${sp}x — Ağır Çekim` : `${sp}x Hız`}
            className={`px-1.5 h-5 rounded-full font-mono text-[10px] font-semibold cursor-pointer transition-colors ${
              Math.abs(playbackSpeed - sp) < 0.02
                ? 'bg-[#3D5A80] text-[#E0FBFC]'
                : 'text-[#A7B7CC] hover:text-white'
            }`}
          >
            {sp}x
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={handleShowAllCourses}
        title="Tüm kursları göster"
        className={`h-7 px-2 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
          activeDisplayedCourse === null && !isCoursePlaying
            ? 'bg-[#3D5A80] text-[#E0FBFC]'
            : 'bg-[#293241] text-[#A7B7CC] hover:text-white'
        }`}
      >
        <RotateCcw className="w-3 h-3" />
        <span className="hidden sm:inline">Tümü</span>
      </button>
      <kbd className="hidden lg:inline px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#151B26] border border-[#324056] text-[#A7B7CC]">
        Space
      </kbd>
    </div>
  );

  const activeModeLabel =
    engineMode === 'gpu_2d'
      ? 'Vektör 2D'
      : engineMode === 'fabric_3d'
      ? '3D Kumaş'
      : engineMode === 'kinematics_3d'
      ? '3D Tarak'
      : 'Kumaş 2D';

  const handleCustomFitHorizontal = () => {
    onChangeSimPrefs({ viewFocusMode: 'full', isAutoZoom: true });
    if (engineMode === 'gpu_2d') {
      gpu2dActionsRef.current?.fitHorizontal();
    } else if (engineMode === 'fabric_3d') {
      fabric3dActionsRef.current?.fitHorizontal();
    } else if (engineMode === 'kinematics_3d') {
      kinematics3dActionsRef.current?.fitHorizontal();
    }
  };

  const customZoomLabel = engineMode === 'gpu_2d' ? `%${gpu2dZoomPercent}` : undefined;
  const onCustomZoomIn =
    engineMode === 'gpu_2d' ? () => gpu2dActionsRef.current?.zoomIn() : undefined;
  const onCustomZoomOut =
    engineMode === 'gpu_2d' ? () => gpu2dActionsRef.current?.zoomOut() : undefined;
  const onCustomFitView =
    engineMode === 'standard_2d' ? undefined : handleCustomFitHorizontal;
  const onCustomFitHorizontal =
    engineMode === 'standard_2d' ? undefined : handleCustomFitHorizontal;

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
        leftSidebarAdvancedTop={modeAdvancedControls}
        canvasBottomOverlay={playbackFloatingBar}
        activeModeLabel={activeModeLabel}
        customZoomLabel={customZoomLabel}
        onCustomZoomIn={onCustomZoomIn}
        onCustomZoomOut={onCustomZoomOut}
        onCustomFitView={onCustomFitView}
        onCustomFitHorizontal={onCustomFitHorizontal}
        customViewport={customViewport}
        customViewportLabel={customViewportLabel}
        customViewportSuffix={customViewportSuffix}
        customViewportCanvasGetterRef={customCanvasGetterRef}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebarCollapsed={() => setSidebarCollapsed((v) => !v)}
        userEmail={userEmail}
        activeCourseProgress={smoothCourseProgress}
      />
    </div>
  );
};

