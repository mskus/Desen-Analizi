import React from 'react';
import { MachineSettingsTab } from './MachineSettingsTab';
import {
  MachineProfile,
  GuideBarConfig,
  GuideBarId,
  SafetyConfig,
  PatternRow,
  MachineWorkspacePrefs,
  ActiveTab,
} from '../types';

interface MachineProfileTabProps {
  machine: MachineProfile;
  onChangeMachine: (updated: MachineProfile) => void;
  guideBars: Record<GuideBarId, GuideBarConfig>;
  onChangeGuideBar: (id: GuideBarId, updated: GuideBarConfig) => void;
  safety: SafetyConfig;
  onChangeSafety: (updated: SafetyConfig) => void;
  rows: PatternRow[];
  onChangeRows: (rows: PatternRow[]) => void;
  fabricWidthCm?: number;
  onChangeFabricWidth?: (widthCm: number, preserveTotalNeedles?: boolean) => void;
  machinePrefs?: MachineWorkspacePrefs;
  onChangeMachinePrefs?: (partial: Partial<MachineWorkspacePrefs>) => void;
  maxActiveGuideBars?: number;
  onNavigateTab?: (tab: ActiveTab) => void;
}

export const MachineProfileTab: React.FC<MachineProfileTabProps> = (props) => (
  <MachineSettingsTab {...props} initialSubTab="machine" />
);
