import React from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Gauge,
  Layers,
  Lightbulb,
  Palette,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  AdvisorCategory,
  AdvisorRecommendation,
  PatternAdvisorReport,
} from '../../utils/patternAdvisor';

interface SmartAdvisorPopoverProps {
  report: PatternAdvisorReport;
  onApplyFix: (recommendation: AdvisorRecommendation, useSecondary?: boolean) => void;
  onApplyAllSafeFixes: () => void;
  onOpenAnalysisTab: () => void;
  onOpenSafetySettings?: () => void;
}

const CATEGORY_ICONS: Record<AdvisorCategory, React.ComponentType<{ className?: string }>> = {
  speed: Gauge,
  tension: Activity,
  clash: Layers,
  threading: Wrench,
  efficiency: Palette,
};

export const SmartAdvisorPopover: React.FC<SmartAdvisorPopoverProps> = ({
  report,
  onApplyFix,
  onApplyAllSafeFixes,
  onOpenAnalysisTab,
  onOpenSafetySettings,
}) => {
  const {
    healthScore,
    status,
    criticalCount,
    warningCount,
    tipCount,
    recommendations,
    checks,
    safeAutoFixCount,
    analysis,
  } = report;

  // Circular SVG Progress Ring geometry
  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - Math.max(0, Math.min(100, healthScore)) / 100);

  const ringStroke =
    status === 'critical'
      ? '#FB7185'
      : status === 'caution'
      ? '#FBBF24'
      : '#34D399';

  const statusText =
    status === 'critical'
      ? `${criticalCount} Kritik Müdahale Gerekli`
      : status === 'caution'
      ? `${warningCount + tipCount} Mühendislik Önerisi`
      : 'Üretime Hazır & Dengeli';

  const passedChecksCount = checks.filter((c) => c.status === 'ok').length;

  return (
    <div
      role="dialog"
      aria-label="Akıllı Mühendislik Asistanı"
      className="absolute right-0 top-[calc(100%+6px)] w-[350px] sm:w-[430px] max-w-[calc(100vw-16px)] bg-[#1D2432]/95 backdrop-blur-md border border-[#324056] rounded-xl shadow-2xl overflow-hidden z-50 text-xs wk-animate-popover"
    >
      {/* Header with Circular Health Score Ring */}
      <div className="px-3.5 py-3 bg-[#151B26]/95 border-b border-[#253042] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
            <svg className="w-12 h-12 -rotate-90" viewBox="0 0 52 52" aria-hidden="true">
              <circle
                cx="26"
                cy="26"
                r={radius}
                fill="none"
                stroke="#253042"
                strokeWidth="4.5"
              />
              <circle
                cx="26"
                cy="26"
                r={radius}
                fill="none"
                stroke={ringStroke}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                style={{ transition: 'stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1)' }}
              />
            </svg>
            <span className="absolute font-mono text-xs font-extrabold text-[#F1F5F9] tabular-nums">
              {healthScore}
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
              <span className="font-bold text-[#F1F5F9] truncate">
                Akıllı Mühendislik Asistanı
              </span>
            </div>
            <div
              className={`text-[11px] font-semibold mt-0.5 ${
                status === 'critical'
                  ? 'text-rose-300'
                  : status === 'caution'
                  ? 'text-amber-300'
                  : 'text-emerald-300'
              }`}
            >
              {statusText}
            </div>
            <div className="text-[10px] font-mono text-[#8EA2BA] tabular-nums mt-0.5">
              {analysis.activeBars.length} Tarak · Maks ±{analysis.difficulty.maxShogJump} İğne ·{' '}
              Zorluk {analysis.difficulty.score}/100 · {passedChecksCount}/{checks.length} Kontrol
            </div>
          </div>
        </div>
      </div>

      {/* Bulk Auto-Fix Bar */}
      {safeAutoFixCount > 0 && (
        <div className="px-3.5 py-2 bg-[#172030] border-b border-[#253042] flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#C8D5E5]">
            <strong className="text-[#E0FBFC] font-mono tabular-nums">
              {safeAutoFixCount}
            </strong>{' '}
            otomatik güvenli düzeltme hazır
          </span>
          <button
            type="button"
            onClick={onApplyAllSafeFixes}
            className="h-7 px-2.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 wk-press"
          >
            <Wrench className="w-3 h-3" />
            <span>Tüm Güvenli Düzeltmeleri Uygula</span>
          </button>
        </div>
      )}

      {/* Recommendation Cards & Live Engineering Diagnostic Matrix */}
      <div className="max-h-[400px] overflow-y-auto p-2.5 space-y-2.5">
        {recommendations.length === 0 ? (
          <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-700/50 flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="font-bold text-emerald-200">
                Tüm Mühendislik Kontrolleri Başarılı
              </div>
              <p className="text-[11px] text-[#C8D5E5] leading-snug mt-0.5">
                Devir, tansiyon, rapor sınırları, taar dizilimi, Z katmanları ve örme zorluğu güvenli aralıkta.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {recommendations.map((rec) => {
              const isCrit = rec.severity === 'critical';
              const isWarn = rec.severity === 'warning';
              const CatIcon = CATEGORY_ICONS[rec.category];

              return (
                <div
                  key={rec.id}
                  className={`p-2.5 rounded-xl border space-y-2 transition-colors ${
                    isCrit
                      ? 'bg-rose-950/35 border-rose-700/65'
                      : isWarn
                      ? 'bg-amber-950/30 border-amber-700/60'
                      : 'bg-[#151B26] border-[#324056]'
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
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-bold leading-snug ${
                            isCrit
                              ? 'text-rose-200'
                              : isWarn
                              ? 'text-amber-200'
                              : 'text-[#E0FBFC]'
                          }`}
                        >
                          {rec.title}
                        </span>
                        <CatIcon className="w-3.5 h-3.5 text-[#8EA2BA] shrink-0" />
                      </div>
                      <p className="text-[11px] text-[#C8D5E5] leading-relaxed mt-0.5 whitespace-normal">
                        {rec.description}
                      </p>
                    </div>
                  </div>

                  {/* Impact + 1-Click Action Row */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/5">
                    <span className="text-[10px] font-mono text-[#98C1D9] truncate max-w-[195px]">
                      {rec.impactLabel}
                    </span>
                    <div className="flex items-center gap-1.5 ml-auto">
                      {rec.secondaryActionLabel && rec.secondaryFixType && (
                        <button
                          type="button"
                          onClick={() => onApplyFix(rec, true)}
                          className="h-6.5 px-2 rounded-md bg-[#293241] hover:bg-[#323E52] border border-[#3B4C66] text-[11px] font-semibold text-[#E2ECF5] cursor-pointer wk-press"
                        >
                          {rec.secondaryActionLabel}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onApplyFix(rec, false)}
                        className={`h-6.5 px-2.5 rounded-md text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer wk-press ${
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
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Detailed 6-Pillar Live Engineering Checks */}
        <div className="rounded-xl bg-[#151B26]/90 border border-[#253042] overflow-hidden">
          <div className="px-2.5 py-1.5 border-b border-[#253042] flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#8EA2BA]">
            <span>Canlı Mühendislik Kontrolleri</span>
            <span className="font-mono tabular-nums text-[#E0FBFC]">
              {passedChecksCount}/{checks.length} Uygun
            </span>
          </div>
          <div className="divide-y divide-[#253042]/70">
            {checks.map((chk) => {
              const Icon = CATEGORY_ICONS[chk.category];
              return (
                <div
                  key={chk.id}
                  className="px-2.5 py-1.5 flex items-start justify-between gap-2"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {chk.status === 'critical' ? (
                      <AlertOctagon className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    ) : chk.status === 'warning' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Icon className="w-3 h-3 text-[#7C90AA] shrink-0" />
                        <span className="text-[11px] font-semibold text-[#F1F5F9]">
                          {chk.label}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#98A9BF] leading-snug mt-0.5 whitespace-normal">
                        {chk.detail}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[10px] font-bold tabular-nums whitespace-nowrap shrink-0 mt-0.5 ${
                      chk.status === 'critical'
                        ? 'text-rose-300'
                        : chk.status === 'warning'
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {chk.metric}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="px-3 py-2 bg-[#151B26]/95 border-t border-[#253042] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenAnalysisTab}
          className="h-7.5 px-2.5 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer wk-press"
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Teknik Analize Git</span>
        </button>
        {onOpenSafetySettings && (
          <button
            type="button"
            onClick={onOpenSafetySettings}
            className="h-7.5 px-2.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#E2ECF5] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer wk-press"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#98C1D9]" />
            <span>Emniyet Limitleri</span>
          </button>
        )}
      </div>
    </div>
  );
};
