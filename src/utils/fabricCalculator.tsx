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
  /** Oranı Koru modu: iki/çok tarak arası dizim oran uyumu (%) */
  ratioPreservationPercent?: number;
  /** Oranı Koru modu: her tarak için orantılı hesaplanan dolu iğne sayısı */
  perBarFilledCounts?: Partial<Record<GuideBarId, number>>;
  /** Oranı Koru modu: her tarak için hazır çakışmasız/orantılı taar dizilimi */
  perBarThreadings?: Partial<Record<GuideBarId, boolean[]>>;
  /** Oranı Koru modu: tüm kurslardaki çakışma sayısı */
  dynamicCollisions?: number;
  /** Oranı Koru modu: kapasite nedeniyle orantılı daraltma yapıldı mı */
  wasCappedForOverlap?: boolean;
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

  if (style === 'block' || safeFilled < 8 || emptyCount < 4) {
    // Tek birleşik blok — baştan ve sondan simetrik kırpılmış
    const trimStart = Math.floor(emptyCount / 2);
    return Array.from(
      { length: safeWidth },
      (_, i) => i >= trimStart && i < trimStart + safeFilled
    );
  }

  // Büyük birleşik bloklar: en az 2 blok oluşturarak dengeli 8–15D gruplar üretir (1-0-1-0 parçalamaz)
  const targetBlockSize = safeFilled >= 20 ? 12 : Math.max(4, Math.ceil(safeFilled / 2));
  const maxGroupsByEmpty = Math.max(1, Math.floor(emptyCount / 2));
  const maxGroupsByFilled = Math.max(1, Math.floor(safeFilled / 4));
  const idealGroups = Math.max(2, Math.round(safeFilled / targetBlockSize));
  const numGroups = Math.max(1, Math.min(idealGroups, maxGroupsByEmpty, maxGroupsByFilled));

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
 * Mevcut iğne dizilimindeki tüm dolu blokların konumunu ve göreceli genişliğini
 * kaynak rapordan (sourceRepeatWidth) hedef rapora (targetRepeatWidth) orantılı olarak ölçekler.
 * İğne sayısı artarken veya azalırken iki tarak arasındaki şekil/dizim oranını korur.
 */
export function scaleThreadingProportionally(
  existingThreading: boolean[] | undefined,
  sourceRepeatWidth: number,
  targetRepeatWidth: number,
  targetFilled: number,
  adaptMode: ThreadingAdaptMode = 'trim_ends'
): boolean[] {
  const R = Math.max(1, Math.round(targetRepeatWidth));
  const safeTarget = Math.max(0, Math.min(R, Math.round(targetFilled)));

  if (safeTarget === 0) return Array.from({ length: R }, () => false);
  if (safeTarget === R) return Array.from({ length: R }, () => true);

  if (adaptMode === 'grouped') {
    // Büyük Bloklar modunda hedef doluluğu 2+ dengeli blok halinde dağıt ve faz başlangıcını koru
    const grouped = generateTargetThreadingArray(R, safeTarget, 'balanced');
    if (Array.isArray(existingThreading) && existingThreading.length > 0) {
      const srcLen = Math.max(1, Math.round(sourceRepeatWidth || existingThreading.length));
      const firstIdx = existingThreading.slice(0, srcLen).findIndex(Boolean);
      if (firstIdx > 0) {
        const scaledShift = Math.round((firstIdx / srcLen) * R) % R;
        const shifted = new Array<boolean>(R);
        for (let i = 0; i < R; i++) shifted[(i + scaledShift) % R] = grouped[i];
        return shifted;
      }
    }
    return grouped;
  }

  if (!Array.isArray(existingThreading) || existingThreading.length === 0) {
    return generateTargetThreadingArray(R, safeTarget, 'block');
  }

  const R0 = Math.max(1, Math.round(sourceRepeatWidth || existingThreading.length));
  const src: boolean[] = Array.from({ length: R0 }, (_, i) =>
    typeof existingThreading[i] === 'boolean'
      ? existingThreading[i]
      : Boolean(existingThreading[i % existingThreading.length])
  );
  const srcFilled = src.filter(Boolean).length;

  // Full veya Boş dizilim ise tek blok olarak üret
  if (srcFilled === 0 || srcFilled === R0) {
    return generateTargetThreadingArray(R, safeTarget, 'block');
  }

  // Kaynak rapordaki bitişik dolu blokları bul
  const runs: Array<{ start: number; end: number; len: number; centerFrac: number }> = [];
  let inRun = false;
  let runStart = 0;
  for (let i = 0; i < R0; i++) {
    if (src[i] && !inRun) {
      inRun = true;
      runStart = i;
    } else if (!src[i] && inRun) {
      const len = i - runStart;
      runs.push({
        start: runStart,
        end: i - 1,
        len,
        centerFrac: (runStart + len / 2) / R0,
      });
      inRun = false;
    }
  }
  if (inRun) {
    const len = R0 - runStart;
    runs.push({
      start: runStart,
      end: R0 - 1,
      len,
      centerFrac: (runStart + len / 2) / R0,
    });
  }

  const maxRunLen = runs.reduce((m, r) => Math.max(m, r.len), 0);
  if (runs.length === 0 || maxRunLen <= 1) {
    return generateTargetThreadingArray(R, safeTarget, 'block');
  }

  // Her bloğa orantılı yeni dolu iğne sayısı dağıt (toplam = safeTarget)
  const rawShares = runs.map((r) => (r.len / srcFilled) * safeTarget);
  const allocs = rawShares.map((v) => Math.floor(v));
  let rem = safeTarget - allocs.reduce((s, v) => s + v, 0);

  // En büyük kesir artığına sahip bloklara kalanı ekle
  const order = rawShares
    .map((v, idx) => ({ idx, frac: v - Math.floor(v), len: runs[idx].len }))
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : b.len - a.len));
  for (let i = 0; i < order.length && rem > 0; i++) {
    allocs[order[i].idx]++;
    rem--;
  }

  // Her bloğu orantılı merkezine yerleştir (çakışma olursa sağ/sol boşluğa kaydır)
  const out = new Array<boolean>(R).fill(false);
  let placedTotal = 0;

  for (let rIdx = 0; rIdx < runs.length; rIdx++) {
    const count = allocs[rIdx];
    if (count <= 0) continue;
    const center = runs[rIdx].centerFrac * R;
    let start = Math.round(center - count / 2);
    start = Math.max(0, Math.min(R - count, start));

    let placedForRun = 0;
    for (let k = 0; k < count; k++) {
      const pos = start + k;
      if (pos >= 0 && pos < R && !out[pos]) {
        out[pos] = true;
        placedForRun++;
        placedTotal++;
      }
    }

    // Eğer komşu blokla örtüşme nedeniyle eksik kaldıysa en yakın boş iğnelere bitişik tamamla
    let radius = 1;
    while (placedForRun < count && radius < R) {
      const right = start + count - 1 + radius;
      if (right >= 0 && right < R && !out[right]) {
        out[right] = true;
        placedForRun++;
        placedTotal++;
        if (placedForRun >= count) break;
      }
      const left = start - radius;
      if (left >= 0 && left < R && !out[left]) {
        out[left] = true;
        placedForRun++;
        placedTotal++;
      }
      radius++;
    }
  }

  // Güvenlik: tam safeTarget doluluğu garanti et
  for (let i = 0; i < R && placedTotal < safeTarget; i++) {
    if (!out[i]) {
      out[i] = true;
      placedTotal++;
    }
  }

  return out;
}

/**
 * Mevcut iğne dizilimini (deseni) hedef dolu iğne sayısına uyarlar:
 * - 'grouped' (Büyük Bloklar 10–15D): Dengeli çoklu büyük bloklar (en az 2 blok) oluşturur.
 * - 'trim_ends' (Baştan / Sondan Kıs): Mevcut blokları yerinde koruyarak sadece başından ve sonundan kısar/genişletir.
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

  // 'grouped' (Büyük Bloklar 10–15D): Dengeli çoklu bloklar oluştur (mevcut tek bloğu veya full/boş dizilimi böl)
  if (adaptMode === 'grouped') {
    const emptyCount = safeWidth - safeTarget;
    const canSplitMultiple = safeTarget >= 8 && emptyCount >= 4;

    // Mevcut dizilim zaten 2+ sağlıklı büyük bloğa sahipse ve aynı doluluktaysa koru
    if (
      curFilled === safeTarget &&
      filledRuns.length >= 2 &&
      maxRunLen >= 4 &&
      maxRunLen <= 16
    ) {
      return computeStats([...base]);
    }

    // Tek bloklu, full, boş veya 1D-1B dizilimleri dengeli büyük bloklara dönüştür ve başlangıç fazını koru
    if (canSplitMultiple && (filledRuns.length <= 1 || curFilled === safeWidth || curFilled === 0 || maxRunLen <= 1)) {
      const grouped = generateTargetThreadingArray(safeWidth, safeTarget, 'balanced');
      const firstTrue = filledRuns.length === 1 ? filledRuns[0].start : 0;
      if (firstTrue > 0) {
        const shifted = new Array<boolean>(safeWidth);
        for (let i = 0; i < safeWidth; i++) {
          shifted[(i + firstTrue) % safeWidth] = grouped[i];
        }
        return computeStats(shifted);
      }
      return computeStats(grouped);
    }

    // Mevcut dizilim zaten 2+ büyük bloğa sahipse her bloğu orantılı ölçekleyerek çoklu blok ritmini koru
    if (filledRuns.length >= 2 && maxRunLen >= 3) {
      const scaled = scaleThreadingProportionally(base, safeWidth, safeWidth, safeTarget, 'trim_ends');
      return computeStats(scaled);
    }

    const groupedFallback = generateTargetThreadingArray(safeWidth, safeTarget, 'balanced');
    return computeStats(groupedFallback);
  }

  // 'trim_ends' (Baştan / Sondan Kıs): Mevcut blok yapısını koruyarak sadece baş ve son uçlardan kırp / genişlet
  if (curFilled === safeTarget) {
    return computeStats([...base]);
  }

  if (curFilled === safeWidth || curFilled === 0 || maxRunLen <= 1) {
    const singleBlock = generateTargetThreadingArray(safeWidth, safeTarget, 'block');
    return computeStats(singleBlock);
  }

  // Mevcut çok-iğneli bloklar var: Her bloğu BAŞTAN ve SONDAN kısarak veya genişleterek koru
  const result = [...base];

  if (curFilled > safeTarget) {
    let toRemove = curFilled - safeTarget;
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
        run.start = run.end + 1;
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
  /** Her tarak için ayrı orantılı dolu iğne hedefi (Oranı Koru modunda kullanılır) */
  targetFilledByBar?: Partial<Record<GuideBarId, number>>;
  /** Kaynak rapor genişliği (orantılı ölçekleme için) */
  sourceRepeatWidth?: number;
  /** Blokları mevcut konum ve oranlarıyla yeni rapora ölçekle */
  preserveProportions?: boolean;
  adaptMode: ThreadingAdaptMode;
  extraMargin?: number;
  /** Etkin makine iğne sayısı (artan iğnelerde de tüm taraklara birebir eşit tel sağlamak için) */
  usableNeedles?: number;
  /** Tüm seçili taraklarda birebir aynı tel sayısını zorunlu kıl */
  equalizeYarnCounts?: boolean;
}): JointNonOverlappingPlanResult {
  const {
    targetBarIds,
    fixedBarThreadings = [],
    existingThreadings,
    rows,
    repeatWidth,
    targetFilledCount,
    targetFilledByBar,
    sourceRepeatWidth,
    preserveProportions = false,
    adaptMode,
    extraMargin = 0,
    usableNeedles,
    equalizeYarnCounts = true,
  } = params;

  const R = Math.max(4, Math.round(repeatWidth));
  const safeTarget = Math.max(0, Math.min(R, Math.round(targetFilledCount)));
  const margin = Math.max(0, Math.min(2, Math.round(extraMargin)));
  const safeUsable =
    typeof usableNeedles === 'number' && Number.isFinite(usableNeedles) && usableNeedles > 0
      ? Math.round(usableNeedles)
      : 0;
  const remNeedles = safeUsable > 0 ? safeUsable % R : 0;

  const countRemFilled = (arr: boolean[]): number => {
    if (remNeedles <= 0) return 0;
    let cnt = 0;
    for (let i = 0; i < remNeedles && i < arr.length; i++) {
      if (arr[i]) cnt++;
    }
    return cnt;
  };

  const baseTargetsByBar: Record<string, number> = {};
  for (const barId of targetBarIds) {
    if (equalizeYarnCounts) {
      baseTargetsByBar[barId] = safeTarget;
    } else {
      const raw = targetFilledByBar?.[barId];
      baseTargetsByBar[barId] =
        typeof raw === 'number' && Number.isFinite(raw)
          ? Math.max(0, Math.min(R, Math.round(raw)))
          : safeTarget;
    }
  }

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

  // Verilen ölçek çarpanı (scale ∈ (0..1]) ile her tarağı orantılı hedefinde 0 çakışmayla yerleştirmeyi dene
  const tryPlaceAllBars = (perBarTargets: Record<string, number>) => {
    const preferredMap = new Map<GuideBarId, boolean[]>();
    for (const barId of targetBarIds) {
      const barFill = Math.max(0, Math.min(R, Math.round(perBarTargets[barId] ?? safeTarget)));
      const arr = preserveProportions
        ? scaleThreadingProportionally(
            existingThreadings[barId],
            sourceRepeatWidth || existingThreadings[barId]?.length || R,
            R,
            barFill,
            adaptMode
          )
        : adaptThreadingPreservingPattern(
            existingThreadings[barId],
            R,
            barFill,
            adaptMode
          ).threadingArray;
      preferredMap.set(barId, arr);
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

    let initialAllEqualYarn = true;
    if (equalizeYarnCounts && remNeedles > 0 && targetBarIds.length >= 2) {
      const firstRem = countRemFilled(preferredMap.get(targetBarIds[0])!);
      for (let i = 1; i < targetBarIds.length; i++) {
        if (countRemFilled(preferredMap.get(targetBarIds[i])!) !== firstRem) {
          initialAllEqualYarn = false;
          break;
        }
      }
    }

    if (!hasAnyInitialConflict && initialAllEqualYarn) {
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
    // ve artan iğnelerde dahi tüm tarakların birebir aynı tel sayısına ulaşmasını sağla
    const placed: Array<{ id: GuideBarId; arr: boolean[] }> = [...normalizedFixed];
    const threadings: Partial<Record<GuideBarId, boolean[]>> = {};
    const achievedFills: Partial<Record<GuideBarId, number>> = {};
    let exactFit = true;
    let refRemFilled: number | null = null;

    for (let barIdx = 0; barIdx < targetBarIds.length; barIdx++) {
      const barId = targetBarIds[barIdx];
      const barFill = Math.max(0, Math.min(R, Math.round(perBarTargets[barId] ?? safeTarget)));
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
        const shifted = s === 0 ? preferred : circularShiftArray(preferred, s);
        const shiftRem = countRemFilled(shifted);
        const remMatchPenalty =
          equalizeYarnCounts && remNeedles > 0 && refRemFilled !== null
            ? Math.abs(shiftRem - refRemFilled) * 50000
            : 0;

        if (s === 0 && remMatchPenalty === 0) {
          bestShift = 0;
          break;
        }

        const clearance = computeMinClearance(shifted, blocked);
        const baseScore =
          remainingAfter === 0
            ? clearance * 100 - disp
            : -disp * 10 + Math.min(clearance, 2);
        const score = baseScore - remMatchPenalty;

        if (score > bestScore) {
          bestScore = score;
          bestShift = s;
        }
      }

      let chosen: boolean[];
      if (bestShift !== null) {
        chosen = bestShift === 0 ? [...preferred] : circularShiftArray(preferred, bestShift);
      } else {
        // 2) Saf kaydırma sığmıyorsa serbest bölgelere büyük birleşik bloklar olarak yerleştir
        const filled = fillContiguousFreeZones(blocked, barFill);
        chosen = filled.arr;
        if (filled.placedCount < barFill) {
          exactFit = false;
        }
      }

      if (refRemFilled === null) {
        refRemFilled = countRemFilled(chosen);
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

  // Önce istenen tam doluluklarla dene
  let bestAttempt = tryPlaceAllBars(baseTargetsByBar);
  const firstBarId = targetBarIds[0];
  let effectiveFilledPerBar = firstBarId
    ? bestAttempt.achievedFills[firstBarId] ?? safeTarget
    : safeTarget;

  // Eğer rapor darlığı + atlamalar nedeniyle tüm taraklar hedef dolulukta çakışmasız sığmadıysa,
  // TÜM tarakları birebir aynı tel/doluluk sayısına indirgeyerek en yüksek çakışmasız kapasiteyi bul
  const maxRequested = Math.max(
    safeTarget,
    ...targetBarIds.map((id) => baseTargetsByBar[id] ?? 0)
  );
  if (!bestAttempt.exactFit && maxRequested > 1 && targetBarIds.length > 0) {
    let low = 1;
    let high = maxRequested - 1;
    let bestSafeAttempt: ReturnType<typeof tryPlaceAllBars> | null = null;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const scale = mid / maxRequested;
      const scaledTargets: Record<string, number> = {};
      for (const barId of targetBarIds) {
        if (equalizeYarnCounts) {
          scaledTargets[barId] = mid;
        } else {
          const orig = baseTargetsByBar[barId] ?? safeTarget;
          scaledTargets[barId] = orig > 0 ? Math.max(1, Math.round(orig * scale)) : 0;
        }
      }
      const candidate = tryPlaceAllBars(scaledTargets);
      if (candidate.exactFit) {
        bestSafeAttempt = candidate;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (bestSafeAttempt) {
      bestAttempt = bestSafeAttempt;
      effectiveFilledPerBar = firstBarId
        ? bestAttempt.achievedFills[firstBarId] ?? 0
        : 0;
    } else {
      effectiveFilledPerBar = Math.min(
        ...targetBarIds.map((id) => bestAttempt.achievedFills[id] ?? 0)
      );
    }
  }

  // Son güvenlik eşitlemesi: equalizeYarnCounts aktifse hiçbir tarak diğerinden fazla dolu iğneye sahip olamaz
  if (equalizeYarnCounts && targetBarIds.length >= 2) {
    const minAchieved = Math.min(
      ...targetBarIds.map((id) => bestAttempt.achievedFills[id] ?? 0)
    );
    for (const barId of targetBarIds) {
      const arr = bestAttempt.threadings[barId];
      if (!arr) continue;
      let cur = arr.filter(Boolean).length;
      if (cur > minAchieved) {
        const trimmed = [...arr];
        for (let i = trimmed.length - 1; i >= 0 && cur > minAchieved; i--) {
          if (trimmed[i]) {
            trimmed[i] = false;
            cur--;
          }
        }
        bestAttempt.threadings[barId] = trimmed;
        bestAttempt.achievedFills[barId] = cur;
      }
    }
    effectiveFilledPerBar = minAchieved;
  }

  const allBarsForReport: Array<{ id: GuideBarId; threadingArray: boolean[] }> = [
    ...normalizedFixed.map((f) => ({ id: f.id, threadingArray: f.arr })),
    ...targetBarIds.map((id) => ({ id, threadingArray: bestAttempt.threadings[id] || [] })),
  ];
  const collisionReport = evaluateDynamicBarCollisions(allBarsForReport, rows, R);

  const allHitTarget =
    bestAttempt.exactFit &&
    targetBarIds.every((id) => (bestAttempt.achievedFills[id] ?? 0) === (baseTargetsByBar[id] ?? safeTarget));

  return {
    threadings: bestAttempt.threadings,
    achievedFills: bestAttempt.achievedFills,
    requestedFilledPerBar: safeTarget,
    effectiveFilledPerBar,
    allHitTarget,
    wasAdjustedForOverlap: bestAttempt.wasAdjusted,
    collisionReport,
  };
}

/**
 * 1. ÖNCELİK: Tarak dizimlerindeki oranı ve desen şeklini koruyan planlayıcı.
 * İğne rapor sayısı azalabilir veya artabilir; iki/çok tarak arasındaki dizim oranını
 * (örn. GB3 12D : GB4 20D => 3:5) koruyarak hedef tele en yakın çakışmasız seçenekleri üretir.
 */
export function planProportionalTargetSuggestions(params: {
  targetYarnCount: number;
  usableNeedles: number;
  beamSections: number;
  currentRepeatWidth: number;
  minSafeRepeatWidth: number;
  maxRepeatWidth: number;
  targetBarIds: GuideBarId[];
  referenceGbId: GuideBarId;
  existingThreadings: Partial<Record<GuideBarId, boolean[] | undefined>>;
  fixedBarThreadingsForRepeat: (repeatWidth: number) => Array<{ id: GuideBarId; threadingArray: boolean[] }>;
  rows: PatternRow[];
  preventCourseOverlap: boolean;
  extraMargin?: number;
  adaptMode: ThreadingAdaptMode;
  sortDirection?: 'asc' | 'desc';
}): TargetYarnSuggestion[] {
  const {
    targetYarnCount,
    usableNeedles,
    beamSections,
    currentRepeatWidth,
    minSafeRepeatWidth,
    maxRepeatWidth,
    targetBarIds,
    referenceGbId,
    existingThreadings,
    fixedBarThreadingsForRepeat,
    rows,
    preventCourseOverlap,
    extraMargin = 0,
    adaptMode,
    sortDirection = 'asc',
  } = params;

  if (targetBarIds.length === 0) return [];

  const R0 = Math.max(4, Math.min(300, Math.round(currentRepeatWidth || 16)));
  const safeTarget = Math.max(1, Math.round(targetYarnCount || 1));
  const safeUsable = Math.max(1, Math.round(usableNeedles || 1));
  const safeBeams = Math.max(1, Math.round(beamSections || 4));
  const effectiveMinR = Math.max(4, Math.min(R0, Math.round(minSafeRepeatWidth || 4)));
  const effectiveMaxR = Math.max(R0, Math.min(200, Math.round(maxRepeatWidth || 96)));
  const refId = targetBarIds.includes(referenceGbId) ? referenceGbId : targetBarIds[0];

  // Her seçili tarağın mevcut R0 raporundaki gerçek dolu sayısını ölç
  const origFillByBar: Record<string, number> = {};
  for (const id of targetBarIds) {
    const raw = existingThreadings[id];
    const norm = Array.from({ length: R0 }, (_, i) => {
      if (Array.isArray(raw) && typeof raw[i] === 'boolean') return raw[i];
      if (Array.isArray(raw) && raw.length > 0) return Boolean(raw[i % raw.length]);
      return i % 2 === 0;
    });
    origFillByBar[id] = norm.filter(Boolean).length;
  }

  const origRefFill = Math.max(1, origFillByBar[refId] || Math.round(R0 / 2));
  const targetRatioByBar: Record<string, number> = {};
  for (const id of targetBarIds) {
    const f = origFillByBar[id];
    targetRatioByBar[id] = f > 0 ? f / origRefFill : 1;
  }

  const origRefFrac = origRefFill / R0;

  interface ScoredCandidate {
    suggestion: TargetYarnSuggestion;
    score: number;
    ratioSignature: string;
  }

  const scored: ScoredCandidate[] = [];

  for (let r = effectiveMinR; r <= effectiveMaxR; r++) {
    const exactRefFill = (safeTarget / safeUsable) * r;
    const fCandidates = Array.from(
      new Set([
        Math.max(1, Math.min(r, Math.floor(exactRefFill))),
        Math.max(1, Math.min(r, Math.ceil(exactRefFill))),
      ])
    );

    let bestForR: ScoredCandidate | null = null;

    for (const fRef of fCandidates) {
      // Otomatik planlamada TÜM seçili taraklar birebir aynı dolu iğne / tel sayısını hedefler
      const targetFilledByBar: Partial<Record<GuideBarId, number>> = {};
      for (const id of targetBarIds) {
        targetFilledByBar[id] = fRef;
      }

      let perBarThreadings: Partial<Record<GuideBarId, boolean[]>> = {};
      let perBarFilledCounts: Partial<Record<GuideBarId, number>> = {};
      let dynamicCollisions = 0;
      let wasCappedForOverlap = false;

      if (preventCourseOverlap) {
        const plan = planJointNonOverlappingThreadings({
          targetBarIds,
          fixedBarThreadings: fixedBarThreadingsForRepeat(r),
          existingThreadings,
          rows,
          repeatWidth: r,
          targetFilledCount: fRef,
          targetFilledByBar,
          sourceRepeatWidth: R0,
          preserveProportions: true,
          adaptMode,
          extraMargin,
          usableNeedles: safeUsable,
          equalizeYarnCounts: true,
        });
        perBarThreadings = plan.threadings;
        perBarFilledCounts = plan.achievedFills;
        dynamicCollisions = plan.collisionReport.totalCollisions;
        wasCappedForOverlap = !plan.allHitTarget;
      } else {
        let refExactCount: number | null = null;
        for (const id of targetBarIds) {
          let arr = scaleThreadingProportionally(
            existingThreadings[id],
            R0,
            r,
            fRef,
            adaptMode
          );
          if (refExactCount === null) {
            refExactCount = countExactYarnsForThreading(arr, safeUsable).exactYarnCount;
          } else {
            // Artan iğnelerde dahi aynı tel sayısını yakalayan en küçük dairesel kaymayı bul
            let curCount = countExactYarnsForThreading(arr, safeUsable).exactYarnCount;
            if (curCount !== refExactCount) {
              let bestShiftArr = arr;
              let bestDelta = Math.abs(curCount - refExactCount);
              for (let s = 1; s < r; s++) {
                const cand = circularShiftArray(arr, s);
                const d = Math.abs(
                  countExactYarnsForThreading(cand, safeUsable).exactYarnCount - refExactCount
                );
                if (d < bestDelta) {
                  bestDelta = d;
                  bestShiftArr = cand;
                  if (d === 0) break;
                }
              }
              arr = bestShiftArr;
            }
          }
          perBarThreadings[id] = arr;
          perBarFilledCounts[id] = arr.filter(Boolean).length;
        }
        const evalBars = targetBarIds
          .map((id) => ({ id, threadingArray: perBarThreadings[id] || [] }))
          .filter((b) => {
            const f = b.threadingArray.filter(Boolean).length;
            return f > 0 && f < r;
          });
        dynamicCollisions = evaluateDynamicBarCollisions(evalBars, rows, r).totalCollisions;
      }

      const refArr = perBarThreadings[refId] || [];
      const refAchieved = perBarFilledCounts[refId] ?? refArr.filter(Boolean).length;
      if (refAchieved <= 0) continue;

      // Tüm seçili taraklar arasında birebir eşit tel sayısını ölç (1. öncelik!)
      const perBarYarns = targetBarIds.map((id) =>
        countExactYarnsForThreading(perBarThreadings[id] || refArr, safeUsable).exactYarnCount
      );
      const minBarYarn = Math.min(...perBarYarns);
      const maxBarYarn = Math.max(...perBarYarns);
      const yarnSpread = maxBarYarn - minBarYarn;

      let avgRatioError = 0;
      if (targetBarIds.length >= 2) {
        let sumErr = 0;
        let pairCount = 0;
        for (const id of targetBarIds) {
          if (id === refId) continue;
          const achievedF = perBarFilledCounts[id] ?? 0;
          sumErr += Math.abs(achievedF - refAchieved) / Math.max(1, refAchieved);
          pairCount++;
        }
        avgRatioError = pairCount > 0 ? sumErr / pairCount : 0;
      } else {
        const scaleFactor = r / R0;
        const fracErr = Math.abs(refAchieved / r - origRefFrac);
        const scaleSmoothness = Math.abs(origRefFill * scaleFactor - refAchieved) / Math.max(1, refAchieved);
        avgRatioError = Math.min(1, scaleSmoothness * 0.6 + fracErr * 0.4);
      }

      const ratioPreservationPercent = Math.round(Math.max(0, 1 - avgRatioError) * 1000) / 10;
      const counted = countExactYarnsForThreading(refArr, safeUsable);
      const diff = counted.exactYarnCount - safeTarget;
      const absDiff = Math.abs(diff);
      const telErrorPct = (absDiff / safeTarget) * 100;
      const ratioErrorPct = avgRatioError * 100;

      // 1. Öncelik: Tüm taraklarda birebir eşit tel sayısı + 0 çakışma; 2. Öncelik: Hedef Tele yakınlık
      const score =
        yarnSpread * 1200 +
        ratioErrorPct * 24 +
        telErrorPct * 1.4 +
        (dynamicCollisions > 0 ? 500 : 0) +
        (wasCappedForOverlap ? 45 : 0) +
        Math.abs(r - R0) * 0.02;

      const runSummary = formatThreadingRuns(refArr);
      const suggestion: TargetYarnSuggestion = {
        repeatWidth: r,
        filledCount: refAchieved,
        emptyCount: Math.max(0, r - refAchieved),
        actualYarnCount: counted.exactYarnCount,
        diff,
        absDiff,
        fillPercent: Math.round((refAchieved / r) * 1000) / 10,
        fullRepeats: counted.fullRepeats,
        remainingNeedles: counted.remainingNeedles,
        yarnsPerBeamSection: Math.round((counted.exactYarnCount / safeBeams) * 10) / 10,
        threadingArray: refArr,
        label: runSummary,
        runSummary,
        changedNeedles: 0,
        preservedPercent: Math.round(ratioPreservationPercent),
        isSameRepeat: r === R0,
        isClosest: false,
        ratioPreservationPercent,
        perBarFilledCounts,
        perBarThreadings,
        dynamicCollisions,
        wasCappedForOverlap,
      };

      const sig = targetBarIds.map((id) => perBarFilledCounts[id] ?? 0).join(':');
      const cand: ScoredCandidate = {
        suggestion,
        score,
        ratioSignature: `${sig}@${r}@${counted.exactYarnCount}`,
      };

      if (!bestForR || cand.score < bestForR.score) {
        bestForR = cand;
      }
    }

    if (bestForR) {
      scored.push(bestForR);
    }
  }

  // En yüksek oran uyumu + en yakın hedef tel sırasına göre en iyi 10 benzersiz raporu seç
  scored.sort((a, b) => a.score - b.score);

  const seenTelAndFill = new Set<string>();
  const top: TargetYarnSuggestion[] = [];
  for (const item of scored) {
    const s = item.suggestion;
    const dedupKey = `${s.fillPercent.toFixed(1)}-${s.actualYarnCount}-${targetBarIds
      .map((id) => s.perBarFilledCounts?.[id] ?? 0)
      .join(':')}`;
    if (seenTelAndFill.has(dedupKey)) continue;
    seenTelAndFill.add(dedupKey);
    top.push(s);
    if (top.length >= 10) break;
  }

  if (top.length > 0) {
    top[0].isClosest = true;
  }

  const factor = sortDirection === 'desc' ? -1 : 1;
  return top.sort((a, b) => {
    if (a.fillPercent !== b.fillPercent) return (a.fillPercent - b.fillPercent) * factor;
    if ((b.ratioPreservationPercent ?? 0) !== (a.ratioPreservationPercent ?? 0)) {
      return (b.ratioPreservationPercent ?? 0) - (a.ratioPreservationPercent ?? 0);
    }
    return a.absDiff - b.absDiff;
  });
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
