import React, { useState, useMemo, useEffect, useRef } from 'react';
import { PatternData, GuideBarId, RackTensionRow, PatternTableExtrasData } from '../types';
import {
  Table2,
  Download,
  Copy,
  Check,
  Layers,
  Info,
  RotateCcw,
  Undo2,
  Plus,
  MinusCircle,
  Trash2,
  Gauge,
  SlidersHorizontal,
  Sparkles,
  Lock,
  ArrowDownUp,
  Edit3,
  StickyNote,
  ChevronDown,
  ChevronUp,
  Filter,
  CheckSquare,
  Square,
} from 'lucide-react';
import { CadWorkspaceLayout, CadSidebarSection } from './ui/StudioPrimitives';
import {
  ALL_GB_IDS,
  ALL_DOUBLE_MODES,
  DEFAULT_HRD6_MODES,
  DEFAULT_DESCENDING_MODES,
  DEFAULT_SKIP_BEHAVIORS,
  StitchLoopMode,
  SkipBehaviorMode,
  DescendingStartMode,
  ComputedStepRow,
  CustomTableStepRow,
  computeGuideBarFourStepSeries,
  extractPatternTableExtrasData,
  buildFinalFourStepRows,
  loadSavedTableSettings,
  saveTableSettings,
  loadPatternTableExtras,
  savePatternTableExtras,
  generateAutoRackTensionRows,
  computePatternDifficulty,
} from '../utils/patternTableCalc';
import { calculateGuideBarMetrics } from '../utils/fabricCalculator';

export type { StitchLoopMode, SkipBehaviorMode };

interface PatternTableTabProps {
  pattern: PatternData;
  fabricWidthCm?: number;
  userEmail?: string;
  onUpdateTableExtras?: (
    mayDensity: string,
    rackTensionRows: RackTensionRow[],
    isRackManualOverride: boolean,
    rackNote?: string,
    tableExtras?: PatternTableExtrasData
  ) => void;
}

const MODE_LABELS: Record<StitchLoopMode, string> = {
  double_bed: 'Çift Ray İlmek',
  front_bed: 'Ön Ray İlmek',
  back_bed: 'Arka Ray İlmek',
  inlay: 'Atkı / Sabit',
};

const MODE_SHORT_FORMULAS: Record<StitchLoopMode, string> = {
  double_bed: 'N · N+1 · N · N+1',
  front_bed: 'N · N+1 · N+1 · N+1',
  back_bed: 'N · N · N · N+1',
  inlay: 'N · N · N · N',
};

const DESC_MODE_LABELS: Record<DescendingStartMode, string> = {
  smooth_chain: 'Zincir Geçiş (±1)',
  low_first: 'Düşüş: Düşükten',
  high_first: 'Düşüş: Yüksekten',
};

const getNextDescendingMode = (mode: DescendingStartMode): DescendingStartMode => {
  if (mode === 'low_first') return 'smooth_chain';
  if (mode === 'smooth_chain') return 'high_first';
  return 'low_first';
};

const SKIP_SHORT_LABELS: Record<SkipBehaviorMode, string> = {
  front_skip: 'Atlama: Ön (a·a·a·b)',
  back_skip: 'Atlama: Arka (a·b·b·b)',
  full_skip: 'Atlama: Tam (N·N·N·N)',
};

const getNextSkipBehavior = (mode: SkipBehaviorMode): SkipBehaviorMode => {
  if (mode === 'front_skip') return 'back_skip';
  if (mode === 'back_skip') return 'full_skip';
  return 'front_skip';
};

export const PatternTableTab: React.FC<PatternTableTabProps> = ({
  pattern,
  fabricWidthCm = 410,
  userEmail,
  onUpdateTableExtras,
}) => {
  const initialSettings = useMemo(() => loadSavedTableSettings(), []);
  const [barModes, setBarModes] = useState<Record<GuideBarId, StitchLoopMode>>(initialSettings.barModes);
  const [skipBehaviors, setSkipBehaviors] = useState<Record<GuideBarId, SkipBehaviorMode>>(
    initialSettings.skipBehaviors
  );
  const [loopWidth, setLoopWidth] = useState<number>(initialSettings.loopWidth);
  const [descendingStartModes, setDescendingStartModes] = useState<
    Record<GuideBarId, DescendingStartMode>
  >(initialSettings.descendingStartModes);
  const [selectedDescendingTarget, setSelectedDescendingTarget] = useState<'ALL' | GuideBarId>('ALL');
  const [showAllBars, setShowAllBars] = useState<boolean>(false);
  const [selectedCourse, setSelectedCourse] = useState<number | null>(1);
  const [selectedStepKey, setSelectedStepKey] = useState<string | null>('1-1');
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  // Manual Kumaş Sıklığı (May), Rack Tansiyon Tablosu, Not & Table-only 4-Step Edits
  const initialExtras = useMemo(() => loadPatternTableExtras(pattern), [pattern.id]);
  const [mayDensity, setMayDensity] = useState<string>(initialExtras.mayDensity);
  const [rackTensionRows, setRackTensionRows] = useState<RackTensionRow[]>(
    initialExtras.rackTensionRows
  );
  const [isRackManualOverride, setIsRackManualOverride] = useState<boolean>(
    initialExtras.isRackManualOverride
  );
  const [rackNote, setRackNote] = useState<string>(initialExtras.rackNote || '');
  const [isTableManualOverride, setIsTableManualOverride] = useState<boolean>(
    Boolean(initialExtras.isTableManualOverride)
  );
  const [lockedTableRows, setLockedTableRows] = useState<ComputedStepRow[]>(
    initialExtras.lockedTableRows || []
  );
  const [manualTableOverrides, setManualTableOverrides] = useState<Record<string, number>>(
    initialExtras.manualTableOverrides || {}
  );
  const [tableSkipOverrides, setTableSkipOverrides] = useState<Record<string, boolean>>(
    initialExtras.tableSkipOverrides || {}
  );
  const [deletedStepKeys, setDeletedStepKeys] = useState<string[]>(
    initialExtras.deletedStepKeys || []
  );
  const [insertedStepsAfter, setInsertedStepsAfter] = useState<Record<string, CustomTableStepRow[]>>(
    initialExtras.insertedStepsAfter || {}
  );
  const [editingCell, setEditingCell] = useState<{ key: string; text: string } | null>(null);

  type TableUndoSnapshot = {
    isTableManualOverride: boolean;
    lockedTableRows: ComputedStepRow[];
    manualTableOverrides: Record<string, number>;
    tableSkipOverrides: Record<string, boolean>;
    deletedStepKeys: string[];
    insertedStepsAfter: Record<string, CustomTableStepRow[]>;
    selectedStepKey: string | null;
    selectedCourse: number | null;
  };

  const [showStitchConfig, setShowStitchConfig] = useState<boolean>(true);
  const [rowFilter, setRowFilter] = useState<'all' | 'skips' | 'manual'>('all');
  const [focusBarFilter, setFocusBarFilter] = useState<'ALL' | GuideBarId>('ALL');
  const [courseSearch, setCourseSearch] = useState<string>('');
  const [selectedStepKeys, setSelectedStepKeys] = useState<Set<string>>(() => new Set());
  const [batchTargetBar, setBatchTargetBar] = useState<GuideBarId>('GB1');
  const [batchAssignValue, setBatchAssignValue] = useState<string>('');
  const [undoStack, setUndoStack] = useState<TableUndoSnapshot[]>([]);
  const preEditSnapshotRef = useRef<TableUndoSnapshot | null>(null);
  const lastLoadedPatternIdRef = useRef<string>(pattern.id);

  // Reload when pattern changes
  useEffect(() => {
    if (lastLoadedPatternIdRef.current !== pattern.id) {
      lastLoadedPatternIdRef.current = pattern.id;
      const next = loadPatternTableExtras(pattern);
      setMayDensity(next.mayDensity);
      setRackTensionRows(next.rackTensionRows);
      setIsRackManualOverride(next.isRackManualOverride);
      setRackNote(next.rackNote || '');
      setIsTableManualOverride(Boolean(next.isTableManualOverride));
      setLockedTableRows(next.lockedTableRows || []);
      setManualTableOverrides(next.manualTableOverrides || {});
      setTableSkipOverrides(next.tableSkipOverrides || {});
      setDeletedStepKeys(next.deletedStepKeys || []);
      setInsertedStepsAfter(next.insertedStepsAfter || {});
      setSelectedCourse(1);
      setSelectedStepKey('1-1');
      setSelectedStepKeys(new Set());
      setEditingCell(null);
      preEditSnapshotRef.current = null;
      setUndoStack([]);
    }
  }, [pattern]);

  // If NOT manually overridden, automatically keep Rack Tension Table synced to pattern skips
  useEffect(() => {
    if (!isRackManualOverride) {
      const autoRows = generateAutoRackTensionRows(pattern.rows, pattern.guideBars);
      setRackTensionRows(autoRows);
    }
  }, [pattern.rows, pattern.guideBars, isRackManualOverride]);

  useEffect(() => {
    saveTableSettings({
      barModes,
      skipBehaviors,
      skipBehavior: skipBehaviors.GB1,
      loopWidth,
      descendingStartModes,
    });
  }, [barModes, skipBehaviors, loopWidth, descendingStartModes]);

  const persistExtras = (patch?: {
    mayDensity?: string;
    rackTensionRows?: RackTensionRow[];
    isRackManualOverride?: boolean;
    rackNote?: string;
    isTableManualOverride?: boolean;
    lockedTableRows?: ComputedStepRow[];
    manualTableOverrides?: Record<string, number>;
    tableSkipOverrides?: Record<string, boolean>;
    deletedStepKeys?: string[];
    insertedStepsAfter?: Record<string, CustomTableStepRow[]>;
  }) => {
    const nextMay = patch?.mayDensity ?? mayDensity;
    const nextRackRows = patch?.rackTensionRows ?? rackTensionRows;
    const nextManualOverride = patch?.isRackManualOverride ?? isRackManualOverride;
    const nextRackNote = patch?.rackNote ?? rackNote;
    const nextIsTableManual = patch?.isTableManualOverride ?? isTableManualOverride;
    const nextLockedRows = patch?.lockedTableRows ?? lockedTableRows;
    const nextTableOverrides = patch?.manualTableOverrides ?? manualTableOverrides;
    const nextTableSkips = patch?.tableSkipOverrides ?? tableSkipOverrides;
    const nextDeletedKeys = patch?.deletedStepKeys ?? deletedStepKeys;
    const nextInsertedMap = patch?.insertedStepsAfter ?? insertedStepsAfter;

    const fullExtras = {
      mayDensity: nextMay,
      rackTensionRows: nextRackRows,
      isRackManualOverride: nextManualOverride,
      rackNote: nextRackNote,
      isTableManualOverride: nextIsTableManual,
      lockedTableRows: nextLockedRows,
      manualTableOverrides: nextTableOverrides,
      tableSkipOverrides: nextTableSkips,
      deletedStepKeys: nextDeletedKeys,
      insertedStepsAfter: nextInsertedMap,
    };

    savePatternTableExtras(pattern.id, fullExtras);
    onUpdateTableExtras?.(
      nextMay,
      nextRackRows,
      nextManualOverride,
      nextRackNote,
      extractPatternTableExtrasData(fullExtras)
    );
  };

  const handleMayChange = (val: string) => {
    setMayDensity(val);
    persistExtras({ mayDensity: val });
  };

  const handleRackNoteChange = (val: string) => {
    setRackNote(val);
    persistExtras({ rackNote: val });
  };

  const handleRackCourseChange = (rowIdx: number, val: string) => {
    const next = rackTensionRows.map((r, idx) =>
      idx === rowIdx ? { ...r, courseCount: val } : r
    );
    setRackTensionRows(next);
    setIsRackManualOverride(true);
    persistExtras({ rackTensionRows: next, isRackManualOverride: true });
  };

  const handleRackBarValueChange = (rowIdx: number, gbId: GuideBarId, val: string) => {
    const next = rackTensionRows.map((r, idx) =>
      idx === rowIdx
        ? {
            ...r,
            values: {
              ...r.values,
              [gbId]: val,
            },
          }
        : r
    );
    setRackTensionRows(next);
    setIsRackManualOverride(true);
    persistExtras({ rackTensionRows: next, isRackManualOverride: true });
  };

  const handleAddRackRow = () => {
    const defaultValues: Partial<Record<GuideBarId, string>> = {};
    ALL_GB_IDS.forEach((gbId) => {
      defaultValues[gbId] = '17500';
    });
    const next = [
      ...rackTensionRows,
      {
        id: `rack-row-${Date.now()}-${rackTensionRows.length}`,
        courseCount: '',
        values: defaultValues,
      },
    ];
    setRackTensionRows(next);
    setIsRackManualOverride(true);
    persistExtras({ rackTensionRows: next, isRackManualOverride: true });
  };

  const handleDeleteRackRow = (rowIdx: number) => {
    const next =
      rackTensionRows.length <= 1
        ? [
            {
              id: `rack-row-${Date.now()}-0`,
              courseCount: '',
              values: {},
            },
          ]
        : rackTensionRows.filter((_, idx) => idx !== rowIdx);
    setRackTensionRows(next);
    setIsRackManualOverride(true);
    persistExtras({ rackTensionRows: next, isRackManualOverride: true });
  };

  const handleRecalculateRackFromSkips = () => {
    const autoRows = generateAutoRackTensionRows(pattern.rows, pattern.guideBars);
    setRackTensionRows(autoRows);
    setIsRackManualOverride(false);
    persistExtras({ rackTensionRows: autoRows, isRackManualOverride: false });
  };

  const rows = pattern.rows || [];

  const activeGbIds = useMemo(
    () => ALL_GB_IDS.filter((id) => pattern.guideBars[id]?.active),
    [pattern.guideBars]
  );

  // Maksimum Tel Sayısı & Desen Zorluğu
  const maxTelCount = useMemo(() => {
    let total = 0;
    activeGbIds.forEach((id) => {
      const gb = pattern.guideBars[id];
      if (gb) {
        const calc = calculateGuideBarMetrics(
          id,
          gb,
          rows,
          pattern.machine,
          pattern.safety,
          fabricWidthCm
        );
        total += calc.requiredYarnCount;
      }
    });
    return total;
  }, [activeGbIds, pattern.guideBars, rows, pattern.machine, pattern.safety, fabricWidthCm]);

  const difficultyInfo = useMemo(
    () => computePatternDifficulty(rows, activeGbIds, pattern.machine?.rpm || 600),
    [rows, activeGbIds, pattern.machine?.rpm]
  );

  const totalSkipCount = useMemo(() => {
    let cnt = 0;
    rows.forEach((r) => {
      if (r.skips) {
        ALL_GB_IDS.forEach((id) => {
          if (r.skips?.[id]) cnt++;
        });
      }
    });
    return cnt;
  }, [rows]);

  const displayBars = useMemo(() => {
    if (showAllBars) return ALL_GB_IDS;
    return activeGbIds.length > 0 ? activeGbIds : ALL_GB_IDS;
  }, [showAllBars, activeGbIds]);

  // Expand every course row into 4 machine step rows + apply table-only edits
  // When `isTableManualOverride` is active, returns locked manual rows verbatim without auto-recalculation.
  // NEVER mutates pattern.rows or pattern.guideBars!
  const finalExpandedRows = useMemo<ComputedStepRow[]>(() => {
    return buildFinalFourStepRows(
      rows,
      { barModes, loopWidth, skipBehaviors, descendingStartModes },
      {
        isTableManualOverride,
        lockedTableRows,
        manualTableOverrides,
        tableSkipOverrides,
        deletedStepKeys,
        insertedStepsAfter,
      }
    );
  }, [
    rows,
    barModes,
    loopWidth,
    skipBehaviors,
    descendingStartModes,
    isTableManualOverride,
    lockedTableRows,
    manualTableOverrides,
    tableSkipOverrides,
    deletedStepKeys,
    insertedStepsAfter,
  ]);

  const filteredExpandedRows = useMemo<ComputedStepRow[]>(() => {
    const q = courseSearch.trim();
    let rangeMin: number | null = null;
    let rangeMax: number | null = null;
    if (q !== '') {
      const rangeMatch = q.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (rangeMatch) {
        const a = parseInt(rangeMatch[1], 10);
        const b = parseInt(rangeMatch[2], 10);
        rangeMin = Math.min(a, b);
        rangeMax = Math.max(a, b);
      } else if (/^\d+$/.test(q)) {
        const n = parseInt(q, 10);
        rangeMin = n;
        rangeMax = n;
      }
    }

    const barsToInspect = focusBarFilter !== 'ALL' ? [focusBarFilter] : displayBars;

    return finalExpandedRows.filter((item) => {
      if (rangeMin !== null && rangeMax !== null) {
        if (item.courseIndex < rangeMin || item.courseIndex > rangeMax) return false;
      }
      if (rowFilter === 'skips') {
        const hasSkip = barsToInspect.some((gbId) => Boolean(item.skippedBars?.[gbId]));
        if (!hasSkip) return false;
      } else if (rowFilter === 'manual') {
        const hasManual = barsToInspect.some((gbId) => {
          const cellKey = `${item.rowKey}-${gbId}`;
          const legacyKey = `${item.sourceCourseIndex ?? item.courseIndex}-${item.stepInCourse}-${gbId}`;
          return (
            typeof manualTableOverrides[cellKey] === 'number' ||
            (!item.isInserted && typeof manualTableOverrides[legacyKey] === 'number')
          );
        });
        if (!hasManual) return false;
      }
      return true;
    });
  }, [finalExpandedRows, courseSearch, rowFilter, focusBarFilter, displayBars, manualTableOverrides]);

  const activeSelectedRow = useMemo(() => {
    if (finalExpandedRows.length === 0) return null;
    if (selectedStepKey) {
      const exact = finalExpandedRows.find((r) => r.rowKey === selectedStepKey);
      if (exact) return exact;
    }
    if (selectedCourse !== null) {
      const byCourse = finalExpandedRows.find((r) => r.courseIndex === selectedCourse);
      if (byCourse) return byCourse;
    }
    return finalExpandedRows[0];
  }, [finalExpandedRows, selectedStepKey, selectedCourse]);

  const insertedStepsCount = useMemo(
    () =>
      Object.values(insertedStepsAfter).reduce(
        (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
        0
      ),
    [insertedStepsAfter]
  );

  const tableEditCount =
    Object.keys(manualTableOverrides).length +
    Object.keys(tableSkipOverrides).length +
    deletedStepKeys.length +
    insertedStepsCount;

  const displayCourseCount =
    finalExpandedRows.length > 0 ? Math.ceil(finalExpandedRows.length / 4) : rows.length;

  const cloneComputedRows = (list: ComputedStepRow[]): ComputedStepRow[] =>
    list.map((r) => ({
      ...r,
      values: { ...r.values },
      sourceValues: { ...r.sourceValues },
      skippedBars: { ...(r.skippedBars || {}) },
    }));

  const captureSnapshot = (): TableUndoSnapshot => ({
    isTableManualOverride,
    lockedTableRows: cloneComputedRows(lockedTableRows),
    manualTableOverrides: { ...manualTableOverrides },
    tableSkipOverrides: { ...tableSkipOverrides },
    deletedStepKeys: [...deletedStepKeys],
    insertedStepsAfter: Object.fromEntries(
      Object.entries(insertedStepsAfter).map(([k, list]) => [
        k,
        list.map((c) => ({
          ...c,
          values: { ...c.values },
          skippedBars: { ...(c.skippedBars || {}) },
        })),
      ])
    ),
    selectedStepKey,
    selectedCourse,
  });

  const pushUndoSnapshot = (snap?: TableUndoSnapshot) => {
    const targetSnap = snap ?? captureSnapshot();
    setUndoStack((prev) => [...prev.slice(-49), targetSnap]);
  };

  const applySnapshot = (snap: TableUndoSnapshot) => {
    setIsTableManualOverride(snap.isTableManualOverride);
    setLockedTableRows(snap.lockedTableRows);
    setManualTableOverrides(snap.manualTableOverrides);
    setTableSkipOverrides(snap.tableSkipOverrides);
    setDeletedStepKeys(snap.deletedStepKeys);
    setInsertedStepsAfter(snap.insertedStepsAfter);
    setSelectedStepKey(snap.selectedStepKey);
    setSelectedCourse(snap.selectedCourse);
    setEditingCell(null);
    persistExtras({
      isTableManualOverride: snap.isTableManualOverride,
      lockedTableRows: snap.lockedTableRows,
      manualTableOverrides: snap.manualTableOverrides,
      tableSkipOverrides: snap.tableSkipOverrides,
      deletedStepKeys: snap.deletedStepKeys,
      insertedStepsAfter: snap.insertedStepsAfter,
    });
  };

  const handleUndoTableEdit = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    applySnapshot(prev);
  };

  const handleLiveTableCellChange = (rowKey: string, cellKey: string, gbId: GuideBarId, raw: string) => {
    if (!(raw === '' || raw === '-' || /^-?\d+$/.test(raw))) return;
    setEditingCell({ key: cellKey, text: raw });

    const trimmed = raw.trim();
    if (/^-?\d+$/.test(trimmed)) {
      const parsed = parseInt(trimmed, 10);
      const baseList =
        isTableManualOverride && lockedTableRows.length > 0
          ? lockedTableRows
          : finalExpandedRows;
      const nextLockedRows = baseList.map((row) =>
        row.rowKey === rowKey
          ? {
              ...row,
              values: { ...row.values, [gbId]: parsed },
              sourceValues: { ...row.sourceValues },
              skippedBars: { ...(row.skippedBars || {}) },
            }
          : {
              ...row,
              values: { ...row.values },
              sourceValues: { ...row.sourceValues },
              skippedBars: { ...(row.skippedBars || {}) },
            }
      );
      const nextOverrides = {
        ...manualTableOverrides,
        [cellKey]: parsed,
      };
      setIsTableManualOverride(true);
      setLockedTableRows(nextLockedRows);
      setManualTableOverrides(nextOverrides);
      persistExtras({
        isTableManualOverride: true,
        lockedTableRows: nextLockedRows,
        manualTableOverrides: nextOverrides,
      });
    }
  };

  const handleInsertExtraCourse = () => {
    pushUndoSnapshot();
    const tStamp = Date.now();
    const rand = Math.random().toString(36).slice(2, 5);
    const baseValues: Record<GuideBarId, number> = activeSelectedRow
      ? { ...activeSelectedRow.values }
      : finalExpandedRows.length > 0
      ? { ...finalExpandedRows[finalExpandedRows.length - 1].values }
      : { GB1: 0, GB2: 0, GB3: 0, GB4: 0, GB5: 0, GB6: 0 };
    const baseSkips = activeSelectedRow ? { ...activeSelectedRow.skippedBars } : {};

    if (isTableManualOverride && lockedTableRows.length > 0) {
      const currentRows = cloneComputedRows(finalExpandedRows);
      let insertAt = currentRows.length;
      if (activeSelectedRow) {
        const lastCourseRowIdx = currentRows.reduce(
          (acc, r, idx) => (r.courseIndex === activeSelectedRow.courseIndex ? idx : acc),
          -1
        );
        if (lastCourseRowIdx >= 0) insertAt = lastCourseRowIdx + 1;
      }
      const refCourse = activeSelectedRow
        ? activeSelectedRow.courseIndex + 1
        : Math.ceil(currentRows.length / 4) + 1;

      const newLockedSteps: ComputedStepRow[] = ([1, 2, 3, 4] as const).map((stepNum, sIdx) => ({
        rowKey: `ins-c${stepNum}-${tStamp}-${rand}`,
        courseIndex: refCourse,
        sourceCourseIndex: refCourse,
        stepInCourse: stepNum,
        globalStepIndex: insertAt + sIdx + 1,
        values: { ...baseValues },
        sourceValues: { ...baseValues },
        skippedBars: { ...baseSkips },
        isInserted: true,
      }));

      const nextLocked = [
        ...currentRows.slice(0, insertAt),
        ...newLockedSteps,
        ...currentRows.slice(insertAt),
      ].map((item, idx) => ({
        ...item,
        courseIndex: Math.floor(idx / 4) + 1,
        stepInCourse: ((idx % 4) + 1) as 1 | 2 | 3 | 4,
        globalStepIndex: idx + 1,
      }));

      setLockedTableRows(nextLocked);
      setSelectedStepKey(newLockedSteps[0].rowKey);
      if (activeSelectedRow) setSelectedCourse(activeSelectedRow.courseIndex + 1);
      persistExtras({ isTableManualOverride: true, lockedTableRows: nextLocked });
      return;
    }

    let anchorKey = '__START__';
    if (activeSelectedRow) {
      const rowsInCourse = finalExpandedRows.filter(
        (r) => r.courseIndex === activeSelectedRow.courseIndex
      );
      const courseEndRow = rowsInCourse[rowsInCourse.length - 1] || activeSelectedRow;
      anchorKey = courseEndRow.rowKey;
    } else if (finalExpandedRows.length > 0) {
      anchorKey = finalExpandedRows[finalExpandedRows.length - 1].rowKey;
    }

    const courseSteps: CustomTableStepRow[] = [
      {
        id: `ins-c1-${tStamp}-${rand}`,
        values: { ...baseValues },
        skippedBars: { ...baseSkips },
      },
      {
        id: `ins-c2-${tStamp}-${rand}`,
        values: { ...baseValues },
        skippedBars: { ...baseSkips },
      },
      {
        id: `ins-c3-${tStamp}-${rand}`,
        values: { ...baseValues },
        skippedBars: { ...baseSkips },
      },
      {
        id: `ins-c4-${tStamp}-${rand}`,
        values: { ...baseValues },
        skippedBars: { ...baseSkips },
      },
    ];

    const existingList = insertedStepsAfter[anchorKey] || [];
    const nextInserted: Record<string, CustomTableStepRow[]> = {
      ...insertedStepsAfter,
      [anchorKey]: [...courseSteps, ...existingList],
    };
    setInsertedStepsAfter(nextInserted);
    setSelectedStepKey(courseSteps[0].id);
    if (activeSelectedRow) setSelectedCourse(activeSelectedRow.courseIndex + 1);
    persistExtras({ insertedStepsAfter: nextInserted });
  };

  const handleDeleteSelectedStep = () => {
    if (!activeSelectedRow) return;
    pushUndoSnapshot();
    const targetKey = activeSelectedRow.rowKey;
    const curIdx = finalExpandedRows.findIndex((r) => r.rowKey === targetKey);
    const nextNeighbor =
      curIdx >= 0
        ? finalExpandedRows[curIdx + 1] || finalExpandedRows[curIdx - 1] || null
        : null;

    if (isTableManualOverride && lockedTableRows.length > 0) {
      const nextLocked = cloneComputedRows(finalExpandedRows)
        .filter((r) => r.rowKey !== targetKey)
        .map((item, idx) => ({
          ...item,
          courseIndex: Math.floor(idx / 4) + 1,
          stepInCourse: ((idx % 4) + 1) as 1 | 2 | 3 | 4,
          globalStepIndex: idx + 1,
        }));
      const nextOverrides = { ...manualTableOverrides };
      ALL_GB_IDS.forEach((gb) => {
        delete nextOverrides[`${targetKey}-${gb}`];
      });
      setLockedTableRows(nextLocked);
      setManualTableOverrides(nextOverrides);
      if (nextNeighbor) {
        setSelectedStepKey(nextNeighbor.rowKey);
        setSelectedCourse(nextNeighbor.courseIndex);
      } else {
        setSelectedStepKey(null);
      }
      persistExtras({
        isTableManualOverride: true,
        lockedTableRows: nextLocked,
        manualTableOverrides: nextOverrides,
      });
      return;
    }

    if (activeSelectedRow.isInserted) {
      const nextInserted: Record<string, CustomTableStepRow[]> = {};
      let foundAnchor: string | null = null;
      let insertIndex = -1;

      Object.entries(insertedStepsAfter).forEach(([anchor, list]) => {
        if (!Array.isArray(list)) return;
        const idx = list.findIndex((c) => c.id === targetKey);
        if (idx !== -1) {
          foundAnchor = anchor;
          insertIndex = idx;
          const filtered = list.filter((c) => c.id !== targetKey);
          if (filtered.length > 0) nextInserted[anchor] = filtered;
        } else if (list.length > 0) {
          nextInserted[anchor] = [...list];
        }
      });

      // Re-parent any steps anchored after the removed custom step so nothing is orphaned
      const orphaned = nextInserted[targetKey];
      if (orphaned && orphaned.length > 0 && foundAnchor) {
        delete nextInserted[targetKey];
        const parentList = nextInserted[foundAnchor] || [];
        const safeIdx = Math.min(Math.max(0, insertIndex), parentList.length);
        nextInserted[foundAnchor] = [
          ...parentList.slice(0, safeIdx),
          ...orphaned,
          ...parentList.slice(safeIdx),
        ];
      }

      const nextOverrides = { ...manualTableOverrides };
      ALL_GB_IDS.forEach((gb) => {
        delete nextOverrides[`${targetKey}-${gb}`];
      });

      setInsertedStepsAfter(nextInserted);
      setManualTableOverrides(nextOverrides);
      if (nextNeighbor) {
        setSelectedStepKey(nextNeighbor.rowKey);
        setSelectedCourse(nextNeighbor.courseIndex);
      } else {
        setSelectedStepKey(null);
      }
      persistExtras({
        insertedStepsAfter: nextInserted,
        manualTableOverrides: nextOverrides,
      });
    } else {
      const nextDeleted = deletedStepKeys.includes(targetKey)
        ? deletedStepKeys
        : [...deletedStepKeys, targetKey];
      setDeletedStepKeys(nextDeleted);
      if (nextNeighbor) {
        setSelectedStepKey(nextNeighbor.rowKey);
        setSelectedCourse(nextNeighbor.courseIndex);
      } else {
        setSelectedStepKey(null);
      }
      persistExtras({ deletedStepKeys: nextDeleted });
    }
  };

  const handleToggleTableSkip = (gbId: GuideBarId) => {
    if (!activeSelectedRow) return;
    pushUndoSnapshot();

    if (isTableManualOverride && lockedTableRows.length > 0) {
      const targetCourseIdx = activeSelectedRow.courseIndex;
      const curSkip = Boolean(activeSelectedRow.skippedBars[gbId]);
      const nextSkip = !curSkip;

      // Build course-level series across all courses in finalExpandedRows so cyclic transitions apply accurately
      const courseOrder: number[] = [];
      const courseVals: number[] = [];
      const courseSkips: boolean[] = [];
      finalExpandedRows.forEach((row) => {
        if (!courseOrder.includes(row.courseIndex)) {
          courseOrder.push(row.courseIndex);
          courseVals.push(row.sourceValues?.[gbId] ?? row.values[gbId] ?? 0);
          courseSkips.push(
            row.courseIndex === targetCourseIdx ? nextSkip : Boolean(row.skippedBars?.[gbId])
          );
        }
      });

      const computedSeries = computeGuideBarFourStepSeries(
        courseVals,
        courseSkips,
        barModes[gbId],
        loopWidth,
        skipBehaviors[gbId],
        descendingStartModes[gbId]
      );
      const targetSeriesIdx = courseOrder.indexOf(targetCourseIdx);
      const newSteps =
        targetSeriesIdx >= 0 && computedSeries[targetSeriesIdx]
          ? computedSeries[targetSeriesIdx]
          : ([0, 0, 0, 0] as [number, number, number, number]);

      const nextLocked = cloneComputedRows(finalExpandedRows).map((row) => {
        if (row.courseIndex !== targetCourseIdx) return row;
        return {
          ...row,
          values: {
            ...row.values,
            [gbId]: newSteps[row.stepInCourse - 1] ?? row.values[gbId],
          },
          skippedBars: {
            ...(row.skippedBars || {}),
            [gbId]: nextSkip,
          },
        };
      });

      setLockedTableRows(nextLocked);
      persistExtras({ isTableManualOverride: true, lockedTableRows: nextLocked });
      return;
    }

    if (activeSelectedRow.isInserted) {
      const targetId = activeSelectedRow.rowKey;
      const nextInserted: Record<string, CustomTableStepRow[]> = {};
      Object.entries(insertedStepsAfter).forEach(([anchor, list]) => {
        nextInserted[anchor] = list.map((c) => {
          if (c.id !== targetId) return c;
          const curSkip = Boolean(c.skippedBars?.[gbId]);
          return {
            ...c,
            skippedBars: {
              ...(c.skippedBars || {}),
              [gbId]: !curSkip,
            },
          };
        });
      });
      setInsertedStepsAfter(nextInserted);
      persistExtras({ insertedStepsAfter: nextInserted });
      return;
    }

    const sourceCourseIdx = activeSelectedRow.sourceCourseIndex ?? activeSelectedRow.courseIndex;
    const skipKey = `${sourceCourseIdx}-${gbId}`;
    const sourceRow = rows.find((r, idx) => (r.courseIndex || idx + 1) === sourceCourseIdx);
    const baseSkip = Boolean(sourceRow?.skips?.[gbId]);
    const currentEffectiveSkip =
      skipKey in tableSkipOverrides ? Boolean(tableSkipOverrides[skipKey]) : baseSkip;
    const nextVal = !currentEffectiveSkip;

    const nextSkips = { ...tableSkipOverrides };
    if (nextVal === baseSkip) {
      delete nextSkips[skipKey];
    } else {
      nextSkips[skipKey] = nextVal;
    }
    setTableSkipOverrides(nextSkips);
    persistExtras({ tableSkipOverrides: nextSkips });
  };

  const handleResetManualTableOverrides = () => {
    if (isTableManualOverride || tableEditCount > 0) pushUndoSnapshot();
    setIsTableManualOverride(false);
    setLockedTableRows([]);
    setManualTableOverrides({});
    setTableSkipOverrides({});
    setDeletedStepKeys([]);
    setInsertedStepsAfter({});
    setEditingCell(null);
    preEditSnapshotRef.current = null;
    persistExtras({
      isTableManualOverride: false,
      lockedTableRows: [],
      manualTableOverrides: {},
      tableSkipOverrides: {},
      deletedStepKeys: [],
      insertedStepsAfter: {},
    });
  };

  const effectiveBatchBar: GuideBarId =
    focusBarFilter !== 'ALL'
      ? focusBarFilter
      : displayBars.includes(batchTargetBar)
      ? batchTargetBar
      : displayBars[0] || 'GB1';

  const toggleStepSelection = (rowKey: string) => {
    setSelectedStepKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    const filteredKeys = filteredExpandedRows.map((r) => r.rowKey);
    const allSelected =
      filteredKeys.length > 0 && filteredKeys.every((k) => selectedStepKeys.has(k));
    if (allSelected) {
      setSelectedStepKeys(new Set());
    } else {
      setSelectedStepKeys(new Set(filteredKeys));
    }
  };

  const applyBatchValueEdit = (mode: 'offset' | 'assign', numVal: number) => {
    if (selectedStepKeys.size === 0) return;
    pushUndoSnapshot();
    const gbId = effectiveBatchBar;
    const baseList =
      isTableManualOverride && lockedTableRows.length > 0
        ? lockedTableRows
        : finalExpandedRows;
    const nextOverrides = { ...manualTableOverrides };
    const nextLockedRows = baseList.map((row) => {
      if (!selectedStepKeys.has(row.rowKey)) {
        return {
          ...row,
          values: { ...row.values },
          sourceValues: { ...row.sourceValues },
          skippedBars: { ...(row.skippedBars || {}) },
        };
      }
      const nextVal =
        mode === 'assign'
          ? numVal
          : Math.max(0, (row.values[gbId] ?? 0) + numVal);
      nextOverrides[`${row.rowKey}-${gbId}`] = nextVal;
      return {
        ...row,
        values: { ...row.values, [gbId]: nextVal },
        sourceValues: { ...row.sourceValues },
        skippedBars: { ...(row.skippedBars || {}) },
      };
    });

    setIsTableManualOverride(true);
    setLockedTableRows(nextLockedRows);
    setManualTableOverrides(nextOverrides);
    persistExtras({
      isTableManualOverride: true,
      lockedTableRows: nextLockedRows,
      manualTableOverrides: nextOverrides,
    });
  };

  const applyBatchSkip = (nextSkip: boolean) => {
    if (selectedStepKeys.size === 0) return;
    pushUndoSnapshot();
    const gbId = effectiveBatchBar;

    if (isTableManualOverride && lockedTableRows.length > 0) {
      const targetCourseSet = new Set<number>();
      finalExpandedRows.forEach((r) => {
        if (selectedStepKeys.has(r.rowKey)) targetCourseSet.add(r.courseIndex);
      });
      const nextLocked = cloneComputedRows(finalExpandedRows).map((row) => {
        if (!targetCourseSet.has(row.courseIndex)) return row;
        return {
          ...row,
          skippedBars: {
            ...(row.skippedBars || {}),
            [gbId]: nextSkip,
          },
        };
      });
      setLockedTableRows(nextLocked);
      persistExtras({ isTableManualOverride: true, lockedTableRows: nextLocked });
      return;
    }

    const nextInserted = { ...insertedStepsAfter };
    const nextSkips = { ...tableSkipOverrides };
    finalExpandedRows.forEach((row) => {
      if (!selectedStepKeys.has(row.rowKey)) return;
      if (row.isInserted) {
        Object.entries(nextInserted).forEach(([anchor, list]) => {
          nextInserted[anchor] = list.map((c) =>
            c.id === row.rowKey
              ? { ...c, skippedBars: { ...(c.skippedBars || {}), [gbId]: nextSkip } }
              : c
          );
        });
      } else {
        const srcCourseIdx = row.sourceCourseIndex ?? row.courseIndex;
        const skipKey = `${srcCourseIdx}-${gbId}`;
        const sourceRow = rows.find((r, idx) => (r.courseIndex || idx + 1) === srcCourseIdx);
        const baseSkip = Boolean(sourceRow?.skips?.[gbId]);
        if (nextSkip === baseSkip) {
          delete nextSkips[skipKey];
        } else {
          nextSkips[skipKey] = nextSkip;
        }
      }
    });
    setInsertedStepsAfter(nextInserted);
    setTableSkipOverrides(nextSkips);
    persistExtras({ insertedStepsAfter: nextInserted, tableSkipOverrides: nextSkips });
  };

  const handleExportCsv = () => {
    const exportRows = filteredExpandedRows.length > 0 ? filteredExpandedRows : finalExpandedRows;
    const metaLines = [`# Hesap: ${userEmail || '-'}`, `# Desen: ${pattern.title}`];
    const header = ['Kurs', 'Adim', ...displayBars].join(',');
    const lines = exportRows.map((item) => {
      const courseLabel = item.stepInCourse === 1 ? String(item.courseIndex) : '';
      const stepLabel = String(item.stepInCourse);
      return [
        courseLabel,
        stepLabel,
        ...displayBars.map((gb) => String(item.values[gb])),
      ].join(',');
    });
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      encodeURIComponent([...metaLines, header, ...lines].join('\r\n'));
    const link = document.createElement('a');
    link.setAttribute('href', csvContent);
    link.setAttribute(
      'download',
      `${pattern.title.toLowerCase().replace(/\s+/g, '_')}_4adim_desen_tablosu.csv`
    );
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCopyTable = async () => {
    const header = ['Kurs', ...displayBars].join('\t');
    const lines = finalExpandedRows.map((item) => {
      const courseLabel = item.stepInCourse === 1 ? String(item.courseIndex) : '';
      return [courseLabel, ...displayBars.map((gb) => String(item.values[gb]))].join('\t');
    });
    try {
      await navigator.clipboard.writeText([header, ...lines].join('\n'));
      setCopyStatus('4 adımlı tablo panoya kopyalandı (Excel’e yapıştırabilirsiniz).');
      setTimeout(() => setCopyStatus(null), 2600);
    } catch {
      setCopyStatus('Kopyalama desteklenmiyor.');
      setTimeout(() => setCopyStatus(null), 2000);
    }
  };

  const selectedCourseSource = useMemo(() => {
    const cIdx =
      activeSelectedRow?.sourceCourseIndex ?? activeSelectedRow?.courseIndex ?? selectedCourse;
    if (cIdx === null) return null;
    return rows.find((r, idx) => (r.courseIndex || idx + 1) === cIdx) || null;
  }, [rows, selectedCourse, activeSelectedRow]);

  const targetBarsForControls =
    selectedDescendingTarget === 'ALL' ? displayBars : [selectedDescendingTarget];
  const firstSkipForControls = skipBehaviors[targetBarsForControls[0]];
  const allSameSkipForControls = targetBarsForControls.every(
    (id) => skipBehaviors[id] === firstSkipForControls
  );
  const firstDescModeForControls = descendingStartModes[targetBarsForControls[0]];
  const allSameDescModeForControls = targetBarsForControls.every(
    (id) => descendingStartModes[id] === firstDescModeForControls
  );
  const nextDescModeForControls: DescendingStartMode = allSameDescModeForControls
    ? getNextDescendingMode(firstDescModeForControls)
    : 'smooth_chain';
  const targetControlLabel =
    selectedDescendingTarget === 'ALL' ? 'Tümü' : selectedDescendingTarget;
  const descModeLabel = allSameDescModeForControls
    ? DESC_MODE_LABELS[firstDescModeForControls]
    : 'Düşüş: Karma';

  const tableSidebar = (
    <>
      <CadSidebarSection title="Dışa Aktar & Görünüm">
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-8 px-2.5 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>CSV İndir</span>
            </button>
            <button
              type="button"
              onClick={handleCopyTable}
              className="h-8 px-2.5 bg-[#293241] hover:bg-[#323E52] text-[#F1F5F9] border border-[#324056] rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
              <span>Kopyala</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowAllBars((prev) => !prev)}
            className="w-full h-8 px-2.5 bg-[#151B26] hover:bg-[#293241] text-[#E2ECF5] border border-[#324056] rounded-lg text-xs font-semibold transition-colors flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#98C1D9]" />
              <span>Sütun Filtresi</span>
            </span>
            <span className="font-mono text-[11px] text-[#98C1D9]">
              {showAllBars ? 'Tümü' : 'Aktif'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowStitchConfig((prev) => !prev)}
            className={`w-full h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              showStitchConfig
                ? 'bg-[#3D5A80]/30 text-[#E0FBFC] border-[#98C1D9]/50'
                : 'bg-[#151B26] hover:bg-[#293241] text-[#A7B7CC] border-[#324056]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Tarak İlmek Kartları</span>
            </span>
            <span className="font-mono text-[11px]">{showStitchConfig ? 'Açık' : 'Kapalı'}</span>
          </button>
          {(isTableManualOverride || tableEditCount > 0) && (
            <button
              type="button"
              onClick={handleResetManualTableOverrides}
              className="w-full h-8 px-2.5 bg-amber-950/60 hover:bg-amber-900/70 text-amber-200 border border-amber-700/70 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Otomatik Hesaba Dön</span>
            </button>
          )}
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Hızlı İlmek Presetleri">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setBarModes({ ...DEFAULT_HRD6_MODES })}
            className="w-full h-8 px-2.5 bg-[#3D5A80]/30 hover:bg-[#3D5A80]/50 text-[#E0FBFC] border border-[#3D5A80] rounded-lg text-xs font-semibold text-left cursor-pointer transition-colors"
          >
            HRD6-EL Karma (Ön/Arka/Çift)
          </button>
          <button
            type="button"
            onClick={() => setBarModes({ ...ALL_DOUBLE_MODES })}
            className="w-full h-8 px-2.5 bg-[#151B26] hover:bg-[#293241] text-[#A7B7CC] hover:text-white border border-[#324056] rounded-lg text-xs font-semibold text-left cursor-pointer transition-colors"
          >
            Tümü Çift Ray İlmek
          </button>
          <button
            type="button"
            onClick={() => {
              setBarModes({ ...DEFAULT_HRD6_MODES });
              setSkipBehaviors({ ...DEFAULT_SKIP_BEHAVIORS });
              setLoopWidth(1);
              setDescendingStartModes({ ...DEFAULT_DESCENDING_MODES });
              setSelectedDescendingTarget('ALL');
            }}
            className="w-full h-8 px-2.5 bg-[#151B26] hover:bg-[#293241] text-[#A7B7CC] hover:text-white border border-[#324056] rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Varsayılana Sıfırla</span>
          </button>
        </div>
      </CadSidebarSection>

      <CadSidebarSection
        title="Hedef Tarak & Atlama"
        right={<span className="text-[11px] font-mono text-[#E0FBFC]">{targetControlLabel}</span>}
      >
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setSelectedDescendingTarget('ALL')}
              className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer transition-colors ${
                selectedDescendingTarget === 'ALL'
                  ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                  : 'bg-[#151B26] text-[#A7B7CC] border-[#324056] hover:text-white'
              }`}
            >
              Tümü
            </button>
            {displayBars.map((gbId) => {
              const isSelectedTarget = selectedDescendingTarget === gbId;
              const gbColor = pattern.guideBars[gbId]?.color || '#98C1D9';
              return (
                <button
                  key={gbId}
                  type="button"
                  onClick={() => setSelectedDescendingTarget(gbId)}
                  className={`px-2 py-1 rounded text-[11px] font-mono font-bold border cursor-pointer transition-colors ${
                    isSelectedTarget
                      ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]'
                      : 'bg-[#151B26] text-[#A7B7CC] border-[#324056] hover:text-white'
                  }`}
                  style={
                    !isSelectedTarget
                      ? { borderBottomColor: gbColor, borderBottomWidth: '2px' }
                      : undefined
                  }
                >
                  {gbId}
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-amber-300 font-semibold">
              <span>Atlama (Skip)</span>
              {!allSameSkipForControls && <span className="text-[10px]">Karma</span>}
            </div>
            {[
              { id: 'front_skip' as const, label: 'Ön Atla (a·a·a·b)' },
              { id: 'back_skip' as const, label: 'Arka Atla (a·b·b·b)' },
              { id: 'full_skip' as const, label: 'Tam Atla (N·N·N·N)' },
            ].map((opt) => {
              const isActiveSkip = allSameSkipForControls && firstSkipForControls === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSkipBehaviors((prev) => {
                      const updated = { ...prev };
                      if (selectedDescendingTarget === 'ALL') {
                        ALL_GB_IDS.forEach((id) => {
                          updated[id] = opt.id;
                        });
                      } else {
                        updated[selectedDescendingTarget] = opt.id;
                      }
                      return updated;
                    });
                  }}
                  className={`w-full h-7 px-2 rounded text-[11px] font-mono font-semibold border text-left cursor-pointer transition-colors ${
                    isActiveSkip
                      ? 'bg-[#EE6C4D] text-white border-[#EE6C4D]'
                      : 'bg-[#151B26] text-[#A7B7CC] border-[#324056] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] text-[#A7B7CC] font-semibold">İlmek Adımı</div>
            <div className="grid grid-cols-2 gap-1.5">
              {[1, 2].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setLoopWidth(w)}
                  className={`h-7 rounded text-[11px] font-mono font-bold border cursor-pointer transition-colors ${
                    loopWidth === w
                      ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                      : 'bg-[#151B26] text-[#A7B7CC] border-[#324056] hover:text-white'
                  }`}
                >
                  +{w} İğne
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setDescendingStartModes((prev) => {
                  const updated = { ...prev };
                  if (selectedDescendingTarget === 'ALL') {
                    ALL_GB_IDS.forEach((id) => {
                      updated[id] = nextDescModeForControls;
                    });
                  } else {
                    updated[selectedDescendingTarget] = nextDescModeForControls;
                  }
                  return updated;
                });
              }}
              className="w-full h-8 px-2 rounded-lg text-[11px] font-semibold border bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] border-[#3B4C66] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowDownUp className="w-3 h-3 shrink-0 text-[#98C1D9]" />
              <span className="truncate">{descModeLabel}</span>
            </button>
          </div>
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Tablo Özeti">
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Kurs / Adım</span>
            <span className="font-mono text-[#E0FBFC] tabular-nums">
              {displayCourseCount}K · {finalExpandedRows.length} Adım
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Maks Tel</span>
            <span className="font-mono text-[#F1F5F9] tabular-nums">
              {maxTelCount.toLocaleString('tr-TR')}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Örme Zorluğu</span>
            <span className="font-mono text-[#98C1D9]">{difficultyInfo.shortLabel}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Atlama Sayısı</span>
            <span className="font-mono text-amber-300 tabular-nums">{totalSkipCount}</span>
          </div>
        </div>
      </CadSidebarSection>
    </>
  );

  return (
    <CadWorkspaceLayout
      title="Desen Tablosu"
      subtitle="4-adımlı zincir & rack tansiyon"
      meta={`${displayCourseCount}K · ${finalExpandedRows.length} Adım · Maks ${maxTelCount.toLocaleString('tr-TR')} Tel`}
      sidebar={tableSidebar}
      mobileTriggerLabel="Tablo Ayarları"
    >
      <div className="space-y-3 font-sans">
        {copyStatus && (
          <div className="bg-[#1D2432] border border-[#98C1D9]/60 text-[#E0FBFC] px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2">
            <Check className="w-4 h-4 text-[#98C1D9] shrink-0" />
            <span>{copyStatus}</span>
          </div>
        )}

        {/* Per-Bar Mode Grid (toggled via Left CAD Sidebar) */}
        <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-3 space-y-2.5">
          <div className={`flex flex-wrap items-center justify-between gap-2 text-xs ${showStitchConfig ? 'pb-2 border-b border-[#253042]' : ''}`}>
            <button
              type="button"
              onClick={() => setShowStitchConfig((prev) => !prev)}
              className="inline-flex items-center gap-1.5 font-bold text-[#F1F5F9] hover:text-[#E0FBFC] cursor-pointer"
            >
              {showStitchConfig ? (
                <ChevronUp className="w-4 h-4 text-[#98C1D9]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#98C1D9]" />
              )}
              <span>Tarak Bazlı İlmek Yapısı ({displayBars.length} Tarak)</span>
            </button>
            <span className="text-[11px] font-mono text-[#98C1D9] tabular-nums">
              İlmek +{loopWidth} · {difficultyInfo.shortLabel}
            </span>
          </div>

        {/* Per-Bar Mode Grid */}
        {showStitchConfig && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {displayBars.map((gbId) => {
              const gb = pattern.guideBars[gbId];
              const gbColor = gb?.color || '#3D5A80';
              const currentMode = barModes[gbId];
              const currentDescMode = descendingStartModes[gbId];
              const currentSkipMode = skipBehaviors[gbId];
              const isActive = gb?.active ?? true;

              return (
                <div
                  key={gbId}
                  className={`bg-[#151B26] border rounded-lg p-2.5 space-y-1.5 ${
                    selectedDescendingTarget === gbId
                      ? 'border-[#98C1D9] ring-1 ring-[#98C1D9]/30'
                      : isActive
                      ? 'border-[#324056]'
                      : 'border-[#253042] opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold font-mono flex items-center gap-1.5" style={{ color: gbColor }}>
                      <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: gbColor }} />
                      <span>{gbId}</span>
                    </span>
                    <span className="text-[10px] text-[#7C90AA] font-mono">
                      {isActive ? 'Aktif' : 'Pasif'}
                    </span>
                  </div>

                  <select
                    value={currentMode}
                    onChange={(e) =>
                      setBarModes((prev) => ({
                        ...prev,
                        [gbId]: e.target.value as StitchLoopMode,
                      }))
                    }
                    className="w-full bg-[#10151F] border border-[#324056] rounded px-1.5 py-1 text-[11px] font-semibold text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9] cursor-pointer"
                  >
                    <option value="double_bed">{MODE_LABELS.double_bed}</option>
                    <option value="front_bed">{MODE_LABELS.front_bed}</option>
                    <option value="back_bed">{MODE_LABELS.back_bed}</option>
                    <option value="inlay">{MODE_LABELS.inlay}</option>
                  </select>

                  <div className="text-[10px] font-mono text-[#A7B7CC] text-center bg-[#1D2432] rounded py-0.5">
                    {MODE_SHORT_FORMULAS[currentMode]}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setDescendingStartModes((prev) => ({
                        ...prev,
                        [gbId]: getNextDescendingMode(prev[gbId]),
                      }))
                    }
                    title={`${gbId} için tüm kurslarda geçiş/düşüş yönünü değiştir (Zincir ±1 / Düşükten / Yüksekten)`}
                    className={`w-full px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors flex items-center justify-center gap-1 ${
                      currentDescMode === 'smooth_chain'
                        ? 'bg-emerald-950/70 text-emerald-200 border-emerald-800 hover:bg-emerald-900/70'
                        : currentDescMode === 'low_first'
                        ? 'bg-[#3D5A80]/30 text-[#E0FBFC] border-[#98C1D9]/50 hover:bg-[#3D5A80]/50'
                        : 'bg-[#293241] text-[#F1F5F9] border-[#324056] hover:bg-[#323E52]'
                    }`}
                  >
                    <ArrowDownUp className="w-2.5 h-2.5 shrink-0" />
                    <span>{DESC_MODE_LABELS[currentDescMode]}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setSkipBehaviors((prev) => ({
                        ...prev,
                        [gbId]: getNextSkipBehavior(prev[gbId]),
                      }))
                    }
                    title={`${gbId} için atlama (skip) modunu değiştir (Ön Atla / Arka Atla / Tam Atla)`}
                    className="w-full px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer transition-colors bg-amber-950/60 text-amber-200 border-amber-700/70 hover:bg-amber-900/70 truncate"
                  >
                    {SKIP_SHORT_LABELS[currentSkipMode]}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Main Content Grid: Left = 4-Step Table | Right = Kumaş Sıklığı (May) + Rack Tansiyon Tablosu */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
        {/* Main 4-Step Machine Pattern Table */}
        <section className="xl:col-span-7 rounded-xl border overflow-hidden bg-[#10151F] border-[#324056]">
          {/* Table Status Bar */}
          <div className="px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs bg-[#1D2432] border-[#324056] text-[#F1F5F9]">
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <span className="text-[#E0FBFC] font-bold">
                4 Adımlı Makine Desen Zinciri
              </span>
              <span className="text-[#4F617B]">·</span>
              <span className="font-mono text-[11px] text-[#A7B7CC]">
                {pattern.title} ({displayCourseCount} Kurs)
              </span>
              {isTableManualOverride ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-950/90 border border-amber-700 text-amber-300">
                  <Lock className="w-2.5 h-2.5" />
                  <span>Elle Girildi (Sabit)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-normal text-[#A7B7CC]">
                  <Edit3 className="w-3 h-3 text-[#98C1D9]" />
                  <span>Ana deseni değiştirmez</span>
                </span>
              )}
              {(isTableManualOverride || tableEditCount > 0) && (
                <button
                  type="button"
                  onClick={handleResetManualTableOverrides}
                  title="Elle sabitlenen tabloyu sıfırla ve otomatik hesaplamaya dön"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-950/90 hover:bg-amber-900/90 text-amber-200 border border-amber-700 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Otomatiğe Dön</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedCourseSource && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                  <span className="text-[#A7B7CC] font-sans font-medium">
                    Kurs {selectedCourseSource.courseIndex || activeSelectedRow?.sourceCourseIndex || activeSelectedRow?.courseIndex} Ham:
                  </span>
                  {displayBars.map((gbId) => {
                    const isBarSkipped = Boolean(selectedCourseSource.skips?.[gbId]);
                    return (
                      <span
                        key={gbId}
                        className={`px-1.5 py-0.5 rounded border font-bold ${
                          isBarSkipped
                            ? 'bg-amber-950/80 border-amber-600 text-amber-300'
                            : 'bg-[#151B26] border-[#324056] text-[#F1F5F9]'
                        }`}
                      >
                        {gbId}:{selectedCourseSource[gbId] ?? 0}
                        {isBarSkipped ? ' (ATLA)' : ''}
                      </span>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={handleExportCsv}
                className="h-7 px-2.5 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-md text-[11px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Tabloyu CSV (Excel uyumlu) olarak indir"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>CSV İndir</span>
              </button>
            </div>
          </div>

          {/* Filter & Multi-Selection Toolbar */}
          <div className="px-3.5 py-2 border-b bg-[#131924] border-[#253042] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] text-[#7C90AA] font-semibold mr-0.5">
                <Filter className="w-3 h-3 text-[#98C1D9]" />
                <span>Filtre:</span>
              </span>
              {(
                [
                  ['all', 'Tümü'],
                  ['skips', 'Yalnızca ATLA'],
                  ['manual', 'Elle Değiştirilen'],
                ] as const
              ).map(([fId, fLabel]) => (
                <button
                  key={fId}
                  type="button"
                  onClick={() => setRowFilter(fId)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer transition-colors ${
                    rowFilter === fId
                      ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                      : 'bg-[#1D2432] text-[#A7B7CC] border-[#324056] hover:text-white'
                  }`}
                >
                  {fLabel}
                </button>
              ))}

              <select
                value={focusBarFilter}
                onChange={(e) => setFocusBarFilter(e.target.value as 'ALL' | GuideBarId)}
                aria-label="Odak Tarak Filtresi"
                className="h-6 bg-[#1D2432] border border-[#324056] rounded px-1.5 text-[11px] text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
              >
                <option value="ALL">Tarak: Tümü</option>
                {displayBars.map((gbId) => (
                  <option key={gbId} value={gbId}>
                    Odak: {gbId}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Kurs (ör. 1-8)"
                className="w-24 h-6 bg-[#1D2432] border border-[#324056] rounded px-2 text-[11px] font-mono text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
              />
            </div>

            <div className="flex items-center gap-2 text-[11px]">
              <span className="font-mono text-[#7C90AA] tabular-nums">
                {filteredExpandedRows.length} / {finalExpandedRows.length} adım
              </span>
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="px-2 py-0.5 rounded bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[#98C1D9] font-semibold cursor-pointer transition-colors"
              >
                {filteredExpandedRows.length > 0 &&
                filteredExpandedRows.every((r) => selectedStepKeys.has(r.rowKey))
                  ? 'Seçimi Kaldır'
                  : 'Görünümü Seç'}
              </button>
            </div>
          </div>

          {selectedStepKeys.size > 0 && (
            <div className="px-3.5 py-2 border-b bg-[#1B2638] border-[#3D5A80] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono font-bold text-[#E0FBFC] bg-[#3D5A80] px-2 py-0.5 rounded text-[11px]">
                  {selectedStepKeys.size} Adım Seçili
                </span>
                <select
                  value={effectiveBatchBar}
                  onChange={(e) => setBatchTargetBar(e.target.value as GuideBarId)}
                  aria-label="Toplu İşlem Tarağı"
                  className="h-7 bg-[#10151F] border border-[#324056] rounded px-2 text-[11px] font-mono font-bold text-[#F1F5F9]"
                >
                  {displayBars.map((gbId) => (
                    <option key={gbId} value={gbId}>
                      {gbId}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => applyBatchValueEdit('offset', -1)}
                  className="h-7 px-2.5 rounded bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] font-mono font-bold text-[11px] cursor-pointer"
                >
                  -1
                </button>
                <button
                  type="button"
                  onClick={() => applyBatchValueEdit('offset', 1)}
                  className="h-7 px-2.5 rounded bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] font-mono font-bold text-[11px] cursor-pointer"
                >
                  +1
                </button>
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={batchAssignValue}
                    onChange={(e) => setBatchAssignValue(e.target.value.replace(/[^0-9-]/g, ''))}
                    placeholder="Değer"
                    className="w-16 h-7 bg-[#10151F] border border-[#324056] rounded px-2 text-[11px] font-mono text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                  />
                  <button
                    type="button"
                    disabled={!/^-?\d+$/.test(batchAssignValue.trim())}
                    onClick={() => applyBatchValueEdit('assign', parseInt(batchAssignValue.trim(), 10))}
                    className="h-7 px-2.5 rounded bg-[#3D5A80] hover:bg-[#496B96] disabled:opacity-40 text-[#E0FBFC] font-semibold text-[11px] cursor-pointer"
                  >
                    Ata
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => applyBatchSkip(true)}
                  className="h-7 px-2.5 rounded bg-[#EE6C4D] hover:bg-[#E05A3B] text-white font-semibold text-[11px] cursor-pointer"
                >
                  ATLA Aç
                </button>
                <button
                  type="button"
                  onClick={() => applyBatchSkip(false)}
                  className="h-7 px-2.5 rounded bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#A7B7CC] font-semibold text-[11px] cursor-pointer"
                >
                  ATLA Kapa
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStepKeys(new Set())}
                className="text-[11px] text-[#98C1D9] hover:text-white cursor-pointer"
              >
                Seçimi Temizle
              </button>
            </div>
          )}

          {/* Table-Only Step Editing Bar (Ekstra Kurs Ekle / Çıkar + Geri Al + Tablo Atlama) */}
          <div className="px-3.5 py-2 border-b bg-[#151B26] border-[#253042] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#A7B7CC] mr-0.5">
                {activeSelectedRow ? (
                  <span>
                    Seçili:{' '}
                    <strong className="text-[#E0FBFC] font-mono">
                      K{activeSelectedRow.courseIndex}·{activeSelectedRow.stepInCourse}
                    </strong>
                  </span>
                ) : (
                  <span>Tablo İşlemleri:</span>
                )}
              </span>

              <button
                type="button"
                onClick={handleInsertExtraCourse}
                title="Seçili kursun altına yeni bir kurs (4 adım) ekleyerek kurs sayısını artır (ana deseni etkilemez)"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ekstra Kurs Ekle</span>
              </button>

              <button
                type="button"
                onClick={handleDeleteSelectedStep}
                disabled={!activeSelectedRow}
                title="Seçili adımı yalnızca 4 adımlı tablodan çıkar (ana deseni etkilemez)"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-rose-950/70 hover:bg-rose-900/80 disabled:opacity-40 text-rose-200 border border-rose-700/70 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <MinusCircle className="w-3.5 h-3.5 text-rose-400" />
                <span>Adımı Çıkar</span>
              </button>

              <button
                type="button"
                onClick={handleUndoTableEdit}
                disabled={undoStack.length === 0}
                title="Tabloda yapılan son değişikliği geri al"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#293241] hover:bg-[#323E52] disabled:opacity-40 text-[#F1F5F9] border border-[#324056] cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Undo2 className="w-3.5 h-3.5 text-[#98C1D9]" />
                <span>Geri Al{undoStack.length > 0 ? ` (${undoStack.length})` : ''}</span>
              </button>
            </div>

            {activeSelectedRow && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[11px] font-medium text-[#A7B7CC] mr-1">
                  Tablo Atlama:
                </span>
                {displayBars.map((gbId) => {
                  const isSkipped = Boolean(activeSelectedRow.skippedBars[gbId]);
                  const srcCourseIdx =
                    activeSelectedRow.sourceCourseIndex ?? activeSelectedRow.courseIndex;
                  const skipKey = `${srcCourseIdx}-${gbId}`;
                  const hasOverride =
                    !activeSelectedRow.isInserted && skipKey in tableSkipOverrides;
                  return (
                    <button
                      key={gbId}
                      type="button"
                      onClick={() => handleToggleTableSkip(gbId)}
                      title={`${gbId} için yalnızca bu tabloda ${
                        isSkipped ? 'Atlama Yapma' : 'Atlama Yap'
                      }`}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer transition-colors ${
                        isSkipped
                          ? 'bg-[#EE6C4D] hover:bg-[#E05A3B] text-white border-[#EE6C4D]'
                          : 'bg-[#1D2432] hover:bg-[#293241] text-[#A7B7CC] border-[#324056]'
                      } ${hasOverride ? 'ring-1 ring-[#98C1D9]' : ''}`}
                    >
                      {gbId}: {isSkipped ? 'Atlama Yap' : 'Yapma'}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Scrollable High-Density 4-Step Table */}
          <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
            <table className="w-full text-center font-mono text-xs sm:text-sm border-collapse tabular-nums">
              <thead className="sticky top-0 z-10 bg-[#1D2432] text-[#F1F5F9] border-b border-[#324056]">
                <tr>
                  <th className="py-2 px-1.5 w-9 border-r border-[#253042]">
                    <button
                      type="button"
                      onClick={handleSelectAllFiltered}
                      title="Filtrelenen tüm adımları seç / bırak"
                      className="inline-flex items-center justify-center text-[#98C1D9] hover:text-white cursor-pointer"
                    >
                      {filteredExpandedRows.length > 0 &&
                      filteredExpandedRows.every((r) => selectedStepKeys.has(r.rowKey)) ? (
                        <CheckSquare className="w-3.5 h-3.5" />
                      ) : (
                        <Square className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </th>
                  <th className="py-2 px-2 sm:px-3 w-16 sm:w-20 border-r font-bold text-xs border-[#253042] text-[#A7B7CC]">
                    Kurs
                  </th>
                  {displayBars.map((gbId) => {
                    const gb = pattern.guideBars[gbId];
                    const gbColor = gb?.color || '#3D5A80';
                    const isDimmed = focusBarFilter !== 'ALL' && focusBarFilter !== gbId;
                    return (
                      <th
                        key={gbId}
                        className={`py-2 px-2 sm:px-4 border-r font-bold border-[#253042] transition-opacity ${
                          isDimmed ? 'opacity-40' : ''
                        }`}
                        style={{
                          color: gbColor,
                          borderBottom: `2px solid ${gbColor}`,
                        }}
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: gbColor }}
                          />
                          <span>{gbId}</span>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {filteredExpandedRows.length === 0 ? (
                  <tr>
                    <td colSpan={displayBars.length + 2} className="py-8 text-center text-xs text-[#7C90AA]">
                      Seçili filtre kriterlerine uygun adım bulunamadı.
                    </td>
                  </tr>
                ) : (
                  filteredExpandedRows.map((item) => {
                  const isCourseStart = item.stepInCourse === 1;
                  const isCourseEnd = item.stepInCourse === 4;
                  const isSelectedStep = activeSelectedRow?.rowKey === item.rowKey;
                  const isSelectedCourse = activeSelectedRow?.courseIndex === item.courseIndex;
                  const isChecked = selectedStepKeys.has(item.rowKey);
                  const isEvenStep = item.stepInCourse % 2 === 0;

                  let rowBgClass = '';
                  let rowTextClass = '';

                  if (isSelectedStep) {
                    rowBgClass = 'bg-[#3D5A80]/45';
                    rowTextClass = 'text-white font-extrabold';
                  } else if (isChecked) {
                    rowBgClass = 'bg-[#3D5A80]/30';
                    rowTextClass = 'text-[#E0FBFC] font-semibold';
                  } else if (isSelectedCourse) {
                    rowBgClass = isEvenStep ? 'bg-[#3D5A80]/22' : 'bg-[#3D5A80]/12';
                    rowTextClass = 'text-[#F1F5F9] font-semibold';
                  } else {
                    rowBgClass = isEvenStep ? 'bg-[#151B26]' : 'bg-[#10151F]';
                    rowTextClass = 'text-[#F1F5F9] font-medium';
                  }

                  const borderBottomClass = isCourseEnd
                    ? 'border-b-2 border-[#324056]'
                    : 'border-b border-[#253042]';

                  const cellBorderRight = 'border-r border-[#253042]';

                  return (
                    <tr
                      key={item.rowKey}
                      onClick={() => {
                        setSelectedStepKey(item.rowKey);
                        setSelectedCourse(item.courseIndex);
                      }}
                      className={`${rowBgClass} ${rowTextClass} ${borderBottomClass} cursor-pointer transition-colors hover:brightness-105`}
                    >
                      <td
                        className={`py-1 px-1.5 ${cellBorderRight}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleStepSelection(item.rowKey);
                        }}
                      >
                        <button
                          type="button"
                          aria-label={`Adım seç K${item.courseIndex}-${item.stepInCourse}`}
                          className="inline-flex items-center justify-center text-[#98C1D9] hover:text-white cursor-pointer"
                        >
                          {isChecked ? (
                            <CheckSquare className="w-3.5 h-3.5 text-[#EE6C4D]" />
                          ) : (
                            <Square className="w-3.5 h-3.5 opacity-60" />
                          )}
                        </button>
                      </td>
                      <td className={`py-1 px-2 sm:px-3 ${cellBorderRight}`}>
                        {isCourseStart ? (
                          <span className="inline-block font-bold text-[#98C1D9]">
                            {item.courseIndex}
                          </span>
                        ) : (
                          <span className="text-[10px] select-none text-[#7C90AA]">
                            ·{item.stepInCourse}
                          </span>
                        )}
                      </td>

                      {displayBars.map((gbId) => {
                        const val = item.values[gbId];
                        const cellKey = `${item.rowKey}-${gbId}`;
                        const legacyKey = `${item.sourceCourseIndex ?? item.courseIndex}-${item.stepInCourse}-${gbId}`;
                        const isManuallyEdited =
                          typeof manualTableOverrides[cellKey] === 'number' ||
                          (!item.isInserted && typeof manualTableOverrides[legacyKey] === 'number');
                        const isEditingThis = editingCell?.key === cellKey;
                        const isSkipped = Boolean(item.skippedBars[gbId]);
                        const gbColor = pattern.guideBars[gbId]?.color || '#3D5A80';

                        const cellStateClass = isManuallyEdited
                          ? 'bg-[#3D5A80]/35 text-[#E0FBFC] font-bold'
                          : isSkipped
                          ? 'bg-amber-950/45 text-amber-300 font-bold'
                          : '';

                        return (
                          <td
                            key={gbId}
                            className={`p-0.5 sm:px-2 ${cellBorderRight} ${cellStateClass}`}
                            title={`Kurs ${item.courseIndex} · Adım ${item.stepInCourse} · ${gbId}: ${val}${
                              isManuallyEdited ? ' (ELLE DÜZENLENDİ)' : isSkipped ? ' (ATLAMA AKTİF)' : ''
                            }`}
                          >
                            <div className="inline-flex items-center justify-center gap-1 w-full">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={isEditingThis ? editingCell.text : String(val)}
                                onFocus={(e) => {
                                  setSelectedStepKey(item.rowKey);
                                  setSelectedCourse(item.courseIndex);
                                  preEditSnapshotRef.current = captureSnapshot();
                                  setEditingCell({ key: cellKey, text: String(val) });
                                  e.target.select();
                                }}
                                onChange={(e) => {
                                  handleLiveTableCellChange(item.rowKey, cellKey, gbId, e.target.value);
                                }}
                                onBlur={() => {
                                  const snap = preEditSnapshotRef.current;
                                  if (snap) {
                                    const changed =
                                      snap.isTableManualOverride !== isTableManualOverride ||
                                      snap.manualTableOverrides[cellKey] !== manualTableOverrides[cellKey] ||
                                      JSON.stringify(snap.lockedTableRows) !== JSON.stringify(lockedTableRows);
                                    if (changed) {
                                      pushUndoSnapshot(snap);
                                    }
                                    preEditSnapshotRef.current = null;
                                  }
                                  setEditingCell(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    (e.target as HTMLInputElement).blur();
                                  } else if (e.key === 'Escape') {
                                    const snap = preEditSnapshotRef.current;
                                    preEditSnapshotRef.current = null;
                                    if (snap) {
                                      applySnapshot(snap);
                                    } else {
                                      setEditingCell(null);
                                    }
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                aria-label={`Kurs ${item.courseIndex} Adım ${item.stepInCourse} ${gbId}`}
                                className={`w-12 sm:w-14 text-center font-mono text-xs sm:text-sm py-1 px-1 rounded transition-colors focus:outline-none tabular-nums ${
                                  isEditingThis
                                    ? 'bg-[#10151F] border border-[#98C1D9] text-white ring-1 ring-[#98C1D9]/40'
                                    : isManuallyEdited
                                    ? 'bg-[#3D5A80]/35 border border-[#98C1D9]/60 text-[#E0FBFC] hover:border-[#98C1D9]'
                                    : 'bg-transparent border border-transparent hover:bg-[#10151F]/70 hover:border-[#324056]'
                                }`}
                                style={
                                  !isEditingThis && !isManuallyEdited && !isSkipped && isCourseStart
                                    ? { color: gbColor }
                                    : undefined
                                }
                              />
                              {isSkipped && isCourseStart && (
                                <span className="text-[9px] px-1 rounded font-sans font-bold bg-[#EE6C4D] text-white shrink-0">
                                  ATLA
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Footer Info Note */}
          <div className="px-3.5 py-2 border-t text-[11px] flex flex-wrap items-center justify-between gap-2 bg-[#1D2432] border-[#324056] text-[#A7B7CC]">
            <div className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 text-[#98C1D9]" />
              <span>
                Her kurs numarası altında 4 makine adımı listelenir. Desen verisi korunur.
              </span>
            </div>
            <span className="font-mono font-semibold text-[#E0FBFC]">
              1 Kurs = 4 Adım
            </span>
          </div>
        </section>

        {/* Right Column: Manual Kumaş Sıklığı (May) + Auto/Manual Rack Tansiyon Tablosu */}
        <div className="xl:col-span-5 space-y-3.5">
          {/* Kumaş Sıklığı (May) Card */}
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-[#293241] border border-[#324056] rounded-lg text-[#98C1D9]">
                  <Gauge className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-xs sm:text-sm font-bold text-[#F1F5F9]">
                    Kumaş Sıklığı (May)
                  </h2>
                  <p className="text-[11px] text-[#A7B7CC]">
                    PNG dosya adına (Örn: 6,54M) ve rapor görseline eklenir.
                  </p>
                </div>
              </div>
              {mayDensity.trim() !== '' && (
                <span className="font-mono text-xs font-bold text-[#E0FBFC] tabular-nums">
                  {mayDensity.replace('.', ',')} May
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="may-density-input"
                className="text-xs font-medium text-[#A7B7CC] whitespace-nowrap"
              >
                May Değeri:
              </label>
              <input
                id="may-density-input"
                type="text"
                inputMode="decimal"
                value={mayDensity}
                onChange={(e) => handleMayChange(e.target.value)}
                placeholder="Örn: 6,54"
                className="flex-1 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 py-2 text-sm font-mono font-bold text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
              />
            </div>
          </section>

          {/* Rack Tansiyon Tablosu */}
          <section className="bg-[#10151F] border border-[#324056] rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#1D2432] border-b border-[#324056] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#98C1D9] shrink-0" />
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="text-xs sm:text-sm font-bold text-[#F1F5F9]">
                      Rack Tansiyon Tablosu
                    </h2>
                    {isRackManualOverride ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-950/90 border border-amber-700 text-amber-300">
                        <Lock className="w-2.5 h-2.5" />
                        Elle Girildi (Sabit)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#98C1D9]">
                        <Sparkles className="w-3 h-3" />
                        Otomatik
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#A7B7CC]">
                    Elle müdahale edilebilir; değişiklik desene yansımaz.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAddRackRow}
                  className="px-2.5 py-1 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Satır Ekle</span>
                </button>
                <button
                  type="button"
                  onClick={handleRecalculateRackFromSkips}
                  title="Atlamalara göre otomatik yeniden hesapla"
                  className="px-2.5 py-1 bg-[#293241] hover:bg-[#323E52] text-[#F1F5F9] border border-[#324056] rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3 text-[#98C1D9]" />
                  <span>Otomatik</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-center font-mono text-xs border-collapse tabular-nums">
                <thead className="bg-[#151B26] text-[#F1F5F9] border-b border-[#324056]">
                  <tr>
                    <th className="py-2 px-2 w-12 border-r border-[#253042] font-bold text-[11px] text-[#A7B7CC]">
                      Sayı
                    </th>
                    <th className="py-2 px-2 w-24 border-r border-[#253042] font-bold text-[11px] text-[#98C1D9]">
                      Kurs No
                    </th>
                    {displayBars.map((gbId) => {
                      const gbColor = pattern.guideBars[gbId]?.color || '#3D5A80';
                      return (
                        <th
                          key={gbId}
                          className="py-2 px-2 border-r border-[#253042] font-bold text-xs min-w-[78px]"
                          style={{
                            color: gbColor,
                            borderBottom: `2px solid ${gbColor}`,
                          }}
                        >
                          {gbId}
                        </th>
                      );
                    })}
                    <th className="py-2 px-1.5 w-9 text-[11px] text-[#A7B7CC]">Sil</th>
                  </tr>
                </thead>
                <tbody>
                  {rackTensionRows.map((rRow, rIdx) => {
                    const isEven = rIdx % 2 === 1;
                    return (
                      <tr
                        key={rRow.id}
                        className={`${
                          isEven ? 'bg-[#151B26]' : 'bg-[#10151F]'
                        } border-b border-[#253042]`}
                      >
                        <td className="py-1.5 px-2 border-r border-[#253042] font-bold text-[#98C1D9]">
                          {rIdx}
                        </td>

                        <td className="p-1 border-r border-[#253042]">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={rRow.courseCount}
                            onChange={(e) => handleRackCourseChange(rIdx, e.target.value)}
                            placeholder="29"
                            className="w-full bg-[#1D2432] border border-[#324056] focus:border-[#98C1D9] rounded px-1.5 py-1 text-center text-xs font-mono font-bold text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                          />
                        </td>

                        {displayBars.map((gbId) => {
                          const cellVal = rRow.values[gbId] ?? '';
                          const numVal = parseFloat(cellVal);
                          const isSkipTension = !isNaN(numVal) && numVal > 0 && numVal <= 5000;
                          return (
                            <td key={gbId} className="p-1 border-r border-[#253042]">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={cellVal}
                                onChange={(e) =>
                                  handleRackBarValueChange(rIdx, gbId, e.target.value)
                                }
                                placeholder="17500"
                                className={`w-full rounded px-1.5 py-1 text-center text-xs font-mono font-bold placeholder:text-[#7C90AA] focus:outline-none border ${
                                  isSkipTension
                                    ? 'bg-amber-950/50 border-amber-600/80 text-amber-300 focus:border-amber-400'
                                    : 'bg-[#1D2432] border-[#324056] text-emerald-300 focus:border-[#98C1D9]'
                                }`}
                              />
                            </td>
                          );
                        })}

                        <td className="p-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteRackRow(rIdx)}
                            title="Satırı Sil"
                            className="p-1 text-[#7C90AA] hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 mx-auto" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-3.5 py-2 bg-[#1D2432] border-t border-[#324056] text-[11px] text-[#A7B7CC] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                <span>
                  Normal: <strong className="text-emerald-300">17500</strong> · Atlama:{' '}
                  <strong className="text-amber-300">3000</strong>
                </span>
              </div>
              <span className="text-[11px] text-[#7C90AA]">
                Desen değiştirilmeden hesaplanır
              </span>
            </div>

            {/* Rack Tansiyon Altı Not Alanı (PNG / PDF Raporunda Görünür) */}
            <div className="p-3.5 bg-[#151B26] border-t border-[#324056] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="rack-note-input"
                  className="text-xs font-semibold text-[#E0FBFC] flex items-center gap-1.5"
                >
                  <StickyNote className="w-3.5 h-3.5 text-[#EE6C4D] shrink-0" />
                  <span>Operatör &amp; Rapor Notu (PNG / PDF)</span>
                </label>
                {rackNote.trim() !== '' && (
                  <button
                    type="button"
                    onClick={() => handleRackNoteChange('')}
                    className="text-[11px] text-[#A7B7CC] hover:text-rose-300 cursor-pointer"
                  >
                    Temizle
                  </button>
                )}
              </div>
              <textarea
                id="rack-note-input"
                rows={3}
                value={rackNote}
                onChange={(e) => handleRackNoteChange(e.target.value)}
                placeholder="Makine operatörü, iplik gerginliği, kalite veya numune notu ekleyin (PNG ve PDF çıktılarına otomatik eklenir)..."
                className="w-full bg-[#10151F] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none resize-y"
              />
            </div>
          </section>
        </div>
      </div>
      </div>
    </CadWorkspaceLayout>
  );
};
