import React from 'react';
import { SafetyConfig, PatternRow, GuideBarId } from '../types';
import { ShieldCheck, X, Lock } from 'lucide-react';
import { NumericInput } from './common/NumericInput';

interface SafetySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  safety: SafetyConfig;
  onChangeSafety: (updated: SafetyConfig) => void;
  rows: PatternRow[];
  onChangeRows: (rows: PatternRow[]) => void;
  onNavigateToLogs?: () => void;
}

export const SafetySettingsModal: React.FC<SafetySettingsModalProps> = ({
  isOpen,
  onClose,
  safety,
  onChangeSafety,
  rows,
  onChangeRows,
  onNavigateToLogs,
}) => {
  if (!isOpen) return null;

  const handleFieldChange = (field: keyof SafetyConfig, value: any) => {
    onChangeSafety({
      ...safety,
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
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1018]/80 backdrop-blur-xs p-3 wk-animate-fade"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#1D2432] border border-[#3D5A80]/70 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4 text-xs wk-animate-sheet"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#324056]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="font-display text-base font-bold text-white">Güvenlik Sınırları</h3>
            {onNavigateToLogs && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToLogs();
                }}
                className="px-2 py-0.5 bg-[#293241] hover:bg-[#323E52] border border-[#3B4C66] text-[#98C1D9] hover:text-[#E0FBFC] rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                title="Erişim ve Güvenlik Loglarını Aç"
              >
                <Lock className="w-3 h-3 shrink-0" />
                <span>Loglar</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-8 h-8 flex items-center justify-center text-[#A7B7CC] hover:text-white rounded-lg bg-[#293241] border border-[#3B4C66] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {/* Max Shogging Jump */}
          <div className="bg-[#293241] p-3 rounded-xl border border-[#324056] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#F1F5F9]">Maks. Güvenli Atlama</span>
              <div className="flex items-center gap-1.5">
                <NumericInput
                  value={safety.maxSafeShoggingJump}
                  min={1}
                  max={24}
                  integer
                  fallbackValue={1}
                  onChange={(val) => handleFieldChange('maxSafeShoggingJump', val)}
                  ariaLabel="Maks. Güvenli Atlama"
                  className="w-14 bg-[#151B26] border border-[#3B4C66] rounded-lg px-2 py-1 text-center text-[#E0FBFC] font-mono font-bold tabular-nums focus:outline-none focus:border-[#98C1D9]"
                />
                <span className="text-[#A7B7CC] font-medium">İğne</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5, 6].map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => handleFieldChange('maxSafeShoggingJump', step)}
                  className={`py-1 px-2.5 rounded-lg text-xs font-mono font-semibold transition-colors border cursor-pointer tabular-nums ${
                    safety.maxSafeShoggingJump === step
                      ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                      : 'bg-[#1D2432] text-[#A7B7CC] border-[#324056] hover:text-white'
                  }`}
                >
                  {step}İ
                </button>
              ))}
            </div>
          </div>

          {/* Maximum Allowed Needle Span */}
          <div className="bg-[#293241] p-3 rounded-xl border border-[#324056] flex items-center justify-between gap-2">
            <span className="font-semibold text-[#F1F5F9]">Maks. İğne İndeksi (7–299)</span>
            <div className="flex items-center gap-1.5">
              <NumericInput
                value={safety.maxAllowedNeedleNumber}
                min={7}
                max={299}
                integer
                fallbackValue={18}
                onChange={(val) => handleFieldChange('maxAllowedNeedleNumber', val)}
                ariaLabel="Maks. İğne İndeksi"
                className="w-16 bg-[#151B26] border border-[#3B4C66] rounded-lg px-2 py-1 text-center text-[#E0FBFC] font-mono font-bold tabular-nums focus:outline-none focus:border-[#98C1D9]"
              />
              <span className="text-[#98C1D9] font-mono">({safety.maxAllowedNeedleNumber + 1}İ)</span>
            </div>
          </div>

          {/* Clash Detection */}
          <label className="bg-[#293241] p-3 rounded-xl border border-[#324056] flex items-center justify-between gap-2 cursor-pointer">
            <span className="font-semibold text-[#F1F5F9]">Tarak Çarpışma Uyarısı</span>
            <input
              type="checkbox"
              checked={safety.enableClashDetection}
              onChange={(e) => handleFieldChange('enableClashDetection', e.target.checked)}
              className="w-4 h-4 rounded bg-[#151B26] border-[#3B4C66] accent-[#3D5A80] cursor-pointer"
            />
          </label>

          {/* Empty Needle Warning */}
          <label className="bg-[#293241] p-3 rounded-xl border border-[#324056] flex items-center justify-between gap-2 cursor-pointer">
            <span className="font-semibold text-[#F1F5F9]">Boş İğne Uyarısı</span>
            <input
              type="checkbox"
              checked={safety.warnOnEmptyNeedleKnitting}
              onChange={(e) =>
                handleFieldChange('warnOnEmptyNeedleKnitting', e.target.checked)
              }
              className="w-4 h-4 rounded bg-[#151B26] border-[#3B4C66] accent-[#3D5A80] cursor-pointer"
            />
          </label>

          {/* Auto-Clamp Action */}
          <div className="p-3 bg-[#293241] border border-[#324056] rounded-xl flex items-center justify-between gap-2">
            <span className="font-semibold text-[#F1F5F9]">
              Aşırı Atlamaları Sınırla ({safety.maxSafeShoggingJump}İ)
            </span>
            <button
              type="button"
              onClick={handleAutoClampJumps}
              className="h-8 px-3 bg-[#EE6C4D] hover:bg-[#F27D60] text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Uygula
            </button>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-[#324056]">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 bg-[#293241] hover:bg-[#323E52] border border-[#3B4C66] text-[#F1F5F9] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
};
