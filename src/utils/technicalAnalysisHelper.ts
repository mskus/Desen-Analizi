import { GuideBarId, PatternData } from '../types';
import { defaultSafetyConfig } from '../data/patternLibrary';
import {
  calculateGuideBarMetrics,
  evaluateDynamicBarCollisions,
  formatThreadingRuns,
  GuideBarCalculationResult,
  parseMachineGauge,
} from './fabricCalculator';
import type {
  TechnicalAlertItem,
  TechnicalConsumptionBarRow,
  TechnicalDossierPdfParams,
} from './technicalReportPdf';

export const GUIDE_BAR_ORDER: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];

export type TechnicalReadinessStatus = 'ready' | 'caution' | 'blocked';

export interface TechnicalDifficultyMetrics {
  score: number;
  level: 'Veri Yok' | 'Kolay' | 'Orta' | 'Zor' | 'Yüksek Risk';
  isExtremeRisk: boolean;
  maxShogJump: number;
  maxGbGap: number;
}

export interface TechnicalAnalysisResult {
  activeBars: GuideBarId[];
  barCalculations: Partial<Record<GuideBarId, GuideBarCalculationResult>>;
  alerts: TechnicalAlertItem[];
  autoSummary: string;
  difficulty: TechnicalDifficultyMetrics;
  readinessStatus: TechnicalReadinessStatus;
  consumption: {
    barRows: TechnicalConsumptionBarRow[];
    totalNetKg: number;
    totalWasteKg: number;
    totalGrossKg: number;
    estProductionHours: number;
    estEnergyKwh: number;
    estEnergyCostTry: number;
    dailyMeters: number;
  };
}

export function computeTechnicalAnalysis(params: {
  pattern: PatternData;
  fabricWidthCm: number;
  targetFabricMeters?: number;
  wastePct?: number;
}): TechnicalAnalysisResult {
  const { pattern, fabricWidthCm } = params;
  const targetFabricMeters = Math.max(1, params.targetFabricMeters ?? 500);
  const wastePct = Math.max(
    0,
    Math.min(50, params.wastePct ?? pattern.machine?.wastePctDefault ?? 4)
  );

  const machine = pattern.machine;
  const safety = pattern.safety || defaultSafetyConfig;
  const rows = pattern.rows || [];

  const activeBars = GUIDE_BAR_ORDER.filter((id) => Boolean(pattern.guideBars?.[id]?.active));

  const barCalculations: Partial<Record<GuideBarId, GuideBarCalculationResult>> = {};
  activeBars.forEach((id) => {
    const gb = pattern.guideBars[id];
    if (gb) {
      barCalculations[id] = calculateGuideBarMetrics(
        id,
        gb,
        rows,
        machine,
        safety,
        fabricWidthCm
      );
    }
  });

  // 1. Technical Alerts & Auto Engineering Summary
  const alerts: TechnicalAlertItem[] = [];
  const rpm = machine?.rpm || 600;
  const maxSafeRpm = safety.maxSafeRpm || 1100;
  const maxSafeJump = safety.maxSafeShoggingJump || 5;
  const maxNeedleAllowed = safety.maxAllowedNeedleNumber ?? 15;

  if (activeBars.length === 0) {
    alerts.push({
      severity: 'error',
      title: 'Aktif Tarak Bulunmuyor',
      detail: 'Örme ve tüketim hesabı için en az bir tarak aktif edilmelidir.',
    });
  }

  if (rpm > maxSafeRpm) {
    alerts.push({
      severity: 'warning',
      title: 'Emniyet Devir Sınırı Aşıldı',
      detail: `Makine hızı (${rpm} RPM), tanımlı emniyet sınırı (${maxSafeRpm} RPM) üzerinde çalışıyor.`,
    });
  }

  let maxShogJump = 0;
  let totalShogJumps = 0;
  let shogJumpCount = 0;
  let jumpBar: GuideBarId | null = null;
  let jumpCourse = 1;
  let outOfBoundsBar: GuideBarId | null = null;
  let outOfBoundsVal = 0;

  rows.forEach((r, idx) => {
    const prevR = rows[idx === 0 ? rows.length - 1 : idx - 1];
    activeBars.forEach((gbId) => {
      const cur = Number(r[gbId] ?? 0);
      const prev = Number(prevR[gbId] ?? 0);
      const delta = Math.abs(cur - prev);
      if (delta > maxShogJump) {
        maxShogJump = delta;
        jumpBar = gbId;
        jumpCourse = r.courseIndex || idx + 1;
      }
      totalShogJumps += delta;
      shogJumpCount++;
      if (cur < 0 || cur > maxNeedleAllowed) {
        outOfBoundsBar = gbId;
        outOfBoundsVal = cur;
      }
    });
  });

  const avgShogJump = shogJumpCount > 0 ? totalShogJumps / shogJumpCount : 0;
  let maxGbGap = 0;
  if (activeBars.length >= 2) {
    rows.forEach((r) => {
      for (let i = 0; i < activeBars.length - 1; i++) {
        const gap = Math.abs((r[activeBars[i]] || 0) - (r[activeBars[i + 1]] || 0));
        if (gap > maxGbGap) maxGbGap = gap;
      }
    });
  }

  let difficultyScore = 0;
  let difficultyLevel: TechnicalDifficultyMetrics['level'] = 'Veri Yok';
  let isExtremeRisk = false;
  if (rows.length > 0 && activeBars.length > 0) {
    difficultyScore = Math.min(
      100,
      Math.max(
        10,
        Math.round(
          maxShogJump * 5.5 +
            avgShogJump * 8 +
            activeBars.length * 4 +
            (rpm / 600) * 10 +
            maxGbGap * 2.5
        )
      )
    );
    if (difficultyScore >= 75 || maxShogJump >= 8) {
      difficultyLevel = 'Yüksek Risk';
      isExtremeRisk = true;
    } else if (difficultyScore >= 50 || maxShogJump >= 5) {
      difficultyLevel = 'Zor';
    } else if (difficultyScore >= 30) {
      difficultyLevel = 'Orta';
    } else {
      difficultyLevel = 'Kolay';
    }
  }

  const difficulty: TechnicalDifficultyMetrics = {
    score: difficultyScore,
    level: difficultyLevel,
    isExtremeRisk,
    maxShogJump,
    maxGbGap,
  };

  if (maxShogJump > maxSafeJump && jumpBar) {
    alerts.push({
      severity: maxShogJump >= maxSafeJump + 3 ? 'error' : 'warning',
      title: 'Yüksek Tarak Yatırma (Shogging) Atlaması',
      detail: `${jumpBar} tarağı Kurs ${jumpCourse} noktasında ${maxShogJump} iğne atlıyor (Emniyet sınırı: ${maxSafeJump} iğne).`,
    });
  }

  if (outOfBoundsBar) {
    alerts.push({
      severity: 'error',
      title: 'Rapor İğne Sınırı Dışı Hareket',
      detail: `${outOfBoundsBar} konumu (${outOfBoundsVal}), izin verilen maksimum iğne sınırını (0–${maxNeedleAllowed}) aşıyor.`,
    });
  }

  const emptyBars = activeBars.filter((id) => (barCalculations[id]?.threadingInCount ?? 0) === 0);
  if (emptyBars.length > 0 && safety.warnOnEmptyNeedleKnitting) {
    alerts.push({
      severity: 'warning',
      title: 'Boş Taar Dizilimli Aktif Tarak',
      detail: `${emptyBars.join(', ')} tarakları aktif görünüyor ancak taar diziliminde dolu iğne yok.`,
    });
  }

  if (safety.enableClashDetection && activeBars.length >= 2) {
    const repeatW = (safety.maxAllowedNeedleNumber ?? 15) + 1;
    const collisionRep = evaluateDynamicBarCollisions(
      activeBars.map((id) => ({
        id,
        threadingArray: pattern.guideBars[id]?.threadingArray || [],
      })),
      rows,
      repeatW
    );
    if (collisionRep.totalCollisions > 0) {
      const pairSummary = collisionRep.pairCollisions
        .slice(0, 2)
        .map((p) => `${p.barA}–${p.barB} (${p.count})`)
        .join(', ');
      alerts.push({
        severity: 'warning',
        title: 'Taraklar Arası İğne Çakışması',
        detail: `${collisionRep.collidingCourses}/${collisionRep.totalCourses} kursta toplam ${collisionRep.totalCollisions} çakışma (${pairSummary}).`,
      });
    }
  }

  const tensions = activeBars.map((id) => pattern.guideBars[id]?.tension || 16);
  const maxTension = tensions.length > 0 ? Math.max(...tensions) : 0;
  if (maxTension >= 28) {
    const highTensionBars = activeBars
      .filter((id) => (pattern.guideBars[id]?.tension || 16) >= 28)
      .map((id) => `${id} (${pattern.guideBars[id]?.tension} cN)`)
      .join(', ');
    alerts.push({
      severity: maxTension >= 34 ? 'error' : 'warning',
      title: maxTension >= 34 ? 'Kritik İplik Gerilimi' : 'Yüksek İplik Gerilimi',
      detail: `${highTensionBars} için ayarlanan çözgü tansiyonu güvenli aralığın üzerinde; kopma riskine karşı devri düşürün veya tansiyonu gevşetin.`,
    });
  }

  if (tensions.length >= 2) {
    const tDiff = Math.max(...tensions) - Math.min(...tensions);
    if (tDiff >= 12) {
      alerts.push({
        severity: 'warning',
        title: 'Yüksek Tarak Tansiyon Farkı',
        detail: `Aktif taraklar arasında ${tDiff} cN tansiyon farkı var; zemin ve hav dengesini kontrol edin.`,
      });
    }
  }

  if (isExtremeRisk) {
    alerts.push({
      severity: 'warning',
      title: `Yüksek Örme Zorluğu (${difficultyScore}/100 · ${difficultyLevel})`,
      detail: `Maksimum ${maxShogJump} iğne yanal atlama ve ${rpm} RPM hız kombinasyonu yüksek mekanik yük oluşturuyor; deneme üretimi öncesi devir/atlama kontrolü önerilir.`,
    });
  }

  if (alerts.length === 0) {
    alerts.push({
      severity: 'ok',
      title: 'Tüm Emniyet ve Mekanik Kontroller Uygun',
      detail: 'Tarak atlamaları, devir limiti ve taar sınırları güvenli üretim aralığında.',
    });
  }

  const totalEnds = activeBars.reduce(
    (sum, id) => sum + (barCalculations[id]?.requiredYarnCount || 0),
    0
  );
  const hasCritical = alerts.some((a) => a.severity === 'error');
  const warnCount = alerts.filter((a) => a.severity !== 'ok').length;
  const readinessStatus: TechnicalReadinessStatus = hasCritical
    ? 'blocked'
    : warnCount > 0 || difficultyScore >= 50 || isExtremeRisk || maxTension >= 28
    ? 'caution'
    : 'ready';

  const autoSummary = `${pattern.title} deseni ${machine?.gauge || 'E22'} faynda ${fabricWidthCm} cm eninde, ${activeBars.length} aktif tarak ve toplam ${totalEnds.toLocaleString('tr-TR')} çözgü teli ile ${rows.length} kursta yapılandırılmıştır. Örme zorluğu ${difficultyScore}/100 (${difficultyLevel}), maksimum yanal kayma ${maxShogJump} iğne olup ${rpm} RPM çalışma hızında ${
    readinessStatus === 'blocked'
      ? `${warnCount} kritik/önemli teknik bulgu tespit edildi; üretime geçmeden önce aşağıdaki kritik hatalar giderilmelidir.`
      : readinessStatus === 'caution'
      ? `${Math.max(1, warnCount)} dikkat edilmesi gereken risk veya gerilim bulgusu mevcut; kontrollü/koşullu üretime uygundur.`
      : 'tüm mekanik ve iplik limitleri güvenli üretim sınırları içerisindedir.'
  }`;

  // 2. Yarn Consumption & Waste
  const coursesPerCm = Math.max(1, machine?.coursesPerCm || 14);
  const gaugeNum = parseMachineGauge(machine?.gauge);
  const needlePitchMm = 25.4 / Math.max(4, gaugeNum);
  const courseHeightMm = 10 / coursesPerCm;
  const totalCoursesForOrder = targetFabricMeters * 100 * coursesPerCm;
  const beamCount = Math.max(1, machine?.beamSections || 4);

  let totalNetKg = 0;
  let totalWasteKg = 0;
  let totalGrossKg = 0;

  const barRows: TechnicalConsumptionBarRow[] = activeBars.map((gbId) => {
    const gb = pattern.guideBars[gbId];
    const calc = barCalculations[gbId];
    const dtex = gb?.dtex || 167;
    const tension = gb?.tension || 16;
    const requiredYarnCount = calc?.requiredYarnCount || 0;

    let totalLateralDelta = 0;
    let skipCount = 0;
    rows.forEach((r, idx) => {
      const nextR = rows[(idx + 1) % Math.max(1, rows.length)];
      const cur = Number(r[gbId] ?? 0);
      const nxt = Number(nextR?.[gbId] ?? cur);
      totalLateralDelta += Math.abs(nxt - cur);
      if (r.skips?.[gbId]) skipCount++;
    });

    const avgDelta = rows.length > 0 ? totalLateralDelta / rows.length : 1;
    const skipRatio = rows.length > 0 ? skipCount / rows.length : 0;

    const loopMm = (1 - skipRatio * 0.45) * (2.45 * courseHeightMm + 1.35 * needlePitchMm);
    const underlapMm = avgDelta * needlePitchMm * 0.95;
    const yarnMmPerCourse = Math.max(1.2, loopMm + underlapMm);

    const perEndMeters = (totalCoursesForOrder * yarnMmPerCourse) / 1000;
    const totalBarMeters = perEndMeters * requiredYarnCount;
    const yarnKm = totalBarMeters / 1000;

    const netKg = (totalBarMeters * dtex) / 10_000_000;
    const wasteKg = netKg * (wastePct / 100);
    const grossKg = netKg + wasteKg;

    totalNetKg += netKg;
    totalWasteKg += wasteKg;
    totalGrossKg += grossKg;

    const arr = gb?.threadingArray || [];
    return {
      gbId,
      name: gb?.name || gbId,
      color: gb?.color || '#98C1D9',
      yarnType: gb?.yarnType || 'Polyester',
      dtex,
      tension,
      requiredYarnCount,
      yarnsPerBeam: Math.round((requiredYarnCount / beamCount) * 10) / 10,
      runSummary: formatThreadingRuns(arr),
      filledCount: calc?.threadingInCount ?? arr.filter(Boolean).length,
      emptyCount: calc?.threadingOutCount ?? Math.max(0, arr.length - arr.filter(Boolean).length),
      repeatWidth: calc?.threadingRepeat ?? arr.length,
      yarnKm,
      netKg,
      wasteKg,
      grossKg,
    };
  });

  const effRatio = Math.max(0.2, Math.min(1, (machine?.efficiency || 85) / 100));
  const estProductionHours = totalCoursesForOrder / (Math.max(50, rpm) * 60 * effRatio);
  const powerKw = machine?.powerKw || 18.5;
  const loadFactor = (machine?.loadFactorPct ?? 75) / 100;
  const estEnergyKwh = estProductionHours * powerKw * loadFactor;
  const priceTry = machine?.electricityPriceTryPerKwh ?? 4.8;
  const estEnergyCostTry = estEnergyKwh * priceTry;

  const shiftH = (machine?.shiftsPerDay ?? 3) * (machine?.shiftHours ?? 8);
  const dailyMeters = Math.max(
    10,
    Math.round((Math.max(50, rpm) * 60 * shiftH * effRatio) / (coursesPerCm * 100))
  );

  return {
    activeBars,
    barCalculations,
    alerts,
    autoSummary,
    difficulty,
    readinessStatus,
    consumption: {
      barRows,
      totalNetKg,
      totalWasteKg,
      totalGrossKg,
      estProductionHours,
      estEnergyKwh,
      estEnergyCostTry,
      dailyMeters,
    },
  };
}

export function buildTechnicalDossierParamsFromPattern(params: {
  pattern: PatternData;
  fabricWidthCm: number;
  userEmail?: string;
  targetFabricMeters?: number;
  wastePct?: number;
  technicalNotes?: string;
}): TechnicalDossierPdfParams {
  const { pattern, fabricWidthCm, userEmail } = params;
  const targetFabricMeters = Math.max(1, params.targetFabricMeters ?? 500);
  const wastePct = Math.max(
    0,
    Math.min(50, params.wastePct ?? pattern.machine?.wastePctDefault ?? 4)
  );
  const analysis = computeTechnicalAnalysis({
    pattern,
    fabricWidthCm,
    targetFabricMeters,
    wastePct,
  });

  return {
    pattern,
    fabricWidthCm,
    machine: pattern.machine,
    targetFabricMeters,
    wastePct,
    estProductionHours: analysis.consumption.estProductionHours,
    estEnergyKwh: analysis.consumption.estEnergyKwh,
    estEnergyCostTry: analysis.consumption.estEnergyCostTry,
    barRows: analysis.consumption.barRows,
    totalNetKg: analysis.consumption.totalNetKg,
    totalWasteKg: analysis.consumption.totalWasteKg,
    totalGrossKg: analysis.consumption.totalGrossKg,
    alerts: analysis.alerts,
    autoSummary: analysis.autoSummary,
    technicalNotes: params.technicalNotes ?? pattern.rackNote ?? pattern.description ?? '',
    barCalculations: analysis.barCalculations,
    userEmail,
  };
}
