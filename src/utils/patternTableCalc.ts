import {
  GuideBarId,
  PatternData,
  PatternTableExtrasData,
  RackTensionRow,
  StitchLoopMode,
} from '../types';

export type { StitchLoopMode };
export type SkipBehaviorMode = 'front_skip' | 'back_skip' | 'full_skip';
export type DescendingStartMode = 'smooth_chain' | 'low_first' | 'high_first';

export const ALL_STITCH_LOOP_MODES: StitchLoopMode[] = [
  'closed_lap',
  'open_lap',
  'pillar',
  'tricot',
  'cord',
  'atlas',
  'double_bed',
  'front_bed',
  'back_bed',
  'inlay',
  'terry_pile',
];

export const ALL_GB_IDS: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];

export const DEFAULT_HRD6_MODES: Record<GuideBarId, StitchLoopMode> = {
  GB1: 'double_bed',
  GB2: 'front_bed',
  GB3: 'double_bed',
  GB4: 'double_bed',
  GB5: 'back_bed',
  GB6: 'double_bed',
};

export const ALL_DOUBLE_MODES: Record<GuideBarId, StitchLoopMode> = {
  GB1: 'double_bed',
  GB2: 'double_bed',
  GB3: 'double_bed',
  GB4: 'double_bed',
  GB5: 'double_bed',
  GB6: 'double_bed',
};

export const DEFAULT_DESCENDING_MODES: Record<GuideBarId, DescendingStartMode> = {
  GB1: 'smooth_chain',
  GB2: 'smooth_chain',
  GB3: 'smooth_chain',
  GB4: 'smooth_chain',
  GB5: 'smooth_chain',
  GB6: 'smooth_chain',
};

export const DEFAULT_SKIP_BEHAVIORS: Record<GuideBarId, SkipBehaviorMode> = {
  GB1: 'front_skip',
  GB2: 'front_skip',
  GB3: 'front_skip',
  GB4: 'front_skip',
  GB5: 'front_skip',
  GB6: 'front_skip',
};

export interface ComputedStepRow {
  rowKey: string;
  courseIndex: number;
  sourceCourseIndex?: number;
  stepInCourse: 1 | 2 | 3 | 4;
  globalStepIndex: number;
  values: Record<GuideBarId, number>;
  sourceValues: Record<GuideBarId, number>;
  skippedBars: Partial<Record<GuideBarId, boolean>>;
  isInserted?: boolean;
  customLabel?: string;
}

export interface CustomTableStepRow {
  id: string;
  label?: string;
  values: Record<GuideBarId, number>;
  skippedBars?: Partial<Record<GuideBarId, boolean>>;
}

export interface TableCalcSettings {
  barModes: Record<GuideBarId, StitchLoopMode>;
  skipBehaviors: Record<GuideBarId, SkipBehaviorMode>;
  skipBehavior?: SkipBehaviorMode;
  loopWidth: number;
  descendingStartModes: Record<GuideBarId, DescendingStartMode>;
  descendingStartMode?: DescendingStartMode;
}

function normalizeDescendingMode(val: unknown, fallback: DescendingStartMode): DescendingStartMode {
  if (val === 'smooth_chain' || val === 'low_first' || val === 'high_first') {
    return val;
  }
  return fallback;
}

function normalizeSkipBehavior(val: unknown, fallback: SkipBehaviorMode): SkipBehaviorMode {
  if (val === 'front_skip' || val === 'back_skip' || val === 'full_skip') {
    return val;
  }
  return fallback;
}

const STITCH_MODE_SET = new Set<string>(ALL_STITCH_LOOP_MODES);

function normalizeStitchLoopMode(val: unknown, fallback: StitchLoopMode): StitchLoopMode {
  if (typeof val === 'string' && STITCH_MODE_SET.has(val)) {
    return val as StitchLoopMode;
  }
  return fallback;
}

function sanitizeTableSettings(
  input?: Partial<TableCalcSettings> | null,
  fallback?: TableCalcSettings
): TableCalcSettings {
  const base = fallback ?? createDefaultTableSettings();
  if (!input) {
    return {
      barModes: { ...base.barModes },
      skipBehaviors: { ...base.skipBehaviors },
      skipBehavior: base.skipBehavior ?? base.skipBehaviors.GB1,
      loopWidth: base.loopWidth,
      descendingStartModes: { ...base.descendingStartModes },
      descendingStartMode: base.descendingStartMode ?? base.descendingStartModes.GB1,
    };
  }

  const barModes = { ...base.barModes };
  if (input.barModes) {
    ALL_GB_IDS.forEach((gbId) => {
      if (input.barModes && gbId in input.barModes) {
        barModes[gbId] = normalizeStitchLoopMode(input.barModes[gbId], base.barModes[gbId]);
      }
    });
  }

  const skipBehaviors = { ...base.skipBehaviors };
  if (input.skipBehaviors) {
    ALL_GB_IDS.forEach((gbId) => {
      if (input.skipBehaviors && gbId in input.skipBehaviors) {
        skipBehaviors[gbId] = normalizeSkipBehavior(
          input.skipBehaviors[gbId],
          base.skipBehaviors[gbId]
        );
      }
    });
  } else if (input.skipBehavior) {
    const m = normalizeSkipBehavior(input.skipBehavior, base.skipBehaviors.GB1);
    ALL_GB_IDS.forEach((gbId) => {
      skipBehaviors[gbId] = m;
    });
  }

  const descendingStartModes = { ...base.descendingStartModes };
  if (input.descendingStartModes) {
    ALL_GB_IDS.forEach((gbId) => {
      if (input.descendingStartModes && gbId in input.descendingStartModes) {
        descendingStartModes[gbId] = normalizeDescendingMode(
          input.descendingStartModes[gbId],
          base.descendingStartModes[gbId]
        );
      }
    });
  } else if (input.descendingStartMode) {
    const m = normalizeDescendingMode(input.descendingStartMode, base.descendingStartModes.GB1);
    ALL_GB_IDS.forEach((gbId) => {
      descendingStartModes[gbId] = m;
    });
  }

  const loopWidth =
    typeof input.loopWidth === 'number' && Number.isFinite(input.loopWidth) && input.loopWidth >= 1
      ? Math.max(1, Math.min(4, Math.round(input.loopWidth)))
      : base.loopWidth;

  return {
    barModes,
    skipBehaviors,
    skipBehavior: skipBehaviors.GB1,
    loopWidth,
    descendingStartModes,
    descendingStartMode: descendingStartModes.GB1,
  };
}

let inMemoryTableSettings: TableCalcSettings | null = null;

function createDefaultTableSettings(): TableCalcSettings {
  return {
    barModes: { ...DEFAULT_HRD6_MODES },
    skipBehaviors: { ...DEFAULT_SKIP_BEHAVIORS },
    skipBehavior: 'front_skip',
    loopWidth: 1,
    descendingStartModes: { ...DEFAULT_DESCENDING_MODES },
    descendingStartMode: 'smooth_chain',
  };
}

export function loadSavedTableSettings(): TableCalcSettings {
  if (inMemoryTableSettings) {
    return sanitizeTableSettings(inMemoryTableSettings);
  }
  return createDefaultTableSettings();
}

export function saveTableSettings(settings: TableCalcSettings): void {
  inMemoryTableSettings = sanitizeTableSettings(settings);
}

/**
 * Resolves the authoritative 4-step table settings for a pattern:
 * Priority: explicit override > pattern.tableExtras.settings > cached extras settings > saved session settings > HRD6 defaults.
 */
export function resolvePatternTableSettings(
  pattern?: PatternData | null,
  override?: Partial<TableCalcSettings> | null
): TableCalcSettings {
  const savedBase = loadSavedTableSettings();
  const cachedSettings = pattern?.id ? inMemoryPatternTableExtras.get(pattern.id)?.settings : undefined;
  const patternSettings = pattern?.tableExtras?.settings;
  const effectiveSource = patternSettings ?? cachedSettings;
  const resolved = effectiveSource
    ? sanitizeTableSettings(effectiveSource, createDefaultTableSettings())
    : savedBase;
  return override ? sanitizeTableSettings(override, resolved) : resolved;
}

function formatFourStepsForCourse(
  n: number,
  a: number,
  b: number,
  isSkipped: boolean,
  mode: StitchLoopMode,
  skipBehavior: SkipBehaviorMode
): [number, number, number, number] {
  if (isSkipped) {
    if (skipBehavior === 'full_skip') return [n, n, n, n];
    if (skipBehavior === 'front_skip') return mode === 'front_bed' ? [a, a, a, a] : [a, a, a, b];
    return mode === 'back_bed' ? [a, a, a, a] : [a, b, b, b];
  }
  if (mode === 'front_bed') return [a, b, b, b];
  if (mode === 'back_bed') return [a, a, a, b];
  return [a, b, a, b];
}

function applySkipToWarpSteps(
  n: number,
  steps: [number, number, number, number],
  isSkipped: boolean,
  skipBehavior: SkipBehaviorMode
): [number, number, number, number] {
  if (!isSkipped) return steps;
  if (skipBehavior === 'full_skip') return [n, n, n, n];
  if (skipBehavior === 'front_skip') return [steps[0], steps[0], steps[2], steps[3]];
  return [steps[0], steps[1], steps[1], steps[1]];
}

/**
 * Computes 4 machine steps per course cyclically across ALL courses for a full guide bar series without mutating pattern data.
 * Steps per course: [Step 1: Front Start, Step 2: Overlap, Step 3: Back Return, Step 4: Underlap].
 * Preserves legacy `double_bed`, `front_bed`, `back_bed`, and `inlay` behavior identically while supporting
 * `closed_lap`, `open_lap`, `pillar`, `tricot`, `cord`, `atlas`, and `terry_pile`.
 */
export function computeGuideBarFourStepSeries(
  values: number[],
  skips: boolean[],
  mode: StitchLoopMode,
  loopWidth: number,
  skipBehavior: SkipBehaviorMode,
  descendingStartMode: DescendingStartMode = 'smooth_chain'
): Array<[number, number, number, number]> {
  const count = values.length;
  if (count === 0) return [];

  const w = Math.max(1, Math.round(loopWidth || 1));

  if (mode === 'inlay') {
    return values.map((v) => {
      const n = v ?? 0;
      return [n, n, n, n];
    });
  }

  // Extended professional warp-knitting stitch loop modes
  if (
    mode === 'closed_lap' ||
    mode === 'open_lap' ||
    mode === 'pillar' ||
    mode === 'tricot' ||
    mode === 'cord' ||
    mode === 'atlas' ||
    mode === 'terry_pile'
  ) {
    const isFlatSeries = values.every((v) => (v ?? 0) === (values[0] ?? 0));
    const atlasHalfSpan = Math.max(2, Math.min(4, Math.floor(count / 2) || 2));

    // Precompute effective needle sequence for flat-input structural modes (tricot / cord / atlas)
    const effectiveNeedles: number[] = values.map((v, i) => {
      const base = v ?? 0;
      if (!isFlatSeries) return base;
      if (mode === 'tricot') {
        return i % 2 === 0 ? base : base + w;
      }
      if (mode === 'cord') {
        return i % 2 === 0 ? base : base + 2 * w;
      }
      if (mode === 'atlas') {
        const cycleLen = atlasHalfSpan * 2;
        const pos = i % cycleLen;
        const offset = pos <= atlasHalfSpan ? pos : cycleLen - pos;
        return base + offset * w;
      }
      return base;
    });

    const result: Array<[number, number, number, number]> = new Array(count);

    for (let i = 0; i < count; i++) {
      const n = effectiveNeedles[i];
      const prevN = effectiveNeedles[(i - 1 + count) % count];
      const nextN = effectiveNeedles[(i + 1) % count];
      const isSkipped = Boolean(skips[i]);
      const flipHighFirst = descendingStartMode === 'high_first' && n < prevN;

      let steps: [number, number, number, number];

      if (mode === 'closed_lap') {
        // Overlap (s1 -> s2) and Underlap/Return (s3 -> s4) move in opposite directions:
        // Standard: [N, N+w, nextN+w, nextN] | High-first descent: [N+w, N, nextN, nextN+w]
        steps = flipHighFirst
          ? [n + w, n, nextN, nextN + w]
          : [n, n + w, nextN + w, nextN];
      } else if (mode === 'open_lap') {
        // Overlap (s1 -> s2) and Underlap/Return (s3 -> s4) move in the same direction:
        // Standard: [N, N+w, nextN, nextN+w] | High-first descent: [N+w, N, nextN+w, nextN]
        steps = flipHighFirst
          ? [n + w, n, nextN + w, nextN]
          : [n, n + w, nextN, nextN + w];
      } else if (mode === 'pillar') {
        // Vertical single-needle chain stitch without lateral drift: [N, N+w, N+w, N]
        steps = flipHighFirst ? [n + w, n, n, n + w] : [n, n + w, n + w, n];
      } else if (mode === 'tricot') {
        // 1-needle shift alternating Tricot (1-0 / 1-2): closed transition across 1 needle span
        const dir = nextN !== n ? Math.sign(nextN - n) : i % 2 === 0 ? 1 : -1;
        const targetN =
          !isFlatSeries && nextN !== n ? nextN : Math.max(0, n + dir * w);
        steps =
          flipHighFirst || (descendingStartMode === 'smooth_chain' && dir < 0 && n > prevN)
            ? [n + w, n, targetN, targetN + w]
            : [n, n + w, targetN + w, targetN];
      } else if (mode === 'cord') {
        // 2-needle underlap Cord stitch (1-0 / 2-3): 2*w lateral underlap span
        const dir = nextN !== n ? Math.sign(nextN - n) : i % 2 === 0 ? 1 : -1;
        const targetN =
          !isFlatSeries && Math.abs(nextN - n) >= 2 * w
            ? nextN
            : Math.max(0, n + dir * 2 * w);
        steps = flipHighFirst
          ? [n + w, n, targetN, targetN + w]
          : [n, n + w, targetN + w, targetN];
      } else if (mode === 'atlas') {
        // Multi-course progressive traverse: open laps along traverse, closed lap at reversal apex
        const dirIn = Math.sign(n - prevN);
        const dirOut = Math.sign(nextN - n);
        const isTurnaround = dirIn !== 0 && dirOut !== 0 && dirIn !== dirOut;
        if (isTurnaround) {
          // Closed turnaround stitch prevents pinhole at apex/valley reversal
          steps = dirIn > 0
            ? [n, n + w, nextN + w, nextN]
            : [n + w, n, nextN, nextN + w];
        } else if (dirOut < 0 || (dirOut === 0 && dirIn < 0)) {
          // Descending open-lap traverse
          steps = [n + w, n, nextN + w, nextN];
        } else {
          // Ascending open-lap traverse
          steps = [n, n + w, nextN, nextN + w];
        }
      } else {
        // terry_pile: High-swing pile loop over sinker (Step 3 peaks at high amplitude before returning)
        const pileSwing = Math.max(3, w * 2 + 1);
        const peakNeedle =
          flipHighFirst && n >= pileSwing ? n - pileSwing : n + pileSwing;
        steps = flipHighFirst
          ? [n + w, n, peakNeedle, nextN]
          : [n, n + w, peakNeedle, nextN];
      }

      result[i] = applySkipToWarpSteps(n, steps, isSkipped, skipBehavior);
    }

    return result;
  }

  if (descendingStartMode === 'smooth_chain') {
    const result: Array<[number, number, number, number]> = new Array(count);
    let prevN = values[0] ?? 0;
    let prevEnd = prevN;

    for (let i = 0; i < count; i++) {
      const n = values[i] ?? 0;
      const isSkipped = Boolean(skips[i]);
      const low = n;
      const high = n + loopWidth;

      let a: number;
      let b: number;

      if (i === 0) {
        // Course 1 always starts at base needle (low -> high, e.g. 3-4-3-4)
        a = low;
        b = high;
      } else if (n === prevN) {
        if (prevEnd >= high) {
          a = high;
          b = low;
        } else {
          a = low;
          b = high;
        }
      } else {
        const dLow = Math.abs(low - prevEnd);
        const dHigh = Math.abs(high - prevEnd);
        if (low === prevEnd && high !== prevEnd) {
          a = high;
          b = low;
        } else if (high === prevEnd && low !== prevEnd) {
          a = low;
          b = high;
        } else if (dHigh < dLow) {
          a = high;
          b = low;
        } else {
          a = low;
          b = high;
        }
      }

      const steps = formatFourStepsForCourse(n, a, b, isSkipped, mode, skipBehavior);
      result[i] = steps;
      prevN = n;
      prevEnd = steps[3];
    }

    return result;
  }

  const result: Array<[number, number, number, number]> = new Array(count);

  // Find first transition anchor across the entire cyclic repeat so Course 1 also respects wrap-around from the last course
  let anchorIdx = -1;
  if (count > 1) {
    for (let i = 0; i < count; i++) {
      const cur = values[i] ?? 0;
      const prev = values[(i - 1 + count) % count] ?? 0;
      if (cur !== prev) {
        anchorIdx = i;
        break;
      }
    }
  }

  const startIdx = anchorIdx >= 0 ? anchorIdx : 0;
  let prevN = values[(startIdx - 1 + count) % count] ?? 0;
  let prevEnd = prevN;

  for (let step = 0; step < count; step++) {
    const idx = (startIdx + step) % count;
    const n = values[idx] ?? 0;
    const isSkipped = Boolean(skips[idx]);

    const low = n;
    const high = n + loopWidth;

    let a: number;
    let b: number;

    if (count === 1 || (anchorIdx === -1 && step === 0)) {
      a = low;
      b = high;
    } else if (n > prevN) {
      a = low;
      b = high;
    } else if (n < prevN) {
      if (descendingStartMode === 'high_first') {
        a = high;
        b = low;
      } else {
        a = low;
        b = high;
      }
    } else {
      if (prevEnd >= high) {
        a = high;
        b = low;
      } else {
        a = low;
        b = high;
      }
    }

    const steps = formatFourStepsForCourse(n, a, b, isSkipped, mode, skipBehavior);
    result[idx] = steps;
    prevN = n;
    prevEnd = steps[3];
  }

  return result;
}

export function resolveDescendingModesMap(
  input?: Record<GuideBarId, DescendingStartMode> | DescendingStartMode
): Record<GuideBarId, DescendingStartMode> {
  if (!input) return { ...DEFAULT_DESCENDING_MODES };
  if (typeof input === 'string') {
    const m = normalizeDescendingMode(input, 'smooth_chain');
    return { GB1: m, GB2: m, GB3: m, GB4: m, GB5: m, GB6: m };
  }
  return { ...DEFAULT_DESCENDING_MODES, ...input };
}

export function resolveSkipBehaviorsMap(
  input?: Record<GuideBarId, SkipBehaviorMode> | SkipBehaviorMode
): Record<GuideBarId, SkipBehaviorMode> {
  if (!input) return { ...DEFAULT_SKIP_BEHAVIORS };
  if (typeof input === 'string') {
    const m = normalizeSkipBehavior(input, 'front_skip');
    return { GB1: m, GB2: m, GB3: m, GB4: m, GB5: m, GB6: m };
  }
  return { ...DEFAULT_SKIP_BEHAVIORS, ...input };
}

export function buildExpandedFourStepRows(
  rows: PatternData['rows'],
  barModes: Record<GuideBarId, StitchLoopMode>,
  loopWidth: number,
  skipBehaviorInput: Record<GuideBarId, SkipBehaviorMode> | SkipBehaviorMode = DEFAULT_SKIP_BEHAVIORS,
  descendingStartInput: Record<GuideBarId, DescendingStartMode> | DescendingStartMode = DEFAULT_DESCENDING_MODES
): ComputedStepRow[] {
  if (!rows || rows.length === 0) return [];

  const descModes = resolveDescendingModesMap(descendingStartInput);
  const skipModes = resolveSkipBehaviorsMap(skipBehaviorInput);

  const stepsByBar: Record<GuideBarId, Array<[number, number, number, number]>> = {
    GB1: computeGuideBarFourStepSeries(
      rows.map((r) => r.GB1 ?? 0),
      rows.map((r) => Boolean(r.skips?.GB1)),
      barModes.GB1,
      loopWidth,
      skipModes.GB1,
      descModes.GB1
    ),
    GB2: computeGuideBarFourStepSeries(
      rows.map((r) => r.GB2 ?? 0),
      rows.map((r) => Boolean(r.skips?.GB2)),
      barModes.GB2,
      loopWidth,
      skipModes.GB2,
      descModes.GB2
    ),
    GB3: computeGuideBarFourStepSeries(
      rows.map((r) => r.GB3 ?? 0),
      rows.map((r) => Boolean(r.skips?.GB3)),
      barModes.GB3,
      loopWidth,
      skipModes.GB3,
      descModes.GB3
    ),
    GB4: computeGuideBarFourStepSeries(
      rows.map((r) => r.GB4 ?? 0),
      rows.map((r) => Boolean(r.skips?.GB4)),
      barModes.GB4,
      loopWidth,
      skipModes.GB4,
      descModes.GB4
    ),
    GB5: computeGuideBarFourStepSeries(
      rows.map((r) => r.GB5 ?? 0),
      rows.map((r) => Boolean(r.skips?.GB5)),
      barModes.GB5,
      loopWidth,
      skipModes.GB5,
      descModes.GB5
    ),
    GB6: computeGuideBarFourStepSeries(
      rows.map((r) => r.GB6 ?? 0),
      rows.map((r) => Boolean(r.skips?.GB6)),
      barModes.GB6,
      loopWidth,
      skipModes.GB6,
      descModes.GB6
    ),
  };

  const result: ComputedStepRow[] = [];

  rows.forEach((row, rIdx) => {
    const sourceValues: Record<GuideBarId, number> = {
      GB1: row.GB1 ?? 0,
      GB2: row.GB2 ?? 0,
      GB3: row.GB3 ?? 0,
      GB4: row.GB4 ?? 0,
      GB5: row.GB5 ?? 0,
      GB6: row.GB6 ?? 0,
    };

    ([0, 1, 2, 3] as const).forEach((stepIdx) => {
      const stepInCourse = (stepIdx + 1) as 1 | 2 | 3 | 4;
      const courseIndex = row.courseIndex || rIdx + 1;
      result.push({
        rowKey: `${courseIndex}-${stepInCourse}`,
        courseIndex,
        stepInCourse,
        globalStepIndex: rIdx * 4 + stepIdx + 1,
        values: {
          GB1: stepsByBar.GB1[rIdx][stepIdx],
          GB2: stepsByBar.GB2[rIdx][stepIdx],
          GB3: stepsByBar.GB3[rIdx][stepIdx],
          GB4: stepsByBar.GB4[rIdx][stepIdx],
          GB5: stepsByBar.GB5[rIdx][stepIdx],
          GB6: stepsByBar.GB6[rIdx][stepIdx],
        },
        sourceValues,
        skippedBars: row.skips || {},
      });
    });
  });

  return result;
}

export interface PatternTableExtras {
  mayDensity: string;
  rackTensionRows: RackTensionRow[];
  isRackManualOverride: boolean;
  rackNote?: string;
  isTableManualOverride?: boolean;
  lockedTableRows?: ComputedStepRow[];
  manualTableOverrides?: Record<string, number>;
  tableSkipOverrides?: Record<string, boolean>;
  deletedStepKeys?: string[];
  insertedStepsAfter?: Record<string, CustomTableStepRow[]>;
  settings?: TableCalcSettings;
}

export function extractPatternTableExtrasData(
  extras: Partial<PatternTableExtras>
): PatternTableExtrasData {
  const cleanLockedRows = Array.isArray(extras.lockedTableRows)
    ? extras.lockedTableRows.map((item) => ({
        rowKey: item.rowKey,
        courseIndex: item.courseIndex,
        ...(item.sourceCourseIndex !== undefined
          ? { sourceCourseIndex: item.sourceCourseIndex }
          : {}),
        stepInCourse: item.stepInCourse,
        globalStepIndex: item.globalStepIndex,
        values: { ...item.values },
        sourceValues: { ...item.sourceValues },
        skippedBars: { ...(item.skippedBars || {}) },
        ...(item.isInserted ? { isInserted: true } : {}),
      }))
    : [];

  const cleanInserted: Record<string, CustomTableStepRow[]> = {};
  if (extras.insertedStepsAfter) {
    Object.entries(extras.insertedStepsAfter).forEach(([k, list]) => {
      if (Array.isArray(list) && list.length > 0) {
        cleanInserted[k] = list.map((c) => ({
          id: c.id,
          ...(c.label ? { label: c.label } : {}),
          values: { ...c.values },
          skippedBars: { ...(c.skippedBars || {}) },
        }));
      }
    });
  }

  const cleanSettings = extras.settings ? sanitizeTableSettings(extras.settings) : undefined;

  return {
    isTableManualOverride: Boolean(extras.isTableManualOverride),
    lockedTableRows: cleanLockedRows,
    manualTableOverrides: { ...(extras.manualTableOverrides || {}) },
    tableSkipOverrides: { ...(extras.tableSkipOverrides || {}) },
    deletedStepKeys: [...(extras.deletedStepKeys || [])],
    insertedStepsAfter: cleanInserted,
    ...(cleanSettings ? { settings: cleanSettings } : {}),
  };
}

export function applyTableSkipOverridesToRows(
  rows: PatternData['rows'],
  tableSkipOverrides?: Record<string, boolean>
): PatternData['rows'] {
  if (!rows || rows.length === 0) return rows;
  if (!tableSkipOverrides || Object.keys(tableSkipOverrides).length === 0) return rows;
  return rows.map((r, rIdx) => {
    const courseIndex = r.courseIndex || rIdx + 1;
    let nextSkips: Partial<Record<GuideBarId, boolean>> | null = null;
    ALL_GB_IDS.forEach((gbId) => {
      const k = `${courseIndex}-${gbId}`;
      if (k in tableSkipOverrides) {
        if (!nextSkips) nextSkips = { ...(r.skips || {}) };
        nextSkips[gbId] = Boolean(tableSkipOverrides[k]);
      }
    });
    return nextSkips ? { ...r, skips: nextSkips } : r;
  });
}

export function applyManualTableOverrides(
  expandedRows: ComputedStepRow[],
  overrides?: Record<string, number>
): ComputedStepRow[] {
  if (!overrides || Object.keys(overrides).length === 0) return expandedRows;
  return expandedRows.map((item) => {
    let nextValues: Record<GuideBarId, number> | null = null;
    ALL_GB_IDS.forEach((gbId) => {
      const primaryKey = `${item.rowKey}-${gbId}`;
      const legacyKey = `${item.courseIndex}-${item.stepInCourse}-${gbId}`;
      const val =
        typeof overrides[primaryKey] === 'number'
          ? overrides[primaryKey]
          : !item.isInserted && typeof overrides[legacyKey] === 'number'
          ? overrides[legacyKey]
          : undefined;
      if (typeof val === 'number' && !isNaN(val)) {
        if (!nextValues) nextValues = { ...item.values };
        nextValues[gbId] = val;
      }
    });
    return nextValues ? { ...item, values: nextValues } : item;
  });
}

export function buildFinalFourStepRows(
  rows: PatternData['rows'],
  settings: Pick<TableCalcSettings, 'barModes' | 'loopWidth'> & {
    skipBehavior?: SkipBehaviorMode;
    skipBehaviors?: Record<GuideBarId, SkipBehaviorMode>;
    descendingStartModes?: Record<GuideBarId, DescendingStartMode>;
    descendingStartMode?: DescendingStartMode;
  },
  extras?: Partial<PatternTableExtras>
): ComputedStepRow[] {
  if (extras?.isTableManualOverride && Array.isArray(extras.lockedTableRows)) {
    return extras.lockedTableRows.map((item, idx) => ({
      ...item,
      sourceCourseIndex: item.sourceCourseIndex ?? item.courseIndex,
      courseIndex: Math.floor(idx / 4) + 1,
      stepInCourse: ((idx % 4) + 1) as 1 | 2 | 3 | 4,
      globalStepIndex: idx + 1,
    }));
  }

  const effectiveRows = applyTableSkipOverridesToRows(rows, extras?.tableSkipOverrides);
  const baseExpanded = buildExpandedFourStepRows(
    effectiveRows,
    settings.barModes,
    settings.loopWidth,
    settings.skipBehaviors ?? settings.skipBehavior ?? DEFAULT_SKIP_BEHAVIORS,
    settings.descendingStartModes ?? settings.descendingStartMode ?? DEFAULT_DESCENDING_MODES
  );

  const deletedSet = new Set(extras?.deletedStepKeys || []);
  const insertedMap = extras?.insertedStepsAfter || {};
  const result: ComputedStepRow[] = [];
  const visitedAnchors = new Set<string>();

  const pushInsertedAfter = (anchorKey: string, refCourseIndex: number) => {
    if (visitedAnchors.has(anchorKey)) return;
    visitedAnchors.add(anchorKey);
    const list = insertedMap[anchorKey];
    if (!Array.isArray(list) || list.length === 0) return;

    list.forEach((custom) => {
      const vals: Record<GuideBarId, number> = {
        GB1: custom.values?.GB1 ?? 0,
        GB2: custom.values?.GB2 ?? 0,
        GB3: custom.values?.GB3 ?? 0,
        GB4: custom.values?.GB4 ?? 0,
        GB5: custom.values?.GB5 ?? 0,
        GB6: custom.values?.GB6 ?? 0,
      };
      result.push({
        rowKey: custom.id,
        courseIndex: refCourseIndex,
        sourceCourseIndex: refCourseIndex,
        stepInCourse: 1,
        globalStepIndex: result.length + 1,
        values: vals,
        sourceValues: { ...vals },
        skippedBars: { ...(custom.skippedBars || {}) },
        isInserted: true,
        customLabel: custom.label,
      });
      pushInsertedAfter(custom.id, refCourseIndex);
    });
  };

  pushInsertedAfter('__START__', 1);

  baseExpanded.forEach((item) => {
    if (!deletedSet.has(item.rowKey)) {
      result.push({
        ...item,
        sourceCourseIndex: item.courseIndex,
        globalStepIndex: result.length + 1,
      });
    }
    pushInsertedAfter(item.rowKey, item.courseIndex);
  });

  const withOverrides = applyManualTableOverrides(result, extras?.manualTableOverrides);
  return withOverrides.map((item, idx) => ({
    ...item,
    sourceCourseIndex: item.sourceCourseIndex ?? item.courseIndex,
    courseIndex: Math.floor(idx / 4) + 1,
    stepInCourse: ((idx % 4) + 1) as 1 | 2 | 3 | 4,
    globalStepIndex: idx + 1,
  }));
}

export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);
  paragraphs.forEach((para) => {
    const trimmed = para.trim();
    if (!trimmed) {
      if (lines.length > 0) lines.push('');
      return;
    }
    const words = trimmed.split(/\s+/);
    let currentLine = '';
    words.forEach((word) => {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) lines.push(currentLine);
        if (ctx.measureText(word).width <= maxWidth) {
          currentLine = word;
        } else {
          // Break overly long single token
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          currentLine = chunk;
        }
      }
    });
    if (currentLine) lines.push(currentLine);
  });
  return lines;
}

const TABLE_EXTRAS_STORAGE_PREFIX = 'warpknitt_table_extras_';

export function createDefaultRackTensionRows(count = 4): RackTensionRow[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `rack-row-${Date.now()}-${idx}`,
    courseCount: '',
    values: {},
  }));
}

/**
 * Generates Rack Tension Table rows automatically from consecutive course skip runs in `pattern.rows`.
 * Normal (non-skipped) courses default to `17500`; Atlama (skipped) courses default to `3000`.
 * Never mutates `pattern.rows`.
 */
export function generateAutoRackTensionRows(
  rows: PatternData['rows'],
  guideBars: PatternData['guideBars'],
  normalTension = '17500',
  skipTension = '3000'
): RackTensionRow[] {
  if (!rows || rows.length === 0) {
    return createDefaultRackTensionRows(1);
  }

  const activeBars = ALL_GB_IDS.filter((id) => guideBars?.[id]?.active);
  const trackBars = activeBars.length > 0 ? activeBars : ALL_GB_IDS;

  const segments: Array<{
    courseCount: number;
    skipsByBar: Partial<Record<GuideBarId, boolean>>;
  }> = [];

  const getSig = (row: PatternData['rows'][number]) =>
    trackBars.map((gbId) => (row.skips?.[gbId] ? '1' : '0')).join('|');

  let currentSig = getSig(rows[0]);
  let currentCount = 0;
  let currentSkips: Partial<Record<GuideBarId, boolean>> = {};
  trackBars.forEach((gbId) => {
    currentSkips[gbId] = Boolean(rows[0].skips?.[gbId]);
  });

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const sig = getSig(r);
    if (sig === currentSig) {
      currentCount++;
    } else {
      segments.push({ courseCount: currentCount, skipsByBar: currentSkips });
      currentSig = sig;
      currentCount = 1;
      currentSkips = {};
      trackBars.forEach((gbId) => {
        currentSkips[gbId] = Boolean(r.skips?.[gbId]);
      });
    }
  }
  segments.push({ courseCount: currentCount, skipsByBar: currentSkips });

  return segments.map((seg, idx) => {
    const values: Partial<Record<GuideBarId, string>> = {};
    ALL_GB_IDS.forEach((gbId) => {
      values[gbId] = seg.skipsByBar[gbId] ? skipTension : normalTension;
    });
    return {
      id: `auto-rack-${idx}-${seg.courseCount}`,
      courseCount: String(seg.courseCount),
      values,
    };
  });
}

const inMemoryPatternTableExtras = new Map<string, PatternTableExtras>();

export function loadPatternTableExtras(pattern: PatternData): PatternTableExtras {
  const autoRows = generateAutoRackTensionRows(pattern.rows, pattern.guideBars);
  const patternExtras = pattern.tableExtras;
  const cached = inMemoryPatternTableExtras.get(pattern.id);

  // Prefer live React `pattern.tableExtras` whenever present so undo/redo, imports, and table edits stay synchronized
  if (patternExtras) {
    const isPatternManual = Boolean(pattern.isRackManualOverride ?? cached?.isRackManualOverride);
    const resolvedRackRows =
      isPatternManual && Array.isArray(pattern.rackTensionRows) && pattern.rackTensionRows.length > 0
        ? pattern.rackTensionRows
        : isPatternManual && cached && Array.isArray(cached.rackTensionRows) && cached.rackTensionRows.length > 0
        ? cached.rackTensionRows
        : autoRows;

    return {
      mayDensity: pattern.mayDensity ?? cached?.mayDensity ?? '',
      isRackManualOverride: isPatternManual,
      rackTensionRows: resolvedRackRows,
      rackNote: pattern.rackNote ?? cached?.rackNote ?? '',
      isTableManualOverride: Boolean(patternExtras.isTableManualOverride),
      lockedTableRows: Array.isArray(patternExtras.lockedTableRows)
        ? patternExtras.lockedTableRows
        : [],
      manualTableOverrides: patternExtras.manualTableOverrides || {},
      tableSkipOverrides: patternExtras.tableSkipOverrides || {},
      deletedStepKeys: patternExtras.deletedStepKeys || [],
      insertedStepsAfter: patternExtras.insertedStepsAfter || {},
      ...(patternExtras.settings
        ? { settings: sanitizeTableSettings(patternExtras.settings) }
        : cached?.settings
        ? { settings: sanitizeTableSettings(cached.settings) }
        : {}),
    };
  }

  if (cached) {
    const isManual = Boolean(cached.isRackManualOverride);
    return {
      ...cached,
      rackTensionRows:
        isManual && Array.isArray(cached.rackTensionRows) && cached.rackTensionRows.length > 0
          ? cached.rackTensionRows
          : autoRows,
      ...(cached.settings ? { settings: sanitizeTableSettings(cached.settings) } : {}),
    };
  }

  const isPatternManual = Boolean(pattern.isRackManualOverride);
  return {
    mayDensity: pattern.mayDensity ?? '',
    isRackManualOverride: isPatternManual,
    rackTensionRows:
      isPatternManual && Array.isArray(pattern.rackTensionRows) && pattern.rackTensionRows.length > 0
        ? pattern.rackTensionRows
        : autoRows,
    rackNote: pattern.rackNote ?? '',
    isTableManualOverride: false,
    lockedTableRows: [],
    manualTableOverrides: {},
    tableSkipOverrides: {},
    deletedStepKeys: [],
    insertedStepsAfter: {},
  };
}

export function savePatternTableExtras(patternId: string, extras: PatternTableExtras): void {
  inMemoryPatternTableExtras.set(patternId, {
    ...extras,
    rackTensionRows: [...(extras.rackTensionRows || [])],
    lockedTableRows: [...(extras.lockedTableRows || [])],
    manualTableOverrides: { ...(extras.manualTableOverrides || {}) },
    tableSkipOverrides: { ...(extras.tableSkipOverrides || {}) },
    deletedStepKeys: [...(extras.deletedStepKeys || [])],
    insertedStepsAfter: { ...(extras.insertedStepsAfter || {}) },
    ...(extras.settings ? { settings: sanitizeTableSettings(extras.settings) } : {}),
  });
}

export interface PatternDifficultyResult {
  score: number;
  label: string;
  shortLabel: string;
  maxShogJump: number;
}

export function computePatternDifficulty(
  rows: PatternData['rows'],
  activeGbIds: GuideBarId[],
  rpm = 600
): PatternDifficultyResult {
  if (!rows || rows.length === 0 || activeGbIds.length === 0) {
    return {
      score: 0,
      label: 'Bilinmiyor',
      shortLabel: 'Bilinmiyor',
      maxShogJump: 0,
    };
  }

  let maxShogJump = 0;
  let totalShogJumps = 0;
  let jumpCount = 0;

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const r = rows[rIdx];
    const prevR = rows[rIdx === 0 ? rows.length - 1 : rIdx - 1];

    activeGbIds.forEach((id) => {
      const currentPos = r[id] || 0;
      const prevPos = prevR[id] || 0;
      const delta = Math.abs(currentPos - prevPos);
      if (delta > maxShogJump) maxShogJump = delta;
      totalShogJumps += delta;
      jumpCount++;
    });
  }

  const avgShogJump = jumpCount > 0 ? totalShogJumps / jumpCount : 0;

  let maxGbGap = 0;
  if (activeGbIds.length >= 2) {
    rows.forEach((r) => {
      for (let i = 0; i < activeGbIds.length - 1; i++) {
        const shift1 = r[activeGbIds[i]] || 0;
        const shift2 = r[activeGbIds[i + 1]] || 0;
        const gap = Math.abs(shift1 - shift2);
        if (gap > maxGbGap) maxGbGap = gap;
      }
    });
  }

  let score =
    maxShogJump * 5.5 +
    avgShogJump * 8 +
    activeGbIds.length * 4 +
    (rpm / 600) * 10 +
    maxGbGap * 2.5;

  score = Math.min(100, Math.max(10, Math.round(score)));

  if (score >= 75 || maxShogJump >= 8) {
    return {
      score,
      label: 'Aşırı Zor (Yüksek Risk)',
      shortLabel: 'Aşırı Zor',
      maxShogJump,
    };
  }
  if (score >= 50 || maxShogJump >= 5) {
    return {
      score,
      label: 'Yüksek (Hassas Ayar)',
      shortLabel: 'Yüksek',
      maxShogJump,
    };
  }
  if (score >= 30 || maxShogJump >= 3) {
    return {
      score,
      label: 'Orta Seviye',
      shortLabel: 'Orta',
      maxShogJump,
    };
  }
  return {
    score,
    label: 'Kolay (Düşük Risk)',
    shortLabel: 'Kolay',
    maxShogJump,
  };
}


