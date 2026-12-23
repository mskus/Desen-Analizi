import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import {
  PatternData,
  PatternRow,
  GuideBarId,
  ActiveTab,
  SimulationWorkspacePrefs,
  CanvasBackdropStyle,
} from '../types';
import { NumericInput } from './common/NumericInput';
import { CadWorkspaceLayout, CadSidebarSection } from './ui/StudioPrimitives';
import { WebGl2DFilamentRenderer } from './gpu/webgpu2dRenderer';
import {
  CANVAS_BACKDROP_OPTIONS,
  CANVAS_STEP_INTERVAL_OPTIONS,
  drawCanvasBackdrop,
} from '../utils/canvasBackdrop';
import { getActiveCanvasColorHex, isActiveThemeLight } from '../utils/themePalettes';
import {
  Plus,
  Minus,
  Trash2,
  ZoomIn,
  ZoomOut,
  Undo2,
  Redo2,
  Copy,
  ClipboardPaste,
  ShieldCheck,
  Check,
  Dices,
  GripVertical,
  Eye,
  MoveHorizontal,
  MoveVertical,
  FlipVertical,
  CopyPlus,
  Hand,
  BoxSelect,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  X,
} from 'lucide-react';
import { calculateGuideBarMetrics, GuideBarCalcBadge } from '../utils/fabricCalculator';
import { ALL_GB_IDS } from '../utils/patternTableCalc';

interface InteractiveEditorTabProps {
  pattern: PatternData;
  onChangeRows: (rows: PatternRow[]) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onOpenSafetySettings: () => void;
  activeTab?: ActiveTab;
  setActiveTab?: (tab: ActiveTab) => void;
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  fabricWidthCm?: number;
  onChangeFabricWidth?: (widthCm: number) => void;
  simPrefs?: SimulationWorkspacePrefs;
  onChangeSimPrefs?: (partial: Partial<SimulationWorkspacePrefs>) => void;
  advisorJumpTarget?: { courseIndex: number; gbId?: GuideBarId; nonce: number } | null;
}

// Pure in-memory floating preview window geometry (survives tab switches, never persists to localStorage)
let inMemoryPreviewWindowRect: { x: number; y: number; width: number; height: number } | null = null;

export const InteractiveEditorTab: React.FC<InteractiveEditorTabProps> = ({
  pattern,
  onChangeRows,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onOpenSafetySettings,
  onToggleFullscreen,
  isFullscreen,
  fabricWidthCm = 410,
  onChangeFabricWidth,
  simPrefs,
  onChangeSimPrefs,
  advisorJumpTarget,
}) => {
  const [internalActiveGbId, setInternalActiveGbId] = useState<GuideBarId>(
    simPrefs?.editorActiveGbId || 'GB3'
  );
  const activeGbId: GuideBarId = simPrefs?.editorActiveGbId || internalActiveGbId;
  const setActiveGbId = (val: GuideBarId) => {
    setInternalActiveGbId(val);
    onChangeSimPrefs?.({ editorActiveGbId: val });
  };

  const canvasCardRef = useRef<HTMLDivElement | null>(null);
  const tableCardRef = useRef<HTMLDivElement | null>(null);
  const [isCanvasFullscreen, setIsCanvasFullscreen] = useState(false);
  const [isTableFullscreen, setIsTableFullscreen] = useState(false);
  const [isNavMode, setIsNavMode] = useState(false);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [marqueeRect, setMarqueeRect] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const marqueeRef = useRef<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    additive: boolean;
    baseSelection: number[];
    startCourseIdx: number;
    shiftKey: boolean;
  } | null>(null);
  const previewGpuRendererRef = useRef<WebGl2DFilamentRenderer | null>(null);
  const previewGpuCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [previewGpuReady, setPreviewGpuReady] = useState(false);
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

  const backdropStyle: CanvasBackdropStyle = simPrefs?.canvasBackdropStyle || 'dots_grid';
  const stepInterval: 1 | 2 | 4 | 8 = simPrefs?.canvasStepInterval || 1;

  const toggleFullscreen = (ref: React.RefObject<HTMLDivElement | null>, isTable = false) => {
    if (onToggleFullscreen) {
      onToggleFullscreen();
      return;
    }
    if (!ref.current) return;
    if (!document.fullscreenElement) {
      ref.current.requestFullscreen().catch((err) => console.error(err));
      if (isTable) setIsTableFullscreen(true);
      else setIsCanvasFullscreen(true);
    } else {
      document.exitFullscreen().catch((err) => console.error(err));
      if (isTable) setIsTableFullscreen(false);
      else setIsCanvasFullscreen(false);
    }
  };

  const [internalIsAutoZoom, setInternalIsAutoZoom] = useState<boolean>(
    simPrefs?.editorIsAutoZoom ?? true
  );
  const isAutoZoom = simPrefs?.editorIsAutoZoom ?? internalIsAutoZoom;
  const setIsAutoZoom = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(isAutoZoom) : updater;
    setInternalIsAutoZoom(next);
    onChangeSimPrefs?.({ editorIsAutoZoom: next });
  };

  const [internalZoom, setInternalZoom] = useState<number>(simPrefs?.editorZoom ?? 1);
  const zoom = simPrefs?.editorZoom ?? internalZoom;
  const setZoom = (updater: number | ((prev: number) => number)) => {
    const next = typeof updater === 'function' ? updater(zoom) : updater;
    setInternalZoom(next);
    onChangeSimPrefs?.({ editorZoom: next });
  };

  const [internalIsLivePreviewOpen, setInternalIsLivePreviewOpen] = useState<boolean>(
    simPrefs?.editorIsLivePreviewOpen ?? true
  );
  const isLivePreviewOpen = simPrefs?.editorIsLivePreviewOpen ?? internalIsLivePreviewOpen;
  const setIsLivePreviewOpen = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(isLivePreviewOpen) : updater;
    setInternalIsLivePreviewOpen(next);
    onChangeSimPrefs?.({ editorIsLivePreviewOpen: next });
  };

  useEffect(() => {
    if (!isLivePreviewOpen) {
      previewGpuRendererRef.current?.destroy();
      previewGpuRendererRef.current = null;
      setPreviewGpuReady(false);
      return;
    }
    const c = previewGpuCanvasRef.current;
    if (!c) return;
    const glr = new WebGl2DFilamentRenderer();
    if (glr.init(c)) {
      previewGpuRendererRef.current = glr;
      setPreviewGpuReady(true);
    } else {
      glr.destroy();
      setPreviewGpuReady(false);
    }
    return () => {
      glr.destroy();
      if (previewGpuRendererRef.current === glr) {
        previewGpuRendererRef.current = null;
      }
      setPreviewGpuReady(false);
    };
  }, [isLivePreviewOpen]);

  const [internalShowLiveFabricCard, setInternalShowLiveFabricCard] = useState<boolean>(
    simPrefs?.editorShowLiveFabricCard ?? true
  );
  const showLiveFabricCard = simPrefs?.editorShowLiveFabricCard ?? internalShowLiveFabricCard;
  const setShowLiveFabricCard = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(showLiveFabricCard) : updater;
    setInternalShowLiveFabricCard(next);
    onChangeSimPrefs?.({ editorShowLiveFabricCard: next });
  };

  const [quickInputText, setQuickInputText] = useState('');
  const [internalSelectedGbForQuick, setInternalSelectedGbForQuick] = useState<GuideBarId>(
    simPrefs?.editorSelectedGbForQuick || 'GB3'
  );
  const selectedGbForQuick: GuideBarId =
    simPrefs?.editorSelectedGbForQuick || internalSelectedGbForQuick;
  const setSelectedGbForQuick = (val: GuideBarId) => {
    setInternalSelectedGbForQuick(val);
    onChangeSimPrefs?.({ editorSelectedGbForQuick: val });
  };

  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [copiedRow, setCopiedRow] = useState<PatternRow | null>(null);
  const [copiedBatchRows, setCopiedBatchRows] = useState<PatternRow[]>([]);
  const [selectedRowIndices, setSelectedRowIndices] = useState<number[]>([]);
  const [lastSelectedRowIdx, setLastSelectedRowIdx] = useState<number | null>(null);
  const [draggedRowIndex, setDraggedRowIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!advisorJumpTarget) return;
    const total = pattern.rows?.length || 0;
    if (total === 0) return;
    const idx = Math.max(0, Math.min(total - 1, advisorJumpTarget.courseIndex));
    setSelectedRowIndices([idx]);
    setLastSelectedRowIdx(idx);
    if (advisorJumpTarget.gbId && pattern.guideBars?.[advisorJumpTarget.gbId]?.active) {
      setActiveGbId(advisorJumpTarget.gbId);
    }
    setActionMsg(
      `Akıllı Asistan: Kurs ${idx + 1}${advisorJumpTarget.gbId ? ` (${advisorJumpTarget.gbId})` : ''} seçildi.`
    );
    const t = window.setTimeout(() => setActionMsg(null), 3500);
    return () => window.clearTimeout(t);
  }, [advisorJumpTarget?.nonce]);

  const [internalPreviewRepeatX, setInternalPreviewRepeatX] = useState<number>(
    simPrefs?.editorPreviewRepeatX ?? 1
  );
  const previewRepeatX = simPrefs?.editorPreviewRepeatX ?? internalPreviewRepeatX;
  const setPreviewRepeatX = (updater: number | ((prev: number) => number)) => {
    const next = typeof updater === 'function' ? updater(previewRepeatX) : updater;
    setInternalPreviewRepeatX(next);
    onChangeSimPrefs?.({ editorPreviewRepeatX: next });
  };

  const [internalPreviewRepeatY, setInternalPreviewRepeatY] = useState<number>(
    simPrefs?.editorPreviewRepeatY ?? 1
  );
  const previewRepeatY = simPrefs?.editorPreviewRepeatY ?? internalPreviewRepeatY;
  const setPreviewRepeatY = (updater: number | ((prev: number) => number)) => {
    const next = typeof updater === 'function' ? updater(previewRepeatY) : updater;
    setInternalPreviewRepeatY(next);
    onChangeSimPrefs?.({ editorPreviewRepeatY: next });
  };

  // In-memory Floating Preview Window (survives tab switches, never writes to localStorage)
  const [previewWindow, setPreviewWindow] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    isDragging: boolean;
    isResizing: boolean;
    dragOffset: { x: number; y: number };
    resizeStart: { w: number; h: number; x: number; y: number };
  }>(() => {
    const savedWin = inMemoryPreviewWindowRect;
    const isSmallMobile = typeof window !== 'undefined' && window.innerWidth < 640;
    const initW = savedWin?.width
      ? (isSmallMobile ? Math.min(savedWin.width, Math.max(168, window.innerWidth - 28)) : savedWin.width)
      : isSmallMobile
      ? 188
      : 280;
    const initH = savedWin?.height
      ? (isSmallMobile ? Math.min(savedWin.height, 150) : savedWin.height)
      : isSmallMobile
      ? 135
      : 200;
    const defaultX = typeof window !== 'undefined' ? Math.max(10, window.innerWidth - initW - 14) : 20;
    const defaultY = typeof window !== 'undefined' ? Math.max(70, window.innerHeight - initH - 18) : 20;
    const clampedX = typeof window !== 'undefined' && savedWin?.x !== undefined
      ? Math.max(10, Math.min(window.innerWidth - initW - 10, savedWin.x))
      : defaultX;
    const clampedY = typeof window !== 'undefined' && savedWin?.y !== undefined
      ? Math.max(10, Math.min(window.innerHeight - initH - 10, savedWin.y))
      : defaultY;

    return {
      x: clampedX,
      y: clampedY,
      width: initW,
      height: initH,
      isDragging: false,
      isResizing: false,
      dragOffset: { x: 0, y: 0 },
      resizeStart: { w: initW, h: initH, x: 0, y: 0 },
    };
  });

  useEffect(() => {
    inMemoryPreviewWindowRect = {
      x: previewWindow.x,
      y: previewWindow.y,
      width: previewWindow.width,
      height: previewWindow.height,
    };
  }, [previewWindow.x, previewWindow.y, previewWindow.width, previewWindow.height]);

  const handleStartDragPreview = (e: React.PointerEvent) => {
    e.preventDefault();
    setPreviewWindow((prev) => ({
      ...prev,
      isDragging: true,
      dragOffset: {
        x: e.clientX - prev.x,
        y: e.clientY - prev.y,
      },
    }));
  };

  const handleStartResizePreview = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setPreviewWindow((prev) => ({
      ...prev,
      isResizing: true,
      resizeStart: {
        w: prev.width,
        h: prev.height,
        x: e.clientX,
        y: e.clientY,
      },
    }));
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (previewWindow.isDragging) {
        setPreviewWindow((prev) => ({
          ...prev,
          x: Math.max(
            10,
            Math.min(window.innerWidth - prev.width - 10, e.clientX - prev.dragOffset.x)
          ),
          y: Math.max(
            10,
            Math.min(window.innerHeight - prev.height - 10, e.clientY - prev.dragOffset.y)
          ),
        }));
      } else if (previewWindow.isResizing) {
        const dw = e.clientX - previewWindow.resizeStart.x;
        const dh = e.clientY - previewWindow.resizeStart.y;
        setPreviewWindow((prev) => ({
          ...prev,
          width: Math.max(180, Math.min(640, prev.resizeStart.w + dw)),
          height: Math.max(120, Math.min(480, prev.resizeStart.h + dh)),
        }));
      }
    };

    const handlePointerUp = () => {
      if (previewWindow.isDragging || previewWindow.isResizing) {
        setPreviewWindow((prev) => ({
          ...prev,
          isDragging: false,
          isResizing: false,
        }));
      }
    };

    if (previewWindow.isDragging || previewWindow.isResizing) {
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
    }
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [
    previewWindow.isDragging,
    previewWindow.isResizing,
    previewWindow.dragOffset,
    previewWindow.resizeStart,
  ]);

  const draggingRef = useRef<{
    courseIdx: number;
    gbId: GuideBarId;
    currentNeedle: number;
    anchorNeedle: number;
    bulkInitialNeedles?: Record<number, number>;
  } | null>(null);

  const [draggingNode, setDraggingNode] = useState<{
    courseIdx: number;
    gbId: GuideBarId;
    currentNeedle: number;
    anchorNeedle: number;
    bulkInitialNeedles?: Record<number, number>;
  } | null>(null);

  const [hoverInfo, setHoverInfo] = useState<{
    courseIdx: number;
    needle: number;
    x: number;
    y: number;
  } | null>(null);

  const touchDistRef = useRef<number | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorStageRef = useRef<HTMLDivElement | null>(null);
  const pendingZoomAnchorRef = useRef<{
    clientX: number;
    clientY: number;
    cx: number;
    cy: number;
  } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveFabricCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [internalEditorNeedles, setInternalEditorNeedles] = useState<number>(
    simPrefs?.editorNeedles ?? 32
  );
  const editorNeedles = simPrefs?.editorNeedles ?? internalEditorNeedles;
  const setEditorNeedles = (val: number) => {
    const clamped = Math.max(8, Math.min(96, Math.round(val)));
    setInternalEditorNeedles(clamped);
    onChangeSimPrefs?.({ editorNeedles: clamped });
  };

  const [editorNeedlesInputText, setEditorNeedlesInputText] = useState<string>(String(editorNeedles));

  useEffect(() => {
    setEditorNeedlesInputText(String(editorNeedles));
  }, [editorNeedles]);

  const rows = pattern.rows;
  // Independent Live Drag-and-Drop needle count (max 96 needles)
  const needleCols = editorNeedles;
  const needlePitch = needleCols > 64 ? 18 : needleCols > 32 ? 26 : 38;
  const coursePitch = 46;

  const activeBars = ALL_GB_IDS.filter(
    (id) => pattern.guideBars[id]?.active
  );

  // Guide Bar Calculation Engine: Fabric width, needle limit, threading repeat, and report repeat counts
  const guideBarCalculations = useMemo(() => {
    const map: Partial<Record<GuideBarId, ReturnType<typeof calculateGuideBarMetrics>>> = {};
    activeBars.forEach((id) => {
      const gb = pattern.guideBars[id];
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
  }, [activeBars, pattern.guideBars, rows, pattern.machine, pattern.safety, fabricWidthCm]);

  // Equal, tight left and right margins (36px left, 36px right)
  const startX = 36;
  const startY = 48;
  const canvasWidth = (needleCols - 1) * needlePitch + startX * 2;
  const canvasHeight = Math.max(420, startY + rows.length * coursePitch + 28);

  const showMsg = (msg: string) => {
    setActionMsg(msg);
    setTimeout(() => setActionMsg(null), 2200);
  };

  const calculateEditorFitZoom = useCallback(() => {
    if (!isAutoZoom) return;
    if (isFullscreen || isCanvasFullscreen) {
      // In fullscreen mode, keep 100% natural resolution or horizontal fit so it expands vertically
      const container = containerRef.current;
      if (container && container.clientWidth > 0 && canvasWidth > 0) {
        const fitW = (container.clientWidth - 16) / canvasWidth;
        const clampedW = Math.max(0.75, Math.min(1.0, Math.floor(fitW * 100) / 100));
        setZoom(clampedW);
      } else {
        setZoom(1.0);
      }
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    const availHeight = container.clientHeight > 0 ? container.clientHeight - 16 : 460;
    if (availHeight > 0 && canvasHeight > 0) {
      const fit = availHeight / canvasHeight;
      const clamped = Math.max(0.35, Math.min(1.5, Math.floor(fit * 100) / 100));
      setZoom(clamped);
    }
  }, [isAutoZoom, canvasHeight, canvasWidth, isFullscreen, isCanvasFullscreen]);

  useEffect(() => {
    calculateEditorFitZoom();
  }, [calculateEditorFitZoom, needleCols]);

  useEffect(() => {
    if (!isAutoZoom) return;
    const handleResize = () => calculateEditorFitZoom();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isAutoZoom, calculateEditorFitZoom]);

  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    if (!anchor) return;
    pendingZoomAnchorRef.current = null;
    const stageEl = editorStageRef.current;
    const container = containerRef.current;
    if (!stageEl || !container) return;
    const newRect = stageEl.getBoundingClientRect();
    const driftX = newRect.left + anchor.cx * zoom - anchor.clientX;
    const driftY = newRect.top + anchor.cy * zoom - anchor.clientY;
    if (Math.abs(driftX) > 0.25) container.scrollLeft += driftX;
    if (Math.abs(driftY) > 0.25) container.scrollTop += driftY;
  }, [zoom]);

  // Editor settings live purely in shared in-memory state (no localStorage auto-save)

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
        const zoomFactor = delta > 0 ? 0.04 : -0.04;
        setIsAutoZoom(false);
        setZoom((prev) => Math.max(0.35, Math.min(2.2, prev + zoomFactor)));
        touchDistRef.current = newDist;
      }
    }
  };

  const handleTouchEnd = () => {
    touchDistRef.current = null;
  };

  const getNeedleFromClientX = useCallback(
    (clientX: number): number => {
      const canvas = canvasRef.current;
      if (!canvas) return 0;
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const xInCanvas = (clientX - rect.left) * scaleX;
      const relativeX = xInCanvas - startX;
      const nearestNeedle = Math.round(relativeX / needlePitch);
      return Math.max(0, Math.min(needleCols - 1, nearestNeedle));
    },
    [needleCols, needlePitch, startX]
  );

  const getCourseFromClientY = useCallback(
    (clientY: number): number => {
      const canvas = canvasRef.current;
      if (!canvas) return 0;
      const rect = canvas.getBoundingClientRect();
      const scaleY = canvas.height / rect.height;
      const yInCanvas = (clientY - rect.top) * scaleY;
      const relativeY = yInCanvas - startY;
      const nearestCourse = Math.floor(relativeY / coursePitch);
      return Math.max(0, Math.min(rows.length - 1, nearestCourse));
    },
    [coursePitch, rows.length, startY]
  );

  const getCanvasCoordsFromClient = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / Math.max(1, rect.width);
      const scaleY = canvas.height / Math.max(1, rect.height);
      return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY,
      };
    },
    []
  );

  const getSoftColorBg = (hexColor: string, alpha = 0.12) => {
    if (hexColor && hexColor.startsWith('#')) {
      const hex = hexColor.replace('#', '');
      const r = parseInt(hex.substring(0, 2), 16) || 0;
      const g = parseInt(hex.substring(2, 4), 16) || 0;
      const b = parseInt(hex.substring(4, 6), 16) || 0;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    return 'transparent';
  };

  const drawEditorCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const { isLight } = drawCanvasBackdrop({
      ctx,
      width: canvas.width,
      height: canvas.height,
      style: backdropStyle,
      stepInterval,
      originX: startX,
      originY: startY,
      colStepPx: needlePitch,
      rowStepPx: coursePitch,
      cols: needleCols,
      rows: rows.length,
    });

    const currentDrag = draggingRef.current || draggingNode;
    const labelColor = isLight ? '#475569' : '#94a3b8';
    const subtleCourseStroke = isLight ? 'rgba(51, 65, 85, 0.10)' : 'rgba(148, 163, 184, 0.08)';
    const dotFill = isLight ? 'rgba(51, 65, 85, 0.30)' : 'rgba(148, 163, 184, 0.25)';

    ctx.font = 'bold 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';

    for (let n = 0; n < needleCols; n++) {
      const nx = startX + n * needlePitch;
      const isHovered =
        (currentDrag && currentDrag.currentNeedle === n) ||
        (hoverInfo && hoverInfo.needle === n);

      ctx.fillStyle = isHovered ? (isLight ? '#0284c7' : '#38bdf8') : labelColor;
      ctx.fillText(`İ${n}`, nx, startY - 18);

      if (isHovered) {
        ctx.strokeStyle = isLight ? 'rgba(2, 132, 199, 0.55)' : 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(nx, startY - 8);
        ctx.lineTo(nx, startY + rows.length * coursePitch + 8);
        ctx.stroke();
      }
    }

    const selectedSet = new Set(
      selectedRowIndices.filter((idx) => idx >= 0 && idx < rows.length)
    );

    const resolveLiveNeedle = (rIdx: number, gbId: GuideBarId, fallback: number): number => {
      if (!currentDrag || currentDrag.gbId !== gbId) return fallback;
      if (currentDrag.bulkInitialNeedles && rIdx in currentDrag.bulkInitialNeedles) {
        const delta = currentDrag.currentNeedle - currentDrag.anchorNeedle;
        return Math.max(0, Math.min(needleCols - 1, currentDrag.bulkInitialNeedles[rIdx] + delta));
      }
      if (currentDrag.courseIdx === rIdx) {
        return currentDrag.currentNeedle;
      }
      return fallback;
    };

    // Highlight selected course rows with soft cyan band
    if (selectedSet.size > 0) {
      const rowLeft = startX - 8;
      const rowWidth = (needleCols - 1) * needlePitch + 16;
      selectedSet.forEach((cIdx) => {
        const cy = startY + cIdx * coursePitch;
        ctx.save();
        ctx.fillStyle = isLight ? 'rgba(2, 132, 199, 0.11)' : 'rgba(56, 189, 248, 0.13)';
        ctx.fillRect(rowLeft, cy + 2, rowWidth, coursePitch - 4);
        ctx.fillStyle = isLight ? '#0284c7' : '#38bdf8';
        ctx.fillRect(rowLeft, cy + 2, 3, coursePitch - 4);
        ctx.restore();
      });
    }

    for (let c = 0; c <= rows.length; c++) {
      const cy = startY + c * coursePitch;
      if (backdropStyle !== 'clean_solid') {
        ctx.strokeStyle = subtleCourseStroke;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(startX - 10, cy);
        ctx.lineTo(startX + (needleCols - 1) * needlePitch + 10, cy);
        ctx.stroke();
      }

      // Draw Course labels on both left and right for visual symmetry
      if (c < rows.length) {
        const isRowSel = selectedSet.has(c);
        ctx.fillStyle = isRowSel ? (isLight ? '#0284c7' : '#38bdf8') : labelColor;
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`K${c + 1}`, startX - 12, cy + coursePitch / 2 + 4);
        ctx.textAlign = 'left';
        ctx.fillText(
          `K${c + 1}`,
          startX + (needleCols - 1) * needlePitch + 12,
          cy + coursePitch / 2 + 4
        );
      }
    }

    if (backdropStyle !== 'clean_solid') {
      ctx.fillStyle = dotFill;
      ctx.beginPath();
      for (let c = 0; c < rows.length; c++) {
        const cy = startY + c * coursePitch + coursePitch / 2;
        for (let n = 0; n < needleCols; n++) {
          if (n % stepInterval !== 0) continue;
          const nx = startX + n * needlePitch;
          ctx.moveTo(nx + 2.2, cy);
          ctx.arc(nx, cy, 2.2, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    }

    activeBars.forEach((gbId) => {
      const gb = pattern.guideBars[gbId];
      const isSelected = activeGbId === gbId;

      // 1. Yarn path across courses: connected curves, subtly transparent if skipped
      for (let rIdx = 1; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx];
        const prevRow = rows[rIdx - 1];
        const needleVal = resolveLiveNeedle(rIdx, gbId, row[gbId] || 0);
        const prevVal = resolveLiveNeedle(rIdx - 1, gbId, prevRow[gbId] || 0);

        const px = startX + needleVal * needlePitch;
        const py = startY + rIdx * coursePitch + coursePitch / 2;
        const prevX = startX + prevVal * needlePitch;
        const prevY = startY + (rIdx - 1) * coursePitch + coursePitch / 2;

        const isSkipped = row.skips?.[gbId] ?? false;

        ctx.save();
        ctx.strokeStyle = gb.color;
        ctx.lineWidth = isSelected ? (isSkipped ? 2.5 : 3.5) : (isSkipped ? 1.0 : 1.5);
        ctx.globalAlpha = isSkipped ? 0.35 : isSelected ? 1.0 : 0.45;
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Draw Nodes / Circles (with clean border, selection ring & specular highlight dot)
      rows.forEach((row, rIdx) => {
        const needleVal = resolveLiveNeedle(rIdx, gbId, row[gbId] || 0);
        const isDraggingThis =
          Boolean(currentDrag && currentDrag.gbId === gbId) &&
          (currentDrag?.courseIdx === rIdx ||
            Boolean(currentDrag?.bulkInitialNeedles && rIdx in currentDrag.bulkInitialNeedles));
        const isRowSelected = isSelected && selectedSet.has(rIdx);

        const px = startX + needleVal * needlePitch;
        const py = startY + rIdx * coursePitch + coursePitch / 2;
        const isSkipped = row.skips?.[gbId] ?? false;
        const nodeRadius = isSelected ? 7.5 : 4.5;

        ctx.save();
        ctx.globalAlpha = isSkipped ? 0.35 : 1.0;

        if (isRowSelected) {
          ctx.beginPath();
          ctx.arc(px, py, nodeRadius + 4.5, 0, Math.PI * 2);
          ctx.strokeStyle = isLight ? '#0284c7' : '#38bdf8';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(px, py, nodeRadius, 0, Math.PI * 2);
        ctx.fillStyle = gb.color;
        ctx.fill();

        ctx.strokeStyle = isDraggingThis || isRowSelected ? '#38bdf8' : isLight ? '#0f172a' : '#ffffff';
        ctx.lineWidth = isDraggingThis ? 2.5 : 1.2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px - nodeRadius * 0.3, py - nodeRadius * 0.3, Math.max(1, nodeRadius * 0.28), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.fill();

        ctx.restore();
      });
    });

    // Draw marquee selection box if active
    if (marqueeRect) {
      const rx = Math.min(marqueeRect.startX, marqueeRect.curX);
      const ry = Math.min(marqueeRect.startY, marqueeRect.curY);
      const rw = Math.abs(marqueeRect.curX - marqueeRect.startX);
      const rh = Math.abs(marqueeRect.curY - marqueeRect.startY);
      if (rw > 3 || rh > 3) {
        ctx.save();
        ctx.fillStyle = isLight ? 'rgba(2, 132, 199, 0.14)' : 'rgba(56, 189, 248, 0.16)';
        ctx.strokeStyle = isLight ? '#0284c7' : '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      }
    }
  }, [
    rows,
    activeBars,
    activeGbId,
    draggingNode,
    needleCols,
    coursePitch,
    needlePitch,
    startX,
    startY,
    hoverInfo,
    pattern.guideBars,
    backdropStyle,
    stepInterval,
    themeVersion,
    selectedRowIndices,
    marqueeRect,
  ]);

  // Mini Floating Preview Window: Full-Pattern Auto-Fit GPU Fabric Surface Simulation
  const drawPreviewCanvas = useCallback(() => {
    if (!isLivePreviewOpen) return;

    const currentDrag = draggingRef.current || draggingNode;
    const patternRepeatCols =
      pattern.safety?.maxAllowedNeedleNumber !== undefined &&
      pattern.safety.maxAllowedNeedleNumber >= 3
        ? Math.max(4, Math.min(300, Math.round(pattern.safety.maxAllowedNeedleNumber) + 1))
        : Math.max(4, needleCols);

    // GPU-accelerated WebGL2 preview path
    if (previewGpuReady && previewGpuRendererRef.current?.isReady() && rows.length > 0 && activeBars.length > 0) {
      const pW = Math.max(120, previewWindow.width - 14);
      const pH = Math.max(70, previewWindow.height - 36);
      const effectiveRows = currentDrag
        ? rows.map((r, idx) =>
            idx === currentDrag.courseIdx ? { ...r, [currentDrag.gbId]: currentDrag.currentNeedle } : r
          )
        : rows;
      const totNeedles = Math.max(2, patternRepeatCols * previewRepeatX);
      const totCourses = Math.max(1, effectiveRows.length * previewRepeatY);
      const padXPrev = 10;
      const startYPrev = 8;
      const pitchXPrev = (pW - padXPrev * 2) / Math.max(1, totNeedles - 1);
      const pitchYPrev = (pH - startYPrev * 2) / Math.max(1, totCourses);

      const res = previewGpuRendererRef.current.render({
        pattern: { ...pattern, rows: effectiveRows },
        guideBars: pattern.guideBars,
        barsToDisplay: activeBars,
        editingGbId: activeGbId,
        needleCols: patternRepeatCols,
        repeatX: previewRepeatX,
        repeatY: previewRepeatY,
        canvasWidth: pW,
        canvasHeight: pH,
        padX: padXPrev,
        startY: startYPrev,
        needlePitch: Math.max(1.2, pitchXPrev),
        coursePitch: Math.max(2, pitchYPrev),
        showNeedleDots: false,
        showPoreMesh: false,
        paperTheme: isActiveThemeLight() ? 'white' : 'dark',
        canvasBackdropStyle: backdropStyle,
        canvasStepInterval: stepInterval,
      });
      if (res.rendered) return;
    }

    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = getActiveCanvasColorHex();
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (rows.length === 0 || activeBars.length === 0) return;

    const totalNeedles = Math.max(1, patternRepeatCols * previewRepeatX);
    const totalCourses = Math.max(1, rows.length * previewRepeatY);

    // Compute exact horizontal bounding box [minXNeedle .. maxXNeedle] so ZERO shifted yarns clip
    let minXNeedle = Infinity;
    let maxXNeedle = -Infinity;

    const barThreadedGuides = new Map<GuideBarId, number[]>();
    activeBars.forEach((gbId) => {
      const gb = pattern.guideBars[gbId];
      if (!gb) return;
      const threadingArr =
        gb.threadingArray && gb.threadingArray.length > 0
          ? gb.threadingArray
          : Array.from({ length: patternRepeatCols }, (_, i) => i % 2 === 0);

      const guides: number[] = [];
      for (let g = 0; g < totalNeedles; g++) {
        const baseIdx = g % patternRepeatCols;
        if (threadingArr[baseIdx % threadingArr.length]) {
          guides.push(g);
        }
      }
      barThreadedGuides.set(gbId, guides);
      if (guides.length === 0) return;

      let barMinShift = Infinity;
      let barMaxShift = -Infinity;
      rows.forEach((row, rIdx) => {
        let s = row[gbId] || 0;
        if (currentDrag && currentDrag.courseIdx === rIdx && currentDrag.gbId === gbId) {
          s = currentDrag.currentNeedle;
        }
        if (s < barMinShift) barMinShift = s;
        if (s > barMaxShift) barMaxShift = s;
      });
      if (Number.isFinite(barMinShift)) {
        minXNeedle = Math.min(minXNeedle, guides[0] + barMinShift);
        maxXNeedle = Math.max(maxXNeedle, guides[guides.length - 1] + barMaxShift);
      }
    });

    if (!Number.isFinite(minXNeedle) || !Number.isFinite(maxXNeedle)) {
      minXNeedle = 0;
      maxXNeedle = Math.max(1, totalNeedles - 1);
    }

    const prevPadX = 10;
    const prevPadY = 10;
    const spanX = Math.max(1, maxXNeedle - minXNeedle);
    const spanY = Math.max(1, totalCourses - 1);
    const prevPitchX = (canvas.width - prevPadX * 2) / spanX;
    const prevPitchY = (canvas.height - prevPadY * 2) / spanY;
    const baseStroke = Math.max(0.8, Math.min(2.2, Math.min(prevPitchX, prevPitchY) * 0.45));

    // Subtle vertical needle wale guides across full fitted span
    const waleStep = Math.max(1, Math.ceil(spanX / 24));
    ctx.strokeStyle = isActiveThemeLight() ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let n = Math.ceil(minXNeedle); n <= Math.floor(maxXNeedle); n += waleStep) {
      const nx = prevPadX + (n - minXNeedle) * prevPitchX;
      ctx.moveTo(nx, prevPadY);
      ctx.lineTo(nx, canvas.height - prevPadY);
    }
    ctx.stroke();

    // Render all threaded needles for each active guide bar, fully fitted
    activeBars.forEach((gbId) => {
      const gb = pattern.guideBars[gbId];
      const guides = barThreadedGuides.get(gbId) || [];
      if (!gb || guides.length === 0) return;
      const isSelected = activeGbId === gbId;

      guides.forEach((g) => {
        for (let repY = 0; repY < previewRepeatY; repY++) {
          rows.forEach((row, rIdx) => {
            const c = repY * rows.length + rIdx;
            let shift = row[gbId] || 0;
            if (currentDrag && currentDrag.courseIdx === rIdx && currentDrag.gbId === gbId) {
              shift = currentDrag.currentNeedle;
            }
            const x = prevPadX + (g + shift - minXNeedle) * prevPitchX;
            const y = prevPadY + c * prevPitchY;

            if (c > 0) {
              const prevRowIdx = rIdx === 0 ? rows.length - 1 : rIdx - 1;
              const prevRow = rows[prevRowIdx];
              let prevShift = prevRow[gbId] || 0;
              if (
                currentDrag &&
                currentDrag.courseIdx === prevRowIdx &&
                currentDrag.gbId === gbId
              ) {
                prevShift = currentDrag.currentNeedle;
              }
              const prevX = prevPadX + (g + prevShift - minXNeedle) * prevPitchX;
              const prevY = prevPadY + (c - 1) * prevPitchY;
              const isSkipped = row.skips?.[gbId] ?? false;

              ctx.save();
              ctx.strokeStyle = gb.color;
              ctx.lineWidth = isSelected
                ? isSkipped
                  ? Math.max(0.7, baseStroke * 0.6)
                  : Math.max(1.1, baseStroke * 1.15)
                : isSkipped
                ? Math.max(0.6, baseStroke * 0.45)
                : baseStroke;
              ctx.globalAlpha = isSkipped ? 0.22 : isSelected ? 0.96 : 0.68;
              ctx.lineCap = 'round';
              if (isSkipped) {
                ctx.setLineDash([3, 3]);
              }

              ctx.beginPath();
              ctx.moveTo(prevX, prevY);
              ctx.lineTo(x, y);
              ctx.stroke();
              ctx.restore();
            }
          });
        }
      });
    });
  }, [
    rows,
    activeBars,
    activeGbId,
    draggingNode,
    isLivePreviewOpen,
    needleCols,
    previewRepeatX,
    previewRepeatY,
    pattern.guideBars,
    pattern.safety?.maxAllowedNeedleNumber,
    previewGpuReady,
    previewWindow.width,
    previewWindow.height,
    backdropStyle,
    stepInterval,
    themeVersion,
  ]);

  const drawLiveFabricCanvas = useCallback(() => {
    if (!showLiveFabricCard) return;
    const canvas = liveFabricCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = getActiveCanvasColorHex();
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (rows.length === 0 || activeBars.length === 0) return;

    const currentDrag = draggingRef.current || draggingNode;
    const patternRepeatCols =
      pattern.safety?.maxAllowedNeedleNumber !== undefined &&
      pattern.safety.maxAllowedNeedleNumber >= 3
        ? Math.max(4, Math.min(300, Math.round(pattern.safety.maxAllowedNeedleNumber) + 1))
        : Math.max(4, needleCols);
    const repeatY = rows.length < 10 ? 2 : 1;
    const totalCourses = Math.max(1, rows.length * repeatY);

    let minXNeedle = Infinity;
    let maxXNeedle = -Infinity;
    const barThreadedGuides = new Map<GuideBarId, number[]>();

    activeBars.forEach((gbId) => {
      const gb = pattern.guideBars[gbId];
      if (!gb) return;
      const threadingArr =
        gb.threadingArray && gb.threadingArray.length > 0
          ? gb.threadingArray
          : Array.from({ length: patternRepeatCols }, (_, i) => i % 2 === 0);

      const guides: number[] = [];
      for (let g = 0; g < patternRepeatCols; g++) {
        if (threadingArr[g % threadingArr.length]) guides.push(g);
      }
      barThreadedGuides.set(gbId, guides);
      if (guides.length === 0) return;

      let barMinShift = Infinity;
      let barMaxShift = -Infinity;
      rows.forEach((row, rIdx) => {
        let s = row[gbId] || 0;
        if (currentDrag && currentDrag.courseIdx === rIdx && currentDrag.gbId === gbId) {
          s = currentDrag.currentNeedle;
        }
        if (s < barMinShift) barMinShift = s;
        if (s > barMaxShift) barMaxShift = s;
      });
      if (Number.isFinite(barMinShift)) {
        minXNeedle = Math.min(minXNeedle, guides[0] + barMinShift);
        maxXNeedle = Math.max(maxXNeedle, guides[guides.length - 1] + barMaxShift);
      }
    });

    if (!Number.isFinite(minXNeedle) || !Number.isFinite(maxXNeedle)) {
      minXNeedle = 0;
      maxXNeedle = Math.max(1, patternRepeatCols - 1);
    }

    const fabPadX = 16;
    const fabPadY = 16;
    const spanX = Math.max(1, maxXNeedle - minXNeedle);
    const spanY = Math.max(1, totalCourses - 1);
    const fabPitchX = (canvas.width - fabPadX * 2) / spanX;
    const fabPitchY = (canvas.height - fabPadY * 2) / spanY;
    const strokeW = Math.max(1.1, Math.min(3, Math.min(fabPitchX, fabPitchY) * 0.45));

    activeBars.forEach((gbId) => {
      const gb = pattern.guideBars[gbId];
      const guides = barThreadedGuides.get(gbId) || [];
      if (!gb || guides.length === 0) return;

      ctx.save();
      ctx.strokeStyle = gb.color;
      ctx.lineWidth = strokeW;
      ctx.lineCap = 'round';
      ctx.beginPath();

      guides.forEach((g) => {
        for (let rep = 0; rep < repeatY; rep++) {
          rows.forEach((row, rIdx) => {
            const c = rep * rows.length + rIdx;
            let shift = row[gbId] || 0;
            if (currentDrag && currentDrag.courseIdx === rIdx && currentDrag.gbId === gbId) {
              shift = currentDrag.currentNeedle;
            }
            const x = fabPadX + (g + shift - minXNeedle) * fabPitchX;
            const y = fabPadY + c * fabPitchY;

            if (c > 0) {
              const prevRowIdx = rIdx === 0 ? rows.length - 1 : rIdx - 1;
              const prevRow = rows[prevRowIdx];
              let prevShift = prevRow[gbId] || 0;
              if (
                currentDrag &&
                currentDrag.courseIdx === prevRowIdx &&
                currentDrag.gbId === gbId
              ) {
                prevShift = currentDrag.currentNeedle;
              }
              const prevX = fabPadX + (g + prevShift - minXNeedle) * fabPitchX;
              const prevY = fabPadY + (c - 1) * fabPitchY;

              ctx.moveTo(prevX, prevY);
              ctx.quadraticCurveTo((prevX + x) / 2, (prevY + y) / 2, x, y);
            }
          });
        }
      });
      ctx.stroke();
      ctx.restore();
    });
  }, [rows, activeBars, draggingNode, showLiveFabricCard, needleCols, pattern.guideBars, pattern.safety?.maxAllowedNeedleNumber, themeVersion]);

  useEffect(() => {
    const animId = requestAnimationFrame(() => {
      drawEditorCanvas();
    });
    return () => cancelAnimationFrame(animId);
  }, [drawEditorCanvas]);

  useEffect(() => {
    const animId = requestAnimationFrame(() => {
      drawPreviewCanvas();
      drawLiveFabricCanvas();
    });
    return () => cancelAnimationFrame(animId);
  }, [drawPreviewCanvas, drawLiveFabricCanvas, previewWindow.width, previewWindow.height]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isNavMode) return;
    e.preventDefault();
    const courseIdx = getCourseFromClientY(e.clientY);
    const targetNeedle = getNeedleFromClientX(e.clientX);
    const pt = getCanvasCoordsFromClient(e.clientX, e.clientY);

    const existingNeedle = rows[courseIdx]?.[activeGbId] ?? 0;
    const isHitOnSelectedRow = validSelectedIndices.includes(courseIdx);
    const isNearExistingNode = Math.abs(targetNeedle - existingNeedle) <= 1;

    // Ctrl/Cmd + Click: toggle single course in multi-selection
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey) {
      toggleRowSelection(courseIdx, false);
      return;
    }

    // Bulk horizontal drag when grabbing a node on an already-selected course
    if (
      validSelectedIndices.length > 0 &&
      isHitOnSelectedRow &&
      isNearExistingNode &&
      !e.shiftKey &&
      (isSelectMode || validSelectedIndices.length > 1)
    ) {
      const bulkInitialNeedles: Record<number, number> = {};
      validSelectedIndices.forEach((idx) => {
        bulkInitialNeedles[idx] = rows[idx]?.[activeGbId] ?? 0;
      });
      const node = {
        courseIdx,
        gbId: activeGbId,
        currentNeedle: targetNeedle,
        anchorNeedle: targetNeedle,
        bulkInitialNeedles,
      };
      draggingRef.current = node;
      setDraggingNode(node);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      return;
    }

    // Marquee / Box selection (Shift+Drag or Selection Mode V)
    if (isSelectMode || e.shiftKey) {
      marqueeRef.current = {
        startX: pt.x,
        startY: pt.y,
        curX: pt.x,
        curY: pt.y,
        additive: e.ctrlKey || e.metaKey || e.shiftKey,
        baseSelection: validSelectedIndices,
        startCourseIdx: courseIdx,
        shiftKey: e.shiftKey,
      };
      setMarqueeRect({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      return;
    }

    // Standard single-node edit & drag
    const node = {
      courseIdx,
      gbId: activeGbId,
      currentNeedle: targetNeedle,
      anchorNeedle: targetNeedle,
    };
    draggingRef.current = node;
    setDraggingNode(node);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    const updated = rows.map((r, idx) =>
      idx === courseIdx ? { ...r, [activeGbId]: targetNeedle } : r
    );
    onChangeRows(updated);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isNavMode) return;
    const courseIdx = getCourseFromClientY(e.clientY);
    const needle = getNeedleFromClientX(e.clientX);

    setHoverInfo((prev) => {
      if (
        prev &&
        prev.courseIdx === courseIdx &&
        prev.needle === needle &&
        Math.abs(prev.x - e.clientX) < 6 &&
        Math.abs(prev.y - e.clientY) < 6
      ) {
        return prev;
      }
      return { courseIdx, needle, x: e.clientX, y: e.clientY };
    });

    if (marqueeRef.current) {
      const pt = getCanvasCoordsFromClient(e.clientX, e.clientY);
      marqueeRef.current.curX = pt.x;
      marqueeRef.current.curY = pt.y;
      setMarqueeRect({
        startX: marqueeRef.current.startX,
        startY: marqueeRef.current.startY,
        curX: pt.x,
        curY: pt.y,
      });

      const rx1 = Math.min(marqueeRef.current.startX, pt.x);
      const rx2 = Math.max(marqueeRef.current.startX, pt.x);
      const ry1 = Math.min(marqueeRef.current.startY, pt.y);
      const ry2 = Math.max(marqueeRef.current.startY, pt.y);

      if (Math.hypot(rx2 - rx1, ry2 - ry1) >= 6) {
        const hitIndices: number[] = [];
        rows.forEach((row, rIdx) => {
          const cy = startY + rIdx * coursePitch + coursePitch / 2;
          const rowTop = startY + rIdx * coursePitch;
          const rowBot = rowTop + coursePitch;
          const yOverlaps = rowBot >= ry1 && rowTop <= ry2;
          if (!yOverlaps) return;
          const nx = startX + (row[activeGbId] ?? 0) * needlePitch;
          // Select if node X is inside horizontal span OR marquee spans vertically across the row
          if ((nx >= rx1 - 10 && nx <= rx2 + 10) || rx2 - rx1 < needlePitch * 0.5) {
            if (cy >= ry1 - coursePitch * 0.35 && cy <= ry2 + coursePitch * 0.35) {
              hitIndices.push(rIdx);
            }
          }
        });
        const nextSel = marqueeRef.current.additive
          ? Array.from(new Set([...marqueeRef.current.baseSelection, ...hitIndices]))
          : hitIndices;
        setSelectedRowIndices(nextSel);
      }
      return;
    }

    if (!draggingRef.current) return;
    if (needle !== draggingRef.current.currentNeedle) {
      draggingRef.current.currentNeedle = needle;
      setDraggingNode({ ...draggingRef.current });

      if (draggingRef.current.bulkInitialNeedles) {
        const delta = needle - draggingRef.current.anchorNeedle;
        const initMap = draggingRef.current.bulkInitialNeedles;
        const dragGb = draggingRef.current.gbId;
        const updated = rows.map((r, idx) =>
          idx in initMap
            ? { ...r, [dragGb]: Math.max(0, Math.min(needleCols - 1, initMap[idx] + delta)) }
            : r
        );
        onChangeRows(updated);
      } else {
        const dragCourse = draggingRef.current.courseIdx;
        const dragGb = draggingRef.current.gbId;
        const updated = rows.map((r, idx) =>
          idx === dragCourse ? { ...r, [dragGb]: needle } : r
        );
        onChangeRows(updated);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isNavMode) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    if (marqueeRef.current) {
      const mq = marqueeRef.current;
      const dist = Math.hypot(mq.curX - mq.startX, mq.curY - mq.startY);
      if (dist < 6) {
        // Click in select mode or Shift+Click -> range/toggle course selection
        toggleRowSelection(mq.startCourseIdx, mq.shiftKey);
      }
      marqueeRef.current = null;
      setMarqueeRect(null);
      return;
    }

    const drag = draggingRef.current || draggingNode;
    if (drag) {
      if (drag.bulkInitialNeedles) {
        const delta = drag.currentNeedle - drag.anchorNeedle;
        if (delta !== 0) {
          const count = Object.keys(drag.bulkInitialNeedles).length;
          showMsg(`${count} seçili kurs ${drag.gbId} için ${delta > 0 ? `+${delta}` : delta} iğne taşındı.`);
        }
      } else {
        const { courseIdx, gbId, currentNeedle } = drag;
        const updated = rows.map((r, idx) =>
          idx === courseIdx ? { ...r, [gbId]: currentNeedle } : r
        );
        onChangeRows(updated);
      }
    }
    draggingRef.current = null;
    setDraggingNode(null);
  };

  const handleDoubleClickCanvas = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isNavMode) return;
    e.preventDefault();
    const courseIdx = getCourseFromClientY(e.clientY);
    const updated = rows.map((r, idx) => {
      if (idx === courseIdx) {
        const currentSkips = r.skips || {};
        const nextVal = !currentSkips[activeGbId];
        return {
          ...r,
          skips: {
            ...currentSkips,
            [activeGbId]: nextVal,
          },
        };
      }
      return r;
    });
    onChangeRows(updated);
  };

  const addRow = () => {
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
    if (rows.length <= 1) return;
    const lastCourseNum = rows[rows.length - 1]?.courseIndex || rows.length;
    const updated = rows
      .slice(0, rows.length - 1)
      .map((r, i) => ({ ...r, courseIndex: i + 1 }));
    onChangeRows(updated);
    showMsg(`Son kurs (K${lastCourseNum}) silindi.`);
  };

  const insertRowAfter = (rIdx: number) => {
    const prevR = rows[rIdx] || rows[0];
    const newRow: PatternRow = {
      id: 'ins-' + Date.now() + '-' + Math.random().toString(36).substring(2, 5),
      courseIndex: rIdx + 2,
      GB1: prevR.GB1,
      GB2: prevR.GB2,
      GB3: prevR.GB3,
      GB4: prevR.GB4,
      GB5: prevR.GB5,
      GB6: prevR.GB6,
    };
    const updated = [...rows];
    updated.splice(rIdx + 1, 0, newRow);
    const reindexed = updated.map((r, i) => ({
      ...r,
      courseIndex: i + 1,
      stepIndex: i + 1,
    }));
    onChangeRows(reindexed);
  };

  const reorderRows = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    const updated = [...rows];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    const reindexed = updated.map((r, i) => ({
      ...r,
      courseIndex: i + 1,
      stepIndex: i + 1,
    }));
    onChangeRows(reindexed);
  };

  const deleteRow = (index: number) => {
    if (rows.length <= 1) return;
    const updated = rows
      .filter((_, i) => i !== index)
      .map((r, i) => ({ ...r, courseIndex: i + 1 }));
    onChangeRows(updated);
    showMsg('Kurs satırı silindi.');
  };

  const copyRow = (row: PatternRow) => {
    setCopiedRow(row);
    showMsg(`K${row.courseIndex} satırı kopyalandı.`);
  };

  const pasteRow = () => {
    if (!copiedRow) return;
    const newRow: PatternRow = {
      ...copiedRow,
      id: 'paste-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      courseIndex: rows.length + 1,
    };
    onChangeRows([...rows, newRow]);
    showMsg('Kopyalanan satır eklendi.');
  };

  const duplicatePattern = () => {
    const duplicated = [...rows, ...rows].map((r, idx) => ({
      ...r,
      id: 'dup-' + idx + '-' + Date.now(),
      courseIndex: idx + 1,
    }));
    onChangeRows(duplicated);
    showMsg('Desen 2 katına çoğaltıldı.');
  };

  const mirrorPattern = () => {
    const reversed = [...rows].reverse().map((r, idx) => ({
      ...r,
      id: 'mir-' + idx + '-' + Date.now(),
      courseIndex: rows.length + idx + 1,
    }));
    onChangeRows([...rows, ...reversed]);
    showMsg('Desen simetrik aynalandı.');
  };

  const resetRowsToSingle = () => {
    const firstRow = rows[0] || {
      id: 'r1',
      courseIndex: 1,
      GB1: 0,
      GB2: 0,
      GB3: 1,
      GB4: 0,
      GB5: 2,
      GB6: 0,
    };
    onChangeRows([{ ...firstRow, courseIndex: 1 }]);
    showMsg('Tablo tek satıra sıfırlandı.');
  };

  const [copySourceGb, setCopySourceGb] = useState<GuideBarId>('GB3');
  const [copyTargetGb, setCopyTargetGb] = useState<string>('ALL');
  const [mirrorGbId, setMirrorGbId] = useState<GuideBarId>('GB3');

  const handleGenerateRandomPattern = () => {
    const totalCount = rows.length || 12;
    const maxJump = Math.max(1, pattern.safety?.maxSafeShoggingJump || 4);
    const maxNeedle = Math.max(7, needleCols - 1);

    const newRows: PatternRow[] = [];
    for (let c = 1; c <= totalCount; c++) {
      const prevRow = newRows[c - 2];
      const usedInRow = new Set<number>();
      const rowObj: PatternRow = {
        id: `rnd-${Date.now()}-${c}`,
        courseIndex: c,
        GB1: 0,
        GB2: 0,
        GB3: 0,
        GB4: 0,
        GB5: 0,
        GB6: 0,
      };

      activeBars.forEach((gbId) => {
        const prevVal = prevRow ? (prevRow[gbId] ?? 0) : Math.floor(Math.random() * (maxNeedle + 1));

        // Find candidate jumps within [-maxJump, +maxJump] that avoid needle collision with other active bars
        const candidateDeltas = Array.from({ length: maxJump * 2 + 1 }, (_, i) => i - maxJump)
          .sort(() => Math.random() - 0.5);

        let chosenVal = prevVal;
        let found = false;

        for (const delta of candidateDeltas) {
          const candidate = Math.max(0, Math.min(maxNeedle, prevVal + delta));
          if (!usedInRow.has(candidate)) {
            chosenVal = candidate;
            found = true;
            break;
          }
        }

        if (!found) {
          for (let n = 0; n <= maxNeedle; n++) {
            if (!usedInRow.has(n)) {
              chosenVal = n;
              break;
            }
          }
        }

        usedInRow.add(chosenVal);
        rowObj[gbId] = chosenVal;
      });

      newRows.push(rowObj);
    }
    onChangeRows(newRows);
    showMsg('Güvenli sınırlar içinde çakışmasız desen üretildi.');
  };

  const handleCopyGbChainCode = () => {
    const srcGb = copySourceGb;
    const tgtGb = copyTargetGb;

    const updated = rows.map((r) => {
      const srcVal = r[srcGb] ?? 0;
      if (tgtGb === 'ALL') {
        const newR = { ...r };
        activeBars.forEach((id) => {
          if (id !== srcGb) newR[id] = srcVal;
        });
        return newR;
      } else {
        return { ...r, [tgtGb as GuideBarId]: srcVal };
      }
    });
    onChangeRows(updated);
    showMsg(
      tgtGb === 'ALL'
        ? `${srcGb} zincir kodu tüm aktif taraklara kopyalandı.`
        : `${srcGb} zincir kodu ${tgtGb} tarağına kopyalandı.`
    );
  };

  const handleMirrorSingleGbChainCode = () => {
    const updated = rows.map((r, i) => {
      const sourceRow = rows[rows.length - 1 - i];
      return {
        ...r,
        [mirrorGbId]: sourceRow[mirrorGbId] ?? 0,
      };
    });
    onChangeRows(updated);
    showMsg(`${mirrorGbId} tarağı zincir kodu dikey aynalandı.`);
  };

  // Multi-row selection & batch editing helpers
  const validSelectedIndices = useMemo(
    () => selectedRowIndices.filter((idx) => idx >= 0 && idx < rows.length).sort((a, b) => a - b),
    [selectedRowIndices, rows.length]
  );

  const toggleRowSelection = (idx: number, shiftKey: boolean) => {
    if (shiftKey && lastSelectedRowIdx !== null) {
      const start = Math.min(lastSelectedRowIdx, idx);
      const end = Math.max(lastSelectedRowIdx, idx);
      const range: number[] = [];
      for (let i = start; i <= end; i++) range.push(i);
      setSelectedRowIndices((prev) => Array.from(new Set([...prev, ...range])));
    } else {
      setSelectedRowIndices((prev) =>
        prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
      );
    }
    setLastSelectedRowIdx(idx);
  };

  const toggleSelectAllRows = () => {
    if (validSelectedIndices.length === rows.length) {
      setSelectedRowIndices([]);
    } else {
      setSelectedRowIndices(rows.map((_, i) => i));
    }
  };

  const handleBatchShiftSelected = (delta: number) => {
    if (validSelectedIndices.length === 0) return;
    const selSet = new Set(validSelectedIndices);
    const updated = rows.map((r, idx) => {
      if (!selSet.has(idx)) return r;
      const cur = r[activeGbId] ?? 0;
      return {
        ...r,
        [activeGbId]: Math.max(0, Math.min(needleCols - 1, cur + delta)),
      };
    });
    onChangeRows(updated);
    showMsg(`${validSelectedIndices.length} satır ${activeGbId} için ${delta > 0 ? `+${delta}` : delta} kaydırıldı.`);
  };

  const handleBatchToggleSkipSelected = () => {
    if (validSelectedIndices.length === 0) return;
    const selSet = new Set(validSelectedIndices);
    const allSkipped = validSelectedIndices.every((idx) => Boolean(rows[idx]?.skips?.[activeGbId]));
    const nextSkipState = !allSkipped;
    const updated = rows.map((r, idx) => {
      if (!selSet.has(idx)) return r;
      return {
        ...r,
        skips: {
          ...(r.skips || {}),
          [activeGbId]: nextSkipState,
        },
      };
    });
    onChangeRows(updated);
    showMsg(
      `${validSelectedIndices.length} satırda ${activeGbId} atlama ${nextSkipState ? 'açıldı' : 'kapatıldı'}.`
    );
  };

  const handleBatchCopySelected = () => {
    if (validSelectedIndices.length === 0) return;
    const copied = validSelectedIndices.map((idx) => ({
      ...rows[idx],
      skips: rows[idx].skips ? { ...rows[idx].skips } : undefined,
    }));
    setCopiedBatchRows(copied);
    showMsg(`${copied.length} satır panoya kopyalandı.`);
  };

  const handleBatchPasteRows = () => {
    if (copiedBatchRows.length === 0) return;
    const insertAt =
      validSelectedIndices.length > 0
        ? validSelectedIndices[validSelectedIndices.length - 1] + 1
        : rows.length;
    const cloned = copiedBatchRows.map((r, k) => ({
      ...r,
      skips: r.skips ? { ...r.skips } : undefined,
      id: `bp-${Date.now()}-${k}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const updated = [...rows.slice(0, insertAt), ...cloned, ...rows.slice(insertAt)].map((r, i) => ({
      ...r,
      courseIndex: i + 1,
      stepIndex: i + 1,
    }));
    onChangeRows(updated);
    showMsg(`${cloned.length} satır K${insertAt + 1} konumundan yapıştırıldı.`);
  };

  const handleBatchDeleteSelected = () => {
    if (validSelectedIndices.length === 0) return;
    if (validSelectedIndices.length >= rows.length) {
      showMsg('En az 1 kurs satırı kalmalıdır.');
      return;
    }
    const selSet = new Set(validSelectedIndices);
    const updated = rows
      .filter((_, idx) => !selSet.has(idx))
      .map((r, i) => ({ ...r, courseIndex: i + 1, stepIndex: i + 1 }));
    onChangeRows(updated);
    setSelectedRowIndices([]);
    showMsg(`${selSet.size} satır silindi.`);
  };

  const handleBatchMoveVertical = (dir: -1 | 1) => {
    if (validSelectedIndices.length === 0) return;
    if (dir === -1 && validSelectedIndices[0] === 0) return;
    if (dir === 1 && validSelectedIndices[validSelectedIndices.length - 1] === rows.length - 1) return;

    const updated = [...rows];
    const selSet = new Set(validSelectedIndices);
    const nextSel: number[] = [];

    if (dir === -1) {
      for (let i = 1; i < updated.length; i++) {
        if (selSet.has(i) && !selSet.has(i - 1)) {
          const tmp = updated[i - 1];
          updated[i - 1] = updated[i];
          updated[i] = tmp;
          selSet.delete(i);
          selSet.add(i - 1);
        }
      }
    } else {
      for (let i = updated.length - 2; i >= 0; i--) {
        if (selSet.has(i) && !selSet.has(i + 1)) {
          const tmp = updated[i + 1];
          updated[i + 1] = updated[i];
          updated[i] = tmp;
          selSet.delete(i);
          selSet.add(i + 1);
        }
      }
    }

    selSet.forEach((idx) => nextSel.push(idx));
    nextSel.sort((a, b) => a - b);

    const reindexed = updated.map((r, i) => ({
      ...r,
      courseIndex: i + 1,
      stepIndex: i + 1,
    }));
    onChangeRows(reindexed);
    setSelectedRowIndices(nextSel);
    showMsg(`${nextSel.length} kurs ${dir === -1 ? 'yukarı' : 'aşağı'} taşındı.`);
  };

  const handleBatchDuplicateSelected = () => {
    if (validSelectedIndices.length === 0) return;
    const insertAt = validSelectedIndices[validSelectedIndices.length - 1] + 1;
    const cloned = validSelectedIndices.map((idx, k) => ({
      ...rows[idx],
      skips: rows[idx].skips ? { ...rows[idx].skips } : undefined,
      id: `dup-${Date.now()}-${k}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const updated = [...rows.slice(0, insertAt), ...cloned, ...rows.slice(insertAt)].map((r, i) => ({
      ...r,
      courseIndex: i + 1,
      stepIndex: i + 1,
    }));
    onChangeRows(updated);
    setSelectedRowIndices(cloned.map((_, k) => insertAt + k));
    showMsg(`${cloned.length} seçili kurs çoğaltıldı.`);
  };

  // Full keyboard shortcut support for Editor multi-select, bulk move, copy/paste, undo/redo, and bar switching
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedo();
        else onUndo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        onRedo();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        setSelectedRowIndices(rows.map((_, i) => i));
        showMsg(`Tüm ${rows.length} kurs seçildi.`);
        return;
      }
      if (e.key === 'Escape') {
        if (validSelectedIndices.length > 0 || isSelectMode || isNavMode) {
          setSelectedRowIndices([]);
          setIsSelectMode(false);
          setIsNavMode(false);
          marqueeRef.current = null;
          setMarqueeRect(null);
        }
        return;
      }

      if (mod && key === 'c' && validSelectedIndices.length > 0) {
        e.preventDefault();
        handleBatchCopySelected();
        return;
      }
      if (mod && key === 'v' && copiedBatchRows.length > 0) {
        e.preventDefault();
        handleBatchPasteRows();
        return;
      }
      if (mod && key === 'd' && validSelectedIndices.length > 0) {
        e.preventDefault();
        handleBatchDuplicateSelected();
        return;
      }

      if (!mod && !e.altKey) {
        if (key === 'v') {
          e.preventDefault();
          setIsSelectMode((prev) => {
            const next = !prev;
            if (next) setIsNavMode(false);
            return next;
          });
          return;
        }
        if (key === 'h') {
          e.preventDefault();
          setIsNavMode((prev) => {
            const next = !prev;
            if (next) setIsSelectMode(false);
            return next;
          });
          return;
        }
        if (key >= '1' && key <= '6') {
          const candidate = `GB${key}` as GuideBarId;
          if (pattern.guideBars[candidate]?.active) {
            e.preventDefault();
            setActiveGbId(candidate);
          }
          return;
        }
        if (validSelectedIndices.length > 0) {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            handleBatchShiftSelected(e.shiftKey ? -2 : -1);
            return;
          }
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            handleBatchShiftSelected(e.shiftKey ? 2 : 1);
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            handleBatchMoveVertical(-1);
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            handleBatchMoveVertical(1);
            return;
          }
          if (key === 'x') {
            e.preventDefault();
            handleBatchToggleSkipSelected();
            return;
          }
          if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            handleBatchDeleteSelected();
            return;
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const toggleCellSkip = (rowIndex: number, gbId: GuideBarId) => {
    const updated = rows.map((r, idx) => {
      if (idx === rowIndex) {
        const currentSkips = r.skips || {};
        const nextVal = !currentSkips[gbId];
        return {
          ...r,
          skips: {
            ...currentSkips,
            [gbId]: nextVal,
          },
        };
      }
      return r;
    });
    onChangeRows(updated);
  };

  const handleCellChange = (rowIndex: number, gb: GuideBarId, val: number) => {
    const updated = [...rows];
    updated[rowIndex] = {
      ...updated[rowIndex],
      [gb]: isNaN(val) ? 0 : Math.max(0, Math.min(needleCols - 1, val)),
    };
    onChangeRows(updated);
  };

  const handleQuickNotationParse = () => {
    if (!quickInputText.trim()) return;
    const numbers = quickInputText
      .replace(/[-.,/]/g, ' ')
      .trim()
      .split(/\s+/)
      .map((n) => parseInt(n, 10))
      .filter((n) => !isNaN(n));

    if (numbers.length === 0) return;

    const newRows: PatternRow[] = numbers.map((val, idx) => ({
      id: 'quick-' + idx + '-' + Date.now(),
      courseIndex: idx + 1,
      GB1: selectedGbForQuick === 'GB1' ? val : rows[idx]?.GB1 || 0,
      GB2: selectedGbForQuick === 'GB2' ? val : rows[idx]?.GB2 || 0,
      GB3: selectedGbForQuick === 'GB3' ? val : rows[idx]?.GB3 || 0,
      GB4: selectedGbForQuick === 'GB4' ? val : rows[idx]?.GB4 || 0,
      GB5: selectedGbForQuick === 'GB5' ? val : rows[idx]?.GB5 || 0,
      GB6: selectedGbForQuick === 'GB6' ? val : rows[idx]?.GB6 || 0,
    }));

    onChangeRows(newRows);
    setQuickInputText('');
    showMsg(`${selectedGbForQuick} zincir kodu uygulandı.`);
  };

  const editorSidebar = (
    <>
      {/* 1. Needle Span & Safety */}
      <CadSidebarSection
        title="Şema İğne Sayısı"
        right={
          <span className="text-[11px] font-mono text-[#7C90AA] tabular-nums">8–96</span>
        }
      >
        <div className="flex items-center gap-1.5">
          <div className="flex items-center justify-between flex-1 bg-[#151B26] px-2 py-1 rounded-lg border border-[#324056]">
            <button
              type="button"
              onClick={() => {
                const next = Math.max(8, editorNeedles - 1);
                setEditorNeedlesInputText(String(next));
                setEditorNeedles(next);
              }}
              className="w-6 h-6 flex items-center justify-center bg-[#293241] border border-[#324056] hover:bg-[#323E52] rounded text-[#E0FBFC] cursor-pointer transition-colors"
              title="İğne Eksilt (-1)"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={editorNeedlesInputText}
              onChange={(e) => {
                const valStr = e.target.value;
                setEditorNeedlesInputText(valStr);
                const parsed = parseInt(valStr, 10);
                if (!isNaN(parsed) && parsed >= 8 && parsed <= 96) {
                  setEditorNeedles(parsed);
                }
              }}
              onBlur={() => {
                const parsed = parseInt(editorNeedlesInputText, 10);
                const clamped = isNaN(parsed) ? 32 : Math.max(8, Math.min(96, parsed));
                setEditorNeedlesInputText(String(clamped));
                if (clamped !== editorNeedles) {
                  setEditorNeedles(clamped);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              className="w-12 bg-[#10151F] border border-[#324056] rounded px-1 py-0.5 text-center font-mono font-bold text-[#E0FBFC] focus:outline-none focus:border-[#98C1D9] tabular-nums text-xs"
              title="Şema İğne Sayısı"
            />
            <button
              type="button"
              onClick={() => {
                const next = Math.min(96, editorNeedles + 1);
                setEditorNeedlesInputText(String(next));
                setEditorNeedles(next);
              }}
              className="w-6 h-6 flex items-center justify-center bg-[#293241] border border-[#324056] hover:bg-[#323E52] rounded text-[#E0FBFC] cursor-pointer transition-colors"
              title="İğne Artır (+1)"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenSafetySettings}
            title="Emniyet & Sınır Ayarları"
            className="h-8 w-8 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#98C1D9] hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
          </button>
        </div>
      </CadSidebarSection>

      {/* 3. Course & Pattern Tools */}
      <CadSidebarSection title="Kurs & Desen Araçları">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={addRow}
            className="h-7.5 px-2 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Kurs Ekle</span>
          </button>
          <button
            type="button"
            onClick={deleteLastRow}
            disabled={rows.length <= 1}
            className="h-7.5 px-2 bg-rose-950/50 hover:bg-rose-900/60 border border-rose-700/70 text-rose-200 disabled:opacity-30 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            <span>Sonu Sil</span>
          </button>
          <button
            type="button"
            onClick={duplicatePattern}
            className="h-7.5 px-2 bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer"
            title="Deseni 2x Çoğalt"
          >
            <CopyPlus className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>2x Çoğalt</span>
          </button>
          <button
            type="button"
            onClick={mirrorPattern}
            className="h-7.5 px-2 bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer"
            title="Simetrik Aynala"
          >
            <FlipVertical className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Aynala</span>
          </button>
          <button
            type="button"
            onClick={handleGenerateRandomPattern}
            className="h-7.5 px-2 bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer"
            title="Otomatik Desen Üret"
          >
            <Dices className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Üret</span>
          </button>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="h-7.5 bg-[#151B26] border border-[#324056] text-[#F1F5F9] disabled:opacity-30 rounded-lg hover:bg-[#293241] transition-colors flex items-center justify-center cursor-pointer"
              title="Geri Al"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="h-7.5 bg-[#151B26] border border-[#324056] text-[#F1F5F9] disabled:opacity-30 rounded-lg hover:bg-[#293241] transition-colors flex items-center justify-center cursor-pointer"
              title="İleri Al"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        {copiedRow && (
          <button
            type="button"
            onClick={pasteRow}
            className="w-full h-8 px-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>Kopyalanan Satırı Yapıştır</span>
          </button>
        )}
      </CadSidebarSection>

      {/* 4. Viewport, Zoom & GPU Preview */}
      <CadSidebarSection title="Görünüm & Gezinme">
        <div className="space-y-1.5">
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() => {
                setIsSelectMode((prev) => {
                  const next = !prev;
                  if (next) setIsNavMode(false);
                  return next;
                });
              }}
              title="Kutu Seçim & Toplu Taşıma Modu (V)"
              className={`h-8 px-1.5 rounded-lg border text-[11px] font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                isSelectMode
                  ? 'bg-sky-600 text-white border-sky-400'
                  : 'bg-[#151B26] text-[#F1F5F9] border-[#324056] hover:bg-[#293241]'
              }`}
            >
              <BoxSelect className="w-3.5 h-3.5 shrink-0" />
              <span>Seç</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsNavMode((prev) => {
                  const next = !prev;
                  if (next) {
                    setIsSelectMode(false);
                    draggingRef.current = null;
                    setDraggingNode(null);
                    setHoverInfo(null);
                  }
                  return next;
                });
              }}
              title="Tuvali Kaydır (H)"
              className={`h-8 px-1.5 rounded-lg border text-[11px] font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                isNavMode
                  ? 'bg-[#EE6C4D] text-white border-[#EE6C4D]'
                  : 'bg-[#151B26] text-[#F1F5F9] border-[#324056] hover:bg-[#293241]'
              }`}
            >
              <Hand className="w-3.5 h-3.5 shrink-0" />
              <span>Kaydır</span>
            </button>
            <button
              type="button"
              onClick={() => setIsLivePreviewOpen((prev) => !prev)}
              title="Canlı Önizleme Penceresi"
              className={`h-8 px-1.5 rounded-lg border text-[11px] font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                isLivePreviewOpen
                  ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                  : 'bg-[#151B26] text-[#A7B7CC] border-[#324056] hover:bg-[#293241] hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Önizle</span>
            </button>
          </div>

          <div
            onWheel={(e) => {
              e.preventDefault();
              setIsAutoZoom(false);
              const delta = e.deltaY < 0 ? 0.05 : -0.05;
              setZoom((z) => Math.max(0.35, Math.min(2.2, Math.round((z + delta) * 100) / 100)));
            }}
            className="flex items-center justify-between gap-1 bg-[#151B26] p-1 rounded-lg border border-[#324056]"
          >
            <button
              type="button"
              onClick={() => {
                setIsAutoZoom(false);
                setZoom((z) => Math.max(0.35, Math.round((z - 0.15) * 100) / 100));
              }}
              className="text-[#A7B7CC] hover:text-white p-1.5 rounded hover:bg-[#293241] transition-colors cursor-pointer"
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
                setZoom((z) => Math.min(2.2, Math.round((z + 0.15) * 100) / 100));
              }}
              className="text-[#A7B7CC] hover:text-white p-1.5 rounded hover:bg-[#293241] transition-colors cursor-pointer"
              title="Yakınlaştır"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (containerRef.current) {
                  const availWidth = containerRef.current.clientWidth - 12;
                  if (availWidth > 0 && canvasWidth > 0) {
                    const fitW = availWidth / canvasWidth;
                    const clamped = Math.max(0.3, Math.min(1.6, Math.floor(fitW * 100) / 100));
                    setIsAutoZoom(false);
                    setZoom(clamped);
                  }
                }
              }}
              className="p-1.5 rounded bg-[#293241] text-[#E0FBFC] hover:bg-[#323E52] border border-[#324056] transition-colors cursor-pointer"
              title="Yatay Sığdır"
            >
              <MoveHorizontal className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAutoZoom(true);
                setTimeout(() => calculateEditorFitZoom(), 20);
              }}
              className="p-1.5 rounded bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] transition-colors cursor-pointer"
              title="Dikey Sığdır"
            >
              <MoveVertical className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Canvas Backdrop & Step Interval */}
          <div className="space-y-1.5 pt-1 border-t border-[#253042]">
            <label className="block text-[11px] font-medium text-[#A7B7CC]">
              Tuval Zemini
              <select
                value={backdropStyle}
                onChange={(e) =>
                  onChangeSimPrefs?.({ canvasBackdropStyle: e.target.value as CanvasBackdropStyle })
                }
                className="mt-1 w-full bg-[#151B26] border border-[#324056] rounded-lg px-2 py-1.5 text-xs text-[#F1F5F9] font-medium focus:outline-none focus:border-[#98C1D9] cursor-pointer"
              >
                {CANVAS_BACKDROP_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center justify-between gap-1 bg-[#151B26] px-2 py-1 rounded-lg border border-[#324056]">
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
        </div>
      </CadSidebarSection>

      {/* 5. Quick Zincir Code, Copy & Mirror Tools */}
      <CadSidebarSection title="Hızlı Zincir İşlemleri">
        <div className="space-y-2 text-xs">
          {/* Quick Notation Input */}
          <div className="flex items-center gap-1 bg-[#151B26] p-1 rounded-lg border border-[#324056]">
            <select
              value={selectedGbForQuick}
              onChange={(e) => setSelectedGbForQuick(e.target.value as GuideBarId)}
              className="bg-[#10151F] border border-[#324056] rounded px-1.5 py-1 text-xs font-bold text-[#F1F5F9] cursor-pointer"
            >
              {activeBars.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={quickInputText}
              onChange={(e) => setQuickInputText(e.target.value)}
              placeholder="1 0 1 2..."
              className="bg-[#10151F] border border-[#324056] rounded px-2 py-1 text-xs text-[#F1F5F9] placeholder-[#7C90AA] font-mono flex-1 min-w-0 focus:outline-none focus:border-[#98C1D9]"
            />
            <button
              type="button"
              onClick={handleQuickNotationParse}
              className="p-1.5 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded transition-colors cursor-pointer shrink-0"
              title="Hızlı Kodu Uygula"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Copy Single GB Chain Code */}
          <div className="flex items-center gap-1 bg-[#151B26] p-1 rounded-lg border border-[#324056]">
            <Copy className="w-3 h-3 text-[#98C1D9] shrink-0 ml-1" />
            <select
              value={copySourceGb}
              onChange={(e) => setCopySourceGb(e.target.value as GuideBarId)}
              className="bg-[#10151F] border border-[#324056] rounded px-1.5 py-1 font-bold text-[#F1F5F9] text-xs cursor-pointer flex-1 min-w-0"
            >
              {activeBars.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
            <span className="text-[#7C90AA] font-bold">→</span>
            <select
              value={copyTargetGb}
              onChange={(e) => setCopyTargetGb(e.target.value)}
              className="bg-[#10151F] border border-[#324056] rounded px-1.5 py-1 font-bold text-[#F1F5F9] text-xs cursor-pointer flex-1 min-w-0"
            >
              <option value="ALL">Tümü</option>
              {activeBars.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCopyGbChainCode}
              className="p-1.5 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded transition-colors cursor-pointer shrink-0"
              title="Zincir Kodunu Kopyala"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Mirror Single GB + Table Reset */}
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1 bg-[#151B26] p-1 rounded-lg border border-[#324056] flex-1">
              <select
                value={mirrorGbId}
                onChange={(e) => setMirrorGbId(e.target.value as GuideBarId)}
                className="bg-[#10151F] border border-[#324056] rounded px-1.5 py-1 font-bold text-[#F1F5F9] text-xs cursor-pointer"
              >
                {activeBars.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleMirrorSingleGbChainCode}
                className="flex-1 px-2 py-1 bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#F1F5F9] rounded text-[11px] font-semibold transition-colors cursor-pointer"
              >
                Aynala
              </button>
            </div>
            <button
              type="button"
              onClick={resetRowsToSingle}
              className="h-8 px-2.5 bg-rose-950/40 hover:bg-rose-900/50 text-rose-300 border border-rose-700/70 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer flex items-center gap-1 shrink-0"
              title="Tabloyu Sıfırla"
            >
              <Trash2 className="w-3 h-3" />
              <span>Sıfırla</span>
            </button>
          </div>
        </div>
      </CadSidebarSection>
    </>
  );

  return (
    <CadWorkspaceLayout
      title="Desen Editörü"
      meta={`${activeGbId} · ${rows.length}K · ${editorNeedles}İ`}
      sidebar={editorSidebar}
      mobileTriggerLabel="Editör Araçları"
    >
      <div className="space-y-2.5">
        {/* Feedback Toast */}
        {actionMsg && (
          <div className="bg-[#1D2432] border border-[#98C1D9]/60 text-[#E0FBFC] px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 fixed top-14 right-4 z-50 shadow-2xl">
            <Check className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
            <span>{actionMsg}</span>
          </div>
        )}

        {/* SECTION 1: SEAMLESS LIVE DRAG-AND-DROP POINT PAPER CANVAS */}
        <section
          ref={canvasCardRef}
          onPointerLeave={() => {
            setHoverInfo(null);
            draggingRef.current = null;
            setDraggingNode(null);
          }}
          className="bg-transparent relative overflow-hidden"
        >
          {isNavMode && (
            <div className="px-3 py-1.5 bg-[#EE6C4D]/15 border-b border-[#EE6C4D]/40 text-xs font-medium text-[#FDE8E2] flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Hand className="w-3.5 h-3.5 text-[#EE6C4D] shrink-0" />
                <span>Ölçek / Kaydır modu aktif: Çizim kilitli, kaydırıp yakınlaştırabilirsiniz.</span>
              </span>
              <button
                type="button"
                onClick={() => setIsNavMode(false)}
                className="px-2 py-0.5 rounded bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
              >
                Çizime Dön
              </button>
            </div>
          )}

          {isSelectMode && !isNavMode && (
            <div className="px-3 py-1.5 bg-sky-950/60 border-b border-sky-700/60 text-xs font-medium text-sky-100 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <BoxSelect className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span>
                  Toplu Seçim Modu (V): Sürükleyerek kutu seçimi yapın; seçili düğümleri sağa/sola sürükleyerek veya ok tuşlarıyla toplu taşıyın.
                </span>
              </span>
              <button
                type="button"
                onClick={() => setIsSelectMode(false)}
                className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
              >
                Çizime Dön
              </button>
            </div>
          )}

          {validSelectedIndices.length > 0 && (
            <div className="px-3 py-1.5 bg-[#192436] border-b border-[#3D5A80] text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-sky-600/90 text-white font-mono font-bold text-[11px] tabular-nums">
                  {validSelectedIndices.length} Kurs Seçili ({activeGbId})
                </span>
                <div className="inline-flex items-center gap-0.5 bg-[#10151F] border border-[#324056] rounded-md p-0.5">
                  <button
                    type="button"
                    onClick={() => handleBatchShiftSelected(-1)}
                    title="Seçili düğümleri 1 iğne sola taşı (←)"
                    className="h-6 px-1.5 rounded hover:bg-[#293241] text-[#E0FBFC] inline-flex items-center gap-0.5 font-mono text-[11px] cursor-pointer"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span>-1İ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBatchShiftSelected(1)}
                    title="Seçili düğümleri 1 iğne sağa taşı (→)"
                    className="h-6 px-1.5 rounded hover:bg-[#293241] text-[#E0FBFC] inline-flex items-center gap-0.5 font-mono text-[11px] cursor-pointer"
                  >
                    <span>+1İ</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBatchMoveVertical(-1)}
                    title="Seçili kursları yukarı taşı (↑)"
                    className="h-6 px-1.5 rounded hover:bg-[#293241] text-[#98C1D9] inline-flex items-center cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBatchMoveVertical(1)}
                    title="Seçili kursları aşağı taşı (↓)"
                    className="h-6 px-1.5 rounded hover:bg-[#293241] text-[#98C1D9] inline-flex items-center cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleBatchCopySelected}
                  title="Seçili kursları kopyala (Ctrl+C)"
                  className="h-7 px-2 rounded-md bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3 text-[#98C1D9]" />
                  <span>Kopyala</span>
                </button>
                {copiedBatchRows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleBatchPasteRows}
                    title="Kopyalanan kursları altına yapıştır (Ctrl+V)"
                    className="h-7 px-2 rounded-md bg-emerald-800/80 hover:bg-emerald-700 text-emerald-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    <span>Yapıştır ({copiedBatchRows.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleBatchDuplicateSelected}
                  title="Seçili kursları çoğalt (Ctrl+D)"
                  className="h-7 px-2 rounded-md bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <CopyPlus className="w-3 h-3 text-[#98C1D9]" />
                  <span>Çoğalt</span>
                </button>
                <button
                  type="button"
                  onClick={handleBatchToggleSkipSelected}
                  title="Seçili kurslarda atlama aç/kapa (X)"
                  className="h-7 px-2 rounded-md bg-amber-950/80 hover:bg-amber-900 border border-amber-700/70 text-amber-200 text-[11px] font-semibold cursor-pointer"
                >
                  Atla (X)
                </button>
                <button
                  type="button"
                  onClick={handleBatchDeleteSelected}
                  title="Seçili kursları sil (Del)"
                  className="h-7 px-2 rounded-md bg-rose-950/80 hover:bg-rose-900 border border-rose-700/70 text-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Sil</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRowIndices([])}
                title="Seçimi temizle (Esc)"
                className="h-7 px-2 rounded-md text-[#98C1D9] hover:text-white hover:bg-[#293241] inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Temizle</span>
              </button>
            </div>
          )}

          {/* Canvas Viewport — blends directly into active simulation backdrop */}
          <div
            ref={containerRef}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey || e.altKey) {
                e.preventDefault();
                const stageEl = editorStageRef.current;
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
                setZoom((z) =>
                  Math.max(0.35, Math.min(2.2, Math.round(z * factor * 100) / 100))
                );
              }
            }}
            className={`p-1 bg-transparent block select-none touch-pan-x touch-pan-y ${
              isNavMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
            } ${
              isFullscreen || isCanvasFullscreen
                ? 'overflow-x-auto overflow-y-visible h-auto max-h-none'
                : 'overflow-auto max-h-[52vh] sm:max-h-[470px]'
            }`}
          >
            <div
              className="mx-auto"
              style={{
                width: `${Math.round(canvasWidth * zoom)}px`,
                height: `${Math.round(canvasHeight * zoom)}px`,
                overflow: 'hidden',
              }}
            >
              <div
                ref={editorStageRef}
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                  transition: 'none',
                }}
              >
                <canvas
                  ref={canvasRef}
                  width={canvasWidth}
                  height={canvasHeight}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onDoubleClick={handleDoubleClickCanvas}
                  className={`bg-transparent block ${
                    isNavMode ? 'touch-pan-x touch-pan-y cursor-grab' : 'touch-none cursor-pointer'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Clean Coordinates Tooltip */}
          {(draggingNode || hoverInfo) && hoverInfo?.x && hoverInfo?.y && (
            <div
              style={{
                position: 'fixed',
                left: `${hoverInfo.x}px`,
                top: `${hoverInfo.y - 60}px`,
                transform: 'translateX(-50%)',
                pointerEvents: 'none',
              }}
              className="z-50 bg-[#1D2432] border border-[#98C1D9] rounded-md px-2.5 py-1 text-[#F1F5F9] flex items-center gap-1.5 select-none shadow-lg"
            >
              <span className="text-xs font-bold text-[#E0FBFC] font-mono">{activeGbId}</span>
              <span className="text-[#4F617B]">·</span>
              <span className="text-xs font-mono font-bold text-[#98C1D9] tabular-nums">
                K{(draggingNode ? draggingNode.courseIdx : hoverInfo.courseIdx) + 1}
              </span>
              <span className="text-[#4F617B]">·</span>
              <span className="text-xs font-mono font-bold text-emerald-400 tabular-nums">
                İ{draggingNode ? draggingNode.currentNeedle : hoverInfo.needle}
              </span>
            </div>
          )}

          {/* Movable & Resizable GPU Fabric Surface Preview Window */}
          {isLivePreviewOpen && (
            <div
              style={{
                position: 'fixed',
                left: `${Math.max(8, Math.min(previewWindow.x, (typeof window !== 'undefined' ? window.innerWidth : 400) - Math.min(previewWindow.width, 300)))}px`,
                top: `${Math.max(56, previewWindow.y)}px`,
                width: `${previewWindow.width}px`,
                maxWidth: 'calc(100vw - 16px)',
                height: `${previewWindow.height}px`,
                zIndex: 60,
              }}
              className="bg-[#1D2432]/96 border border-[#324056] shadow-2xl rounded-xl p-2 flex flex-col justify-between overflow-hidden select-none"
            >
              <div
                onPointerDown={handleStartDragPreview}
                className="flex items-center justify-between text-xs font-bold text-[#F1F5F9] border-b border-[#253042] pb-1.5 cursor-move select-none shrink-0 gap-1"
                title="Taşımak için sürükleyin"
              >
                <span className="flex items-center gap-1 shrink-0">
                  <GripVertical className="w-3.5 h-3.5 text-[#7C90AA] shrink-0" />
                  <Eye className="w-3 h-3 text-[#98C1D9] shrink-0" />
                  <span>Canlı Önizleme</span>
                </span>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewRepeatX((prev) => (prev === 1 ? 2 : 1));
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                      previewRepeatX === 2
                        ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                        : 'bg-[#151B26] text-[#A7B7CC] border-[#324056] hover:text-white'
                    }`}
                  >
                    Y:2x
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewRepeatY((prev) => (prev === 1 ? 2 : 1));
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                      previewRepeatY === 2
                        ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                        : 'bg-[#151B26] text-[#A7B7CC] border-[#324056] hover:text-white'
                    }`}
                  >
                    D:2x
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsLivePreviewOpen(false)}
                  className="text-[#A7B7CC] hover:text-white px-1 rounded transition-colors shrink-0 cursor-pointer"
                  title="Kapat"
                >
                  ✕
                </button>
              </div>

              <div className="relative flex-1 w-full overflow-hidden flex items-center justify-center my-1 bg-transparent rounded border border-[#253042]">
                <canvas
                  ref={previewGpuCanvasRef}
                  style={{
                    width: `${Math.max(120, previewWindow.width - 14)}px`,
                    height: `${Math.max(70, previewWindow.height - 36)}px`,
                  }}
                  className={`w-full h-full object-contain rounded block ${
                    previewGpuReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                />
                <canvas
                  ref={previewCanvasRef}
                  width={Math.max(120, previewWindow.width - 14)}
                  height={Math.max(70, previewWindow.height - 36)}
                  className={`absolute inset-0 w-full h-full object-contain rounded block ${
                    previewGpuReady ? 'opacity-0 pointer-events-none' : 'opacity-100'
                  }`}
                />
              </div>

              <div
                onPointerDown={handleStartResizePreview}
                className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 cursor-se-resize flex items-center justify-center text-[#7C90AA] hover:text-[#98C1D9] z-10"
                title="Boyutlandır"
              >
                <svg className="w-3 h-3" viewBox="0 0 16 16" fill="currentColor">
                  <path d="M14 14H12V12H14V14ZM14 10H12V8H14V10ZM10 14H8V12H10V14Z" />
                </svg>
              </div>
            </div>
          )}
        </section>

        {/* SECTION 2: FORMAL PATTERN CODE TABLE */}
        <section
          ref={tableCardRef}
          className="bg-[#1D2432] border border-[#324056] rounded-xl p-2 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#F1F5F9] font-mono tabular-nums">
                Desen Zinciri ({rows.length} Kurs)
              </span>
              {validSelectedIndices.length > 0 && (
                <span className="text-[11px] font-semibold text-[#E0FBFC] bg-[#3D5A80]/60 px-2 py-0.5 rounded tabular-nums">
                  {validSelectedIndices.length} satır seçili
                </span>
              )}
            </div>
            <span className="text-[11px] text-[#7C90AA]">
              Çoklu seçim için kutuları veya Shift+Tık kullanın · Sürükle-bırak sıralama aktif
            </span>
          </div>

          {(validSelectedIndices.length > 0 || copiedBatchRows.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 py-2 text-xs">
              {validSelectedIndices.length > 0 && (
                <>
                  <span className="text-[11px] font-semibold text-[#98C1D9] mr-1">
                    {activeGbId} Toplu:
                  </span>
                  <button
                    type="button"
                    onClick={() => handleBatchShiftSelected(-1)}
                    className="h-7 px-2 rounded bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#F1F5F9] font-mono font-semibold cursor-pointer"
                  >
                    -1 İğne
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBatchShiftSelected(1)}
                    className="h-7 px-2 rounded bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#F1F5F9] font-mono font-semibold cursor-pointer"
                  >
                    +1 İğne
                  </button>
                  <button
                    type="button"
                    onClick={handleBatchToggleSkipSelected}
                    className="h-7 px-2 rounded bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-amber-300 font-semibold cursor-pointer"
                  >
                    Atla Aç/Kapa
                  </button>
                  <button
                    type="button"
                    onClick={handleBatchCopySelected}
                    className="h-7 px-2.5 rounded bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Kopyala</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBatchDeleteSelected}
                    disabled={validSelectedIndices.length >= rows.length}
                    className="h-7 px-2.5 rounded bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700/70 text-rose-200 disabled:opacity-40 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Sil</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRowIndices([])}
                    className="h-7 px-2 rounded text-[#A7B7CC] hover:text-white cursor-pointer"
                  >
                    Seçimi Temizle
                  </button>
                </>
              )}

              {copiedBatchRows.length > 0 && (
                <button
                  type="button"
                  onClick={handleBatchPasteRows}
                  className="h-7 px-2.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold flex items-center gap-1 cursor-pointer ml-auto"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  <span>{copiedBatchRows.length} Satır Yapıştır</span>
                </button>
              )}
            </div>
          )}

          {/* High-Density Formal Data Grid */}
          <div className="overflow-x-auto max-h-[420px] rounded-lg border border-[#324056] bg-[#10151F]">
          <table className="w-full text-left text-xs font-mono border-collapse tabular-nums">
            <thead className="bg-[#1D2432] sticky top-0 z-10 border-b border-[#324056]">
              <tr>
                <th className="py-2 px-1.5 text-center w-8 border-r border-[#253042]">
                  <input
                    type="checkbox"
                    checked={rows.length > 0 && validSelectedIndices.length === rows.length}
                    onChange={toggleSelectAllRows}
                    title="Tüm Satırları Seç / Bırak"
                    className="w-3.5 h-3.5 rounded accent-[#98C1D9] cursor-pointer"
                  />
                </th>
                <th className="py-2 px-2 text-[#A7B7CC] text-center w-12 sm:w-16 border-r border-[#253042] font-semibold">
                  Kurs
                </th>
                {activeBars.map((gbId) => {
                  const gbColor = pattern.guideBars[gbId]?.color || '#3D5A80';
                  const softBg = getSoftColorBg(gbColor, 0.14);
                  const metrics = guideBarCalculations[gbId];

                  return (
                    <th
                      key={gbId}
                      className="py-2 px-2 text-center border-r border-[#253042] font-bold"
                      style={{
                        backgroundColor: softBg,
                        color: gbColor,
                        borderBottom: `2px solid ${gbColor}`,
                      }}
                    >
                      <div className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5">
                        <div className="flex items-center gap-1">
                          <span
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: gbColor }}
                          />
                          <span>{gbId}</span>
                        </div>
                        {metrics && (
                          <GuideBarCalcBadge metrics={metrics} compact={true} />
                        )}
                      </div>
                    </th>
                  );
                })}
                <th className="py-2 px-2 text-right text-[#A7B7CC] w-20 sm:w-24 font-semibold">
                  İşlem
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#253042]">
              {rows.map((row, rIdx) => {
                const isRowSelected = validSelectedIndices.includes(rIdx);
                return (
                <tr
                  key={row.id || rIdx}
                  draggable
                  onDragStart={(e) => {
                    setDraggedRowIndex(rIdx);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedRowIndex === null) return;
                    reorderRows(draggedRowIndex, rIdx);
                    setDraggedRowIndex(null);
                  }}
                  className={`hover:bg-[#1D2432]/70 transition-colors select-none ${
                    isRowSelected ? 'bg-[#3D5A80]/20' : ''
                  } ${
                    draggedRowIndex === rIdx ? 'opacity-40 bg-[#3D5A80]/30' : ''
                  }`}
                >
                  <td className="py-1 px-1.5 text-center border-r border-[#253042] bg-[#151B26]/60">
                    <input
                      type="checkbox"
                      checked={isRowSelected}
                      onChange={(e) =>
                        toggleRowSelection(
                          rIdx,
                          Boolean((e.nativeEvent as MouseEvent | undefined)?.shiftKey)
                        )
                      }
                      aria-label={`K${row.courseIndex} seç`}
                      className="w-3.5 h-3.5 rounded accent-[#98C1D9] cursor-pointer"
                    />
                  </td>
                  <td
                    className="py-1 px-1.5 text-center font-bold text-[#F1F5F9] border-r border-[#253042] bg-[#151B26]/80 cursor-grab active:cursor-grabbing"
                    title="Sürükle"
                  >
                    <div className="flex items-center justify-center gap-0.5">
                      <GripVertical className="w-3 h-3 text-[#7C90AA] shrink-0 hidden sm:inline" />
                      <span>K{row.courseIndex}</span>
                    </div>
                  </td>

                  {activeBars.map((gbId) => {
                    const gbColor = pattern.guideBars[gbId]?.color || '#3D5A80';
                    const softBg = getSoftColorBg(gbColor, 0.04);
                    const val = row[gbId] ?? 0;
                    const isSkipped = row.skips?.[gbId] ?? false;

                    return (
                      <td
                        key={gbId}
                        className="py-1 px-1.5 text-center border-r border-[#253042]"
                        style={{ backgroundColor: softBg }}
                      >
                        <div className="flex items-center justify-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleCellChange(rIdx, gbId, Math.max(0, val - 1))}
                            className="w-5 h-6 rounded bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#E0FBFC] font-bold text-xs flex items-center justify-center cursor-pointer"
                            title="-1"
                          >
                            -
                          </button>
                          <div style={{ color: gbColor }}>
                            <NumericInput
                              value={val}
                              min={0}
                              max={needleCols - 1}
                              integer
                              fallbackValue={0}
                              onChange={(nextVal) => handleCellChange(rIdx, gbId, nextVal)}
                              ariaLabel={`K${row.courseIndex} ${gbId}`}
                              className="w-9 sm:w-11 h-6 bg-[#10151F] rounded text-center font-bold font-mono focus:outline-none text-xs border border-[#324056] focus:border-[#98C1D9] tabular-nums text-current"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCellChange(rIdx, gbId, Math.min(needleCols - 1, val + 1))
                            }
                            className="w-5 h-6 rounded bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#E0FBFC] font-bold text-xs flex items-center justify-center cursor-pointer"
                            title="+1"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleCellSkip(rIdx, gbId)}
                            className={`px-1.5 h-6 rounded text-[10px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                              isSkipped
                                ? 'bg-[#EE6C4D] text-white border-[#EE6C4D]'
                                : 'bg-[#1D2432] text-[#A7B7CC] border-[#324056] hover:text-white'
                            }`}
                            title={`K${row.courseIndex} ${gbId} Atlama`}
                          >
                            {isSkipped ? 'ATLAMA' : 'Atla'}
                          </button>
                        </div>
                      </td>
                    );
                  })}

                  <td className="py-1 px-1.5 sm:px-2 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => insertRowAfter(rIdx)}
                        className="p-1 text-emerald-400 hover:text-white bg-emerald-950/40 hover:bg-emerald-800/60 border border-emerald-700/70 rounded transition-colors cursor-pointer"
                        title="Altına Satır Ekle"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => copyRow(row)}
                        className="p-1 text-[#A7B7CC] hover:text-white bg-[#293241] hover:bg-[#323E52] border border-[#324056] rounded transition-colors cursor-pointer"
                        title="Satırı Kopyala"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteRow(rIdx)}
                        disabled={rows.length <= 1}
                        className="p-1 text-[#A7B7CC] hover:text-rose-400 bg-[#293241] hover:bg-[#323E52] border border-[#324056] disabled:opacity-30 rounded transition-colors cursor-pointer"
                        title="Satırı Sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </section>
      </div>
    </CadWorkspaceLayout>
  );
};
