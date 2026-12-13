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
}

export interface TargetYarnPlanResult {
  targetYarnCount: number;
  usableNeedles: number;
  machineTotalNeedles: number;
  gaugeNumber: number;
  fabricWidthCm: number;
  requiredFillPercent: number;
  isExceedingMachine: boolean;
  currentRepeatSuggestion: TargetYarnSuggestion | null;
  suggestions: TargetYarnSuggestion[];
  widthSuggestions: Array<{
    label: string;
    fillRatioText: string;
    requiredWidthCm: number;
    requiredWidthInch: number;
    neededNeedles: number;
  }>;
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
 * Verilen rapor genişliği ve dolu iğne sayısına göre 1/0 iğne dizilimi üretir.
 * - 'balanced': Dolu iğneleri rapor boyunca en dengeli şekilde dağıtır (0. iğneden başlar).
 * - 'block': İlk `filledCount` iğneyi dolu, kalanını boş yapar.
 */
export function generateTargetThreadingArray(
  repeatWidth: number,
  filledCount: number,
  style: ThreadingDistributionStyle = 'balanced'
): boolean[] {
  const safeWidth = Math.max(1, Math.round(repeatWidth));
  const safeFilled = Math.max(0, Math.min(safeWidth, Math.round(filledCount)));

  if (safeFilled === 0) return Array.from({ length: safeWidth }, () => false);
  if (safeFilled === safeWidth) return Array.from({ length: safeWidth }, () => true);

  if (style === 'block') {
    return Array.from({ length: safeWidth }, (_, i) => i < safeFilled);
  }

  // Bresenham / Euclidean even distribution starting with true at index 0
  const arr: boolean[] = new Array(safeWidth);
  let prevBucket = -1;
  for (let i = 0; i < safeWidth; i++) {
    const currBucket = Math.floor((i * safeFilled) / safeWidth);
    arr[i] = currBucket > prevBucket;
    prevBucket = currBucket;
  }
  return arr;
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
 * Hedef tel sayısına (örn. 815 tel) göre en uygun rapor genişliği ve dolu/boş iğne dizilimlerini planlar.
 */
export function planTargetYarnCount(params: {
  targetYarnCount: number;
  fabricWidthCm: number;
  gaugeStr?: string;
  selvageNeedles?: number;
  currentRepeatWidth: number;
  currentBarFillRatio?: number;
  maxRepeatWidth?: number;
  distributionStyle?: ThreadingDistributionStyle;
  beamSections?: number;
}): TargetYarnPlanResult {
  const {
    targetYarnCount,
    fabricWidthCm,
    gaugeStr,
    selvageNeedles = 0,
    currentRepeatWidth,
    currentBarFillRatio,
    maxRepeatWidth = 96,
    distributionStyle = 'balanced',
    beamSections = 4,
  } = params;

  const safeTarget = Math.max(1, Math.round(targetYarnCount || 1));
  const safeWidthCm = Math.max(1, fabricWidthCm || 410);
  const gaugeNumber = parseMachineGauge(gaugeStr);
  const machineTotalNeedles = Math.max(1, Math.round((safeWidthCm / 2.54) * gaugeNumber));
  const usableNeedles = Math.max(1, machineTotalNeedles - Math.max(0, Math.round(selvageNeedles)));
  const safeBeams = Math.max(1, Math.round(beamSections || 4));

  const requiredFillPercent = Math.round((safeTarget / usableNeedles) * 10000) / 100;
  const isExceedingMachine = safeTarget > usableNeedles;

  const buildSuggestion = (repeatWidth: number, filledCount: number): TargetYarnSuggestion => {
    const safeF = Math.max(0, Math.min(repeatWidth, filledCount));
    const arr = generateTargetThreadingArray(repeatWidth, safeF, distributionStyle);
    const counted = countExactYarnsForThreading(arr, usableNeedles);
    const diff = counted.exactYarnCount - safeTarget;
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
      threadingArray: arr,
      label:
        safeF === repeatWidth
          ? 'Full'
          : safeF === 0
          ? 'Boş'
          : `${safeF} Dolu / ${repeatWidth - safeF} Boş (${repeatWidth}İ)`,
    };
  };

  // 1. Mevcut rapor genişliğini değiştirmeden en yakın çözüm
  const safeCurWidth = Math.max(4, Math.min(300, Math.round(currentRepeatWidth || 16)));
  const idealCurFill = (safeTarget / usableNeedles) * safeCurWidth;
  const curCandA = buildSuggestion(safeCurWidth, Math.floor(idealCurFill));
  const curCandB = buildSuggestion(safeCurWidth, Math.ceil(idealCurFill));
  const currentRepeatSuggestion = curCandA.absDiff <= curCandB.absDiff ? curCandA : curCandB;

  // 2. Tüm rapor genişlikleri (4..maxRepeatWidth) arasında en isabetli öneriler
  const safeMaxRepeat = Math.max(8, Math.min(200, Math.round(maxRepeatWidth)));
  const allCandidates: TargetYarnSuggestion[] = [];

  for (let r = 4; r <= safeMaxRepeat; r++) {
    const exactFill = (safeTarget / usableNeedles) * r;
    const fLow = Math.max(1, Math.min(r, Math.floor(exactFill)));
    const fHigh = Math.max(1, Math.min(r, Math.ceil(exactFill)));

    const cLow = buildSuggestion(r, fLow);
    const cHigh = fHigh !== fLow ? buildSuggestion(r, fHigh) : null;
    const bestForR = cHigh && cHigh.absDiff < cLow.absDiff ? cHigh : cLow;
    allCandidates.push(bestForR);
  }

  // Sıralama: Önce hedefe en yakın (absDiff), eşitse daha pratik/küçük rapor genişliği
  allCandidates.sort((a, b) => {
    if (a.absDiff !== b.absDiff) return a.absDiff - b.absDiff;
    return a.repeatWidth - b.repeatWidth;
  });

  // Aynı indirgenmiş oranı tekrarlayan kaba katları filtrele (ancak daha iyi absDiff varsa tut)
  const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y));
  const seenSignatures = new Set<string>();
  const suggestions: TargetYarnSuggestion[] = [];

  for (const cand of allCandidates) {
    const g = gcd(cand.filledCount, cand.repeatWidth);
    const ratioSig = `${cand.filledCount / g}/${cand.repeatWidth / g}`;
    const key = `${ratioSig}@${cand.actualYarnCount}`;
    if (seenSignatures.has(key)) continue;
    seenSignatures.add(key);
    suggestions.push(cand);
    if (suggestions.length >= 8) break;
  }

  // 3. Alternatif: Standart dizilimlerle tam hedef tel için gereken çalışma eni (cm)
  const widthPresets: Array<{ label: string; ratio: number; ratioText: string }> = [];
  if (currentBarFillRatio && currentBarFillRatio > 0 && currentBarFillRatio <= 1) {
    widthPresets.push({
      label: 'Seçili Tarak Mevcut Dizilimi',
      ratio: currentBarFillRatio,
      ratioText: `%${(currentBarFillRatio * 100).toFixed(1)} Dolu`,
    });
  }
  widthPresets.push(
    { label: 'Full (Tam Dolu)', ratio: 1, ratioText: '%100 (1D/0B)' },
    { label: '1 Dolu / 1 Boş', ratio: 0.5, ratioText: '%50 (1D/1B)' },
    { label: '1 Dolu / 2 Boş', ratio: 1 / 3, ratioText: '%33.3 (1D/2B)' },
    { label: '1 Dolu / 3 Boş', ratio: 0.25, ratioText: '%25 (1D/3B)' },
    { label: '1 Dolu / 4 Boş', ratio: 0.2, ratioText: '%20 (1D/4B)' }
  );

  const widthSuggestions = widthPresets.map((preset) => {
    const neededNeedles = Math.round(safeTarget / preset.ratio) + Math.max(0, Math.round(selvageNeedles));
    const requiredWidthInch = neededNeedles / gaugeNumber;
    const requiredWidthCm = requiredWidthInch * 2.54;
    return {
      label: preset.label,
      fillRatioText: preset.ratioText,
      requiredWidthCm: Math.round(requiredWidthCm * 10) / 10,
      requiredWidthInch: Math.round(requiredWidthInch * 10) / 10,
      neededNeedles,
    };
  });

  return {
    targetYarnCount: safeTarget,
    usableNeedles,
    machineTotalNeedles,
    gaugeNumber,
    fabricWidthCm: safeWidthCm,
    requiredFillPercent,
    isExceedingMachine,
    currentRepeatSuggestion,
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
