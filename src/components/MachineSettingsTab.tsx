import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  MachineProfile,
  GuideBarConfig,
  GuideBarId,
  SafetyConfig,
  PatternRow,
  SavedMachineProfile,
  MachineWorkspacePrefs,
  ActiveTab,
} from '../types';
import {
  Check,
  Lock,
  AlertTriangle,
  ArrowUpDown,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  BookmarkPlus,
  Trash2,
  Sparkles,
  Cpu,
  SlidersHorizontal,
  Layers,
  Copy,
  Zap,
  ShieldCheck,
  GitCompare,
  X,
} from 'lucide-react';
import { CadWorkspaceLayout } from './ui/StudioPrimitives';
import { NumericInput } from './common/NumericInput';
import {
  calculateGuideBarMetrics,
  GuideBarCalcBadge,
  parseMachineGauge,
  getMachineTotalNeedles,
  planTargetYarnCount,
  planProportionalTargetSuggestions,
  adaptThreadingPreservingPattern,
  planJointNonOverlappingThreadings,
  evaluateDynamicBarCollisions,
  formatThreadingRuns,
  countExactYarnsForThreading,
  TargetYarnSuggestion,
  ThreadingAdaptMode,
  JointNonOverlappingPlanResult,
} from '../utils/fabricCalculator';
import { SOFT_YARN_PALETTES, SOFT_YARN_SWATCHES } from '../utils/yarnColors';
import { ALL_GB_IDS } from '../utils/patternTableCalc';
import {
  getCachedSavedMachines,
  subscribeToSavedMachines,
  saveMachineProfileToCloud,
  deleteMachineProfileFromCloud,
  createMachineSlugId,
} from '../services/machineSyncService';
import { logActivityEvent } from '../services/loggingService';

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
  onChangeFabricWidth?: (widthCm: number, preserveTotalNeedles?: boolean) => void;
  machinePrefs?: MachineWorkspacePrefs;
  onChangeMachinePrefs?: (partial: Partial<MachineWorkspacePrefs>) => void;
  maxActiveGuideBars?: number;
  initialSubTab?: 'machine' | 'planner' | 'bars';
  onNavigateTab?: (tab: ActiveTab) => void;
}

interface MachinePreset {
  id: string;
  label: string;
  brandModel: string;
  machineType: string;
  gauge: string;
  widthCm: number;
  rpm: number;
  efficiency: number;
  coursesPerCm: number;
  walesPerCm: number;
  beamSections: number;
  powerKw: number;
  voltageV: number;
  loadFactorPct: number;
}

const MACHINE_PRESETS: MachinePreset[] = [
  {
    id: 'hrd6-410',
    label: 'Run Yuan HRD6-EL — 410 cm (E22)',
    brandModel: 'Run Yuan HRD6-EL',
    machineType: 'Çift Plaka Raşel (HRD6-EL)',
    gauge: 'E22',
    widthCm: 410,
    rpm: 750,
    efficiency: 88,
    coursesPerCm: 14,
    walesPerCm: 9,
    beamSections: 4,
    powerKw: 22,
    voltageV: 380,
    loadFactorPct: 78,
  },
  {
    id: 'hrd6-186',
    label: 'Run Yuan HRD6-EL 186" — 472.4 cm (E22)',
    brandModel: 'Run Yuan HRD6-EL 186"',
    machineType: 'Çift Plaka Raşel (HRD6-EL)',
    gauge: 'E22',
    widthCm: 472.4,
    rpm: 720,
    efficiency: 88,
    coursesPerCm: 14,
    walesPerCm: 9,
    beamSections: 4,
    powerKw: 24,
    voltageV: 380,
    loadFactorPct: 78,
  },
  {
    id: 'hrd6-160',
    label: 'Run Yuan HRD6-EL 160" — 406.4 cm (E22)',
    brandModel: 'Run Yuan HRD6-EL 160"',
    machineType: 'Çift Plaka Raşel (HRD6-EL)',
    gauge: 'E22',
    widthCm: 406.4,
    rpm: 780,
    efficiency: 88,
    coursesPerCm: 14,
    walesPerCm: 9,
    beamSections: 4,
    powerKw: 22,
    voltageV: 380,
    loadFactorPct: 78,
  },
  {
    id: 'karl-hks3m',
    label: 'Karl Mayer HKS 3-M — 330.2 cm (E28)',
    brandModel: 'Karl Mayer HKS 3-M',
    machineType: 'Yüksek Hızlı Triko (HKS 3-M)',
    gauge: 'E28',
    widthCm: 330.2,
    rpm: 1650,
    efficiency: 94,
    coursesPerCm: 20,
    walesPerCm: 11.2,
    beamSections: 6,
    powerKw: 18.5,
    voltageV: 400,
    loadFactorPct: 75,
  },
  {
    id: 'karl-hdr67',
    label: 'Karl Mayer HDR 6-7 EL — 350 cm (E22)',
    brandModel: 'Karl Mayer HDR 6-7 EL',
    machineType: 'Çift Plaka Raşel (HDR EL)',
    gauge: 'E22',
    widthCm: 350,
    rpm: 700,
    efficiency: 89,
    coursesPerCm: 14,
    walesPerCm: 9,
    beamSections: 4,
    powerKw: 24,
    voltageV: 400,
    loadFactorPct: 80,
  },
  {
    id: 'karl-tm4ts',
    label: 'Karl Mayer TM 4-TS — 472.4 cm (E24)',
    brandModel: 'Karl Mayer TM 4-TS',
    machineType: 'Havlu & Bukle Triko (TM 4-TS)',
    gauge: 'E24',
    widthCm: 472.4,
    rpm: 950,
    efficiency: 90,
    coursesPerCm: 16,
    walesPerCm: 9.5,
    beamSections: 6,
    powerKw: 26,
    voltageV: 400,
    loadFactorPct: 78,
  },
  {
    id: 'runyuan-rdpj62',
    label: 'Run Yuan RDPJ 6/2 — 350.5 cm (E24)',
    brandModel: 'Run Yuan RDPJ 6/2',
    machineType: 'Jakarlı Çift Plaka (RDPJ 6/2)',
    gauge: 'E24',
    widthCm: 350.5,
    rpm: 680,
    efficiency: 87,
    coursesPerCm: 15,
    walesPerCm: 9.5,
    beamSections: 4,
    powerKw: 22,
    voltageV: 380,
    loadFactorPct: 82,
  },
  {
    id: 'raschel-130',
    label: 'Raşel 130" — 330.2 cm (E28)',
    brandModel: 'Raşel 130" E28',
    machineType: 'Standart Raşel (E28)',
    gauge: 'E28',
    widthCm: 330.2,
    rpm: 850,
    efficiency: 90,
    coursesPerCm: 18,
    walesPerCm: 11,
    beamSections: 4,
    powerKw: 18,
    voltageV: 380,
    loadFactorPct: 76,
  },
  {
    id: 'tricot-210',
    label: 'Triko 210" — 533.4 cm (E32)',
    brandModel: 'Triko 210" E32',
    machineType: 'Geniş En Triko (E32)',
    gauge: 'E32',
    widthCm: 533.4,
    rpm: 1100,
    efficiency: 92,
    coursesPerCm: 22,
    walesPerCm: 12.6,
    beamSections: 6,
    powerKw: 28,
    voltageV: 380,
    loadFactorPct: 78,
  },
];

const GAUGE_OPTIONS = ['E14', 'E16', 'E18', 'E20', 'E22', 'E24', 'E28', 'E32', 'E36'];
const QUICK_WIDTHS_CM = [330, 410, 472, 533];

type MachineSubTab = 'machine' | 'planner' | 'bars';
type PlannerMode = 'proportional' | 'preserve' | 'alternate' | 'width';

interface PlannerUndoSnapshot {
  prevBars: Partial<Record<GuideBarId, GuideBarConfig>>;
  prevMaxAllowedNeedleNumber: number;
  prevFabricWidthCm: number;
}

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
  machinePrefs,
  onChangeMachinePrefs,
  maxActiveGuideBars = 6,
  initialSubTab,
  onNavigateTab,
}) => {
  const [subTab, setSubTab] = useState<MachineSubTab>(
    initialSubTab ?? machinePrefs?.subTab ?? 'machine'
  );

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const navigateSection = (target: MachineSubTab) => {
    if (onNavigateTab) {
      onNavigateTab(target === 'bars' ? 'combs' : target);
    } else {
      setSubTab(target);
    }
  };
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Hedef Tel Planlayıcı durumları — varsayılan olarak kayıtlı kullanıcı tercihleri veya aktif taraklar gelir
  const [targetYarnInput, setTargetYarnInput] = useState<number>(
    machinePrefs?.targetYarnInput ?? 815
  );
  const [selectedPlannerGbs, setSelectedPlannerGbs] = useState<GuideBarId[]>(() => {
    const activeIds = ALL_GB_IDS.filter((id) => guideBars[id]?.active);
    const saved = machinePrefs?.selectedPlannerGbs;
    if (saved && saved.length > 0) {
      // Eski varsayılan 6 taraklı kayıt varsa fakat desende daha az aktif tarak varsa aktif taraklara hizala
      if (saved.length === ALL_GB_IDS.length && activeIds.length > 0 && activeIds.length < ALL_GB_IDS.length) {
        return activeIds;
      }
      const activeSaved = saved.filter((id) => guideBars[id]?.active);
      return activeSaved.length > 0 ? activeSaved : activeIds.length > 0 ? activeIds : [...saved];
    }
    return activeIds.length > 0 ? activeIds : ['GB1'];
  });
  const [plannerMode, setPlannerMode] = useState<PlannerMode>(
    machinePrefs?.plannerMode ?? 'proportional'
  );
  const [plannerAdaptMode, setPlannerAdaptMode] = useState<ThreadingAdaptMode>(
    machinePrefs?.plannerAdaptMode ?? 'trim_ends'
  );
  const [plannerMaxRepeat, setPlannerMaxRepeat] = useState<number>(
    machinePrefs?.plannerMaxRepeat ?? 96
  );
  const [isMaxRepeatManual, setIsMaxRepeatManual] = useState<boolean>(
    machinePrefs?.isMaxRepeatManual ?? false
  );
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [undoSnapshot, setUndoSnapshot] = useState<PlannerUndoSnapshot | null>(null);
  const [previewedRowKey, setPreviewedRowKey] = useState<string | null>(null);
  const [diagramCompareMode, setDiagramCompareMode] = useState<'planned' | 'current'>('planned');
  const [diagramFocusBar, setDiagramFocusBar] = useState<GuideBarId | null>(null);
  const [preventCourseOverlap, setPreventCourseOverlap] = useState<boolean>(
    machinePrefs?.preventCourseOverlap ?? true
  );
  const [overlapMargin, setOverlapMargin] = useState<0 | 1 | 2>(
    machinePrefs?.overlapMargin ?? 0
  );

  // Tarak kartlarında gelişmiş görünüm ayarları aç/kapa
  const [expandedVisualGb, setExpandedVisualGb] = useState<Record<string, boolean>>({});
  const [guideProfileName, setGuideProfileName] = useState<string>('');
  const [pinnedCompareKeys, setPinnedCompareKeys] = useState<string[]>([]);

  // Kayıtlı makineler (Firestore + yerel önbellek)
  const [savedMachines, setSavedMachines] = useState<SavedMachineProfile[]>(() =>
    getCachedSavedMachines()
  );
  const [saveMachineName, setSaveMachineName] = useState<string>(
    machinePrefs?.saveMachineName && machinePrefs.saveMachineName.trim().length > 0
      ? machinePrefs.saveMachineName
      : machine.brandModel || ''
  );
  const [confirmDeleteMachineId, setConfirmDeleteMachineId] = useState<string | null>(null);
  const [isSavingMachine, setIsSavingMachine] = useState<boolean>(false);

  // Buluttan gelen kullanıcı tercihleri geç yüklenirse bir kez senkronize et
  const hydratedPrefsRef = useRef<string>('');
  useEffect(() => {
    if (!machinePrefs) return;
    const sig = JSON.stringify(machinePrefs);
    if (hydratedPrefsRef.current === '' && sig) {
      hydratedPrefsRef.current = sig;
      if (!initialSubTab) {
        setSubTab(machinePrefs.subTab);
      }
      setTargetYarnInput(machinePrefs.targetYarnInput);
      if (machinePrefs.selectedPlannerGbs.length > 0) {
        const activeOnly = machinePrefs.selectedPlannerGbs.filter((id) =>
          Boolean(guideBars[id]?.active)
        );
        if (activeOnly.length > 0) {
          setSelectedPlannerGbs(activeOnly);
        } else {
          setSelectedPlannerGbs(ALL_GB_IDS.filter((id) => Boolean(guideBars[id]?.active)));
        }
      }
      setPlannerMode(machinePrefs.plannerMode);
      setPlannerAdaptMode(machinePrefs.plannerAdaptMode);
      setPlannerMaxRepeat(machinePrefs.plannerMaxRepeat);
      setIsMaxRepeatManual(machinePrefs.isMaxRepeatManual);
      setPreventCourseOverlap(machinePrefs.preventCourseOverlap);
      setOverlapMargin(machinePrefs.overlapMargin);
      if (machinePrefs.saveMachineName) {
        setSaveMachineName(machinePrefs.saveMachineName);
      }
    }
  }, [machinePrefs]);

  // Tüm Makine & Planlayıcı ayarlarını otomatik olarak kalıcı workspace'e aktar
  useEffect(() => {
    if (!onChangeMachinePrefs) return;
    onChangeMachinePrefs({
      subTab,
      targetYarnInput,
      selectedPlannerGbs,
      plannerMode,
      plannerAdaptMode,
      plannerMaxRepeat,
      isMaxRepeatManual,
      preventCourseOverlap,
      overlapMargin,
      saveMachineName,
    });
  }, [
    subTab,
    targetYarnInput,
    selectedPlannerGbs,
    plannerMode,
    plannerAdaptMode,
    plannerMaxRepeat,
    isMaxRepeatManual,
    preventCourseOverlap,
    overlapMargin,
    saveMachineName,
    onChangeMachinePrefs,
  ]);

  useEffect(() => {
    const unsub = subscribeToSavedMachines((list) => {
      setSavedMachines(list);
    });
    return () => unsub();
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const handleMachineFieldChange = (field: keyof MachineProfile, value: any) => {
    const nextMachine: MachineProfile = {
      ...machine,
      [field]: value,
    };
    // Fayn değiştiğinde toplam iğneyi En × yeni Fayn ile otomatik güncelle
    if (field === 'gauge') {
      nextMachine.totalNeedles = undefined;
    }
    onChangeMachine(nextMachine);
  };

  const handleWidthCmChange = (rawCm: number) => {
    const clampedCm = Math.max(10, Math.min(2000, Math.round(rawCm * 10) / 10));
    const inchVal = Math.round((clampedCm / 2.54) * 10) / 10;
    const mmVal = Math.round(clampedCm * 10);
    onChangeMachine({
      ...machine,
      workingWidthMm: mmVal,
      workingWidthInch: inchVal,
      totalNeedles: undefined,
    });
    if (onChangeFabricWidth) {
      onChangeFabricWidth(clampedCm, false);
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
      totalNeedles: undefined,
    });
    if (onChangeFabricWidth) {
      onChangeFabricWidth(cmVal, false);
    }
  };

  const handleTotalNeedlesChange = (exactNeedles: number) => {
    const clamped = Math.max(1, Math.min(50000, Math.round(exactNeedles)));
    const gNum = parseMachineGauge(machine.gauge);
    const inchVal = Math.round((clamped / gNum) * 10) / 10;
    const cmVal = Math.max(10, Math.min(2000, Math.round((clamped / gNum) * 2.54 * 10) / 10));
    const mmVal = Math.round(cmVal * 10);
    onChangeMachine({
      ...machine,
      totalNeedles: clamped,
      workingWidthMm: mmVal,
      workingWidthInch: inchVal,
    });
  };

  const handleResetTotalNeedlesAuto = () => {
    onChangeMachine({
      ...machine,
      totalNeedles: undefined,
    });
    showToast('Toplam makine iğnesi En × Fayn hesabına döndürüldü.');
  };

  const handleApplyPreset = (presetId: string) => {
    if (presetId.startsWith('saved:')) {
      const savedId = presetId.slice('saved:'.length);
      const saved = savedMachines.find((m) => m.id === savedId);
      if (saved) handleApplySavedMachine(saved);
      return;
    }

    const preset = MACHINE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const inchVal = Math.round((preset.widthCm / 2.54) * 10) / 10;
    onChangeMachine({
      ...machine,
      brandModel: preset.brandModel,
      machineType: preset.machineType,
      gauge: preset.gauge,
      workingWidthMm: Math.round(preset.widthCm * 10),
      workingWidthInch: inchVal,
      totalNeedles: undefined,
      rpm: preset.rpm,
      efficiency: preset.efficiency,
      coursesPerCm: preset.coursesPerCm,
      walesPerCm: preset.walesPerCm,
      beamSections: preset.beamSections,
      powerKw: preset.powerKw,
      voltageV: preset.voltageV,
      loadFactorPct: preset.loadFactorPct,
    });
    if (onChangeFabricWidth) {
      onChangeFabricWidth(preset.widthCm, false);
    }
    setSaveMachineName(preset.brandModel);
    showToast(`${preset.brandModel} (${preset.widthCm} cm, ${preset.gauge}) uygulandı.`);
  };

  const handleApplySavedMachine = (saved: SavedMachineProfile) => {
    const appliedMachine: MachineProfile = {
      ...machine,
      ...saved.machine,
      workingWidthMm: Math.round(saved.widthCm * 10),
      workingWidthInch: Math.round((saved.widthCm / 2.54) * 10) / 10,
    };
    onChangeMachine(appliedMachine);
    if (onChangeFabricWidth) {
      onChangeFabricWidth(saved.widthCm, Boolean(saved.machine.totalNeedles));
    }
    setSaveMachineName(saved.name);
    const needles = getMachineTotalNeedles(appliedMachine, saved.widthCm);
    showToast(`"${saved.name}" (${saved.widthCm} cm · ${needles.toLocaleString('tr-TR')} İğne) uygulandı.`);
  };

  const handleSaveCurrentMachine = async () => {
    const cleanName = (saveMachineName.trim() || machine.brandModel?.trim() || 'Özel Makine').slice(0, 120);
    if (!cleanName || isSavingMachine) return;
    setIsSavingMachine(true);
    try {
      const existing = savedMachines.find(
        (m) => m.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      const nowIso = new Date().toISOString();
      const profileToSave: SavedMachineProfile = {
        id: existing ? existing.id : createMachineSlugId(cleanName),
        name: cleanName,
        widthCm: effectiveWidthCm,
        machine: {
          ...machine,
          brandModel: cleanName,
          workingWidthMm: Math.round(effectiveWidthCm * 10),
          workingWidthInch: effectiveWidthInch,
          totalNeedles: machineTotalNeedles,
        },
        createdAt: existing ? existing.createdAt : nowIso,
        updatedAt: nowIso,
      };

      const saved = await saveMachineProfileToCloud(profileToSave);
      setSavedMachines((prev) => [saved, ...prev.filter((m) => m.id !== saved.id)]);
      setSaveMachineName(saved.name);
      showToast(
        existing
          ? `"${saved.name}" makinesi güncellendi (${saved.machine.totalNeedles?.toLocaleString('tr-TR')} İğne).`
          : `"${saved.name}" makinesi kaydedildi (${saved.machine.totalNeedles?.toLocaleString('tr-TR')} İğne).`
      );
      logActivityEvent({
        type: 'machine_saved',
        actionTitle: existing ? 'Makine Güncellendi' : 'Yeni Makine Kaydedildi',
        details: `"${saved.name}" · ${saved.widthCm} cm · ${saved.machine.gauge} · ${saved.machine.totalNeedles?.toLocaleString('tr-TR') || '-'} İğne`,
        tabName: 'Makine',
      }).catch(() => {});
    } catch {
      showToast('Makine kaydedilemedi.');
    } finally {
      setIsSavingMachine(false);
    }
  };

  const handleDuplicateSavedMachine = async (source: SavedMachineProfile) => {
    if (isSavingMachine) return;
    setIsSavingMachine(true);
    try {
      const baseName = source.name.replace(/\s*\(Kopya(?:\s*\d+)?\)$/i, '').trim();
      let copyNum = 1;
      let candidateName = `${baseName} (Kopya)`;
      while (savedMachines.some((m) => m.name.trim().toLowerCase() === candidateName.toLowerCase())) {
        copyNum += 1;
        candidateName = `${baseName} (Kopya ${copyNum})`;
      }
      const nowIso = new Date().toISOString();
      const duplicateProfile: SavedMachineProfile = {
        id: `${createMachineSlugId(candidateName)}-${Date.now().toString(36)}`,
        name: candidateName.slice(0, 120),
        widthCm: source.widthCm,
        machine: {
          ...source.machine,
          brandModel: candidateName.slice(0, 120),
        },
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const saved = await saveMachineProfileToCloud(duplicateProfile);
      setSavedMachines((prev) => [saved, ...prev.filter((m) => m.id !== saved.id)]);
      setSaveMachineName(saved.name);
      showToast(`"${source.name}" çoğaltıldı → "${saved.name}".`);
    } catch {
      showToast('Makine profili çoğaltılamadı.');
    } finally {
      setIsSavingMachine(false);
    }
  };

  const handleDeleteSavedMachine = async (id: string) => {
    const target = savedMachines.find((m) => m.id === id);
    setSavedMachines((prev) => prev.filter((m) => m.id !== id));
    setConfirmDeleteMachineId(null);
    await deleteMachineProfileFromCloud(id);
    if (target) {
      showToast(`"${target.name}" silindi.`);
      logActivityEvent({
        type: 'machine_deleted',
        actionTitle: 'Makine Silindi',
        details: `"${target.name}" (${target.widthCm} cm · ${target.machine.gauge}) makinesi silindi`,
        tabName: 'Makine',
      }).catch(() => {});
    }
  };

  const savedGuideBarProfiles = machinePrefs?.savedGuideBarProfiles || [];

  const handleSaveGuideBarProfile = () => {
    if (!onChangeMachinePrefs) return;
    const cleanName = (
      guideProfileName.trim() ||
      `Tarak Profili (${ALL_GB_IDS.filter((id) => guideBars[id]?.active).length} Tarak)`
    ).slice(0, 80);
    const clonedBars = {} as Record<GuideBarId, GuideBarConfig>;
    ALL_GB_IDS.forEach((gbId) => {
      const cfg = guideBars[gbId];
      if (cfg) {
        clonedBars[gbId] = {
          ...cfg,
          threadingArray: [...(cfg.threadingArray || [])],
        };
      }
    });
    const newProfile = {
      id: `gbprof-${Date.now().toString(36)}`,
      name: cleanName,
      guideBars: clonedBars,
      createdAt: new Date().toISOString(),
    };
    const nextList = [
      newProfile,
      ...savedGuideBarProfiles.filter(
        (p) => p.name.trim().toLowerCase() !== cleanName.toLowerCase()
      ),
    ].slice(0, 20);
    onChangeMachinePrefs({ savedGuideBarProfiles: nextList });
    setGuideProfileName('');
    showToast(`"${cleanName}" tarak & iplik profili eklendi (Kalıcı kayıt için Kaydet butonunu kullanın).`);
  };

  const handleApplyGuideBarProfile = (profileId: string) => {
    const prof = savedGuideBarProfiles.find((p) => p.id === profileId);
    if (!prof) return;
    let activeAssigned = 0;
    let clippedDemo = false;
    ALL_GB_IDS.forEach((gbId) => {
      const src = prof.guideBars?.[gbId];
      if (!src) return;
      let nextActive = Boolean(src.active);
      if (nextActive) {
        if (activeAssigned >= maxActiveGuideBars) {
          nextActive = false;
          clippedDemo = true;
        } else {
          activeAssigned += 1;
        }
      }
      onChangeGuideBar(gbId, {
        ...guideBars[gbId],
        ...src,
        active: nextActive,
        threadingArray: [...(src.threadingArray || [])],
      });
    });
    showToast(
      clippedDemo
        ? `"${prof.name}" uygulandı (Demo limiti gereği ${maxActiveGuideBars} tarak aktif tutuldu).`
        : `"${prof.name}" tarak & iplik profili uygulandı.`
    );
  };

  const handleDeleteGuideBarProfile = (profileId: string) => {
    if (!onChangeMachinePrefs) return;
    const nextList = savedGuideBarProfiles.filter((p) => p.id !== profileId);
    onChangeMachinePrefs({ savedGuideBarProfiles: nextList });
  };

  const handleSafetyChange = (field: keyof SafetyConfig, value: any) => {
    onChangeSafety({
      ...safety,
      [field]: value,
    });
  };

  const handleGbChange = (id: GuideBarId, field: keyof GuideBarConfig, value: any) => {
    if (field === 'active' && value === true && !guideBars[id]?.active) {
      const activeCount = ALL_GB_IDS.filter((gbId) => Boolean(guideBars[gbId]?.active)).length;
      if (activeCount >= maxActiveGuideBars) {
        showToast(`Mevcut hesabınızda en fazla ${maxActiveGuideBars} aktif tarak kullanılabilir.`);
        return;
      }
    }
    onChangeGuideBar(id, {
      ...guideBars[id],
      [field]: value,
    });
  };

  const handleAutoClampJumps = () => {
    const updated = rows.map((r, rIdx) => {
      if (rIdx === 0) return r;
      const prev = rows[rIdx - 1];
      const newRow = { ...r };

      ALL_GB_IDS.forEach((gbId) => {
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
    showToast(`Aşırı atlamalar ${safety.maxSafeShoggingJump} iğne sınırına uyarlandı.`);
  };

  // Canlı makine & tarak hesaplamaları
  const gaugeNumber = parseMachineGauge(machine.gauge);
  const effectiveWidthCm =
    fabricWidthCm || (machine.workingWidthMm ? machine.workingWidthMm / 10 : 410);
  const effectiveWidthInch = Math.round((effectiveWidthCm / 2.54) * 10) / 10;
  const isManualTotalNeedles = Boolean(
    machine.totalNeedles && Number.isFinite(machine.totalNeedles) && machine.totalNeedles > 0
  );
  const machineTotalNeedles = getMachineTotalNeedles(machine, effectiveWidthCm);
  const selvageNeedles = Math.max(0, Math.round(machine.selvageNeedles || 0));
  const usableNeedles = Math.max(1, machineTotalNeedles - selvageNeedles);
  const needlesPerCm = Math.round((gaugeNumber / 2.54) * 100) / 100;
  const beamSections = Math.max(1, Math.round(machine.beamSections || 4));

  const [totalNeedlesDraft, setTotalNeedlesDraft] = useState<string>(String(machineTotalNeedles));
  useEffect(() => {
    setTotalNeedlesDraft(String(machineTotalNeedles));
  }, [machineTotalNeedles]);

  const metersPerHour = useMemo(() => {
    const rpm = Math.max(1, machine.rpm || 750);
    const eff = Math.max(1, Math.min(100, machine.efficiency || 85)) / 100;
    const cpc = Math.max(0.5, machine.coursesPerCm || 14);
    return Math.round(((rpm * 60 * eff) / (cpc * 100)) * 10) / 10;
  }, [machine.rpm, machine.efficiency, machine.coursesPerCm]);

  const energyMetrics = useMemo(() => {
    const nominalKw = Math.max(0.5, machine.powerKw || 22);
    const loadPct = Math.max(10, Math.min(100, machine.loadFactorPct ?? 78));
    const effPct = Math.max(10, Math.min(100, machine.efficiency || 85));
    const shiftsPerDay = Math.max(1, Math.min(4, Math.round(machine.shiftsPerDay ?? 3)));
    const shiftHours = Math.max(1, Math.min(12, machine.shiftHours ?? 8));
    const pricePerKwh = Math.max(0.1, machine.electricityPriceTryPerKwh ?? 4.2);

    const effectiveKw = nominalKw * (loadPct / 100);
    const dailyWorkingHours = shiftsPerDay * shiftHours * (effPct / 100);
    const dailyKwh = effectiveKw * dailyWorkingHours;
    const monthlyKwh = dailyKwh * 26;
    const hourlyCostTry = effectiveKw * pricePerKwh;
    const dailyCostTry = dailyKwh * pricePerKwh;
    const monthlyCostTry = monthlyKwh * pricePerKwh;
    const kwhPerMeter = metersPerHour > 0 ? effectiveKw / metersPerHour : 0;

    return {
      nominalKw,
      loadPct,
      shiftsPerDay,
      shiftHours,
      pricePerKwh,
      effectiveKw: Math.round(effectiveKw * 10) / 10,
      dailyKwh: Math.round(dailyKwh * 10) / 10,
      monthlyKwh: Math.round(monthlyKwh),
      hourlyCostTry: Math.round(hourlyCostTry * 10) / 10,
      dailyCostTry: Math.round(dailyCostTry),
      monthlyCostTry: Math.round(monthlyCostTry),
      kwhPerMeter: Math.round(kwhPerMeter * 1000) / 1000,
      dailyMeters: Math.round(metersPerHour * shiftsPerDay * shiftHours),
    };
  }, [
    machine.powerKw,
    machine.loadFactorPct,
    machine.efficiency,
    machine.shiftsPerDay,
    machine.shiftHours,
    machine.electricityPriceTryPerKwh,
    metersPerHour,
  ]);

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

  // Tüm aktif tarakların satırlarda kullandığı en büyük iğne koordinatı (+1 = güvenli minimum rapor)
  const minSafeRepeatWidth = useMemo(() => {
    let maxCoord = 3;
    if (rows && rows.length > 0) {
      for (const r of rows) {
        for (const id of ALL_GB_IDS) {
          if (!guideBars[id]?.active) continue;
          const v = r[id] ?? 0;
          if (v > maxCoord) maxCoord = v;
        }
      }
    }
    return Math.max(4, maxCoord + 1);
  }, [rows, guideBars]);

  const activeGbIds = useMemo(
    () => ALL_GB_IDS.filter((id) => guideBars[id]?.active),
    [guideBars]
  );

  const activeGbKey = activeGbIds.join(',');
  const prevActiveGbKeyRef = useRef<string>(activeGbKey);
  useEffect(() => {
    if (prevActiveGbKeyRef.current !== activeGbKey) {
      prevActiveGbKeyRef.current = activeGbKey;
      if (activeGbIds.length > 0) {
        setSelectedPlannerGbs([...activeGbIds]);
      }
    } else if (activeGbIds.length > 0) {
      setSelectedPlannerGbs((prev) => {
        const pruned = prev.filter((id) => Boolean(guideBars[id]?.active));
        if (pruned.length === prev.length && pruned.length > 0) return prev;
        return pruned.length > 0 ? pruned : [...activeGbIds];
      });
    }
  }, [activeGbKey, activeGbIds, guideBars]);

  const effectiveSelectedGbs = useMemo(() => {
    const valid = selectedPlannerGbs.filter((id) => Boolean(guideBars[id]?.active));
    if (valid.length > 0) return valid;
    return activeGbIds.length > 0 ? activeGbIds : ['GB1' as GuideBarId];
  }, [selectedPlannerGbs, guideBars, activeGbIds]);

  const isAllActiveSelected =
    activeGbIds.length > 0 &&
    activeGbIds.every((id) => effectiveSelectedGbs.includes(id)) &&
    effectiveSelectedGbs.length === activeGbIds.length;

  const togglePlannerGb = (id: GuideBarId) => {
    if (!guideBars[id]?.active) return;
    setSelectedPlannerGbs((prev) => {
      const activePrev = prev.filter((item) => Boolean(guideBars[item]?.active));
      const base = activePrev.length > 0 ? activePrev : activeGbIds;
      if (base.includes(id)) {
        const next = base.filter((item) => item !== id);
        return next.length > 0 ? next : base;
      }
      return [...base, id];
    });
  };

  const partialActiveGbIds = useMemo(
    () =>
      activeGbIds.filter((id) => {
        const m = gbMetricsMap[id];
        return m && m.threadingInCount > 0 && m.threadingOutCount > 0;
      }),
    [activeGbIds, gbMetricsMap]
  );

  const hasFullGroundBar =
    partialActiveGbIds.length > 0 && partialActiveGbIds.length < activeGbIds.length;

  const isPartialOnlySelected =
    hasFullGroundBar &&
    partialActiveGbIds.length === effectiveSelectedGbs.length &&
    partialActiveGbIds.every((id) => effectiveSelectedGbs.includes(id));

  const handleSelectAllActiveGbs = () => {
    setSelectedPlannerGbs(activeGbIds.length > 0 ? [...activeGbIds] : [...ALL_GB_IDS]);
  };

  const handleSelectPatternOnlyGbs = () => {
    if (partialActiveGbIds.length > 0) {
      setSelectedPlannerGbs([...partialActiveGbIds]);
    }
  };

  // Referans tarak: seçili taraklar içinde çok-iğneli blok deseni olan ilk tarak, yoksa ilk seçili tarak
  const referenceGbId = useMemo(() => {
    const patterned = effectiveSelectedGbs.find((id) => {
      const m = gbMetricsMap[id];
      return m && m.threadingInCount > 0 && m.threadingOutCount > 0;
    });
    return patterned || effectiveSelectedGbs[0] || 'GB1';
  }, [effectiveSelectedGbs, gbMetricsMap]);

  const currentRepeatWidth = Math.max(4, Math.min(300, (safety.maxAllowedNeedleNumber ?? 15) + 1));
  const referenceBar = guideBars[referenceGbId];
  const referenceBarMetrics = gbMetricsMap[referenceGbId];
  const referenceBarFillRatio = referenceBarMetrics
    ? referenceBarMetrics.threadingInCount / Math.max(1, referenceBarMetrics.threadingRepeat)
    : undefined;
  const referenceBarMovementDeduction =
    machine.deductMovementSpan && referenceBarMetrics ? referenceBarMetrics.movementSpan : 0;

  const targetYarnPlan = useMemo(
    () =>
      planTargetYarnCount({
        targetYarnCount: targetYarnInput,
        fabricWidthCm: effectiveWidthCm,
        gaugeStr: machine.gauge,
        selvageNeedles,
        barMovementDeduction: referenceBarMovementDeduction,
        currentRepeatWidth,
        existingThreadingArray: referenceBar?.threadingArray,
        minSafeRepeatWidth,
        currentBarFillRatio: referenceBarFillRatio,
        maxRepeatWidth: Math.max(plannerMaxRepeat, currentRepeatWidth),
        adaptMode: plannerAdaptMode,
        beamSections,
        sortDirection,
        totalNeedlesOverride: machineTotalNeedles,
      }),
    [
      targetYarnInput,
      effectiveWidthCm,
      machine.gauge,
      selvageNeedles,
      referenceBarMovementDeduction,
      currentRepeatWidth,
      referenceBar?.threadingArray,
      minSafeRepeatWidth,
      referenceBarFillRatio,
      plannerMaxRepeat,
      plannerAdaptMode,
      beamSections,
      sortDirection,
      machineTotalNeedles,
    ]
  );

  // Akıllı "Maks. İ" Öneri Motoru: makine etkin iğne sayısı, hedef tel, mevcut desen raporu,
  // seçili tarak adedi ve çakışma korumasını analiz ederek en düşük sapmalı ve en kompakt üst sınırı hesaplar.
  const smartMaxRepeatRec = useMemo(() => {
    const usable = Math.max(1, targetYarnPlan.usableNeedles);
    const target = Math.max(1, targetYarnInput);
    const desiredRatio = Math.max(0.005, Math.min(1, target / usable));
    const minCap = Math.max(8, minSafeRepeatWidth, currentRepeatWidth);
    const candidateCaps = [24, 32, 48, 64, 80, 96, 120, 144, 160].filter((c) => c >= minCap);
    const caps = candidateCaps.length > 0 ? candidateCaps : [Math.min(300, minCap)];

    const tolerance = Math.max(2, Math.round(target * 0.0035));
    const multiBarNeed = effectiveSelectedGbs.length >= 2 && preventCourseOverlap;

    interface CapEval {
      cap: number;
      bestR: number;
      bestFilled: number;
      achievedYarns: number;
      error: number;
      harmonic: boolean;
      score: number;
    }

    const evals: CapEval[] = caps.map((cap) => {
      let bestR = minSafeRepeatWidth;
      let bestFilled = 1;
      let bestAchieved = 0;
      let bestError = Number.POSITIVE_INFINITY;
      let bestHarmonic = false;

      const startR = Math.max(8, minSafeRepeatWidth);
      for (let r = startR; r <= cap; r++) {
        const approxFilled = Math.max(1, Math.min(r, Math.round(r * desiredRatio)));
        for (let delta = -1; delta <= 1; delta++) {
          const filled = Math.max(1, Math.min(r, approxFilled + delta));
          const fullRepeats = Math.floor(usable / r);
          const rem = usable % r;
          const achieved = fullRepeats * filled + Math.min(rem, filled);
          const err = Math.abs(achieved - target);
          const harmonic =
            r === currentRepeatWidth ||
            r % currentRepeatWidth === 0 ||
            currentRepeatWidth % r === 0;

          if (
            err < bestError ||
            (err === bestError && harmonic && !bestHarmonic) ||
            (err === bestError && harmonic === bestHarmonic && r < bestR)
          ) {
            bestError = err;
            bestR = r;
            bestFilled = filled;
            bestAchieved = achieved;
            bestHarmonic = harmonic;
          }
        }
      }

      // Çoklu tarak + çakışma önleme aktifse çok dar raporlara (24-32İ) hafif ceza ver
      const multiBarPenalty = multiBarNeed && cap < 48 ? 6 : 0;
      // Hedef toleransa ulaşıldıktan sonra gereksiz büyük raporları tercih etme
      const compactnessPenalty = cap * 0.04;
      const harmonicBonus = bestHarmonic ? -1.5 : 0;
      const score = bestError + multiBarPenalty + compactnessPenalty + harmonicBonus;

      return {
        cap,
        bestR,
        bestFilled,
        achievedYarns: bestAchieved,
        error: bestError,
        harmonic: bestHarmonic,
        score,
      };
    });

    // Önce tolerans içinde olan en kompakt üst sınırı, yoksa en iyi skoru seç
    const withinTolerance = evals.filter(
      (e) => e.error <= tolerance && (!multiBarNeed || e.cap >= 48)
    );
    const chosen =
      withinTolerance.length > 0
        ? withinTolerance.reduce((a, b) => (a.cap < b.cap ? a : b))
        : evals.reduce((a, b) => (a.score < b.score ? a : b));

    const fillPct = ((target / usable) * 100).toFixed(1);
    const reasonParts: string[] = [
      `${usable.toLocaleString('tr-TR')} etkin iğne / ${target.toLocaleString('tr-TR')} tel (%${fillPct} doluluk)`,
      `en iyi ${chosen.bestR}İ raporda ${chosen.bestFilled}D (${chosen.achievedYarns.toLocaleString('tr-TR')} tel, ±${chosen.error} sapma)`,
    ];
    if (chosen.harmonic) {
      reasonParts.push(`mevcut ${currentRepeatWidth}İ desen oranıyla uyumlu`);
    } else if (multiBarNeed) {
      reasonParts.push(`${effectiveSelectedGbs.length} tarak çakışma payı için dengeli`);
    }

    return {
      recommendedMaxRepeat: chosen.cap,
      bestRepeat: chosen.bestR,
      bestFilled: chosen.bestFilled,
      achievedYarns: chosen.achievedYarns,
      yarnError: chosen.error,
      reason: reasonParts.join(' · '),
    };
  }, [
    targetYarnPlan.usableNeedles,
    targetYarnInput,
    minSafeRepeatWidth,
    currentRepeatWidth,
    effectiveSelectedGbs.length,
    preventCourseOverlap,
  ]);

  // Kullanıcı manuel bir değer seçmediyse akıllı optimum Maks. İ değerini otomatik uygula
  useEffect(() => {
    if (!isMaxRepeatManual && plannerMaxRepeat !== smartMaxRepeatRec.recommendedMaxRepeat) {
      setPlannerMaxRepeat(smartMaxRepeatRec.recommendedMaxRepeat);
    }
  }, [isMaxRepeatManual, smartMaxRepeatRec.recommendedMaxRepeat, plannerMaxRepeat]);

  // Seçili olmayan aktif kısmi desen tarakları (%100 full zemin tarakları hariç) sabit engel olarak alınır
  const getFixedPartialBars = useMemo(() => {
    return (repeatWidth: number) => {
      const list: Array<{ id: GuideBarId; threadingArray: boolean[] }> = [];
      for (const id of ALL_GB_IDS) {
        if (effectiveSelectedGbs.includes(id)) continue;
        const gb = guideBars[id];
        if (!gb?.active) continue;
        const raw = gb.threadingArray;
        const normalized = Array.from({ length: repeatWidth }, (_, i) => {
          if (Array.isArray(raw) && typeof raw[i] === 'boolean') return raw[i];
          if (Array.isArray(raw) && raw.length > 0) return Boolean(raw[i % raw.length]);
          return i % 2 === 0;
        });
        const filled = normalized.filter(Boolean).length;
        // %100 dolu zemin tarağı veya tamamen boş tarak diğer desen taraklarını bloklamamalı
        if (filled > 0 && filled < repeatWidth) {
          list.push({ id, threadingArray: normalized });
        }
      }
      return list;
    };
  }, [guideBars, effectiveSelectedGbs]);

  const existingThreadingsMap = useMemo(() => {
    const map: Partial<Record<GuideBarId, boolean[] | undefined>> = {};
    ALL_GB_IDS.forEach((id) => {
      map[id] = guideBars[id]?.threadingArray;
    });
    return map;
  }, [guideBars]);

  // 1. ÖNCELİK: Tarak dizimlerindeki oranı ve desen şeklini koruyan öneriler
  const proportionalSuggestions = useMemo(() => {
    if (plannerMode !== 'proportional') return [];
    return planProportionalTargetSuggestions({
      targetYarnCount: targetYarnInput,
      usableNeedles: targetYarnPlan.usableNeedles,
      beamSections,
      currentRepeatWidth,
      minSafeRepeatWidth,
      maxRepeatWidth: Math.max(plannerMaxRepeat, currentRepeatWidth),
      targetBarIds: effectiveSelectedGbs,
      referenceGbId,
      existingThreadings: existingThreadingsMap,
      fixedBarThreadingsForRepeat: getFixedPartialBars,
      rows,
      preventCourseOverlap,
      extraMargin: overlapMargin,
      adaptMode: plannerAdaptMode,
      sortDirection,
    });
  }, [
    plannerMode,
    targetYarnInput,
    targetYarnPlan.usableNeedles,
    beamSections,
    currentRepeatWidth,
    minSafeRepeatWidth,
    plannerMaxRepeat,
    effectiveSelectedGbs,
    referenceGbId,
    existingThreadingsMap,
    getFixedPartialBars,
    rows,
    preventCourseOverlap,
    overlapMargin,
    plannerAdaptMode,
    sortDirection,
  ]);

  const activeSuggestions =
    plannerMode === 'proportional'
      ? proportionalSuggestions
      : plannerMode === 'preserve'
      ? targetYarnPlan.sameRepeatSuggestions
      : targetYarnPlan.suggestions;

  const previewedSuggestion = useMemo(() => {
    if (activeSuggestions.length === 0) return null;
    if (previewedRowKey) {
      const matched = activeSuggestions.find(
        (s) => `${s.repeatWidth}-${s.filledCount}` === previewedRowKey
      );
      if (matched) return matched;
    }
    return activeSuggestions.find((s) => s.isClosest) || activeSuggestions[0];
  }, [activeSuggestions, previewedRowKey]);

  // Her öneri satırı için tüm kurs atlamalarını hesaba katan çakışmasız ortak taar planı
  const jointPlansByRowKey = useMemo(() => {
    const map = new Map<string, JointNonOverlappingPlanResult>();
    if (!preventCourseOverlap || plannerMode === 'proportional') return map;

    for (const sug of activeSuggestions) {
      const key = `${sug.repeatWidth}-${sug.filledCount}`;
      if (map.has(key)) continue;
      const fixedBars = getFixedPartialBars(sug.repeatWidth);
      const plan = planJointNonOverlappingThreadings({
        targetBarIds: effectiveSelectedGbs,
        fixedBarThreadings: fixedBars,
        existingThreadings: existingThreadingsMap,
        rows,
        repeatWidth: sug.repeatWidth,
        targetFilledCount: sug.filledCount,
        adaptMode: plannerAdaptMode,
        extraMargin: overlapMargin,
        usableNeedles: targetYarnPlan.usableNeedles,
        equalizeYarnCounts: true,
      });
      map.set(key, plan);
    }
    return map;
  }, [
    preventCourseOverlap,
    plannerMode,
    activeSuggestions,
    getFixedPartialBars,
    effectiveSelectedGbs,
    existingThreadingsMap,
    rows,
    plannerAdaptMode,
    overlapMargin,
    targetYarnPlan.usableNeedles,
  ]);

  // Detaylı Birleşik Taar Şeması: tüm aktif taraklar (ve manuel seçili taraklar)
  const diagramData = useMemo(() => {
    const barIds = ALL_GB_IDS.filter(
      (id) => Boolean(guideBars[id]) && (guideBars[id].active || effectiveSelectedGbs.includes(id))
    );
    const repeatWidth =
      diagramCompareMode === 'planned' && previewedSuggestion
        ? previewedSuggestion.repeatWidth
        : currentRepeatWidth;

    const hasPrecomputedPerBar = Boolean(
      diagramCompareMode === 'planned' && previewedSuggestion?.perBarThreadings
    );

    const previewJointPlan =
      diagramCompareMode === 'planned' &&
      !hasPrecomputedPerBar &&
      preventCourseOverlap &&
      previewedSuggestion
        ? jointPlansByRowKey.get(
            `${previewedSuggestion.repeatWidth}-${previewedSuggestion.filledCount}`
          ) ||
          planJointNonOverlappingThreadings({
            targetBarIds: effectiveSelectedGbs,
            fixedBarThreadings: getFixedPartialBars(repeatWidth),
            existingThreadings: existingThreadingsMap,
            rows,
            repeatWidth,
            targetFilledCount: previewedSuggestion.filledCount,
            adaptMode: plannerAdaptMode,
            extraMargin: overlapMargin,
            usableNeedles: targetYarnPlan.usableNeedles,
            equalizeYarnCounts: true,
          })
        : null;

    const rawBars = barIds.map((gbId) => {
      const gb = guideBars[gbId];
      const m = gbMetricsMap[gbId];
      const barMoveDeduct = machine.deductMovementSpan && m ? m.movementSpan : 0;
      const barUsable = Math.max(1, machineTotalNeedles - selvageNeedles - barMoveDeduct);
      const isTargeted = effectiveSelectedGbs.includes(gbId);
      const willUpdate = diagramCompareMode === 'planned' && isTargeted && Boolean(previewedSuggestion);

      let threadingArray: boolean[];
      if (willUpdate && previewedSuggestion) {
        if (previewedSuggestion.perBarThreadings?.[gbId]) {
          threadingArray = previewedSuggestion.perBarThreadings[gbId]!;
        } else if (previewJointPlan && previewJointPlan.threadings[gbId]) {
          threadingArray = previewJointPlan.threadings[gbId]!;
        } else {
          threadingArray = adaptThreadingPreservingPattern(
            gb.threadingArray,
            repeatWidth,
            previewedSuggestion.filledCount,
            plannerAdaptMode
          ).threadingArray;
        }
      } else {
        const raw = gb.threadingArray;
        threadingArray = Array.from({ length: repeatWidth }, (_, i) => {
          if (Array.isArray(raw) && typeof raw[i] === 'boolean') return raw[i];
          if (Array.isArray(raw) && raw.length > 0) return Boolean(raw[i % raw.length]);
          return i % 2 === 0;
        });
      }

      const filledCount = threadingArray.filter(Boolean).length;
      const emptyCount = repeatWidth - filledCount;
      const fillPercent = Math.round((filledCount / Math.max(1, repeatWidth)) * 1000) / 10;
      const tel = countExactYarnsForThreading(threadingArray, barUsable).exactYarnCount;
      const runSummary = formatThreadingRuns(threadingArray);

      return {
        gbId,
        color: gb.color || '#6E9AC8',
        active: gb.active,
        willUpdate,
        threadingArray,
        filledCount,
        emptyCount,
        fillPercent,
        tel,
        runSummary,
      };
    });

    // Tüm kurslar boyunca desen tarakları arasındaki gerçek üst üste binme kontrolü (%100 full zemin hariç)
    const partialBarsForCheck = rawBars
      .filter((b) => b.filledCount > 0 && b.filledCount < repeatWidth)
      .map((b) => ({ id: b.gbId, threadingArray: b.threadingArray }));

    const collisionReport = evaluateDynamicBarCollisions(
      partialBarsForCheck,
      rows,
      repeatWidth
    );

    const bars = rawBars.map((b) => ({
      ...b,
      collidingNeedles: collisionReport.taarIndexCollides[b.gbId] || [],
    }));

    const combinedCoverage: Array<{ count: number; barNames: GuideBarId[] }> = Array.from(
      { length: repeatWidth },
      (_, i) => {
        const barNames: GuideBarId[] = [];
        for (const b of bars) {
          if (b.threadingArray[i]) barNames.push(b.gbId);
        }
        return { count: barNames.length, barNames };
      }
    );

    const coveredNeedles = combinedCoverage.filter((c) => c.count > 0).length;
    const totalTel = bars.reduce((sum, b) => sum + b.tel, 0);

    return {
      repeatWidth,
      bars,
      combinedCoverage,
      coveredNeedles,
      totalTel,
      checkedBarCount: partialBarsForCheck.length,
      collisionReport,
    };
  }, [
    guideBars,
    effectiveSelectedGbs,
    diagramCompareMode,
    previewedSuggestion,
    currentRepeatWidth,
    gbMetricsMap,
    machine.deductMovementSpan,
    machineTotalNeedles,
    selvageNeedles,
    plannerAdaptMode,
    preventCourseOverlap,
    jointPlansByRowKey,
    getFixedPartialBars,
    existingThreadingsMap,
    rows,
    overlapMargin,
  ]);

  const handleApplySuggestion = (sug: TargetYarnSuggestion) => {
    const prevBars: Partial<Record<GuideBarId, GuideBarConfig>> = {};
    effectiveSelectedGbs.forEach((gbId) => {
      const gb = guideBars[gbId];
      if (gb) {
        prevBars[gbId] = { ...gb, threadingArray: [...(gb.threadingArray || [])] };
      }
    });

    setUndoSnapshot({
      prevBars,
      prevMaxAllowedNeedleNumber: safety.maxAllowedNeedleNumber,
      prevFabricWidthCm: effectiveWidthCm,
    });

    if (!sug.isSameRepeat) {
      onChangeSafety({
        ...safety,
        maxAllowedNeedleNumber: Math.max(3, sug.repeatWidth - 1),
      });
    }

    const rowKey = `${sug.repeatWidth}-${sug.filledCount}`;
    const hasPrecomputed = Boolean(sug.perBarThreadings);
    const jointPlan =
      !hasPrecomputed && preventCourseOverlap
        ? jointPlansByRowKey.get(rowKey) ||
          planJointNonOverlappingThreadings({
            targetBarIds: effectiveSelectedGbs,
            fixedBarThreadings: getFixedPartialBars(sug.repeatWidth),
            existingThreadings: existingThreadingsMap,
            rows,
            repeatWidth: sug.repeatWidth,
            targetFilledCount: sug.filledCount,
            adaptMode: plannerAdaptMode,
            extraMargin: overlapMargin,
            usableNeedles: targetYarnPlan.usableNeedles,
            equalizeYarnCounts: true,
          })
        : null;

    let appliedTel = sug.actualYarnCount;
    let appliedSummary = sug.runSummary;

    effectiveSelectedGbs.forEach((gbId) => {
      const gb = guideBars[gbId];
      if (!gb) return;
      const nextThreading = sug.perBarThreadings?.[gbId]
        ? [...sug.perBarThreadings[gbId]!]
        : jointPlan && jointPlan.threadings[gbId]
        ? [...jointPlan.threadings[gbId]!]
        : [
            ...adaptThreadingPreservingPattern(
              gb.threadingArray,
              sug.repeatWidth,
              sug.filledCount,
              plannerAdaptMode
            ).threadingArray,
          ];
      const runText = formatThreadingRuns(nextThreading);
      if (gbId === referenceGbId || gbId === effectiveSelectedGbs[0]) {
        appliedSummary = runText;
        appliedTel = countExactYarnsForThreading(
          nextThreading,
          targetYarnPlan.usableNeedles
        ).exactYarnCount;
      }
      onChangeGuideBar(gbId, {
        ...gb,
        active: true,
        threading: runText,
        threadingArray: nextThreading,
      });
    });

    const targetLabel =
      effectiveSelectedGbs.length === 1
        ? effectiveSelectedGbs[0]
        : `${effectiveSelectedGbs.length} tarak (${effectiveSelectedGbs.join(', ')})`;
    const ratioNote =
      sug.ratioPreservationPercent !== undefined
        ? ` · Oran %${sug.ratioPreservationPercent}`
        : '';
    const isCollisionFree = hasPrecomputed
      ? (sug.dynamicCollisions ?? 0) === 0
      : Boolean(jointPlan && jointPlan.collisionReport.totalCollisions === 0);
    const overlapNote = isCollisionFree ? ' · Çakışmasız' : '';
    showToast(
      `${targetLabel} güncellendi (${sug.repeatWidth}İ · ${appliedSummary}) → ~${appliedTel.toLocaleString('tr-TR')} Tel${ratioNote}${overlapNote}.`
    );
    logActivityEvent({
      type: 'planner_applied',
      actionTitle: 'Hedef Tel & Taar Planı Uygulandı',
      details: `Hedef ${targetYarnInput} Tel · ${sug.repeatWidth}İ rapor · ${targetLabel} → ~${appliedTel.toLocaleString('tr-TR')} Tel${ratioNote}${overlapNote}`,
      tabName: 'Makine',
    }).catch(() => {});
  };

  const handleApplyWidth = (widthCm: number, neededNeedles: number) => {
    const prevBars: Partial<Record<GuideBarId, GuideBarConfig>> = {};
    effectiveSelectedGbs.forEach((gbId) => {
      const gb = guideBars[gbId];
      if (gb) {
        prevBars[gbId] = { ...gb, threadingArray: [...(gb.threadingArray || [])] };
      }
    });
    setUndoSnapshot({
      prevBars,
      prevMaxAllowedNeedleNumber: safety.maxAllowedNeedleNumber,
      prevFabricWidthCm: effectiveWidthCm,
    });
    handleWidthCmChange(widthCm);
    showToast(`Makine eni ${widthCm} cm (${neededNeedles.toLocaleString('tr-TR')} iğne) yapıldı.`);
  };

  const handleUndoPlanner = () => {
    if (!undoSnapshot) return;
    (Object.keys(undoSnapshot.prevBars) as GuideBarId[]).forEach((gbId) => {
      const prevGb = undoSnapshot.prevBars[gbId];
      if (prevGb) onChangeGuideBar(gbId, prevGb);
    });
    if (undoSnapshot.prevMaxAllowedNeedleNumber !== safety.maxAllowedNeedleNumber) {
      onChangeSafety({
        ...safety,
        maxAllowedNeedleNumber: undoSnapshot.prevMaxAllowedNeedleNumber,
      });
    }
    if (undoSnapshot.prevFabricWidthCm !== effectiveWidthCm) {
      handleWidthCmChange(undoSnapshot.prevFabricWidthCm);
    }
    setUndoSnapshot(null);
    showToast('Önceki desen dizilimine geri dönüldü.');
  };

  const matchedPresetId = useMemo(() => {
    const matchedSaved = savedMachines.find(
      (s) =>
        s.name === machine.brandModel &&
        s.machine.gauge === machine.gauge &&
        Math.abs(s.widthCm - effectiveWidthCm) < 0.6 &&
        getMachineTotalNeedles(s.machine, s.widthCm) === machineTotalNeedles
    );
    if (matchedSaved) return `saved:${matchedSaved.id}`;

    const found = MACHINE_PRESETS.find(
      (p) =>
        p.gauge === machine.gauge &&
        Math.abs(p.widthCm - effectiveWidthCm) < 0.6 &&
        p.brandModel === machine.brandModel &&
        !isManualTotalNeedles
    );
    return found ? found.id : '';
  }, [savedMachines, machine.gauge, machine.brandModel, effectiveWidthCm, machineTotalNeedles, isManualTotalNeedles]);

  const pageHeader =
    subTab === 'planner'
      ? {
          title: 'Hedef Tel Planlayıcı',
          subtitle: 'Hedef tel sayısı, taar dağılımı ve rapor planlama',
          mobileTriggerLabel: 'Planlama Özeti',
        }
      : subTab === 'bars'
      ? {
          title: 'Tarak & İplikler',
          subtitle: 'GB1–GB6 aktiflik, dtex, renk ve taar dizilimi',
          mobileTriggerLabel: 'Tarak Özeti',
        }
      : {
          title: 'Makine Profili',
          subtitle: 'Marka, fayn, çalışma eni ve enerji parametreleri',
          mobileTriggerLabel: 'Makine Özeti',
        };

  return (
    <CadWorkspaceLayout
      title={pageHeader.title}
      subtitle={pageHeader.subtitle}
      meta={`${effectiveWidthCm} cm · ${machine.gauge || 'E22'} · ${totalActiveYarns.toLocaleString('tr-TR')} Tel`}
      sidebar={null}
      mobileTriggerLabel={pageHeader.mobileTriggerLabel}
    >
      <div className="space-y-3 sm:space-y-4">
        {/* Bildirim Bandı */}
        {toastMsg && (
          <div className="bg-emerald-950/95 border border-emerald-700 text-emerald-100 px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 sticky top-2 z-40">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

      {/* ============================================================
          SEKME 1: MAKİNE PROFİLİ (Numaralı Mühendislik Bölümleri)
      ============================================================ */}
      {subTab === 'machine' && (
        <div className="space-y-4">
          {/* Canlı Özet Şeridi */}
          <div className="bg-[#1D2432] border border-[#324056] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#253042]">
            <div className="p-4">
              <div className="text-xs text-[#A7B7CC]">Toplam Makine İğnesi</div>
              <div className="text-lg font-mono font-bold text-[#F1F5F9] tabular-nums mt-1">
                {machineTotalNeedles.toLocaleString('tr-TR')}
              </div>
              <div className="text-xs text-[#7C90AA] font-mono mt-0.5">
                {effectiveWidthCm} cm ({effectiveWidthInch}") · {machine.gauge || 'E22'}
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs text-[#A7B7CC]">Etkin Çalışma İğnesi</div>
              <div className="text-lg font-mono font-bold text-[#E0FBFC] tabular-nums mt-1">
                {usableNeedles.toLocaleString('tr-TR')}
              </div>
              <div className="text-xs text-[#7C90AA] mt-0.5">
                {selvageNeedles > 0 ? `Kenar payı −${selvageNeedles} iğne` : 'Kenar payı yok'}
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs text-[#A7B7CC]">Tahmini Üretim</div>
              <div className="text-lg font-mono font-bold text-[#98C1D9] tabular-nums mt-1">
                {metersPerHour} m/saat
              </div>
              <div className="text-xs text-[#7C90AA] font-mono mt-0.5">
                ~{energyMetrics.dailyMeters.toLocaleString('tr-TR')} m/gün ({energyMetrics.shiftsPerDay}×{energyMetrics.shiftHours}s)
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs text-[#A7B7CC]">Elektrik Tüketimi</div>
              <div className="text-lg font-mono font-bold text-amber-300 tabular-nums mt-1">
                {energyMetrics.effectiveKw} kW · {energyMetrics.dailyKwh} kWh/gün
              </div>
              <div className="text-xs text-[#7C90AA] font-mono mt-0.5">
                ~{energyMetrics.monthlyCostTry.toLocaleString('tr-TR')} ₺/ay
              </div>
            </div>
          </div>

          {/* 1. Hazır & Özel Makine Profili */}
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#253042]">
              <div>
                <h2 className="text-sm font-bold text-[#F1F5F9]">1. Makine Modeli &amp; Hazır Profiller</h2>
                <p className="text-xs text-[#A7B7CC] mt-0.5">
                  Fabrika makinelerinden hazır profil seçin veya kendi makinenizin marka ve fayn bilgilerini girin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateSection('planner')}
                className="px-3.5 py-2 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Hedef Tel Planlayıcı</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#A7B7CC] mb-1.5">
                  Hazır / Kayıtlı Profil
                </label>
                <select
                  value={matchedPresetId}
                  onChange={(e) => {
                    if (e.target.value) handleApplyPreset(e.target.value);
                  }}
                  className="w-full h-10 bg-[#151B26] border border-[#324056] rounded-lg px-3 text-xs sm:text-sm text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9] cursor-pointer"
                >
                  <option value="">Özel Makine Ayarları...</option>
                  {savedMachines.length > 0 && (
                    <optgroup label="Kayıtlı Makinelerim">
                      {savedMachines.map((sm) => {
                        const nCount = getMachineTotalNeedles(sm.machine, sm.widthCm);
                        return (
                          <option key={sm.id} value={`saved:${sm.id}`}>
                            {sm.name} — {sm.widthCm} cm · {sm.machine.gauge} · {nCount.toLocaleString('tr-TR')} İğne
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                  <optgroup label="Fabrika Önayarları">
                    {MACHINE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B7CC] mb-1.5">
                  Makine Modeli
                </label>
                <input
                  type="text"
                  value={machine.brandModel || ''}
                  onChange={(e) => {
                    handleMachineFieldChange('brandModel', e.target.value);
                    setSaveMachineName(e.target.value);
                  }}
                  placeholder="Örn: Run Yuan HRD6-EL"
                  className="w-full h-10 bg-[#151B26] border border-[#324056] rounded-lg px-3 text-xs sm:text-sm text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B7CC] mb-1.5">
                  Makine Tipi / Seri
                </label>
                <input
                  type="text"
                  value={machine.machineType || ''}
                  onChange={(e) => handleMachineFieldChange('machineType', e.target.value)}
                  placeholder="Örn: Çift Plaka Raşel, Triko..."
                  className="w-full h-10 bg-[#151B26] border border-[#324056] rounded-lg px-3 text-xs sm:text-sm text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B7CC] mb-1.5">
                  Makine Faynı (Gauge)
                </label>
                <select
                  value={machine.gauge || 'E22'}
                  onChange={(e) => handleMachineFieldChange('gauge', e.target.value)}
                  className="w-full h-10 bg-[#151B26] border border-[#324056] rounded-lg px-3 text-xs sm:text-sm font-mono font-semibold text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9] cursor-pointer"
                >
                  {GAUGE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g} — {(parseMachineGauge(g) / 2.54).toFixed(2)} iğne/cm
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* 2. Çalışma Eni & İğne Geometrisi */}
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="pb-3 border-b border-[#253042]">
              <h2 className="text-sm font-bold text-[#F1F5F9]">2. Çalışma Eni &amp; İğne Geometrisi</h2>
              <p className="text-xs text-[#A7B7CC] mt-0.5">
                En (cm / inç), toplam iğne ve kenar payı değiştikçe tüm tarakların tel hesapları otomatik yenilenir.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#A7B7CC]">Makine Eni (cm)</label>
                  <span className="text-[11px] font-mono text-[#7C90AA]">
                    {Math.round(effectiveWidthCm * 10)} mm
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <NumericInput
                    value={effectiveWidthCm}
                    min={10}
                    max={2000}
                    decimals={1}
                    fallbackValue={410}
                    onChange={(val) => handleWidthCmChange(val)}
                    ariaLabel="Makine Eni (cm)"
                    className="w-full h-10 bg-[#151B26] border border-[#98C1D9]/60 rounded-lg px-3 text-sm font-mono font-bold text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    {QUICK_WIDTHS_CM.map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => handleWidthCmChange(w)}
                        className={`px-2 py-2 rounded-lg text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                          Math.abs(effectiveWidthCm - w) < 0.6
                            ? 'bg-[#3D5A80] text-[#E0FBFC] font-semibold'
                            : 'bg-[#151B26] text-[#A7B7CC] hover:text-white border border-[#324056]'
                        }`}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B7CC] mb-1.5">
                  Makine Eni (İnç)
                </label>
                <NumericInput
                  value={effectiveWidthInch}
                  min={4}
                  max={800}
                  decimals={1}
                  fallbackValue={161.4}
                  onChange={(val) => handleWidthInchChange(val)}
                  ariaLabel="Makine Eni (İnç)"
                  className="w-full h-10 bg-[#151B26] border border-[#324056] rounded-lg px-3 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#A7B7CC]">
                    Toplam Makine İğnesi
                  </label>
                  {isManualTotalNeedles ? (
                    <button
                      type="button"
                      onClick={handleResetTotalNeedlesAuto}
                      className="text-[11px] text-[#98C1D9] hover:text-[#E0FBFC] font-medium cursor-pointer"
                      title="En × Fayn hesabına dön"
                    >
                      Otomatik yap
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#7C90AA]">En × Fayn</span>
                  )}
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  value={totalNeedlesDraft}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^\d]/g, '');
                    setTotalNeedlesDraft(raw);
                    const parsed = parseInt(raw, 10);
                    if (!Number.isNaN(parsed) && parsed >= 50 && parsed <= 50000) {
                      handleTotalNeedlesChange(parsed);
                    }
                  }}
                  onBlur={() => {
                    const parsed = parseInt(totalNeedlesDraft, 10);
                    if (Number.isNaN(parsed) || parsed < 1) {
                      setTotalNeedlesDraft(String(machineTotalNeedles));
                      return;
                    }
                    const clamped = Math.max(1, Math.min(50000, parsed));
                    setTotalNeedlesDraft(String(clamped));
                    if (clamped !== machineTotalNeedles) {
                      handleTotalNeedlesChange(clamped);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                  className="w-full h-10 bg-[#151B26] border border-emerald-500/55 rounded-lg px-3 text-sm font-mono font-bold text-emerald-300 tabular-nums focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A7B7CC] mb-1.5">
                  Kenar Payı (İğne)
                </label>
                <div className="flex items-center gap-2.5">
                  <NumericInput
                    value={selvageNeedles}
                    min={0}
                    max={500}
                    integer
                    fallbackValue={0}
                    onChange={(val) => handleMachineFieldChange('selvageNeedles', val)}
                    ariaLabel="Kenar / Fire Payı"
                    className="w-24 h-10 bg-[#151B26] border border-[#324056] rounded-lg px-3 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                  <label className="flex items-center gap-2 text-xs text-[#A7B7CC] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(machine.deductMovementSpan)}
                      onChange={(e) =>
                        handleMachineFieldChange('deductMovementSpan', e.target.checked)
                      }
                      className="w-4 h-4 rounded bg-[#151B26] border-[#324056] accent-[#98C1D9] cursor-pointer"
                    />
                    <span>Hareket payını düş</span>
                  </label>
                </div>
              </div>
            </div>
          </section>

          {/* 3. Hız (RPM), Sıklık & Vardiya Planı + 4. Elektrik Tüketimi */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* 3. Üretim & Vardiya */}
            <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 sm:p-5 space-y-4">
              <div className="pb-2.5 border-b border-[#253042]">
                <h2 className="text-sm font-bold text-[#F1F5F9]">3. Hız, Sıklık &amp; Vardiya Planı</h2>
                <p className="text-xs text-[#A7B7CC] mt-0.5">
                  Günlük metraj ve vardiya verimi buradaki devir ve sıklık ölçülerinden hesaplanır.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[#A7B7CC] mb-1">Devir (RPM)</label>
                  <NumericInput
                    value={machine.rpm || 750}
                    min={50}
                    max={4000}
                    integer
                    fallbackValue={750}
                    onChange={(val) => handleMachineFieldChange('rpm', val)}
                    ariaLabel="Devir (RPM)"
                    className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B7CC] mb-1">Verimlilik (%)</label>
                  <NumericInput
                    value={machine.efficiency || 85}
                    min={10}
                    max={100}
                    integer
                    fallbackValue={85}
                    onChange={(val) => handleMachineFieldChange('efficiency', val)}
                    ariaLabel="Verimlilik (%)"
                    className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B7CC] mb-1">Levent Adedi</label>
                  <NumericInput
                    value={beamSections}
                    min={1}
                    max={16}
                    integer
                    fallbackValue={4}
                    onChange={(val) => handleMachineFieldChange('beamSections', val)}
                    ariaLabel="Levent Adedi"
                    className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B7CC] mb-1">Kurs / cm</label>
                  <NumericInput
                    value={machine.coursesPerCm || 14}
                    min={0.5}
                    max={60}
                    decimals={2}
                    fallbackValue={14}
                    onChange={(val) => handleMachineFieldChange('coursesPerCm', val)}
                    ariaLabel="Kurs / cm"
                    className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B7CC] mb-1">Sıra / cm</label>
                  <NumericInput
                    value={machine.walesPerCm || 9}
                    min={0.5}
                    max={40}
                    decimals={2}
                    fallbackValue={9}
                    onChange={(val) => handleMachineFieldChange('walesPerCm', val)}
                    ariaLabel="Sıra / cm"
                    className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block text-xs text-[#A7B7CC] mb-1">Vardiya/Gün</label>
                    <NumericInput
                      value={machine.shiftsPerDay ?? 3}
                      min={1}
                      max={4}
                      integer
                      fallbackValue={3}
                      onChange={(val) => handleMachineFieldChange('shiftsPerDay', val)}
                      ariaLabel="Günlük Vardiya"
                      className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A7B7CC] mb-1">Saat/Vard.</label>
                    <NumericInput
                      value={machine.shiftHours ?? 8}
                      min={1}
                      max={12}
                      decimals={1}
                      fallbackValue={8}
                      onChange={(val) => handleMachineFieldChange('shiftHours', val)}
                      ariaLabel="Vardiya Süresi (saat)"
                      className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* 4. Elektrik Tüketimi & Maliyet Analizi */}
            <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#253042]">
                <div>
                  <h2 className="text-sm font-bold text-[#F1F5F9] flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>4. Elektrik Tüketimi &amp; Maliyet Analizi</span>
                  </h2>
                  <p className="text-xs text-[#A7B7CC] mt-0.5">
                    Nominal güç, yük faktörü ve birim fiyata göre anlık enerji ve maliyet hesabı.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-[#A7B7CC] mb-1">Nominal Güç (kW)</label>
                  <NumericInput
                    value={machine.powerKw || 22}
                    min={1}
                    max={250}
                    decimals={1}
                    fallbackValue={22}
                    onChange={(val) => handleMachineFieldChange('powerKw', val)}
                    ariaLabel="Nominal Güç (kW)"
                    className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B7CC] mb-1">Gerilim (V)</label>
                  <NumericInput
                    value={machine.voltageV || 380}
                    min={110}
                    max={690}
                    integer
                    fallbackValue={380}
                    onChange={(val) => handleMachineFieldChange('voltageV', val)}
                    ariaLabel="Gerilim (Volt)"
                    className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B7CC] mb-1">Yük Faktörü (%)</label>
                  <NumericInput
                    value={machine.loadFactorPct ?? 78}
                    min={10}
                    max={100}
                    integer
                    fallbackValue={78}
                    onChange={(val) => handleMachineFieldChange('loadFactorPct', val)}
                    ariaLabel="Motor Yük Faktörü (%)"
                    className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B7CC] mb-1">kWh Fiyatı (₺)</label>
                  <NumericInput
                    value={machine.electricityPriceTryPerKwh ?? 4.2}
                    min={0.1}
                    max={100}
                    decimals={2}
                    fallbackValue={4.2}
                    onChange={(val) => handleMachineFieldChange('electricityPriceTryPerKwh', val)}
                    ariaLabel="Elektrik Birim Fiyatı (TL/kWh)"
                    className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs font-mono tabular-nums">
                <div className="bg-[#151B26] border border-[#253042] rounded-lg p-2.5">
                  <div className="font-sans text-[11px] text-[#7C90AA]">Efektif Çekim</div>
                  <div className="text-sm font-bold text-amber-300 mt-0.5">
                    {energyMetrics.effectiveKw} kW
                  </div>
                  <div className="text-[10px] text-[#A7B7CC] mt-0.5">
                    {energyMetrics.hourlyCostTry.toLocaleString('tr-TR')} ₺/saat
                  </div>
                </div>
                <div className="bg-[#151B26] border border-[#253042] rounded-lg p-2.5">
                  <div className="font-sans text-[11px] text-[#7C90AA]">Günlük Enerji</div>
                  <div className="text-sm font-bold text-[#E0FBFC] mt-0.5">
                    {energyMetrics.dailyKwh.toLocaleString('tr-TR')} kWh
                  </div>
                  <div className="text-[10px] text-[#A7B7CC] mt-0.5">
                    {energyMetrics.dailyCostTry.toLocaleString('tr-TR')} ₺/gün
                  </div>
                </div>
                <div className="bg-[#151B26] border border-[#253042] rounded-lg p-2.5">
                  <div className="font-sans text-[11px] text-[#7C90AA]">Aylık (26 Gün)</div>
                  <div className="text-sm font-bold text-[#98C1D9] mt-0.5">
                    {energyMetrics.monthlyKwh.toLocaleString('tr-TR')} kWh
                  </div>
                  <div className="text-[10px] text-[#A7B7CC] mt-0.5">
                    {energyMetrics.monthlyCostTry.toLocaleString('tr-TR')} ₺/ay
                  </div>
                </div>
                <div className="bg-[#151B26] border border-[#253042] rounded-lg p-2.5">
                  <div className="font-sans text-[11px] text-[#7C90AA]">Metre Başı Enerji</div>
                  <div className="text-sm font-bold text-emerald-300 mt-0.5">
                    {energyMetrics.kwhPerMeter} kWh/m
                  </div>
                  <div className="text-[10px] text-[#A7B7CC] mt-0.5">
                    {(energyMetrics.kwhPerMeter * energyMetrics.pricePerKwh).toFixed(2)} ₺/m
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* 5. Güvenlik Sınırları */}
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#253042]">
              <div>
                <h2 className="text-sm font-bold text-[#F1F5F9] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#98C1D9] shrink-0" />
                  <span>5. Güvenlik Sınırları &amp; Çalışma Limitleri</span>
                </h2>
              </div>
              <button
                type="button"
                onClick={handleAutoClampJumps}
                className="px-3 py-1.5 bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#E0FBFC] rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                Atlamaları Sınırla ({safety.maxSafeShoggingJump}İ)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
              <div>
                <label className="block text-xs text-[#A7B7CC] mb-1">
                  Maks. Atlama (İğne)
                </label>
                <NumericInput
                  value={safety.maxSafeShoggingJump}
                  min={1}
                  max={24}
                  integer
                  fallbackValue={1}
                  onChange={(val) => handleSafetyChange('maxSafeShoggingJump', val)}
                  ariaLabel="Maks. Atlama (İğne)"
                  className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-[#A7B7CC]">Rapor Genişliği</label>
                  <span className="text-xs font-mono text-[#7C90AA]">
                    İndeks 0–{safety.maxAllowedNeedleNumber}
                  </span>
                </div>
                <NumericInput
                  value={safety.maxAllowedNeedleNumber + 1}
                  min={4}
                  max={300}
                  integer
                  fallbackValue={16}
                  onChange={(cols) => handleSafetyChange('maxAllowedNeedleNumber', cols - 1)}
                  ariaLabel="Rapor Genişliği"
                  className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#A7B7CC] mb-1">
                  Varsayılan Fire Oranı (%)
                </label>
                <NumericInput
                  value={machine.wastePctDefault ?? 4}
                  min={0}
                  max={40}
                  decimals={1}
                  fallbackValue={4}
                  onChange={(val) => handleMachineFieldChange('wastePctDefault', val)}
                  ariaLabel="Varsayılan Fire Oranı (%)"
                  className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-sm font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9]"
                />
              </div>

              <div className="flex flex-col gap-2 pb-1">
                <label className="flex items-center gap-2 text-xs text-[#A7B7CC] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={safety.enableClashDetection}
                    onChange={(e) =>
                      handleSafetyChange('enableClashDetection', e.target.checked)
                    }
                    className="w-4 h-4 rounded bg-[#151B26] border-[#324056] accent-[#98C1D9] cursor-pointer"
                  />
                  <span>Tarak çarpışma uyarısı</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-[#A7B7CC] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={safety.warnOnEmptyNeedleKnitting}
                    onChange={(e) =>
                      handleSafetyChange('warnOnEmptyNeedleKnitting', e.target.checked)
                    }
                    className="w-4 h-4 rounded bg-[#151B26] border-[#324056] accent-[#98C1D9] cursor-pointer"
                  />
                  <span>Boş iğne uyarısı</span>
                </label>
              </div>
            </div>
          </section>

          {/* 6. Kayıtlı Makine Profilleri (Kaydet & Çoğalt) */}
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#253042]">
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-sm font-bold text-[#F1F5F9]">6. Kayıtlı Makine Profilleri</h2>
                <span className="text-xs font-mono text-[#A7B7CC] tabular-nums">
                  {effectiveWidthCm} cm · {machine.gauge || 'E22'} · {machineTotalNeedles.toLocaleString('tr-TR')} İğne
                </span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="text"
                  value={saveMachineName}
                  onChange={(e) => setSaveMachineName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveCurrentMachine();
                  }}
                  placeholder="Makine adı..."
                  maxLength={120}
                  className="flex-1 sm:w-56 h-10 sm:h-9 bg-[#151B26] border border-[#324056] rounded-lg px-3 text-xs sm:text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                />
                <button
                  type="button"
                  disabled={isSavingMachine}
                  onClick={handleSaveCurrentMachine}
                  className="h-10 sm:h-9 px-3.5 bg-[#EE6C4D] hover:bg-[#E05A3B] disabled:opacity-60 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>{isSavingMachine ? 'Kaydediliyor...' : 'Makineyi Kaydet'}</span>
                </button>
              </div>
            </div>

            {savedMachines.length === 0 ? (
              <p className="text-xs text-[#7C90AA]">
                Henüz kayıtlı makine yok. Yukarıdan isim yazıp mevcut ayarları kaydedebilirsiniz.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {savedMachines.map((sm) => {
                  const smNeedles = getMachineTotalNeedles(sm.machine, sm.widthCm);
                  const isCurrent = matchedPresetId === `saved:${sm.id}`;
                  return (
                    <div
                      key={sm.id}
                      className={`group rounded-xl border p-3 flex items-center justify-between gap-2 transition-colors ${
                        isCurrent
                          ? 'bg-[#3D5A80]/20 border-[#98C1D9]'
                          : 'bg-[#151B26] border-[#253042] hover:border-[#324056]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#F1F5F9] truncate" title={sm.name}>
                          {sm.name}
                        </div>
                        <div className="text-[11px] font-mono text-[#A7B7CC] tabular-nums mt-0.5 truncate">
                          {smNeedles.toLocaleString('tr-TR')} İğne · {sm.widthCm} cm · {sm.machine.gauge} · {sm.machine.powerKw || 22} kW
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <div
                          className={`flex items-center gap-1 transition-opacity ${
                            confirmDeleteMachineId === sm.id
                              ? 'opacity-100'
                              : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={isSavingMachine}
                            onClick={() => handleDuplicateSavedMachine(sm)}
                            title="Bu makine profilini çoğalt"
                            className="w-8 h-8 flex items-center justify-center rounded-md border border-[#324056] text-[#98C1D9] hover:text-white hover:bg-[#293241] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>

                          {confirmDeleteMachineId === sm.id ? (
                            <div className="flex items-center gap-1 bg-rose-950/90 border border-rose-700 rounded-md px-2 h-8">
                              <button
                                type="button"
                                onClick={() => handleDeleteSavedMachine(sm.id)}
                                className="text-xs font-bold text-rose-200 hover:text-white cursor-pointer"
                              >
                                Sil
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMachineId(null)}
                                className="text-xs text-[#A7B7CC] hover:text-white pl-1.5 border-l border-rose-800 cursor-pointer"
                              >
                                İptal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMachineId(sm.id)}
                              title="Sil"
                              className="w-8 h-8 flex items-center justify-center rounded-md border border-[#324056] text-[#7C90AA] hover:text-rose-400 hover:bg-[#293241] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleApplySavedMachine(sm)}
                          className={`h-8 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            isCurrent
                              ? 'bg-[#293241] border border-[#98C1D9]/60 text-[#E0FBFC]'
                              : 'bg-[#EE6C4D] hover:bg-[#F27D60] text-white'
                          }`}
                        >
                          {isCurrent ? 'Aktif' : 'Uygula'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ============================================================
          SEKME 2: HEDEF TEL & TAAR PLANLAYICI
      ============================================================ */}
      {subTab === 'planner' && (
        <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 sm:p-5 space-y-4">
          {/* Başlık & Geri Al */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#253042]">
            <div>
              <h2 className="text-sm font-bold text-[#F1F5F9]">Hedef Tel &amp; Taar Planlayıcı</h2>
              <p className="text-xs text-[#A7B7CC] mt-0.5">
                Otomatik planlamada seçili tüm taraklara birebir aynı tel sayısını uygulayarak hedef tele en yakın çakışmasız dizilimleri üretir.
              </p>
            </div>
            {undoSnapshot && (
              <button
                type="button"
                onClick={handleUndoPlanner}
                className="px-3 py-2 bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#F1F5F9] rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#98C1D9]" />
                <span>Önceki Dizilime Dön</span>
              </button>
            )}
          </div>

          {/* Sade Kontrol Alanı */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              {/* Hedef Tel */}
              <div className="lg:col-span-3 space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Hedef Tel (Tarak Başı)
                </label>
                <NumericInput
                  value={targetYarnInput}
                  min={1}
                  max={Math.max(50000, targetYarnPlan.usableNeedles * 2)}
                  integer
                  fallbackValue={815}
                  commitOnValidInput
                  onChange={(val) => setTargetYarnInput(val)}
                  ariaLabel="Hedef Tel (Tarak Başı)"
                  placeholder="Örn: 815"
                  className="w-full h-10 bg-[#0B0F17] border border-blue-500/70 rounded-lg px-3 text-base font-mono font-bold text-white tabular-nums focus:outline-none focus:border-blue-400"
                />
              </div>

              {/* Planlama Modu */}
              <div className="lg:col-span-5 space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Planlama Yöntemi
                </label>
                <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap p-1 bg-[#0B0F17] border border-slate-800 rounded-lg gap-1 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setPlannerMode('proportional');
                      setPreviewedRowKey(null);
                      setDiagramCompareMode('planned');
                    }}
                    title="1. Öncelik: Taraklar arasındaki dizim oranını ve şekli korur, iğne raporunu artırıp azaltarak hedef tele yaklaştırır"
                    className={`h-8 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      plannerMode === 'proportional'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-[#151B26]'
                    }`}
                  >
                    Oranı Koru
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlannerMode('preserve');
                      setPreviewedRowKey(null);
                    }}
                    className={`h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      plannerMode === 'preserve'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-[#151B26]'
                    }`}
                  >
                    Mevcut ({currentRepeatWidth}İ)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlannerMode('alternate');
                      setPreviewedRowKey(null);
                    }}
                    className={`h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      plannerMode === 'alternate'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-[#151B26]'
                    }`}
                  >
                    Alternatif Rapor
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlannerMode('width')}
                    className={`h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      plannerMode === 'width'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-[#151B26]'
                    }`}
                  >
                    Çalışma Eni
                  </button>
                </div>
              </div>

              {/* Blok / Kısma Stili */}
              {plannerMode !== 'width' && (
                <div className="lg:col-span-4 space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Taar Blok Şekli
                  </label>
                  <div className="grid grid-cols-2 sm:inline-flex p-1 bg-[#0B0F17] border border-slate-800 rounded-lg gap-1 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setPlannerAdaptMode('trim_ends');
                        setDiagramCompareMode('planned');
                      }}
                      className={`h-8 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        plannerAdaptMode === 'trim_ends'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:text-white hover:bg-[#151B26]'
                      }`}
                    >
                      Tek Blok / Orantılı
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlannerAdaptMode('grouped');
                        setDiagramCompareMode('planned');
                      }}
                      className={`h-8 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        plannerAdaptMode === 'grouped'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:text-white hover:bg-[#151B26]'
                      }`}
                    >
                      Çoklu Blok (8–15D)
                    </button>
                  </div>
                </div>
              )}
            </div>

            {(plannerMode === 'proportional' || plannerMode === 'alternate') && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5 bg-[#151B26] border border-slate-700 rounded-md px-2.5 h-8">
                    <span className="text-xs text-slate-300 font-medium whitespace-nowrap">
                      Maks. İ:
                    </span>
                    <NumericInput
                      value={plannerMaxRepeat}
                      min={Math.max(8, minSafeRepeatWidth)}
                      max={300}
                      integer
                      fallbackValue={smartMaxRepeatRec.recommendedMaxRepeat}
                      onChange={(val) => {
                        setPlannerMaxRepeat(val);
                        setIsMaxRepeatManual(val !== smartMaxRepeatRec.recommendedMaxRepeat);
                      }}
                      ariaLabel="Maksimum İğne Raporu (Maks. İ)"
                      className="w-12 bg-transparent text-center text-xs font-mono font-bold text-white tabular-nums focus:outline-none"
                    />
                    <span className="text-[11px] font-mono text-slate-400">İ</span>
                  </div>

                  <div className="inline-flex items-center gap-1">
                    {[32, 64, 96, 120].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setPlannerMaxRepeat(preset);
                          setIsMaxRepeatManual(
                            preset !== smartMaxRepeatRec.recommendedMaxRepeat
                          );
                        }}
                        className={`px-2.5 h-8 rounded-md text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                          plannerMaxRepeat === preset
                            ? 'bg-sky-600 text-white font-semibold'
                            : 'bg-[#151B26] border border-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        {preset}İ
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="font-semibold text-emerald-300 whitespace-nowrap">
                    Önerilen: {smartMaxRepeatRec.recommendedMaxRepeat}İ
                  </span>
                  <span className="text-slate-400 text-[11px]">
                    ({isMaxRepeatManual ? 'Manuel seçim' : 'Otomatik'}) — {smartMaxRepeatRec.reason}
                  </span>
                  {isMaxRepeatManual && (
                    <button
                      type="button"
                      onClick={() => {
                        setPlannerMaxRepeat(smartMaxRepeatRec.recommendedMaxRepeat);
                        setIsMaxRepeatManual(false);
                      }}
                      className="h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Önerileni Uygula ({smartMaxRepeatRec.recommendedMaxRepeat}İ)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Uygulanacak Taraklar + Çakışma Önleme Kontrolü */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-slate-400 mr-1">Uygulanacak Taraklar:</span>
                <button
                  type="button"
                  onClick={handleSelectAllActiveGbs}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    isAllActiveSelected
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-[#0B0F17] text-slate-300 border-slate-700 hover:text-white'
                  }`}
                >
                  Tümü ({activeGbIds.length})
                </button>
                {hasFullGroundBar && (
                  <button
                    type="button"
                    onClick={handleSelectPatternOnlyGbs}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      isPartialOnlySelected
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-[#0B0F17] text-slate-300 border-slate-700 hover:text-white'
                    }`}
                    title="Full zemin tarağını hariç tutup sadece desen taraklarını seç"
                  >
                    Desen ({partialActiveGbIds.length})
                  </button>
                )}
                {ALL_GB_IDS.map((gbId) => {
                  const gb = guideBars[gbId];
                  const m = gbMetricsMap[gbId];
                  const isActiveBar = Boolean(gb?.active);
                  const isSelected = isActiveBar && effectiveSelectedGbs.includes(gbId);
                  return (
                    <button
                      key={gbId}
                      type="button"
                      disabled={!isActiveBar}
                      onClick={() => togglePlannerGb(gbId)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-mono border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        !isActiveBar
                          ? 'bg-[#0B0F17]/50 text-slate-500 border-slate-800/70 opacity-45 cursor-not-allowed'
                          : isSelected
                          ? 'bg-slate-800 text-white border-blue-500/80 font-semibold cursor-pointer'
                          : 'bg-[#0B0F17] text-slate-400 border-slate-800 hover:text-slate-200 cursor-pointer'
                      }`}
                      title={
                        isActiveBar && m
                          ? `${gbId}: ${m.requiredYarnCount} Tel (${gb.threading || 'Full'})`
                          : `${gbId} pasif — önce Tarak & İplikler sekmesinden aktif edin`
                      }
                    >
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: gb?.color || '#6E9AC8' }}
                      />
                      <span>{gbId}</span>
                      {isActiveBar && m && (
                        <span className="text-[11px] text-slate-400 font-normal">
                          {m.requiredYarnCount}T
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {plannerMode !== 'width' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreventCourseOverlap((prev) => !prev)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      preventCourseOverlap
                        ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/60'
                        : 'bg-[#0B0F17] text-slate-400 border-slate-700 hover:text-slate-200'
                    }`}
                    title="Alt kurslardaki tarak atlamaları dahil üst üste binmeyi otomatik engelle"
                  >
                    <Check className={`w-3.5 h-3.5 ${preventCourseOverlap ? 'opacity-100' : 'opacity-35'}`} />
                    <span>Çakışmasız (Atlamalar Dahil)</span>
                  </button>

                  {preventCourseOverlap && (
                    <div
                      className="inline-flex p-0.5 bg-[#0B0F17] border border-slate-800 rounded-md gap-0.5"
                      title="Taraklar arası ek emniyet boşluğu"
                    >
                      {([0, 1, 2] as const).map((mVal) => (
                        <button
                          key={mVal}
                          type="button"
                          onClick={() => setOverlapMargin(mVal)}
                          className={`px-2 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
                            overlapMargin === mVal
                              ? 'bg-slate-700 text-white font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {mVal === 0 ? '0İ' : `+${mVal}İ`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Sade Hesap Özeti (Kutusuz Metin) */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono tabular-nums pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                Etkin İğne: <strong className="text-slate-200">{targetYarnPlan.usableNeedles.toLocaleString('tr-TR')}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Hedef Doluluk: <strong className="text-emerald-400">%{targetYarnPlan.requiredFillPercent}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-sans">
                Seçili: <strong className="text-slate-200 font-mono">{effectiveSelectedGbs.join(', ')}</strong>
              </span>
            </div>

            {(plannerMode === 'alternate' || plannerMode === 'proportional') && (
              <span className="font-sans text-slate-400">
                {plannerMode === 'proportional' && effectiveSelectedGbs.length >= 2 ? (
                  <>
                    Mevcut Oran:{' '}
                    <strong className="text-emerald-300 font-mono">
                      {effectiveSelectedGbs
                        .map((id) => `${id} ${gbMetricsMap[id]?.threadingInCount ?? 0}D`)
                        .join(' : ')}
                    </strong>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                  </>
                ) : null}
                Min. rapor: <strong className="text-slate-200 font-mono">{targetYarnPlan.minSafeRepeatWidth}İ</strong>
              </span>
            )}
          </div>

          {/* Kapasite Aşımı Uyarısı */}
          {targetYarnPlan.isExceedingMachine && (
            <div className="bg-rose-950/50 border border-rose-800/80 text-rose-200 rounded-md p-3 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                Hedeflenen <strong>{targetYarnPlan.targetYarnCount.toLocaleString('tr-TR')} Tel</strong>,
                etkin iğne sayısını ({targetYarnPlan.usableNeedles.toLocaleString('tr-TR')}) aşıyor.
                Makine enini artırabilir veya faynı yükseltebilirsiniz.
              </span>
            </div>
          )}

          {/* TABLO: Mevcut Raporu Koru veya Alternatif Raporlar (Doluluk Oranına Göre Sıralı) */}
          {plannerMode !== 'width' ? (
            <div className="overflow-x-auto border border-slate-800 rounded-lg bg-[#0B0F17]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-[#111827]/80">
                    <th className="py-2.5 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'))
                        }
                        className="inline-flex items-center gap-1 text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
                        title="Doluluk oranına göre sıralamayı değiştir"
                      >
                        <span>Doluluk %</span>
                        <ArrowUpDown className="w-3.5 h-3.5 text-blue-400" />
                        <span className="text-[11px] font-mono text-blue-400">
                          {sortDirection === 'asc' ? '↑' : '↓'}
                        </span>
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Dolu / Boş</th>
                    <th className="py-2.5 px-3 font-semibold">Rapor</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Tel / Tarak</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Fark</th>
                    <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">Birleşik Taar Dizilimi</th>
                    <th className="py-2.5 px-3 font-semibold text-right hidden lg:table-cell">
                      Levent (÷{beamSections})
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                  {activeSuggestions.map((sug, idx) => {
                    const rowKey = `${sug.repeatWidth}-${sug.filledCount}`;
                    const hasPrecomputed = Boolean(sug.perBarThreadings);
                    const jointPlan =
                      !hasPrecomputed && preventCourseOverlap
                        ? jointPlansByRowKey.get(rowKey)
                        : undefined;
                    const primaryBarId = hasPrecomputed
                      ? referenceGbId
                      : effectiveSelectedGbs[0] || referenceGbId;
                    const primaryArr =
                      sug.perBarThreadings?.[primaryBarId] ||
                      (jointPlan && jointPlan.threadings[primaryBarId]) ||
                      sug.threadingArray;
                    const displayFilled = hasPrecomputed
                      ? sug.filledCount
                      : jointPlan
                      ? jointPlan.effectiveFilledPerBar
                      : sug.filledCount;
                    const displayEmpty = Math.max(0, sug.repeatWidth - displayFilled);
                    const displayFillPercent =
                      Math.round((displayFilled / Math.max(1, sug.repeatWidth)) * 1000) / 10;
                    const displayTel = hasPrecomputed
                      ? sug.actualYarnCount
                      : jointPlan
                      ? countExactYarnsForThreading(primaryArr, targetYarnPlan.usableNeedles)
                          .exactYarnCount
                      : sug.actualYarnCount;
                    const displayDiff = displayTel - targetYarnPlan.targetYarnCount;
                    const displayAbsDiff = Math.abs(displayDiff);
                    const displayBeamYarns = Math.round((displayTel / beamSections) * 10) / 10;
                    const displayRunSummary =
                      hasPrecomputed || jointPlan
                        ? formatThreadingRuns(primaryArr)
                        : sug.runSummary;
                    const isExact = displayDiff === 0;
                    const isCappedForOverlap = hasPrecomputed
                      ? Boolean(sug.wasCappedForOverlap)
                      : Boolean(jointPlan && !jointPlan.allHitTarget);
                    const isPreviewed =
                      previewedSuggestion &&
                      previewedSuggestion.repeatWidth === sug.repeatWidth &&
                      previewedSuggestion.filledCount === sug.filledCount;

                    const perBarRatioText =
                      hasPrecomputed &&
                      sug.perBarFilledCounts &&
                      effectiveSelectedGbs.length >= 2
                        ? effectiveSelectedGbs
                            .map((id) => `${id}:${sug.perBarFilledCounts?.[id] ?? 0}D`)
                            .join(' · ')
                        : null;

                    const previewBarsForRow =
                      (hasPrecomputed || jointPlan) && effectiveSelectedGbs.length > 1
                        ? effectiveSelectedGbs.slice(0, 4).map((gbId) => ({
                            gbId,
                            color: guideBars[gbId]?.color || '#34d399',
                            arr:
                              sug.perBarThreadings?.[gbId] ||
                              jointPlan?.threadings[gbId] ||
                              primaryArr,
                          }))
                        : [
                            {
                              gbId: primaryBarId,
                              color: '#34d399',
                              arr: primaryArr,
                            },
                          ];

                    return (
                      <tr
                        key={`${rowKey}-${idx}`}
                        onClick={() => {
                          setPreviewedRowKey(rowKey);
                          setDiagramCompareMode('planned');
                        }}
                        className={`group transition-colors cursor-pointer ${
                          isPreviewed
                            ? 'bg-blue-950/45 hover:bg-blue-950/55'
                            : sug.isClosest
                            ? 'bg-emerald-950/30 hover:bg-emerald-950/45'
                            : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-bold ${
                                sug.isClosest ? 'text-emerald-300' : 'text-white'
                              }`}
                            >
                              %{displayFillPercent.toFixed(1)}
                            </span>
                            {sug.ratioPreservationPercent !== undefined && (
                              <span
                                className={`text-[11px] font-sans font-semibold ${
                                  sug.ratioPreservationPercent >= 98
                                    ? 'text-emerald-400'
                                    : sug.ratioPreservationPercent >= 92
                                    ? 'text-blue-300'
                                    : 'text-amber-300'
                                }`}
                                title="Tarak dizimleri arası şekil ve oran uyumu"
                              >
                                Oran %{sug.ratioPreservationPercent}
                              </span>
                            )}
                            {sug.isClosest && !isCappedForOverlap && sug.ratioPreservationPercent === undefined && (
                              <span className="text-[11px] font-sans font-semibold text-emerald-400">
                                {isExact ? 'Tam İsabet' : 'En Yakın'}
                              </span>
                            )}
                            {isCappedForOverlap && (
                              <span
                                className="text-[11px] font-sans font-medium text-amber-300"
                                title={`Bu raporda ${effectiveSelectedGbs.length} tarak atlamalarla birlikte çakışmasız sığacak şekilde orantılı daraltıldı`}
                              >
                                Çakışmasız Sınır
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div>
                            <span className="text-emerald-400 font-semibold">{displayFilled}D</span>
                            <span className="text-slate-500"> / </span>
                            <span className="text-slate-300">{displayEmpty}B</span>
                          </div>
                          {perBarRatioText && (
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {perBarRatioText}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                          {sug.repeatWidth} İğne
                        </td>

                        <td className="py-2.5 px-3 text-right font-bold text-white whitespace-nowrap">
                          {displayTel.toLocaleString('tr-TR')}
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {isExact ? (
                            <span className="text-emerald-400 font-semibold">0 (Tam)</span>
                          ) : (
                            <span
                              className={
                                displayAbsDiff <= 5
                                  ? 'text-emerald-300 font-semibold'
                                  : displayAbsDiff <= 40
                                  ? 'text-amber-300'
                                  : 'text-slate-400'
                              }
                            >
                              {displayDiff > 0 ? `+${displayDiff}` : displayDiff}
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 hidden sm:table-cell">
                          <div className="flex items-center gap-2.5">
                            <span className="text-slate-200 text-[11px] whitespace-nowrap min-w-[105px]">
                              {displayRunSummary}
                            </span>
                            <div
                              className="w-32 rounded-[2px] overflow-hidden bg-slate-800/90 flex flex-col gap-[1px] p-[1px] shrink-0"
                              title={`Detay şemada görmek için satıra tıklayın · ${displayRunSummary}`}
                            >
                              {previewBarsForRow.map((pb) => (
                                <div key={pb.gbId} className="w-full h-1.5 flex">
                                  {pb.arr.map((filled, i) => (
                                    <span
                                      key={i}
                                      className="flex-1 h-full"
                                      style={{
                                        backgroundColor: filled ? pb.color : 'transparent',
                                      }}
                                    />
                                  ))}
                                </div>
                              ))}
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right text-slate-400 hidden lg:table-cell whitespace-nowrap">
                          {displayBeamYarns}
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPinnedCompareKeys((prev) =>
                                  prev.includes(rowKey)
                                    ? prev.filter((k) => k !== rowKey)
                                    : prev.length >= 4
                                    ? [...prev.slice(1), rowKey]
                                    : [...prev, rowKey]
                                );
                              }}
                              title="Yan yana karşılaştırmaya ekle / çıkar (En fazla 4)"
                              className={`px-2 py-1.5 rounded-md text-[11px] font-sans font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                                pinnedCompareKeys.includes(rowKey)
                                  ? 'bg-[#3D5A80] border-[#98C1D9] text-[#E0FBFC] opacity-100'
                                  : 'bg-[#151B26] border-[#324056] text-[#A7B7CC] hover:text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
                              }`}
                            >
                              {pinnedCompareKeys.includes(rowKey) ? 'Seçili' : 'Karşılaştır'}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleApplySuggestion(sug);
                              }}
                              className={`px-3 py-1.5 rounded-md text-xs font-sans font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                sug.isClosest
                                  ? 'bg-[#EE6C4D] hover:bg-[#F27D60] text-white'
                                  : 'bg-[#1D2432] hover:bg-[#3D5A80] text-[#E0FBFC] border border-[#324056]'
                              }`}
                            >
                              {effectiveSelectedGbs.length > 1
                                ? `Uygula (${effectiveSelectedGbs.length})`
                                : 'Uygula'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* TABLO: Çalışma Eni (cm) Önerileri (Doluluk Oranına Göre Sıralı) */
            <div className="overflow-x-auto border border-slate-800 rounded-lg bg-[#0B0F17]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-[#111827]/80">
                    <th className="py-2.5 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'))
                        }
                        className="inline-flex items-center gap-1 text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        <span>Doluluk %</span>
                        <ArrowUpDown className="w-3.5 h-3.5 text-blue-400" />
                        <span className="text-[11px] font-mono text-blue-400">
                          {sortDirection === 'asc' ? '↑' : '↓'}
                        </span>
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Dizilim</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Gereken En (cm)</th>
                    <th className="py-2.5 px-3 font-semibold text-right hidden sm:table-cell">
                      İnç / İğne
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                  {targetYarnPlan.widthSuggestions.map((ws) => (
                    <tr
                      key={ws.label}
                      className={`transition-colors ${
                        ws.isCurrentBar
                          ? 'bg-emerald-950/30 hover:bg-emerald-950/45'
                          : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-bold text-white whitespace-nowrap">
                        {ws.fillRatioText}
                      </td>
                      <td className="py-2.5 px-3 font-sans text-slate-200 whitespace-nowrap">
                        {ws.label}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-300 whitespace-nowrap">
                        {ws.requiredWidthCm} cm
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-400 hidden sm:table-cell whitespace-nowrap">
                        {ws.requiredWidthInch}" · {ws.neededNeedles.toLocaleString('tr-TR')} İğne
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleApplyWidth(ws.requiredWidthCm, ws.neededNeedles)}
                          className={`px-3 py-1.5 rounded-md text-xs font-sans font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            ws.isCurrentBar
                              ? 'bg-[#EE6C4D] hover:bg-[#F27D60] text-white'
                              : 'bg-[#1D2432] hover:bg-[#3D5A80] text-[#E0FBFC] border border-[#324056]'
                          }`}
                        >
                          Eni Uygula
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* KARŞILAŞTIRMA PANELİ (Alternatif Sonuçları Yan Yana) */}
          {plannerMode !== 'width' && pinnedCompareKeys.length > 0 && (
            <div className="bg-[#151B26] border border-[#324056] rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <GitCompare className="w-4 h-4 text-[#98C1D9]" />
                  <h3 className="text-xs font-bold text-[#F1F5F9]">
                    Alternatif Sonuçları Yan Yana Karşılaştırma ({pinnedCompareKeys.length}/4)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPinnedCompareKeys([])}
                  className="text-xs text-[#A7B7CC] hover:text-white cursor-pointer"
                >
                  Temizle
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {pinnedCompareKeys.map((pKey) => {
                  const sug = activeSuggestions.find(
                    (s) => `${s.repeatWidth}-${s.filledCount}` === pKey
                  );
                  if (!sug) return null;
                  const diff = sug.actualYarnCount - targetYarnPlan.targetYarnCount;
                  const beamCount = Math.round((sug.actualYarnCount / beamSections) * 10) / 10;
                  return (
                    <div
                      key={pKey}
                      className="bg-[#1D2432] border border-[#324056] rounded-lg p-3 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono font-bold text-[#E0FBFC]">
                          {sug.repeatWidth}İ · {sug.filledCount}D / {Math.max(0, sug.repeatWidth - sug.filledCount)}B
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPinnedCompareKeys((prev) => prev.filter((k) => k !== pKey))
                          }
                          className="text-[#7C90AA] hover:text-rose-400 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="space-y-1 font-mono text-[11px] tabular-nums">
                        <div className="flex justify-between">
                          <span className="text-[#7C90AA] font-sans">Tel / Tarak</span>
                          <span className="font-bold text-[#F1F5F9]">
                            {sug.actualYarnCount.toLocaleString('tr-TR')}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#7C90AA] font-sans">Hedef Farkı</span>
                          <span className={diff === 0 ? 'text-emerald-400 font-bold' : 'text-amber-300'}>
                            {diff > 0 ? `+${diff}` : diff}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#7C90AA] font-sans">Levent Başı</span>
                          <span className="text-[#A7B7CC]">{beamCount} Tel</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#7C90AA] font-sans">Doluluk</span>
                          <span className="text-[#98C1D9]">
                            %{((sug.filledCount / Math.max(1, sug.repeatWidth)) * 100).toFixed(1)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplySuggestion(sug)}
                        className="w-full h-8 rounded-md bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Uygula
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* DETAYLI BİRLEŞİK TAAR ŞEMASI (TÜM AKTİF TARAKLAR İĞNE İĞNE) */}
          {plannerMode !== 'width' && diagramData.bars.length > 0 && (
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold text-white">
                    Detaylı Birleşik Taar Şeması (Tüm Aktif Taraklar)
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    <span>{diagramData.repeatWidth} İğne Rapor</span>
                    <span aria-hidden="true">·</span>
                    <span>{diagramData.bars.length} Tarak</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Toplam <strong className="text-slate-200">{diagramData.totalTel.toLocaleString('tr-TR')} Tel</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Örtülen İğne: <strong className="text-emerald-400">{diagramData.coveredNeedles}/{diagramData.repeatWidth}</strong>
                    </span>
                    {diagramData.checkedBarCount >= 2 && (
                      <>
                        <span aria-hidden="true">·</span>
                        {diagramData.collisionReport.totalCollisions === 0 ? (
                          <span className="font-sans font-semibold text-emerald-400">
                            ✓ {Math.max(1, diagramData.collisionReport.totalCourses)} kursta çakışma yok
                          </span>
                        ) : (
                          <span className="font-sans font-semibold text-rose-400">
                            ⚠ {diagramData.collisionReport.collidingCourses}/{Math.max(1, diagramData.collisionReport.totalCourses)} kursta üst üste biniyor
                            {diagramData.collisionReport.pairCollisions.length > 0 && (
                              <span className="font-mono font-normal text-rose-300/90 ml-1">
                                ({diagramData.collisionReport.pairCollisions
                                  .map((p) => `${p.barA}-${p.barB}`)
                                  .join(', ')})
                              </span>
                            )}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex p-1 bg-[#0B0F17] border border-slate-800 rounded-md gap-1">
                    <button
                      type="button"
                      onClick={() => setDiagramCompareMode('planned')}
                      className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        diagramCompareMode === 'planned'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Planlanan Öneri
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiagramCompareMode('current')}
                      className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        diagramCompareMode === 'current'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Mevcut Desen
                    </button>
                  </div>

                  {diagramCompareMode === 'planned' && previewedSuggestion && (
                    <button
                      type="button"
                      onClick={() => handleApplySuggestion(previewedSuggestion)}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Bu Şemayı Uygula
                    </button>
                  )}
                </div>
              </div>

              {/* Sol Direkt Tarak Seçici + Sağ İğne Bazlı Çok-Taraklı Matris */}
              <div className="flex flex-col lg:flex-row gap-3">
                {/* Sol Direkt Tarak Seçme & Tüm Taarlar Görünümü */}
                <div className="w-full lg:w-52 shrink-0 border border-slate-800 rounded-lg bg-[#0B0F17] p-2 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setDiagramFocusBar(null)}
                    className={`w-full px-2.5 py-2 rounded-md border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      diagramFocusBar === null
                        ? 'bg-blue-600/25 border-blue-500 text-white'
                        : 'bg-[#111827] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="grid grid-cols-2 grid-rows-2 w-3.5 h-3.5 rounded-[2px] overflow-hidden shrink-0 border border-white/20">
                        {diagramData.bars.slice(0, 4).map((b) => (
                          <span key={b.gbId} style={{ backgroundColor: b.color }} />
                        ))}
                      </span>
                      <span className="truncate">Tüm Taarlar</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-300">
                      {diagramData.bars.length}T
                    </span>
                  </button>

                  <div className="grid grid-cols-2 lg:grid-cols-1 gap-1 pt-0.5">
                    {diagramData.bars.map((bar) => {
                      const isFocused = diagramFocusBar === bar.gbId;
                      return (
                        <button
                          key={bar.gbId}
                          type="button"
                          onClick={() =>
                            setDiagramFocusBar((prev) => (prev === bar.gbId ? null : bar.gbId))
                          }
                          className={`w-full px-2.5 py-1.5 rounded-md border text-left text-xs transition-colors cursor-pointer ${
                            isFocused
                              ? 'bg-slate-800 border-[#98C1D9] text-white'
                              : 'bg-[#111827]/70 border-slate-800/80 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="flex items-center gap-1.5 font-mono font-bold">
                              <span
                                className="w-2.5 h-2.5 rounded-xs shrink-0"
                                style={{ backgroundColor: bar.color }}
                              />
                              <span>{bar.gbId}</span>
                            </span>
                            <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                              {bar.tel.toLocaleString('tr-TR')}T
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 mt-0.5 text-[10px] font-mono text-slate-400">
                            <span className="truncate">{bar.runSummary}</span>
                            <span>%{bar.fillPercent.toFixed(0)}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sağ İğne Bazlı Çok-Taraklı Matris */}
                <div className="flex-1 min-w-0 overflow-x-auto border border-slate-800 rounded-lg bg-[#0B0F17]">
                  <div className="min-w-max">
                    {/* Üst İğne Cetveli */}
                    <div className="flex items-end border-b border-slate-800 bg-[#111827]/80">
                      <div className="w-44 sm:w-52 shrink-0 sticky left-0 z-10 bg-[#111827] border-r border-slate-800 px-3 py-2 text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                        <span>Tarak / Blok Dizilimi</span>
                        <span className="font-mono">Tel</span>
                      </div>
                      <div className="flex-1 flex items-end px-2 py-1.5 gap-[1px]">
                        {Array.from({ length: diagramData.repeatWidth }, (_, i) => {
                          const num = i + 1;
                          const showEvery = diagramData.repeatWidth <= 24 ? 1 : 5;
                          const showLabel = num === 1 || num % showEvery === 0 || num === diagramData.repeatWidth;
                          const isFifth = num % 5 === 0 && num < diagramData.repeatWidth;
                          return (
                            <div
                              key={i}
                              className={`flex-1 min-w-[10px] text-center text-[9px] font-mono tabular-nums select-none ${
                                showLabel ? 'text-slate-300 font-semibold' : 'text-transparent'
                              } ${isFifth ? 'mr-[3px]' : ''}`}
                            >
                              {showLabel ? num : '.'}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Her Aktif Tarak Satırı */}
                    <div className="divide-y divide-slate-800/70">
                      {diagramData.bars
                        .filter((bar) => diagramFocusBar === null || bar.gbId === diagramFocusBar)
                        .map((bar) => (
                          <div key={bar.gbId} className="flex items-center hover:bg-slate-800/25">
                            {/* Sol Sabit Bilgi */}
                            <div className="w-44 sm:w-52 shrink-0 sticky left-0 z-10 bg-[#0B0F17] border-r border-slate-800 px-3 py-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                                    style={{ backgroundColor: bar.color }}
                                  />
                                  <span className="font-mono font-bold text-xs text-white">
                                    {bar.gbId}
                                  </span>
                                  <span className="text-[11px] font-mono text-slate-400">
                                    %{bar.fillPercent.toFixed(1)}
                                  </span>
                                </div>
                                <span className="font-mono font-semibold text-xs text-slate-200 tabular-nums whitespace-nowrap">
                                  {bar.tel.toLocaleString('tr-TR')}T
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px] font-mono">
                                <span className="text-slate-400 truncate" title={bar.runSummary}>
                                  {bar.runSummary}
                                </span>
                                <span className="text-[10px] font-sans text-slate-500 shrink-0">
                                  {bar.willUpdate ? 'Öneri' : 'Mevcut'}
                                </span>
                              </div>
                            </div>

                            {/* İğne Hücreleri */}
                            <div className="flex-1 flex items-center px-2 py-1.5 gap-[1px]">
                              {bar.threadingArray.map((filled, i) => {
                                const num = i + 1;
                                const isFifth = num % 5 === 0 && num < diagramData.repeatWidth;
                                const hasCourseConflict = Boolean(filled && bar.collidingNeedles[i]);
                                return (
                                  <div
                                    key={i}
                                    title={
                                      hasCourseConflict
                                        ? `${bar.gbId} · İğne ${num} · DOLU — ⚠ Alt kurs atlamalarında başka tarakla üst üste biniyor`
                                        : `${bar.gbId} · İğne ${num} · ${filled ? 'DOLU' : 'BOŞ'} (${bar.runSummary})`
                                    }
                                    className={`flex-1 min-w-[10px] h-5 rounded-[2px] transition-opacity relative ${
                                      isFifth ? 'mr-[3px]' : ''
                                    } ${hasCourseConflict ? 'ring-1 ring-rose-400' : ''}`}
                                    style={{
                                      backgroundColor: filled ? bar.color : '#161f30',
                                      opacity: filled ? 0.92 : 0.7,
                                      boxShadow: hasCourseConflict
                                        ? 'inset 0 0 0 1px rgba(251,113,133,0.95)'
                                        : filled
                                        ? 'inset 0 0 0 1px rgba(255,255,255,0.14)'
                                        : 'inset 0 0 0 1px rgba(51,65,85,0.35)',
                                    }}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        ))}
                    </div>

                    {/* Alt Çok-Renkli Birleşik Örtü Satırı (Aynı iğnede 1–4 renk bölünmesi) */}
                    <div className="flex items-center border-t border-slate-700/80 bg-[#111827]/70">
                      <div className="w-44 sm:w-52 shrink-0 sticky left-0 z-10 bg-[#111827] border-r border-slate-800 px-3 py-2 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-200">Birleşik Renkli Örtü</span>
                        <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
                          {diagramData.coveredNeedles}/{diagramData.repeatWidth}İ
                        </span>
                      </div>
                      <div className="flex-1 flex items-center px-2 py-1.5 gap-[1px]">
                        {diagramData.combinedCoverage.map((cell, i) => {
                          const num = i + 1;
                          const isFifth = num % 5 === 0 && num < diagramData.repeatWidth;
                          const activeColorBars = cell.barNames.filter(
                            (bId) => diagramFocusBar === null || bId === diagramFocusBar
                          );
                          const colors = activeColorBars
                            .map(
                              (bId) =>
                                diagramData.bars.find((b) => b.gbId === bId)?.color ||
                                guideBars[bId]?.color ||
                                '#6E9AC8'
                            )
                            .slice(0, 4);

                          let splitBg: string | undefined;
                          if (colors.length === 1) {
                            splitBg = colors[0];
                          } else if (colors.length === 2) {
                            splitBg = `linear-gradient(90deg, ${colors[0]} 0% 50%, ${colors[1]} 50% 100%)`;
                          } else if (colors.length === 3) {
                            splitBg = `linear-gradient(90deg, ${colors[0]} 0% 33.33%, ${colors[1]} 33.33% 66.66%, ${colors[2]} 66.66% 100%)`;
                          }

                          return (
                            <div
                              key={i}
                              title={
                                activeColorBars.length > 0
                                  ? `İğne ${num}: ${activeColorBars.length} tarak dolu (${activeColorBars.join(', ')})`
                                  : `İğne ${num}: Boş`
                              }
                              className={`relative overflow-hidden flex-1 min-w-[10px] h-5 rounded-[2px] flex items-center justify-center text-[9px] font-mono font-bold tabular-nums select-none ${
                                isFifth ? 'mr-[3px]' : ''
                              } ${activeColorBars.length === 0 ? 'text-slate-600 bg-slate-950/90' : 'text-white'}`}
                              style={
                                colors.length >= 1 && colors.length <= 3
                                  ? { background: splitBg }
                                  : undefined
                              }
                            >
                              {colors.length === 4 && (
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-0 grid grid-cols-2 grid-rows-2 pointer-events-none"
                                >
                                  <span style={{ backgroundColor: colors[0] }} />
                                  <span style={{ backgroundColor: colors[1] }} />
                                  <span style={{ backgroundColor: colors[2] }} />
                                  <span style={{ backgroundColor: colors[3] }} />
                                </span>
                              )}
                              {(() => {
                                const textStyle: React.CSSProperties | undefined =
                                  colors.length === 1
                                    ? (() => {
                                        const hex = colors[0].replace('#', '');
                                        const r = parseInt(hex.slice(0, 2), 16) || 0;
                                        const g = parseInt(hex.slice(2, 4), 16) || 0;
                                        const b = parseInt(hex.slice(4, 6), 16) || 0;
                                        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                                        return { color: lum > 158 ? '#0F172A' : '#FFFFFF' };
                                      })()
                                    : colors.length >= 2
                                    ? {
                                        color: '#FFFFFF',
                                        WebkitTextStroke: '2.2px rgba(11, 15, 23, 0.92)',
                                        paintOrder: 'stroke fill',
                                      }
                                    : undefined;
                                return (
                                  <span className="relative z-10 leading-none" style={textStyle}>
                                    {diagramData.repeatWidth <= 64
                                      ? activeColorBars.length
                                      : activeColorBars.length > 0
                                      ? activeColorBars.length
                                      : ''}
                                  </span>
                                );
                              })()}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ============================================================
          SEKME 3: TARAK & İPLİKLER (GB1–GB6)
      ============================================================ */}
      {subTab === 'bars' && (
        <section className="space-y-3.5">
          {/* Üst Hazır Renk Paletleri (Doğrudan Görünür) */}
          <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#F1F5F9]">
                Hazır İplik Renk Paletleri — Tek Tıkla Tüm Taraklara Uygula
              </div>
              <div className="text-xs text-[#A7B7CC]">
                Aktif taraklar toplamı:{' '}
                <strong className="text-[#E0FBFC] font-mono tabular-nums">
                  {totalActiveYarns.toLocaleString('tr-TR')} Tel
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                    showToast(`"${pal.name}" renk paleti uygulandı.`);
                  }}
                  className="p-2.5 rounded-lg bg-[#151B26] hover:bg-[#293241] border border-[#324056] hover:border-[#98C1D9] text-left transition-colors cursor-pointer space-y-1.5"
                >
                  <div className="text-xs font-semibold text-[#F1F5F9] truncate">{pal.name}</div>
                  <div className="flex items-center gap-1">
                    {ALL_GB_IDS.map((gbId) => (
                      <span
                        key={gbId}
                        className="h-2.5 flex-1 rounded-xs"
                        style={{ backgroundColor: pal.colors[gbId] }}
                      />
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Tarak & İplik Profilleri Kaydet / Yükle */}
          <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[#F1F5F9]">Kayıtlı Tarak &amp; İplik Profilleri</h3>
                <p className="text-[11px] text-[#A7B7CC]">
                  Sık kullandığınız GB1–GB6 iplik türü, dtex, renk ve tansiyon setlerini kaydedip başka desenlerde çağırın.
                </p>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="text"
                  value={guideProfileName}
                  onChange={(e) => setGuideProfileName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveGuideBarProfile();
                  }}
                  placeholder="Profil adı (ör. Halı 4 Tarak)..."
                  maxLength={80}
                  className="flex-1 sm:w-52 h-9 bg-[#151B26] border border-[#324056] rounded-lg px-3 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                />
                <button
                  type="button"
                  onClick={handleSaveGuideBarProfile}
                  className="h-9 px-3 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Profili Kaydet</span>
                </button>
              </div>
            </div>

            {savedGuideBarProfiles.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {savedGuideBarProfiles.map((prof) => {
                  const activeCount = ALL_GB_IDS.filter((id) => prof.guideBars?.[id]?.active).length;
                  return (
                    <div
                      key={prof.id}
                      className="flex items-center gap-2 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-0.5">
                        {ALL_GB_IDS.filter((id) => prof.guideBars?.[id]?.active).map((id) => (
                          <span
                            key={id}
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: prof.guideBars?.[id]?.color || '#98C1D9' }}
                          />
                        ))}
                      </div>
                      <span className="font-semibold text-[#F1F5F9]">{prof.name}</span>
                      <span className="font-mono text-[11px] text-[#7C90AA]">({activeCount}T)</span>
                      <button
                        type="button"
                        onClick={() => handleApplyGuideBarProfile(prof.id)}
                        className="px-2 py-0.5 rounded bg-[#3D5A80]/60 hover:bg-[#3D5A80] text-[#E0FBFC] text-[11px] font-semibold cursor-pointer"
                      >
                        Yükle
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGuideBarProfile(prof.id)}
                        title="Profili Sil"
                        className="text-[#7C90AA] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Demo Tarak Limiti Uyarısı */}
          {maxActiveGuideBars < 6 && (
            <div className="bg-amber-950/60 border border-amber-600/50 rounded-xl px-4 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-3">
              <span>
                <strong>Demo Modu Tarak Sınırı:</strong> Bu hesapta aynı anda en fazla{' '}
                <strong>{maxActiveGuideBars} aktif tarak</strong> kullanılabilir. Tüm 6 tarak için üyelik paketlerine geçebilirsiniz.
              </span>
            </div>
          )}

          {/* Ferah 2 / 3 Sütun Tarak Kartları (Renk Seçici Doğrudan Görünür) */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {ALL_GB_IDS.map((id) => {
              const gb = guideBars[id];
              if (!gb) return null;
              const metrics = gbMetricsMap[id];
              const isVisualOpen = Boolean(expandedVisualGb[id]);

              return (
                <div
                  key={id}
                  className={`rounded-xl border p-4 space-y-3 transition-opacity ${
                    gb.active
                      ? 'bg-[#1D2432] border-[#324056]'
                      : 'bg-[#1D2432]/50 border-[#253042] opacity-60'
                  }`}
                >
                  {/* Kart Başlığı */}
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#253042]">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-6 h-6 rounded-md border border-white/25 shrink-0"
                        style={{ backgroundColor: gb.color }}
                        title="Seçili İplik Rengi"
                      />
                      <div>
                        <div className="text-sm font-mono font-bold text-[#F1F5F9] leading-none">
                          {gb.id}
                        </div>
                        <div className="text-xs text-[#A7B7CC] font-mono mt-1 truncate max-w-[160px]">
                          {gb.threading || 'Full'}
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs font-medium text-[#F1F5F9] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={gb.active}
                        onChange={(e) => handleGbChange(id, 'active', e.target.checked)}
                        className="w-4 h-4 rounded bg-[#10151F] border-[#324056] accent-[#98C1D9] cursor-pointer"
                      />
                      <span>{gb.active ? 'Aktif' : 'Pasif'}</span>
                    </label>
                  </div>

                  {/* Doğrudan Görünür İplik Renk Paleti (Yazılı Seçenek Yok) */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#A7B7CC]">İplik Rengi</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SOFT_YARN_SWATCHES.map((swatch) => {
                        const isActiveColor =
                          gb.color?.toLowerCase() === swatch.hex.toLowerCase();
                        return (
                          <button
                            key={swatch.hex}
                            type="button"
                            disabled={!gb.active}
                            onClick={() => handleGbChange(id, 'color', swatch.hex)}
                            title={swatch.name}
                            className={`w-5 h-5 rounded-full cursor-pointer transition-transform disabled:opacity-40 ${
                              isActiveColor
                                ? 'ring-2 ring-white scale-110'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Temel 3 İplik Alanı */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-xs text-[#A7B7CC] mb-1">İplik Türü</label>
                      <select
                        disabled={!gb.active}
                        value={gb.yarnType}
                        onChange={(e) => handleGbChange(id, 'yarnType', e.target.value)}
                        className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9] disabled:opacity-40 cursor-pointer"
                      >
                        <option value="Polyester">Polyester</option>
                        <option value="Naylon">Naylon</option>
                        <option value="Elastan">Elastan</option>
                        <option value="Pamuk">Pamuk</option>
                        <option value="Viskon">Viskon</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-[#A7B7CC] mb-1">dtex</label>
                      <NumericInput
                        value={gb.dtex}
                        min={0}
                        max={20000}
                        integer
                        fallbackValue={0}
                        disabled={!gb.active}
                        onChange={(val) => handleGbChange(id, 'dtex', val)}
                        ariaLabel={`${id} dtex`}
                        className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-xs font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9] disabled:opacity-40"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-[#A7B7CC] mb-1">Tansiyon (cN)</label>
                      <NumericInput
                        value={gb.tension}
                        min={0}
                        max={5000}
                        decimals={1}
                        fallbackValue={0}
                        disabled={!gb.active}
                        onChange={(val) => handleGbChange(id, 'tension', val)}
                        ariaLabel={`${id} Tansiyon (cN)`}
                        className="w-full h-9 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-xs font-mono text-[#F1F5F9] tabular-nums focus:outline-none focus:border-[#98C1D9] disabled:opacity-40"
                      />
                    </div>
                  </div>

                  {/* Canlı Tel Özeti + Çizgi/Katman Ayarı */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#253042]">
                    {gb.active && metrics ? (
                      <GuideBarCalcBadge
                        metrics={metrics}
                        barColor={gb.color}
                        compact={false}
                      />
                    ) : (
                      <span className="text-xs text-[#7C90AA]">Pasif tarak</span>
                    )}

                    <button
                      type="button"
                      disabled={!gb.active}
                      onClick={() =>
                        setExpandedVisualGb((prev) => ({ ...prev, [id]: !prev[id] }))
                      }
                      className="text-xs text-[#A7B7CC] hover:text-white inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      <span>Katman</span>
                      {isVisualOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Katman & Çizgi Seçenekleri */}
                  {gb.active && isVisualOpen && (
                    <div className="pt-2.5 border-t border-[#253042] space-y-2.5 text-xs">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <div className="flex justify-between text-[#A7B7CC] mb-1">
                            <span>Saydamlık</span>
                            <span className="font-mono text-[#F1F5F9]">
                              %{Math.round((gb.opacity ?? 1.0) * 100)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0.1"
                            max="1.0"
                            step="0.05"
                            value={gb.opacity ?? 1.0}
                            onChange={(e) =>
                              handleGbChange(id, 'opacity', parseFloat(e.target.value))
                            }
                            className="w-full accent-[#98C1D9] cursor-pointer"
                          />
                        </div>

                        <div>
                          <label className="block text-[#A7B7CC] mb-1">Katman Sırası</label>
                          <select
                            value={gb.zIndex ?? (parseInt(id.replace('GB', ''), 10) || 1)}
                            onChange={(e) =>
                              handleGbChange(id, 'zIndex', parseInt(e.target.value, 10))
                            }
                            className="w-full h-8 bg-[#151B26] border border-[#324056] rounded-md px-2 text-xs font-mono text-[#F1F5F9] focus:outline-none cursor-pointer"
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

                      <div>
                        <label className="block text-[#A7B7CC] mb-1">Çizgi Türü</label>
                        <select
                          value={gb.lineStyle || 'solid'}
                          onChange={(e) => handleGbChange(id, 'lineStyle', e.target.value as any)}
                          className="w-full h-8 bg-[#151B26] border border-[#324056] rounded-md px-2 text-xs text-[#F1F5F9] focus:outline-none cursor-pointer"
                        >
                          <option value="solid">Düz</option>
                          <option value="dashed">Kesikli</option>
                          <option value="long-dash">Geniş Kesikli</option>
                          <option value="dotted">Noktalı</option>
                          <option value="dash-dot">Çizgi-Nokta</option>
                          <option value="dash-dot-dot">Çizgi-Çift Nokta</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
      </div>
    </CadWorkspaceLayout>
  );
};
