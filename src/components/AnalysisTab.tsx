import React, { useMemo, useState, useEffect } from 'react';
import { PatternData, MachineProfile, GuideBarId } from '../types';
import { PatternSummaryPanel } from './PatternSummaryPanel';
import { FabricTensionChart } from './FabricTensionChart';
import { CadWorkspaceLayout, CadSidebarSection } from './ui/StudioPrimitives';
import { NumericInput } from './common/NumericInput';
import { defaultSafetyConfig } from '../data/patternLibrary';
import {
  calculateGuideBarMetrics,
  evaluateDynamicBarCollisions,
  formatThreadingRuns,
  parseMachineGauge,
} from '../utils/fabricCalculator';
import {
  buildTechnicalDossierPdf,
  TechnicalAlertItem,
  TechnicalConsumptionBarRow,
} from '../utils/technicalReportPdf';
import {
  BarChart3,
  Activity,
  LayoutGrid,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Scale,
  FileText,
  Download,
  Share2,
  Loader2,
  Zap,
} from 'lucide-react';

interface AnalysisTabProps {
  pattern: PatternData;
  fabricWidthCm?: number;
  onChangeMachine?: (machine: MachineProfile) => void;
  onOpenSafetySettings?: () => void;
}

type AnalysisSectionFilter = 'all' | 'summary' | 'consumption' | 'tension' | 'report';

const GUIDE_BAR_ORDER: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];

export const AnalysisTab: React.FC<AnalysisTabProps> = ({
  pattern,
  fabricWidthCm = 410,
  onChangeMachine,
  onOpenSafetySettings,
}) => {
  const [sectionFilter, setSectionFilter] = useState<AnalysisSectionFilter>('all');
  const [targetFabricMeters, setTargetFabricMeters] = useState<number>(500);
  const [wastePct, setWastePct] = useState<number>(
    pattern.machine?.wastePctDefault ?? 4
  );
  const [technicalNotes, setTechnicalNotes] = useState<string>(
    () => pattern.rackNote || pattern.description || ''
  );
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  useEffect(() => {
    setWastePct(pattern.machine?.wastePctDefault ?? 4);
    setTechnicalNotes(pattern.rackNote || pattern.description || '');
  }, [pattern.id, pattern.machine?.wastePctDefault, pattern.rackNote, pattern.description]);

  const machine = pattern.machine;
  const safety = pattern.safety || defaultSafetyConfig;
  const rows = pattern.rows || [];

  const activeBars = useMemo(
    () => GUIDE_BAR_ORDER.filter((id) => Boolean(pattern.guideBars?.[id]?.active)),
    [pattern.guideBars]
  );

  const barCalculations = useMemo(() => {
    const map: Partial<Record<GuideBarId, ReturnType<typeof calculateGuideBarMetrics>>> = {};
    activeBars.forEach((id) => {
      const gb = pattern.guideBars[id];
      if (gb) {
        map[id] = calculateGuideBarMetrics(
          id,
          gb,
          rows,
          machine,
          safety,
          fabricWidthCm
        );
      }
    });
    return map;
  }, [activeBars, pattern.guideBars, rows, machine, safety, fabricWidthCm]);

  // 1. Teknik Uyarılar & Otomatik Özet
  const { alerts, autoSummary } = useMemo(() => {
    const list: TechnicalAlertItem[] = [];
    const rpm = machine?.rpm || 600;
    const maxSafeRpm = safety.maxSafeRpm || 1100;
    const maxSafeJump = safety.maxSafeShoggingJump || 5;
    const maxNeedleAllowed = safety.maxAllowedNeedleNumber ?? 15;

    if (activeBars.length === 0) {
      list.push({
        severity: 'error',
        title: 'Aktif Tarak Bulunmuyor',
        detail: 'Örme ve tüketim hesabı için en az bir tarak aktif edilmelidir.',
      });
    }

    if (rpm > maxSafeRpm) {
      list.push({
        severity: 'warning',
        title: 'Emniyet Devir Sınırı Aşıldı',
        detail: `Makine hızı (${rpm} RPM), tanımlı emniyet sınırı (${maxSafeRpm} RPM) üzerinde çalışıyor.`,
      });
    }

    let maxShogJump = 0;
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
        if (cur < 0 || cur > maxNeedleAllowed) {
          outOfBoundsBar = gbId;
          outOfBoundsVal = cur;
        }
      });
    });

    if (maxShogJump > maxSafeJump && jumpBar) {
      list.push({
        severity: maxShogJump >= maxSafeJump + 3 ? 'error' : 'warning',
        title: 'Yüksek Tarak Yatırma (Shogging) Atlaması',
        detail: `${jumpBar} tarağı Kurs ${jumpCourse} noktasında ${maxShogJump} iğne atlıyor (Emniyet sınırı: ${maxSafeJump} iğne).`,
      });
    }

    if (outOfBoundsBar) {
      list.push({
        severity: 'error',
        title: 'Rapor İğne Sınırı Dışı Hareket',
        detail: `${outOfBoundsBar} konumu (${outOfBoundsVal}), izin verilen maksimum iğne sınırını (0–${maxNeedleAllowed}) aşıyor.`,
      });
    }

    const emptyBars = activeBars.filter((id) => (barCalculations[id]?.threadingInCount ?? 0) === 0);
    if (emptyBars.length > 0 && safety.warnOnEmptyNeedleKnitting) {
      list.push({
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
        list.push({
          severity: 'warning',
          title: 'Taraklar Arası İğne Çakışması',
          detail: `${collisionRep.collidingCourses}/${collisionRep.totalCourses} kursta toplam ${collisionRep.totalCollisions} çakışma (${pairSummary}).`,
        });
      }
    }

    const tensions = activeBars.map((id) => pattern.guideBars[id]?.tension || 16);
    if (tensions.length >= 2) {
      const tDiff = Math.max(...tensions) - Math.min(...tensions);
      if (tDiff >= 12) {
        list.push({
          severity: 'warning',
          title: 'Yüksek Tarak Tansiyon Farkı',
          detail: `Aktif taraklar arasında ${tDiff} cN tansiyon farkı var; zemin ve hav dengesini kontrol edin.`,
        });
      }
    }

    if (list.length === 0) {
      list.push({
        severity: 'ok',
        title: 'Tüm Emniyet ve Mekanik Kontroller Uygun',
        detail: 'Tarak atlamaları, devir limiti ve taar sınırları güvenli üretim aralığında.',
      });
    }

    const totalEnds = activeBars.reduce(
      (sum, id) => sum + (barCalculations[id]?.requiredYarnCount || 0),
      0
    );
    const hasCritical = list.some((a) => a.severity === 'error');
    const warnCount = list.filter((a) => a.severity !== 'ok').length;
    const summaryText = `${pattern.title} deseni ${machine?.gauge || 'E22'} faynda ${fabricWidthCm} cm eninde, ${activeBars.length} aktif tarak ve toplam ${totalEnds.toLocaleString('tr-TR')} çözgü teli ile ${rows.length} kursta yapılandırılmıştır. Maksimum yanal kayma ${maxShogJump} iğne olup ${rpm} RPM çalışma hızında ${
      hasCritical
        ? `${warnCount} kritik/önemli teknik bulgu tespit edildi; üretime geçmeden önce aşağıdaki uyarılar giderilmelidir.`
        : warnCount > 0
        ? `${warnCount} dikkat edilmesi gereken teknik uyarı bulunmaktadır; standart kontrolle üretime uygundur.`
        : 'tüm mekanik ve iplik limitleri güvenli üretim sınırları içerisindedir.'
    }`;

    return { alerts: list, autoSummary: summaryText };
  }, [activeBars, barCalculations, fabricWidthCm, machine?.gauge, machine?.rpm, pattern.guideBars, pattern.title, rows, safety]);

  // 2. İplik Tüketim & Fire Hesabı
  const consumption = useMemo(() => {
    const safeMeters = Math.max(1, targetFabricMeters || 100);
    const safeWaste = Math.max(0, Math.min(50, wastePct || 0));
    const coursesPerCm = Math.max(1, machine?.coursesPerCm || 14);
    const gaugeNum = parseMachineGauge(machine?.gauge);
    const needlePitchMm = 25.4 / Math.max(4, gaugeNum);
    const courseHeightMm = 10 / coursesPerCm;
    const totalCoursesForOrder = safeMeters * 100 * coursesPerCm;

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

      // Average lateral shog movement & skip ratio across pattern rows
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

      // Loop + underlap yarn length per course in mm (skips consume less loop head)
      const loopMm = (1 - skipRatio * 0.45) * (2.45 * courseHeightMm + 1.35 * needlePitchMm);
      const underlapMm = avgDelta * needlePitchMm * 0.95;
      const yarnMmPerCourse = Math.max(1.2, loopMm + underlapMm);

      const perEndMeters = (totalCoursesForOrder * yarnMmPerCourse) / 1000;
      const totalBarMeters = perEndMeters * requiredYarnCount;
      const yarnKm = totalBarMeters / 1000;

      // 1 dtex = 1 g per 10,000 m = 1e-7 kg/m
      const netKg = (totalBarMeters * dtex) / 10_000_000;
      const wasteKg = netKg * (safeWaste / 100);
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

    const rpm = Math.max(50, machine?.rpm || 600);
    const effRatio = Math.max(0.2, Math.min(1, (machine?.efficiency || 85) / 100));
    const estProductionHours = totalCoursesForOrder / (rpm * 60 * effRatio);
    const powerKw = machine?.powerKw || 18.5;
    const loadFactor = (machine?.loadFactorPct ?? 75) / 100;
    const estEnergyKwh = estProductionHours * powerKw * loadFactor;
    const priceTry = machine?.electricityPriceTryPerKwh ?? 4.8;
    const estEnergyCostTry = estEnergyKwh * priceTry;

    // 1 daily output meters for quick preset button
    const shiftH = (machine?.shiftsPerDay ?? 3) * (machine?.shiftHours ?? 8);
    const dailyMeters = Math.max(
      10,
      Math.round((rpm * 60 * shiftH * effRatio) / (coursesPerCm * 100))
    );

    return {
      barRows,
      totalNetKg,
      totalWasteKg,
      totalGrossKg,
      estProductionHours,
      estEnergyKwh,
      estEnergyCostTry,
      dailyMeters,
    };
  }, [activeBars, barCalculations, machine, pattern.guideBars, rows, targetFabricMeters, wastePct]);

  const handleGenerateTechnicalPdf = async (mode: 'download' | 'share') => {
    setIsExportingPdf(true);
    setReportNotice(null);
    try {
      const blob = await buildTechnicalDossierPdf({
        pattern,
        fabricWidthCm,
        machine,
        targetFabricMeters,
        wastePct,
        estProductionHours: consumption.estProductionHours,
        estEnergyKwh: consumption.estEnergyKwh,
        estEnergyCostTry: consumption.estEnergyCostTry,
        barRows: consumption.barRows,
        totalNetKg: consumption.totalNetKg,
        totalWasteKg: consumption.totalWasteKg,
        totalGrossKg: consumption.totalGrossKg,
        alerts,
        autoSummary,
        technicalNotes,
        barCalculations,
      });

      const fileName = `${(pattern.title || 'desen')
        .toLowerCase()
        .replace(/[^a-z0-9ğüşöçıİĞÜŞÖÇ]+/gi, '_')}_teknik_rapor.pdf`;

      if (mode === 'share' && typeof navigator !== 'undefined' && navigator.share) {
        const file = new File([blob], fileName, { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `${pattern.title} — Teknik Mühendislik Raporu`,
            text: `${machine.gauge} · ${fabricWidthCm} cm · ${consumption.totalGrossKg.toFixed(1)} kg toplam iplik`,
            files: [file],
          });
          setReportNotice('Teknik rapor paylaşıldı.');
          return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      setReportNotice(`Teknik rapor PDF olarak indirildi (${fileName}).`);
    } catch (err) {
      console.error('Technical PDF generation failed', err);
      setReportNotice('PDF oluşturulurken hata oluştu.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const analysisSidebar = (
    <>
      <CadSidebarSection title="Analiz Görünümü">
        <div className="space-y-1">
          {(
            [
              { id: 'all', label: 'Bütünsel Görünüm', icon: LayoutGrid },
              { id: 'summary', label: 'Özet & Teknik Uyarılar', icon: BarChart3 },
              { id: 'consumption', label: 'İplik Tüketimi & Fire', icon: Scale },
              { id: 'tension', label: 'Gerilim & Devir Grafiği', icon: Activity },
              { id: 'report', label: 'Otomatik Teknik Rapor', icon: FileText },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = sectionFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSectionFilter(item.id)}
                className={`w-full h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'bg-[#151B26] hover:bg-[#293241] text-[#A7B7CC] hover:text-[#F1F5F9] border border-[#324056]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Desen & Makine Özeti">
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Desen</span>
            <span className="text-[#E0FBFC] font-semibold truncate max-w-[140px]" title={pattern.title}>
              {pattern.title}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Makine Fayn</span>
            <span className="font-mono text-[#F1F5F9] tabular-nums">
              {machine?.gauge || 'E22'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Kumaş Eni</span>
            <span className="font-mono text-[#F1F5F9] tabular-nums">{fabricWidthCm} cm</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Kurs Sayısı</span>
            <span className="font-mono text-[#F1F5F9] tabular-nums">{rows.length}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Aktif Tarak</span>
            <span className="font-mono text-[#98C1D9] tabular-nums">
              {activeBars.length} / {GUIDE_BAR_ORDER.length}
            </span>
          </div>
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Aktif Taraklar">
        {activeBars.length === 0 ? (
          <p className="text-xs text-[#7C90AA]">Aktif tarak bulunmuyor.</p>
        ) : (
          <div className="space-y-1">
            {activeBars.map((id) => {
              const bar = pattern.guideBars[id];
              return (
                <div
                  key={id}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#151B26] border border-[#324056]/80 text-xs"
                >
                  <span className="flex items-center gap-1.5 font-mono font-bold text-[#F1F5F9]">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: bar?.color || '#98C1D9' }}
                    />
                    <span>{id}</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#98C1D9] tabular-nums truncate">
                    {bar?.dtex ? `${bar.dtex} dtex` : bar?.yarnType || 'Standart'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </CadSidebarSection>

      {onOpenSafetySettings && (
        <CadSidebarSection title="Emniyet & Limitler">
          <button
            type="button"
            onClick={onOpenSafetySettings}
            className="w-full h-8 px-2.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#3B4C66] text-[#E0FBFC] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Emniyet Ayarları</span>
          </button>
        </CadSidebarSection>
      )}
    </>
  );

  const errorCount = alerts.filter((a) => a.severity === 'error').length;
  const warningCount = alerts.filter((a) => a.severity === 'warning').length;

  return (
    <CadWorkspaceLayout
      title="Desen Analizi & Mühendislik"
      subtitle="Uyarılar, iplik tüketimi, gerilim & teknik rapor"
      meta={`${machine?.gauge || 'E22'} · ${fabricWidthCm} cm · ${rows.length}K · ${consumption.totalGrossKg.toFixed(1)} kg`}
      sidebar={analysisSidebar}
      mobileTriggerLabel="Analiz Paneli"
    >
      <div className="space-y-4 font-sans">
        {(sectionFilter === 'all' || sectionFilter === 'summary') && (
          <>
            <PatternSummaryPanel
              pattern={pattern}
              fabricWidthCm={fabricWidthCm}
              onOpenSafetySettings={onOpenSafetySettings}
            />

            {/* Teknik Uyarılar & Otomatik Özet */}
            <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#253042]">
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    className={`w-4 h-4 ${
                      errorCount > 0
                        ? 'text-rose-400'
                        : warningCount > 0
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  />
                  <h2 className="text-sm font-bold text-[#F1F5F9]">
                    Teknik Uyarılar ve Otomatik Mühendislik Özeti
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono">
                  {errorCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-rose-950/70 border border-rose-700 text-rose-300 font-bold">
                      {errorCount} Kritik
                    </span>
                  )}
                  {warningCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-700 text-amber-300 font-bold">
                      {warningCount} Uyarı
                    </span>
                  )}
                  {errorCount === 0 && warningCount === 0 && (
                    <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-700 text-emerald-300 font-bold">
                      Üretime Hazır
                    </span>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#151B26] border border-[#253042] text-xs text-[#E0FBFC] leading-relaxed">
                {autoSummary}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {alerts.map((al, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-lg border flex items-start gap-2.5 text-xs ${
                      al.severity === 'error'
                        ? 'bg-rose-950/35 border-rose-700/70 text-rose-100'
                        : al.severity === 'warning'
                        ? 'bg-amber-950/35 border-amber-700/70 text-amber-100'
                        : 'bg-emerald-950/30 border-emerald-700/60 text-emerald-100'
                    }`}
                  >
                    {al.severity === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          al.severity === 'error' ? 'text-rose-400' : 'text-amber-400'
                        }`}
                      />
                    )}
                    <div className="space-y-0.5">
                      <div className="font-bold">{al.title}</div>
                      <div className="text-[11px] opacity-90 leading-relaxed">{al.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {/* İplik Tüketim Hesaplayıcısı */}
        {(sectionFilter === 'all' || sectionFilter === 'consumption') && (
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#253042]">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#98C1D9]" />
                <div>
                  <h2 className="text-sm font-bold text-[#F1F5F9]">
                    İplik Tüketim &amp; Fire Hesaplayıcısı
                  </h2>
                  <p className="text-[11px] text-[#A7B7CC]">
                    Aktif tarak tel sayıları, dtex, kurs/cm sıklığı ve atlama hareketinden metraj ve ağırlık hesabı
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] text-[#98C1D9]">
                {machine?.coursesPerCm || 14} kurs/cm · {machine?.gauge || 'E22'}
              </span>
            </div>

            {/* Inputs Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#151B26] border border-[#253042] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold text-[#F1F5F9]">
                    Hedef Kumaş Metrajı (m)
                  </label>
                  <div className="flex items-center gap-1">
                    {[100, 500, 1000].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setTargetFabricMeters(m)}
                        className={`px-2 py-0.5 rounded font-mono text-[10px] border cursor-pointer ${
                          targetFabricMeters === m
                            ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                            : 'bg-[#1D2432] text-[#A7B7CC] border-[#324056]'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setTargetFabricMeters(consumption.dailyMeters)}
                      className={`px-2 py-0.5 rounded font-mono text-[10px] border cursor-pointer ${
                        targetFabricMeters === consumption.dailyMeters
                          ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                          : 'bg-[#1D2432] text-[#98C1D9] border-[#324056]'
                      }`}
                      title="Makine hızı ve vardiya ayarına göre 1 günlük tahmini üretim metrajı"
                    >
                      1 Gün ({consumption.dailyMeters}m)
                    </button>
                  </div>
                </div>
                <NumericInput
                  value={targetFabricMeters}
                  min={1}
                  max={500000}
                  integer
                  fallbackValue={500}
                  onChange={setTargetFabricMeters}
                  ariaLabel="Hedef Kumaş Metrajı"
                  className="w-full h-9 bg-[#10151F] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 font-mono font-bold text-sm text-[#E0FBFC] focus:outline-none"
                />
              </div>

              <div className="p-3 rounded-lg bg-[#151B26] border border-[#253042] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold text-[#F1F5F9]">Fire Oranı (%)</label>
                  <div className="flex items-center gap-1">
                    {[0, 3, 5, 8].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setWastePct(pct)}
                        className={`px-2 py-0.5 rounded font-mono text-[10px] border cursor-pointer ${
                          wastePct === pct
                            ? 'bg-[#EE6C4D] text-white border-[#EE6C4D]'
                            : 'bg-[#1D2432] text-[#A7B7CC] border-[#324056]'
                        }`}
                      >
                        %{pct}
                      </button>
                    ))}
                    {onChangeMachine && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeMachine({
                            ...machine,
                            wastePctDefault: wastePct,
                          })
                        }
                        className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#293241] hover:bg-[#323E52] text-[#98C1D9] border border-[#324056] cursor-pointer"
                        title="Bu fire oranını aktif makine profiline varsayılan olarak uygula"
                      >
                        Makineye Uygula
                      </button>
                    )}
                  </div>
                </div>
                <NumericInput
                  value={wastePct}
                  min={0}
                  max={50}
                  decimals={1}
                  fallbackValue={4}
                  onChange={setWastePct}
                  ariaLabel="Fire Oranı Yüzde"
                  className="w-full h-9 bg-[#10151F] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 font-mono font-bold text-sm text-amber-300 focus:outline-none"
                />
              </div>
            </div>

            {/* KPI Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-lg bg-[#151B26] border border-[#253042]">
                <div className="text-[11px] text-[#7C90AA]">Net İplik Ağırlığı</div>
                <div className="text-lg font-mono font-bold text-[#F1F5F9] tabular-nums mt-0.5">
                  {consumption.totalNetKg.toFixed(2)} kg
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#151B26] border border-[#253042]">
                <div className="text-[11px] text-[#7C90AA]">Fire Payı (%{wastePct})</div>
                <div className="text-lg font-mono font-bold text-amber-300 tabular-nums mt-0.5">
                  +{consumption.totalWasteKg.toFixed(2)} kg
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#151B26] border border-emerald-800/70">
                <div className="text-[11px] text-[#98C1D9]">Toplam Brüt İhtiyaç</div>
                <div className="text-lg font-mono font-bold text-emerald-300 tabular-nums mt-0.5">
                  {consumption.totalGrossKg.toFixed(2)} kg
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#151B26] border border-[#253042]">
                <div className="text-[11px] text-[#7C90AA] flex items-center gap-1">
                  <Zap className="w-3 h-3 text-[#EE6C4D]" />
                  <span>Süre &amp; Elektrik</span>
                </div>
                <div className="text-sm font-mono font-bold text-[#E0FBFC] tabular-nums mt-1">
                  {consumption.estProductionHours.toFixed(1)} saat ·{' '}
                  {consumption.estEnergyKwh.toFixed(1)} kWh
                </div>
                <div className="text-[10px] font-mono text-[#7C90AA]">
                  ~{Math.round(consumption.estEnergyCostTry).toLocaleString('tr-TR')} ₺
                </div>
              </div>
            </div>

            {/* Per-Bar Table */}
            <div className="overflow-x-auto rounded-lg border border-[#324056]">
              <table className="w-full text-left text-xs font-mono tabular-nums">
                <thead className="bg-[#151B26] text-[#A7B7CC] border-b border-[#324056] font-sans">
                  <tr>
                    <th className="py-2 px-3">Tarak</th>
                    <th className="py-2 px-3">İplik / dtex</th>
                    <th className="py-2 px-3 text-right">Tel Sayısı</th>
                    <th className="py-2 px-3 text-right">Uzunluk</th>
                    <th className="py-2 px-3 text-right">Net (kg)</th>
                    <th className="py-2 px-3 text-right">Fire (kg)</th>
                    <th className="py-2 px-3 text-right">Brüt (kg)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#253042] bg-[#10151F]">
                  {consumption.barRows.map((row) => (
                    <tr key={row.gbId} className="hover:bg-[#151B26]">
                      <td className="py-2 px-3 font-bold">
                        <span className="inline-flex items-center gap-1.5" style={{ color: row.color }}>
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: row.color }}
                          />
                          <span>{row.gbId}</span>
                        </span>
                      </td>
                      <td className="py-2 px-3 font-sans text-[#CBD5E1]">
                        {row.yarnType} · {row.dtex} dtex
                      </td>
                      <td className="py-2 px-3 text-right text-[#F1F5F9]">
                        {row.requiredYarnCount.toLocaleString('tr-TR')}
                      </td>
                      <td className="py-2 px-3 text-right text-[#98C1D9]">
                        {row.yarnKm.toFixed(1)} km
                      </td>
                      <td className="py-2 px-3 text-right text-[#F1F5F9]">
                        {row.netKg.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-right text-amber-300">
                        {row.wasteKg.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-300">
                        {row.grossKg.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {(sectionFilter === 'all' || sectionFilter === 'tension') && (
          <FabricTensionChart pattern={pattern} onChangeMachine={onChangeMachine} />
        )}

        {/* Otomatik Teknik Rapor (PDF) */}
        {(sectionFilter === 'all' || sectionFilter === 'report') && (
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#253042]">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#EE6C4D]" />
                <div>
                  <h2 className="text-sm font-bold text-[#F1F5F9]">
                    Otomatik Teknik Rapor Oluşturucu (A4 PDF)
                  </h2>
                  <p className="text-[11px] text-[#A7B7CC]">
                    Makine, fayn, iğne, aktif taraklar, iplikler, desen şeması, tüketim hesabı ve teknik notları tek PDF dosyasında birleştirir
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    disabled={isExportingPdf}
                    onClick={() => handleGenerateTechnicalPdf('share')}
                    className="h-9 px-3 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-semibold text-[#E0FBFC] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#98C1D9]" />
                    <span>Paylaş</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => handleGenerateTechnicalPdf('download')}
                  className="h-9 px-4 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {isExportingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{isExportingPdf ? 'Hazırlanıyor...' : 'Teknik Rapor PDF İndir'}</span>
                </button>
              </div>
            </div>

            {reportNotice && (
              <div className="px-3 py-2 rounded-lg bg-emerald-950/60 border border-emerald-700/70 text-emerald-200 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{reportNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
              <div className="lg:col-span-5 p-3 rounded-lg bg-[#151B26] border border-[#253042] space-y-2">
                <div className="font-bold text-[#E0FBFC]">Rapor Kapsamı (2 Sayfa A4)</div>
                <ul className="space-y-1.5 text-[11px] text-[#A7B7CC]">
                  <li>• Makine modeli, fayn ({machine?.gauge || 'E22'}), çalışma eni &amp; toplam iğne</li>
                  <li>• Aktif taraklar ({activeBars.join(', ') || 'Yok'}), iplik türleri, dtex &amp; taar dizilimi</li>
                  <li>• Kurs × iğne hareket diyagramı (Desen Şeması)</li>
                  <li>
                    • İplik tüketimi ({targetFabricMeters} m, %{wastePct} fire →{' '}
                    {consumption.totalGrossKg.toFixed(2)} kg)
                  </li>
                  <li>• Teknik uyarılar, otomatik özet &amp; operatör notları</li>
                </ul>
              </div>

              <div className="lg:col-span-7 space-y-1.5">
                <label className="block font-semibold text-[#A7B7CC]">
                  Teknik &amp; Operatör Notları (PDF Raporuna Eklenir)
                </label>
                <textarea
                  rows={4}
                  value={technicalNotes}
                  onChange={(e) => setTechnicalNotes(e.target.value)}
                  placeholder="Üretim, levent tansiyonu, apreleme veya numune kontrol notlarınızı yazın..."
                  className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg p-3 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none resize-y"
                />
              </div>
            </div>
          </section>
        )}
      </div>
    </CadWorkspaceLayout>
  );
};

