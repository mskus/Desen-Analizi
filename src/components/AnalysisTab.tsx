import React, { useMemo, useState } from 'react';
import { PatternData, MachineProfile, GuideBarId } from '../types';
import { PatternSummaryPanel } from './PatternSummaryPanel';
import { FabricTensionChart } from './FabricTensionChart';
import { CadWorkspaceLayout, CadSidebarSection } from './ui/StudioPrimitives';
import { BarChart3, Activity, LayoutGrid, ShieldCheck } from 'lucide-react';

interface AnalysisTabProps {
  pattern: PatternData;
  fabricWidthCm?: number;
  onChangeMachine?: (machine: MachineProfile) => void;
  onOpenSafetySettings?: () => void;
}

type AnalysisSectionFilter = 'all' | 'summary' | 'tension';

const GUIDE_BAR_ORDER: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];

export const AnalysisTab: React.FC<AnalysisTabProps> = ({
  pattern,
  fabricWidthCm = 410,
  onChangeMachine,
  onOpenSafetySettings,
}) => {
  const [sectionFilter, setSectionFilter] = useState<AnalysisSectionFilter>('all');

  const activeBars = useMemo(
    () => GUIDE_BAR_ORDER.filter((id) => Boolean(pattern.guideBars?.[id]?.active)),
    [pattern.guideBars]
  );

  const analysisSidebar = (
    <>
      <CadSidebarSection title="Analiz Görünümü">
        <div className="space-y-1">
          {(
            [
              { id: 'all', label: 'Bütünsel Görünüm', icon: LayoutGrid },
              { id: 'summary', label: 'Özet & Tel Dağılımı', icon: BarChart3 },
              { id: 'tension', label: 'Gerilim & Üretim Grafiği', icon: Activity },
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
              {pattern.machine?.gauge || 'E22'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Kumaş Eni</span>
            <span className="font-mono text-[#F1F5F9] tabular-nums">{fabricWidthCm} cm</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Kurs Sayısı</span>
            <span className="font-mono text-[#F1F5F9] tabular-nums">{pattern.rows.length}</span>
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

  return (
    <CadWorkspaceLayout
      title="Desen Analizi"
      subtitle="Tel tüketimi ve gerilim dağılımı"
      meta={`${pattern.machine?.gauge || 'E22'} · ${fabricWidthCm} cm · ${pattern.rows.length}K`}
      sidebar={analysisSidebar}
      mobileTriggerLabel="Analiz Paneli"
    >
      <div className="space-y-4 font-sans">
        {(sectionFilter === 'all' || sectionFilter === 'summary') && (
          <PatternSummaryPanel
            pattern={pattern}
            fabricWidthCm={fabricWidthCm}
            onOpenSafetySettings={onOpenSafetySettings}
          />
        )}

        {(sectionFilter === 'all' || sectionFilter === 'tension') && (
          <FabricTensionChart pattern={pattern} onChangeMachine={onChangeMachine} />
        )}
      </div>
    </CadWorkspaceLayout>
  );
};
