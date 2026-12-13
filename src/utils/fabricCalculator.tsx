import React, { useState, useRef, useEffect } from 'react';
import { GuideBarId, GuideBarConfig, PatternRow, MachineProfile, SafetyConfig } from '../types';
import { AlertTriangle, X } from 'lucide-react';

export interface GuideBarCalculationResult {
  gbId: GuideBarId;
  fabricWidthCm: number;
  fabricWidthInch: number;
  gaugeNumber: number;
  machineTotalNeedles: number; // Toplam makine iğnesi = round(En(cm) / 2.54 * Fayn)
  selvageNeedles: number; // Düşülen kenar / hareket payı
  needleLimit: number; // Etkin çalışma iğne limiti
  minNeedle: number; // Tarağın desendeki en düşük iğne konumu
  maxNeedle: number; // Tarağın desendeki en yüksek iğne konumu
  movementSpan: number; // Gerçek yanal hareket aralığı = maxNeedle - minNeedle
  threadingInCount: number; // Rapordaki dolu iğne sayısı
  threadingOutCount: number; // Rapordaki boş iğne sayısı
  threadingRepeat: number; // Taar / Rapor genişliği (Dolu + Boş = aktif iğne sayısı)
  patternRepeatNeedles: number; // Rapor iğne genişliği (= threadingRepeat)
  fillRatioPercent: number; // Doluluk oranı %
  repeatCount: number; // Makine eni boyunca rapor tekrar sayısı (küsuratlı)
  fullRepeats: number; // Tam tekrar sayısı
  remainingNeedles: number; // Artan iğne sayısı
  remainingFilledNeedles: number; // Artan iğnelerdeki dolu tel sayısı
  requiredYarnCount: number; // Kesin tel sayısı = Tam Tekrar * Dolu + Artan Dolu
  isExceedingLimit: boolean;
  isExceedingSafety: boolean;
  hasWarning: boolean;
  warningMessage?: string;
}

export type ThreadingDistributionStyle = 'balanced' | 'block';
export type ThreadingAdaptMode = 'grouped' | 'trim_ends';

export interface TargetYarnSuggestion {
  repeatWidth: number;
  filledCount: number;
  emptyCount: number;
  actualYarnCount: number;
  diff: number;
  absDiff: number;
  fillPercent: number;
  fullRepeats: number;
  remainingNeedles: number;
  yarnsPerBeamSection: number;
  threadingArray: boolean[];
  label: string;
  runSummary: string;
  changedNeedles: number;
  preservedPercent: number;
  isSameRepeat: boolean;
  isClosest: boolean;
}

export interface TargetYarnWidthSuggestion {
  label: string;
  fillPercent: number;
  fillRatioText: string;
  requiredWidthCm: number;
  requiredWidthInch: number;
  neededNeedles: number;
  isCurrentBar?: boolean;
}

export interface TargetYarnPlanResult {
  targetYarnCount: number;
  usableNeedles: number;
  machineTotalNeedles: number;
  gaugeNumber: number;
  fabricWidthCm: number;
  requiredFillPercent: number;
  isExceedingMachine: boolean;
  minSafeRepeatWidth: number;
  currentRepeatSuggestion: TargetYarnSuggestion | null;
  sameRepeatSuggestions: TargetYarnSuggestion[];
  suggestions: TargetYarnSuggestion[];
  widthSuggestions: TargetYarnWidthSuggestion[];
}

/**
 * Makine faynından sayısal E değerini ayrıştırır (Örn: "E22" -> 22, "E28" -> 28, default 22)
 */
export function parseMachineGauge(gaugeStr?: string): number {
  if (!gaugeStr) return 22;
  const match = gaugeStr.match(/\d+(\.\d+)?/);
  if (match) {
    const val = parseFloat(match[0]);
    if (!isNaN(val) && val > 0) return val;
  }
  return 22;
}

/**
 * Toplam makine iğnesini döndürür:
 * Makinede kesin totalNeedles tanımlıysa onu kullanır, yoksa round((En(cm) / 2.54) * Fayn) hesaplar.
 */
export function getMachineTotalNeedles(
  machine: MachineProfile | undefined,
  fabricWidthCm: number
): number {
  if (machine?.totalNeedles && Number.isFinite(machine.totalNeedles) && machine.totalNeedles > 0) {
    return Math.max(1, Math.round(machine.totalNeedles));
  }
  const fallbackWidthCm =
    machine?.workingWidthMm && machine.workingWidthMm > 0 ? machine.workingWidthMm / 10 : 410;
  const safeWidthCm = Math.max(1, fabricWidthCm || fallbackWidthCm);
  const gaugeNumber = parseMachineGauge(machine?.gauge);
  return Math.max(1, Math.round((safeWidthCm / 2.54) * gaugeNumber));
}

/**
 * Bir iğne dizilimini okunabilir taar blok özetine çevirir (Örn: "11D·37B (×2)", "2B·15D·3B", "Full").
 */
export function formatThreadingRuns(threadingArray: boolean[]): string {
  if (!threadingArray || threadingArray.length === 0) return 'Boş';
  const filledTotal = threadingArray.filter(Boolean).length;
  if (filledTotal === 0) return 'Boş';
  if (filledTotal === threadingArray.length) return 'Full';

  const runs: Array<{ val: boolean; len: number }> = [];
  for (const val of threadingArray) {
    const last = runs[runs.length - 1];
    if (last && last.val === val) {
      last.len++;
    } else {
      runs.push({ val, len: 1 });
    }
  }

  // Tam tekrar eden 2'li blok kalıbı kontrolü (örn. 11D·37B ×2)
  if (runs.length >= 4 && runs.length % 2 === 0) {
    const p0 = runs[0];
    const p1 = runs[1];
    let allSame = true;
    for (let i = 2; i < runs.length; i += 2) {
      if (runs[i].val !== p0.val || runs[i].len !== p0.len || runs[i + 1].val !== p1.val || runs[i + 1].len !== p1.len) {
        allSame = false;
        break;
      }
    }
    if (allSame) {
      const times = runs.length / 2;
      return `${p0.len}${p0.val ? 'D' : 'B'}·${p1.len}${p1.val ? 'D' : 'B'} (×${times})`;
    }
  }

  // Yaklaşık eşit gruplar (örn. 13D·6B ×4 + 13D·7B)
  if (runs.length > 4) {
    const filledRuns = runs.filter((r) => r.val).map((r) => r.len);
    const emptyRuns = runs.filter((r) => !r.val).map((r) => r.len);
    const minF = Math.min(...filledRuns);
    const maxF = Math.max(...filledRuns);
    const minE = Math.min(...emptyRuns);
    const maxE = Math.max(...emptyRuns);
    const fTxt = minF === maxF ? `${minF}D` : `${minF}-${maxF}D`;
    const eTxt = minE === maxE ? `${minE}B` : `${minE}-${maxE}B`;
    return `${fTxt}·${eTxt} (×${filledRuns.length})`;
  }

  return runs.map((r) => `${r.len}${r.val ? 'D' : 'B'}`).join('·');
}

/**
 * Verilen rapor genişliği ve dolu iğne sayısına göre 1/0 iğne dizilimi üretir.
 * - 'balanced': Büyük birleşik bloklar (10–15D hedefiyle) oluşturur; 1-0-1-0 parçalamaz.
 * - 'block': Baştan ve sondan kısarak tek birleşik blok oluşturur.
 */
export function generateTargetThreadingArray(
  repeatWidth: number,
  filledCount: number,
  style: ThreadingDistributionStyle = 'balanced'
): boolean[] {
  const safeWidth = Math.max(1, Math.round(repeatWidth));
  const safeFilled = Math.max(0, Math.min(safeWidth, Math.round(filledCount)));
  const emptyCount = safeWidth - safeFilled;

  if (safeFilled === 0) return Array.from({ length: safeWidth }, () => false);
  if (safeFilled === safeWidth) return Array.from({ length: safeWidth }, () => true);

  if (style === 'block' || safeFilled < 18 || emptyCount < 4) {
    // Tek birleşik blok — baştan ve sondan simetrik kırpılmış
    const trimStart = Math.floor(emptyCount / 2);
    return Array.from(
      { length: safeWidth },
      (_, i) => i >= trimStart && i < trimStart + safeFilled
    );
  }

  // Büyük birleşik bloklar (her blokta yaklaşık 10–15 dolu iğne hedeflenir)
  const targetBlockSize = 12;
  const maxGroupsByEmpty = Math.max(1, Math.floor(emptyCount / 3));
  const idealGroups = Math.max(1, Math.round(safeFilled / targetBlockSize));
  const numGroups = Math.max(1, Math.min(idealGroups, maxGroupsByEmpty, Math.floor(safeFilled / 8)));

  if (numGroups <= 1) {
    const trimStart = Math.floor(emptyCount / 2);
    return Array.from(
      { length: safeWidth },
      (_, i) => i >= trimStart && i < trimStart + safeFilled
    );
  }

  const arr: boolean[] = [];
  const baseF = Math.floor(safeFilled / numGroups);
  const remF = safeFilled % numGroups;
  const baseE = Math.floor(emptyCount / numGroups);
  const remE = emptyCount % numGroups;

  for (let g = 0; g < numGroups; g++) {
    const gF = baseF + (g < remF ? 1 : 0);
    const gE = baseE + (g < remE ? 1 : 0);
    for (let k = 0; k < gF; k++) arr.push(true);
    for (let k = 0; k < gE; k++) arr.push(false);
  }
  return arr;
}

/**
 * Mevcut iğne dizilimini (deseni) bozmadan, blokları baştan ve sondan kısarak / genişleterek
 * hedef dolu iğne sayısına uyarlar. Parçalı 1-0-1-0 dizilimi yerine büyük birleşik bloklar üretir.
 */
export function adaptThreadingPreservingPattern(
  existingThreading: boolean[] | undefined,
  repeatWidth: number,
  targetFilled: number,
  adaptMode: ThreadingAdaptMode = 'grouped'
): {
  threadingArray: boolean[];
  changedNeedles: number;
  preservedPercent: number;
} {
  const safeWidth = Math.max(1, Math.round(repeatWidth));
  const safeTarget = Math.max(0, Math.min(safeWidth, Math.round(targetFilled)));

  if (safeTarget === 0) {
    const zeros = Array.from({ length: safeWidth }, () => false);
    return { threadingArray: zeros, changedNeedles: 0, preservedPercent: 100 };
  }
  if (safeTarget === safeWidth) {
    const ones = Array.from({ length: safeWidth }, () => true);
    return { threadingArray: ones, changedNeedles: 0, preservedPercent: 100 };
  }

  const hasExisting = Array.isArray(existingThreading) && existingThreading.length > 0;
  const base: boolean[] = hasExisting
    ? Array.from({ length: safeWidth }, (_, i) =>
        typeof existingThreading![i] === 'boolean'
          ? existingThreading![i]
          : Boolean(existingThreading![i % existingThreading!.length])
      )
    : generateTargetThreadingArray(safeWidth, safeTarget, adaptMode === 'trim_ends' ? 'block' : 'balanced');

  const computeStats = (result: boolean[]) => {
    let changedNeedles = 0;
    for (let i = 0; i < safeWidth; i++) {
      if (result[i] !== base[i]) changedNeedles++;
    }
    const preservedPercent = Math.round(((safeWidth - changedNeedles) / safeWidth) * 100);
    return { threadingArray: result, changedNeedles, preservedPercent };
  };

  if (!hasExisting) {
    return computeStats(base);
  }

  // Mevcut dizilimdeki bitişik dolu blokları bul
  const filledRuns: Array<{ start: number; end: number }> = [];
  let inRun = false;
  let runStart = 0;
  for (let i = 0; i < safeWidth; i++) {
    if (base[i] && !inRun) {
      inRun = true;
      runStart = i;
    } else if (!base[i] && inRun) {
      filledRuns.push({ start: runStart, end: i - 1 });
      inRun = false;
    }
  }
  if (inRun) filledRuns.push({ start: runStart, end: safeWidth - 1 });

  const curFilled = base.filter(Boolean).length;
  const maxRunLen = filledRuns.reduce((m, r) => Math.max(m, r.end - r.start + 1), 0);

  // Eğer mevcut dizilim zaten hedef doluluktaysa hiç bozma
  if (curFilled === safeTarget) {
    return computeStats([...base]);
  }

  // Tek Blok (baştan/sondan kıs) modu VEYA mevcut dizilim Full / Boş / 1D-1B ise büyük birleşik bloklar oluştur
  if (adaptMode === 'trim_ends') {
    if (curFilled === safeWidth || curFilled === 0 || maxRunLen <= 1) {
      const singleBlock = generateTargetThreadingArray(safeWidth, safeTarget, 'block');
      return computeStats(singleBlock);
    }
  } else {
    if (curFilled === safeWidth || curFilled === 0 || maxRunLen <= 1) {
      const groupedBlocks = generateTargetThreadingArray(safeWidth, safeTarget, 'balanced');
      return computeStats(groupedBlocks);
    }
  }

  // Mevcut çok-iğneli bloklar var: Her bloğu BAŞTAN ve SONDAN kısarak veya genişleterek koru!
  const result = [...base];

  if (curFilled > safeTarget) {
    let toRemove = curFilled - safeTarget;
    // Blokları kopyala
    const runs = filledRuns.map((r) => ({ start: r.start, end: r.end, trimFromEndNext: true }));

    // Eğer tüm blokları koruduğumuzda blok başına < 3 iğneye düşecekse, önce baştaki/sondaki uç blokları eksilt
    const minDesiredRun = Math.min(3, maxRunLen);
    let activeLeft = 0;
    let activeRight = runs.length - 1;
    let dropRightNext = true;

    while (
      toRemove > 0 &&
      activeRight > activeLeft &&
      safeTarget < (activeRight - activeLeft + 1) * minDesiredRun
    ) {
      const dropIdx = dropRightNext ? activeRight : activeLeft;
      const run = runs[dropIdx];
      const runLen = run.end - run.start + 1;
      if (runLen <= toRemove) {
        for (let i = run.start; i <= run.end; i++) result[i] = false;
        toRemove -= runLen;
        run.start = run.end + 1; // boşaltıldı
        if (dropRightNext) activeRight--;
        else activeLeft++;
        dropRightNext = !dropRightNext;
      } else {
        break;
      }
    }

    // Kalan eksiltmeyi aktif blokların SONUNDAN ve BAŞINDAN dönüşümlü kırparak uygula
    let guard = 0;
    while (toRemove > 0 && guard < safeWidth * 4) {
      guard++;
      let progressed = false;
      for (let idx = activeLeft; idx <= activeRight && toRemove > 0; idx++) {
        const run = runs[idx];
        if (run.start > run.end) continue;
        if (run.trimFromEndNext) {
          result[run.end] = false;
          run.end--;
        } else {
          result[run.start] = false;
          run.start++;
        }
        run.trimFromEndNext = !run.trimFromEndNext;
        toRemove--;
        progressed = true;
      }
      if (!progressed) break;
    }
  } else {
    // Mevcut dolu blokları SONUNDAN ve BAŞINDAN dışa doğru genişlet
    let toAdd = safeTarget - curFilled;
    const runs = filledRuns.map((r) => ({ start: r.start, end: r.end, expandEndNext: true }));

    let guard = 0;
    while (toAdd > 0 && guard < safeWidth * 4) {
      guard++;
      let progressed = false;
      for (const run of runs) {
        if (toAdd <= 0) break;
        const tryEnd = () => {
          if (run.end + 1 < safeWidth && !result[run.end + 1]) {
            run.end++;
            result[run.end] = true;
            toAdd--;
            return true;
          }
          return false;
        };
        const tryStart = () => {
          if (run.start - 1 >= 0 && !result[run.start - 1]) {
            run.start--;
            result[run.start] = true;
            toAdd--;
            return true;
          }
          return false;
        };

        const did = run.expandEndNext ? tryEnd() || tryStart() : tryStart() || tryEnd();
        run.expandEndNext = !run.expandEndNext;
        if (did) progressed = true;
      }
      if (!progressed) {
        // Kalan boşluklara sondan/baştan ekle
        for (let i = 0; i < safeWidth && toAdd > 0; i++) {
          if (!result[i]) {
            result[i] = true;
            toAdd--;
          }
        }
        break;
      }
    }
  }

  return computeStats(result);
}

export interface DynamicCollisionReport {
  totalCollisions: number;
  collidingCourses: number;
  totalCourses: number;
  pairCollisions: Array<{ barA: GuideBarId; barB: GuideBarId; count: number }>;
  /** Hangi tarağın hangi taar indeksinin (0..R-1) herhangi bir kursta başka bir tarakla üst üste bindiği */
  taarIndexCollides: Partial<Record<GuideBarId, boolean[]>>;
}

export interface JointNonOverlappingPlanResult {
  threadings: Partial<Record<GuideBarId, boolean[]>>;
  achievedFills: Partial<Record<GuideBarId, number>>;
  requestedFilledPerBar: number;
  effectiveFilledPerBar: number;
  allHitTarget: boolean;
  wasAdjustedForOverlap: boolean;
  collisionReport: DynamicCollisionReport;
}

const normalizeMod = (val: number, mod: number): number => ((val % mod) + mod) % mod;

/**
 * İki tarak (barA, barB) arasında tüm kurslar boyunca oluşan bağıl kayma (shogging) farklarını
 * mod repeatWidth cinsinden döner.
 *
 * barA tarağında gA taar indeksindeki bir iplik, barB tarağında gB = (gA + d) mod R
 * konumundaki bir iplikle en az bir kursta aynı iğneye düşer (veya ardışık kursta çaprazlar).
 */
export function getRelativeShiftOffsets(
  barA: GuideBarId,
  barB: GuideBarId,
  rows: PatternRow[],
  repeatWidth: number,
  extraMargin: number = 0
): number[] {
  const R = Math.max(1, Math.round(repeatWidth));
  const margin = Math.max(0, Math.min(4, Math.round(extraMargin)));
  const offsetSet = new Set<number>();

  const addWithMargin = (diff: number) => {
    for (let m = -margin; m <= margin; m++) {
      offsetSet.add(normalizeMod(diff + m, R));
    }
  };

  if (!rows || rows.length === 0) {
    addWithMargin(0);
    return Array.from(offsetSet);
  }

  let prevDiff: number | null = null;
  for (let c = 0; c < rows.length; c++) {
    const row = rows[c];
    const diff = Math.round((row[barA] ?? 0) - (row[barB] ?? 0));
    addWithMargin(diff);

    // Zıt yönlü küçük atlamalarda (örn. A +1, B -1 => Δ=2) iki ipliğin ardışık kurs arasında X çaprazı yapmasını engelle
    if (prevDiff !== null) {
      const step = diff - prevDiff;
      const absStep = Math.abs(step);
      if (absStep > 1 && absStep <= 4) {
        const dir = step > 0 ? 1 : -1;
        for (let k: number = prevDiff + dir; k !== diff; k += dir) {
          addWithMargin(k);
        }
      }
    }
    prevDiff = diff;
  }

  return Array.from(offsetSet);
}

/**
 * Verilen tarak taar dizilimlerinin tüm kurslar (rows) boyunca aynı iğneye üst üste binip binmediğini ölçer.
 */
export function evaluateDynamicBarCollisions(
  barThreadings: Array<{ id: GuideBarId; threadingArray: boolean[] }>,
  rows: PatternRow[],
  repeatWidth: number
): DynamicCollisionReport {
  const R = Math.max(1, Math.round(repeatWidth));
  const totalCourses = rows ? rows.length : 0;
  const taarIndexCollides: Partial<Record<GuideBarId, boolean[]>> = {};
  const normalizedBars = barThreadings.map((b) => {
    const arr = Array.from({ length: R }, (_, i) => Boolean(b.threadingArray[i % Math.max(1, b.threadingArray.length)]));
    taarIndexCollides[b.id] = new Array<boolean>(R).fill(false);
    return { id: b.id, arr };
  });

  if (normalizedBars.length < 2) {
    return {
      totalCollisions: 0,
      collidingCourses: 0,
      totalCourses,
      pairCollisions: [],
      taarIndexCollides,
    };
  }

  const pairCounts = new Map<string, { barA: GuideBarId; barB: GuideBarId; count: number }>();
  const collidingCourseSet = new Set<number>();
  let totalCollisions = 0;

  const evalCourseCount = Math.max(1, totalCourses);
  for (let c = 0; c < evalCourseCount; c++) {
    const row = rows && rows.length > 0 ? rows[c] : undefined;

    for (let i = 0; i < normalizedBars.length; i++) {
      const barA = normalizedBars[i];
      const shiftA = row ? Math.round(row[barA.id] ?? 0) : 0;

      for (let j = i + 1; j < normalizedBars.length; j++) {
        const barB = normalizedBars[j];
        const shiftB = row ? Math.round(row[barB.id] ?? 0) : 0;
        const diff = normalizeMod(shiftA - shiftB, R);

        for (let gA = 0; gA < R; gA++) {
          if (!barA.arr[gA]) continue;
          const gB = (gA + diff) % R;
          if (!barB.arr[gB]) continue;

          totalCollisions++;
          collidingCourseSet.add(c);
          taarIndexCollides[barA.id]![gA] = true;
          taarIndexCollides[barB.id]![gB] = true;

          const key = `${barA.id}:${barB.id}`;
          const existing = pairCounts.get(key);
          if (existing) {
            existing.count++;
          } else {
            pairCounts.set(key, { barA: barA.id, barB: barB.id, count: 1 });
          }
        }
      }
    }
  }

  return {
    totalCollisions,
    collidingCourses: collidingCourseSet.size,
    totalCourses,
    pairCollisions: Array.from(pairCounts.values()),
    taarIndexCollides,
  };
}

const circularShiftArray = (arr: boolean[], shift: number): boolean[] => {
  const len = arr.length;
  if (len === 0) return [];
  const s = normalizeMod(shift, len);
  if (s === 0) return [...arr];
  const out = new Array<boolean>(len);
  for (let i = 0; i < len; i++) {
    out[(i + s) % len] = arr[i];
  }
  return out;
};

/**
 * Dairesel boşluk aralıklarını (contiguous free runs) bularak hedef sayıda iğneyi
 * tekil/büyük birleşik bloklar halinde serbest bölgelere yerleştirir (1D-1B parçalaması yapmaz).
 */
const fillContiguousFreeZones = (
  blocked: boolean[],
  targetFill: number
): { arr: boolean[]; placedCount: number } => {
  const R = blocked.length;
  const result = new Array<boolean>(R).fill(false);
  if (targetFill <= 0 || R === 0) return { arr: result, placedCount: 0 };

  const freeCount = blocked.filter((b) => !b).length;
  if (freeCount === 0) return { arr: result, placedCount: 0 };

  // Tüm taar serbestse tek blok olarak yerleştir
  if (freeCount === R) {
    const count = Math.min(R, targetFill);
    for (let i = 0; i < count; i++) result[i] = true;
    return { arr: result, placedCount: count };
  }

  // Dairesel olarak ilk bloklu indeksi bul ki başlangıç/bitiş birleşik boşlukları bölünmesin
  const firstBlocked = blocked.findIndex(Boolean);
  const runs: Array<{ startOffset: number; len: number }> = [];
  let inRun = false;
  let runStart = 0;

  for (let step = 0; step < R; step++) {
    const idx = (firstBlocked + step) % R;
    if (!blocked[idx] && !inRun) {
      inRun = true;
      runStart = step;
    } else if (blocked[idx] && inRun) {
      runs.push({ startOffset: runStart, len: step - runStart });
      inRun = false;
    }
  }
  if (inRun) {
    runs.push({ startOffset: runStart, len: R - runStart });
  }

  // En büyük boş bloktan başlayarak büyük birleşik bloklar yerleştir
  runs.sort((a, b) => b.len - a.len);

  const desired = Math.min(targetFill, freeCount);

  // Tek bir boş bölge tüm hedefi alabiliyorsa tam ortasına tek blok olarak yerleştir
  if (runs.length > 0 && runs[0].len >= desired) {
    const run = runs[0];
    const pad = Math.floor((run.len - desired) / 2);
    for (let k = 0; k < desired; k++) {
      const idx = (firstBlocked + run.startOffset + pad + k) % R;
      result[idx] = true;
    }
    return { arr: result, placedCount: desired };
  }

  // Aksi halde en büyük boş bölgelere orantılı ve her birinin ortasına bitişik yerleştir
  const allocations = runs.map(() => 0);
  let remaining = desired;
  const totalAvailable = runs.reduce((s, r) => s + r.len, 0);

  for (let i = 0; i < runs.length && remaining > 0; i++) {
    const share = Math.min(runs[i].len, Math.floor((runs[i].len / totalAvailable) * desired));
    allocations[i] = share;
    remaining -= share;
  }
  for (let i = 0; i < runs.length && remaining > 0; i++) {
    const spare = runs[i].len - allocations[i];
    if (spare > 0) {
      const add = Math.min(spare, remaining);
      allocations[i] += add;
      remaining -= add;
    }
  }

  let placedCount = 0;
  for (let i = 0; i < runs.length; i++) {
    const count = allocations[i];
    if (count <= 0) continue;
    const pad = Math.floor((runs[i].len - count) / 2);
    for (let k = 0; k < count; k++) {
      const idx = (firstBlocked + runs[i].startOffset + pad + k) % R;
      result[idx] = true;
      placedCount++;
    }
  }

  return { arr: result, placedCount };
};

/**
 * Seçili tüm taraklar için kurs bazlı atlamaları (shogging) hesaba katarak
 * alt kurslarda dahi üst üste binmeyen (0 çakışmalı) ortak taar dizilimi planlar.
 */
export function planJointNonOverlappingThreadings(params: {
  targetBarIds: GuideBarId[];
  fixedBarThreadings?: Array<{ id: GuideBarId; threadingArray: boolean[] }>;
  existingThreadings: Partial<Record<GuideBarId, boolean[] | undefined>>;
  rows: PatternRow[];
  repeatWidth: number;
  targetFilledCount: number;
  adaptMode: ThreadingAdaptMode;
  extraMargin?: number;
}): JointNonOverlappingPlanResult {
  const {
    targetBarIds,
    fixedBarThreadings = [],
    existingThreadings,
    rows,
    repeatWidth,
    targetFilledCount,
    adaptMode,
    extraMargin = 0,
  } = params;

  const R = Math.max(4, Math.round(repeatWidth));
  const safeTarget = Math.max(0, Math.min(R, Math.round(targetFilledCount)));
  const margin = Math.max(0, Math.min(2, Math.round(extraMargin)));

  // Çiftler arası bağıl kayma offsetlerini önbellekle
  const offsetCache = new Map<string, number[]>();
  const getCachedOffsets = (barA: GuideBarId, barB: GuideBarId): number[] => {
    const key = `${barA}->${barB}`;
    let cached = offsetCache.get(key);
    if (!cached) {
      cached = getRelativeShiftOffsets(barA, barB, rows, R, margin);
      offsetCache.set(key, cached);
    }
    return cached;
  };

  // Sabit (seçili olmayan kısmi desen) taraklarını normalize et
  const normalizedFixed = fixedBarThreadings
    .filter((f) => !targetBarIds.includes(f.id))
    .map((f) => ({
      id: f.id,
      arr: Array.from({ length: R }, (_, i) =>
        Boolean(f.threadingArray[i % Math.max(1, f.threadingArray.length)])
      ),
    }));

  const buildBlockedMask = (
    placed: Array<{ id: GuideBarId; arr: boolean[] }>,
    candidateBarId: GuideBarId
  ): boolean[] => {
    const blocked = new Array<boolean>(R).fill(false);
    for (const p of placed) {
      const offsets = getCachedOffsets(p.id, candidateBarId);
      for (let gP = 0; gP < R; gP++) {
        if (!p.arr[gP]) continue;
        for (let k = 0; k < offsets.length; k++) {
          blocked[(gP + offsets[k]) % R] = true;
        }
      }
    }
    return blocked;
  };

  // Serbest maske içinde bir dizilimin bloklu sınıra olan minimum dairesel mesafesi (simetri/ferahlık skoru)
  const computeMinClearance = (arr: boolean[], blocked: boolean[]): number => {
    let hasBlocked = false;
    for (let i = 0; i < R; i++) {
      if (blocked[i]) {
        hasBlocked = true;
        break;
      }
    }
    if (!hasBlocked) return R;

    let minDist = R;
    for (let i = 0; i < R; i++) {
      if (!arr[i]) continue;
      for (let d = 1; d < minDist; d++) {
        if (blocked[(i + d) % R] || blocked[(i - d + R) % R]) {
          minDist = d;
          break;
        }
      }
    }
    return minDist;
  };

  // Verilen perBarFill için tüm seçili tarakları 0 çakışmayla yerleştirmeyi dene
  const tryPlaceAllBars = (perBarFill: number) => {
    const preferredMap = new Map<GuideBarId, boolean[]>();
    for (const barId of targetBarIds) {
      preferredMap.set(
        barId,
        adaptThreadingPreservingPattern(
          existingThreadings[barId],
          R,
          perBarFill,
          adaptMode
        ).threadingArray
      );
    }

    // Hızlı yol: mevcut/tercih edilen dizilimler zaten margin dahil 0 çakışmalıysa hiç kaydırma
    const initialAll = [
      ...normalizedFixed,
      ...targetBarIds.map((id) => ({ id, arr: preferredMap.get(id)! })),
    ];
    let hasAnyInitialConflict = false;
    outerCheck: for (let i = 0; i < initialAll.length; i++) {
      for (let j = i + 1; j < initialAll.length; j++) {
        const offsets = getCachedOffsets(initialAll[i].id, initialAll[j].id);
        const arrA = initialAll[i].arr;
        const arrB = initialAll[j].arr;
        for (let gA = 0; gA < R; gA++) {
          if (!arrA[gA]) continue;
          for (let k = 0; k < offsets.length; k++) {
            if (arrB[(gA + offsets[k]) % R]) {
              hasAnyInitialConflict = true;
              break outerCheck;
            }
          }
        }
      }
    }

    if (!hasAnyInitialConflict) {
      const threadings: Partial<Record<GuideBarId, boolean[]>> = {};
      const achievedFills: Partial<Record<GuideBarId, number>> = {};
      for (const barId of targetBarIds) {
        const arr = preferredMap.get(barId)!;
        threadings[barId] = arr;
        achievedFills[barId] = arr.filter(Boolean).length;
      }
      return {
        threadings,
        achievedFills,
        exactFit: true,
        wasAdjusted: false,
      };
    }

    // Sıralı yerleştirme: her tarağı önceki tarakların tüm kurslardaki bloklu gölgesinden kaçır
    const placed: Array<{ id: GuideBarId; arr: boolean[] }> = [...normalizedFixed];
    const threadings: Partial<Record<GuideBarId, boolean[]>> = {};
    const achievedFills: Partial<Record<GuideBarId, number>> = {};
    let exactFit = true;

    for (let barIdx = 0; barIdx < targetBarIds.length; barIdx++) {
      const barId = targetBarIds[barIdx];
      const preferred = preferredMap.get(barId)!;
      const blocked = buildBlockedMask(placed, barId);
      const remainingAfter = targetBarIds.length - 1 - barIdx;

      // 1) Tercih edilen şeklin 0 çakışmalı dairesel kaydırmalarını tara
      let bestShift: number | null = null;
      let bestScore = -Infinity;

      for (let s = 0; s < R; s++) {
        let collides = false;
        for (let i = 0; i < R; i++) {
          if (preferred[i] && blocked[(i + s) % R]) {
            collides = true;
            break;
          }
        }
        if (collides) continue;

        const disp = Math.min(s, R - s);
        if (s === 0) {
          // Orijinal konum zaten 0 çakışmalıysa doğrudan koru
          bestShift = 0;
          break;
        }

        const shifted = circularShiftArray(preferred, s);
        const clearance = computeMinClearance(shifted, blocked);
        // Son taraksa boşluğa simetrik ortala; arkada bekleyen tarak varsa en az kayma ile sıkı yerleştir
        const score =
          remainingAfter === 0
            ? clearance * 100 - disp
            : -disp * 10 + Math.min(clearance, 2);

        if (score > bestScore) {
          bestScore = score;
          bestShift = s;
        }
      }

      let chosen: boolean[];
      if (bestShift !== null) {
        chosen = circularShiftArray(preferred, bestShift);
      } else {
        // 2) Saf kaydırma sığmıyorsa serbest bölgelere büyük birleşik bloklar olarak yerleştir
        const filled = fillContiguousFreeZones(blocked, perBarFill);
        chosen = filled.arr;
        if (filled.placedCount < perBarFill) {
          exactFit = false;
        }
      }

      placed.push({ id: barId, arr: chosen });
      threadings[barId] = chosen;
      achievedFills[barId] = chosen.filter(Boolean).length;
    }

    return {
      threadings,
      achievedFills,
      exactFit,
      wasAdjusted: true,
    };
  };

  // Önce istenen tam dolulukla dene
  let bestAttempt = tryPlaceAllBars(safeTarget);
  let effectiveFilledPerBar = safeTarget;

  // Eğer rapor darlığı + atlamalar nedeniyle tüm taraklar hedef dolulukta çakışmasız sığmadıysa,
  // tüm seçili taraklar arasında dengeli en yüksek çakışmasız doluluğu ikili arama ile bul
  if (!bestAttempt.exactFit && safeTarget > 1 && targetBarIds.length > 0) {
    let low = 1;
    let high = safeTarget - 1;
    let bestSafeCap = 0;
    let bestSafeAttempt: ReturnType<typeof tryPlaceAllBars> | null = null;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const candidate = tryPlaceAllBars(mid);
      if (candidate.exactFit) {
        bestSafeCap = mid;
        bestSafeAttempt = candidate;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (bestSafeAttempt && bestSafeCap > 0) {
      bestAttempt = bestSafeAttempt;
      effectiveFilledPerBar = bestSafeCap;
    } else {
      effectiveFilledPerBar = Math.min(
        ...targetBarIds.map((id) => bestAttempt.achievedFills[id] ?? 0)
      );
    }
  }

  const allBarsForReport: Array<{ id: GuideBarId; threadingArray: boolean[] }> = [
    ...normalizedFixed.map((f) => ({ id: f.id, threadingArray: f.arr })),
    ...targetBarIds.map((id) => ({ id, threadingArray: bestAttempt.threadings[id] || [] })),
  ];
  const collisionReport = evaluateDynamicBarCollisions(allBarsForReport, rows, R);

  return {
    threadings: bestAttempt.threadings,
    achievedFills: bestAttempt.achievedFills,
    requestedFilledPerBar: safeTarget,
    effectiveFilledPerBar,
    allHitTarget: bestAttempt.exactFit && effectiveFilledPerBar === safeTarget,
    wasAdjustedForOverlap: bestAttempt.wasAdjusted,
    collisionReport,
  };
}

/**
 * Verilen dizilim (threadingArray) ve etkin makine iğnesi için kesin tel sayısını hesaplar.
 */
export function countExactYarnsForThreading(
  threadingArray: boolean[],
  usableNeedles: number
): {
  fullRepeats: number;
  remainingNeedles: number;
  remainingFilled: number;
  exactYarnCount: number;
} {
  const repeatWidth = Math.max(1, threadingArray.length);
  const safeUsable = Math.max(0, Math.round(usableNeedles));
  const filledPerRepeat = threadingArray.filter(Boolean).length;
  const fullRepeats = Math.floor(safeUsable / repeatWidth);
  const remainingNeedles = safeUsable - fullRepeats * repeatWidth;
  let remainingFilled = 0;
  for (let i = 0; i < remainingNeedles; i++) {
    if (threadingArray[i]) remainingFilled++;
  }
  return {
    fullRepeats,
    remainingNeedles,
    remainingFilled,
    exactYarnCount: fullRepeats * filledPerRepeat + remainingFilled,
  };
}

/**
 * Bir tarak için Makine Eni, Toplam İğne, Aktif Taar Raporu, Tekrar ve Kesin Tel Sayısını hesaplar.
 *
 * Çözgülü örme (Warp Knitting) gerçek fizik formülü:
 * 1. Toplam Makine İğnesi = round((Kumaş Eni cm / 2.54) * Makine Faynı E)
 * 2. Etkin İğne = Toplam Makine İğnesi - Kenar Payı (- Opsiyonel Tarak Hareket Payı)
 * 3. Aktif Taar Raporu = Seçili Rapor İğne Sayısı (needleCols) içindeki Dolu / Boş dizilimi
 * 4. Tam Tekrar = floor(Etkin İğne / Rapor Genişliği), Artan İğne = Etkin İğne mod Rapor Genişliği
 * 5. Kesin Tel Sayısı = (Tam Tekrar * Rapordaki Dolu İğne) + Artan İğnelerdeki Dolu Sayısı
 */
export function calculateGuideBarMetrics(
  gbId: GuideBarId,
  gbConfig: GuideBarConfig,
  rows: PatternRow[],
  machine: MachineProfile,
  safety: SafetyConfig,
  fabricWidthCm: number
): GuideBarCalculationResult {
  const fallbackWidthCm =
    machine?.workingWidthMm && machine.workingWidthMm > 0
      ? machine.workingWidthMm / 10
      : 410;
  const safeWidthCm = Math.max(1, fabricWidthCm || fallbackWidthCm);
  const gaugeNumber = parseMachineGauge(machine?.gauge);

  // 1. Makine Toplam İğne Hesabı: Özel totalNeedles varsa onu kullan, yoksa En (cm) / 2.54 * Fayn (E)
  const fabricWidthInch = safeWidthCm / 2.54;
  const machineTotalNeedles = getMachineTotalNeedles(machine, safeWidthCm);

  // 2. Tarak Bazlı Gerçek Hareket Mesafesi: minNeedle -> maxNeedle
  let minNeedle = Infinity;
  let maxNeedle = 0;
  if (rows && rows.length > 0) {
    for (const r of rows) {
      const val = r[gbId] ?? 0;
      if (val < minNeedle) minNeedle = val;
      if (val > maxNeedle) maxNeedle = val;
    }
  }
  if (!Number.isFinite(minNeedle)) minNeedle = 0;
  const movementSpan = Math.max(0, maxNeedle - minNeedle);

  // Kenar / Hareket payı düşümü (varsayılan 0)
  const configuredSelvage = Math.max(0, Math.round(machine?.selvageNeedles || 0));
  const movementDeduction = machine?.deductMovementSpan ? movementSpan : 0;
  const selvageNeedles = configuredSelvage + movementDeduction;
  const needleLimit = Math.max(1, machineTotalNeedles - selvageNeedles);

  // 3. Aktif Rapor Genişliği (SimulationTab ile birebir uyumlu: maxAllowedNeedleNumber + 1)
  const activeCols =
    safety?.maxAllowedNeedleNumber !== undefined && safety.maxAllowedNeedleNumber >= 3
      ? Math.max(4, Math.min(300, Math.round(safety.maxAllowedNeedleNumber) + 1))
      : gbConfig?.threadingArray && gbConfig.threadingArray.length > 0
      ? gbConfig.threadingArray.length
      : 16;

  const rawArr = gbConfig?.threadingArray;
  const effectiveThreading: boolean[] = Array.from({ length: activeCols }, (_, i) => {
    if (Array.isArray(rawArr) && typeof rawArr[i] === 'boolean') {
      return rawArr[i];
    }
    if (Array.isArray(rawArr) && rawArr.length > 0) {
      return Boolean(rawArr[i % rawArr.length]);
    }
    return i % 2 === 0;
  });

  const threadingIn = effectiveThreading.filter(Boolean).length;
  const threadingOut = activeCols - threadingIn;
  const threadingRepeat = Math.max(1, activeCols);
  const fillRatioPercent = Math.round((threadingIn / threadingRepeat) * 1000) / 10;

  // 4. Tek Rapor Genişliği = Taar Raporu (hareket aralığı her tekrarın arasına eklenmez!)
  const patternRepeatNeedles = threadingRepeat;

  // 5. Kesin Tekrar ve Tel Hesabı
  const repeatCount = Math.round((needleLimit / patternRepeatNeedles) * 100) / 100;
  const { fullRepeats, remainingNeedles, remainingFilled, exactYarnCount } =
    countExactYarnsForThreading(effectiveThreading, needleLimit);

  const requiredYarnCount = exactYarnCount;

  // 6. Uyarı Kontrolleri
  const isExceedingLimit = patternRepeatNeedles > needleLimit;
  const isExceedingSafety =
    safety?.maxAllowedNeedleNumber !== undefined &&
    maxNeedle > safety.maxAllowedNeedleNumber;

  const hasWarning = isExceedingLimit || isExceedingSafety;
  let warningMessage: string | undefined;
  if (isExceedingLimit) {
    warningMessage = `Rapor genişliği (${patternRepeatNeedles}İ) makine etkin iğne limitini (${needleLimit}İ) aşıyor!`;
  } else if (isExceedingSafety) {
    warningMessage = `Tarak konumu (Maks ${maxNeedle}İ) makine rapor sınırını (${safety.maxAllowedNeedleNumber}İ) aşıyor!`;
  }

  return {
    gbId,
    fabricWidthCm: safeWidthCm,
    fabricWidthInch: Math.round(fabricWidthInch * 100) / 100,
    gaugeNumber,
    machineTotalNeedles,
    selvageNeedles,
    needleLimit,
    minNeedle,
    maxNeedle,
    movementSpan,
    threadingInCount: threadingIn,
    threadingOutCount: threadingOut,
    threadingRepeat,
    patternRepeatNeedles,
    fillRatioPercent,
    repeatCount,
    fullRepeats,
    remainingNeedles,
    remainingFilledNeedles: remainingFilled,
    requiredYarnCount,
    isExceedingLimit,
    isExceedingSafety,
    hasWarning,
    warningMessage,
  };
}

/**
 * Hedef tel sayısına (örn. 815 tel) göre mevcut deseni bozmadan en yakın çözümleri üretir
 * ve önerileri doluluk oranına (%) göre sıralar.
 */
export function planTargetYarnCount(params: {
  targetYarnCount: number;
  fabricWidthCm: number;
  gaugeStr?: string;
  selvageNeedles?: number;
  barMovementDeduction?: number;
  currentRepeatWidth: number;
  existingThreadingArray?: boolean[];
  minSafeRepeatWidth?: number;
  currentBarFillRatio?: number;
  maxRepeatWidth?: number;
  distributionStyle?: ThreadingDistributionStyle;
  adaptMode?: ThreadingAdaptMode;
  beamSections?: number;
  sortDirection?: 'asc' | 'desc';
  totalNeedlesOverride?: number;
}): TargetYarnPlanResult {
  const {
    targetYarnCount,
    fabricWidthCm,
    gaugeStr,
    selvageNeedles = 0,
    barMovementDeduction = 0,
    currentRepeatWidth,
    existingThreadingArray,
    minSafeRepeatWidth = 4,
    currentBarFillRatio,
    maxRepeatWidth = 96,
    adaptMode = 'grouped',
    beamSections = 4,
    sortDirection = 'asc',
    totalNeedlesOverride,
  } = params;

  const safeTarget = Math.max(1, Math.round(targetYarnCount || 1));
  const safeWidthCm = Math.max(1, fabricWidthCm || 410);
  const gaugeNumber = parseMachineGauge(gaugeStr);
  const machineTotalNeedles =
    totalNeedlesOverride && Number.isFinite(totalNeedlesOverride) && totalNeedlesOverride > 0
      ? Math.max(1, Math.round(totalNeedlesOverride))
      : Math.max(1, Math.round((safeWidthCm / 2.54) * gaugeNumber));
  const totalDeduction = Math.max(0, Math.round(selvageNeedles)) + Math.max(0, Math.round(barMovementDeduction));
  const usableNeedles = Math.max(1, machineTotalNeedles - totalDeduction);
  const safeBeams = Math.max(1, Math.round(beamSections || 4));
  const safeCurWidth = Math.max(4, Math.min(300, Math.round(currentRepeatWidth || 16)));
  const effectiveMinRepeat = Math.max(4, Math.min(safeCurWidth, Math.round(minSafeRepeatWidth || 4)));

  const requiredFillPercent = Math.round((safeTarget / usableNeedles) * 10000) / 100;
  const isExceedingMachine = safeTarget > usableNeedles;

  const buildSuggestion = (repeatWidth: number, filledCount: number): TargetYarnSuggestion => {
    const safeF = Math.max(0, Math.min(repeatWidth, filledCount));
    const adapted = adaptThreadingPreservingPattern(
      existingThreadingArray,
      repeatWidth,
      safeF,
      adaptMode
    );
    const counted = countExactYarnsForThreading(adapted.threadingArray, usableNeedles);
    const diff = counted.exactYarnCount - safeTarget;
    const runSummary = formatThreadingRuns(adapted.threadingArray);
    return {
      repeatWidth,
      filledCount: safeF,
      emptyCount: repeatWidth - safeF,
      actualYarnCount: counted.exactYarnCount,
      diff,
      absDiff: Math.abs(diff),
      fillPercent: Math.round((safeF / repeatWidth) * 1000) / 10,
      fullRepeats: counted.fullRepeats,
      remainingNeedles: counted.remainingNeedles,
      yarnsPerBeamSection: Math.round((counted.exactYarnCount / safeBeams) * 10) / 10,
      threadingArray: adapted.threadingArray,
      label: runSummary,
      runSummary,
      changedNeedles: adapted.changedNeedles,
      preservedPercent: adapted.preservedPercent,
      isSameRepeat: repeatWidth === safeCurWidth,
      isClosest: false,
    };
  };

  const sortByFillRatio = (list: TargetYarnSuggestion[]) => {
    const factor = sortDirection === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      if (a.fillPercent !== b.fillPercent) return (a.fillPercent - b.fillPercent) * factor;
      if (a.absDiff !== b.absDiff) return a.absDiff - b.absDiff;
      return a.repeatWidth - b.repeatWidth;
    });
  };

  // 1. MEVCUT RAPORU KORUYARAK (DESENİ BOZMADAN) EN YAKIN SEÇENEKLER
  const idealCurFill = Math.max(
    1,
    Math.min(safeCurWidth, Math.round((safeTarget / usableNeedles) * safeCurWidth))
  );
  const fMin = Math.max(1, idealCurFill - 3);
  const fMax = Math.min(safeCurWidth, idealCurFill + 3);
  const rawSameRepeat: TargetYarnSuggestion[] = [];
  for (let f = fMin; f <= fMax; f++) {
    rawSameRepeat.push(buildSuggestion(safeCurWidth, f));
  }

  let bestSameRepeat: TargetYarnSuggestion | null = null;
  for (const item of rawSameRepeat) {
    if (
      !bestSameRepeat ||
      item.absDiff < bestSameRepeat.absDiff ||
      (item.absDiff === bestSameRepeat.absDiff && item.preservedPercent > bestSameRepeat.preservedPercent)
    ) {
      bestSameRepeat = item;
    }
  }
  if (bestSameRepeat) bestSameRepeat.isClosest = true;

  const sameRepeatSuggestions = sortByFillRatio(rawSameRepeat);
  const currentRepeatSuggestion = bestSameRepeat;

  // 2. GÜVENLİ ALTERNATİF RAPOR GENİŞLİKLERİ (desendeki maksimum iğne hareketinin altına inmez)
  const safeMaxRepeat = Math.max(effectiveMinRepeat, Math.min(200, Math.round(maxRepeatWidth)));
  const allCandidates: TargetYarnSuggestion[] = [];

  for (let r = effectiveMinRepeat; r <= safeMaxRepeat; r++) {
    const exactFill = (safeTarget / usableNeedles) * r;
    const fLow = Math.max(1, Math.min(r, Math.floor(exactFill)));
    const fHigh = Math.max(1, Math.min(r, Math.ceil(exactFill)));

    const cLow = buildSuggestion(r, fLow);
    const cHigh = fHigh !== fLow ? buildSuggestion(r, fHigh) : null;
    const bestForR = cHigh && cHigh.absDiff < cLow.absDiff ? cHigh : cLow;
    allCandidates.push(bestForR);
  }

  // Önce en yakın ve mevcut deseni en çok koruyan ilk 8 benzersiz adayı seç
  allCandidates.sort((a, b) => {
    if (a.absDiff !== b.absDiff) return a.absDiff - b.absDiff;
    if (a.isSameRepeat !== b.isSameRepeat) return a.isSameRepeat ? -1 : 1;
    if (a.preservedPercent !== b.preservedPercent) return b.preservedPercent - a.preservedPercent;
    return a.repeatWidth - b.repeatWidth;
  });

  const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y));
  const seenSignatures = new Set<string>();
  const topCandidates: TargetYarnSuggestion[] = [];

  for (const cand of allCandidates) {
    const g = gcd(cand.filledCount, cand.repeatWidth);
    const ratioSig = `${cand.filledCount / g}/${cand.repeatWidth / g}`;
    const key = `${ratioSig}@${cand.actualYarnCount}`;
    if (seenSignatures.has(key)) continue;
    seenSignatures.add(key);
    topCandidates.push(cand);
    if (topCandidates.length >= 8) break;
  }

  if (topCandidates.length > 0) {
    topCandidates[0].isClosest = true;
  }

  // Nihai tabloyu DOLULUK ORANINA (%) göre sırala
  const suggestions = sortByFillRatio(topCandidates);

  // 3. ALTERNATİF: STANDART DİZİLİMLERLE TAM HEDEF TEL İÇİN GEREKEN ÇALIŞMA ENİ (cm)
  const widthPresets: Array<{ label: string; ratio: number; ratioText: string; isCurrentBar?: boolean }> = [];
  if (currentBarFillRatio && currentBarFillRatio > 0 && currentBarFillRatio <= 1) {
    widthPresets.push({
      label: 'Seçili Tarak (Mevcut Desen)',
      ratio: currentBarFillRatio,
      ratioText: `%${(currentBarFillRatio * 100).toFixed(1)}`,
      isCurrentBar: true,
    });
  }
  widthPresets.push(
    { label: '1 Dolu / 4 Boş', ratio: 0.2, ratioText: '%20.0' },
    { label: '1 Dolu / 3 Boş', ratio: 0.25, ratioText: '%25.0' },
    { label: '1 Dolu / 2 Boş', ratio: 1 / 3, ratioText: '%33.3' },
    { label: '1 Dolu / 1 Boş', ratio: 0.5, ratioText: '%50.0' },
    { label: 'Full (Tam Dolu)', ratio: 1, ratioText: '%100.0' }
  );

  const widthSuggestions: TargetYarnWidthSuggestion[] = widthPresets
    .map((preset) => {
      const neededNeedles = Math.round(safeTarget / preset.ratio) + totalDeduction;
      const requiredWidthInch = neededNeedles / gaugeNumber;
      const requiredWidthCm = requiredWidthInch * 2.54;
      return {
        label: preset.label,
        fillPercent: Math.round(preset.ratio * 1000) / 10,
        fillRatioText: preset.ratioText,
        requiredWidthCm: Math.round(requiredWidthCm * 10) / 10,
        requiredWidthInch: Math.round(requiredWidthInch * 10) / 10,
        neededNeedles,
        isCurrentBar: preset.isCurrentBar,
      };
    })
    .sort((a, b) =>
      sortDirection === 'desc' ? b.fillPercent - a.fillPercent : a.fillPercent - b.fillPercent
    );

  return {
    targetYarnCount: safeTarget,
    usableNeedles,
    machineTotalNeedles,
    gaugeNumber,
    fabricWidthCm: safeWidthCm,
    requiredFillPercent,
    isExceedingMachine,
    minSafeRepeatWidth: effectiveMinRepeat,
    currentRepeatSuggestion,
    sameRepeatSuggestions,
    suggestions,
    widthSuggestions,
  };
}

interface GuideBarCalcBadgeProps {
  metrics: GuideBarCalculationResult;
  compact?: boolean;
  barColor?: string;
  showRequiredYarn?: boolean;
  onClick?: () => void;
  isSelected?: boolean;
  mobileLongPressInfo?: boolean;
}

export const GuideBarCalcBadge: React.FC<GuideBarCalcBadgeProps> = ({
  metrics,
  compact = false,
  barColor,
  showRequiredYarn = true,
  onClick,
  isSelected = false,
  mobileLongPressInfo = false,
}) => {
  const [showTooltip, setShowTooltip] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const didLongPressRef = useRef<boolean>(false);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const openedAtRef = useRef<number>(0);

  const gbColor = barColor || '#6E9AC8';

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLongPressTimer();
  }, []);

  // Outside click listener for mobile & desktop to dismiss popover
  useEffect(() => {
    if (!showTooltip) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (Date.now() - openedAtRef.current < 320) return;
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowTooltip(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [showTooltip]);

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center"
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') {
          setShowTooltip(false);
        }
      }}
    >
      <button
        type="button"
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') return;
          if (!mobileLongPressInfo && !onClick) return;
          didLongPressRef.current = false;
          touchStartPosRef.current = { x: e.clientX, y: e.clientY };
          clearLongPressTimer();
          longPressTimerRef.current = window.setTimeout(() => {
            didLongPressRef.current = true;
            openedAtRef.current = Date.now();
            setShowTooltip(true);
            try {
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                navigator.vibrate(14);
              }
            } catch {}
          }, 450);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || !touchStartPosRef.current) return;
          const dx = Math.abs(e.clientX - touchStartPosRef.current.x);
          const dy = Math.abs(e.clientY - touchStartPosRef.current.y);
          if (dx > 10 || dy > 10) {
            clearLongPressTimer();
          }
        }}
        onPointerUp={() => {
          clearLongPressTimer();
          touchStartPosRef.current = null;
        }}
        onPointerCancel={() => {
          clearLongPressTimer();
          touchStartPosRef.current = null;
        }}
        onContextMenu={(e) => {
          if (mobileLongPressInfo) e.preventDefault();
        }}
        onClick={(e) => {
          if (didLongPressRef.current) {
            e.preventDefault();
            e.stopPropagation();
            didLongPressRef.current = false;
            return;
          }
          if (onClick) onClick();
          else setShowTooltip((prev) => !prev);
        }}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') {
            setShowTooltip(true);
          }
        }}
        className={`px-2 sm:px-3 py-1 rounded-md text-[11px] sm:text-xs font-mono font-semibold border transition-all flex items-center gap-1 sm:gap-1.5 cursor-pointer shadow-xs tabular-nums whitespace-nowrap select-none ${
          isSelected ? 'ring-2 ring-white/90 scale-[1.02]' : 'hover:scale-[1.01]'
        }`}
        style={{
          backgroundColor: metrics.hasWarning ? '#4c0519' : isSelected ? `${gbColor}44` : `${gbColor}22`,
          borderColor: metrics.hasWarning ? '#e11d48' : isSelected ? '#ffffff' : `${gbColor}77`,
          color: metrics.hasWarning ? '#fca5a5' : '#f1f5f9',
          WebkitTouchCallout: 'none',
          WebkitUserSelect: 'none',
        }}
        title={
          mobileLongPressInfo
            ? `${metrics.gbId} Tarağını Seç (Bilgi için üzerine gelin veya mobilde uzun basın)`
            : `${metrics.gbId} Tarağını Seç ve Detayları Gör`
        }
      >
        {metrics.hasWarning ? (
          <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
        ) : (
          <span
            className="w-2 h-2 rounded-xs shrink-0"
            style={{ backgroundColor: gbColor }}
          />
        )}
        <span>
          <strong style={{ color: gbColor }}>{metrics.gbId}:</strong>{' '}
          <strong className="text-white">{metrics.repeatCount}</strong> |{' '}
          <span className="text-slate-200">{metrics.patternRepeatNeedles}İ</span>
          {showRequiredYarn && !compact && (
            <>
              {' '}| <strong style={{ color: gbColor }} className="font-bold">{metrics.requiredYarnCount}T</strong>
            </>
          )}
        </span>
      </button>

      {/* Mobile backdrop to easily dismiss with tap */}
      {showTooltip && (
        <div
          className="fixed inset-0 z-40 bg-black/50 sm:hidden"
          onClick={() => {
            if (Date.now() - openedAtRef.current < 350) return;
            setShowTooltip(false);
          }}
        />
      )}

      {/* Tooltip Popup / Popover */}
      {showTooltip && (
        <div
          role="tooltip"
          className="fixed sm:absolute left-2.5 right-2.5 sm:left-0 sm:right-auto sm:top-full mt-1.5 z-50 sm:w-80 p-2.5 bg-[#0F172A] border border-slate-700 rounded-lg shadow-2xl text-xs font-sans text-slate-200 pointer-events-auto"
        >
          <div className="flex items-center justify-between pb-1.5 border-b border-slate-700/80 mb-2">
            <span className="font-bold text-white flex items-center gap-1">
              <span className="text-blue-400">{metrics.gbId}</span>
              <span>Taar & Tel Analizi</span>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-mono px-1.5 py-0.2 bg-blue-950/60 border border-blue-800 text-blue-300 rounded">
                E{metrics.gaugeNumber} / {metrics.fabricWidthCm}cm
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowTooltip(false);
                }}
                className="p-1 text-slate-400 hover:text-white rounded bg-slate-800 hover:bg-slate-700 transition-colors cursor-pointer"
                aria-label="Kapat"
                title="Kapat"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {metrics.hasWarning && (
            <div className="mb-2 p-1.5 bg-rose-950/70 border border-rose-700 rounded text-[11px] text-rose-200 flex items-start gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span>{metrics.warningMessage}</span>
            </div>
          )}

          <div className="space-y-1 font-mono text-[11px]">
            <div className="flex justify-between items-center py-0.5 border-b border-slate-800/60">
              <span className="text-slate-400 font-sans">Etkin Makine İğnesi:</span>
              <span className="text-emerald-400 font-bold">
                {metrics.needleLimit.toLocaleString('tr-TR')} İğne ({metrics.fabricWidthInch}")
              </span>
            </div>

            {metrics.selvageNeedles > 0 && (
              <div className="flex justify-between items-center py-0.5 border-b border-slate-800/60">
                <span className="text-slate-400 font-sans">Toplam / Kenar Payı:</span>
                <span className="text-slate-300 font-bold">
                  {metrics.machineTotalNeedles.toLocaleString('tr-TR')}İ − {metrics.selvageNeedles}İ
                </span>
              </div>
            )}

            <div className="flex justify-between items-center py-0.5 border-b border-slate-800/60">
              <span className="text-slate-400 font-sans">Tarak Hareket Aralığı:</span>
              <span className="text-blue-400 font-bold">
                {metrics.minNeedle} → {metrics.maxNeedle} ({metrics.movementSpan} İğne)
              </span>
            </div>

            <div className="flex justify-between items-center py-0.5 border-b border-slate-800/60">
              <span className="text-slate-400 font-sans">Taar Raporu:</span>
              <span className="font-bold">
                <span className="text-emerald-400">{metrics.threadingInCount}D</span>
                <span className="text-slate-500 font-normal"> + </span>
                <span className="text-rose-400">{metrics.threadingOutCount}B</span>
                <span className="text-slate-400 font-normal">
                  {' '}({metrics.threadingRepeat}İ · %{metrics.fillRatioPercent})
                </span>
              </span>
            </div>

            <div className="flex justify-between items-center py-0.5 border-b border-slate-800/60">
              <span className="text-slate-400 font-sans">Kesin İplik (Tel):</span>
              <span className="text-cyan-300 font-bold">
                {metrics.requiredYarnCount.toLocaleString('tr-TR')} Tel
              </span>
            </div>

            <div className="text-[10px] text-slate-400 pt-0.5 flex justify-between">
              <span>Formül: {metrics.fullRepeats}×{metrics.threadingInCount} + {metrics.remainingFilledNeedles}</span>
              <span>Artan: {metrics.remainingNeedles}İ</span>
            </div>

            <div className="flex justify-between items-center pt-1 text-white border-t border-slate-800/60">
              <span className="text-slate-300 font-sans">Net Tekrar:</span>
              <span className="font-bold text-emerald-300">
                {metrics.repeatCount} Tekrar
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
