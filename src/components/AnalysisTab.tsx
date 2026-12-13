import React from 'react';
import { PatternData, MachineProfile } from '../types';
import { PatternSummaryPanel } from './PatternSummaryPanel';
import { FabricTensionChart } from './FabricTensionChart';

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
    <div className="w-full max-w-[1600px] mx-auto px-2 sm:px-3 py-2.5 space-y-3 font-sans">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
        <h1 className="text-base sm:text-lg font-bold text-white tracking-tight">
          Desen Analizi
        </h1>
        <div className="flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
          <span className="text-slate-200 font-sans font-semibold truncate max-w-[180px] sm:max-w-xs">
            {pattern.title}
          </span>
          <span aria-hidden="true">·</span>
          <span>{pattern.machine?.gauge || 'E22'}</span>
          <span aria-hidden="true">·</span>
          <span>{fabricWidthCm} cm</span>
        </div>
      </div>

      <PatternSummaryPanel
        pattern={pattern}
        fabricWidthCm={fabricWidthCm}
        onOpenSafetySettings={onOpenSafetySettings}
      />

      <FabricTensionChart pattern={pattern} onChangeMachine={onChangeMachine} />
    </div>
  );
};
