import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveTab,
  GuideBarConfig,
  GuideBarId,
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
  ChevronLeft,
  ChevronRight,
  RotateCcw,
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
}

const GpuLoader = () => (
  <div className="w-full h-[calc(100vh-58px)] min-h-[480px] bg-transparent flex items-center justify-center text-xs text-[#A7B7CC]">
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
}) => {
  const [fps, setFps] = useState<number>(60);
  const customCanvasGetterRef = useRef<(() => HTMLCanvasElement | null) | null>(null);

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
    if (!isCoursePlaying) return;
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
    playbackSpeed,
    simPrefs.playbackCourseStep,
    totalBaseCourses,
    onChangeSimPrefs,
  ]);

  const handleRewindCourses = () => {
    setIsCoursePlaying(false);
    onChangeSimPrefs({
      playbackCourseStep: 1,
      ...(engineMode === 'kinematics_3d' ? { kinematics3dPlaying: false } : {}),
    });
  };

  const handleStepBackCourse = () => {
    setIsCoursePlaying(false);
    const current = clampedCourseLimit ?? totalBaseCourses;
    onChangeSimPrefs({
      playbackCourseStep: Math.max(1, current - 1),
      ...(engineMode === 'kinematics_3d' ? { kinematics3dPlaying: false } : {}),
    });
  };

  const handleToggleCoursePlay = () => {
    const nextPlaying = !isCoursePlaying;
    setIsCoursePlaying(nextPlaying);
    if (nextPlaying) {
      if (
        simPrefs.playbackCourseStep === null ||
        simPrefs.playbackCourseStep === undefined ||
        simPrefs.playbackCourseStep >= totalBaseCourses
      ) {
        onChangeSimPrefs({
          playbackCourseStep: 1,
          ...(engineMode === 'kinematics_3d' ? { kinematics3dPlaying: true } : {}),
        });
      } else if (engineMode === 'kinematics_3d') {
        onChangeSimPrefs({ kinematics3dPlaying: true });
      }
    } else if (engineMode === 'kinematics_3d') {
      onChangeSimPrefs({ kinematics3dPlaying: false });
    }
  };

  const handleStepForwardCourse = () => {
    setIsCoursePlaying(false);
    const current = clampedCourseLimit ?? 0;
    const next = Math.min(totalBaseCourses, current + 1);
    onChangeSimPrefs({
      playbackCourseStep: next,
      ...(engineMode === 'kinematics_3d' ? { kinematics3dPlaying: false } : {}),
    });
  };

  const handleShowAllCourses = () => {
    setIsCoursePlaying(false);
    onChangeSimPrefs({
      playbackCourseStep: null,
      ...(engineMode === 'kinematics_3d' ? { kinematics3dPlaying: false } : {}),
    });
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
    fps >= 50
      ? 'text-emerald-300'
      : fps >= 30
      ? 'text-amber-300'
      : 'text-rose-300';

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
      <div className="w-full h-[calc(100vh-58px)] min-h-[480px] bg-transparent flex flex-col items-center justify-center p-6 text-center space-y-4">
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
            className="h-10 px-5 rounded-xl bg-[#EE6C4D] hover:bg-[#F27D60] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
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
          />
        )}
      </Suspense>
    );

  // Studio Left CAD Sidebar Sections: Görünüm Modu + FPS, Desen Ölçeği, Taraklar
  const leftSidebarTop = (
    <>
      {/* 1. View Modes + Live FPS */}
      <div className="p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#98C1D9]">Görünüm Modu</span>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold tabular-nums ${fpsColorClass}`}
            title="Anlık ekran yenileme hızı (FPS)"
          >
            <Activity className="w-3 h-3 shrink-0" />
            <span>{fps} FPS</span>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => selectEngineView('standard_2d')}
            className={`h-9 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
              engineMode === 'standard_2d'
                ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                : 'bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96]'
            }`}
            title="2D Kumaş Simülasyonu"
          >
            <LayoutTemplate className="w-3.5 h-3.5 shrink-0" />
            <span>Kumaş 2D</span>
          </button>

          <button
            type="button"
            onClick={() => selectEngineView('gpu_2d')}
            className={`h-9 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
              engineMode === 'gpu_2d'
                ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                : 'bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96]'
            }`}
            title="Ortografik 2D Kumaş Görünümü"
          >
            <Cpu className="w-3.5 h-3.5 shrink-0" />
            <span>Vektör 2D</span>
          </button>

          <button
            type="button"
            onClick={() => selectEngineView('fabric_3d')}
            className={`h-9 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
              engineMode === 'fabric_3d'
                ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                : 'bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96]'
            }`}
            title="3D Kumaş ve İlmek Görünümü"
          >
            <Box className="w-3.5 h-3.5 shrink-0" />
            <span>3D Kumaş</span>
            {!canUse3D && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => selectEngineView('kinematics_3d')}
            className={`h-9 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
              engineMode === 'kinematics_3d'
                ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                : 'bg-[#293241] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96]'
            }`}
            title="3D Tarak (GB1–GB6) ve İğne Hareket Animasyonu"
          >
            <Cog className="w-3.5 h-3.5 shrink-0" />
            <span>3D Tarak</span>
            {!canUse3D && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
          </button>
        </div>
      </div>

      {/* 2. Pattern Scale (Width X & Height Y across ALL 4 Views) */}
      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#98C1D9]">Desen Ölçeği</span>
          <span className="font-mono text-[11px] text-[#E0FBFC] tabular-nums">
            {needleSpan * repeatX}İ · {pattern.rows.length * repeatY}K
          </span>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1.5 bg-[#293241] px-2.5 py-1.5 rounded-lg border border-[#324056]">
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#E2ECF5]">
              <ArrowRightLeft className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
              <span>Genişlik</span>
            </span>
            <div className="flex items-center gap-0.5">
              {SCALE_PRESETS.map((rep) => (
                <button
                  key={rep}
                  type="button"
                  onClick={() => onChangeSimPrefs({ repeatX: rep })}
                  className={`min-w-[28px] h-7 px-1.5 rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer tabular-nums ${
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

          <div className="flex items-center justify-between gap-1.5 bg-[#293241] px-2.5 py-1.5 rounded-lg border border-[#324056]">
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#E2ECF5]">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
              <span>Yükseklik</span>
            </span>
            <div className="flex items-center gap-0.5">
              {SCALE_PRESETS.map((rep) => (
                <button
                  key={rep}
                  type="button"
                  onClick={() => onChangeSimPrefs({ repeatY: rep })}
                  className={`min-w-[28px] h-7 px-1.5 rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer tabular-nums ${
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
        </div>
      </div>

      {/* 2.5 Course-by-course Playback (Kurs Akışı) */}
      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#98C1D9]">Kurs Akışı</span>
          <span className="font-mono text-[11px] text-[#E0FBFC] tabular-nums">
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
            className="h-8 rounded-lg bg-[#293241] border border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96] flex items-center justify-center cursor-pointer transition-colors"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleStepBackCourse}
            title="Önceki kurs (-1K)"
            className="h-8 rounded-lg bg-[#293241] border border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96] flex items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleCoursePlay}
            title={isCoursePlaying ? 'Durdur' : 'Kurs kurs oynat'}
            className={`h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
              isCoursePlaying
                ? 'bg-[#EE6C4D] border-[#EE6C4D] text-white'
                : 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC] hover:bg-[#4A6C96]'
            }`}
          >
            {isCoursePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleStepForwardCourse}
            title="Sonraki kurs (+1K)"
            className="h-8 rounded-lg bg-[#293241] border border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4A6C96] flex items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleShowAllCourses}
            title="Tüm kursları göster"
            className={`h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors text-[10px] font-semibold ${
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

      {/* 3. Unified Active Guide Bars List (Single-click = Edit, Double-click = Passive/Active) */}
      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between gap-1">
          <span className="text-xs font-semibold text-[#98C1D9] flex items-center gap-1.5">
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

        <div className="space-y-1.5">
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
                title={`${gbId}: ${wireCount.toLocaleString('tr-TR')} tel (${metrics?.threadingInCount ?? 0}D / ${metrics?.threadingOutCount ?? 0}B · ${fabricWidthCm} cm) — Tek tık: Düzenle · Çift tık: ${isVisible ? 'Pasif Yap' : 'Aktif Et'}`}
                className={`w-full px-2.5 py-2 rounded-lg text-xs font-mono font-semibold flex items-center justify-between gap-2 border transition-colors cursor-pointer select-none ${
                  !isVisible
                    ? isSelected
                      ? 'bg-[#151B26] border-[#98C1D9]/60 text-[#7C90AA] line-through opacity-75'
                      : 'bg-[#151B26]/80 border-[#253042] text-[#7C90AA] line-through opacity-55 hover:opacity-85'
                    : isSelected
                    ? 'bg-[#3D5A80]/45 border-[#98C1D9] text-[#E0FBFC]'
                    : 'bg-[#293241] border-[#324056] text-[#E2ECF5] hover:border-[#4A6C96] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-white/25"
                    style={{
                      backgroundColor: cfg?.color || '#98C1D9',
                      opacity: isVisible ? 1 : 0.3,
                    }}
                  />
                  <span>{gbId}</span>
                </span>
                <span
                  className={`text-[11px] tabular-nums ${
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

        <p className="text-[11px] text-[#7C90AA] leading-tight">
          Tek tık: Düzenle · Çift tık: Pasif / Aktif
        </p>
        {maxActiveGuideBars < 6 && (
          <p className="text-[11px] text-amber-300 leading-tight">
            Demo hesabı: En fazla {maxActiveGuideBars} aktif tarak kullanılabilir.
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
      />
    </div>
  );
};
