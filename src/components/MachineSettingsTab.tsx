import React, { useState, useMemo } from 'react';
import { MachineProfile, GuideBarConfig, GuideBarId, SafetyConfig, PatternRow } from '../types';
import {
  ShieldCheck,
  Check,
  Sliders,
  Lock,
  Palette,
  Cpu,
  Target,
  Ruler,
  Wand2,
  AlertTriangle,
  Gauge,
} from 'lucide-react';
import {
  calculateGuideBarMetrics,
  GuideBarCalcBadge,
  parseMachineGauge,
  planTargetYarnCount,
  ThreadingDistributionStyle,
  TargetYarnSuggestion,
} from '../utils/fabricCalculator';
import { SOFT_YARN_PALETTES, SOFT_YARN_SWATCHES } from '../utils/yarnColors';
import { ALL_GB_IDS } from '../utils/patternTableCalc';

interface MachineSettingsTabProps {
  machine: MachineProfile;
  onChangeMachine: (updated: MachineProfile) => void;
  guideBars: Record<GuideBarId, GuideBarConfig>;
  onChangeGuideBar: (id: GuideBarId, updated: GuideBarConfig) => void;
  safety: SafetyConfig;
  onChangeSafety: (updated: SafetyConfig) => void;
  rows: PatternRow[];
  onChangeRows: (rows: PatternRow[]) => void;
  fabricWidthCm?: number;
  onChangeFabricWidth?: (widthCm: number) => void;
  onNavigateToLogs?: () => void;
}

interface MachinePreset {
  id: string;
  label: string;
  brandModel: string;
  gauge: string;
  widthCm: number;
  rpm: number;
  efficiency: number;
  coursesPerCm: number;
  walesPerCm: number;
  beamSections: number;
  powerKw: number;
  voltageV: number;
}

const MACHINE_PRESETS: MachinePreset[] = [
  {
    id: 'hrd6-410',
    label: 'HRD6-EL 410 cm (E22)',
    brandModel: 'Run Yuan HRD6-EL',
    gauge: 'E22',
    widthCm: 410,
    rpm: 750,
    efficiency: 88,
    coursesPerCm: 14,
    walesPerCm: 9,
    beamSections: 4,
    powerKw: 22,
    voltageV: 380,
  },
  {
    id: 'hrd6-186',
    label: 'HRD6-EL 186" / 472 cm (E22)',
    brandModel: 'Run Yuan HRD6-EL 186"',
    gauge: 'E22',
    widthCm: 472.4,
    rpm: 720,
    efficiency: 88,
    coursesPerCm: 14,
    walesPerCm: 9,
    beamSections: 4,
    powerKw: 24,
    voltageV: 380,
  },
  {
    id: 'hrd6-160',
    label: 'HRD6-EL 160" / 406 cm (E22)',
    brandModel: 'Run Yuan HRD6-EL 160"',
    gauge: 'E22',
    widthCm: 406.4,
    rpm: 780,
    efficiency: 88,
    coursesPerCm: 14,
    walesPerCm: 9,
    beamSections: 4,
    powerKw: 22,
    voltageV: 380,
  },
  {
    id: 'raschel-130',
    label: 'Raşel 130" / 330 cm (E28)',
    brandModel: 'Raşel 130" E28',
    gauge: 'E28',
    widthCm: 330.2,
    rpm: 850,
    efficiency: 90,
    coursesPerCm: 18,
    walesPerCm: 11,
    beamSections: 4,
    powerKw: 18,
    voltageV: 380,
  },
  {
    id: 'tricot-210',
    label: 'Triko 210" / 533 cm (E32)',
    brandModel: 'Triko 210" E32',
    gauge: 'E32',
    widthCm: 533.4,
    rpm: 1100,
    efficiency: 92,
    coursesPerCm: 22,
    walesPerCm: 12.6,
    beamSections: 6,
    powerKw: 28,
    voltageV: 380,
  },
];

const GAUGE_OPTIONS = ['E14', 'E16', 'E18', 'E20', 'E22', 'E24', 'E28', 'E32', 'E36'];
const QUICK_WIDTHS_CM = [330, 380, 406, 410, 472, 533];
const QUICK_TARGET_YARNS = [815, 1000, 1200, 1776, 2000];

export const MachineSettingsTab: React.FC<MachineSettingsTabProps> = ({
  machine,
  onChangeMachine,
  guideBars,
  onChangeGuideBar,
  safety,
  onChangeSafety,
  rows,
  onChangeRows,
  fabricWidthCm = 410,
  onChangeFabricWidth,
  onNavigateToLogs,
}) => {
  const [copySuccessMsg, setCopySuccessMsg] = useState<string | null>(null);

  // Hedef Tel Planlayıcı State
  const [targetYarnInput, setTargetYarnInput] = useState<number>(815);
  const [plannerGbId, setPlannerGbId] = useState<GuideBarId>(() => {
    const firstActive = ALL_GB_IDS.find((id) => guideBars[id]?.active);
    return firstActive || 'GB1';
  });
  const [plannerMaxRepeat, setPlannerMaxRepeat] = useState<number>(96);
  const [plannerStyle, setPlannerStyle] = useState<ThreadingDistributionStyle>('balanced');
  const [plannerUpdateRepeatWidth, setPlannerUpdateRepeatWidth] = useState<boolean>(true);

  const showToast = (msg: string) => {
    setCopySuccessMsg(msg);
    setTimeout(() => setCopySuccessMsg(null), 2600);
  };

  const handleMachineFieldChange = (field: keyof MachineProfile, value: any) => {
    onChangeMachine({
      ...machine,
      [field]: value,
    });
  };

  const handleWidthCmChange = (rawCm: number) => {
    const clampedCm = Math.max(10, Math.min(2000, Math.round(rawCm * 10) / 10));
    const inchVal = Math.round((clampedCm / 2.54) * 10) / 10;
    const mmVal = Math.round(clampedCm * 10);
    onChangeMachine({
      ...machine,
      workingWidthMm: mmVal,
      workingWidthInch: inchVal,
    });
    if (onChangeFabricWidth) {
      onChangeFabricWidth(clampedCm);
    }
  };

  const handleWidthInchChange = (rawInch: number) => {
    const clampedInch = Math.max(4, Math.min(800, Math.round(rawInch * 10) / 10));
    const cmVal = Math.round(clampedInch * 2.54 * 10) / 10;
    const mmVal = Math.round(cmVal * 10);
    onChangeMachine({
      ...machine,
      workingWidthMm: mmVal,
      workingWidthInch: clampedInch,
    });
    if (onChangeFabricWidth) {
      onChangeFabricWidth(cmVal);
    }
  };

  const handleApplyPreset = (preset: MachinePreset) => {
    const inchVal = Math.round((preset.widthCm / 2.54) * 10) / 10;
    onChangeMachine({
      ...machine,
      brandModel: preset.brandModel,
      gauge: preset.gauge,
      workingWidthMm: Math.round(preset.widthCm * 10),
      workingWidthInch: inchVal,
      rpm: preset.rpm,
      efficiency: preset.efficiency,
      coursesPerCm: preset.coursesPerCm,
      walesPerCm: preset.walesPerCm,
      beamSections: preset.beamSections,
      powerKw: preset.powerKw,
      voltageV: preset.voltageV,
    });
    if (onChangeFabricWidth) {
      onChangeFabricWidth(preset.widthCm);
    }
    showToast(`"${preset.label}" makine profili uygulandı.`);
  };

  const handleSafetyChange = (field: keyof SafetyConfig, value: any) => {
    onChangeSafety({
      ...safety,
      [field]: value,
    });
  };

  const handleGbChange = (id: GuideBarId, field: keyof GuideBarConfig, value: any) => {
    onChangeGuideBar(id, {
      ...guideBars[id],
      [field]: value,
    });
  };

  const handleAutoClampJumps = () => {
    const gbIds: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];
    const updated = rows.map((r, rIdx) => {
      if (rIdx === 0) return r;
      const prev = rows[rIdx - 1];
      const newRow = { ...r };

      gbIds.forEach((gbId) => {
        const diff = newRow[gbId] - prev[gbId];
        if (Math.abs(diff) > safety.maxSafeShoggingJump) {
          const clampedDiff =
            diff > 0 ? safety.maxSafeShoggingJump : -safety.maxSafeShoggingJump;
          newRow[gbId] = Math.max(
            0,
            Math.min(safety.maxAllowedNeedleNumber, prev[gbId] + clampedDiff)
          );
        }
      });
      return newRow;
    });

    onChangeRows(updated);
    showToast('Aşırı atlamalar sınırlandırıldı.');
  };

  // Canlı makine ve tüm tarak metrikleri
  const gaugeNumber = parseMachineGauge(machine.gauge);
  const effectiveWidthCm = fabricWidthCm || (machine.workingWidthMm ? machine.workingWidthMm / 10 : 410);
  const effectiveWidthInch = Math.round((effectiveWidthCm / 2.54) * 10) / 10;
  const machineTotalNeedles = Math.max(1, Math.round((effectiveWidthCm / 2.54) * gaugeNumber));
  const selvageNeedles = Math.max(0, Math.round(machine.selvageNeedles || 0));
  const usableNeedles = Math.max(1, machineTotalNeedles - selvageNeedles);
  const needlesPerCm = Math.round((gaugeNumber / 2.54) * 100) / 100;
  const beamSections = Math.max(1, Math.round(machine.beamSections || 4));

  const metersPerHour = useMemo(() => {
    const rpm = Math.max(1, machine.rpm || 750);
    const eff = Math.max(1, Math.min(100, machine.efficiency || 85)) / 100;
    const cpc = Math.max(0.5, machine.coursesPerCm || 14);
    return Math.round(((rpm * 60 * eff) / (cpc * 100)) * 10) / 10;
  }, [machine.rpm, machine.efficiency, machine.coursesPerCm]);

  const gbMetricsMap = useMemo(() => {
    const map = {} as Record<GuideBarId, ReturnType<typeof calculateGuideBarMetrics>>;
    ALL_GB_IDS.forEach((id) => {
      const gb = guideBars[id];
      if (gb) {
        map[id] = calculateGuideBarMetrics(id, gb, rows, machine, safety, effectiveWidthCm);
      }
    });
    return map;
  }, [guideBars, rows, machine, safety, effectiveWidthCm]);

  const totalActiveYarns = useMemo(() => {
    return ALL_GB_IDS.reduce((sum, id) => {
      const gb = guideBars[id];
      if (!gb?.active || !gbMetricsMap[id]) return sum;
      return sum + gbMetricsMap[id].requiredYarnCount;
    }, 0);
  }, [guideBars, gbMetricsMap]);

  const currentRepeatWidth = Math.max(4, Math.min(300, (safety.maxAllowedNeedleNumber ?? 15) + 1));
  const selectedBarMetrics = gbMetricsMap[plannerGbId];
  const selectedBarFillRatio = selectedBarMetrics
    ? selectedBarMetrics.threadingInCount / Math.max(1, selectedBarMetrics.threadingRepeat)
    : undefined;

  const targetYarnPlan = useMemo(
    () =>
      planTargetYarnCount({
        targetYarnCount: targetYarnInput,
        fabricWidthCm: effectiveWidthCm,
        gaugeStr: machine.gauge,
        selvageNeedles,
        currentRepeatWidth,
        currentBarFillRatio: selectedBarFillRatio,
        maxRepeatWidth: plannerMaxRepeat,
        distributionStyle: plannerStyle,
        beamSections,
      }),
    [
      targetYarnInput,
      effectiveWidthCm,
      machine.gauge,
      selvageNeedles,
      currentRepeatWidth,
      selectedBarFillRatio,
      plannerMaxRepeat,
      plannerStyle,
      beamSections,
    ]
  );

  const handleApplySuggestion = (sug: TargetYarnSuggestion, forceKeepRepeat = false) => {
    const targetGb = guideBars[plannerGbId];
    if (!targetGb) return;

    const shouldResizeRepeat = !forceKeepRepeat && plannerUpdateRepeatWidth;
    if (shouldResizeRepeat) {
      onChangeSafety({
        ...safety,
        maxAllowedNeedleNumber: Math.max(3, sug.repeatWidth - 1),
      });
    }

    onChangeGuideBar(plannerGbId, {
      ...targetGb,
      active: true,
      threading: sug.label,
      threadingArray: [...sug.threadingArray],
    });

    const diffLabel =
      sug.diff === 0 ? 'TAM İSABET' : `${sug.diff > 0 ? '+' : ''}${sug.diff} tel sapma`;
    showToast(
      `${plannerGbId} güncellendi: ${sug.filledCount}D / ${sug.emptyCount}B (${sug.repeatWidth}İ) → ${sug.actualYarnCount.toLocaleString('tr-TR')} Tel (${diffLabel}).`
    );
  };

  return (
    <div className="w-full px-2 py-1.5 space-y-2.5">
      {/* Toast Notification */}
      {copySuccessMsg && (
        <div className="bg-emerald-950/95 border border-emerald-600 text-emerald-100 px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 sticky top-12 z-40 shadow-lg">
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{copySuccessMsg}</span>
        </div>
      )}

      {/* 1. MAKİNE PROFİLİ & MAKİNE ENİ (cm) AYARLARI */}
      <section className="bg-[#111827] border border-slate-800 rounded-lg p-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
            <h2 className="text-xs font-bold text-white">
              Makine Profili & Makine Eni (cm) Ayarları
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] font-semibold text-slate-400 mr-0.5">Hazır Profil:</span>
            {MACHINE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className="px-2 py-0.5 bg-[#0B0F17] hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/70 rounded text-[11px] font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Canlı Makine & Üretim KPI Şeridi */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
          <div className="bg-[#0B0F17] border border-cyan-900/60 rounded p-2">
            <div className="text-[10px] text-slate-400 font-semibold">Toplam Makine İğnesi</div>
            <div className="text-sm font-mono font-bold text-cyan-300 tabular-nums mt-0.5">
              {machineTotalNeedles.toLocaleString('tr-TR')} İğne
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              {effectiveWidthCm} cm ({effectiveWidthInch}") · E{gaugeNumber}
            </div>
          </div>

          <div className="bg-[#0B0F17] border border-emerald-900/60 rounded p-2">
            <div className="text-[10px] text-slate-400 font-semibold">Etkin Çalışma İğnesi</div>
            <div className="text-sm font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
              {usableNeedles.toLocaleString('tr-TR')} İğne
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              {selvageNeedles > 0 ? `Kenar payı: −${selvageNeedles}İ` : 'Kenar payı düşülmemiş'}
            </div>
          </div>

          <div className="bg-[#0B0F17] border border-slate-800 rounded p-2">
            <div className="text-[10px] text-slate-400 font-semibold">İğne Yoğunluğu</div>
            <div className="text-sm font-mono font-bold text-white tabular-nums mt-0.5">
              {needlesPerCm} İğne/cm
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              E{gaugeNumber} ÷ 2.54 · {beamSections} Levent
            </div>
          </div>

          <div className="bg-[#0B0F17] border border-blue-900/60 rounded p-2">
            <div className="text-[10px] text-slate-400 font-semibold">Aktif Taraklar Toplam Tel</div>
            <div className="text-sm font-mono font-bold text-blue-300 tabular-nums mt-0.5">
              {totalActiveYarns.toLocaleString('tr-TR')} Tel
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              Levent başı ort. {Math.round(totalActiveYarns / beamSections).toLocaleString('tr-TR')} Tel
            </div>
          </div>

          <div className="bg-[#0B0F17] border border-slate-800 rounded p-2 col-span-2 sm:col-span-1">
            <div className="text-[10px] text-slate-400 font-semibold">Tahmini Üretim Hızı</div>
            <div className="text-sm font-mono font-bold text-amber-300 tabular-nums mt-0.5">
              {metersPerHour} m/saat
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              ~{Math.round(metersPerHour * 24).toLocaleString('tr-TR')} m/gün (%{machine.efficiency || 85})
            </div>
          </div>
        </div>

        {/* Makine Eni ve Temel Parametre Girişleri */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-2 text-xs">
          {/* Makine Eni (cm) - Vurgulu Ana Alan */}
          <div className="bg-[#0B0F17] border border-cyan-700/70 rounded p-2 space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-cyan-300 flex items-center gap-1">
                <Ruler className="w-3.5 h-3.5 shrink-0" />
                <span>Makine Eni (cm)</span>
              </label>
              <span className="text-[10px] font-mono text-slate-400">
                {Math.round(effectiveWidthCm * 10)} mm · {effectiveWidthInch}"
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="10"
                max="2000"
                step="0.5"
                value={effectiveWidthCm}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!isNaN(val) && val > 0) handleWidthCmChange(val);
                }}
                className="w-24 bg-[#111827] border border-cyan-600/80 rounded px-2 py-1 text-cyan-200 font-mono font-bold text-sm tabular-nums focus:outline-none focus:border-cyan-400"
              />
              <span className="text-slate-400 text-[11px] font-semibold">cm</span>
              <div className="flex items-center gap-1 ml-auto">
                <input
                  type="number"
                  min="4"
                  max="800"
                  step="0.5"
                  value={effectiveWidthInch}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!isNaN(val) && val > 0) handleWidthInchChange(val);
                  }}
                  className="w-16 bg-[#111827] border border-slate-700 rounded px-1.5 py-1 text-slate-200 font-mono font-bold text-xs text-center tabular-nums focus:outline-none focus:border-cyan-500"
                  title="Çalışma Eni (İnç)"
                />
                <span className="text-slate-400 text-[11px] font-mono">inç</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {QUICK_WIDTHS_CM.map((w) => {
                const isActive = Math.abs(effectiveWidthCm - w) < 0.6;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => handleWidthCmChange(w)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-cyan-600 text-white border-cyan-500'
                        : 'bg-[#111827] text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {w}cm
                  </button>
                );
              })}
            </div>
          </div>

          {/* Makine Modeli & Fayn */}
          <div className="bg-[#0B0F17] border border-slate-800 rounded p-2 space-y-1.5">
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Makine Modeli</label>
              <input
                type="text"
                value={machine.brandModel || ''}
                onChange={(e) => handleMachineFieldChange('brandModel', e.target.value)}
                className="w-full bg-[#111827] border border-slate-700 rounded px-2 py-1 text-white text-xs font-semibold focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Makine Faynı (Gauge)</label>
              <select
                value={machine.gauge || 'E22'}
                onChange={(e) => handleMachineFieldChange('gauge', e.target.value)}
                className="w-full bg-[#111827] border border-slate-700 rounded px-2 py-1 text-emerald-300 font-mono font-bold text-xs focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                {GAUGE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g} ({(parseMachineGauge(g) / 2.54).toFixed(2)} iğne/cm)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Kenar Payı & Hareket Payı */}
          <div className="bg-[#0B0F17] border border-slate-800 rounded p-2 space-y-1.5">
            <div>
              <label
                className="text-[10px] text-slate-400 block mb-0.5"
                title="Sağ ve sol kenar/fire için toplam düşülecek iğne sayısı"
              >
                Kenar / Fire Payı (Toplam İğne)
              </label>
              <input
                type="number"
                min="0"
                max="500"
                value={selvageNeedles}
                onChange={(e) =>
                  handleMachineFieldChange(
                    'selvageNeedles',
                    Math.max(0, parseInt(e.target.value, 10) || 0)
                  )
                }
                className="w-full bg-[#111827] border border-slate-700 rounded px-2 py-1 text-white font-mono font-bold text-xs tabular-nums focus:outline-none focus:border-blue-500"
              />
            </div>
            <label
              className="flex items-center justify-between gap-1.5 pt-0.5 cursor-pointer"
              title="Açık olursa tarağın yanal hareket mesafesi (max−min) kenar payı olarak etkin iğneden düşülür."
            >
              <span className="text-[10px] text-slate-300 leading-tight">
                Hareket Payını Düş
              </span>
              <input
                type="checkbox"
                checked={Boolean(machine.deductMovementSpan)}
                onChange={(e) =>
                  handleMachineFieldChange('deductMovementSpan', e.target.checked)
                }
                className="w-3.5 h-3.5 rounded bg-[#111827] border-slate-700 text-blue-600 cursor-pointer shrink-0"
              />
            </label>
          </div>

          {/* Devir & Verimlilik & Levent */}
          <div className="bg-[#0B0F17] border border-slate-800 rounded p-2 space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Devir (RPM)</label>
                <input
                  type="number"
                  min="50"
                  max="4000"
                  step="10"
                  value={machine.rpm || 750}
                  onChange={(e) =>
                    handleMachineFieldChange('rpm', Math.max(50, parseInt(e.target.value, 10) || 750))
                  }
                  className="w-full bg-[#111827] border border-slate-700 rounded px-1.5 py-1 text-white font-mono font-bold text-xs tabular-nums focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Verim (%)</label>
                <input
                  type="number"
                  min="10"
                  max="100"
                  value={machine.efficiency || 85}
                  onChange={(e) =>
                    handleMachineFieldChange(
                      'efficiency',
                      Math.max(10, Math.min(100, parseInt(e.target.value, 10) || 85))
                    )
                  }
                  className="w-full bg-[#111827] border border-slate-700 rounded px-1.5 py-1 text-white font-mono font-bold text-xs tabular-nums focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Levent / Seksiyon Adedi</label>
              <input
                type="number"
                min="1"
                max="16"
                value={beamSections}
                onChange={(e) =>
                  handleMachineFieldChange(
                    'beamSections',
                    Math.max(1, Math.min(16, parseInt(e.target.value, 10) || 4))
                  )
                }
                className="w-full bg-[#111827] border border-slate-700 rounded px-1.5 py-1 text-white font-mono font-bold text-xs tabular-nums focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Kumaş Sıklığı & Elektrik */}
          <div className="bg-[#0B0F17] border border-slate-800 rounded p-2 space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Kurs / cm</label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  step="0.5"
                  value={machine.coursesPerCm || 14}
                  onChange={(e) =>
                    handleMachineFieldChange(
                      'coursesPerCm',
                      Math.max(0.5, parseFloat(e.target.value) || 14)
                    )
                  }
                  className="w-full bg-[#111827] border border-slate-700 rounded px-1.5 py-1 text-white font-mono font-bold text-xs tabular-nums focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Sıra / cm</label>
                <input
                  type="number"
                  min="1"
                  max="40"
                  step="0.1"
                  value={machine.walesPerCm || 9}
                  onChange={(e) =>
                    handleMachineFieldChange(
                      'walesPerCm',
                      Math.max(0.5, parseFloat(e.target.value) || 9)
                    )
                  }
                  className="w-full bg-[#111827] border border-slate-700 rounded px-1.5 py-1 text-white font-mono font-bold text-xs tabular-nums focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Güç (kW)</label>
                <input
                  type="number"
                  min="1"
                  max="200"
                  value={machine.powerKw || 22}
                  onChange={(e) =>
                    handleMachineFieldChange('powerKw', Math.max(1, parseFloat(e.target.value) || 22))
                  }
                  className="w-full bg-[#111827] border border-slate-700 rounded px-1.5 py-1 text-slate-200 font-mono text-xs tabular-nums focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Voltaj (V)</label>
                <input
                  type="number"
                  min="110"
                  max="600"
                  value={machine.voltageV || 380}
                  onChange={(e) =>
                    handleMachineFieldChange('voltageV', Math.max(110, parseInt(e.target.value, 10) || 380))
                  }
                  className="w-full bg-[#111827] border border-slate-700 rounded px-1.5 py-1 text-slate-200 font-mono text-xs tabular-nums focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. HEDEF TEL SAYISINA GÖRE DESEN & TAAR PLANLAYICI (Örn: 815 Tel) */}
      <section className="bg-[#111827] border border-emerald-800/50 rounded-lg p-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="text-xs font-bold text-white">
              Hedef Tel & Taar Planlayıcı (İstenilen Tel Sayısına Göre Desen Hazırlama)
            </h2>
          </div>

          <span className="text-[11px] font-mono text-emerald-300 bg-emerald-950/60 border border-emerald-800/70 px-2 py-0.5 rounded">
            Etkin: {usableNeedles.toLocaleString('tr-TR')} İğne · Gereken Doluluk: %
            {targetYarnPlan.requiredFillPercent}
          </span>
        </div>

        {/* Planlayıcı Kontrolleri */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2 text-xs">
          {/* Hedef Tel Girişi */}
          <div className="bg-[#0B0F17] border border-emerald-700/60 rounded p-2 space-y-1.5">
            <label className="text-[11px] font-bold text-emerald-300 block">
              Hedef İplik / Tel Sayısı
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="1"
                max={Math.max(50000, usableNeedles * 2)}
                value={targetYarnInput}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setTargetYarnInput(isNaN(val) ? 1 : Math.max(1, val));
                }}
                className="w-28 bg-[#111827] border border-emerald-600/80 rounded px-2 py-1 text-emerald-200 font-mono font-bold text-sm tabular-nums focus:outline-none focus:border-emerald-400"
              />
              <span className="text-slate-400 font-semibold">Tel</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {QUICK_TARGET_YARNS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setTargetYarnInput(val)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer transition-colors ${
                    targetYarnInput === val
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : 'bg-[#111827] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {val}T
                </button>
              ))}
            </div>
          </div>

          {/* Hedef Tarak Seçimi */}
          <div className="bg-[#0B0F17] border border-slate-800 rounded p-2 space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-300 block">
              Uygulanacak Tarak
            </label>
            <div className="grid grid-cols-3 gap-1">
              {ALL_GB_IDS.map((gbId) => {
                const gb = guideBars[gbId];
                const isSelected = plannerGbId === gbId;
                return (
                  <button
                    key={gbId}
                    type="button"
                    onClick={() => setPlannerGbId(gbId)}
                    className={`px-1.5 py-1 rounded text-[11px] font-mono font-bold border flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-600/30 border-blue-400 text-white'
                        : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: gb?.color || '#6E9AC8' }}
                    />
                    <span>{gbId}</span>
                  </button>
                );
              })}
            </div>
            {selectedBarMetrics && (
              <div className="text-[10px] font-mono text-slate-400">
                Mevcut {plannerGbId}: {selectedBarMetrics.requiredYarnCount.toLocaleString('tr-TR')} Tel (
                {selectedBarMetrics.threadingInCount}D/{selectedBarMetrics.threadingOutCount}B)
              </div>
            )}
          </div>

          {/* Maks Rapor Genişliği & Dağılım */}
          <div className="bg-[#0B0F17] border border-slate-800 rounded p-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-300">Maks. Rapor:</span>
              <div className="flex items-center gap-1">
                {[32, 64, 96, 120].map((mr) => (
                  <button
                    key={mr}
                    type="button"
                    onClick={() => setPlannerMaxRepeat(mr)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                      plannerMaxRepeat === mr
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-[#111827] text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {mr}İ
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-1 pt-0.5">
              <span className="text-[11px] font-semibold text-slate-300">Dağılım:</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPlannerStyle('balanced')}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                    plannerStyle === 'balanced'
                      ? 'bg-emerald-600/30 text-emerald-200 border-emerald-500'
                      : 'bg-[#111827] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  Eşit Dağıtılmış
                </button>
                <button
                  type="button"
                  onClick={() => setPlannerStyle('block')}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                    plannerStyle === 'block'
                      ? 'bg-emerald-600/30 text-emerald-200 border-emerald-500'
                      : 'bg-[#111827] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  Blok
                </button>
              </div>
            </div>

            <label className="flex items-center gap-1.5 pt-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={plannerUpdateRepeatWidth}
                onChange={(e) => setPlannerUpdateRepeatWidth(e.target.checked)}
                className="w-3.5 h-3.5 rounded bg-[#111827] border-slate-700 text-emerald-500 cursor-pointer"
              />
              <span className="text-[10px] text-slate-300">
                Uygularken Rapor İğne Sayısını da güncelle
              </span>
            </label>
          </div>

          {/* Mevcut Raporu Değiştirmeden En Yakın Çözüm */}
          <div className="bg-[#0B0F17] border border-slate-800 rounded p-2 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-300">
                Mevcut Raporda ({currentRepeatWidth}İ) En Yakın:
              </span>
            </div>
            {targetYarnPlan.currentRepeatSuggestion && (
              <>
                <div className="font-mono text-xs text-white flex items-baseline justify-between">
                  <span>
                    <strong className="text-emerald-400">
                      {targetYarnPlan.currentRepeatSuggestion.filledCount}D
                    </strong>{' '}
                    /{' '}
                    <span className="text-rose-400">
                      {targetYarnPlan.currentRepeatSuggestion.emptyCount}B
                    </span>
                  </span>
                  <strong className="text-cyan-300">
                    {targetYarnPlan.currentRepeatSuggestion.actualYarnCount.toLocaleString('tr-TR')}{' '}
                    Tel
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-mono font-bold ${
                      targetYarnPlan.currentRepeatSuggestion.diff === 0
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }`}
                  >
                    {targetYarnPlan.currentRepeatSuggestion.diff === 0
                      ? 'TAM İSABET (0)'
                      : `Sapma: ${targetYarnPlan.currentRepeatSuggestion.diff > 0 ? '+' : ''}${targetYarnPlan.currentRepeatSuggestion.diff} Tel`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      targetYarnPlan.currentRepeatSuggestion &&
                      handleApplySuggestion(targetYarnPlan.currentRepeatSuggestion, true)
                    }
                    className="px-2 py-0.5 bg-slate-800 hover:bg-blue-600 text-slate-200 hover:text-white rounded text-[10px] font-semibold border border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {plannerGbId}&apos;e Uygula
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Hedef Makine Kapasitesini Aşıyorsa Uyarı */}
        {targetYarnPlan.isExceedingMachine && (
          <div className="bg-rose-950/60 border border-rose-700/80 text-rose-200 rounded p-2 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              Hedeflediğiniz <strong>{targetYarnPlan.targetYarnCount.toLocaleString('tr-TR')} Tel</strong>,
              mevcut makine etkin iğne kapasitesini ({usableNeedles.toLocaleString('tr-TR')} İğne)
              aşıyor. Aşağıdan makine enini artırabilir veya faynı yükseltebilirsiniz.
            </span>
          </div>
        )}

        {/* Önerilen Rapor & Taar Dizilimleri Tablosu */}
        <div className="overflow-x-auto rounded border border-slate-800 bg-[#0B0F17]">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#111827] text-slate-400 border-b border-slate-800">
                <th className="py-1.5 px-2 font-semibold">Rapor Genişliği</th>
                <th className="py-1.5 px-2 font-semibold">Dolu / Boş</th>
                <th className="py-1.5 px-2 font-semibold">Doluluk</th>
                <th className="py-1.5 px-2 font-semibold">Gerçekleşen Tel</th>
                <th className="py-1.5 px-2 font-semibold">Sapma</th>
                <th className="py-1.5 px-2 font-semibold hidden md:table-cell">Tekrar (Tam+Artan)</th>
                <th className="py-1.5 px-2 font-semibold hidden lg:table-cell">
                  Levent Başı (÷{beamSections})
                </th>
                <th className="py-1.5 px-2 font-semibold hidden sm:table-cell">Taar Önizleme (1/0)</th>
                <th className="py-1.5 px-2 font-semibold text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {targetYarnPlan.suggestions.map((sug, idx) => {
                const isExact = sug.diff === 0;
                const previewLen = Math.min(36, sug.threadingArray.length);
                return (
                  <tr
                    key={`${sug.repeatWidth}-${sug.filledCount}-${idx}`}
                    className={`hover:bg-slate-800/40 transition-colors ${
                      isExact ? 'bg-emerald-950/20' : ''
                    }`}
                  >
                    <td className="py-1.5 px-2 font-bold text-white whitespace-nowrap">
                      {sug.repeatWidth} İğne
                    </td>
                    <td className="py-1.5 px-2 whitespace-nowrap">
                      <span className="text-emerald-400 font-bold">{sug.filledCount}D</span>
                      <span className="text-slate-500"> / </span>
                      <span className="text-rose-400 font-bold">{sug.emptyCount}B</span>
                    </td>
                    <td className="py-1.5 px-2 text-slate-300 whitespace-nowrap">
                      %{sug.fillPercent}
                    </td>
                    <td className="py-1.5 px-2 font-bold text-cyan-300 whitespace-nowrap">
                      {sug.actualYarnCount.toLocaleString('tr-TR')} Tel
                    </td>
                    <td className="py-1.5 px-2 whitespace-nowrap">
                      {isExact ? (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-600/30 border border-emerald-500/70 text-emerald-300 font-bold text-[10px]">
                          TAM 0
                        </span>
                      ) : (
                        <span
                          className={`font-bold ${
                            sug.absDiff <= 3 ? 'text-amber-300' : 'text-slate-400'
                          }`}
                        >
                          {sug.diff > 0 ? `+${sug.diff}` : sug.diff} Tel
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-slate-300 hidden md:table-cell whitespace-nowrap">
                      {sug.fullRepeats} tam + {sug.remainingNeedles}İ
                    </td>
                    <td className="py-1.5 px-2 text-slate-300 hidden lg:table-cell whitespace-nowrap">
                      {sug.yarnsPerBeamSection} Tel
                    </td>
                    <td className="py-1.5 px-2 hidden sm:table-cell">
                      <div className="flex items-center gap-[1.5px] max-w-[160px] overflow-hidden">
                        {sug.threadingArray.slice(0, previewLen).map((filled, i) => (
                          <span
                            key={i}
                            className={`h-2.5 w-1 rounded-[1px] shrink-0 ${
                              filled ? 'bg-emerald-400' : 'bg-slate-700'
                            }`}
                          />
                        ))}
                        {sug.threadingArray.length > previewLen && (
                          <span className="text-[9px] text-slate-500 ml-0.5">…</span>
                        )}
                      </div>
                    </td>
                    <td className="py-1.5 px-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleApplySuggestion(sug, false)}
                        className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[10px] font-sans font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Wand2 className="w-3 h-3 shrink-0" />
                        <span>Desene Uygula</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Alternatif: Standart Dizilimle Tam Hedef Tel İçin Gereken Çalışma Eni */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              Alternatif: Tam{' '}
              <strong className="text-emerald-300">
                {targetYarnPlan.targetYarnCount.toLocaleString('tr-TR')} Tel
              </strong>{' '}
              için Standart Dizilimlere Göre Gereken Çalışma Eni (E{gaugeNumber}):
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-1.5 text-[11px]">
            {targetYarnPlan.widthSuggestions.map((ws) => (
              <div
                key={ws.label}
                className="bg-[#0B0F17] border border-slate-800 rounded p-2 flex flex-col justify-between gap-1"
              >
                <div>
                  <div className="font-semibold text-slate-200 truncate" title={ws.label}>
                    {ws.label}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">{ws.fillRatioText}</div>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-slate-800/70">
                  <div className="font-mono">
                    <div className="text-cyan-300 font-bold">{ws.requiredWidthCm} cm</div>
                    <div className="text-[9px] text-slate-500">
                      {ws.requiredWidthInch}" · {ws.neededNeedles}İ
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleWidthCmChange(ws.requiredWidthCm);
                      showToast(
                        `Makine çalışma eni ${ws.requiredWidthCm} cm (${ws.neededNeedles} iğne) olarak güncellendi.`
                      );
                    }}
                    className="px-1.5 py-0.5 bg-cyan-950 hover:bg-cyan-700 border border-cyan-700/80 text-cyan-200 hover:text-white rounded text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Eni Uygula
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. COMPACT SINGLE-BAR SAFETY LIMITS */}
      <section className="bg-[#111827] border border-slate-800 rounded-lg p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="text-xs font-bold text-white">Güvenlik Sınırları</h2>
            {onNavigateToLogs && (
              <button
                type="button"
                onClick={onNavigateToLogs}
                className="px-2 py-0.5 bg-blue-950/80 hover:bg-blue-900 border border-blue-700/80 text-blue-300 hover:text-white rounded text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                title="Erişim ve Güvenlik Loglarını Aç"
              >
                <Lock className="w-3 h-3 text-blue-400 shrink-0" />
                <span>Loglar</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleAutoClampJumps}
            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            title="Aşırı Atlamaları Sınıra Uyarla"
          >
            Atlamaları Sınırla ({safety.maxSafeShoggingJump}İ)
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          {/* Max Shogging Jump */}
          <div className="bg-[#0B0F17] p-2 rounded border border-slate-800 flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-300 whitespace-nowrap">Maks. Atlama:</span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5, 6].map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => handleSafetyChange('maxSafeShoggingJump', step)}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-bold border transition-colors cursor-pointer tabular-nums ${
                    safety.maxSafeShoggingJump === step
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-[#111827] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {step}
                </button>
              ))}
              <input
                type="number"
                min="1"
                max="24"
                value={safety.maxSafeShoggingJump}
                onChange={(e) =>
                  handleSafetyChange(
                    'maxSafeShoggingJump',
                    Math.max(1, parseInt(e.target.value, 10) || 1)
                  )
                }
                className="w-11 bg-[#111827] border border-slate-700 rounded px-1 py-0.5 text-center text-blue-400 font-mono font-bold focus:outline-none focus:border-blue-500 tabular-nums"
              />
            </div>
          </div>

          {/* Maximum Allowed Needle Span */}
          <div className="bg-[#0B0F17] p-2 rounded border border-slate-800 flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-300 whitespace-nowrap">Maks. İğne İndeksi:</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min="3"
                max="299"
                value={safety.maxAllowedNeedleNumber}
                onChange={(e) =>
                  handleSafetyChange(
                    'maxAllowedNeedleNumber',
                    Math.max(3, Math.min(299, parseInt(e.target.value, 10) || 18))
                  )
                }
                className="w-14 bg-[#111827] border border-slate-700 rounded px-1.5 py-0.5 text-center text-white font-mono font-bold focus:outline-none focus:border-blue-500 tabular-nums"
              />
              <span className="text-slate-400 text-[11px] font-mono">
                ({safety.maxAllowedNeedleNumber + 1}İ)
              </span>
            </div>
          </div>

          {/* Clash Detection */}
          <label className="bg-[#0B0F17] p-2 rounded border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
            <span className="font-semibold text-slate-300">Tarak Çarpışma Uyarısı</span>
            <input
              type="checkbox"
              checked={safety.enableClashDetection}
              onChange={(e) => handleSafetyChange('enableClashDetection', e.target.checked)}
              className="w-4 h-4 rounded bg-[#111827] border-slate-700 text-blue-600 cursor-pointer"
            />
          </label>

          {/* Empty Needle Warning */}
          <label className="bg-[#0B0F17] p-2 rounded border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
            <span className="font-semibold text-slate-300">Boş İğne Uyarısı</span>
            <input
              type="checkbox"
              checked={safety.warnOnEmptyNeedleKnitting}
              onChange={(e) => handleSafetyChange('warnOnEmptyNeedleKnitting', e.target.checked)}
              className="w-4 h-4 rounded bg-[#111827] border-slate-700 text-blue-600 cursor-pointer"
            />
          </label>
        </div>
      </section>

      {/* 4. COMPACT GUIDE BARS (GB1 - GB6) CONFIGURATION */}
      <section className="bg-[#111827] border border-slate-800 rounded-lg p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
          <div className="flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-blue-400 shrink-0" />
            <h3 className="text-xs font-bold text-white">Tarak & İplik Ayarları (GB1–GB6)</h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
              <Palette className="w-3.5 h-3.5 text-cyan-400" />
              <span>Soft Renk Öner:</span>
            </span>
            {SOFT_YARN_PALETTES.map((pal) => (
              <button
                key={pal.id}
                type="button"
                onClick={() => {
                  ALL_GB_IDS.forEach((gbId) => {
                    if (!guideBars[gbId]) return;
                    onChangeGuideBar(gbId, {
                      ...guideBars[gbId],
                      color: pal.colors[gbId],
                    });
                  });
                  showToast(`"${pal.name}" soft ip renk paleti uygulandı.`);
                }}
                title={pal.description}
                className="px-2 py-0.5 bg-[#0B0F17] hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/70 rounded text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center -space-x-1">
                  {(['GB1', 'GB2', 'GB3', 'GB4'] as GuideBarId[]).map((gId) => (
                    <span
                      key={gId}
                      className="w-2.5 h-2.5 rounded-full border border-[#0B0F17]"
                      style={{ backgroundColor: pal.colors[gId] }}
                    />
                  ))}
                </span>
                <span>{pal.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2">
          {ALL_GB_IDS.map((id) => {
            const gb = guideBars[id];
            if (!gb) return null;
            const metrics = gbMetricsMap[id];
            return (
              <div
                key={id}
                className={`rounded-lg border p-2.5 transition-colors ${
                  gb.active
                    ? 'bg-[#0B0F17] border-slate-800'
                    : 'bg-[#0B0F17]/40 border-slate-900 opacity-50'
                }`}
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={gb.color}
                      onChange={(e) => handleGbChange(id, 'color', e.target.value)}
                      className="w-5 h-5 rounded border border-slate-700 bg-transparent cursor-pointer p-0"
                      title="Özel Renk Seç"
                    />
                    <span className="font-bold text-xs text-white font-mono">{gb.id}</span>
                  </div>

                  <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={gb.active}
                      onChange={(e) => handleGbChange(id, 'active', e.target.checked)}
                      className="w-3.5 h-3.5 rounded bg-[#111827] border-slate-700 text-blue-600 focus:ring-0"
                    />
                    <span>{gb.active ? 'Aktif' : 'Pasif'}</span>
                  </label>
                </div>

                {/* Soft Önerilen İp Renkleri */}
                <div className="flex flex-wrap items-center gap-1 pt-1.5">
                  {SOFT_YARN_SWATCHES.map((swatch) => {
                    const isActiveColor = gb.color?.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        disabled={!gb.active}
                        onClick={() => handleGbChange(id, 'color', swatch.hex)}
                        title={`Soft Renk: ${swatch.name}`}
                        className={`w-3.5 h-3.5 rounded-full transition-transform cursor-pointer disabled:opacity-30 ${
                          isActiveColor
                            ? 'ring-2 ring-white scale-110'
                            : 'opacity-80 hover:opacity-100 hover:scale-110'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    );
                  })}
                </div>

                <div className="space-y-1.5 pt-2 text-xs">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-slate-400 text-[11px]">Tür:</label>
                    <select
                      disabled={!gb.active}
                      value={gb.yarnType}
                      onChange={(e) => handleGbChange(id, 'yarnType', e.target.value)}
                      className="bg-[#111827] border border-slate-700 rounded px-1.5 py-0.5 text-white text-[11px] focus:outline-none disabled:opacity-40 cursor-pointer"
                    >
                      <option value="Polyester">Polyester</option>
                      <option value="Naylon">Naylon</option>
                      <option value="Elastan">Elastan</option>
                      <option value="Pamuk">Pamuk</option>
                      <option value="Polipropilen">PP</option>
                      <option value="Akrilik">Akrilik</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="text-slate-400 text-[10px] block">dtex</label>
                      <input
                        type="number"
                        disabled={!gb.active}
                        value={gb.dtex}
                        onChange={(e) =>
                          handleGbChange(id, 'dtex', parseInt(e.target.value) || 0)
                        }
                        className="w-full bg-[#111827] border border-slate-700 rounded px-1.5 py-0.5 text-white text-xs font-mono tabular-nums focus:outline-none disabled:opacity-40"
                      />
                    </div>

                    <div>
                      <label className="text-slate-400 text-[10px] block">cN</label>
                      <input
                        type="number"
                        disabled={!gb.active}
                        value={gb.tension}
                        onChange={(e) =>
                          handleGbChange(id, 'tension', parseInt(e.target.value) || 0)
                        }
                        className="w-full bg-[#111827] border border-slate-700 rounded px-1.5 py-0.5 text-white text-xs font-mono tabular-nums focus:outline-none disabled:opacity-40"
                      />
                    </div>
                  </div>

                  {/* Saydamlık (Opacity) & Katman Sırası (Layer Z-Index) */}
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <div>
                      <div className="flex justify-between items-center text-[10px] text-slate-400 mb-0.5">
                        <span>Saydamlık</span>
                        <span className="font-mono text-emerald-400 font-bold">
                          %{Math.round((gb.opacity ?? 1.0) * 100)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.1"
                        max="1.0"
                        step="0.05"
                        disabled={!gb.active}
                        value={gb.opacity ?? 1.0}
                        onChange={(e) =>
                          handleGbChange(id, 'opacity', parseFloat(e.target.value))
                        }
                        className="w-full accent-blue-500 cursor-pointer h-1.5 disabled:opacity-40"
                      />
                    </div>

                    <div>
                      <label className="text-slate-400 text-[10px] block mb-0.5">Katman (Sıra)</label>
                      <select
                        disabled={!gb.active}
                        value={gb.zIndex ?? (parseInt(id.replace('GB', ''), 10) || 1)}
                        onChange={(e) =>
                          handleGbChange(id, 'zIndex', parseInt(e.target.value, 10))
                        }
                        className="w-full bg-[#111827] border border-slate-700 rounded px-1 py-0.5 text-white text-[11px] font-mono font-bold focus:outline-none disabled:opacity-40 cursor-pointer"
                        title="Simülasyonda önde/arkada durma sırası (1: En arkada, 6: En önde)"
                      >
                        <option value={1}>1 (En Arka)</option>
                        <option value={2}>2</option>
                        <option value={3}>3</option>
                        <option value={4}>4</option>
                        <option value={5}>5</option>
                        <option value={6}>6 (En Ön)</option>
                      </select>
                    </div>
                  </div>

                  {/* Çizgi Türü (Line Style) */}
                  <div className="flex items-center justify-between gap-1 pt-0.5">
                    <label className="text-slate-400 text-[10px] whitespace-nowrap">Çizgi Türü:</label>
                    <select
                      disabled={!gb.active}
                      value={gb.lineStyle || 'solid'}
                      onChange={(e) =>
                        handleGbChange(id, 'lineStyle', e.target.value as any)
                      }
                      className="bg-[#111827] border border-slate-700 rounded px-1.5 py-0.5 text-white text-[11px] focus:outline-none disabled:opacity-40 cursor-pointer"
                    >
                      <option value="solid">Düz (Solid)</option>
                      <option value="dashed">Kesikli (Dashed)</option>
                      <option value="long-dash">Geniş Kesikli (Long Dash)</option>
                      <option value="dotted">Noktalı (Dotted)</option>
                      <option value="dash-dot">Çizgi-Nokta (Dash-Dot)</option>
                      <option value="dash-dot-dot">Çizgi-Çift Nokta (Dash-2Dots)</option>
                    </select>
                  </div>
                </div>

                <div className="mt-2 pt-1.5 border-t border-slate-800 flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Dizilim:</span>
                  <strong className="text-blue-400 font-mono truncate max-w-[115px]" title={gb.threading || 'Full'}>
                    {gb.threading || 'Full'}
                  </strong>
                </div>

                {gb.active && metrics && (
                  <div className="mt-1.5 pt-1.5 border-t border-slate-800/60 flex justify-center">
                    <GuideBarCalcBadge
                      metrics={metrics}
                      barColor={gb.color}
                      compact={false}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
