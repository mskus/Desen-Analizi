import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  MachineProfile,
  GuideBarConfig,
  GuideBarId,
  SafetyConfig,
  PatternRow,
  SavedMachineProfile,
  MachineWorkspacePrefs,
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
} from 'lucide-react';
import { CadWorkspaceLayout, CadSidebarSection } from './ui/StudioPrimitives';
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
    label: 'Run Yuan HRD6-EL — 410 cm (E22)',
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
    label: 'Run Yuan HRD6-EL 186" — 472.4 cm (E22)',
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
    label: 'Run Yuan HRD6-EL 160" — 406.4 cm (E22)',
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
    label: 'Raşel 130" — 330.2 cm (E28)',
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
    label: 'Triko 210" — 533.4 cm (E32)',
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
}) => {
  const [subTab, setSubTab] = useState<MachineSubTab>(machinePrefs?.subTab ?? 'machine');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Hedef Tel Planlayıcı durumları — varsayılan olarak kayıtlı kullanıcı tercihleri veya aktif taraklar gelir
  const [targetYarnInput, setTargetYarnInput] = useState<number>(
    machinePrefs?.targetYarnInput ?? 815
  );
  const [selectedPlannerGbs, setSelectedPlannerGbs] = useState<GuideBarId[]>(() => {
    if (machinePrefs?.selectedPlannerGbs && machinePrefs.selectedPlannerGbs.length > 0) {
      return [...machinePrefs.selectedPlannerGbs];
    }
    const activeIds = ALL_GB_IDS.filter((id) => guideBars[id]?.active);
    return activeIds.length > 0 ? activeIds : [...ALL_GB_IDS];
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
  const [preventCourseOverlap, setPreventCourseOverlap] = useState<boolean>(
    machinePrefs?.preventCourseOverlap ?? true
  );
  const [overlapMargin, setOverlapMargin] = useState<0 | 1 | 2>(
    machinePrefs?.overlapMargin ?? 0
  );

  // Tarak kartlarında gelişmiş görünüm ayarları aç/kapa
  const [expandedVisualGb, setExpandedVisualGb] = useState<Record<string, boolean>>({});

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
      setSubTab(machinePrefs.subTab);
      setTargetYarnInput(machinePrefs.targetYarnInput);
      if (machinePrefs.selectedPlannerGbs.length > 0) {
        setSelectedPlannerGbs(machinePrefs.selectedPlannerGbs);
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

  const effectiveSelectedGbs = useMemo(() => {
    const valid = selectedPlannerGbs.filter((id) => Boolean(guideBars[id]));
    if (valid.length > 0) return valid;
    return activeGbIds.length > 0 ? activeGbIds : ['GB1' as GuideBarId];
  }, [selectedPlannerGbs, guideBars, activeGbIds]);

  const isAllActiveSelected =
    activeGbIds.length > 0 &&
    activeGbIds.every((id) => effectiveSelectedGbs.includes(id)) &&
    effectiveSelectedGbs.length === activeGbIds.length;

  const togglePlannerGb = (id: GuideBarId) => {
    setSelectedPlannerGbs((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((item) => item !== id);
        return next.length > 0 ? next : prev;
      }
      return [...prev, id];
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

  const machineSidebar = (
    <>
      <CadSidebarSection title="Makine Bölümleri">
        <div className="space-y-1" role="tablist" aria-label="Makine Bölümleri">
          {(
            [
              { id: 'machine', label: 'Makine Profili', icon: Cpu },
              { id: 'planner', label: 'Hedef Tel Planlayıcı', icon: SlidersHorizontal },
              { id: 'bars', label: 'Tarak & İplikler', icon: Layers },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(item.id)}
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

      <CadSidebarSection title="Canlı Makine Özeti">
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Kumaş Eni</span>
            <span className="font-mono font-semibold text-[#E0FBFC] tabular-nums">
              {effectiveWidthCm} cm
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Fayn</span>
            <span className="font-mono text-[#F1F5F9] tabular-nums">
              {machine.gauge || 'E22'} ({needlesPerCm}/cm)
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Toplam İğne</span>
            <span className="font-mono text-[#F1F5F9] tabular-nums">
              {machineTotalNeedles.toLocaleString('tr-TR')}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Etkin İğne</span>
            <span className="font-mono text-[#E0FBFC] tabular-nums">
              {usableNeedles.toLocaleString('tr-TR')}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Toplam Aktif Tel</span>
            <span className="font-mono font-semibold text-[#98C1D9] tabular-nums">
              {totalActiveYarns.toLocaleString('tr-TR')}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Tahmini Üretim</span>
            <span className="font-mono text-[#F1F5F9] tabular-nums">{metersPerHour} m/sa</span>
          </div>
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Tarak Durumu">
        <div className="grid grid-cols-2 gap-1.5">
          {ALL_GB_IDS.map((gbId) => {
            const gb = guideBars[gbId];
            const isActive = Boolean(gb?.active);
            return (
              <button
                key={gbId}
                type="button"
                onClick={() => setSubTab('bars')}
                className={`px-2 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#151B26] border-[#324056] hover:border-[#98C1D9] text-[#F1F5F9]'
                    : 'bg-[#10151F] border-[#253042] text-[#7C90AA] opacity-65 hover:opacity-100'
                }`}
              >
                <span className="flex items-center gap-1.5 font-mono font-bold">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: gb?.color || '#98C1D9' }}
                  />
                  <span>{gbId}</span>
                </span>
                <span className="text-[10px] font-mono">{isActive ? 'Aktif' : 'Pasif'}</span>
              </button>
            );
          })}
        </div>
      </CadSidebarSection>
    </>
  );

  return (
    <CadWorkspaceLayout
      title="Makine & Planlama"
      subtitle="Profil, hedef tel ve tarak ayarları"
      meta={`${effectiveWidthCm} cm · ${machine.gauge || 'E22'} · ${totalActiveYarns.toLocaleString('tr-TR')} Tel`}
      sidebar={machineSidebar}
      mobileTriggerLabel="Makine Bölümleri"
    >
      <div className="space-y-3 sm:space-y-4">
        {/* Bildirim Bandı */}
        {toastMsg && (
          <div className="bg-emerald-950/95 border border-emerald-700 text-emerald-100 px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 sticky top-12 z-40">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

      {/* ============================================================
          SEKME 1: MAKİNE AYARLARI (Sade, Ferah, Tek Seviye)
      ============================================================ */}
      {subTab === 'machine' && (
        <div className="space-y-4">
          {/* Sade 4'lü Canlı Özet Şeridi */}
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
              <div className="text-xs text-[#A7B7CC]">İğne Yoğunluğu</div>
              <div className="text-lg font-mono font-bold text-[#F1F5F9] tabular-nums mt-1">
                {needlesPerCm} / cm
              </div>
              <div className="text-xs text-[#7C90AA] mt-0.5">
                {beamSections} Levent · Rapor {currentRepeatWidth} İğne
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs text-[#A7B7CC]">Tahmini Üretim</div>
              <div className="text-lg font-mono font-bold text-[#98C1D9] tabular-nums mt-1">
                {metersPerHour} m/saat
              </div>
              <div className="text-xs text-[#7C90AA] font-mono mt-0.5">
                ~{Math.round(metersPerHour * 24).toLocaleString('tr-TR')} m/gün
              </div>
            </div>
          </div>

          {/* Temel Makine ve En Ayarları */}
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 sm:p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#253042]">
              <div>
                <h2 className="text-sm font-bold text-[#F1F5F9]">Makine Eni ve Temel Ölçüler</h2>
                <p className="text-xs text-[#A7B7CC] mt-0.5">
                  En, fayn veya kenar payı değiştiğinde tüm tarakların tel hesapları otomatik güncellenir.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('planner')}
                className="px-3.5 py-2 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Hedef Tel Planlayıcı</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Kayıtlı & Hazır Makine Profili */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Makine Profili Seç
                </label>
                <select
                  value={matchedPresetId}
                  onChange={(e) => {
                    if (e.target.value) handleApplyPreset(e.target.value);
                  }}
                  className="w-full h-10 bg-[#0B0F17] border border-slate-700 rounded-md px-3 text-sm text-white focus:outline-none focus:border-blue-500 cursor-pointer"
                >
                  <option value="">Özel Ayarlar...</option>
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
                  <optgroup label="Hazır Makineler">
                    {MACHINE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              {/* Toplam Makine İğnesi (Doğrudan Düzenlenebilir) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-300">
                    Toplam Makine İğnesi
                  </label>
                  {isManualTotalNeedles ? (
                    <button
                      type="button"
                      onClick={handleResetTotalNeedlesAuto}
                      className="text-[11px] text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
                      title="En × Fayn hesabına dön"
                    >
                      Otomatik yap
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">En × Fayn</span>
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
                  className="w-full h-10 bg-[#0B0F17] border border-emerald-500/60 rounded-md px-3 text-sm font-mono font-bold text-emerald-300 tabular-nums focus:outline-none focus:border-emerald-400"
                />
              </div>

              {/* Makine Eni (cm) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-300">Makine Eni (cm)</label>
                  <span className="text-xs font-mono text-slate-400">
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
                    className="w-full h-10 bg-[#0B0F17] border border-blue-500/60 rounded-md px-3 text-sm font-mono font-bold text-white tabular-nums focus:outline-none focus:border-blue-400"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    {QUICK_WIDTHS_CM.map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => handleWidthCmChange(w)}
                        className={`px-2 py-2 rounded-md text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                          Math.abs(effectiveWidthCm - w) < 0.6
                            ? 'bg-blue-600 text-white font-semibold'
                            : 'bg-[#0B0F17] text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Makine Eni (İnç) */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                  className="w-full h-10 bg-[#0B0F17] border border-slate-700 rounded-md px-3 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Makine Faynı */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Makine Faynı (Gauge)
                </label>
                <select
                  value={machine.gauge || 'E22'}
                  onChange={(e) => handleMachineFieldChange('gauge', e.target.value)}
                  className="w-full h-10 bg-[#0B0F17] border border-slate-700 rounded-md px-3 text-sm font-mono font-semibold text-white focus:outline-none focus:border-blue-500 cursor-pointer"
                >
                  {GAUGE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g} — {(parseMachineGauge(g) / 2.54).toFixed(2)} iğne/cm
                    </option>
                  ))}
                </select>
              </div>

              {/* Makine Modeli */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Makine Modeli
                </label>
                <input
                  type="text"
                  value={machine.brandModel || ''}
                  onChange={(e) => {
                    handleMachineFieldChange('brandModel', e.target.value);
                    setSaveMachineName(e.target.value);
                  }}
                  className="w-full h-10 bg-[#0B0F17] border border-slate-700 rounded-md px-3 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Kenar / Fire Payı */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Kenar / Fire Payı (Toplam İğne)
                </label>
                <div className="flex items-center gap-3">
                  <NumericInput
                    value={selvageNeedles}
                    min={0}
                    max={500}
                    integer
                    fallbackValue={0}
                    onChange={(val) => handleMachineFieldChange('selvageNeedles', val)}
                    ariaLabel="Kenar / Fire Payı"
                    className="w-28 h-10 bg-[#0B0F17] border border-slate-700 rounded-md px-3 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-blue-500"
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(machine.deductMovementSpan)}
                      onChange={(e) =>
                        handleMachineFieldChange('deductMovementSpan', e.target.checked)
                      }
                      className="w-4 h-4 rounded bg-[#0B0F17] border-slate-600 text-blue-600 cursor-pointer"
                    />
                    <span>Hareket payını düş</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Alt Bölüm: Üretim Parametreleri & Güvenlik Sınırları */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-5 border-t border-slate-800">
              {/* Sol: Üretim & Sıklık */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-200">
                  Üretim ve Sıklık Parametreleri
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Devir (RPM)</label>
                    <NumericInput
                      value={machine.rpm || 750}
                      min={50}
                      max={4000}
                      integer
                      fallbackValue={750}
                      onChange={(val) => handleMachineFieldChange('rpm', val)}
                      ariaLabel="Devir (RPM)"
                      className="w-full h-9 bg-[#0B0F17] border border-slate-700 rounded-md px-2.5 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Verimlilik (%)</label>
                    <NumericInput
                      value={machine.efficiency || 85}
                      min={10}
                      max={100}
                      integer
                      fallbackValue={85}
                      onChange={(val) => handleMachineFieldChange('efficiency', val)}
                      ariaLabel="Verimlilik (%)"
                      className="w-full h-9 bg-[#0B0F17] border border-slate-700 rounded-md px-2.5 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Levent Adedi</label>
                    <NumericInput
                      value={beamSections}
                      min={1}
                      max={16}
                      integer
                      fallbackValue={4}
                      onChange={(val) => handleMachineFieldChange('beamSections', val)}
                      ariaLabel="Levent Adedi"
                      className="w-full h-9 bg-[#0B0F17] border border-slate-700 rounded-md px-2.5 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Kurs / cm</label>
                    <NumericInput
                      value={machine.coursesPerCm || 14}
                      min={0.5}
                      max={60}
                      decimals={2}
                      fallbackValue={14}
                      onChange={(val) => handleMachineFieldChange('coursesPerCm', val)}
                      ariaLabel="Kurs / cm"
                      className="w-full h-9 bg-[#0B0F17] border border-slate-700 rounded-md px-2.5 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Sıra / cm</label>
                    <NumericInput
                      value={machine.walesPerCm || 9}
                      min={0.5}
                      max={40}
                      decimals={2}
                      fallbackValue={9}
                      onChange={(val) => handleMachineFieldChange('walesPerCm', val)}
                      ariaLabel="Sıra / cm"
                      className="w-full h-9 bg-[#0B0F17] border border-slate-700 rounded-md px-2.5 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">kW</label>
                      <NumericInput
                        value={machine.powerKw || 22}
                        min={1}
                        max={200}
                        decimals={1}
                        fallbackValue={22}
                        onChange={(val) => handleMachineFieldChange('powerKw', val)}
                        ariaLabel="Güç (kW)"
                        className="w-full h-9 bg-[#0B0F17] border border-slate-700 rounded-md px-2 text-sm font-mono text-slate-200 tabular-nums focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Volt</label>
                      <NumericInput
                        value={machine.voltageV || 380}
                        min={110}
                        max={600}
                        integer
                        fallbackValue={380}
                        onChange={(val) => handleMachineFieldChange('voltageV', val)}
                        ariaLabel="Gerilim (Volt)"
                        className="w-full h-9 bg-[#0B0F17] border border-slate-700 rounded-md px-2 text-sm font-mono text-slate-200 tabular-nums focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Sağ: Güvenlik Sınırları */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-200">Güvenlik Sınırları</h3>
                  <button
                    type="button"
                    onClick={handleAutoClampJumps}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Atlamaları Sınırla ({safety.maxSafeShoggingJump}İ)
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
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
                      className="w-full h-9 bg-[#0B0F17] border border-slate-700 rounded-md px-2.5 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-slate-400">Rapor Genişliği</label>
                      <span className="text-xs font-mono text-slate-500">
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
                      className="w-full h-9 bg-[#0B0F17] border border-slate-700 rounded-md px-2.5 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-6 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={safety.enableClashDetection}
                      onChange={(e) =>
                        handleSafetyChange('enableClashDetection', e.target.checked)
                      }
                      className="w-4 h-4 rounded bg-[#0B0F17] border-slate-600 text-blue-600 cursor-pointer"
                    />
                    <span>Tarak çarpışma uyarısı</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={safety.warnOnEmptyNeedleKnitting}
                      onChange={(e) =>
                        handleSafetyChange('warnOnEmptyNeedleKnitting', e.target.checked)
                      }
                      className="w-4 h-4 rounded bg-[#0B0F17] border-slate-600 text-blue-600 cursor-pointer"
                    />
                    <span>Boş iğne uyarısı</span>
                  </label>
                </div>
              </div>
            </div>
          </section>

          {/* Makine Kaydet & Kayıtlı Makineler */}
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#253042]">
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-sm font-bold text-[#F1F5F9]">Kayıtlı Makineler</h2>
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
                      className={`rounded-xl border p-3 flex items-center justify-between gap-2 transition-colors ${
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
                          {smNeedles.toLocaleString('tr-TR')} İğne · {sm.widthCm} cm · {sm.machine.gauge}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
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

                        <button
                          type="button"
                          onClick={() => handleApplySavedMachine(sm)}
                          className={`h-8 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            isCurrent
                              ? 'bg-[#293241] border border-[#98C1D9]/60 text-[#E0FBFC]'
                              : 'bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC]'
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
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              {/* Hedef Tel */}
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                  className="w-full h-10 bg-[#0B0F17] border border-blue-500/70 rounded-md px-3 text-base font-mono font-bold text-white tabular-nums focus:outline-none focus:border-blue-400"
                />
              </div>

              {/* Planlama Modu */}
              <div className="md:col-span-6">
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Planlama Yöntemi
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex flex-wrap p-1 bg-[#0B0F17] border border-slate-800 rounded-md gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPlannerMode('proportional');
                        setPreviewedRowKey(null);
                        setDiagramCompareMode('planned');
                      }}
                      title="1. Öncelik: Taraklar arasındaki dizim oranını ve şekli korur, iğne raporunu artırıp azaltarak hedef tele yaklaştırır"
                      className={`px-2.5 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        plannerMode === 'proportional'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:text-white'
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
                      className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        plannerMode === 'preserve'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Mevcut Rapor ({currentRepeatWidth}İ)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlannerMode('alternate');
                        setPreviewedRowKey(null);
                      }}
                      className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        plannerMode === 'alternate'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Alternatif Rapor
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlannerMode('width')}
                      className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        plannerMode === 'width'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Çalışma Eni
                    </button>
                  </div>

                  {(plannerMode === 'proportional' || plannerMode === 'alternate') && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="inline-flex items-center gap-1.5 bg-[#0B0F17] border border-slate-700 rounded-md px-2 h-9">
                        <span className="text-[11px] text-slate-400 font-medium whitespace-nowrap">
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
                        <span className="text-[10px] font-mono text-slate-500">İ</span>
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
                            className={`px-2 h-8 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                              plannerMaxRepeat === preset
                                ? 'bg-sky-600 text-white font-semibold'
                                : 'bg-[#0B0F17] border border-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            {preset}İ
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {(plannerMode === 'proportional' || plannerMode === 'alternate') && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 bg-[#0B0F17] border border-emerald-800/50 rounded-md px-2.5 py-1.5 text-[11px]">
                    <div className="flex items-start gap-1.5 text-slate-300 min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <div className="leading-snug">
                        <span className="font-semibold text-emerald-300">
                          Önerilen Maks. İ: {smartMaxRepeatRec.recommendedMaxRepeat}İ
                        </span>
                        <span className="text-slate-400 ml-1.5">
                          ({isMaxRepeatManual ? 'Manuel seçim korunuyor' : 'Otomatik aktif'}) —{' '}
                          {smartMaxRepeatRec.reason}
                        </span>
                      </div>
                    </div>

                    {isMaxRepeatManual && (
                      <button
                        type="button"
                        onClick={() => {
                          setPlannerMaxRepeat(smartMaxRepeatRec.recommendedMaxRepeat);
                          setIsMaxRepeatManual(false);
                        }}
                        className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Önerileni Uygula ({smartMaxRepeatRec.recommendedMaxRepeat}İ)
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Blok / Kısma Stili */}
              {plannerMode !== 'width' && (
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Taar Blok Şekli
                  </label>
                  <div className="inline-flex p-1 bg-[#0B0F17] border border-slate-800 rounded-md gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPlannerAdaptMode('trim_ends');
                        setDiagramCompareMode('planned');
                      }}
                      className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        plannerAdaptMode === 'trim_ends'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:text-white'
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
                      className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        plannerAdaptMode === 'grouped'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Çoklu Blok (8–15D)
                    </button>
                  </div>
                </div>
              )}
            </div>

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
                  const isSelected = effectiveSelectedGbs.includes(gbId);
                  return (
                    <button
                      key={gbId}
                      type="button"
                      onClick={() => togglePlannerGb(gbId)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-mono border inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? 'bg-slate-800 text-white border-blue-500/80 font-semibold'
                          : 'bg-[#0B0F17] text-slate-400 border-slate-800 hover:text-slate-200'
                      } ${!gb?.active ? 'opacity-55' : ''}`}
                      title={
                        gb?.active && m
                          ? `${gbId}: ${m.requiredYarnCount} Tel (${gb.threading || 'Full'})`
                          : `${gbId} (Pasif)`
                      }
                    >
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: gb?.color || '#6E9AC8' }}
                      />
                      <span>{gbId}</span>
                      {gb?.active && m && (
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
                        className={`transition-colors cursor-pointer ${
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
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleApplySuggestion(sug);
                            }}
                            className={`px-3 py-1.5 rounded-md text-xs font-sans font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              sug.isClosest
                                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                : 'bg-slate-800 hover:bg-blue-600 text-slate-200 hover:text-white border border-slate-700'
                            }`}
                          >
                            {effectiveSelectedGbs.length > 1
                              ? `Uygula (${effectiveSelectedGbs.length})`
                              : 'Uygula'}
                          </button>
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
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-slate-800 hover:bg-blue-600 text-slate-200 hover:text-white border border-slate-700'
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

              {/* İğne Bazlı Çok-Taraklı Matris */}
              <div className="overflow-x-auto border border-slate-800 rounded-lg bg-[#0B0F17]">
                <div className="min-w-max">
                  {/* Üst İğne Cetveli */}
                  <div className="flex items-end border-b border-slate-800 bg-[#111827]/80">
                    <div className="w-48 sm:w-56 shrink-0 sticky left-0 z-10 bg-[#111827] border-r border-slate-800 px-3 py-2 text-[11px] font-semibold text-slate-400 flex items-center justify-between">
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
                    {diagramData.bars.map((bar) => (
                      <div key={bar.gbId} className="flex items-center hover:bg-slate-800/25">
                        {/* Sol Sabit Bilgi */}
                        <div className="w-48 sm:w-56 shrink-0 sticky left-0 z-10 bg-[#0B0F17] border-r border-slate-800 px-3 py-2">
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

                  {/* Alt Birleşik Yoğunluk Satırı (Tüm Taraklar Toplamı) */}
                  <div className="flex items-center border-t border-slate-700/80 bg-[#111827]/70">
                    <div className="w-48 sm:w-56 shrink-0 sticky left-0 z-10 bg-[#111827] border-r border-slate-800 px-3 py-2 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200">Birleşik Örtü</span>
                      <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
                        {diagramData.coveredNeedles}/{diagramData.repeatWidth}İ
                      </span>
                    </div>
                    <div className="flex-1 flex items-center px-2 py-1.5 gap-[1px]">
                      {diagramData.combinedCoverage.map((cell, i) => {
                        const num = i + 1;
                        const isFifth = num % 5 === 0 && num < diagramData.repeatWidth;
                        const maxBars = Math.max(1, diagramData.bars.length);
                        const ratio = cell.count / maxBars;
                        const alpha = cell.count === 0 ? 0 : 0.28 + ratio * 0.65;
                        return (
                          <div
                            key={i}
                            title={
                              cell.count > 0
                                ? `İğne ${num}: ${cell.count} tarak dolu (${cell.barNames.join(', ')})`
                                : `İğne ${num}: Tüm taraklar boş`
                            }
                            className={`flex-1 min-w-[10px] h-5 rounded-[2px] flex items-center justify-center text-[9px] font-mono font-bold tabular-nums select-none ${
                              isFifth ? 'mr-[3px]' : ''
                            } ${cell.count === 0 ? 'text-slate-600 bg-slate-950/90' : 'text-white'}`}
                            style={
                              cell.count > 0
                                ? { backgroundColor: `rgba(16, 185, 129, ${alpha.toFixed(2)})` }
                                : undefined
                            }
                          >
                            {diagramData.repeatWidth <= 64 ? cell.count : cell.count > 0 ? cell.count : ''}
                          </div>
                        );
                      })}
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
          {/* Üst Palet & Toplam Satırı */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#1D2432] border border-[#324056] rounded-xl px-4 py-3">
            <div className="text-xs text-[#A7B7CC]">
              Aktif taraklar toplamı:{' '}
              <strong className="text-[#E0FBFC] font-mono tabular-nums">
                {totalActiveYarns.toLocaleString('tr-TR')} Tel
              </strong>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs text-[#A7B7CC] whitespace-nowrap">Hazır Renk Paleti:</label>
              <select
                defaultValue=""
                onChange={(e) => {
                  const pal = SOFT_YARN_PALETTES.find((p) => p.id === e.target.value);
                  if (!pal) return;
                  ALL_GB_IDS.forEach((gbId) => {
                    if (!guideBars[gbId]) return;
                    onChangeGuideBar(gbId, {
                      ...guideBars[gbId],
                      color: pal.colors[gbId],
                    });
                  });
                  showToast(`"${pal.name}" renk paleti uygulandı.`);
                  e.target.value = '';
                }}
                className="h-9 bg-[#151B26] border border-[#324056] rounded-lg px-3 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9] cursor-pointer"
              >
                <option value="">Palet seç...</option>
                {SOFT_YARN_PALETTES.map((pal) => (
                  <option key={pal.id} value={pal.id}>
                    {pal.name}
                  </option>
                ))}
              </select>
            </div>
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

          {/* Ferah 2 / 3 Sütun Tarak Kartları */}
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
                      <input
                        type="color"
                        value={gb.color}
                        onChange={(e) => handleGbChange(id, 'color', e.target.value)}
                        className="w-6 h-6 rounded border border-[#324056] bg-transparent cursor-pointer p-0 shrink-0"
                        title="İp Rengi Seç"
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
                        <option value="Polipropilen">PP</option>
                        <option value="Akrilik">Akrilik</option>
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

                  {/* Canlı Tel Özeti + Görünüm Ayarları Aç/Kapa */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#253042]">
                    {gb.active && metrics ? (
                      <GuideBarCalcBadge
                        metrics={metrics}
                        barColor={gb.color}
                        compact={false}
                      />
                    ) : (
                      <span className="text-xs text-slate-500">Pasif tarak</span>
                    )}

                    <button
                      type="button"
                      disabled={!gb.active}
                      onClick={() =>
                        setExpandedVisualGb((prev) => ({ ...prev, [id]: !prev[id] }))
                      }
                      className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      <span>Görünüm</span>
                      {isVisualOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Açılır Görünüm Ayarları (Renk Tonları, Saydamlık, Katman, Çizgi) */}
                  {gb.active && isVisualOpen && (
                    <div className="pt-2.5 border-t border-slate-800 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {SOFT_YARN_SWATCHES.map((swatch) => {
                          const isActiveColor =
                            gb.color?.toLowerCase() === swatch.hex.toLowerCase();
                          return (
                            <button
                              key={swatch.hex}
                              type="button"
                              onClick={() => handleGbChange(id, 'color', swatch.hex)}
                              title={swatch.name}
                              className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                                isActiveColor
                                  ? 'ring-2 ring-white scale-110'
                                  : 'opacity-80 hover:opacity-100'
                              }`}
                              style={{ backgroundColor: swatch.hex }}
                            />
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <div className="flex justify-between text-slate-400 mb-1">
                            <span>Saydamlık</span>
                            <span className="font-mono text-slate-200">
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
                            className="w-full accent-blue-500 cursor-pointer"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-400 mb-1">Katman Sırası</label>
                          <select
                            value={gb.zIndex ?? (parseInt(id.replace('GB', ''), 10) || 1)}
                            onChange={(e) =>
                              handleGbChange(id, 'zIndex', parseInt(e.target.value, 10))
                            }
                            className="w-full h-8 bg-[#0B0F17] border border-slate-700 rounded-md px-2 text-xs font-mono text-white focus:outline-none cursor-pointer"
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
                        <label className="block text-slate-400 mb-1">Çizgi Türü</label>
                        <select
                          value={gb.lineStyle || 'solid'}
                          onChange={(e) => handleGbChange(id, 'lineStyle', e.target.value as any)}
                          className="w-full h-8 bg-[#0B0F17] border border-slate-700 rounded-md px-2 text-xs text-white focus:outline-none cursor-pointer"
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
