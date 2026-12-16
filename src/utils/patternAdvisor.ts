import { GuideBarId, PatternData, PatternRow } from '../types';
import { defaultSafetyConfig } from '../data/patternLibrary';
import {
  computeTechnicalAnalysis,
  GUIDE_BAR_ORDER,
  TechnicalAnalysisResult,
} from './technicalAnalysisHelper';
import { detectCourseClashes } from '../components/gpu/gpuUtils';

export type AdvisorSeverity = 'critical' | 'warning' | 'tip';
export type AdvisorCategory = 'speed' | 'tension' | 'clash' | 'threading' | 'efficiency';

export type AdvisorFixType =
  | 'clamp_rpm'
  | 'balance_tensions'
  | 'clamp_needles'
  | 'fill_threading_1_1'
  | 'deactivate_bar'
  | 'jump_to_course'
  | 'separate_z_layers'
  | 'enhance_color_contrast';

export interface AdvisorRecommendation {
  id: string;
  severity: AdvisorSeverity;
  category: AdvisorCategory;
  title: string;
  description: string;
  impactLabel: string;
  actionLabel: string;
  fixType: AdvisorFixType;
  targetCourseIndex?: number;
  targetGbId?: GuideBarId;
  secondaryActionLabel?: string;
  secondaryFixType?: AdvisorFixType;
  /** True when the fix can be applied safely in bulk ("Tüm Güvenli Düzeltmeleri Uygula"). */
  autoSafe?: boolean;
  /** Fix type executed during bulk Auto-Fix if primary action is navigation (e.g., jump_to_course). */
  bulkFixType?: AdvisorFixType;
}

export interface AdvisorCheckItem {
  id: string;
  category: AdvisorCategory;
  label: string;
  status: 'ok' | 'warning' | 'critical';
  metric: string;
  detail: string;
}

export interface PatternAdvisorReport {
  healthScore: number;
  status: 'ready' | 'caution' | 'critical';
  criticalCount: number;
  warningCount: number;
  tipCount: number;
  safeAutoFixCount: number;
  recommendations: AdvisorRecommendation[];
  checks: AdvisorCheckItem[];
  analysis: TechnicalAnalysisResult;
}

export interface AdvisorFixResult {
  pattern: PatternData;
  changed: boolean;
  message: string;
  jumpToCourseIndex?: number;
  targetGbId?: GuideBarId;
}

const HIGH_CONTRAST_BAR_PALETTE: Record<GuideBarId, string> = {
  GB1: '#38BDF8', // Sky blue
  GB2: '#F59E0B', // Amber gold
  GB3: '#34D399', // Emerald mint
  GB4: '#F43F5E', // Rose coral
  GB5: '#A78BFA', // Soft violet
  GB6: '#FB923C', // Warm orange
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#98C1D9').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '8').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [152, 193, 217];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function perceptualColorDistance(hexA: string, hexB: string): number {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

/**
 * 100% deterministic, instant, rule-based Warp Knitting Engineering Advisor.
 * Uses computeTechnicalAnalysis + detectCourseClashes with zero external API calls.
 * Guarantees 100% consistency between header badge count, healthScore, status, and checks.
 */
export function evaluatePatternAdvisor(params: {
  pattern: PatternData;
  fabricWidthCm: number;
  analysis?: TechnicalAnalysisResult;
}): PatternAdvisorReport {
  const { pattern, fabricWidthCm } = params;
  const analysis =
    params.analysis ??
    computeTechnicalAnalysis({
      pattern,
      fabricWidthCm,
    });

  const machine = pattern.machine;
  const safety = pattern.safety || defaultSafetyConfig;
  const rows = pattern.rows || [];
  const activeBars = analysis.activeBars;

  const recommendations: AdvisorRecommendation[] = [];

  const rpm = machine?.rpm || 600;
  const maxSafeRpm = safety.maxSafeRpm || 1100;
  const maxNeedleAllowed = safety.maxAllowedNeedleNumber ?? 15;
  const maxSafeJump = safety.maxSafeShoggingJump ?? 5;

  // Rule A: Devir (RPM) > maxSafeRpm
  let speedStatus: AdvisorCheckItem['status'] = 'ok';
  let speedDetail = `${rpm} RPM aktif çalışma hızı, emniyet limiti (${maxSafeRpm} RPM) içinde.`;
  if (rpm > maxSafeRpm) {
    const excessPct = Math.round(((rpm - maxSafeRpm) / Math.max(1, maxSafeRpm)) * 100);
    const isCritical = rpm > maxSafeRpm * 1.15;
    speedStatus = isCritical ? 'critical' : 'warning';
    speedDetail = `Emniyet sınırının %${excessPct} üzerinde (+${rpm - maxSafeRpm} RPM).`;
    recommendations.push({
      id: 'rule-speed-rpm',
      severity: isCritical ? 'critical' : 'warning',
      category: 'speed',
      title: `Makine Devri Emniyet Sınırının Üzerinde (${rpm} RPM)`,
      description: `Aktif hız (${rpm} RPM), tanımlı maksimum emniyet sınırını (${maxSafeRpm} RPM) %${excessPct} aşıyor. İplik kopuşu ve iğne yatağı ısınma riski artar.`,
      impactLabel: `Kopuş riskini azaltır · ${rpm} → ${maxSafeRpm} RPM`,
      actionLabel: `Güvenli Devre Düşür (${maxSafeRpm} RPM)`,
      fixType: 'clamp_rpm',
      autoSafe: true,
    });
  }

  // Rule B: Yüksek Tansiyon Farkı (>= 12 cN) veya Kritik Tansiyon (>= 28 cN)
  let tensionStatus: AdvisorCheckItem['status'] = 'ok';
  let tensionMetric = '—';
  let tensionDetail = 'Aktif tarak yok.';
  if (activeBars.length > 0) {
    const tensions = activeBars.map((id) => ({
      id,
      val: Number(pattern.guideBars?.[id]?.tension ?? 16),
    }));
    const minT = Math.min(...tensions.map((t) => t.val));
    const maxT = Math.max(...tensions.map((t) => t.val));
    const spread = maxT - minT;
    const highBar = tensions.reduce((acc, cur) => (cur.val > acc.val ? cur : acc), tensions[0]);

    tensionMetric = minT === maxT ? `${maxT} cN` : `${minT}–${maxT} cN (Δ${spread})`;
    tensionDetail = `${activeBars.length} aktif tarak dengeli tansiyon aralığında.`;

    if (maxT >= 28 || spread >= 12) {
      const isCrit = maxT >= 28;
      tensionStatus = isCrit ? 'critical' : 'warning';
      tensionDetail = isCrit
        ? `${highBar.id} tarağı ${maxT} cN ile kritik eşiği (28 cN) aşıyor.`
        : `Taraklar arasında Δ${spread} cN tansiyon farkı var.`;
      recommendations.push({
        id: 'rule-tension-balance',
        severity: isCrit ? 'critical' : 'warning',
        category: 'tension',
        title: isCrit
          ? `Kritik İplik Tansiyonu (${highBar.id}: ${maxT} cN)`
          : `Yüksek Tarak Tansiyon Farkı (Δ${spread} cN)`,
        description: isCrit
          ? `${highBar.id} tarağındaki ${maxT} cN tansiyon kritik eşiği (28 cN) aşıyor. Tüm aktif tarakların 16–20 cN dengeli çalışma bandına çekilmesi önerilir.`
          : `Aktif taraklar arasında ${minT}–${maxT} cN (${spread} cN fark) dengesizliği mevcut. Kumaş kenar büzülmesini ve çizgilenmeyi önlemek için tansiyonlar dengelenmeli.`,
        impactLabel: 'Dengeli 16–20 cN bandı · Kenar çekmesini önler',
        actionLabel: 'Tarak Tansiyonlarını Dengele',
        fixType: 'balance_tensions',
        targetGbId: highBar.id,
        autoSafe: true,
      });
    }
  }

  // Rule C: Rapor Sınırı Dışı İğne Değeri (< 0 veya > maxAllowedNeedleNumber)
  let outOfBoundsCount = 0;
  let firstOobCourse = -1;
  let firstOobBar: GuideBarId | undefined;
  let worstOobVal = 0;
  let minSeenNeedle = Number.POSITIVE_INFINITY;
  let maxSeenNeedle = Number.NEGATIVE_INFINITY;
  rows.forEach((row, rIdx) => {
    activeBars.forEach((gbId) => {
      const v = Number(row[gbId] ?? 0);
      if (v < minSeenNeedle) minSeenNeedle = v;
      if (v > maxSeenNeedle) maxSeenNeedle = v;
      if (v < 0 || v > maxNeedleAllowed) {
        outOfBoundsCount++;
        if (firstOobCourse === -1) {
          firstOobCourse = rIdx;
          firstOobBar = gbId;
          worstOobVal = v;
        }
      }
    });
  });

  const boundsStatus: AdvisorCheckItem['status'] = outOfBoundsCount > 0 ? 'critical' : 'ok';
  const boundsMetric =
    Number.isFinite(minSeenNeedle) && Number.isFinite(maxSeenNeedle)
      ? `${minSeenNeedle}–${maxSeenNeedle} / 0–${maxNeedleAllowed}`
      : `0–${maxNeedleAllowed}`;
  const boundsDetail =
    outOfBoundsCount > 0
      ? `${outOfBoundsCount} hücre izin verilen [0..${maxNeedleAllowed}] sınırını aşıyor.`
      : `Tüm ${rows.length} kurstaki iğne hareketleri [0..${maxNeedleAllowed}] aralığında.`;

  if (outOfBoundsCount > 0) {
    recommendations.push({
      id: 'rule-needle-bounds',
      severity: 'critical',
      category: 'clash',
      title: `Rapor Sınırı Dışı İğne Değeri (${outOfBoundsCount} hücre)`,
      description: `${firstOobBar ?? 'Tarak'} Kurs ${firstOobCourse + 1} dahil ${outOfBoundsCount} konumda 0–${maxNeedleAllowed} aralığı dışına çıkan değer (örn. ${worstOobVal}) tespit edildi.`,
      impactLabel: `Tüm değerleri [0..${maxNeedleAllowed}] aralığına sabitler`,
      actionLabel: 'Sınırlara Sabitle (Clamp)',
      fixType: 'clamp_needles',
      targetCourseIndex: firstOobCourse,
      targetGbId: firstOobBar,
      autoSafe: true,
    });
  }

  // Rule D: Boş Taar Dizilimli Aktif Tarak
  let emptyThreadingCount = 0;
  activeBars.forEach((gbId) => {
    const bar = pattern.guideBars?.[gbId];
    const threadingArr = bar?.threadingArray ?? [];
    const filledCount = threadingArr.filter(Boolean).length;
    if (threadingArr.length === 0 || filledCount === 0) {
      emptyThreadingCount++;
      recommendations.push({
        id: `rule-empty-threading-${gbId}`,
        severity: 'warning',
        category: 'threading',
        title: `${gbId} Aktif Ancak Taar Dizilimi Boş`,
        description: `${gbId} tarağı aktif işaretli fakat hiç dolu iplik gözü yok. Simülasyonda ve üretim hesabında boş geçiş oluşur.`,
        impactLabel: 'Hızlı 1 Dolu / 1 Boş taar uygular veya tarağı pasifleştirir',
        actionLabel: '1 Dolu / 1 Boş Doldur',
        fixType: 'fill_threading_1_1',
        secondaryActionLabel: 'Tarağı Pasifleştir',
        secondaryFixType: 'deactivate_bar',
        targetGbId: gbId,
        autoSafe: true,
      });
    }
  });

  if (activeBars.length === 0) {
    recommendations.push({
      id: 'rule-no-active-bars',
      severity: 'critical',
      category: 'threading',
      title: 'Hiç Aktif Tarak Seçili Değil',
      description:
        'Üretim ve simülasyon için en az bir tarak (GB1–GB6) aktif edilmelidir. Taraklar sekmesinden aktif tarakları açabilirsiniz.',
      impactLabel: 'Üretim için en az 1 aktif tarak gerekli',
      actionLabel: 'Editöre Git',
      fixType: 'jump_to_course',
      targetCourseIndex: 0,
      autoSafe: false,
    });
  }

  const totalActiveYarns = activeBars.reduce(
    (sum, id) => sum + (analysis.barCalculations[id]?.requiredYarnCount ?? 0),
    0
  );
  const threadingStatus: AdvisorCheckItem['status'] =
    activeBars.length === 0 ? 'critical' : emptyThreadingCount > 0 ? 'warning' : 'ok';
  const threadingMetric =
    activeBars.length === 0
      ? '0 Aktif Tarak'
      : `${activeBars.length - emptyThreadingCount}/${activeBars.length} Dolu`;
  const threadingDetail =
    activeBars.length === 0
      ? 'Aktif tarak tanımlı değil.'
      : emptyThreadingCount > 0
      ? `${emptyThreadingCount} aktif tarakta iplik gözü boş.`
      : `Tüm aktif tarakların taar dizilimi dolu (${totalActiveYarns.toLocaleString('tr-TR')} tel).`;

  // Rule E: Kurs Çakışmaları & Aşırı Atlama (detectCourseClashes + exact safety.maxSafeShoggingJump check)
  let firstLayerClashCourse = -1;
  let firstLayerClashSummary = '';
  let layerClashTotalCourses = 0;

  let worstJumpCourse = -1;
  let worstJumpDelta = 0;
  let worstJumpBar: GuideBarId | undefined;
  let jumpExceedCourseCount = 0;

  const scanLimit = Math.min(rows.length, 512);
  for (let rIdx = 0; rIdx < scanLimit; rIdx++) {
    const clash = detectCourseClashes(pattern, rIdx);
    if (clash.warnings.length > 0) {
      const layerWarns = clash.warnings.filter((w) => w.includes('çakışma'));
      if (layerWarns.length > 0) {
        layerClashTotalCourses++;
        if (firstLayerClashCourse === -1) {
          firstLayerClashCourse = rIdx;
          firstLayerClashSummary = layerWarns[0];
        }
      }
    }

    if (rows.length > 1) {
      const prevIdx = (rIdx - 1 + rows.length) % rows.length;
      let courseExceeds = false;
      activeBars.forEach((gbId) => {
        if (rows[rIdx]?.skips?.[gbId] || rows[prevIdx]?.skips?.[gbId]) return;
        const delta = Math.abs(Number(rows[rIdx][gbId] ?? 0) - Number(rows[prevIdx][gbId] ?? 0));
        if (delta > maxSafeJump) {
          courseExceeds = true;
          if (delta > worstJumpDelta) {
            worstJumpDelta = delta;
            worstJumpCourse = rIdx;
            worstJumpBar = gbId;
          }
        }
      });
      if (courseExceeds) {
        jumpExceedCourseCount++;
      }
    }
  }

  if (firstLayerClashCourse !== -1) {
    recommendations.push({
      id: 'rule-z-layer-clash',
      severity: 'critical',
      category: 'clash',
      title: `Aynı Katmanda Tarak Çakışması (${layerClashTotalCourses} kurs)`,
      description: `${firstLayerClashSummary}. Aynı Z katmanındaki iki tarak aynı iğneye girerek mekanik sürtünme ve iplik karışmasına yol açabilir.`,
      impactLabel: 'Her aktif tarağa benzersiz Z-Index katmanı atar',
      actionLabel: `Kurs ${firstLayerClashCourse + 1}'e Git`,
      fixType: 'jump_to_course',
      secondaryActionLabel: 'Katmanları (Z-Index) Ayır',
      secondaryFixType: 'separate_z_layers',
      targetCourseIndex: firstLayerClashCourse,
      autoSafe: true,
      bulkFixType: 'separate_z_layers',
    });
  } else {
    // Also surface dynamic bar collisions from technical analysis if Z-index clash wasn't raised
    const dynCollisionAlert = analysis.alerts.find(
      (a) => a.title.toLowerCase().includes('çakışma')
    );
    if (dynCollisionAlert && dynCollisionAlert.severity !== 'ok') {
      const isCrit = dynCollisionAlert.severity === 'error';
      recommendations.push({
        id: 'rule-dynamic-bar-collision',
        severity: isCrit ? 'critical' : 'warning',
        category: 'clash',
        title: dynCollisionAlert.title,
        description: dynCollisionAlert.detail,
        impactLabel: 'Tarak katmanlarını (Z-Index) ve kurs geçişlerini ayrıştırır',
        actionLabel: 'Katmanları (Z-Index) Ayır',
        fixType: 'separate_z_layers',
        secondaryActionLabel: 'Editöre Git',
        secondaryFixType: 'jump_to_course',
        targetCourseIndex: 0,
        autoSafe: true,
      });
    }
  }

  if (worstJumpCourse !== -1 && worstJumpDelta > maxSafeJump) {
    recommendations.push({
      id: 'rule-shogging-jump',
      severity: worstJumpDelta >= maxSafeJump + 4 ? 'critical' : 'warning',
      category: 'clash',
      title: `Aşırı Yanal Atlama (${worstJumpBar ?? 'Tarak'}: ±${worstJumpDelta} İğne)`,
      description: `Kurs ${worstJumpCourse + 1} dahil ${jumpExceedCourseCount} kursta emniyet sınırı olan ±${maxSafeJump} iğne üstünde atlama var. İlgili kursu editörde yumuşatabilirsiniz.`,
      impactLabel: `Kurs ${worstJumpCourse + 1}'i editörde vurgular`,
      actionLabel: `Kurs ${worstJumpCourse + 1}'e Git`,
      fixType: 'jump_to_course',
      targetCourseIndex: worstJumpCourse,
      targetGbId: worstJumpBar,
      autoSafe: false,
    });
  }

  const hasLayerClash =
    firstLayerClashCourse !== -1 ||
    recommendations.some((r) => r.id === 'rule-dynamic-bar-collision');
  const hasJumpIssue = worstJumpCourse !== -1 && worstJumpDelta > maxSafeJump;
  const clashStatus: AdvisorCheckItem['status'] =
    firstLayerClashCourse !== -1 ||
    recommendations.some((r) => r.id === 'rule-dynamic-bar-collision' && r.severity === 'critical') ||
    (hasJumpIssue && worstJumpDelta >= maxSafeJump + 4)
      ? 'critical'
      : hasLayerClash || hasJumpIssue
      ? 'warning'
      : 'ok';
  const clashMetric = `±${analysis.difficulty.maxShogJump} İğne · ${
    firstLayerClashCourse !== -1 ? `${layerClashTotalCourses} Çakışma` : '0 Çakışma'
  }`;
  const clashDetail = hasLayerClash
    ? 'Tarak katmanlarında çakışma riski tespit edildi.'
    : hasJumpIssue
    ? `${jumpExceedCourseCount} kursta ±${maxSafeJump} iğne sınırını aşan atlama var.`
    : `Maksimum yanal kayma (±${analysis.difficulty.maxShogJump} İğne) limit (±${maxSafeJump}) içinde ve çakışma yok.`;

  // Rule F: Tarak Renk Kontrastı İyileştirme (Verimlilik / Okunabilirlik İpucu)
  if (activeBars.length >= 2) {
    let minColorDist = Infinity;
    let closePair: [GuideBarId, GuideBarId] | null = null;
    for (let i = 0; i < activeBars.length; i++) {
      for (let j = i + 1; j < activeBars.length; j++) {
        const a = activeBars[i];
        const b = activeBars[j];
        const dist = perceptualColorDistance(
          pattern.guideBars[a]?.color || '#98C1D9',
          pattern.guideBars[b]?.color || '#98C1D9'
        );
        if (dist < minColorDist) {
          minColorDist = dist;
          closePair = [a, b];
        }
      }
    }
    if (minColorDist < 72 && closePair) {
      recommendations.push({
        id: 'rule-color-contrast',
        severity: 'tip',
        category: 'efficiency',
        title: `Düşük Tarak Renk Kontrastı (${closePair[0]} & ${closePair[1]})`,
        description: `${closePair[0]} ve ${closePair[1]} taraklarının iplik renkleri 2D/3D simülasyonda birbirine çok yakın görünüyor. Yüksek kontrastlı palete geçerek katmanları anında ayırt edebilirsiniz.`,
        impactLabel: '2D & 3D simülasyon okunabilirliğini artırır',
        actionLabel: 'Tarak Renk Kontrastını İyileştir',
        fixType: 'enhance_color_contrast',
        autoSafe: true,
      });
    }
  }

  // Rule G: Yüksek Örme Zorluğu (computeTechnicalAnalysis difficulty score >= 50)
  const diffScore = analysis.difficulty.score;
  let difficultyStatus: AdvisorCheckItem['status'] = 'ok';
  let difficultyDetail = `Örme zorluk endeksi ${diffScore}/100 (${analysis.difficulty.level}) — stabil seri üretim bandında.`;
  if (diffScore >= 50 || analysis.difficulty.isExtremeRisk) {
    const isExtreme = analysis.difficulty.isExtremeRisk || diffScore >= 75;
    difficultyStatus = 'warning';
    difficultyDetail = `Örme zorluğu ${diffScore}/100 (${analysis.difficulty.level}): Maks ±${analysis.difficulty.maxShogJump} iğne kayma ve ${activeBars.length} aktif tarak yoğunluğu.`;
    recommendations.push({
      id: 'rule-knitting-difficulty',
      severity: isExtreme ? 'warning' : 'tip',
      category: 'efficiency',
      title: `Yüksek Örme Zorluğu (${diffScore}/100 · ${analysis.difficulty.level})`,
      description: `Desende ${activeBars.length} aktif tarak, maks ±${analysis.difficulty.maxShogJump} iğne yatırma ve ${analysis.difficulty.maxGbGap} iğne tarak aralığı bulunuyor. Makine başlangıcında düşük devirle test etmeniz ve iplik gerginliğini kontrol etmeniz önerilir.`,
      impactLabel: `Örme zorluğu ${diffScore}/100 · Detaylı inceleme önerilir`,
      actionLabel: worstJumpCourse !== -1 ? `Kurs ${worstJumpCourse + 1}'i İncele` : 'Editörde İncele',
      fixType: 'jump_to_course',
      targetCourseIndex: worstJumpCourse !== -1 ? worstJumpCourse : 0,
      targetGbId: worstJumpBar ?? activeBars[0],
      autoSafe: false,
    });
  }

  // Build 6 live engineering check items (always populated & 100% synced with recommendations)
  const checks: AdvisorCheckItem[] = [
    {
      id: 'check-speed',
      category: 'speed',
      label: 'Makine Devri (RPM)',
      status: speedStatus,
      metric: `${rpm} / ${maxSafeRpm} RPM`,
      detail: speedDetail,
    },
    {
      id: 'check-tension',
      category: 'tension',
      label: 'Tarak Tansiyon Dengesi',
      status: tensionStatus,
      metric: tensionMetric,
      detail: tensionDetail,
    },
    {
      id: 'check-bounds',
      category: 'clash',
      label: 'İğne & Rapor Sınırları',
      status: boundsStatus,
      metric: boundsMetric,
      detail: boundsDetail,
    },
    {
      id: 'check-threading',
      category: 'threading',
      label: 'Taar Dizilimi & Tel',
      status: threadingStatus,
      metric: threadingMetric,
      detail: threadingDetail,
    },
    {
      id: 'check-clash',
      category: 'clash',
      label: 'Z Katman & Yanal Atlama',
      status: clashStatus,
      metric: clashMetric,
      detail: clashDetail,
    },
    {
      id: 'check-difficulty',
      category: 'efficiency',
      label: 'Örme Zorluk Endeksi',
      status: difficultyStatus,
      metric: `${diffScore}/100 (${analysis.difficulty.level})`,
      detail: difficultyDetail,
    },
  ];

  // Sort: critical first, then warning, then tip
  const severityRank: Record<AdvisorSeverity, number> = {
    critical: 0,
    warning: 1,
    tip: 2,
  };
  recommendations.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  const criticalCount = recommendations.filter((r) => r.severity === 'critical').length;
  const warningCount = recommendations.filter((r) => r.severity === 'warning').length;
  const tipCount = recommendations.filter((r) => r.severity === 'tip').length;
  const safeAutoFixCount = recommendations.filter((r) => r.autoSafe).length;

  // Deterministic Health Score (0..100) — strictly aligned with recommendations
  let score = 100;
  score -= criticalCount * 22;
  score -= warningCount * 10;
  score -= tipCount * 4;
  if (criticalCount > 0) score = Math.min(score, 74);
  else if (warningCount > 0) score = Math.min(score, 89);
  else if (tipCount > 0) score = Math.min(score, 96);
  if (activeBars.length === 0) score = Math.min(score, 35);
  const healthScore = Math.max(8, Math.min(100, Math.round(score)));

  // Strictly derive status from actual recommendations so badge, score ring, and list NEVER contradict
  const status: PatternAdvisorReport['status'] =
    criticalCount > 0
      ? 'critical'
      : warningCount > 0 || tipCount > 0
      ? 'caution'
      : 'ready';

  return {
    healthScore,
    status,
    criticalCount,
    warningCount,
    tipCount,
    safeAutoFixCount,
    recommendations,
    checks,
    analysis,
  };
}

function executeSingleFix(
  pattern: PatternData,
  fixType: AdvisorFixType,
  rec: AdvisorRecommendation
): AdvisorFixResult {
  const safety = pattern.safety || defaultSafetyConfig;
  const activeBars = GUIDE_BAR_ORDER.filter((id) => Boolean(pattern.guideBars?.[id]?.active));

  switch (fixType) {
    case 'clamp_rpm': {
      const targetRpm = safety.maxSafeRpm || 1100;
      if ((pattern.machine?.rpm || 600) <= targetRpm) {
        return { pattern, changed: false, message: 'Makine devri zaten güvenli aralıkta.' };
      }
      return {
        pattern: {
          ...pattern,
          machine: {
            ...pattern.machine,
            rpm: targetRpm,
          },
        },
        changed: true,
        message: `Makine devri ${targetRpm} RPM emniyet sınırına çekildi.`,
      };
    }

    case 'balance_tensions': {
      const nextGuideBars = { ...pattern.guideBars };
      // Distribute gently between 16 cN and 20 cN across active bars (front bars slightly lower, back ground bars slightly firmer)
      const count = Math.max(1, activeBars.length);
      activeBars.forEach((gbId, idx) => {
        const balanced =
          count === 1 ? 18 : Math.round(16 + (idx / (count - 1)) * 4);
        nextGuideBars[gbId] = {
          ...nextGuideBars[gbId],
          tension: balanced,
        };
      });
      return {
        pattern: {
          ...pattern,
          guideBars: nextGuideBars,
        },
        changed: true,
        message: `${activeBars.length} aktif tarağın tansiyonu 16–20 cN güvenli bandına dengelendi.`,
      };
    }

    case 'clamp_needles': {
      const maxNeedle = safety.maxAllowedNeedleNumber ?? 15;
      let clampedCells = 0;
      const nextRows: PatternRow[] = (pattern.rows || []).map((row) => {
        let rowModified = false;
        const copy: PatternRow = { ...row };
        activeBars.forEach((gbId) => {
          const val = Number(copy[gbId] ?? 0);
          const clamped = Math.max(0, Math.min(maxNeedle, val));
          if (clamped !== val) {
            copy[gbId] = clamped;
            clampedCells++;
            rowModified = true;
          }
        });
        return rowModified ? copy : row;
      });
      return {
        pattern: {
          ...pattern,
          rows: nextRows,
        },
        changed: clampedCells > 0,
        message: `${clampedCells} hücre 0–${maxNeedle} iğne aralığına sabitlendi.`,
      };
    }

    case 'fill_threading_1_1': {
      const gbId = rec.targetGbId;
      if (!gbId || !pattern.guideBars?.[gbId]) {
        return { pattern, changed: false, message: 'Hedef tarak bulunamadı.' };
      }
      const existingLen = pattern.guideBars[gbId].threadingArray?.length || 16;
      const len = Math.max(8, existingLen);
      const nextThreading = Array.from({ length: len }, (_, i) => i % 2 === 0);
      return {
        pattern: {
          ...pattern,
          guideBars: {
            ...pattern.guideBars,
            [gbId]: {
              ...pattern.guideBars[gbId],
              threading: '1 Dolu / 1 Boş',
              threadingArray: nextThreading,
            },
          },
        },
        changed: true,
        message: `${gbId} tarağına 1 Dolu / 1 Boş taar dizilimi uygulandı.`,
      };
    }

    case 'deactivate_bar': {
      const gbId = rec.targetGbId;
      if (!gbId || !pattern.guideBars?.[gbId]) {
        return { pattern, changed: false, message: 'Hedef tarak bulunamadı.' };
      }
      return {
        pattern: {
          ...pattern,
          guideBars: {
            ...pattern.guideBars,
            [gbId]: {
              ...pattern.guideBars[gbId],
              active: false,
            },
          },
        },
        changed: true,
        message: `${gbId} tarağı pasifleştirildi.`,
      };
    }

    case 'separate_z_layers': {
      const nextGuideBars = { ...pattern.guideBars };
      GUIDE_BAR_ORDER.forEach((gbId, idx) => {
        if (nextGuideBars[gbId]) {
          nextGuideBars[gbId] = {
            ...nextGuideBars[gbId],
            zIndex: idx + 1,
          };
        }
      });
      return {
        pattern: {
          ...pattern,
          guideBars: nextGuideBars,
        },
        changed: true,
        message: 'Tüm tarakların Z-Index katmanları 1–6 aralığında ayrıştırıldı.',
      };
    }

    case 'enhance_color_contrast': {
      const nextGuideBars = { ...pattern.guideBars };
      activeBars.forEach((gbId) => {
        if (nextGuideBars[gbId]) {
          nextGuideBars[gbId] = {
            ...nextGuideBars[gbId],
            color: HIGH_CONTRAST_BAR_PALETTE[gbId],
          };
        }
      });
      return {
        pattern: {
          ...pattern,
          guideBars: nextGuideBars,
        },
        changed: true,
        message: 'Aktif taraklara yüksek kontrastlı mühendislik renk paleti atandı.',
      };
    }

    case 'jump_to_course': {
      return {
        pattern,
        changed: false,
        message: `Editörde Kurs ${(rec.targetCourseIndex ?? 0) + 1} seçildi.`,
        jumpToCourseIndex: rec.targetCourseIndex ?? 0,
        targetGbId: rec.targetGbId,
      };
    }
  }
}

export function applyAdvisorFix(
  pattern: PatternData,
  recommendation: AdvisorRecommendation,
  useSecondary = false
): AdvisorFixResult {
  const fixType =
    useSecondary && recommendation.secondaryFixType
      ? recommendation.secondaryFixType
      : recommendation.fixType;
  return executeSingleFix(pattern, fixType, recommendation);
}

export function applyAllSafeAdvisorFixes(
  pattern: PatternData,
  report: PatternAdvisorReport
): { pattern: PatternData; appliedCount: number; summary: string } {
  let working = pattern;
  let appliedCount = 0;

  for (const rec of report.recommendations) {
    if (!rec.autoSafe) continue;
    const targetFixType = rec.bulkFixType ?? rec.fixType;
    if (targetFixType === 'jump_to_course') continue;
    const res = executeSingleFix(working, targetFixType, rec);
    if (res.changed) {
      working = res.pattern;
      appliedCount++;
    }
  }

  return {
    pattern: working,
    appliedCount,
    summary:
      appliedCount > 0
        ? `${appliedCount} güvenli mühendislik düzeltmesi tek tıkla uygulandı.`
        : 'Uygulanacak ek güvenli düzeltme bulunmuyor.',
  };
}
