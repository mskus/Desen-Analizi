import React, { useMemo, useState, useEffect } from 'react';
import { PatternData, MachineProfile } from '../types';
import { PatternSummaryPanel } from './PatternSummaryPanel';
import { FabricTensionChart } from './FabricTensionChart';
import { CadWorkspaceLayout, CadSidebarSection } from './ui/StudioPrimitives';
import { NumericInput } from './common/NumericInput';
import { buildTechnicalDossierPdf } from '../utils/technicalReportPdf';
import {
  computeTechnicalAnalysis,
  GUIDE_BAR_ORDER,
  TechnicalAnalysisResult,
} from '../utils/technicalAnalysisHelper';
import {
  computeTechnicalAnalysisAsync,
  isStaleWorkerError,
} from '../workers/cadWorkerClient';
import {
  AdvisorRecommendation,
  evaluatePatternAdvisor,
  PatternAdvisorReport,
} from '../utils/patternAdvisor';
import {
  BarChart3,
  Activity,
  LayoutGrid,
  ShieldCheck,
  AlertTriangle,
  AlertOctagon,
  ArrowUpRight,
  CheckCircle2,
  Lightbulb,
  Scale,
  Sparkles,
  Wrench,
  FileText,
  Download,
  Share2,
  Loader2,
  Zap,
} from 'lucide-react';

interface AnalysisTabProps {
  pattern: PatternData;
  fabricWidthCm?: number;
  userEmail?: string;
  onChangeMachine?: (machine: MachineProfile) => void;
  onOpenSafetySettings?: () => void;
  advisorReport?: PatternAdvisorReport;
  onApplyAdvisorFix?: (recommendation: AdvisorRecommendation, useSecondary?: boolean) => void;
  onApplyAllSafeFixes?: () => void;
}

type AnalysisSectionFilter = 'all' | 'summary' | 'consumption' | 'tension' | 'report';

export const AnalysisTab: React.FC<AnalysisTabProps> = ({
  pattern,
  fabricWidthCm = 410,
  userEmail,
  onChangeMachine,
  onOpenSafetySettings,
  advisorReport,
  onApplyAdvisorFix,
  onApplyAllSafeFixes,
}) => {
  const [sectionFilter, setSectionFilter] = useState<AnalysisSectionFilter>('all');
  const [targetFabricMeters, setTargetFabricMeters] = useState<number>(500);
  const [wastePct, setWastePct] = useState<number>(
    pattern.machine?.wastePctDefault ?? 4
  );
  const [yarnPricePerKgTry, setYarnPricePerKgTry] = useState<number>(115);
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
  const rows = pattern.rows || [];

  const [technicalResult, setTechnicalResult] = useState<TechnicalAnalysisResult>(() =>
    computeTechnicalAnalysis({
      pattern,
      fabricWidthCm,
      targetFabricMeters,
      wastePct,
    })
  );

  const isFirstAnalysisMountRef = React.useRef(true);
  useEffect(() => {
    if (isFirstAnalysisMountRef.current) {
      isFirstAnalysisMountRef.current = false;
      return;
    }
    let cancelled = false;
    computeTechnicalAnalysisAsync(
      {
        pattern,
        fabricWidthCm,
        targetFabricMeters,
        wastePct,
      },
      'analysis-tab'
    )
      .then((res) => {
        if (!cancelled) {
          setTechnicalResult(res);
        }
      })
      .catch((err) => {
        if (!cancelled && !isStaleWorkerError(err)) {
          setTechnicalResult(
            computeTechnicalAnalysis({
              pattern,
              fabricWidthCm,
              targetFabricMeters,
              wastePct,
            })
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pattern, fabricWidthCm, targetFabricMeters, wastePct]);

  const { activeBars, barCalculations, alerts, autoSummary, difficulty, readinessStatus, consumption } =
    technicalResult;

  const effectiveAdvisor = useMemo(
    () =>
      advisorReport ??
      evaluatePatternAdvisor({
        pattern,
        fabricWidthCm,
        analysis: technicalResult,
      }),
    [advisorReport, pattern, fabricWidthCm, technicalResult]
  );

  // Sync readiness badge with dynamic peak tension (same threshold model as FabricTensionChart)
  const dynamicTensionStatus = useMemo(() => {
    const currentRpm = machine?.rpm || 600;
    const safeLimit = 35 + (currentRpm / 1000) * 15;
    if (rows.length === 0 || activeBars.length === 0) {
      return { peakTension: 0, safeLimit, isHighTension: false, isNearLimit: false };
    }
    let peakTension = 0;
    let exceedCount = 0;
    rows.forEach((row, rIdx) => {
      const prevRow = rows[rIdx === 0 ? rows.length - 1 : rIdx - 1];
      let sumTension = 0;
      activeBars.forEach((gbId) => {
        const gb = pattern.guideBars?.[gbId];
        const baseTension = gb?.tension || 16;
        const dtex = gb?.dtex || 167;
        const jumpDelta = Math.abs((row[gbId] || 0) - (prevRow[gbId] || 0));
        const jumpFactor = 1 + 0.15 * Math.pow(jumpDelta, 1.4);
        const speedFactor = 1 + 0.5 * Math.pow(currentRpm / 600, 1.2);
        const dtexFactor = 1 + dtex / 2000;
        sumTension += baseTension * jumpFactor * speedFactor * dtexFactor;
      });
      if (sumTension > peakTension) peakTension = sumTension;
      if (sumTension > safeLimit) exceedCount++;
    });
    const isHighTension = exceedCount > 0 || peakTension > safeLimit * 1.2;
    const isNearLimit = !isHighTension && peakTension > safeLimit * 0.9;
    return {
      peakTension: Number(peakTension.toFixed(1)),
      safeLimit: Number(safeLimit.toFixed(1)),
      isHighTension,
      isNearLimit,
    };
  }, [rows, activeBars, pattern.guideBars, machine?.rpm]);

  const effectiveReadinessStatus =
    readinessStatus === 'blocked'
      ? 'blocked'
      : readinessStatus === 'caution' ||
        difficulty.score >= 75 ||
        difficulty.isExtremeRisk ||
        dynamicTensionStatus.isHighTension ||
        dynamicTensionStatus.isNearLimit
      ? 'caution'
      : 'ready';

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
        userEmail,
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
                      effectiveReadinessStatus === 'blocked'
                        ? 'text-rose-400'
                        : effectiveReadinessStatus === 'caution'
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  />
                  <h2 className="text-sm font-bold text-[#F1F5F9]">
                    Teknik Uyarılar ve Otomatik Mühendislik Özeti
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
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
                  {(difficulty.isExtremeRisk || difficulty.score >= 75) && (
                    <span className="px-2 py-0.5 rounded bg-rose-950/70 border border-rose-700 text-rose-300 font-bold">
                      Zorluk {difficulty.score}/100 ({difficulty.level})
                    </span>
                  )}
                  {dynamicTensionStatus.isHighTension && (
                    <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-600/80 text-amber-200 font-bold">
                      Pik Gerilim {dynamicTensionStatus.peakTension} cN
                    </span>
                  )}
                  {effectiveReadinessStatus === 'blocked' ? (
                    <span className="px-2 py-0.5 rounded bg-rose-950/80 border border-rose-600 text-rose-200 font-bold">
                      Üretime Uygun Değil
                    </span>
                  ) : effectiveReadinessStatus === 'caution' ? (
                    <span className="px-2 py-0.5 rounded bg-amber-950/80 border border-amber-600 text-amber-200 font-bold">
                      Koşullu Hazır · Gerilim Uyarısı
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-700 text-emerald-300 font-bold">
                      Üretime Hazır
                    </span>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#151B26] border border-[#253042] text-xs text-[#E0FBFC] leading-relaxed">
                {autoSummary}
              </div>

              {/* Akıllı Mühendislik Asistanı — Tek Tıkla Düzeltme Kartları */}
              {effectiveAdvisor.recommendations.length > 0 && (
                <div className="pt-2 border-t border-[#253042] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#98C1D9]" />
                      <h3 className="text-xs font-bold text-[#F1F5F9]">
                        Akıllı Mühendislik Asistanı Önerileri
                      </h3>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#151B26] border border-[#324056] text-[#98C1D9] tabular-nums">
                        Sağlık {effectiveAdvisor.healthScore}/100
                      </span>
                    </div>
                    {onApplyAllSafeFixes && effectiveAdvisor.safeAutoFixCount > 0 && (
                      <button
                        type="button"
                        onClick={onApplyAllSafeFixes}
                        className="h-7.5 px-3 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer wk-press"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>
                          Tüm Güvenli Düzeltmeleri Uygula ({effectiveAdvisor.safeAutoFixCount})
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {effectiveAdvisor.recommendations.map((rec) => {
                      const isCrit = rec.severity === 'critical';
                      const isWarn = rec.severity === 'warning';
                      return (
                        <div
                          key={rec.id}
                          className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 text-xs wk-card-hover ${
                            isCrit
                              ? 'bg-rose-950/35 border-rose-700/70 text-rose-100'
                              : isWarn
                              ? 'bg-amber-950/30 border-amber-700/65 text-amber-100'
                              : 'bg-[#151B26] border-[#324056] text-[#E0FBFC]'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            {isCrit ? (
                              <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                            ) : isWarn ? (
                              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                            ) : (
                              <Lightbulb className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                            )}
                            <div className="space-y-0.5 min-w-0">
                              <div className="font-bold">{rec.title}</div>
                              <p className="text-[11px] opacity-90 leading-relaxed">
                                {rec.description}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                            <span className="text-[10px] font-mono text-[#98C1D9]">
                              {rec.impactLabel}
                            </span>
                            {onApplyAdvisorFix && (
                              <div className="flex items-center gap-1.5 ml-auto">
                                {rec.secondaryActionLabel && rec.secondaryFixType && (
                                  <button
                                    type="button"
                                    onClick={() => onApplyAdvisorFix(rec, true)}
                                    className="h-7 px-2.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#3B4C66] text-[11px] font-semibold text-[#E2ECF5] cursor-pointer wk-press"
                                  >
                                    {rec.secondaryActionLabel}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onApplyAdvisorFix(rec, false)}
                                  className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer wk-press ${
                                    isCrit
                                      ? 'bg-rose-600/90 hover:bg-rose-500 text-white'
                                      : isWarn
                                      ? 'bg-amber-600/90 hover:bg-amber-500 text-white'
                                      : 'bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC]'
                                  }`}
                                >
                                  <span>{rec.actionLabel}</span>
                                  {rec.fixType === 'jump_to_course' && (
                                    <ArrowUpRight className="w-3 h-3 shrink-0" />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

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
            {/* Birim Maliyet & Gramaj (g/m²) Kartı */}
            {(() => {
              const safeMeters = Math.max(1, targetFabricMeters);
              const safeWidthM = Math.max(0.1, fabricWidthCm / 100);
              const areaM2 = safeMeters * safeWidthM;
              const netGsm = (consumption.totalNetKg * 1000) / areaM2;
              const grossGsm = (consumption.totalGrossKg * 1000) / areaM2;
              const yarnCost1mTry = (consumption.totalGrossKg * yarnPricePerKgTry) / safeMeters;
              const energyCost1mTry = consumption.estEnergyCostTry / safeMeters;
              const totalCost1mTry = yarnCost1mTry + energyCost1mTry;
              const totalCostM2Try = totalCost1mTry / safeWidthM;

              return (
                <div className="rounded-xl bg-[#151B26] border border-[#324056] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#253042]">
                    <div>
                      <h3 className="text-xs font-bold text-[#F1F5F9]">
                        Birim Maliyet (₺/m) &amp; Kumaş Gramajı (g/m²)
                      </h3>
                      <p className="text-[11px] text-[#A7B7CC]">
                        İplik kg fiyatına göre 1 metre kumaş maliyeti ve alan bazlı gramaj analizi ({fabricWidthCm} cm en)
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[90, 115, 150, 220].map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setYarnPricePerKgTry(p)}
                          className={`px-2 py-0.5 rounded font-mono text-[10px] border cursor-pointer ${
                            yarnPricePerKgTry === p
                              ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                              : 'bg-[#1D2432] text-[#A7B7CC] border-[#324056]'
                          }`}
                        >
                          {p} ₺/kg
                        </button>
                      ))}
                      <div className="flex items-center gap-1.5 ml-1">
                        <span className="text-[10px] text-[#7C90AA]">İplik Fiyatı:</span>
                        <NumericInput
                          value={yarnPricePerKgTry}
                          min={1}
                          max={50000}
                          decimals={1}
                          fallbackValue={115}
                          onChange={setYarnPricePerKgTry}
                          ariaLabel="İplik Kilogram Fiyatı (TL)"
                          className="w-24 h-7 bg-[#10151F] border border-[#324056] focus:border-[#98C1D9] rounded-md px-2 font-mono font-bold text-xs text-[#E0FBFC] focus:outline-none text-right"
                        />
                        <span className="text-[10px] font-mono text-[#98C1D9]">₺/kg</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-lg bg-[#10151F] border border-[#253042]">
                      <div className="text-[10px] text-[#7C90AA]">1 m İplik Maliyeti</div>
                      <div className="text-base font-mono font-bold text-[#E0FBFC] tabular-nums mt-0.5">
                        {yarnCost1mTry.toFixed(2)} ₺/m
                      </div>
                      <div className="text-[10px] font-mono text-[#7C90AA]">
                        Fire %{wastePct} dahil
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#10151F] border border-emerald-800/70">
                      <div className="text-[10px] text-[#98C1D9]">1 m Toplam (İplik + Elektrik)</div>
                      <div className="text-base font-mono font-bold text-emerald-300 tabular-nums mt-0.5">
                        {totalCost1mTry.toFixed(2)} ₺/m
                      </div>
                      <div className="text-[10px] font-mono text-[#7C90AA]">
                        m² başına {totalCostM2Try.toFixed(2)} ₺/m²
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#10151F] border border-[#253042]">
                      <div className="text-[10px] text-[#7C90AA]">Net Kumaş Gramajı</div>
                      <div className="text-base font-mono font-bold text-[#F1F5F9] tabular-nums mt-0.5">
                        {netGsm.toFixed(1)} g/m²
                      </div>
                      <div className="text-[10px] font-mono text-[#7C90AA]">
                        {Math.round(areaM2).toLocaleString('tr-TR')} m² alan
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#10151F] border border-[#253042]">
                      <div className="text-[10px] text-[#7C90AA]">Brüt Gramaj (Fire Dahil)</div>
                      <div className="text-base font-mono font-bold text-amber-300 tabular-nums mt-0.5">
                        {grossGsm.toFixed(1)} g/m²
                      </div>
                      <div className="text-[10px] font-mono text-[#7C90AA]">
                        +{(grossGsm - netGsm).toFixed(1)} g/m² fire
                      </div>
                    </div>
                  </div>

                  {consumption.barRows.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] font-mono">
                      <span className="text-[10px] font-sans text-[#7C90AA] mr-1">
                        Tarak Bazlı 1m İplik Payı:
                      </span>
                      {consumption.barRows.map((row) => {
                        const bar1mCost = (row.grossKg * yarnPricePerKgTry) / safeMeters;
                        const barGsm = (row.netKg * 1000) / areaM2;
                        return (
                          <span
                            key={row.gbId}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#10151F] border border-[#253042] text-[#CBD5E1]"
                          >
                            <span
                              className="w-2 h-2 rounded-xs shrink-0"
                              style={{ backgroundColor: row.color }}
                            />
                            <span className="font-bold text-[#F1F5F9]">{row.gbId}:</span>
                            <span className="text-emerald-300">{bar1mCost.toFixed(2)} ₺/m</span>
                            <span className="text-[#7C90AA]">({barGsm.toFixed(0)} g/m²)</span>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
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

