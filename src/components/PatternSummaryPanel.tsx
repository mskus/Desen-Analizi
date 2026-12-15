import React, { useState, useMemo } from 'react';
import { PatternData, GuideBarId } from '../types';
import { defaultSafetyConfig } from '../data/patternLibrary';
import { calculateGuideBarMetrics } from '../utils/fabricCalculator';
import {
  Layers,
  Gauge,
  AlertTriangle,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  BarChart3,
} from 'lucide-react';

interface PatternSummaryPanelProps {
  pattern: PatternData;
  fabricWidthCm?: number;
  onOpenSafetySettings?: () => void;
}

export const PatternSummaryPanel: React.FC<PatternSummaryPanelProps> = ({
  pattern,
  fabricWidthCm = 410,
  onOpenSafetySettings,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);

  const rows = pattern.rows || [];
  const guideBars = pattern.guideBars || {};

  const activeGbIds = useMemo(
    () =>
      (['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'] as GuideBarId[]).filter(
        (id) => guideBars[id]?.active
      ),
    [guideBars]
  );

  const currentRpm = pattern.machine?.rpm || 600;
  const effectiveSafety = pattern.safety || defaultSafetyConfig;

  const gbCalculations = useMemo(() => {
    const map: Partial<Record<GuideBarId, ReturnType<typeof calculateGuideBarMetrics>>> = {};
    activeGbIds.forEach((id) => {
      const gb = guideBars[id];
      if (gb) {
        map[id] = calculateGuideBarMetrics(
          id,
          gb,
          rows,
          pattern.machine,
          effectiveSafety,
          fabricWidthCm
        );
      }
    });
    return map;
  }, [activeGbIds, guideBars, rows, pattern.machine, effectiveSafety, fabricWidthCm]);

  const needleDensityMetrics = useMemo(() => {
    if (activeGbIds.length === 0) {
      return {
        totalFilledNeedles: 0,
        totalEmptyNeedles: 0,
        fillRatePercent: 0,
        needleLimit: 0,
        densityLabel: 'Boş',
        densityColor: 'text-slate-400',
      };
    }

    let totalFilled = 0;
    let totalSlots = 0;
    let needleLimit = 0;

    activeGbIds.forEach((id) => {
      const calc = gbCalculations[id];
      if (calc) {
        totalFilled += calc.threadingInCount;
        totalSlots += calc.threadingRepeat;
        if (calc.needleLimit > needleLimit) {
          needleLimit = calc.needleLimit;
        }
      }
    });

    const totalEmpty = Math.max(0, totalSlots - totalFilled);
    const fillRatePercent = totalSlots > 0 ? Math.round((totalFilled / totalSlots) * 100) : 0;

    let densityLabel = 'Dengeli';
    let densityColor = 'text-emerald-400';

    if (fillRatePercent > 80) {
      densityLabel = 'Yoğun';
      densityColor = 'text-blue-400';
    } else if (fillRatePercent < 40) {
      densityLabel = 'Seyrek';
      densityColor = 'text-amber-400';
    }

    return {
      totalFilledNeedles: totalFilled,
      totalEmptyNeedles: totalEmpty,
      fillRatePercent,
      needleLimit,
      densityLabel,
      densityColor,
    };
  }, [activeGbIds, gbCalculations]);

  const yarnConsumptionMetrics = useMemo(() => {
    let totalYarnEnds = 0;
    const barBreakdown: Array<{
      gbId: GuideBarId;
      name: string;
      color: string;
      yarnType: string;
      dtex: number;
      requiredYarnCount: number;
    }> = [];

    activeGbIds.forEach((id) => {
      const gb = guideBars[id];
      const calc = gbCalculations[id];
      if (gb && calc) {
        totalYarnEnds += calc.requiredYarnCount;
        barBreakdown.push({
          gbId: id,
          name: gb.name || id,
          color: gb.color || '#3b82f6',
          yarnType: gb.yarnType || 'Polyester',
          dtex: gb.dtex || 167,
          requiredYarnCount: calc.requiredYarnCount,
        });
      }
    });

    let maxJump = 0;
    rows.forEach((r) => {
      activeGbIds.forEach((id) => {
        const val = r[id] || 0;
        if (val > maxJump) maxJump = val;
      });
    });

    const estRunnerLengthMm = Math.round(480 + maxJump * 85 + (currentRpm / 600) * 40);

    return {
      totalYarnEnds,
      barBreakdown,
      estRunnerLengthMm,
    };
  }, [activeGbIds, guideBars, gbCalculations, rows, currentRpm]);

  const knittingDifficultyMetrics = useMemo(() => {
    if (rows.length === 0 || activeGbIds.length === 0) {
      return {
        score: 0,
        level: 'Veri Yok',
        levelColor: 'text-slate-400',
        isExtremeRisk: false,
        maxShogJump: 0,
        maxGbGap: 0,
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
          const gap = Math.abs((r[activeGbIds[i]] || 0) - (r[activeGbIds[i + 1]] || 0));
          if (gap > maxGbGap) maxGbGap = gap;
        }
      });
    }

    let score =
      maxShogJump * 5.5 +
      avgShogJump * 8 +
      activeGbIds.length * 4 +
      (currentRpm / 600) * 10 +
      maxGbGap * 2.5;
    score = Math.min(100, Math.max(10, Math.round(score)));

    let level = 'Kolay';
    let levelColor = 'text-emerald-400';
    let isExtremeRisk = false;

    if (score >= 75 || maxShogJump >= 8) {
      level = 'Yüksek Risk';
      levelColor = 'text-rose-400';
      isExtremeRisk = true;
    } else if (score >= 50 || maxShogJump >= 5) {
      level = 'Zor';
      levelColor = 'text-amber-400';
    } else if (score >= 30) {
      level = 'Orta';
      levelColor = 'text-blue-400';
    }

    return {
      score,
      level,
      levelColor,
      maxShogJump,
      maxGbGap,
      isExtremeRisk,
    };
  }, [rows, activeGbIds, currentRpm]);

  return (
    <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-3.5 space-y-3 font-sans">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#253042]">
        <h2 className="text-sm font-bold text-[#F1F5F9]">Mühendislik Özeti</h2>

        <div className="flex items-center gap-2">
          {onOpenSafetySettings && (
            <button
              type="button"
              onClick={onOpenSafetySettings}
              className="px-2.5 py-1.5 bg-[#293241] hover:bg-[#323E52] text-[#F1F5F9] border border-[#324056] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              Güvenlik Sınırları
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-2.5 py-1.5 bg-[#151B26] hover:bg-[#293241] text-[#A7B7CC] hover:text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer border border-[#324056]"
          >
            <span>{isExpanded ? 'Gizle' : 'Göster'}</span>
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Card 1: Needle Density */}
          <div className="bg-[#151B26] border border-[#253042] rounded-xl p-3.5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#A7B7CC] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                  <span>İğne Yoğunluğu</span>
                </span>
                <span className={`text-xs font-semibold ${needleDensityMetrics.densityColor}`}>
                  {needleDensityMetrics.densityLabel}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-2xl font-bold text-[#F1F5F9] font-mono tabular-nums">
                  %{needleDensityMetrics.fillRatePercent}
                </span>
                <div className="w-24 bg-[#293241] h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-[#98C1D9] h-full rounded-full transition-all"
                    style={{ width: `${needleDensityMetrics.fillRatePercent}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#253042] grid grid-cols-3 gap-1 text-[11px] font-mono tabular-nums">
              <div>
                <span className="text-[#7C90AA] font-sans block text-[11px]">Dolu</span>
                <strong className="text-emerald-400">{needleDensityMetrics.totalFilledNeedles}</strong>
              </div>
              <div>
                <span className="text-[#7C90AA] font-sans block text-[11px]">Boş</span>
                <strong className="text-rose-400">{needleDensityMetrics.totalEmptyNeedles}</strong>
              </div>
              <div>
                <span className="text-[#7C90AA] font-sans block text-[11px]">Limit</span>
                <strong className="text-[#F1F5F9]">{needleDensityMetrics.needleLimit}</strong>
              </div>
            </div>
          </div>

          {/* Card 2: Total Yarn Ends */}
          <div className="bg-[#151B26] border border-[#253042] rounded-xl p-3.5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#A7B7CC] flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                  <span>Toplam Tel</span>
                </span>
                <span className="text-[11px] font-mono text-[#7C90AA] tabular-nums">
                  ~{yarnConsumptionMetrics.estRunnerLengthMm} mm/rack
                </span>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-[#E0FBFC] font-mono tabular-nums">
                  {yarnConsumptionMetrics.totalYarnEnds.toLocaleString('tr-TR')}
                </span>
                <span className="text-xs text-[#7C90AA]">tel</span>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#253042] flex flex-wrap gap-1.5">
              {yarnConsumptionMetrics.barBreakdown.map((bar) => (
                <span
                  key={bar.gbId}
                  className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold flex items-center gap-1.5 bg-[#1D2432] border border-[#324056]"
                  style={{ color: bar.color }}
                  title={`${bar.name} (${bar.yarnType} ${bar.dtex} dtex)`}
                >
                  <span>{bar.gbId}</span>
                  <span className="text-[#F1F5F9]">{bar.requiredYarnCount}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Card 3: Difficulty */}
          <div className="bg-[#151B26] border border-[#253042] rounded-xl p-3.5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#A7B7CC] flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-[#EE6C4D] shrink-0" />
                  <span>Örme Zorluğu</span>
                </span>
                <span className="text-xs font-mono font-bold text-[#F1F5F9] tabular-nums">
                  {knittingDifficultyMetrics.score}/100
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {knittingDifficultyMetrics.isExtremeRisk ? (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span className={`text-base font-bold ${knittingDifficultyMetrics.levelColor}`}>
                    {knittingDifficultyMetrics.level}
                  </span>
                </div>
                <div className="w-24 bg-[#293241] h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      knittingDifficultyMetrics.score >= 75
                        ? 'bg-[#EE6C4D]'
                        : knittingDifficultyMetrics.score >= 50
                        ? 'bg-amber-400'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${knittingDifficultyMetrics.score}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#253042] grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
              <div>
                <span className="text-[#7C90AA] font-sans block text-[11px]">Maks Atlama</span>
                <strong className="text-[#F1F5F9]">{knittingDifficultyMetrics.maxShogJump} İğne</strong>
              </div>
              <div>
                <span className="text-[#7C90AA] font-sans block text-[11px]">Tarak Farkı</span>
                <strong className="text-[#F1F5F9]">{knittingDifficultyMetrics.maxGbGap} İğne</strong>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
