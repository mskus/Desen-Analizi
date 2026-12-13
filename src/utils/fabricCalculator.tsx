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

  // 1. Makine Toplam İğne Hesabı: En (cm) / 2.54 * Fayn (E)
  const fabricWidthInch = safeWidthCm / 2.54;
  const machineTotalNeedles = Math.max(1, Math.round(fabricWidthInch * gaugeNumber));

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
  } = params;

  const safeTarget = Math.max(1, Math.round(targetYarnCount || 1));
  const safeWidthCm = Math.max(1, fabricWidthCm || 410);
  const gaugeNumber = parseMachineGauge(gaugeStr);
  const machineTotalNeedles = Math.max(1, Math.round((safeWidthCm / 2.54) * gaugeNumber));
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
          <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0 animate-pulse" />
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
