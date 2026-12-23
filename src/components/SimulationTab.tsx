import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import {
  PatternData,
  GuideBarId,
  GuideBarConfig,
  SafetyConfig,
  PatternRow,
  SimulationDisplayMode,
  SimulationWorkspacePrefs,
  CanvasBackdropStyle,
} from '../types';
import { calculateGuideBarMetrics } from '../utils/fabricCalculator';
import { NumericInput } from './common/NumericInput';
import {
  UnifiedGpu2DRenderer,
  probeGpu2DSupport,
  WebGpuSupportInfo,
  Gpu2DBackendType,
} from './gpu/webgpu2dRenderer';
import {
  buildFourStepCourseBundles,
  resolveStitchLoopTopology,
  resolveStitchVisualStyle,
} from './gpu/gpuUtils';
import {
  ALL_GB_IDS,
  buildFinalFourStepRows,
  resolvePatternTableSettings,
  loadPatternTableExtras,
  computePatternDifficulty,
  wrapCanvasText,
  StitchLoopMode,
} from '../utils/patternTableCalc';
import { buildHighResPatternPdf, getTrimmedSourceBounds } from '../utils/pdfReport';
import {
  ZoomIn,
  ZoomOut,
  Download,
  Share2,
  Copy,
  Check,
  Plus,
  Minus,
  Hash,
  LayoutTemplate,
  Wand2,
  MoveHorizontal,
  MoveVertical,
  FileText,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  PanelLeftOpen,
  X,
  Eye,
  EyeOff,
} from 'lucide-react';
import { ProCadLoupeOverlay } from './gpu/ProCadLoupeOverlay';
import { MobileBottomSheet } from './ui/StudioPrimitives';
import {
  SOFT_YARN_PALETTES,
  SOFT_YARN_SWATCHES,
} from '../utils/yarnColors';
import {
  CANVAS_BACKDROP_OPTIONS,
  CANVAS_STEP_INTERVAL_OPTIONS,
  drawCanvasBackdrop,
} from '../utils/canvasBackdrop';
import { getActiveCanvasColorHex, isActiveThemeLight } from '../utils/themePalettes';

interface SimulationTabProps {
  pattern: PatternData;
  onChangeGuideBar: (id: GuideBarId, updated: GuideBarConfig) => void;
  onChangeRows?: (rows: PatternRow[]) => void;
  onChangeSafety?: (safety: SafetyConfig) => void;
  onChangeMachine?: (machine: PatternData['machine']) => void;
  onOpenSafetySettings: () => void;
  activeTab?: any;
  setActiveTab?: (tab: any) => void;
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  fabricWidthCm?: number;
  onChangeFabricWidth?: (widthCm: number) => void;
  externalVisibleBars?: Record<GuideBarId, boolean>;
  onExternalVisibleBarsChange?: (next: Record<GuideBarId, boolean>) => void;
  simPrefs?: SimulationWorkspacePrefs;
  onChangeSimPrefs?: (partial: Partial<SimulationWorkspacePrefs>) => void;
  embeddedInShell?: boolean;
  leftSidebarTop?: React.ReactNode;
  leftSidebarAdvancedTop?: React.ReactNode;
  canvasBottomOverlay?: React.ReactNode;
  activeModeLabel?: string;
  customZoomLabel?: string;
  onCustomZoomIn?: () => void;
  onCustomZoomOut?: () => void;
  onCustomFitView?: () => void;
  onCustomFitHorizontal?: () => void;
  onCustomFitVertical?: () => void;
  customViewport?: React.ReactNode;
  customViewportLabel?: string;
  customViewportSuffix?: string;
  customViewportCanvasGetterRef?: React.MutableRefObject<(() => HTMLCanvasElement | null) | null>;
  sidebarCollapsed?: boolean;
  onToggleSidebarCollapsed?: () => void;
  userEmail?: string;
  activeCourseProgress?: number | null;
}

export const SimulationTab: React.FC<SimulationTabProps> = ({
  pattern,
  onChangeGuideBar,
  onChangeRows,
  onChangeSafety,
  onChangeMachine,
  onOpenSafetySettings,
  onToggleFullscreen,
  isFullscreen: externalFs,
  fabricWidthCm = 410,
  onChangeFabricWidth,
  externalVisibleBars,
  onExternalVisibleBarsChange,
  simPrefs,
  onChangeSimPrefs,
  embeddedInShell = false,
  leftSidebarTop,
  leftSidebarAdvancedTop,
  canvasBottomOverlay,
  activeModeLabel,
  customZoomLabel,
  onCustomZoomIn,
  onCustomZoomOut,
  onCustomFitView,
  onCustomFitHorizontal,
  onCustomFitVertical,
  customViewport,
  customViewportLabel,
  customViewportSuffix,
  customViewportCanvasGetterRef,
  sidebarCollapsed: externalSidebarCollapsed,
  onToggleSidebarCollapsed,
  userEmail,
  activeCourseProgress = null,
}) => {
  const hasCustomViewport = Boolean(customViewport);
  const simWrapperRef = useRef<HTMLDivElement | null>(null);
  const viewportHostRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [internalSidebarCollapsed, setInternalSidebarCollapsed] = useState(false);
  const sidebarCollapsed = externalSidebarCollapsed ?? internalSidebarCollapsed;
  const toggleSidebarCollapsed = useCallback(() => {
    if (onToggleSidebarCollapsed) onToggleSidebarCollapsed();
    else setInternalSidebarCollapsed((v) => !v);
  }, [onToggleSidebarCollapsed]);
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);
  const [isTaarExpanded, setIsTaarExpanded] = useState(false);
  const [taarShowAll, setTaarShowAll] = useState(true);
  const [pan2D, setPan2D] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isShiftPressed, setIsShiftPressed] = useState(false);
  const [isPanning2D, setIsPanning2D] = useState(false);
  const panDrag2DRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [internalShowColorPicker, setInternalShowColorPicker] = useState<boolean>(
    Boolean(simPrefs?.showSoftColorPicker)
  );
  const showColorPicker = simPrefs?.showSoftColorPicker ?? internalShowColorPicker;
  const setShowColorPicker = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(showColorPicker) : updater;
    setInternalShowColorPicker(next);
    onChangeSimPrefs?.({ showSoftColorPicker: next });
  };

  const [internalLoupeEnabled, setInternalLoupeEnabled] = useState<boolean>(
    Boolean(simPrefs?.loupeEnabled)
  );
  const loupeEnabled = simPrefs?.loupeEnabled ?? internalLoupeEnabled;
  const setLoupeEnabled = useCallback(
    (updater: boolean | ((prev: boolean) => boolean)) => {
      const next = typeof updater === 'function' ? updater(loupeEnabled) : updater;
      setInternalLoupeEnabled(next);
      onChangeSimPrefs?.({ loupeEnabled: next });
    },
    [loupeEnabled, onChangeSimPrefs]
  );

  const horizontalFitActionRef = useRef<() => void>(() => {});
  const zoomStepActionRef = useRef<(dir: 1 | -1) => void>(() => {});

  // Keyboard shortcuts: [ toggles sidebar, T toggles Taar drawer, L toggles 4x Loupe, H fits horizontally, +/- zooms, Escape closes drawer/loupe
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === 'Escape') {
        if (isTaarExpanded) {
          setIsTaarExpanded(false);
          return;
        }
        if (loupeEnabled) {
          setLoupeEnabled(false);
          return;
        }
      }
      if (isEditingText || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '[') {
        e.preventDefault();
        toggleSidebarCollapsed();
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setIsTaarExpanded((v) => !v);
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        setLoupeEnabled((v) => !v);
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        horizontalFitActionRef.current();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomStepActionRef.current(1);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        zoomStepActionRef.current(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTaarExpanded, loupeEnabled, setLoupeEnabled, toggleSidebarCollapsed]);

  // Track Shift key for Kumaş 2D panning cursor & pointer/mouse pan drag
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setIsShiftPressed(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setIsShiftPressed(false);
    };
    const onBlur = () => {
      setIsShiftPressed(false);
      setIsPanning2D(false);
      panDrag2DRef.current = null;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    if (!isPanning2D) return;
    const onPointerMove = (e: PointerEvent) => {
      const drag = panDrag2DRef.current;
      if (!drag) return;
      setPan2D({
        x: drag.origX + (e.clientX - drag.startX),
        y: drag.origY + (e.clientY - drag.startY),
      });
    };
    const onPointerUp = () => {
      setIsPanning2D(false);
      panDrag2DRef.current = null;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [isPanning2D]);

  // Manual Quick Threading Pattern Inputs (synced with shared in-memory simPrefs)
  const [manualInCount, setManualInCountState] = useState<number>(simPrefs?.manualInCount ?? 3);
  const [manualOutCount, setManualOutCountState] = useState<number>(simPrefs?.manualOutCount ?? 2);
  const [manualStartMode, setManualStartModeState] = useState<'filled' | 'empty'>(
    simPrefs?.binaryStartState === '0' ? 'empty' : 'filled'
  );
  const [customRuleText, setCustomRuleTextState] = useState<string>(
    simPrefs?.binaryPatternText && simPrefs.binaryPatternText !== '1-0' ? simPrefs.binaryPatternText : ''
  );

  const setManualInCount = (val: number) => {
    setManualInCountState(val);
    onChangeSimPrefs?.({ manualInCount: val });
  };
  const setManualOutCount = (val: number) => {
    setManualOutCountState(val);
    onChangeSimPrefs?.({ manualOutCount: val });
  };
  const setManualStartMode = (val: 'filled' | 'empty') => {
    setManualStartModeState(val);
    onChangeSimPrefs?.({ binaryStartState: val === 'empty' ? '0' : '1' });
  };
  const setCustomRuleText = (val: string) => {
    setCustomRuleTextState(val);
    onChangeSimPrefs?.({ binaryPatternText: val || '1-0' });
  };

  // Mouse / Touch Drag-Select for Batch Needle Toggle
  const isMouseDownRef = useRef<boolean>(false);
  const dragTargetValRef = useRef<boolean>(true);
  const lastDragIdxRef = useRef<number | null>(null);

  const toggleSimFullscreen = () => {
    if (onToggleFullscreen) {
      onToggleFullscreen();
      return;
    }
    if (!simWrapperRef.current) return;
    if (!document.fullscreenElement) {
      simWrapperRef.current.requestFullscreen().catch((err) => console.error(err));
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch((err) => console.error(err));
      setIsFullscreen(false);
    }
  };

  const [internalDisplayMode, setInternalDisplayMode] = useState<SimulationDisplayMode>(
    simPrefs?.displayMode || 'dual'
  );
  const displayMode: SimulationDisplayMode = simPrefs?.displayMode || internalDisplayMode;
  const setDisplayMode = (mode: SimulationDisplayMode) => {
    setInternalDisplayMode(mode);
    onChangeSimPrefs?.({ displayMode: mode });
  };

  const [guideBarsState, setGuideBarsState] = useState<Record<GuideBarId, GuideBarConfig>>(
    pattern.guideBars
  );

  useEffect(() => {
    setGuideBarsState(pattern.guideBars);
  }, [pattern.guideBars, pattern.rows]);

  const touchDistRef = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchDistRef.current = dist;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchDistRef.current !== null) {
      const newDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const delta = newDist - touchDistRef.current;
      if (Math.abs(delta) > 8) {
        const zoomFactor = delta > 0 ? 0.08 : -0.08;
        setIsAutoZoom(false);
        setZoom((prev) => Math.max(0.25, Math.min(8.0, prev + zoomFactor)));
        touchDistRef.current = newDist;
      }
    }
  };

  const handleTouchEnd = () => {
    touchDistRef.current = null;
  };

  const isolateActiveBar = false;

  const [editingGbIdState, setEditingGbIdState] = useState<GuideBarId>(
    simPrefs?.activeThreadingBar || 'GB3'
  );
  const editingGbId: GuideBarId = simPrefs?.activeThreadingBar || editingGbIdState;
  const setEditingGbId = (gbId: GuideBarId) => {
    setEditingGbIdState(gbId);
    onChangeSimPrefs?.({ activeThreadingBar: gbId });
  };

  const [binaryThreadingInput, setBinaryThreadingInput] = useState<string>('');
  const [paperTheme] = useState<'dark' | 'white'>('dark');
  const [themeVersion, setThemeVersion] = useState(0);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => setThemeVersion((v) => v + 1));
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-wk-theme', 'data-wk-mode'],
    });
    return () => obs.disconnect();
  }, []);

  const [internalShowStepNumbers, setInternalShowStepNumbers] = useState<boolean>(
    simPrefs?.showStepNumbers ?? true
  );
  const showStepNumbers = simPrefs?.showStepNumbers ?? internalShowStepNumbers;
  const setShowStepNumbers = (val: boolean) => {
    setInternalShowStepNumbers(val);
    onChangeSimPrefs?.({ showStepNumbers: val });
  };

  const [showPoreMeshState, setShowPoreMeshState] = useState(simPrefs?.showPores ?? true);
  const showPoreMesh = simPrefs?.showPores ?? showPoreMeshState;
  const setShowPoreMesh = (val: boolean) => {
    setShowPoreMeshState(val);
    onChangeSimPrefs?.({ showPores: val });
  };

  const [showNeedleDotsState, setShowNeedleDotsState] = useState<boolean>(
    simPrefs?.showNeedles ?? true
  );
  const showNeedleDots = simPrefs?.showNeedles ?? showNeedleDotsState;
  const setShowNeedleDots = (val: boolean) => {
    setShowNeedleDotsState(val);
    onChangeSimPrefs?.({ showNeedles: val });
  };

  const [showBarGaps] = useState<boolean>(true);
  const [showEmptyLoopInfo] = useState<boolean>(true);

  // Horizontal & Vertical Pattern Repeat (default 1x 1x; user edits persist via simPrefs)
  const [internalRepeatX, setInternalRepeatX] = useState<number>(simPrefs?.repeatX ?? 1);
  const [internalRepeatY, setInternalRepeatY] = useState<number>(simPrefs?.repeatY ?? 1);
  const repeatX = simPrefs?.repeatX ?? internalRepeatX;
  const repeatY = simPrefs?.repeatY ?? internalRepeatY;
  const setRepeatX = (v: number) => {
    setInternalRepeatX(v);
    onChangeSimPrefs?.({ repeatX: v });
  };
  const setRepeatY = (v: number) => {
    setInternalRepeatY(v);
    onChangeSimPrefs?.({ repeatY: v });
  };

  const [internalIsAutoZoom, setInternalIsAutoZoom] = useState<boolean>(
    simPrefs?.isAutoZoom ?? true
  );
  const isAutoZoom = simPrefs?.isAutoZoom ?? internalIsAutoZoom;
  const setIsAutoZoom = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(isAutoZoom) : updater;
    setInternalIsAutoZoom(next);
    onChangeSimPrefs?.({ isAutoZoom: next });
  };

  const [internalZoom, setInternalZoom] = useState<number>(simPrefs?.zoom ?? 1);
  const zoom = simPrefs?.zoom ?? internalZoom;
  const setZoom = (updater: number | ((prev: number) => number)) => {
    const next = typeof updater === 'function' ? updater(zoom) : updater;
    const clamped = Math.round(Math.max(0.2, Math.min(8.0, next)) * 100) / 100;
    setInternalZoom(clamped);
    onChangeSimPrefs?.({ zoom: clamped });
  };

  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  const backdropStyle: CanvasBackdropStyle = simPrefs?.canvasBackdropStyle || 'dots_grid';
  const stepInterval: 1 | 2 | 4 | 8 = simPrefs?.canvasStepInterval || 1;
  const visualStyle = resolveStitchVisualStyle(simPrefs);
  const playbackCourseLimit =
    typeof simPrefs?.playbackCourseStep === 'number' && simPrefs.playbackCourseStep >= 1
      ? Math.min(Math.max(1, pattern.rows.length), Math.round(simPrefs.playbackCourseStep))
      : null;
  const effectiveCourseProgress =
    activeCourseProgress !== null && activeCourseProgress !== undefined
      ? activeCourseProgress
      : playbackCourseLimit;

  // Unified Accelerated 2D Renderer State (WebGPU primary -> WebGL2 secondary)
  const [webgpuSupport, setWebgpuSupport] = useState<WebGpuSupportInfo>({
    supported: false,
    backend: 'none',
    adapterName: 'Hazırlanıyor...',
  });
  const [webgpuReady, setWebgpuReady] = useState<boolean>(false);
  const [activeGpuBackend, setActiveGpuBackend] = useState<Gpu2DBackendType>('none');
  const [webgpuDrawInfo, setWebgpuDrawInfo] = useState<{
    active: boolean;
    drawMs: number;
    segmentCount: number;
  }>({ active: false, drawMs: 0, segmentCount: 0 });
  const webgpuCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fabricOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webgpuRendererRef = useRef<UnifiedGpu2DRenderer | null>(null);

  useEffect(() => {
    let active = true;
    probeGpu2DSupport()
      .then((info) => {
        if (active) setWebgpuSupport(info);
      })
      .catch(() => {
        if (active) {
          setWebgpuSupport({
            supported: false,
            backend: 'none',
            adapterName: 'Standart',
            reason: 'GPU bağlamı kullanılamıyor',
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Sync manual inputs if cloud workspace hydrates later
  useEffect(() => {
    if (!simPrefs) return;
    setManualInCountState(simPrefs.manualInCount);
    setManualOutCountState(simPrefs.manualOutCount);
    setManualStartModeState(simPrefs.binaryStartState === '0' ? 'empty' : 'filled');
    if (simPrefs.binaryPatternText && simPrefs.binaryPatternText !== '1-0') {
      setCustomRuleTextState(simPrefs.binaryPatternText);
    }
  }, [
    simPrefs?.manualInCount,
    simPrefs?.manualOutCount,
    simPrefs?.binaryStartState,
    simPrefs?.binaryPatternText,
  ]);

  const [visibleBars, setVisibleBarsState] = useState<Record<GuideBarId, boolean>>(
    externalVisibleBars ||
      simPrefs?.visibleBars || {
        GB1: true,
        GB2: true,
        GB3: true,
        GB4: true,
        GB5: true,
        GB6: true,
      }
  );

  useEffect(() => {
    const source = externalVisibleBars || simPrefs?.visibleBars;
    if (!source) return;
    setVisibleBarsState((prev) => {
      const changed = ALL_GB_IDS.some((id) => prev[id] !== source[id]);
      return changed ? { ...source } : prev;
    });
  }, [externalVisibleBars, simPrefs?.visibleBars]);

  const setVisibleBars: React.Dispatch<React.SetStateAction<Record<GuideBarId, boolean>>> =
    useCallback(
      (updater) => {
        setVisibleBarsState((prev) => {
          const next = typeof updater === 'function' ? updater(prev) : updater;
          if (onExternalVisibleBarsChange) {
            onExternalVisibleBarsChange(next);
          } else if (onChangeSimPrefs) {
            onChangeSimPrefs({ visibleBars: next });
          }
          return next;
        });
      },
      [onExternalVisibleBarsChange, onChangeSimPrefs]
    );

  const technicalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fabricCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const techContainerRef = useRef<HTMLDivElement | null>(null);
  const fabricContainerRef = useRef<HTMLDivElement | null>(null);
  const fabricStageRef = useRef<HTMLDivElement | null>(null);
  const pendingZoomAnchorRef = useRef<{
    clientX: number;
    clientY: number;
    cx: number;
    cy: number;
  } | null>(null);

  const [containerWidth, setContainerWidth] = useState<number>(1200);

  useEffect(() => {
    let rafId = 0;
    const updateWidth = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const parent = fabricContainerRef.current || techContainerRef.current || simWrapperRef.current;
        if (parent) {
          const w = parent.clientWidth;
          if (w > 0) {
            const nextWidth = Math.max(360, w - 8);
            setContainerWidth((prev) => (prev === nextWidth ? prev : nextWidth));
          }
        }
      });
    };
    updateWidth();

    let ro: ResizeObserver | null = null;
    const target = simWrapperRef.current;
    if (typeof ResizeObserver !== 'undefined' && target) {
      ro = new ResizeObserver(updateWidth);
      ro.observe(target);
    }

    const t1 = setTimeout(updateWidth, 80);
    window.addEventListener('resize', updateWidth);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(t1);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', updateWidth);
    };
  }, [displayMode]);

  // Base needle count (up to 300) and total needles with horizontal repeat (repeatX)
  const needleCols = Math.max(4, Math.min(300, (pattern.safety?.maxAllowedNeedleNumber || 18) + 1));
  const [needleInputText, setNeedleInputText] = useState<string>(String(needleCols));

  useEffect(() => {
    setNeedleInputText(String(needleCols));
  }, [needleCols]);
  const totalNeedles = needleCols * repeatX;
  const baseNeedlePitch = totalNeedles > 200 ? 6 : totalNeedles > 150 ? 8 : totalNeedles > 96 ? 12 : totalNeedles > 64 ? 18 : totalNeedles > 32 ? 24 : 34;

  const currentGuideBars = guideBarsState || pattern.guideBars;
  const activeBars = ALL_GB_IDS.filter(
    (id) => currentGuideBars[id]?.active
  );

  const rows = pattern.rows;
  // Single source of truth: derive 4-step course bundles & bar modes from pattern.rows + pattern.tableExtras
  const fourStepContext = useMemo(() => buildFourStepCourseBundles(pattern), [pattern]);
  // Keep full canvas geometry stable during smooth course playback (progressive clipping & scanline handle reveal)
  const displayRows = rows;
  const displayRepeatY = repeatY;
  const baseCourseCount = Math.max(1, fourStepContext.bundles.length || displayRows.length);
  const totalCourses = Math.max(1, baseCourseCount * displayRepeatY);

  // Guide Bar Calculation Engine: Fabric width, needle limit, threading repeat, and report repeat counts
  const guideBarCalculations = useMemo(() => {
    const map: Partial<Record<GuideBarId, ReturnType<typeof calculateGuideBarMetrics>>> = {};
    ALL_GB_IDS.forEach((id) => {
      const gb = currentGuideBars[id];
      if (gb) {
        map[id] = calculateGuideBarMetrics(
          id,
          gb,
          rows,
          pattern.machine,
          pattern.safety,
          fabricWidthCm
        );
      }
    });
    return map;
  }, [currentGuideBars, rows, pattern.machine, pattern.safety, fabricWidthCm]);

  // Balanced, tight left and right padding (36px left, 36px right)
  const padX = 36;
  const startY = 70;

  // Single repeat base needle width
  const baseReportWidth = Math.max(containerWidth, (needleCols - 1) * baseNeedlePitch + padX * 2);
  const baseNeedlePitchEffective = Math.max(baseNeedlePitch, (baseReportWidth - padX * 2) / Math.max(1, needleCols - 1));

  // When repeatX is 1x, 2x, 3x, 4x, the fabric canvas width scales proportionally
  const techCanvasWidth = Math.max(containerWidth, (totalNeedles - 1) * baseNeedlePitchEffective + padX * 2);
  const fabricCanvasWidth = Math.max(containerWidth, (totalNeedles - 1) * baseNeedlePitchEffective + padX * 2);

  // Needle pitch remains identical across 1x-4x so loops preserve exact proportion without stretching or shrinking
  const needlePitch = baseNeedlePitchEffective;

  // Maintain fixed true-to-life aspect ratio (course pitch scales proportionally with needle pitch so loop geometry never distorts)
  const coursePitch = Math.round(needlePitch * 1.35);

  const canvasHeight = Math.max(520, startY + totalCourses * coursePitch + 28);

  // Fit full fabric vertically & horizontally into viewport
  const calculateSimFitZoom = useCallback(() => {
    const container = fabricContainerRef.current || techContainerRef.current;
    const isFs = isFullscreen || externalFs || !!document.fullscreenElement;
    const availWidth =
      container && container.clientWidth > 0 ? container.clientWidth - 20 : containerWidth;
    const availHeight = isFs
      ? window.innerHeight - 96
      : container && container.clientHeight > 0
      ? container.clientHeight - 28
      : 640;

    if (availHeight > 0 && canvasHeight > 0 && availWidth > 0 && fabricCanvasWidth > 0) {
      const fitH = availHeight / canvasHeight;
      const fitW = availWidth / fabricCanvasWidth;
      const fit = Math.min(fitH, fitW);
      const clamped = Math.max(0.2, Math.min(2.0, Math.floor(fit * 100) / 100));
      setZoom(clamped);
      setPan2D({ x: 0, y: 0 });
      if (container) {
        requestAnimationFrame(() => {
          container.scrollTo({ left: 0, top: 0, behavior: 'auto' });
        });
      }
    }
  }, [canvasHeight, fabricCanvasWidth, containerWidth, isFullscreen, externalFs]);

  // Fit fabric cleanly edge-to-edge horizontally (default on first launch & Yatay Sığdır button)
  const applyHorizontalFit2D = useCallback(
    (persistAutoFlag = true) => {
      const container = fabricContainerRef.current || techContainerRef.current;
      const availWidth =
        container && container.clientWidth > 0 ? container.clientWidth - 16 : containerWidth;
      if (availWidth > 0 && fabricCanvasWidth > 0) {
        const fitW = availWidth / fabricCanvasWidth;
        const clamped = Math.max(0.2, Math.min(2.5, Math.floor(fitW * 100) / 100));
        setInternalZoom(clamped);
        setPan2D({ x: 0, y: 0 });
        if (persistAutoFlag) {
          setInternalIsAutoZoom(true);
          onChangeSimPrefs?.({ zoom: clamped, isAutoZoom: true });
        } else {
          onChangeSimPrefs?.({ zoom: clamped });
        }
        if (container) {
          requestAnimationFrame(() => {
            container.scrollTo({ left: 0, top: 0, behavior: 'auto' });
          });
        }
      }
    },
    [fabricCanvasWidth, containerWidth, onChangeSimPrefs]
  );

  // Fit fabric vertically into the visible viewport height
  const applyVerticalFit2D = useCallback(() => {
    const container = fabricContainerRef.current || techContainerRef.current;
    const isFs = isFullscreen || externalFs || !!document.fullscreenElement;
    const availHeight = isFs
      ? window.innerHeight - 96
      : container && container.clientHeight > 0
      ? container.clientHeight - 64
      : 580;
    if (availHeight > 0 && canvasHeight > 0) {
      const fitH = availHeight / canvasHeight;
      const clamped = Math.max(0.2, Math.min(2.5, Math.floor(fitH * 100) / 100));
      setInternalIsAutoZoom(false);
      setInternalZoom(clamped);
      setPan2D({ x: 0, y: 0 });
      onChangeSimPrefs?.({ zoom: clamped, isAutoZoom: false });
      if (container) {
        requestAnimationFrame(() => {
          container.scrollTo({ left: 0, top: 0, behavior: 'auto' });
        });
      }
    }
  }, [canvasHeight, isFullscreen, externalFs, onChangeSimPrefs]);

  horizontalFitActionRef.current = () => {
    if (onCustomFitHorizontal) {
      onCustomFitHorizontal();
    } else {
      applyHorizontalFit2D(true);
    }
  };

  zoomStepActionRef.current = (dir: 1 | -1) => {
    if (dir > 0 && onCustomZoomIn) {
      onCustomZoomIn();
      return;
    }
    if (dir < 0 && onCustomZoomOut) {
      onCustomZoomOut();
      return;
    }
    if (!hasCustomViewport) {
      setIsAutoZoom(false);
      setZoom((prev) => {
        const step = prev >= 2 ? 0.35 : 0.15;
        const next =
          dir > 0
            ? Math.min(8.0, Math.round((prev + step) * 100) / 100)
            : Math.max(0.25, Math.round((prev - step) * 100) / 100);
        return next;
      });
    }
  };

  // Auto horizontal fit ONLY when isAutoZoom is true; preserve user's custom zoom whenever isAutoZoom is false
  const prev2DFitKeyRef = useRef<string>('');
  useEffect(() => {
    if (hasCustomViewport || !isAutoZoom) {
      prev2DFitKeyRef.current = '';
      return;
    }
    const nextKey = `${pattern.id}_${needleCols}_${repeatX}_${repeatY}_${Math.round(containerWidth)}`;
    if (prev2DFitKeyRef.current !== nextKey) {
      prev2DFitKeyRef.current = nextKey;
      applyHorizontalFit2D(false);
    }
  }, [hasCustomViewport, isAutoZoom, pattern.id, needleCols, repeatX, repeatY, containerWidth, applyHorizontalFit2D]);

  useEffect(() => {
    if (hasCustomViewport || !isAutoZoom) return;
    const handleResize = () => applyHorizontalFit2D(false);
    window.addEventListener('resize', handleResize);
    window.addEventListener('fullscreenchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('fullscreenchange', handleResize);
    };
  }, [hasCustomViewport, isAutoZoom, applyHorizontalFit2D]);

  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    if (!anchor) return;
    pendingZoomAnchorRef.current = null;
    const stageEl = fabricStageRef.current;
    const container = fabricContainerRef.current;
    if (!stageEl || !container) return;
    const newRect = stageEl.getBoundingClientRect();
    const driftX = newRect.left + anchor.cx * zoom - anchor.clientX;
    const driftY = newRect.top + anchor.cy * zoom - anchor.clientY;
    const prevLeft = container.scrollLeft;
    const prevTop = container.scrollTop;
    container.scrollLeft += driftX;
    container.scrollTop += driftY;
    const appliedX = container.scrollLeft - prevLeft;
    const appliedY = container.scrollTop - prevTop;
    const remX = driftX - appliedX;
    const remY = driftY - appliedY;
    if (Math.abs(remX) > 0.5 || Math.abs(remY) > 0.5) {
      setPan2D((p) => ({ x: p.x - remX, y: p.y - remY }));
    }
  }, [zoom]);

  // Simulation settings live purely in shared in-memory state (NO localStorage auto-save!)

  const currentGb = currentGuideBars[editingGbId] || currentGuideBars.GB3 || currentGuideBars.GB1;
  const currentThreading = Array.from({ length: needleCols }, (_, i) => {
    if (currentGb?.threadingArray && typeof currentGb.threadingArray[i] === 'boolean') {
      return currentGb.threadingArray[i];
    }
    return i % 2 === 0;
  });

  useEffect(() => {
    const binStr = currentThreading.map((b) => (b ? '1' : '0')).join('');
    setBinaryThreadingInput(binStr);
  }, [editingGbId, currentGb?.threadingArray, needleCols]);

  const drawTechnicalDiagramRef = useRef<(overrideBars?: Record<GuideBarId, GuideBarConfig>) => void>(
    () => {}
  );
  const drawFabricSimulationRef = useRef<(overrideBars?: Record<GuideBarId, GuideBarConfig>) => void>(
    () => {}
  );

  const scheduleRedraw = useCallback(
    (overrideBars?: Record<GuideBarId, GuideBarConfig>) => {
      requestAnimationFrame(() => {
        if (displayMode === 'technical' || displayMode === 'dual') {
          drawTechnicalDiagramRef.current(overrideBars);
        }
        if (displayMode === 'fabric' || displayMode === 'dual') {
          drawFabricSimulationRef.current(overrideBars);
        }
      });
    },
    [displayMode]
  );

  const handleSetNeedleBatch = useCallback(
    (indices: number[], targetState: boolean) => {
      const updatedArray = [...currentThreading];
      let changed = false;
      indices.forEach((idx) => {
        if (idx >= 0 && idx < needleCols && updatedArray[idx] !== targetState) {
          updatedArray[idx] = targetState;
          changed = true;
        }
      });
      if (!changed) return;

      const binStr = updatedArray.map((b) => (b ? '1' : '0')).join('');
      setBinaryThreadingInput(binStr);

      const updatedGb: GuideBarConfig = {
        ...currentGb,
        threadingArray: updatedArray,
        threading: 'Özel',
      };

      const newGuideBars: Record<GuideBarId, GuideBarConfig> = {
        ...currentGuideBars,
        [editingGbId]: updatedGb,
      };

      setGuideBarsState(newGuideBars);
      onChangeGuideBar(editingGbId, updatedGb);
      scheduleRedraw(newGuideBars);
    },
    [currentThreading, needleCols, currentGb, currentGuideBars, editingGbId, onChangeGuideBar, scheduleRedraw]
  );

  const handleToggleNeedle = (nIdx: number) => {
    handleSetNeedleBatch([nIdx], !currentThreading[nIdx]);
  };

  useEffect(() => {
    const handlePointerEnd = () => {
      isMouseDownRef.current = false;
      lastDragIdxRef.current = null;
    };
    window.addEventListener('mouseup', handlePointerEnd);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    return () => {
      window.removeEventListener('mouseup', handlePointerEnd);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, []);

  const handleApplyPreset = (
    preset: 'full' | 'clear' | '5-5' | '1-1' | '1-2' | '1-3' | '2-2' | '3-3' | '4-4' | '6-2' | '12-12' | 'invert'
  ) => {
    const newArr = Array.from({ length: needleCols }, (_, i) => {
      if (preset === 'full') return true;
      if (preset === 'clear') return false;
      if (preset === '5-5') return i % 10 < 5;
      if (preset === '1-1') return i % 2 === 0;
      if (preset === '1-2') return i % 3 === 0;
      if (preset === '1-3') return i % 4 === 0;
      if (preset === '2-2') return Math.floor(i / 2) % 2 === 0;
      if (preset === '3-3') return Math.floor(i / 3) % 2 === 0;
      if (preset === '4-4') return Math.floor(i / 4) % 2 === 0;
      if (preset === '6-2') return i % 8 < 6;
      if (preset === '12-12') return Math.floor(i / 12) % 2 === 0;
      if (preset === 'invert') return !currentThreading[i];
      return true;
    });

    const labelMap: Record<string, string> = {
      full: 'Full',
      clear: 'Boş',
      '5-5': '5-5',
      '1-1': '1-1',
      '1-2': '1-2',
      '1-3': '1-3',
      '2-2': '2-2',
      '3-3': '3-3',
      '4-4': '4-4',
      '6-2': '6-2',
      '12-12': '12-12',
      invert: 'Ters',
    };

    if (preset === '1-1') { setManualInCount(1); setManualOutCount(1); }
    else if (preset === '2-2') { setManualInCount(2); setManualOutCount(2); }
    else if (preset === '3-3') { setManualInCount(3); setManualOutCount(3); }
    else if (preset === '4-4') { setManualInCount(4); setManualOutCount(4); }
    else if (preset === '6-2') { setManualInCount(6); setManualOutCount(2); }
    else if (preset === '12-12') { setManualInCount(12); setManualOutCount(12); }
    else if (preset === '5-5') { setManualInCount(5); setManualOutCount(5); }

    setBinaryThreadingInput(newArr.map((b) => (b ? '1' : '0')).join(''));

    const updatedGb: GuideBarConfig = {
      ...currentGb,
      threadingArray: newArr,
      threading: labelMap[preset] || 'Özel',
    };

    const newGuideBars: Record<GuideBarId, GuideBarConfig> = {
      ...currentGuideBars,
      [editingGbId]: updatedGb,
    };

    setGuideBarsState(newGuideBars);
    onChangeGuideBar(editingGbId, updatedGb);
    scheduleRedraw(newGuideBars);
  };

  const handleApplyManualInOut = () => {
    const inCnt = Math.max(0, Math.min(96, manualInCount));
    const outCnt = Math.max(0, Math.min(96, manualOutCount));
    const cycle = Math.max(1, inCnt + outCnt);

    const newArr = Array.from({ length: needleCols }, (_, i) => {
      const mod = i % cycle;
      if (manualStartMode === 'filled') {
        return mod < inCnt;
      } else {
        // Start with Empty (Boş) needles first
        return mod >= outCnt;
      }
    });

    setBinaryThreadingInput(newArr.map((b) => (b ? '1' : '0')).join(''));

    const updatedGb: GuideBarConfig = {
      ...currentGb,
      threadingArray: newArr,
      threading: manualStartMode === 'filled' ? `${inCnt}D/${outCnt}B` : `${outCnt}B/${inCnt}D`,
    };

    const newGuideBars: Record<GuideBarId, GuideBarConfig> = {
      ...currentGuideBars,
      [editingGbId]: updatedGb,
    };

    setGuideBarsState(newGuideBars);
    onChangeGuideBar(editingGbId, updatedGb);
    scheduleRedraw(newGuideBars);
  };

  const handleApplyCustomRuleText = () => {
    const trimmed = customRuleText.trim();
    if (!trimmed) return;

    let newArr: boolean[] = [];
    if (/^[01]+$/.test(trimmed)) {
      newArr = Array.from({ length: needleCols }, (_, i) => trimmed[i % trimmed.length] === '1');
    } else {
      const parts = trimmed
        .split(/[-.,/\s]+/)
        .map((n) => parseInt(n, 10))
        .filter((n) => !isNaN(n) && n >= 0);

      if (parts.length > 0) {
        const patternUnit: boolean[] = [];
        const startFilled = manualStartMode === 'filled' && !trimmed.toLowerCase().startsWith('b');
        parts.forEach((count, idx) => {
          const isFilled = startFilled ? idx % 2 === 0 : idx % 2 === 1;
          for (let k = 0; k < count; k++) {
            patternUnit.push(isFilled);
          }
        });
        const unitLen = Math.max(1, patternUnit.length);
        newArr = Array.from({ length: needleCols }, (_, i) => patternUnit[i % unitLen]);
      }
    }

    if (newArr.length === 0) return;

    setBinaryThreadingInput(newArr.map((b) => (b ? '1' : '0')).join(''));

    const updatedGb: GuideBarConfig = {
      ...currentGb,
      threadingArray: newArr,
      threading: `Özel (${trimmed})`,
    };

    const newGuideBars: Record<GuideBarId, GuideBarConfig> = {
      ...currentGuideBars,
      [editingGbId]: updatedGb,
    };

    setGuideBarsState(newGuideBars);
    onChangeGuideBar(editingGbId, updatedGb);
    scheduleRedraw(newGuideBars);
  };

  const handleCopyThreadingToTarget = (targetId: GuideBarId | 'ALL') => {
    const srcConfig = currentGuideBars[editingGbId];
    if (!srcConfig) return;

    const updatedMap = { ...currentGuideBars };
    const targets: GuideBarId[] =
      targetId === 'ALL'
        ? activeBars.filter((id) => id !== editingGbId)
        : [targetId];

    targets.forEach((tId) => {
      const updatedGb: GuideBarConfig = {
        ...currentGuideBars[tId],
        threading: srcConfig.threading,
        threadingArray: [...currentThreading],
      };
      updatedMap[tId] = updatedGb;
      onChangeGuideBar(tId, updatedGb);
    });

    setGuideBarsState(updatedMap);
    scheduleRedraw(updatedMap);

    setCopyFeedback(
      targetId === 'ALL'
        ? `${editingGbId} dizilimi tüm aktif taraklara kopyalandı.`
        : `${editingGbId} dizilimi ${targetId} tarağına kopyalandı.`
    );
    setTimeout(() => setCopyFeedback(null), 2000);
  };

  const handleBinaryInput = (val: string) => {
    const clean = val.replace(/[^01]/g, '').slice(0, needleCols);
    setBinaryThreadingInput(clean);

    const newArr = Array.from({ length: needleCols }, (_, i) => {
      if (i < clean.length) return clean[i] === '1';
      return false;
    });

    const updatedGb: GuideBarConfig = {
      ...currentGb,
      threadingArray: newArr,
      threading: 'Özel',
    };

    const newGuideBars: Record<GuideBarId, GuideBarConfig> = {
      ...currentGuideBars,
      [editingGbId]: updatedGb,
    };

    setGuideBarsState(newGuideBars);
    onChangeGuideBar(editingGbId, updatedGb);
    scheduleRedraw(newGuideBars);
  };

  const addRow = () => {
    if (!onChangeRows) return;
    const lastRow = rows[rows.length - 1] || {
      GB1: 0,
      GB2: 0,
      GB3: 0,
      GB4: 0,
      GB5: 0,
      GB6: 0,
    };
    const newRow: PatternRow = {
      id: 'row-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      courseIndex: rows.length + 1,
      GB1: lastRow.GB1,
      GB2: lastRow.GB2,
      GB3: lastRow.GB3,
      GB4: lastRow.GB4,
      GB5: lastRow.GB5,
      GB6: lastRow.GB6,
    };
    onChangeRows([...rows, newRow]);
  };

  const deleteLastRow = () => {
    if (!onChangeRows || rows.length <= 1) return;
    onChangeRows(rows.slice(0, -1));
  };

  // Helper to draw Needle Header + Filled/Empty (Dolu/Boş) Indicator Dots on both Technical & Fabric canvases
  const drawNeedleHeaderAndThreadingDots = (
    ctx: CanvasRenderingContext2D,
    gbMap: Record<GuideBarId, GuideBarConfig>,
    barsToDisplay: GuideBarId[],
    isWhite: boolean
  ) => {
    const safeZoom = Math.max(0.2, zoom);
    const effectivePxPerNeedle = needlePitch * safeZoom;
    let needleLabelStep =
      effectivePxPerNeedle >= 38
        ? 1
        : effectivePxPerNeedle >= 20
        ? 2
        : effectivePxPerNeedle >= 10
        ? 5
        : effectivePxPerNeedle >= 5
        ? 10
        : 20;
    if (needleCols >= 100) {
      if (effectivePxPerNeedle < 9 && needleLabelStep < 10) {
        needleLabelStep = 10;
      } else if (effectivePxPerNeedle < 24 && needleLabelStep < 5) {
        needleLabelStep = 5;
      }
    }

    const labelFontPx = Math.round(Math.min(14, Math.max(9.5, 10 / Math.max(0.6, safeZoom))));
    const maxDotR = Math.max(1.3, needlePitch * 0.42);
    ctx.font = `bold ${labelFontPx}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';

    const boundaryGuard = Math.ceil(needleLabelStep * 0.65);

    for (let n = 0; n < totalNeedles; n++) {
      const nx = padX + n * needlePitch;
      const baseNeedle = n % needleCols;
      const hasNextRepeat = n - baseNeedle + needleCols < totalNeedles;
      const tooCloseToNextRepeatStart =
        hasNextRepeat && baseNeedle > 0 && needleCols - baseNeedle < boundaryGuard;
      const shouldLabel = baseNeedle % needleLabelStep === 0 && !tooCloseToNextRepeatStart;

      if (shouldLabel) {
        ctx.fillStyle =
          baseNeedle === 0 && n > 0
            ? isWhite
              ? '#0284c7'
              : '#38bdf8'
            : isWhite
            ? '#475569'
            : '#94a3b8';
        ctx.fillText(`İ${baseNeedle}`, nx, startY - 47);
      } else if (needleLabelStep > 1) {
        ctx.fillStyle = isWhite ? 'rgba(71,85,105,0.35)' : 'rgba(148,163,184,0.35)';
        ctx.fillRect(nx - 0.5, startY - 51, 1, 4);
      }

      barsToDisplay.forEach((gbId, gbIdx) => {
        const gb = gbMap[gbId];
        if (!gb) return;
        const barOpacity = Math.max(0.1, Math.min(1.0, gb.opacity ?? 1.0));
        const isThreaded =
          gb.threadingArray && typeof gb.threadingArray[baseNeedle] === 'boolean'
            ? gb.threadingArray[baseNeedle]
            : baseNeedle % 2 === 0;
        const py = startY - 34 + gbIdx * 8.5;
        const isEdited = gbId === editingGbId;
        const rawRadius = isEdited ? (isThreaded ? 4 : 2.8) : isThreaded ? 2.8 : 1.8;
        const dotRadius = Math.min(maxDotR, rawRadius);

        ctx.save();
        ctx.globalAlpha = barOpacity;
        ctx.fillStyle = isThreaded ? gb.color : isWhite ? '#e2e8f0' : '#1e293b';
        ctx.beginPath();
        ctx.arc(nx, py, dotRadius, 0, Math.PI * 2);
        ctx.fill();

        if (isThreaded) {
          ctx.strokeStyle = isEdited ? '#ffffff' : isWhite ? '#0f172a' : '#ffffff';
          ctx.lineWidth = isEdited ? 1.2 : 0.65;
          ctx.stroke();
        } else if (isEdited) {
          ctx.strokeStyle = '#f87171';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
        ctx.restore();
      });
    }
  };

  const drawTechnicalDiagram = (overrideGuideBars?: Record<GuideBarId, GuideBarConfig>) => {
    if (displayMode !== 'dual' && displayMode !== 'technical') return;

    const canvas = technicalCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const gbMap = overrideGuideBars || guideBarsState || pattern.guideBars;
    const { isLight: isWhite } = drawCanvasBackdrop({
      ctx,
      width: canvas.width,
      height: canvas.height,
      style: backdropStyle,
      stepInterval,
      originX: padX,
      originY: startY,
      colStepPx: needlePitch,
      rowStepPx: coursePitch,
      cols: totalNeedles,
      rows: totalCourses,
    });

    const barsToDisplay = isolateActiveBar
      ? [editingGbId]
      : activeBars.filter((id) => visibleBars[id] !== false);

    // Draw needle numbers & Dolu/Boş dots
    drawNeedleHeaderAndThreadingDots(ctx, gbMap, barsToDisplay, isWhite);

    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    for (let c = 0; c < totalCourses; c++) {
      const cy = startY + c * coursePitch;
      const courseNum = c + 1;
      ctx.fillStyle =
        c % Math.max(1, displayRows.length) === 0 ? (isWhite ? '#0284c7' : '#38bdf8') : '#64748b';
      ctx.textAlign = 'right';
      ctx.fillText(`K${courseNum}`, padX - 12, cy + coursePitch / 2 + 4);
      ctx.textAlign = 'left';
      ctx.fillText(
        `K${courseNum}`,
        padX + (totalNeedles - 1) * needlePitch + 12,
        cy + coursePitch / 2 + 4
      );
    }

    ctx.fillStyle = isWhite ? '#94a3b8' : '#334155';
    ctx.beginPath();
    for (let c = 0; c < totalCourses; c++) {
      const cy = startY + c * coursePitch + coursePitch / 2;
      for (let n = 0; n < totalNeedles; n++) {
        const nx = padX + n * needlePitch;
        ctx.moveTo(nx + 2.5, cy);
        ctx.arc(nx, cy, 2.5, 0, Math.PI * 2);
      }
    }
    ctx.fill();

    if (activeBars.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Lütfen en az bir tarak (GB) aktif edin.', canvas.width / 2, canvas.height / 2);
      return;
    }

    // Sort bars according to custom zIndex layer order (1: back, 6: front)
    const sortedBarsForTech = [...barsToDisplay].sort((a, b) => {
      if (a === editingGbId) return 1;
      if (b === editingGbId) return -1;
      const zA = gbMap[a]?.zIndex ?? (parseInt(a.replace('GB', ''), 10) || 1);
      const zB = gbMap[b]?.zIndex ?? (parseInt(b.replace('GB', ''), 10) || 1);
      return zA - zB;
    });

    sortedBarsForTech.forEach((gbId, gbIdx) => {
      const gb = gbMap[gbId];
      if (!gb) return;
      const isEdited = gbId === editingGbId;
      const gbColor = gb.color;
      const barOpacity = Math.max(0.1, Math.min(1.0, gb.opacity ?? 1.0));
      const lineStyle = gb.lineStyle || 'solid';
      const offsetGbX = isolateActiveBar ? 0 : (gbIdx - (sortedBarsForTech.length - 1) / 2) * 5;

      ctx.strokeStyle = gbColor;
      ctx.fillStyle = gbColor;
      ctx.lineWidth = isEdited ? 3.0 : 1.8;

      const threadedGuides: number[] = [];
      for (let n = 0; n < totalNeedles; n++) {
        const baseN = n % needleCols;
        const isThreaded =
          gb.threadingArray && typeof gb.threadingArray[baseN] === 'boolean'
            ? gb.threadingArray[baseN]
            : baseN % 2 === 0;
        if (isThreaded) threadedGuides.push(n);
      }

      threadedGuides.forEach((g) => {
        for (let rep = 0; rep < displayRepeatY; rep++) {
          displayRows.forEach((row, rIdx) => {
            const c = rep * displayRows.length + rIdx;
            const shift = row[gbId] || 0;
            const targetNeedle = g + shift;

            if (targetNeedle >= 0 && targetNeedle < totalNeedles) {
              const px = padX + targetNeedle * needlePitch + offsetGbX;
              const py = startY + c * coursePitch + coursePitch / 2;

              if (c > 0) {
                const prevRow = rIdx === 0 ? displayRows[displayRows.length - 1] : displayRows[rIdx - 1];
                const prevShift = prevRow[gbId] || 0;
                const prevNeedle = g + prevShift;
                if (prevNeedle >= 0 && prevNeedle < totalNeedles) {
                  const prevX = padX + prevNeedle * needlePitch + offsetGbX;
                  const prevY = startY + (c - 1) * coursePitch + coursePitch / 2;

                  const isSkipped = row.skips?.[gbId] ?? false;

                  ctx.save();
                  ctx.strokeStyle = gbColor;
                  ctx.lineWidth = isEdited ? (isSkipped ? 1.6 : 3.0) : (isSkipped ? 1.0 : 1.8);
                  ctx.globalAlpha = isSkipped ? 0.20 : barOpacity;
                  
                  if (isSkipped) {
                    ctx.setLineDash([5, 4]);
                  } else if (lineStyle === 'dashed') {
                    ctx.setLineDash([10, 7]);
                  } else if (lineStyle === 'long-dash') {
                    ctx.setLineDash([18, 9]);
                  } else if (lineStyle === 'dotted') {
                    ctx.setLineDash([3, 7]);
                  } else if (lineStyle === 'dash-dot') {
                    ctx.setLineDash([14, 6, 3, 6]);
                  } else if (lineStyle === 'dash-dot-dot') {
                    ctx.setLineDash([14, 5, 3, 5, 3, 5]);
                  } else {
                    ctx.setLineDash([]);
                  }

                  ctx.beginPath();
                  ctx.moveTo(prevX, prevY);
                  ctx.lineTo(px, py);
                  ctx.stroke();
                  ctx.restore();
                }
              }
            }
          });
        }

        for (let rep = 0; rep < displayRepeatY; rep++) {
          displayRows.forEach((row, rIdx) => {
            const c = rep * displayRows.length + rIdx;
            const shift = row[gbId] || 0;
            const targetNeedle = g + shift;

            if (targetNeedle >= 0 && targetNeedle < totalNeedles) {
              const px = padX + targetNeedle * needlePitch + offsetGbX;
              const py = startY + c * coursePitch + coursePitch / 2;

              ctx.save();
              ctx.globalAlpha = barOpacity;
              ctx.beginPath();
              ctx.arc(px, py, isEdited ? 4.5 : 3.2, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = isEdited ? '#ffffff' : '#0f172a';
              ctx.lineWidth = isEdited ? 1.5 : 1;
              ctx.stroke();
              ctx.restore();
            }
          });
        }
      });

      if (showStepNumbers) {
        for (let rep = 0; rep < repeatY; rep++) {
          rows.forEach((row, rIdx) => {
            const c = rep * rows.length + rIdx;
            const shift = row[gbId] || 0;

            let prevShift = shift;
            if (c > 0) {
              const prevRow = rIdx === 0 ? rows[rows.length - 1] : rows[rIdx - 1];
              prevShift = prevRow[gbId] || 0;
            }
            const stepDiff = shift - prevShift;
            const stepText = stepDiff === 0 ? '0' : stepDiff > 0 ? `+${stepDiff}` : `${stepDiff}`;

            if (threadedGuides.length > 0 && c > 0 && Math.abs(stepDiff) > 0) {
              const firstGuide = threadedGuides[0];
              const targetNeedle = firstGuide + shift;
              if (targetNeedle >= 0 && targetNeedle < totalNeedles) {
                const px = padX + targetNeedle * needlePitch + offsetGbX;
                const py = startY + c * coursePitch + coursePitch / 2;

                ctx.fillStyle = '#f8fafc';
                ctx.font = 'bold 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'left';
                ctx.fillText(`Δ:${stepText}`, px + 6, py - 3);
              }
            }
          });
        }
      }
    });

    // Draw guide bar lateral gaps (Taraklar Arası Yanal Fark / ΔTarak) per course row
    if (showBarGaps && barsToDisplay.length >= 2) {
      for (let rep = 0; rep < repeatY; rep++) {
        rows.forEach((row, rIdx) => {
          const c = rep * rows.length + rIdx;
          const cy = startY + c * coursePitch + coursePitch / 2;

          const gb1 = barsToDisplay[0];
          const gb2 = barsToDisplay[1];
          const shift1 = row[gb1] || 0;
          const shift2 = row[gb2] || 0;
          const gap = Math.abs(shift1 - shift2);

          ctx.fillStyle = isWhite ? '#0284c7' : '#38bdf8';
          ctx.font = 'bold 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`Δ${gb1}-${gb2}:${gap}i`, padX + (totalNeedles - 1) * needlePitch + 32, cy - 2);
        });
      }
    }

    // Draw empty loop count per course row if showEmptyLoopInfo is enabled
    if (showEmptyLoopInfo) {
      for (let rep = 0; rep < repeatY; rep++) {
        rows.forEach((row, rIdx) => {
          const c = rep * rows.length + rIdx;
          const cy = startY + c * coursePitch + coursePitch / 2;

          let emptyCount = 0;
          for (let n = 0; n < totalNeedles; n++) {
            let hasThread = false;
            barsToDisplay.forEach((gbId) => {
              const gb = gbMap[gbId];
              if (!gb) return;
              const shift = row[gbId] || 0;
              const baseG = (n - shift + totalNeedles * 10) % needleCols;
              const isTh =
                gb.threadingArray && typeof gb.threadingArray[baseG] === 'boolean'
                  ? gb.threadingArray[baseG]
                  : baseG % 2 === 0;
              if (isTh) hasThread = true;
            });
            if (!hasThread) emptyCount++;
          }

          if (emptyCount > 0) {
            ctx.fillStyle = isWhite ? '#e11d48' : '#fb7185';
            ctx.font = 'bold 9px "JetBrains Mono", monospace';
            ctx.textAlign = 'right';
            ctx.fillText(`Boş:${emptyCount}`, padX - 32, cy - 2);
          }
        });
      }
    }
  };

  const drawFabricSimulationCanvas2D = (
    overrideGuideBars?: Record<GuideBarId, GuideBarConfig>
  ) => {
    if (displayMode !== 'dual' && displayMode !== 'fabric') return;

    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const rawDpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const maxDim = Math.max(1, fabricCanvasWidth, canvasHeight);
    const canvasScale = Math.min(rawDpr, 8192 / maxDim);
    const targetW = Math.max(1, Math.round(fabricCanvasWidth * canvasScale));
    const targetH = Math.max(1, Math.round(canvasHeight * canvasScale));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(canvasScale, 0, 0, canvasScale, 0, 0);
    ctx.clearRect(0, 0, fabricCanvasWidth, canvasHeight);

    const gbMap = overrideGuideBars || guideBarsState || pattern.guideBars;
    const { isLight } = drawCanvasBackdrop({
      ctx,
      width: fabricCanvasWidth,
      height: canvasHeight,
      style: backdropStyle,
      stepInterval,
      originX: padX,
      originY: startY,
      colStepPx: needlePitch,
      rowStepPx: coursePitch,
      cols: totalNeedles,
      rows: totalCourses,
    });

    const activeAndVisibleBars = isolateActiveBar
      ? [editingGbId]
      : activeBars.filter((id) => visibleBars[id] !== false);

    if (activeAndVisibleBars.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        'Lütfen en az bir aktif tarak görünürlüğünü açın.',
        fabricCanvasWidth / 2,
        canvasHeight / 2
      );
      return;
    }

    // Draw needle numbers & Dolu/Boş threading indicator dots on Fabric Simulation
    drawNeedleHeaderAndThreadingDots(ctx, gbMap, activeAndVisibleBars, isLight);

    const yarnPresent = new Uint8Array(totalCourses * totalNeedles);
    const editingYarnPresent = new Uint8Array(totalCourses * totalNeedles);
    const { bundles: fourStepBundles, barModes: activeBarModes } = fourStepContext;
    const baseBundlesLen = fourStepBundles.length;

    activeAndVisibleBars.forEach((gbId) => {
      const gb = gbMap[gbId];
      if (!gb || baseBundlesLen === 0) return;
      const tArr = gb.threadingArray;
      const isEditingBar = gbId === editingGbId;
      const barMode: StitchLoopMode = activeBarModes[gbId] || 'double_bed';

      for (let rep = 0; rep < displayRepeatY; rep++) {
        fourStepBundles.forEach((bundle, bIdx) => {
          const c = rep * baseBundlesLen + bIdx;
          const s1 = bundle.s1[gbId] ?? 0;
          const s2 = bundle.s2[gbId] ?? s1;
          const s3 = bundle.s3[gbId] ?? s2;
          const s4 = bundle.s4[gbId] ?? s3;
          const shift =
            barMode === 'back_bed'
              ? Math.round((s3 + s4) * 0.5)
              : Math.round((s1 + s2) * 0.5);

          for (let g = 0; g < totalNeedles; g++) {
            const baseG = g % needleCols;
            const isThreaded =
              tArr && typeof tArr[baseG] === 'boolean' ? tArr[baseG] : baseG % 2 === 0;
            if (isThreaded) {
              const actualNeedle = g + shift;
              if (actualNeedle >= 0 && actualNeedle < totalNeedles) {
                const idx = c * totalNeedles + actualNeedle;
                yarnPresent[idx] = 1;
                if (isEditingBar) {
                  editingYarnPresent[idx] = 1;
                }
              }
            }
          }
        });
      }
    });

    // Mesh pores rendering (No text badge banner overlay!)
    if (showPoreMesh) {
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 2]);

      ctx.beginPath();
      for (let c = 0; c < totalCourses; c++) {
        const poreCy = startY + c * coursePitch + coursePitch / 2;
        for (let n = 0; n < totalNeedles; n++) {
          const idx = c * totalNeedles + n;
          const hasYarn = isolateActiveBar ? editingYarnPresent[idx] : yarnPresent[idx];
          if (!hasYarn) {
            const poreCx = padX + n * needlePitch;
            ctx.moveTo(poreCx + needlePitch * 0.38, poreCy);
            ctx.ellipse(
              poreCx,
              poreCy,
              needlePitch * 0.38,
              coursePitch * 0.32,
              0,
              0,
              Math.PI * 2
            );
          }
        }
      }
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.setLineDash([]);
      ctx.beginPath();
      for (let c = 0; c < totalCourses; c++) {
        const poreCy = startY + c * coursePitch + coursePitch / 2;
        for (let n = 0; n < totalNeedles; n++) {
          const idx = c * totalNeedles + n;
          const hasYarn = isolateActiveBar ? editingYarnPresent[idx] : yarnPresent[idx];
          if (!hasYarn) {
            const poreCx = padX + n * needlePitch;
            ctx.moveTo(poreCx - 3.5, poreCy);
            ctx.lineTo(poreCx + 3.5, poreCy);
            ctx.moveTo(poreCx, poreCy - 3.5);
            ctx.lineTo(poreCx, poreCy + 3.5);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Draw background needle dots across grid if showNeedleDots is enabled
    if (showNeedleDots) {
      ctx.save();
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.beginPath();
      for (let c = 0; c < totalCourses; c++) {
        const cy = startY + c * coursePitch + coursePitch / 2;
        for (let n = 0; n < totalNeedles; n++) {
          const nx = padX + n * needlePitch;
          ctx.moveTo(nx + 2, cy);
          ctx.arc(nx, cy, 2.0, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      ctx.restore();
    }

    const sortedBars = [...activeAndVisibleBars].sort((a, b) => {
      if (a === editingGbId) return 1;
      if (b === editingGbId) return -1;
      const zA = gbMap[a]?.zIndex ?? (parseInt(a.replace('GB', ''), 10) || 1);
      const zB = gbMap[b]?.zIndex ?? (parseInt(b.replace('GB', ''), 10) || 1);
      return zA - zB;
    });

    const yarnScale = Math.max(0.2, Math.min(2.0, simPrefs?.yarnThicknessScale ?? 0.55));
    const hasRevealClip =
      typeof effectiveCourseProgress === 'number' && Number.isFinite(effectiveCourseProgress);
    const clipMaxY = hasRevealClip
      ? startY + Math.max(0, effectiveCourseProgress as number) * coursePitch
      : Infinity;

    const loopHalfW2D = Math.min(needlePitch * 0.27, 5.4);
    const loopH2D = Math.min(coursePitch * 0.32, 6.4);

    sortedBars.forEach((gbId) => {
      const gb = gbMap[gbId];
      if (!gb || baseBundlesLen === 0) return;
      const isEdited = gbId === editingGbId;
      const barOpacity = Math.max(0.1, Math.min(1.0, gb.opacity ?? 1.0));
      const lineStyle = gb.lineStyle || 'solid';
      const barMode: StitchLoopMode = activeBarModes[gbId] || 'double_bed';
      const yarnRadius = Math.max(
        0.65,
        Math.min(4.2, (0.85 + (gb.dtex || 150) / 140 + (isEdited ? 0.3 : 0)) * yarnScale)
      );
      const threadingArr =
        gb.threadingArray || Array.from({ length: needleCols }, (_, i) => i % 2 === 0);

      const drawCanvasCrown = (
        cx: number,
        cy: number,
        closedLoop: boolean,
        widthMult: number,
        heightMult: number,
        alphaScale: number
      ) => {
        const hw = loopHalfW2D * widthMult;
        const lh = loopH2D * heightMult;
        const baseLy = cy + lh * 0.36;
        const midLy = cy - lh * 0.44;
        const topLy = cy - lh * 0.86;
        const lx0 = closedLoop ? cx + hw * 0.34 : cx - hw;
        const rx0 = closedLoop ? cx - hw * 0.34 : cx + hw;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const crownLw = Math.max(1.05, yarnRadius * 1.32);
        const crownAlpha =
          (visualStyle === 'inlay_focus'
            ? 0.25 * barOpacity
            : visualStyle === 'technical_centerline'
            ? 0.35 * barOpacity
            : barOpacity) * alphaScale;
        ctx.setLineDash([]);

        const traceCrownPath = (ox = 0, oy = 0) => {
          ctx.beginPath();
          ctx.moveTo(lx0 + ox, baseLy + oy);
          ctx.lineTo(cx - hw * 0.78 + ox, midLy + oy);
          ctx.lineTo(cx - hw * 0.32 + ox, topLy + oy);
          ctx.lineTo(cx + hw * 0.32 + ox, topLy + oy);
          ctx.lineTo(cx + hw * 0.78 + ox, midLy + oy);
          ctx.lineTo(rx0 + ox, baseLy + oy);
        };

        // AO drop shadow + crisp dark contour outline separating overlap crown from underlap legs
        if (visualStyle === 'realistic_twist' || visualStyle === 'loop_topology') {
          ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.26)' : 'rgba(2, 5, 11, 0.56)';
          ctx.lineWidth = crownLw + 1.6;
          ctx.globalAlpha = crownAlpha;
          traceCrownPath(1.1, 1.35);
          ctx.stroke();

          ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.55)' : 'rgba(4, 7, 14, 0.78)';
          ctx.lineWidth = crownLw + 1.2;
          ctx.globalAlpha = crownAlpha;
          traceCrownPath(0, 0);
          ctx.stroke();
        }

        ctx.strokeStyle =
          visualStyle === 'loop_topology' && !closedLoop ? '#7dd3fc' : gb.color;
        ctx.lineWidth = crownLw;
        ctx.globalAlpha = crownAlpha;
        traceCrownPath(0, 0);
        ctx.stroke();

        // Subtle crossed-neck AO bridge dot for closed loops
        if (closedLoop && (visualStyle === 'realistic_twist' || visualStyle === 'loop_topology')) {
          ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.35)' : 'rgba(2, 6, 14, 0.58)';
          ctx.globalAlpha = crownAlpha;
          ctx.beginPath();
          ctx.arc(cx, cy + lh * 0.14, Math.max(1.1, crownLw * 0.42), 0, Math.PI * 2);
          ctx.fill();
        }

        if (visualStyle === 'technical_centerline') {
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 0.9;
          ctx.globalAlpha = 0.9;
          traceCrownPath(0, 0);
          ctx.stroke();
        }
        ctx.restore();
      };

      for (let g = 0; g < totalNeedles; g++) {
        const baseG = g % needleCols;
        if (!threadingArr[baseG]) continue;

        let prevX: number | null = null;
        let prevY: number | null = null;

        // 1. Draw yarn segments & mode-specific stitch crowns from 4-step bundles
        for (let rep = 0; rep < displayRepeatY; rep++) {
          fourStepBundles.forEach((bundle, bIdx) => {
            const nextBundle = fourStepBundles[(bIdx + 1) % baseBundlesLen];
            const c = rep * baseBundlesLen + bIdx;

            const s1 = bundle.s1[gbId] ?? 0;
            const s2 = bundle.s2[gbId] ?? s1;
            const s3 = bundle.s3[gbId] ?? s2;
            const s4 = bundle.s4[gbId] ?? s3;
            const nextS1 = nextBundle.s1[gbId] ?? s1;
            const nextS3 = nextBundle.s3[gbId] ?? nextS1;

            const topo = resolveStitchLoopTopology(barMode, s1, s2, s3, s4, nextS1, nextS3);
            const isSkipped = topo.isInlayOrSkip;
            const isClosed = topo.hasFrontOverlap ? topo.isFrontClosed : topo.isBackClosed;
            const primaryShift = topo.hasFrontOverlap
              ? topo.frontCenterStep
              : topo.hasBackOverlap
              ? topo.backCenterStep
              : (topo.inlayStartStep + topo.inlayEndStep) * 0.5;
            const actualNeedle = g + primaryShift;

            if (actualNeedle < -1 || actualNeedle > totalNeedles) {
              prevX = null;
              prevY = null;
              return;
            }

            const x = padX + actualNeedle * needlePitch;
            const y = startY + c * coursePitch + coursePitch / 2;

            if (prevX !== null && prevY !== null && prevY < clipMaxY) {
              let endX = x;
              let endY = y;
              if (y > clipMaxY && y > prevY) {
                const tClip = Math.max(0, Math.min(1, (clipMaxY - prevY) / (y - prevY)));
                endX = prevX + (x - prevX) * tClip;
                endY = clipMaxY;
              }

              ctx.save();
              ctx.lineCap = 'round';

              let strokeColor = gb.color;
              let lw = isSkipped
                ? Math.max(0.85, yarnRadius * 1.05)
                : Math.max(1.1, yarnRadius * 1.65);
              let alpha = isSkipped ? 0.4 : barOpacity;

              if (visualStyle === 'technical_centerline') {
                alpha = isSkipped ? 0.22 : 0.35 * barOpacity;
              } else if (visualStyle === 'inlay_focus') {
                if (isSkipped) {
                  alpha = 1.0;
                  lw = Math.max(2.0, yarnRadius * 2.1);
                } else {
                  alpha = 0.25 * barOpacity;
                }
              } else if (visualStyle === 'xray_wireframe') {
                lw = Math.max(0.8, yarnRadius * 0.75);
                alpha = isSkipped ? 0.42 : 0.88 * barOpacity;
              } else if (visualStyle === 'loop_topology') {
                if (isSkipped) {
                  strokeColor = '#f59e0b';
                  alpha = 0.9;
                } else if (!isClosed) {
                  alpha = 0.78 * barOpacity;
                }
              }

              // Ambient occlusion drop shadow + crisp dark contour outline separating overlap/underlap legs
              if (
                (visualStyle === 'realistic_twist' || visualStyle === 'loop_topology') &&
                !isSkipped
              ) {
                ctx.save();
                ctx.setLineDash([]);
                ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.22)' : 'rgba(3, 6, 13, 0.52)';
                ctx.lineWidth = lw + 1.5;
                ctx.globalAlpha = barOpacity;
                ctx.beginPath();
                ctx.moveTo(prevX + 1.2, prevY + 1.4);
                ctx.lineTo(endX + 1.2, endY + 1.4);
                ctx.stroke();

                ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.48)' : 'rgba(5, 8, 16, 0.72)';
                ctx.lineWidth = lw + 1.15;
                ctx.globalAlpha = barOpacity;
                ctx.beginPath();
                ctx.moveTo(prevX, prevY);
                ctx.lineTo(endX, endY);
                ctx.stroke();
                ctx.restore();
              }

              ctx.strokeStyle = strokeColor;
              ctx.lineWidth = lw;
              ctx.globalAlpha = alpha;

              if (isSkipped && visualStyle !== 'inlay_focus') {
                ctx.setLineDash([5, 4]);
              } else if (lineStyle === 'dashed') {
                ctx.setLineDash([10, 7]);
              } else if (lineStyle === 'long-dash') {
                ctx.setLineDash([18, 9]);
              } else if (lineStyle === 'dotted') {
                ctx.setLineDash([3, 7]);
              } else if (lineStyle === 'dash-dot') {
                ctx.setLineDash([14, 6, 3, 6]);
              } else if (lineStyle === 'dash-dot-dot') {
                ctx.setLineDash([14, 5, 3, 5, 3, 5]);
              } else {
                ctx.setLineDash([]);
              }

              ctx.beginPath();
              ctx.moveTo(prevX, prevY);
              ctx.lineTo(endX, endY);
              ctx.stroke();

              // Crisp luminous centerline axis in technical_centerline mode
              if (visualStyle === 'technical_centerline') {
                ctx.setLineDash([]);
                ctx.strokeStyle = '#f8fafc';
                ctx.lineWidth = 1.05;
                ctx.globalAlpha = isSkipped ? 0.5 : 0.92;
                ctx.beginPath();
                ctx.moveTo(prevX, prevY);
                ctx.lineTo(endX, endY);
                ctx.stroke();
              }

              ctx.restore();
            }

            prevX = x;
            prevY = y;

            if (y > clipMaxY) return;

            if (
              !isSkipped &&
              (needlePitch * Math.max(1, zoom) >= 8 || needlePitch >= 5.5) &&
              visualStyle !== 'xray_wireframe'
            ) {
              if (topo.hasFrontOverlap) {
                const fPx = padX + (g + topo.frontCenterStep) * needlePitch;
                const fPy = topo.hasBackOverlap ? y - coursePitch * 0.1 : y;
                drawCanvasCrown(
                  fPx,
                  fPy,
                  topo.isFrontClosed,
                  topo.widthScale,
                  barMode === 'pillar' ? 1.12 : 1.0,
                  1.0
                );
                if (topo.pileAmplitude > 0) {
                  drawCanvasCrown(
                    fPx,
                    fPy - loopH2D * 0.28,
                    true,
                    1.14,
                    1.35 + topo.pileAmplitude * 0.12,
                    0.88
                  );
                }
              }
              if (topo.hasBackOverlap) {
                const bPx = padX + (g + topo.backCenterStep) * needlePitch;
                const bPy = topo.hasFrontOverlap ? y + coursePitch * 0.16 : y;
                drawCanvasCrown(
                  bPx,
                  bPy,
                  topo.isBackClosed,
                  topo.widthScale * 0.92,
                  0.92,
                  topo.hasFrontOverlap ? 0.68 : 0.95
                );
              }
            }
          });
        }

        // 2. Draw circular needle node dots (and topology / wireframe node indicators)
        const shouldDrawNodes =
          showNeedleDots ||
          visualStyle === 'xray_wireframe' ||
          visualStyle === 'loop_topology';
        if (shouldDrawNodes) {
          for (let rep = 0; rep < displayRepeatY; rep++) {
            fourStepBundles.forEach((bundle, bIdx) => {
              const nextBundle = fourStepBundles[(bIdx + 1) % baseBundlesLen];
              const c = rep * baseBundlesLen + bIdx;
              const s1 = bundle.s1[gbId] ?? 0;
              const s2 = bundle.s2[gbId] ?? s1;
              const s3 = bundle.s3[gbId] ?? s2;
              const s4 = bundle.s4[gbId] ?? s3;
              const nextS1 = nextBundle.s1[gbId] ?? s1;
              const nextS3 = nextBundle.s3[gbId] ?? nextS1;
              const topo = resolveStitchLoopTopology(barMode, s1, s2, s3, s4, nextS1, nextS3);
              const primaryShift = topo.hasFrontOverlap
                ? topo.frontCenterStep
                : topo.hasBackOverlap
                ? topo.backCenterStep
                : (topo.inlayStartStep + topo.inlayEndStep) * 0.5;
              const actualNeedle = g + primaryShift;

              if (actualNeedle >= 0 && actualNeedle < totalNeedles) {
                const x = padX + actualNeedle * needlePitch;
                const y = startY + c * coursePitch + coursePitch / 2;
                if (y > clipMaxY) return;

                const isSkipped = topo.isInlayOrSkip;
                const isClosed = topo.hasFrontOverlap ? topo.isFrontClosed : topo.isBackClosed;
                const nodeRadius =
                  visualStyle === 'xray_wireframe'
                    ? Math.max(2.0, Math.min(3.8, yarnRadius * 0.95))
                    : Math.max(1.5, Math.min(3.4, yarnRadius * 0.88));

                ctx.save();
                ctx.globalAlpha =
                  visualStyle === 'inlay_focus'
                    ? isSkipped
                      ? 0.96
                      : 0.25
                    : visualStyle === 'technical_centerline'
                    ? 0.45
                    : isSkipped
                    ? 0.35
                    : barOpacity;

                ctx.beginPath();
                ctx.arc(x, y, nodeRadius, 0, Math.PI * 2);
                ctx.fillStyle =
                  visualStyle === 'loop_topology'
                    ? isSkipped
                      ? '#f59e0b'
                      : isClosed
                      ? '#34d399'
                      : '#7dd3fc'
                    : gb.color;
                ctx.fill();

                ctx.strokeStyle = isEdited ? 'rgba(255, 255, 255, 0.85)' : 'rgba(255, 255, 255, 0.45)';
                ctx.lineWidth = isEdited ? 1.4 : 1.0;
                ctx.stroke();

                ctx.restore();
              }
            });
          }
        }
      }
    });

    // Glowing horizontal active-course scanline in Canvas2D mode
    if (hasRevealClip && Number.isFinite(clipMaxY)) {
      const leftScanX = Math.max(6, padX - 18);
      const rightScanX = padX + (totalNeedles - 1) * needlePitch + 18;
      ctx.save();
      const grad = ctx.createLinearGradient(0, clipMaxY - 12, 0, clipMaxY + 4);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.75, 'rgba(56, 189, 248, 0.26)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(leftScanX, clipMaxY - 12, rightScanX - leftScanX, 16);

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(leftScanX, clipMaxY);
      ctx.lineTo(rightScanX, clipMaxY);
      ctx.stroke();
      ctx.restore();
    }

    // Balanced Course Indicators on Left and Right
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
    const safeZoom = Math.max(0.2, zoom);
    const labelStep = totalCourses <= 16 ? 1 : coursePitch * safeZoom < 14 ? 5 : 2;
    for (let c = 0; c < totalCourses; c += labelStep) {
      const cy = startY + c * coursePitch + coursePitch / 2;
      ctx.textAlign = 'right';
      ctx.fillText(`K${c + 1}`, padX - 10, cy + 3);
      ctx.textAlign = 'left';
      ctx.fillText(`K${c + 1}`, padX + (totalNeedles - 1) * needlePitch + 10, cy + 3);
    }
  };

  // Lightweight 2D HUD overlay for crisp needle numbers, threading dots, K-course labels & active scanline badge over WebGPU canvas
  const drawFabricTechnicalOverlay = (
    gbMap: Record<GuideBarId, GuideBarConfig>,
    activeAndVisibleBars: GuideBarId[]
  ) => {
    const overlay = fabricOverlayCanvasRef.current;
    if (!overlay) return;
    const rawDpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const maxDim = Math.max(1, fabricCanvasWidth, canvasHeight);
    const overlayScale = Math.min(rawDpr, 8192 / maxDim);
    const targetW = Math.max(1, Math.round(fabricCanvasWidth * overlayScale));
    const targetH = Math.max(1, Math.round(canvasHeight * overlayScale));
    if (overlay.width !== targetW || overlay.height !== targetH) {
      overlay.width = targetW;
      overlay.height = targetH;
    }
    const ctx = overlay.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(overlayScale, 0, 0, overlayScale, 0, 0);
    ctx.clearRect(0, 0, fabricCanvasWidth, canvasHeight);
    if (activeAndVisibleBars.length === 0) return;

    const isLight = isActiveThemeLight();
    drawNeedleHeaderAndThreadingDots(ctx, gbMap, activeAndVisibleBars, isLight);

    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
    const safeZoom = Math.max(0.2, zoom);
    const labelStep = totalCourses <= 16 ? 1 : coursePitch * safeZoom < 14 ? 5 : 2;
    for (let c = 0; c < totalCourses; c += labelStep) {
      const cy = startY + c * coursePitch + coursePitch / 2;
      ctx.textAlign = 'right';
      ctx.fillText(`K${c + 1}`, padX - 10, cy + 3);
      ctx.textAlign = 'left';
      ctx.fillText(`K${c + 1}`, padX + (totalNeedles - 1) * needlePitch + 10, cy + 3);
    }

    // Active course indicator marker right beside the glowing scanline
    if (typeof effectiveCourseProgress === 'number' && Number.isFinite(effectiveCourseProgress)) {
      const scanY = startY + Math.max(0, effectiveCourseProgress) * coursePitch;
      const badgeNum = Math.max(1, Math.min(totalCourses, Math.ceil(effectiveCourseProgress)));
      const label = `K${badgeNum}`;
      ctx.save();
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      const tw = ctx.measureText(label).width;
      const bx = Math.max(2, padX - tw - 16);
      const by = scanY - 8;
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.roundRect?.(bx, by, tw + 10, 16, 4);
      if (!ctx.roundRect) ctx.rect(bx, by, tw + 10, 16);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(label, bx + 5, by + 11.5);
      ctx.restore();
    }
  };

  // Initialize Unified GPU 2D renderer (WebGPU primary -> WebGL2 GPU secondary) whenever Kumaş 2D is active
  useEffect(() => {
    const wantsFabric = !hasCustomViewport;
    if (!wantsFabric || !webgpuSupport.supported) {
      if (webgpuRendererRef.current) {
        webgpuRendererRef.current.destroy();
        webgpuRendererRef.current = null;
      }
      setWebgpuReady(false);
      setActiveGpuBackend('none');
      setWebgpuDrawInfo((prev) => (prev.active ? { active: false, drawMs: 0, segmentCount: 0 } : prev));
      return;
    }

    const gpuCanvas = webgpuCanvasRef.current;
    if (!gpuCanvas) return;

    let cancelled = false;
    const renderer = new UnifiedGpu2DRenderer();
    webgpuRendererRef.current = renderer;

    renderer
      .init(gpuCanvas, webgpuSupport.backend || 'webgpu')
      .then(({ ok, backend }) => {
        if (cancelled) {
          renderer.destroy();
          return;
        }
        setWebgpuReady(ok);
        setActiveGpuBackend(ok ? backend : 'none');
        if (!ok) {
          setWebgpuDrawInfo({ active: false, drawMs: 0, segmentCount: 0 });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWebgpuReady(false);
          setActiveGpuBackend('none');
          setWebgpuDrawInfo({ active: false, drawMs: 0, segmentCount: 0 });
        }
      });

    return () => {
      cancelled = true;
      renderer.destroy();
      if (webgpuRendererRef.current === renderer) {
        webgpuRendererRef.current = null;
      }
      setWebgpuReady(false);
      setActiveGpuBackend('none');
    };
  }, [hasCustomViewport, webgpuSupport.supported, webgpuSupport.backend]);

  const drawFabricSimulation = (overrideGuideBars?: Record<GuideBarId, GuideBarConfig>) => {
    if (hasCustomViewport) return;

    const gbMap = overrideGuideBars || guideBarsState || pattern.guideBars;
    const activeAndVisibleBars = isolateActiveBar
      ? [editingGbId]
      : activeBars.filter((id) => visibleBars[id] !== false);

    // Hardware-accelerated 2D path (WebGPU or WebGL2), with silent emergency fallback
    if (
      webgpuSupport.supported &&
      webgpuReady &&
      webgpuRendererRef.current?.isReady() &&
      activeAndVisibleBars.length > 0
    ) {
      const result = webgpuRendererRef.current.render({
        pattern: { ...pattern, rows: displayRows },
        guideBars: gbMap,
        barsToDisplay: activeAndVisibleBars,
        editingGbId,
        needleCols,
        repeatX,
        repeatY: displayRepeatY,
        canvasWidth: fabricCanvasWidth,
        canvasHeight,
        padX,
        startY,
        needlePitch,
        coursePitch,
        showNeedleDots,
        showPoreMesh,
        paperTheme: isActiveThemeLight() ? 'white' : 'dark',
        canvasBackdropStyle: backdropStyle,
        canvasStepInterval: stepInterval,
        yarnThicknessScale: Math.max(0.2, Math.min(2.0, simPrefs?.yarnThicknessScale ?? 0.55)),
        stitchVisualStyle: visualStyle,
        activeCourseProgress: effectiveCourseProgress,
        displayZoom: zoom,
      });

      if (result.rendered) {
        drawFabricTechnicalOverlay(gbMap, activeAndVisibleBars);
        // Keep HiDPI Canvas2D synced when the 4x ProCAD Loupe is active so WebGPU swapchain clearing never blanks the lens
        if (loupeEnabled) {
          drawFabricSimulationCanvas2D(overrideGuideBars);
        }
        setWebgpuDrawInfo({
          active: true,
          drawMs: result.drawMs,
          segmentCount: result.segmentCount,
        });
        return;
      }
    }

    setWebgpuDrawInfo((prev) => (prev.active ? { active: false, drawMs: 0, segmentCount: 0 } : prev));
    drawFabricSimulationCanvas2D(overrideGuideBars);
  };

  // Always keep latest draw handlers synced for scheduleRedraw
  drawTechnicalDiagramRef.current = drawTechnicalDiagram;
  drawFabricSimulationRef.current = drawFabricSimulation;

  useEffect(() => {
    if (hasCustomViewport) return;

    const render = () => {
      drawFabricSimulation();
    };

    const animId = requestAnimationFrame(render);
    const t1 = setTimeout(render, 40);
    const t2 = setTimeout(render, 150);

    return () => {
      cancelAnimationFrame(animId);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [
    hasCustomViewport,
    containerWidth,
    guideBarsState,
    pattern.guideBars,
    pattern.rows,
    pattern.tableExtras,
    fourStepContext,
    displayRows,
    displayRepeatY,
    needleCols,
    totalNeedles,
    paperTheme,
    repeatX,
    repeatY,
    showStepNumbers,
    showPoreMesh,
    showNeedleDots,
    editingGbId,
    visibleBars,
    coursePitch,
    webgpuReady,
    webgpuSupport.supported,
    themeVersion,
    backdropStyle,
    stepInterval,
    visualStyle,
    simPrefs?.yarnThicknessScale,
    zoom,
    loupeEnabled,
  ]);

  // Fast 60 FPS course-playback redraw path without extra debounce timers
  useEffect(() => {
    if (hasCustomViewport) return;
    const rafId = requestAnimationFrame(() => {
      drawFabricSimulationRef.current();
    });
    return () => cancelAnimationFrame(rafId);
  }, [hasCustomViewport, effectiveCourseProgress]);

  // Format PNG/PDF Filename: "[Numune İsmi] [İğneSayısı]İ [May]M.(png|pdf)" (Örn: "Mavi Numune 54İ 6,54M.pdf")
  const getReportFileName = (suffix?: string, ext: 'png' | 'pdf' = 'png'): string => {
    const tableExtras = loadPatternTableExtras(pattern);
    const rawMay = (pattern.mayDensity ?? tableExtras.mayDensity ?? '').trim();
    const mayFormatted = rawMay.replace(/\./g, ',');
    const safeTitle = (pattern.title || 'Numune').replace(/[\\/:*?"<>|]/g, '').trim();
    const mayPart = mayFormatted ? ` ${mayFormatted}M` : '';
    const suffixPart = suffix ? ` ${suffix}` : '';
    return `${safeTitle} ${needleCols}İ${mayPart}${suffixPart}.${ext}`;
  };

  // Full-Detail High-DPI Composite PNG Export (Trimmed Margins, Balanced Compact Aspect Ratio & Crisp Typography for WhatsApp)
  const buildCompositeReportCanvas = (
    sourceCanvas: HTMLCanvasElement | null,
    options?: { forWhatsApp?: boolean }
  ): HTMLCanvasElement | null => {
    if (!sourceCanvas) return null;

    const gbMap = guideBarsState || pattern.guideBars;
    const activeGbList: GuideBarId[] =
      activeBars.length > 0 ? activeBars : ALL_GB_IDS;

    const tableSettings = resolvePatternTableSettings(pattern);
    const tableExtras = loadPatternTableExtras(pattern);
    const expandedRows = buildFinalFourStepRows(rows, tableSettings, tableExtras);
    const displayCourseCount = expandedRows.length > 0 ? Math.ceil(expandedRows.length / 4) : rows.length;
    const rackNote = (tableExtras.rackNote ?? pattern.rackNote ?? '').trim();
    const mayDensity = (pattern.mayDensity ?? tableExtras.mayDensity ?? '').trim();
    const mayDisplay = mayDensity !== '' ? `${mayDensity.replace('.', ',')} May` : 'Belirtilmedi';
    const rawRackRows =
      tableExtras.isRackManualOverride && tableExtras.rackTensionRows.length > 0
        ? tableExtras.rackTensionRows
        : pattern.isRackManualOverride && pattern.rackTensionRows && pattern.rackTensionRows.length > 0
        ? pattern.rackTensionRows
        : tableExtras.rackTensionRows;

    const displayRackRows = rawRackRows.length > 0 ? rawRackRows : [];

    // Maksimum Tel Sayısı & Desen Zorluğu
    let maxTelCount = 0;
    activeGbList.forEach((gbId) => {
      const calc = guideBarCalculations[gbId];
      if (calc) maxTelCount += calc.requiredYarnCount;
    });
    const diffInfo = computePatternDifficulty(rows, activeGbList, pattern.machine?.rpm || 600);

    // Trim unused empty margins around simulation canvas & fit into a compact, readable preview box
    const crop = getTrimmedSourceBounds(sourceCanvas);
    const cropAspect = crop.sw / Math.max(1, crop.sh);

    const padX = 12;
    const gapX = 12;

    // Decide side-by-side vs top-bottom so total report stays compact (~1380-1560 x ~980-1280) with ZERO wasted space!
    const useSideBySideMain = cropAspect <= 1.25;

    let simDrawW: number;
    let simDrawH: number;
    let unscaledWidth: number;

    if (useSideBySideMain) {
      // Fit simulation preview cleanly on left (max 520px wide, max 840px tall)
      const maxBoxW = 500;
      const maxBoxH = 840;
      if (cropAspect >= maxBoxW / maxBoxH) {
        simDrawW = Math.min(maxBoxW, Math.max(320, crop.sw));
        simDrawH = Math.round(simDrawW / cropAspect);
      } else {
        simDrawH = Math.min(maxBoxH, Math.max(460, crop.sh));
        simDrawW = Math.max(260, Math.round(simDrawH * cropAspect));
      }
      const minRightTableW = Math.max(760, activeGbList.length * 220);
      unscaledWidth = Math.max(1360, padX * 2 + simDrawW + gapX + minRightTableW);
    } else {
      unscaledWidth = 1440;
      const availW = unscaledWidth - padX * 2;
      const maxBannerSimH = 500;
      if (cropAspect >= availW / maxBannerSimH) {
        simDrawW = Math.min(availW, Math.max(760, crop.sw));
        simDrawH = Math.round(simDrawW / cropAspect);
      } else {
        simDrawH = Math.min(maxBannerSimH, crop.sh);
        simDrawW = Math.round(simDrawH * cropAspect);
      }
    }

    const availWidth = unscaledWidth - padX * 2;

    // 1. Top Header + Side-by-Side Metadata Band (Left: İğne Dizilimi + May/Tel/Zorluk | Right: Rack Tansiyon Tablosu)
    const headerBannerH = 38;
    const leftMetaW = Math.floor(availWidth * 0.52);
    const rightMetaW = availWidth - leftMetaW - gapX;

    const leftThreadingLinesH = activeGbList.length * 22;
    const leftStatCardsH = 44;
    const leftMetaContentH = 34 + leftThreadingLinesH + 2 + leftStatCardsH + 4;

    const rackTitleH = 22;
    const rackHeaderH = 23;
    const rackRowH = 20;
    const visibleRackCount = Math.max(1, displayRackRows.length);

    let rackNoteLines: string[] = [];
    if (rackNote !== '') {
      const mCanvas = document.createElement('canvas');
      const mCtx = mCanvas.getContext('2d');
      if (mCtx) {
        mCtx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        rackNoteLines = wrapCanvasText(mCtx, rackNote, rightMetaW - 32);
      } else {
        rackNoteLines = rackNote.split(/\r?\n/).filter(Boolean);
      }
    }
    const rackNoteBoxH = rackNoteLines.length > 0 ? 22 + rackNoteLines.length * 14 + 6 : 0;
    const rightMetaContentH =
      rackTitleH +
      rackHeaderH +
      visibleRackCount * rackRowH +
      (rackNoteBoxH > 0 ? rackNoteBoxH + 8 : 0) +
      8;

    const metaBandH = Math.max(leftMetaContentH, rightMetaContentH) + 8;

    // 2. 4-Step Machine Pattern Table dimensions (larger, ultra-legible typography!)
    const totalSteps = expandedRows.length;
    const tableAvailW = useSideBySideMain ? availWidth - simDrawW - gapX : availWidth;
    const minBlockW = Math.max(155, 36 + activeGbList.length * 56);
    const maxFitCols = Math.max(
      1,
      Math.min(useSideBySideMain ? 5 : 6, Math.floor((tableAvailW + 8) / (minBlockW + 8)))
    );
    const approxCoursesForCols = Math.max(rows.length, Math.ceil(totalSteps / 4));
    const numBlockCols =
      totalSteps === 0
        ? 1
        : totalSteps <= 40
        ? 1
        : Math.min(maxFitCols, Math.max(1, Math.ceil(approxCoursesForCols / 8)));

    const stepsPerCol = Math.max(1, Math.ceil(totalSteps / numBlockCols));
    const blockGapX = 8;
    const blockWidth = Math.floor((tableAvailW - blockGapX * (numBlockCols - 1)) / numBlockCols);
    const tableHeaderH = 24;
    const stepRowH = 16.5;
    const tableBodyH = stepsPerCol * stepRowH;
    const tableSectionH = 24 + (totalSteps > 0 ? tableHeaderH + tableBodyH : 36);

    const mainSectionTopY = headerBannerH + 6;
    const mainSectionH = useSideBySideMain
      ? Math.max(simDrawH, tableSectionH)
      : simDrawH + 10 + tableSectionH;

    const metaY = mainSectionTopY + mainSectionH + 10;
    const bottomWatermarkH = 30;
    const unscaledHeight = metaY + metaBandH + bottomWatermarkH;

    // Target crisp ~2048px longest side on WhatsApp so WhatsApp keeps ~100% resolution without blurry downscaling!
    const maxDim = Math.max(unscaledWidth, unscaledHeight);
    const dpr = options?.forWhatsApp
      ? Math.min(1.85, Math.max(1.35, 2048 / maxDim))
      : Math.min(2, 4096 / maxDim);

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = Math.round(unscaledWidth * dpr);
    exportCanvas.height = Math.round(unscaledHeight * dpr);

    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(dpr, dpr);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Canvas Background
    ctx.fillStyle = '#060a12';
    ctx.fillRect(0, 0, unscaledWidth, unscaledHeight);

    // 1. TOP HEADER BANNER (TMK TEKSTİL)
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(padX, 6, availWidth, 30);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, 6, availWidth, 30);

    ctx.fillStyle = '#38BDF8';
    ctx.font = 'bold 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `TMK TEKSTİL  |  ${pattern.title.toUpperCase()}  |  ${pattern.machine.gauge}  |  ${needleCols} İĞNE  |  ${displayCourseCount} KURS`,
      padX + 10,
      25
    );

    ctx.fillStyle = '#22D3EE';
    ctx.font = 'bold 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      `MAY: ${mayDisplay}  |  MAKS TEL: ${maxTelCount.toLocaleString('tr-TR')} Tel  |  ZORLUK: ${diffInfo.shortLabel.toUpperCase()} (${diffInfo.score}/100)`,
      unscaledWidth - padX - 10,
      25
    );

    // 2. BOTTOM METADATA BAND: LEFT = İĞNE DİZİLİMİ + ÖZET | RIGHT = RACK TANSİYON TABLOSU
    ctx.fillStyle = '#0B0F17';
    ctx.fillRect(padX, metaY, leftMetaW, metaBandH - 4);
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, metaY, leftMetaW, metaBandH - 4);

    ctx.fillStyle = '#38BDF8';
    ctx.font = 'bold 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('İĞNE DİZİLİMİ VE DESEN ÖZETİ', padX + 10, metaY + 15);

    let leftY = metaY + 34;
    activeGbList.forEach((gbId) => {
      const gb = gbMap[gbId];
      if (!gb) return;

      ctx.fillStyle = gb.color;
      ctx.fillRect(padX + 10, leftY - 10, 11, 11);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(padX + 10, leftY - 10, 11, 11);

      const filledCnt = Array.from({ length: needleCols }, (_, i) =>
        gb.threadingArray && typeof gb.threadingArray[i] === 'boolean'
          ? gb.threadingArray[i]
          : i % 2 === 0
      ).filter(Boolean).length;
      const emptyCnt = needleCols - filledCnt;

      const calc = guideBarCalculations[gbId];
      const yarnText = calc ? `  |  ${calc.requiredYarnCount} Tel (${calc.repeatCount} Tekrar)` : '';

      ctx.fillStyle = '#F1F5F9';
      ctx.font = 'bold 11.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(
        `${gbId}: ${filledCnt} Dolu / ${emptyCnt} Boş (Top. ${needleCols}İ)${yarnText}`,
        padX + 27,
        leftY
      );

      leftY += 22;
    });

    // Three Summary Cards under Threading Summary
    const statY = leftY + 2;
    const statBoxGap = 8;
    const statBoxW = Math.floor((leftMetaW - 20 - statBoxGap * 2) / 3);
    const statBoxes = [
      {
        label: 'KUMAŞ SIKLIĞI (MAY)',
        value: mayDisplay,
        borderColor: '#0891B2',
        valueColor: '#22D3EE',
      },
      {
        label: 'MAKSİMUM TEL SAYISI',
        value: `${maxTelCount.toLocaleString('tr-TR')} Tel`,
        borderColor: '#059669',
        valueColor: '#34D399',
      },
      {
        label: 'DESEN ZORLUĞU',
        value: `${diffInfo.shortLabel} (${diffInfo.score}/100)`,
        borderColor: '#7C3AED',
        valueColor: '#C4B5FD',
      },
    ];

    statBoxes.forEach((sb, idx) => {
      const sx = padX + 10 + idx * (statBoxW + statBoxGap);
      ctx.fillStyle = '#111827';
      ctx.fillRect(sx, statY, statBoxW, 40);
      ctx.strokeStyle = sb.borderColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(sx, statY, statBoxW, 40);

      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 9.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(sb.label, sx + 8, statY + 14);

      ctx.fillStyle = sb.valueColor;
      ctx.font = 'bold 12px "JetBrains Mono", monospace';
      ctx.fillText(sb.value, sx + 8, statY + 32);
    });

    // Right Box: RACK TANSİYON TABLOSU (Right Next to İğne Dizilimi)
    const rackX = padX + leftMetaW + gapX;
    ctx.fillStyle = '#0B0F17';
    ctx.fillRect(rackX, metaY, rightMetaW, metaBandH - 4);
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1;
    ctx.strokeRect(rackX, metaY, rightMetaW, metaBandH - 4);

    ctx.fillStyle = '#34D399';
    ctx.font = 'bold 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('RACK TANSİYON TABLOSU', rackX + 10, metaY + 15);

    ctx.fillStyle = tableExtras.isRackManualOverride ? '#FCD34D' : '#6EE7B7';
    ctx.font = 'bold 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      tableExtras.isRackManualOverride ? 'Elle Düzenlendi' : 'Otomatik (Atlama)',
      rackX + rightMetaW - 10,
      metaY + 15
    );

    const rackInnerX = rackX + 8;
    const rackInnerW = rightMetaW - 16;
    const rackTableY = metaY + 21;
    const sayiColW = 46;
    const kursColW = 92;
    const rackGbColW = (rackInnerW - sayiColW - kursColW) / activeGbList.length;
    const rackTotalH = rackHeaderH + visibleRackCount * rackRowH;

    ctx.fillStyle = '#080C14';
    ctx.fillRect(rackInnerX, rackTableY, rackInnerW, rackTotalH);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(rackInnerX, rackTableY, rackInnerW, rackTotalH);

    // Rack Header
    ctx.fillStyle = '#111827';
    ctx.fillRect(rackInnerX, rackTableY, rackInnerW, rackHeaderH);
    ctx.strokeStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(rackInnerX, rackTableY + rackHeaderH);
    ctx.lineTo(rackInnerX + rackInnerW, rackTableY + rackHeaderH);
    ctx.stroke();

    ctx.fillStyle = '#E2E8F0';
    ctx.font = 'bold 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Sayı', rackInnerX + sayiColW / 2, rackTableY + 15);

    ctx.fillStyle = '#38BDF8';
    ctx.fillText('Kurs no', rackInnerX + sayiColW + kursColW / 2, rackTableY + 15);

    ctx.strokeStyle = '#1E293B';
    ctx.beginPath();
    ctx.moveTo(rackInnerX + sayiColW, rackTableY);
    ctx.lineTo(rackInnerX + sayiColW, rackTableY + rackTotalH);
    ctx.moveTo(rackInnerX + sayiColW + kursColW, rackTableY);
    ctx.lineTo(rackInnerX + sayiColW + kursColW, rackTableY + rackTotalH);
    ctx.stroke();

    activeGbList.forEach((gbId, gbIdx) => {
      const cx = rackInnerX + sayiColW + kursColW + gbIdx * rackGbColW;
      const gbColor = gbMap[gbId]?.color || '#34D399';
      ctx.fillStyle = gbColor;
      ctx.font = 'bold 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(gbId, cx + rackGbColW / 2, rackTableY + 15);

      ctx.fillStyle = gbColor;
      ctx.fillRect(cx + 1, rackTableY + rackHeaderH - 2, rackGbColW - 2, 2);

      if (gbIdx > 0) {
        ctx.strokeStyle = '#1E293B';
        ctx.beginPath();
        ctx.moveTo(cx, rackTableY);
        ctx.lineTo(cx, rackTableY + rackTotalH);
        ctx.stroke();
      }
    });

    (displayRackRows.length > 0
      ? displayRackRows
      : [{ id: 'empty', courseCount: '-', values: {} }]
    ).forEach((rRow, rIdx) => {
      const ry = rackTableY + rackHeaderH + rIdx * rackRowH;
      const isEven = rIdx % 2 === 1;
      ctx.fillStyle = isEven ? '#111827' : '#0B0F17';
      ctx.fillRect(rackInnerX + 1, ry, rackInnerW - 2, rackRowH);

      ctx.fillStyle = '#38BDF8';
      ctx.font = 'bold 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(rIdx), rackInnerX + sayiColW / 2, ry + 14);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 11px "JetBrains Mono", monospace';
      ctx.fillText(
        rRow.courseCount.trim() !== '' ? rRow.courseCount.trim() : '-',
        rackInnerX + sayiColW + kursColW / 2,
        ry + 14
      );

      activeGbList.forEach((gbId, gbIdx) => {
        const cx = rackInnerX + sayiColW + kursColW + gbIdx * rackGbColW;
        const val = (rRow.values[gbId] ?? '').trim();
        const numVal = parseFloat(val);
        const isSkipTension = !isNaN(numVal) && numVal > 0 && numVal <= 5000;

        if (isSkipTension) {
          ctx.fillStyle = 'rgba(217, 119, 6, 0.28)';
          ctx.fillRect(cx + 1, ry, rackGbColW - 2, rackRowH);
          ctx.fillStyle = '#FCD34D';
        } else {
          ctx.fillStyle = val !== '' ? '#34D399' : '#64748B';
        }
        ctx.font = 'bold 11px "JetBrains Mono", monospace';
        ctx.fillText(val !== '' ? val : '-', cx + rackGbColW / 2, ry + 14);
      });

      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(rackInnerX, ry + rackRowH);
      ctx.lineTo(rackInnerX + rackInnerW, ry + rackRowH);
      ctx.stroke();
    });

    // Optional Note box directly below Rack Tansiyon Tablosu
    if (rackNoteLines.length > 0) {
      const noteY = rackTableY + rackTotalH + 6;
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(rackInnerX, noteY, rackInnerW, rackNoteBoxH);
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 1;
      ctx.strokeRect(rackInnerX, noteY, rackInnerW, rackNoteBoxH);

      ctx.fillStyle = '#FBBF24';
      ctx.font = 'bold 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('NOT:', rackInnerX + 8, noteY + 14);

      ctx.fillStyle = '#F1F5F9';
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      rackNoteLines.forEach((line, lIdx) => {
        ctx.fillText(line, rackInnerX + 8, noteY + 29 + lIdx * 14);
      });
    }

    // 3. MAIN AREA: TRIMMED SIMULATION PREVIEW + 4-STEP MACHINE PATTERN TABLE
    const simX = useSideBySideMain ? padX : Math.floor((unscaledWidth - simDrawW) / 2);
    const simY = mainSectionTopY;
    ctx.drawImage(
      sourceCanvas,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      simX,
      simY,
      simDrawW,
      simDrawH
    );
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(simX, simY, simDrawW, simDrawH);

    const tableAreaX = useSideBySideMain ? padX + simDrawW + gapX : padX;
    const tableTitleY = useSideBySideMain ? mainSectionTopY : mainSectionTopY + simDrawH + 10;

    ctx.fillStyle = '#38BDF8';
    ctx.font = 'bold 12px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `4 ADIMLI MAKİNE DESEN TABLOSU (${displayCourseCount} Kurs · ${totalSteps} Adım)`,
      tableAreaX,
      tableTitleY + 13
    );

    // Skip Highlight Legend on Right of Table Area
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FCD34D';
    ctx.font = 'bold 10.5px "Plus Jakarta Sans", sans-serif';
    const legendLabel = 'ATLA (Atlama Yapılan Adımlar)';
    const legendLabelW = ctx.measureText(legendLabel).width;
    ctx.fillText(legendLabel, tableAreaX + tableAvailW, tableTitleY + 13);

    ctx.fillStyle = 'rgba(217, 119, 6, 0.45)';
    ctx.fillRect(tableAreaX + tableAvailW - legendLabelW - 18, tableTitleY + 2, 13, 12);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(tableAreaX + tableAvailW - legendLabelW - 18, tableTitleY + 2, 13, 12);

    const tableTopY = tableTitleY + 21;

    if (totalSteps > 0) {
      const courseColW = 36;
      const barColW = (blockWidth - courseColW) / activeGbList.length;

      for (let colIdx = 0; colIdx < numBlockCols; colIdx++) {
        const startIdx = colIdx * stepsPerCol;
        const endIdx = Math.min(totalSteps, startIdx + stepsPerCol);
        if (startIdx >= totalSteps) break;

        const bx = tableAreaX + colIdx * (blockWidth + blockGapX);
        const by = tableTopY;
        const sliceStepRows = expandedRows.slice(startIdx, endIdx);
        const colHeight = tableHeaderH + sliceStepRows.length * stepRowH;

        ctx.fillStyle = '#080C14';
        ctx.fillRect(bx, by, blockWidth, colHeight);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, blockWidth, colHeight);

        // Table Header
        ctx.fillStyle = '#111827';
        ctx.fillRect(bx, by, blockWidth, tableHeaderH);
        ctx.strokeStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(bx, by + tableHeaderH);
        ctx.lineTo(bx + blockWidth, by + tableHeaderH);
        ctx.stroke();

        ctx.fillStyle = '#E2E8F0';
        ctx.font = 'bold 10.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('Kurs', bx + courseColW / 2, by + 16);

        ctx.strokeStyle = '#1E293B';
        ctx.beginPath();
        ctx.moveTo(bx + courseColW, by);
        ctx.lineTo(bx + courseColW, by + colHeight);
        ctx.stroke();

        activeGbList.forEach((gbId, gbIdx) => {
          const cx = bx + courseColW + gbIdx * barColW;
          const gbColor = gbMap[gbId]?.color || '#38BDF8';

          ctx.fillStyle = gbColor;
          ctx.font = 'bold 11px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(gbId, cx + barColW / 2, by + 16);

          ctx.fillStyle = gbColor;
          ctx.fillRect(cx + 1, by + tableHeaderH - 2, barColW - 2, 2);

          if (gbIdx > 0) {
            ctx.strokeStyle = '#1E293B';
            ctx.beginPath();
            ctx.moveTo(cx, by);
            ctx.lineTo(cx, by + colHeight);
            ctx.stroke();
          }
        });

        // Step Rows
        sliceStepRows.forEach((item, rOffset) => {
          const ry = by + tableHeaderH + rOffset * stepRowH;
          const isCourseStart = item.stepInCourse === 1;
          const isCourseEnd = item.stepInCourse === 4;
          const isEvenStep = item.stepInCourse % 2 === 0;

          ctx.fillStyle = isEvenStep ? '#111827' : '#0B0F17';
          ctx.fillRect(bx + 1, ry, blockWidth - 2, stepRowH);

          ctx.textAlign = 'center';
          if (isCourseStart) {
            ctx.fillStyle = '#38BDF8';
            ctx.font = 'bold 11px "JetBrains Mono", monospace';
            ctx.fillText(String(item.courseIndex), bx + courseColW / 2, ry + 12.5);
          } else {
            ctx.fillStyle = '#64748B';
            ctx.font = '9px "JetBrains Mono", monospace';
            ctx.fillText(`·${item.stepInCourse}`, bx + courseColW / 2, ry + 12);
          }

          activeGbList.forEach((gbId, gbIdx) => {
            const cx = bx + courseColW + gbIdx * barColW;
            const val = item.values[gbId];
            const isSkipped = Boolean(item.skippedBars[gbId]);

            if (isSkipped) {
              ctx.fillStyle = 'rgba(217, 119, 6, 0.34)';
              ctx.fillRect(cx + 1, ry, barColW - 1, stepRowH);
              ctx.fillStyle = '#F59E0B';
              ctx.fillRect(cx + 1, ry, 2.5, stepRowH);

              if (isCourseStart && barColW >= 46) {
                ctx.fillStyle = '#FDE68A';
                ctx.font = 'bold 11px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(String(val), cx + barColW * 0.30, ry + 12.5);

                const badgeW = 25;
                const badgeH = 11;
                const badgeX = cx + barColW - badgeW - 2;
                const badgeY = ry + 2.5;
                ctx.fillStyle = '#D97706';
                ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
                ctx.fillStyle = '#FFFFFF';
                ctx.font = 'bold 7.5px "Plus Jakarta Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('ATLA', badgeX + badgeW / 2, badgeY + 8.5);
              } else {
                ctx.fillStyle = '#FDE68A';
                ctx.font = 'bold 11px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(String(val), cx + barColW / 2, ry + 12.5);
              }
            } else {
              ctx.fillStyle = isCourseStart ? (gbMap[gbId]?.color || '#F8FAFC') : '#E2E8F0';
              ctx.font = isCourseStart
                ? 'bold 11px "JetBrains Mono", monospace'
                : 'bold 10.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText(String(val), cx + barColW / 2, ry + 12.5);
            }
          });

          ctx.strokeStyle = isCourseEnd ? '#475569' : '#1E293B';
          ctx.lineWidth = isCourseEnd ? 1.2 : 0.6;
          ctx.beginPath();
          ctx.moveTo(bx, ry + stepRowH);
          ctx.lineTo(bx + blockWidth, ry + stepRowH);
          ctx.stroke();
        });
      }
    }

    // 4. Watermark Metadata at Bottom Right Corner
    const now = new Date();
    const dateStr = `${now.getDate().toString().padStart(2, '0')}.${(now.getMonth() + 1).toString().padStart(2, '0')}.${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const accountLabel = userEmail?.trim() ? userEmail.trim() : 'Misafir';
    const watermarkText = `TARİH: ${dateStr}  |  HESAP: ${accountLabel}  |  tmktekstil.com`;

    ctx.font = 'bold 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    const textWidth = ctx.measureText(watermarkText).width;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(unscaledWidth - textWidth - 22, unscaledHeight - 24, textWidth + 14, 19);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(unscaledWidth - textWidth - 22, unscaledHeight - 24, textWidth + 14, 19);

    ctx.fillStyle = '#38BDF8';
    ctx.fillText(watermarkText, unscaledWidth - 15, unscaledHeight - 10);

    return exportCanvas;
  };

  const downloadSimulationImage = (sourceCanvas: HTMLCanvasElement | null, fileName: string) => {
    const exportCanvas = buildCompositeReportCanvas(sourceCanvas, { forWhatsApp: false });
    if (!exportCanvas) return;
    const link = document.createElement('a');
    link.download = fileName;
    link.href = exportCanvas.toDataURL('image/png', 1.0);
    link.click();
  };

  const shareSimulationImage = async (sourceCanvas: HTMLCanvasElement | null, fileName: string) => {
    // Build crisp balanced-aspect canvas sized specifically to preserve sharpness on WhatsApp (~2048px max side)
    const exportCanvas = buildCompositeReportCanvas(sourceCanvas, { forWhatsApp: true });
    if (!exportCanvas) return;

    exportCanvas.toBlob(async (blob) => {
      if (!blob) return;

      const file = new File([blob], fileName, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: fileName.replace(/\.png$/i, ''),
            text: `${pattern.title} - TMK Tekstil Desen Raporu`,
            files: [file],
          });
          return;
        } catch (err) {
          console.log('Native share cancelled or failed', err);
        }
      }

      // Direct PNG download + copy summary text to clipboard (safe in iframes & mobile)
      const link = document.createElement('a');
      link.download = fileName;
      link.href = exportCanvas.toDataURL('image/png', 1.0);
      link.click();

      const tableExtras = loadPatternTableExtras(pattern);
      const mayStr = (pattern.mayDensity ?? tableExtras.mayDensity ?? '').trim();
      const accountLine = userEmail?.trim() ? `\nHesap: ${userEmail.trim()}` : '';
      const summaryText = `*TMK TEKSTİL DESEN RAPORU*\nNumune: ${pattern.title}\nİğne: ${needleCols}İ${mayStr ? `\nMay: ${mayStr.replace('.', ',')}M` : ''}\nMakine: ${pattern.machine.gauge}${accountLine}\ntmktekstil.com`;
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(summaryText).catch(() => {});
      }
      setCopyFeedback(`"${fileName}" indirildi, özet metin panoya kopyalandı.`);
      setTimeout(() => setCopyFeedback(null), 4000);
    }, 'image/png', 1.0);
  };

  const shareSimulationPdf = async (
    sourceCanvas: HTMLCanvasElement | null,
    fileName: string,
    reportKindLabel: string
  ) => {
    if (!sourceCanvas || isExportingPdf) return;
    setIsExportingPdf(true);

    // Yield one frame so UI button state updates immediately
    await new Promise((resolve) => setTimeout(resolve, 20));

    try {
      const pdfBlob = await buildHighResPatternPdf({
        sourceCanvas,
        fileName,
        reportKindLabel,
        pattern,
        rows,
        guideBarsState: guideBarsState || pattern.guideBars,
        activeBars,
        needleCols,
        guideBarCalculations,
        userEmail,
      });

      const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
        try {
          await navigator.share({
            title: fileName.replace(/\.pdf$/i, ''),
            text: `${pattern.title} - TMK Tekstil Yüksek Çözünürlüklü PDF Desen Raporu`,
            files: [pdfFile],
          });
          setIsExportingPdf(false);
          return;
        } catch (err) {
          console.log('Native PDF share cancelled or failed', err);
        }
      }

      // Download high-resolution multi-page PDF + copy summary text (safe in iframes & mobile)
      const blobUrl = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.download = fileName;
      link.href = blobUrl;
      link.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

      const tableExtras = loadPatternTableExtras(pattern);
      const mayStr = (pattern.mayDensity ?? tableExtras.mayDensity ?? '').trim();
      const accountLine = userEmail?.trim() ? `\nHesap: ${userEmail.trim()}` : '';
      const summaryText = `*TMK TEKSTİL PDF DESEN RAPORU*\nNumune: ${pattern.title}\nİğne: ${needleCols}İ${mayStr ? `\nMay: ${mayStr.replace('.', ',')}M` : ''}\nMakine: ${pattern.machine.gauge}${accountLine}\ntmktekstil.com`;
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(summaryText).catch(() => {});
      }

      setCopyFeedback(`"${fileName}" PDF olarak indirildi.`);
      setTimeout(() => setCopyFeedback(null), 4000);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const filledNeedlesCount = currentThreading.filter(Boolean).length;

  // Resolve the active simulation canvas across ALL 4 modes (Kumaş 2D, GPU 2D, 3D Kumaş, 3D Tarak)
  const resolveExportCanvas = (): HTMLCanvasElement | null => {
    if (hasCustomViewport) {
      return customViewportCanvasGetterRef?.current?.() || null;
    }
    if (webgpuDrawInfo.active) {
      drawFabricSimulationCanvas2D();
    }
    return fabricCanvasRef.current;
  };

  const handleUniversalPngDownload = () => {
    const src = resolveExportCanvas();
    if (!src) {
      setCopyFeedback('Aktif simülasyon görüntüsü henüz hazır değil.');
      setTimeout(() => setCopyFeedback(null), 2500);
      return;
    }
    downloadSimulationImage(src, getReportFileName(customViewportSuffix));
  };

  const handleUniversalShare = () => {
    const src = resolveExportCanvas();
    if (!src) {
      setCopyFeedback('Aktif simülasyon görüntüsü henüz hazır değil.');
      setTimeout(() => setCopyFeedback(null), 2500);
      return;
    }
    shareSimulationImage(src, getReportFileName(customViewportSuffix));
  };

  const handleUniversalPdfShare = () => {
    const src = resolveExportCanvas();
    if (!src) {
      setCopyFeedback('Aktif simülasyon görüntüsü henüz hazır değil.');
      setTimeout(() => setCopyFeedback(null), 2500);
      return;
    }
    shareSimulationPdf(
      src,
      getReportFileName(customViewportSuffix, 'pdf'),
      customViewportLabel || 'KUMAŞ SİMÜLASYONU'
    );
  };

  const sidebarControlsContent = (
    <div className="divide-y divide-[#253042]">
      {/* Default-Open Sections: Simülasyon + FPS, Taraklar, Desen Ölçeği & İplik */}
      {leftSidebarTop}

      {/* Always-Open Gelişmiş Ayarlar Section */}
      <div className="p-2.5 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-1.5">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#98C1D9]">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
            <span>Gelişmiş Ayarlar</span>
          </span>
        </div>

        <div className="space-y-3">
            {/* Mode-Specific Viewport Controls (Vektör 2D / 3D Kumaş / 3D Tarak) */}
            {leftSidebarAdvancedTop}

            {/* İğne & Dizim Araçları */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-[#A7B7CC]">
                  İğne &amp; Dizim
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums">
                  <span style={{ color: currentGb?.color || '#98C1D9' }}>{editingGbId}</span>
                  <span className="text-[#4F617B] mx-1">·</span>
                  <span className="text-emerald-400">{filledNeedlesCount}D</span>
                  <span className="text-[#4F617B] mx-0.5">/</span>
                  <span className="text-rose-400">{needleCols - filledNeedlesCount}B</span>
                </span>
              </div>

              {/* İğne Sayısı Stepper */}
              <div className="flex items-center justify-between gap-2 bg-[#151B26] px-2.5 py-1.5 rounded-lg border border-[#324056]">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#A7B7CC]">
                  <Hash className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                  <span>İğne Sayısı</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.max(4, needleCols - 1);
                      setNeedleInputText(String(next));
                      if (onChangeSafety) {
                        onChangeSafety({
                          ...pattern.safety,
                          maxAllowedNeedleNumber: next - 1,
                        });
                      }
                    }}
                    className="w-7 h-7 sm:w-6 sm:h-6 flex items-center justify-center bg-[#293241] border border-[#324056] hover:bg-[#323E52] rounded text-[#E0FBFC] cursor-pointer transition-colors"
                    title="İğne Eksilt (-1)"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={needleInputText}
                    onChange={(e) => {
                      const valStr = e.target.value;
                      setNeedleInputText(valStr);
                      const parsed = parseInt(valStr, 10);
                      if (!isNaN(parsed) && parsed >= 4 && parsed <= 300 && onChangeSafety) {
                        onChangeSafety({
                          ...pattern.safety,
                          maxAllowedNeedleNumber: parsed - 1,
                        });
                      }
                    }}
                    onBlur={() => {
                      const parsed = parseInt(needleInputText, 10);
                      const clamped = isNaN(parsed) ? 18 : Math.max(4, Math.min(300, parsed));
                      setNeedleInputText(String(clamped));
                      if (onChangeSafety && clamped !== needleCols) {
                        onChangeSafety({
                          ...pattern.safety,
                          maxAllowedNeedleNumber: clamped - 1,
                        });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    className="w-11 bg-[#10151F] border border-[#324056] rounded px-1 py-0.5 text-center font-mono font-bold text-[#E0FBFC] text-xs focus:outline-none focus:border-[#98C1D9] tabular-nums"
                    title="İğne Sayısı (4 - 300)"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.min(300, needleCols + 1);
                      setNeedleInputText(String(next));
                      if (onChangeSafety) {
                        onChangeSafety({
                          ...pattern.safety,
                          maxAllowedNeedleNumber: next - 1,
                        });
                      }
                    }}
                    className="w-7 h-7 sm:w-6 sm:h-6 flex items-center justify-center bg-[#293241] border border-[#324056] hover:bg-[#323E52] rounded text-[#E0FBFC] cursor-pointer transition-colors"
                    title="İğne Artır (+1)"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Şablon Seç */}
              <div className="flex items-center gap-1.5 bg-[#151B26] px-2.5 py-1.5 rounded-lg border border-[#324056]">
                <LayoutTemplate className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      handleApplyPreset(e.target.value as any);
                    }
                  }}
                  className="flex-1 min-w-0 bg-[#10151F] border border-[#324056] text-[#F1F5F9] text-xs rounded px-2 py-1 font-medium focus:outline-none focus:border-[#98C1D9] cursor-pointer"
                >
                  <option value="" disabled>
                    Şablon Seç ▾
                  </option>
                  <option value="full">Tam Dolu</option>
                  <option value="5-5">5/5 (5-5)</option>
                  <option value="1-2">1/2</option>
                  <option value="1-3">1/3</option>
                  <option value="invert">Ters Çevir</option>
                  <option value="clear">Tümü Boş</option>
                </select>
              </div>

              {/* Practical Fast Fill (Hızlı Pratik Dizim) */}
              <div className="bg-[#151B26] p-2.5 rounded-lg border border-[#324056] space-y-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#A7B7CC]">
                  <span className="flex items-center gap-1">
                    <Wand2 className="w-3 h-3 text-[#98C1D9]" />
                    <span>Pratik Dizim (Dolu/Boş)</span>
                  </span>
                  <div className="flex items-center gap-0.5 bg-[#10151F] p-0.5 rounded border border-[#324056]">
                    <button
                      type="button"
                      onClick={() => setManualStartMode('filled')}
                      className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer ${
                        manualStartMode === 'filled' ? 'bg-emerald-600' : 'opacity-60 hover:opacity-100'
                      }`}
                      title="Dolu İğne ile Başla"
                    >
                      <div className="w-1.5 h-1.5 rounded-full bg-emerald-200" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setManualStartMode('empty')}
                      className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer ${
                        manualStartMode === 'empty' ? 'bg-rose-600' : 'opacity-60 hover:opacity-100'
                      }`}
                      title="Boş İğne ile Başla"
                    >
                      <div className="w-1.5 h-1.5 rounded-full bg-rose-200" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <NumericInput
                    value={manualInCount}
                    onChange={(v) => setManualInCount(Math.max(0, Math.min(300, Math.round(v))))}
                    min={0}
                    max={300}
                    integer={true}
                    fallbackValue={0}
                    className="w-12 bg-[#10151F] border border-emerald-700/70 rounded px-1 py-1 text-center font-mono font-bold text-emerald-400 focus:outline-none focus:border-emerald-400 tabular-nums text-xs"
                    title="Dolu İğne Sayısı"
                  />
                  <span className="text-[#7C90AA] font-bold">/</span>
                  <NumericInput
                    value={manualOutCount}
                    onChange={(v) => setManualOutCount(Math.max(0, Math.min(300, Math.round(v))))}
                    min={0}
                    max={300}
                    integer={true}
                    fallbackValue={0}
                    className="w-12 bg-[#10151F] border border-rose-700/70 rounded px-1 py-1 text-center font-mono font-bold text-rose-400 focus:outline-none focus:border-rose-400 tabular-nums text-xs"
                    title="Boş İğne Sayısı"
                  />
                  <button
                    type="button"
                    onClick={handleApplyManualInOut}
                    className="flex-1 px-2 py-1 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded font-semibold transition-colors cursor-pointer text-[11px]"
                  >
                    Uygula
                  </button>
                </div>
              </div>

              {/* Custom Rule Input */}
              <div className="flex items-center gap-1.5 bg-[#151B26] p-1.5 rounded-lg border border-[#324056]">
                <input
                  type="text"
                  value={customRuleText}
                  onChange={(e) => setCustomRuleText(e.target.value)}
                  placeholder="Özel kural: 4-2-1"
                  className="flex-1 min-w-0 bg-[#10151F] border border-[#324056] rounded px-2 py-1 text-[#F1F5F9] placeholder-[#7C90AA] font-mono text-xs focus:outline-none focus:border-[#98C1D9]"
                  title="Özel Dizim Kuralı"
                />
                <button
                  type="button"
                  onClick={handleApplyCustomRuleText}
                  className="px-2 py-1 bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-emerald-400 rounded font-semibold cursor-pointer"
                  title="Kuralı Uygula"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Copy Guide Bar Menu */}
              <div className="flex items-center gap-1.5 bg-[#151B26] px-2.5 py-1.5 rounded-lg border border-[#324056]">
                <Copy className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                <select
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    handleCopyThreadingToTarget(e.target.value as any);
                  }}
                  className="flex-1 min-w-0 bg-[#10151F] border border-[#324056] text-[#F1F5F9] text-xs rounded px-2 py-1 font-medium focus:outline-none focus:border-[#98C1D9] cursor-pointer"
                >
                  <option value="" disabled>
                    {editingGbId} Kopyala →
                  </option>
                  {activeBars
                    .filter((id) => id !== editingGbId)
                    .map((tId) => (
                      <option key={tId} value={tId}>
                        → {tId}
                      </option>
                    ))}
                  {activeBars.length > 1 && <option value="ALL">→ Tüm Taraklar</option>}
                </select>
              </div>

              {/* Collapsible İp Renkleri Button & Swatches */}
              <div className="bg-[#151B26] rounded-lg border border-[#324056] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowColorPicker((v) => !v)}
                  aria-expanded={showColorPicker}
                  className={`w-full px-2.5 py-2 flex items-center justify-between gap-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                    showColorPicker
                      ? 'bg-[#3D5A80]/25 text-[#E0FBFC]'
                      : 'text-[#F1F5F9] hover:bg-[#293241]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <span
                      className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                      style={{ backgroundColor: currentGb?.color || '#6E9AC8' }}
                    />
                    <span>İp Renkleri ({editingGbId})</span>
                  </span>
                  {showColorPicker ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[#98C1D9]" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[#A7B7CC]" />
                  )}
                </button>

                {showColorPicker && (
                  <div className="p-2.5 pt-2 border-t border-[#253042] space-y-2 wk-animate-fade">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SOFT_YARN_SWATCHES.map((sw) => {
                        const isActive = currentGb?.color?.toLowerCase() === sw.hex.toLowerCase();
                        return (
                          <button
                            key={sw.hex}
                            type="button"
                            onClick={() => {
                              const updatedGb: GuideBarConfig = { ...currentGb, color: sw.hex };
                              const nextMap = { ...currentGuideBars, [editingGbId]: updatedGb };
                              setGuideBarsState(nextMap);
                              onChangeGuideBar(editingGbId, updatedGb);
                              scheduleRedraw(nextMap);
                            }}
                            title={`${editingGbId}: ${sw.name}`}
                            className={`w-5 h-5 rounded-full border border-[#10151F] cursor-pointer transition-transform ${
                              isActive ? 'ring-2 ring-[#E0FBFC] scale-110' : 'opacity-85 hover:opacity-100 hover:scale-110'
                            }`}
                            style={{ backgroundColor: sw.hex }}
                          />
                        );
                      })}
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-medium text-[#A7B7CC] block">
                        Önerilen İplik Paletleri
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {SOFT_YARN_PALETTES.map((pal) => (
                          <button
                            key={pal.id}
                            type="button"
                            onClick={() => {
                              const nextMap = { ...currentGuideBars };
                              ALL_GB_IDS.forEach((gbId) => {
                                if (!nextMap[gbId]) return;
                                const updated = { ...nextMap[gbId], color: pal.colors[gbId] };
                                nextMap[gbId] = updated;
                                onChangeGuideBar(gbId, updated);
                              });
                              setGuideBarsState(nextMap);
                              scheduleRedraw(nextMap);
                              setCopyFeedback(`"${pal.name}" ip renk paleti uygulandı.`);
                              setTimeout(() => setCopyFeedback(null), 2000);
                            }}
                            title={pal.description}
                            className="px-2 py-1 bg-[#10151F] hover:bg-[#293241] border border-[#324056] hover:border-[#98C1D9]/60 rounded text-[11px] font-medium text-[#F1F5F9] flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <span className="inline-flex items-center -space-x-1">
                              {(['GB1', 'GB2', 'GB3', 'GB4'] as GuideBarId[]).map((gId) => (
                                <span
                                  key={gId}
                                  className="w-2 h-2 rounded-full border border-[#10151F]"
                                  style={{ backgroundColor: pal.colors[gId] }}
                                />
                              ))}
                            </span>
                            <span>{pal.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 2D Kumaş Zoom & Display Checkboxes */}
            {!hasCustomViewport && (
              <div className="pt-2 border-t border-[#253042] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#A7B7CC]">
                    Kumaş Görünümü
                  </span>
                  <span className="text-[11px] font-mono text-[#7C90AA] tabular-nums">
                    {totalCourses}K · {totalNeedles}İ
                  </span>
                </div>

                <div className="flex items-center justify-between gap-1 bg-[#151B26] p-1 rounded-lg border border-[#324056]">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAutoZoom(false);
                      setZoom((prev) => {
                        const next = Math.max(0.25, Math.round((prev - 0.15) * 100) / 100);
                        onChangeSimPrefs?.({ zoom: next });
                        return next;
                      });
                    }}
                    className="p-1.5 text-[#A7B7CC] hover:text-white hover:bg-[#293241] rounded transition-colors cursor-pointer"
                    title="Uzaklaştır"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono font-bold text-[#F1F5F9] tabular-nums">
                    %{Math.round(zoom * 100)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAutoZoom(false);
                      setZoom((prev) => {
                        const next = Math.min(8.0, Math.round((prev + 0.2) * 100) / 100);
                        onChangeSimPrefs?.({ zoom: next });
                        return next;
                      });
                    }}
                    className="p-1.5 text-[#A7B7CC] hover:text-white hover:bg-[#293241] rounded transition-colors cursor-pointer"
                    title="Yakınlaştır"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyHorizontalFit2D(true)}
                    className="p-1.5 rounded bg-[#293241] text-[#E0FBFC] hover:bg-[#323E52] border border-[#324056] transition-colors cursor-pointer"
                    title="Yatay Tam Sığdır (H)"
                  >
                    <MoveHorizontal className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAutoZoom(false);
                      setTimeout(() => calculateSimFitZoom(), 20);
                    }}
                    className="p-1.5 rounded bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] transition-colors cursor-pointer"
                    title="Ekrana Tam Sığdır"
                  >
                    <MoveVertical className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1 bg-[#151B26] px-2.5 py-2 rounded-lg border border-[#324056] text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer text-[#F1F5F9] font-medium">
                    <input
                      type="checkbox"
                      checked={showPoreMesh}
                      onChange={(e) => setShowPoreMesh(e.target.checked)}
                      className="w-3.5 h-3.5 rounded bg-[#10151F] border-[#324056] accent-[#98C1D9] focus:ring-0"
                    />
                    <span>Gözenek</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[#F1F5F9] font-medium">
                    <input
                      type="checkbox"
                      checked={showStepNumbers}
                      onChange={(e) => setShowStepNumbers(e.target.checked)}
                      className="w-3.5 h-3.5 rounded bg-[#10151F] border-[#324056] accent-[#98C1D9] focus:ring-0"
                    />
                    <span>Δ Adım</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[#F1F5F9] font-medium">
                    <input
                      type="checkbox"
                      checked={showNeedleDots}
                      onChange={(e) => setShowNeedleDots(e.target.checked)}
                      className="w-3.5 h-3.5 rounded bg-[#10151F] border-[#324056] accent-[#98C1D9] focus:ring-0"
                    />
                    <span>İğne</span>
                  </label>
                </div>
              </div>
            )}

            {/* Zemin & Adım Aralığı */}
            <div className="pt-2 border-t border-[#253042] space-y-1.5">
              <span className="text-[11px] font-semibold text-[#A7B7CC] block">
                Tuval Zemini &amp; Adım
              </span>
              <select
                value={backdropStyle}
                onChange={(e) =>
                  onChangeSimPrefs?.({ canvasBackdropStyle: e.target.value as CanvasBackdropStyle })
                }
                className="w-full bg-[#151B26] border border-[#324056] rounded-md px-2 py-1 text-xs text-[#F1F5F9] font-medium focus:outline-none focus:border-[#98C1D9] cursor-pointer"
              >
                {CANVAS_BACKDROP_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center justify-between gap-1 bg-[#151B26] px-2 py-1 rounded-md border border-[#324056]">
                <span className="text-[11px] font-medium text-[#A7B7CC]">Adım</span>
                <div className="flex items-center gap-0.5">
                  {CANVAS_STEP_INTERVAL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeSimPrefs?.({ canvasStepInterval: opt.value })}
                      title={opt.label}
                      className={`min-w-[24px] h-6 px-1.5 rounded text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                        stepInterval === opt.value
                          ? 'bg-[#3D5A80] text-[#E0FBFC]'
                          : 'text-[#A7B7CC] hover:text-white hover:bg-[#293241]'
                      }`}
                    >
                      {opt.value}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Universal Export & Share */}
            <div className="pt-2 border-t border-[#253042] space-y-1.5">
              <span className="text-[11px] font-semibold text-[#A7B7CC] block">
                Dışa Aktar &amp; Paylaş
              </span>
              <div className="grid grid-cols-1 gap-1">
                <button
                  type="button"
                  onClick={handleUniversalPngDownload}
                  className="w-full h-7.5 flex items-center justify-center gap-1.5 px-2.5 bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#F1F5F9] rounded-md text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                  <span>PNG İndir</span>
                </button>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={handleUniversalShare}
                    className="h-7.5 flex items-center justify-center gap-1.5 px-2 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-md text-xs font-semibold transition-colors cursor-pointer"
                    title="WhatsApp / Paylaş"
                  >
                    <Share2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Paylaş</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExportingPdf}
                    onClick={handleUniversalPdfShare}
                    className="h-7.5 flex items-center justify-center gap-1.5 px-2 bg-[#293241] hover:bg-[#323E52] border border-[#324056] disabled:opacity-60 text-[#F1F5F9] rounded-md text-xs font-semibold transition-colors cursor-pointer"
                    title="Yüksek Çözünürlüklü Çok Sayfalı PDF Paylaş"
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>{isExportingPdf ? 'Hazır...' : 'PDF Paylaş'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
      </div>
    </div>
  );

  return (
    <div ref={simWrapperRef} className="w-full max-w-none px-2 sm:px-3 py-2 space-y-2">
      {/* Copy Notification Banner */}
      {copyFeedback && (
        <div className="bg-[#1D2432] border border-[#98C1D9]/60 text-[#E0FBFC] px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2">
          <Check className="w-4 h-4 text-[#98C1D9] shrink-0" />
          <span>{copyFeedback}</span>
        </div>
      )}

      {/* MOBILE / TABLET COMPACT CONTROLS BAR */}
      <div className="flex lg:hidden items-center justify-between gap-2 bg-[#1D2432] border border-[#324056] rounded-xl px-3 py-2">
        <div className="flex items-center gap-2 min-w-0 text-xs">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: currentGb?.color || '#98C1D9' }}
          />
          <span className="font-mono font-bold text-[#E0FBFC]">{editingGbId}</span>
          <span className="text-[#4F617B]">·</span>
          <span className="font-mono text-[#A7B7CC] tabular-nums truncate">
            {totalCourses}K × {totalNeedles}İ
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileControlsOpen(true)}
          className="h-9 px-3 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0" />
          <span>Simülasyon Ayarları</span>
        </button>
      </div>

      {/* MAIN CAD WORKSPACE: LEFT SIMPLIFIED SIDEBAR (DESKTOP) + FULL-BLEED VIEWPORT WITH OVERLAYS */}
      <div className="flex flex-col lg:flex-row items-start gap-2.5">
        {!sidebarCollapsed && (
          <aside className="hidden lg:block lg:w-[248px] shrink-0 bg-[#1D2432] border border-[#324056] rounded-xl lg:h-[calc(100vh-64px)] lg:sticky lg:top-[56px] overflow-y-auto">
            {sidebarControlsContent}
          </aside>
        )}

        {/* RIGHT FULL-BLEED SIMULATION WORKSPACE (Taar drawer sits above viewport so opening pushes simulation down) */}
        <div className="flex-1 min-w-0 w-full flex flex-col gap-2">
          {/* 1. Collapsible Flow-Based Taar & Tarak Detayları Panel (pushes simulation viewport down) */}
          {isTaarExpanded && (
            <div className="w-full max-h-[56vh] flex flex-col bg-[#1D2432]/98 backdrop-blur-sm border border-[#324056] rounded-xl shadow-2xl overflow-hidden select-none wk-animate-fade">
              {/* Header Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#253042] bg-[#151B26]/80 text-xs shrink-0">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: currentGb?.color || '#98C1D9' }}
                  />
                  <span className="font-mono font-bold text-[#E0FBFC]">
                    {taarShowAll
                      ? `Tüm Taarlar (${activeBars.filter((id) => visibleBars[id] !== false).length} Aktif) · Düzenlenen: ${editingGbId}`
                      : `Taar: ${editingGbId}`}
                  </span>
                  <span className="font-mono text-[11px] text-[#A7B7CC] tabular-nums">
                    {filledNeedlesCount} Dolu / {needleCols - filledNeedlesCount} Boş · {needleCols} İğne
                  </span>
                  {currentGb?.yarnType && (
                    <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#10151F] border border-[#324056] font-mono text-[10px] text-[#98C1D9]">
                      {currentGb.yarnType} · {currentGb.dtex} dtex · {currentGb.tension} cN
                    </span>
                  )}
                  {currentGb?.threading && (
                    <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[#10151F] border border-[#324056] font-mono text-[10px] text-[#A7B7CC] truncate max-w-[140px]">
                      {currentGb.threading}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="hidden lg:inline text-[10px] text-[#7C90AA]">
                    İğneye tıkla/sürükle ({editingGbId})
                  </span>
                  <kbd className="hidden sm:inline px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#151B26] border border-[#324056] text-[#A7B7CC]">
                    Esc
                  </kbd>
                  <button
                    type="button"
                    onClick={() => setIsTaarExpanded(false)}
                    className="w-7 h-7 rounded-md bg-[#293241] hover:bg-[#323E52] text-[#A7B7CC] hover:text-white flex items-center justify-center cursor-pointer"
                    title="Taar Çekmecesini Kapat (Esc)"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Body: Left Direct Tarak Selector & Details + Right Needle Grid */}
              <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
                {/* Left Direct Tarak Selector & Bar Details */}
                <div className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[#253042] bg-[#151B26]/60 p-2.5 space-y-2 overflow-y-auto max-h-48 md:max-h-none">
                  <button
                    type="button"
                    onClick={() => setTaarShowAll((v) => !v)}
                    aria-pressed={taarShowAll}
                    className={`w-full px-2.5 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      taarShowAll
                        ? 'bg-[#3D5A80]/40 border-[#98C1D9] text-[#E0FBFC]'
                        : 'bg-[#1D2432] border-[#324056] text-[#A7B7CC] hover:text-white hover:border-[#4F617B]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="grid grid-cols-2 grid-rows-2 w-3.5 h-3.5 rounded-[2px] overflow-hidden shrink-0 border border-white/25">
                        {activeBars.slice(0, 4).map((id, idx) => (
                          <span
                            key={id || idx}
                            style={{ backgroundColor: currentGuideBars[id]?.color || '#6E9AC8' }}
                          />
                        ))}
                      </span>
                      <span className="truncate">Tüm Taarlar (Çok Renkli)</span>
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#10151F] border border-[#324056]">
                      {taarShowAll ? 'Açık' : 'Kapalı'}
                    </span>
                  </button>

                  <div className="text-[10px] font-semibold text-[#7C90AA] uppercase tracking-wider px-0.5 pt-0.5">
                    Direkt Tarak Seçimi &amp; Detaylar
                  </div>

                  <div className="space-y-1.5">
                    {activeBars.map((gbId) => {
                      const gb = currentGuideBars[gbId];
                      if (!gb) return null;
                      const isSelected = editingGbId === gbId;
                      const isVisible = visibleBars[gbId] !== false;
                      const metrics = guideBarCalculations[gbId];
                      const barFilled = Array.from({ length: needleCols }, (_, idx) =>
                        typeof gb.threadingArray?.[idx] === 'boolean'
                          ? gb.threadingArray[idx]
                          : idx % 2 === 0
                      ).filter(Boolean).length;

                      return (
                        <div
                          key={gbId}
                          className={`rounded-lg border px-2 py-1.5 transition-colors ${
                            isSelected
                              ? 'bg-[#293241] border-[#98C1D9]'
                              : 'bg-[#1D2432]/75 border-[#253042] hover:border-[#324056]'
                          } ${!isVisible ? 'opacity-55' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingGbId(gbId)}
                              className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
                                style={{ backgroundColor: gb.color || '#98C1D9' }}
                              />
                              <span className="font-mono font-bold text-xs text-[#F1F5F9]">
                                {gbId}
                              </span>
                              <span className="text-[10px] font-mono text-[#A7B7CC] truncate">
                                {gb.threading || 'Full'}
                              </span>
                              {isSelected && (
                                <span className="text-[9px] font-semibold px-1 py-0.5 rounded bg-[#3D5A80] text-[#E0FBFC] shrink-0">
                                  Düzenle
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setVisibleBars((prev) => ({
                                  ...prev,
                                  [gbId]: prev[gbId] === false,
                                }))
                              }
                              title={isVisible ? `${gbId} Gizle` : `${gbId} Göster`}
                              className="w-6 h-6 rounded flex items-center justify-center text-[#A7B7CC] hover:text-white hover:bg-[#151B26] cursor-pointer shrink-0"
                            >
                              {isVisible ? (
                                <Eye className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                              )}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditingGbId(gbId)}
                            className="w-full mt-1 flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono text-[#A7B7CC] cursor-pointer text-left"
                          >
                            <span>
                              {gb.yarnType} · {gb.dtex} dtex · {gb.tension} cN
                            </span>
                            <span className="text-[#E0FBFC] font-semibold tabular-nums">
                              {metrics ? `${metrics.requiredYarnCount}T` : ''} · {barFilled}/{needleCols}İ
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Needle Matrix (Single Bar or Multi-Bar Split Color Cells) */}
                <div className="flex-1 min-w-0 p-2.5 overflow-y-auto space-y-1.5">
                  {taarShowAll && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1 text-[11px] text-[#A7B7CC]">
                      <span>
                        Aynı iğnedeki tarak renkleri otomatik bölünür (1–4 renkli hücre). Tıklayarak{' '}
                        <strong style={{ color: currentGb?.color || '#98C1D9' }}>{editingGbId}</strong>{' '}
                        dizimini düzenleyebilirsiniz.
                      </span>
                      <div className="flex items-center gap-2 font-mono text-[10px]">
                        {activeBars
                          .filter((id) => visibleBars[id] !== false)
                          .map((id) => (
                            <span key={id} className="inline-flex items-center gap-1">
                              <span
                                className="w-2 h-2 rounded-xs"
                                style={{ backgroundColor: currentGuideBars[id]?.color || '#6E9AC8' }}
                              />
                              <span className="text-[#E0FBFC]">{id}</span>
                            </span>
                          ))}
                      </div>
                    </div>
                  )}

                  {Array.from({ length: Math.ceil(needleCols / 30) }).map((_, rowIndex) => {
                    const rowNeedleIndices = Array.from(
                      { length: Math.min(30, needleCols - rowIndex * 30) },
                      (_, k) => rowIndex * 30 + k
                    );
                    const rowFilled = rowNeedleIndices.filter(
                      (idx) => currentThreading[idx] ?? false
                    ).length;
                    const rowEmpty = rowNeedleIndices.length - rowFilled;

                    return (
                      <div key={rowIndex} className="flex items-center gap-1 sm:gap-1.5">
                        {rowIndex === 0 ? (
                          <div
                            className="h-8 sm:h-6.5 w-[54px] px-1.5 flex items-center justify-center gap-1 rounded-md border border-[#324056] bg-[#151B26] text-[11px] font-mono font-bold whitespace-nowrap shrink-0"
                            title={
                              taarShowAll
                                ? `Tüm Taarlar · Aktif Düzenleme: ${editingGbId}`
                                : `Düzenlenen Tarak: ${editingGbId}`
                            }
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: currentGb?.color || '#98C1D9' }}
                            />
                            <span style={{ color: currentGb?.color || '#98C1D9' }}>
                              {editingGbId}
                            </span>
                          </div>
                        ) : (
                          <div className="w-[54px] shrink-0 hidden sm:block" />
                        )}

                        <div
                          className="grid grid-cols-10 sm:grid-cols-15 lg:grid-cols-[repeat(30,minmax(0,1fr))] gap-0.5 flex-1 min-w-0 touch-none"
                          onPointerMove={(e) => {
                            if (!isMouseDownRef.current) return;
                            const elem = document.elementFromPoint(e.clientX, e.clientY);
                            const needleBtn = elem?.closest('[data-needle-idx]');
                            if (needleBtn) {
                              const idx = parseInt(
                                needleBtn.getAttribute('data-needle-idx') || '-1',
                                10
                              );
                              if (
                                idx >= 0 &&
                                idx < needleCols &&
                                lastDragIdxRef.current !== idx
                              ) {
                                lastDragIdxRef.current = idx;
                                handleSetNeedleBatch([idx], dragTargetValRef.current);
                              }
                            }
                          }}
                        >
                          {rowNeedleIndices.map((nIdx) => {
                            const isThreaded = currentThreading[nIdx] ?? false;
                            const gbColor = currentGb?.color || '#3D5A80';

                            const occupyingBars = taarShowAll
                              ? activeBars.filter((id) => {
                                  if (visibleBars[id] === false) return false;
                                  const b = currentGuideBars[id];
                                  if (!b) return false;
                                  if (
                                    b.threadingArray &&
                                    typeof b.threadingArray[nIdx] === 'boolean'
                                  ) {
                                    return b.threadingArray[nIdx];
                                  }
                                  return nIdx % 2 === 0;
                                })
                              : isThreaded
                              ? [editingGbId]
                              : [];

                            const occupyingColors = occupyingBars.map(
                              (id) => currentGuideBars[id]?.color || '#6E9AC8'
                            );
                            const splitColors = occupyingColors.slice(0, 4);
                            const hasAny = occupyingColors.length > 0;

                            let splitBackground: string | undefined;
                            if (splitColors.length === 1) {
                              splitBackground = splitColors[0];
                            } else if (splitColors.length === 2) {
                              splitBackground = `linear-gradient(90deg, ${splitColors[0]} 0% 50%, ${splitColors[1]} 50% 100%)`;
                            } else if (splitColors.length === 3) {
                              splitBackground = `linear-gradient(90deg, ${splitColors[0]} 0% 33.33%, ${splitColors[1]} 33.33% 66.66%, ${splitColors[2]} 66.66% 100%)`;
                            }

                            return (
                              <button
                                key={nIdx}
                                data-needle-idx={nIdx}
                                type="button"
                                onPointerDown={(e) => {
                                  e.preventDefault();
                                  try {
                                    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                                      e.currentTarget.releasePointerCapture(e.pointerId);
                                    }
                                  } catch {}
                                  isMouseDownRef.current = true;
                                  lastDragIdxRef.current = nIdx;
                                  const nextVal = !isThreaded;
                                  dragTargetValRef.current = nextVal;
                                  handleSetNeedleBatch([nIdx], nextVal);
                                }}
                                onPointerEnter={() => {
                                  if (
                                    isMouseDownRef.current &&
                                    lastDragIdxRef.current !== nIdx
                                  ) {
                                    lastDragIdxRef.current = nIdx;
                                    handleSetNeedleBatch([nIdx], dragTargetValRef.current);
                                  }
                                }}
                                className={`relative overflow-hidden h-8 sm:h-6.5 flex items-center justify-center rounded-xs border text-xs sm:text-[11px] font-mono font-bold transition-colors cursor-pointer select-none touch-none tabular-nums ${
                                  hasAny
                                    ? isThreaded && taarShowAll
                                      ? 'border-white/75 text-white font-black'
                                      : 'border-transparent text-white font-black'
                                    : 'bg-[#151B26] border-[#253042] text-[#7C90AA] hover:border-[#324056] hover:text-[#F1F5F9]'
                                }`}
                                style={{
                                  background:
                                    splitColors.length >= 1 && splitColors.length <= 3
                                      ? splitBackground
                                      : !taarShowAll && isThreaded
                                      ? gbColor
                                      : undefined,
                                }}
                                title={
                                  taarShowAll
                                    ? `İğne ${nIdx}: ${
                                        occupyingBars.length > 0
                                          ? `${occupyingBars.join(', ')} Dolu`
                                          : 'Boş'
                                      }${occupyingBars.length > 4 ? ` (+${occupyingBars.length - 4})` : ''}`
                                    : `İğne ${nIdx}: ${isThreaded ? 'Dolu' : 'Boş'}`
                                }
                              >
                                {splitColors.length === 4 && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute inset-0 grid grid-cols-2 grid-rows-2 pointer-events-none"
                                  >
                                    <span style={{ backgroundColor: splitColors[0] }} />
                                    <span style={{ backgroundColor: splitColors[1] }} />
                                    <span style={{ backgroundColor: splitColors[2] }} />
                                    <span style={{ backgroundColor: splitColors[3] }} />
                                  </span>
                                )}
                                {(() => {
                                  const textStyle: React.CSSProperties | undefined =
                                    hasAny && splitColors.length <= 1
                                      ? (() => {
                                          const c = (splitColors[0] || gbColor || '#6E9AC8').replace('#', '');
                                          const r = parseInt(c.slice(0, 2), 16) || 0;
                                          const g = parseInt(c.slice(2, 4), 16) || 0;
                                          const b = parseInt(c.slice(4, 6), 16) || 0;
                                          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                                          return { color: lum > 158 ? '#0F172A' : '#FFFFFF' };
                                        })()
                                      : hasAny
                                      ? {
                                          color: '#FFFFFF',
                                          WebkitTextStroke: '2.2px rgba(11, 15, 23, 0.92)',
                                          paintOrder: 'stroke fill',
                                        }
                                      : undefined;
                                  return (
                                    <span className="relative z-10 leading-none" style={textStyle}>
                                      {nIdx}
                                    </span>
                                  );
                                })()}
                              </button>
                            );
                          })}
                        </div>

                        <div
                          className="h-8 sm:h-6.5 px-2 flex items-center justify-center gap-1 rounded-md border border-[#324056] bg-[#151B26] text-[11px] sm:text-xs font-mono font-bold whitespace-nowrap shrink-0 tabular-nums self-start lg:self-center"
                          title={`Satır ${rowIndex + 1} (${editingGbId}): ${rowFilled} Dolu / ${rowEmpty} Boş`}
                        >
                          <span className="text-emerald-400">{rowFilled}</span>
                          <span className="text-[#4F617B] font-normal">/</span>
                          <span className="text-rose-400">{rowEmpty}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 2. Simulation Viewport Host + Floating Overlays */}
          <div ref={viewportHostRef} className="w-full relative">
            {/* Floating Top-Left Bar: Optional Floating Expand Button (when collapsed) + Taar Chip */}
            <div className="absolute top-3 left-3 z-20 flex items-center gap-2 max-w-[calc(100%-24px)]">
              {sidebarCollapsed && (
                <button
                  type="button"
                  onClick={toggleSidebarCollapsed}
                  title="Simülasyon Araç Panelini Aç ([)"
                  aria-label="Simülasyon Araç Panelini Aç"
                  className="hidden lg:flex w-8 h-8 items-center justify-center rounded-lg bg-[#1D2432]/92 backdrop-blur-xs border border-[#324056] hover:bg-[#3D5A80] text-[#E0FBFC] shadow-lg cursor-pointer transition-colors shrink-0"
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsTaarExpanded((v) => !v)}
                aria-expanded={isTaarExpanded}
                title="Taar İğne Dizimini Düzenle (T)"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1D2432]/92 backdrop-blur-xs border border-[#324056] hover:bg-[#293241] text-xs shadow-lg cursor-pointer transition-colors min-w-0"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: currentGb?.color || '#98C1D9' }}
                />
                <span className="font-mono font-bold text-[#F1F5F9] shrink-0">
                  Taar: {editingGbId}
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap">
                  <span className="text-emerald-400">{filledNeedlesCount}D</span>
                  <span className="text-[#4F617B] mx-0.5">/</span>
                  <span className="text-rose-400">{needleCols - filledNeedlesCount}B</span>
                </span>
                <span className="hidden sm:inline text-[#98C1D9] font-semibold ml-1 shrink-0">
                  {isTaarExpanded ? 'Gizle ▴' : 'Düzenle ▾'}
                </span>
                <kbd className="hidden md:inline px-1 py-0.5 text-[10px] font-mono rounded bg-[#151B26] border border-[#324056] text-[#A7B7CC]">
                  T
                </kbd>
              </button>
            </div>

            {/* 3. Floating Top-Right Bar: Mod + Icon-Only Yatay/Dikey Sığdır + Zoom */}
          <div className="hidden sm:flex absolute top-3 right-3 z-20 items-center gap-1 bg-[#1D2432]/94 border border-[#324056] rounded-lg px-2 py-1 shadow-lg text-xs">
            <span className="px-1 font-semibold text-[#98C1D9]">
              {activeModeLabel || 'Kumaş 2D'}
            </span>
            <span className="text-[#4F617B]">·</span>

            {/* Icon-only Horizontal & Vertical Fit Buttons */}
            <button
              type="button"
              onClick={() => {
                if (onCustomFitHorizontal) {
                  onCustomFitHorizontal();
                } else {
                  applyHorizontalFit2D(true);
                }
              }}
              title="Yatay Sığdır (H)"
              aria-label="Yatay Sığdır"
              className={`hidden sm:inline-flex w-6 h-6 rounded items-center justify-center cursor-pointer transition-colors border ${
                isAutoZoom && !hasCustomViewport
                  ? 'bg-[#3D5A80] border-[#98C1D9]/60 text-[#E0FBFC]'
                  : 'bg-[#151B26] border-[#324056] text-[#A7B7CC] hover:text-white hover:bg-[#293241]'
              }`}
            >
              <MoveHorizontal className="w-3.5 h-3.5 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (onCustomFitVertical) {
                  onCustomFitVertical();
                } else {
                  applyVerticalFit2D();
                }
              }}
              title="Dikey Sığdır"
              aria-label="Dikey Sığdır"
              className="hidden sm:inline-flex w-6 h-6 rounded items-center justify-center cursor-pointer transition-colors border bg-[#151B26] border-[#324056] text-[#A7B7CC] hover:text-white hover:bg-[#293241]"
            >
              <MoveVertical className="w-3.5 h-3.5 shrink-0" />
            </button>

            {(!hasCustomViewport || onCustomZoomIn || onCustomZoomOut) && (
              <>
                <span className="hidden sm:inline text-[#4F617B]">·</span>
                <button
                  type="button"
                  onClick={() => {
                    if (onCustomZoomOut) {
                      onCustomZoomOut();
                    } else {
                      setIsAutoZoom(false);
                      setZoom((prev) => {
                        const step = prev > 2 ? 0.35 : 0.15;
                        const next = Math.max(0.25, Math.round((prev - step) * 100) / 100);
                        onChangeSimPrefs?.({ zoom: next });
                        return next;
                      });
                    }
                  }}
                  title="Uzaklaştır"
                  aria-label="Uzaklaştır"
                  className="hidden sm:flex w-6 h-6 rounded text-[#A7B7CC] hover:text-white hover:bg-[#293241] items-center justify-center cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="hidden sm:inline font-mono font-bold text-[#F1F5F9] tabular-nums min-w-[38px] text-center">
                  {customZoomLabel || `%${Math.round(zoom * 100)}`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (onCustomZoomIn) {
                      onCustomZoomIn();
                    } else {
                      setIsAutoZoom(false);
                      setZoom((prev) => {
                        const step = prev >= 2 ? 0.35 : 0.15;
                        const next = Math.min(8.0, Math.round((prev + step) * 100) / 100);
                        onChangeSimPrefs?.({ zoom: next });
                        return next;
                      });
                    }
                  }}
                  title="Yakınlaştır"
                  aria-label="Yakınlaştır"
                  className="hidden sm:flex w-6 h-6 rounded text-[#A7B7CC] hover:text-white hover:bg-[#293241] items-center justify-center cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          {/* 4. Simulation Canvas / 3D Viewport */}
          {hasCustomViewport ? (
            customViewport
          ) : (
            <div className="overflow-hidden bg-transparent relative">
              <div className="hidden sm:flex pointer-events-none absolute bottom-14 left-3 z-10 px-2 py-0.5 rounded bg-[#151B26]/80 border border-[#324056]/70 text-[10px] text-[#98C1D9]">
                Shift + Sürükle / Tekerlek: Ekran Kaydır
              </div>
              <div
                ref={fabricContainerRef}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onPointerDown={(e) => {
                  if ((e.shiftKey && e.button === 0) || e.button === 1) {
                    e.preventDefault();
                    setIsPanning2D(true);
                    panDrag2DRef.current = {
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: pan2D.x,
                      origY: pan2D.y,
                    };
                  }
                }}
                onWheel={(e) => {
                  if (e.ctrlKey || e.metaKey || e.altKey) {
                    e.preventDefault();
                    const stageEl = fabricStageRef.current;
                    if (stageEl) {
                      const rect = stageEl.getBoundingClientRect();
                      pendingZoomAnchorRef.current = {
                        clientX: e.clientX,
                        clientY: e.clientY,
                        cx: (e.clientX - rect.left) / zoom,
                        cy: (e.clientY - rect.top) / zoom,
                      };
                    }
                    setIsAutoZoom(false);
                    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
                    setZoom((prev) =>
                      Math.max(0.2, Math.min(8.0, Math.round(prev * factor * 100) / 100))
                    );
                  } else if (e.shiftKey) {
                    e.preventDefault();
                    const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? -e.deltaX : -e.deltaY;
                    setPan2D((prev) => ({ ...prev, x: prev.x + dx }));
                  }
                }}
                className={`px-1 pt-12 pb-16 overflow-auto bg-transparent block touch-pan-x touch-pan-y ${
                  isPanning2D ? 'cursor-grabbing select-none' : isShiftPressed ? 'cursor-grab' : ''
                } ${
                  isFullscreen || externalFs
                    ? 'h-[calc(100vh-64px)] max-h-none'
                    : 'h-[calc(100vh-124px)] lg:h-[calc(100vh-64px)] min-h-[440px]'
                }`}
              >
                <div
                  className="mx-auto"
                  style={{
                    width: `${Math.round(fabricCanvasWidth * zoom)}px`,
                    height: `${Math.round(canvasHeight * zoom)}px`,
                    overflow: 'visible',
                  }}
                >
                  <div
                    ref={fabricStageRef}
                    className="relative"
                    style={{
                      width: `${fabricCanvasWidth}px`,
                      height: `${canvasHeight}px`,
                      transform: `translate3d(${pan2D.x}px, ${pan2D.y}px, 0) scale(${zoom})`,
                      transformOrigin: 'top left',
                      transition: 'none',
                    }}
                  >
                    <canvas
                      ref={fabricCanvasRef}
                      style={{
                        width: `${fabricCanvasWidth}px`,
                        height: `${canvasHeight}px`,
                      }}
                      className={`bg-transparent block ${
                        webgpuDrawInfo.active ? 'opacity-0 pointer-events-none' : 'opacity-100'
                      }`}
                    />
                    {webgpuSupport.supported && (
                      <>
                        <canvas
                          ref={webgpuCanvasRef}
                          style={{
                            width: `${fabricCanvasWidth}px`,
                            height: `${canvasHeight}px`,
                          }}
                          className={`absolute inset-0 bg-transparent block ${
                            webgpuDrawInfo.active ? 'opacity-100' : 'opacity-0 pointer-events-none'
                          }`}
                        />
                        <canvas
                          ref={fabricOverlayCanvasRef}
                          style={{
                            width: `${fabricCanvasWidth}px`,
                            height: `${canvasHeight}px`,
                          }}
                          className={`absolute inset-0 pointer-events-none block ${
                            webgpuDrawInfo.active ? 'opacity-100' : 'opacity-0'
                          }`}
                        />
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4.5 Interactive 4x ProCAD Optical Loupe (Works across all 4 simulation modes) */}
          <ProCadLoupeOverlay
            enabled={loupeEnabled}
            containerRef={viewportHostRef}
            zoomFactor={4}
            modeLabel={activeModeLabel || 'Kumaş 2D'}
            onClose={() => setLoupeEnabled(false)}
            getSourceCanvases={() => {
              if (hasCustomViewport) {
                const c = customViewportCanvasGetterRef?.current?.();
                return c ? [c] : [];
              }
              const list: HTMLCanvasElement[] = [];
              if (fabricCanvasRef.current && fabricCanvasRef.current.width > 0) {
                list.push(fabricCanvasRef.current);
              } else {
                if (webgpuCanvasRef.current) list.push(webgpuCanvasRef.current);
                if (fabricOverlayCanvasRef.current) list.push(fabricOverlayCanvasRef.current);
              }
              return list;
            }}
            coordResolver={
              hasCustomViewport
                ? undefined
                : (clientX, clientY) => {
                    const targetCanvas =
                      (webgpuDrawInfo.active ? webgpuCanvasRef.current : fabricCanvasRef.current) ||
                      fabricCanvasRef.current;
                    if (!targetCanvas) return null;
                    const rect = targetCanvas.getBoundingClientRect();
                    if (
                      rect.width <= 0 ||
                      rect.height <= 0 ||
                      clientX < rect.left ||
                      clientX > rect.right ||
                      clientY < rect.top ||
                      clientY > rect.bottom
                    ) {
                      return null;
                    }
                    const cssX = ((clientX - rect.left) / rect.width) * fabricCanvasWidth;
                    const cssY = ((clientY - rect.top) / rect.height) * canvasHeight;
                    const nIdx = Math.round((cssX - padX) / Math.max(1, needlePitch)) + 1;
                    const cIdx = Math.floor((cssY - startY) / Math.max(1, coursePitch)) + 1;
                    if (nIdx < 1 || nIdx > totalNeedles || cIdx < 1 || cIdx > totalCourses) {
                      return null;
                    }
                    return `İ${nIdx} · K${cIdx}`;
                  }
            }
          />

          {/* 5. Floating Bottom-Center Course Playback Bar */}
          {canvasBottomOverlay && (
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex justify-center">
              <div className="pointer-events-auto max-w-full">{canvasBottomOverlay}</div>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* MOBILE / TABLET BOTTOM SHEET FOR SIMULATION CONTROLS */}
      <MobileBottomSheet
        open={mobileControlsOpen}
        onClose={() => setMobileControlsOpen(false)}
        title="Simülasyon Ayarları"
        subtitle={`${editingGbId} · ${filledNeedlesCount} Dolu / ${needleCols - filledNeedlesCount} Boş`}
      >
        <div className="-mx-4 -my-3">{sidebarControlsContent}</div>
      </MobileBottomSheet>
    </div>
  );
};
