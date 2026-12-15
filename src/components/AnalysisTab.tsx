import React from 'react';
import { PatternData, MachineProfile } from '../types';
import { PatternSummaryPanel } from './PatternSummaryPanel';
import { FabricTensionChart } from './FabricTensionChart';
import { StudioPageHeader } from './ui/StudioPrimitives';

interface AnalysisTabProps {
  pattern: PatternData;
  fabricWidthCm?: number;
  onChangeMachine?: (machine: MachineProfile) => void;
  onOpenSafetySettings?: () => void;
}

export const AnalysisTab: React.FC<AnalysisTabProps> = ({
  pattern,
  fabricWidthCm = 410,
  onChangeMachine,
  onOpenSafetySettings,
}) => {
  return (
    <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-5 py-4 space-y-4 font-sans">
      <StudioPageHeader
        title="Desen Analizi & Gerilim"
        subtitle="İğne yoğunluğu, toplam tel tüketimi, örme zorluğu ve devir bazlı gerilim dağılımı."
        meta={
          <div className="flex items-center gap-2 text-xs text-[#A7B7CC] font-mono tabular-nums">
            <span className="text-[#E0FBFC] font-sans font-semibold truncate max-w-[180px] sm:max-w-xs">
              {pattern.title}
            </span>
            <span aria-hidden="true" className="text-[#4F617B]">·</span>
            <span>{pattern.machine?.gauge || 'E22'}</span>
            <span aria-hidden="true" className="text-[#4F617B]">·</span>
            <span>{fabricWidthCm} cm</span>
          </div>
        }
      />

      <PatternSummaryPanel
        pattern={pattern}
        fabricWidthCm={fabricWidthCm}
        onOpenSafetySettings={onOpenSafetySettings}
      />

      <FabricTensionChart pattern={pattern} onChangeMachine={onChangeMachine} />
    </div>
  );
};
