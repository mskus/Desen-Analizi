import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ActiveTab,
  CanvasBackdropStyle,
  Fabric3DCameraPreset,
  Fabric3DRenderStyle,
  GuideBarId,
  Kinematics3DCameraPreset,
  MachineWorkspacePrefs,
  PatternData,
  SavedGuideBarProfile,
  SimulationWorkspacePrefs,
  UserWorkspaceState,
} from '../types';
import { normalizePatternData } from './patternSyncService';
import { normalizeThemeId, normalizeUiScale } from '../utils/themePalettes';

export const DEFAULT_VISIBLE_BARS: Record<GuideBarId, boolean> = {
  GB1: true,
  GB2: true,
  GB3: true,
  GB4: true,
  GB5: true,
  GB6: true,
};

export const DEFAULT_SIMULATION_PREFS: SimulationWorkspacePrefs = {
  engineMode: 'standard_2d',
  displayMode: 'fabric',
  repeatX: 1,
  repeatY: 1,
  playbackSpeed: 1,
  visibleBars: { ...DEFAULT_VISIBLE_BARS },
  isolatedBar: null,
  activeThreadingBar: 'GB1',
  showPores: true,
  showNeedles: true,
  showThreadingDots: true,
  showStepNumbers: true,
  isolateActiveBar: false,
  isAutoZoom: true,
  showAdvancedTools: true,
  showSoftColorPicker: false,
  softColors: false,
  useWebGpu: true,
  zoom: 1,
  activeNeedleCount: 16,
  manualInCount: 1,
  manualOutCount: 1,
  binaryStartState: '1',
  binaryInvert: false,
  binaryPatternText: '1-0',
  showPerformanceHud: true,
  // GPU 2D viewport
  gpu2dLightBackdrop: false,
  gpu2dZoomFactor: 1,
  // 3D Fabric viewer
  fabric3dRenderStyle: 'realistic',
  yarnThicknessScale: 0.55,
  fabric3dThickness: 0.55,
  fabric3dZDepth: 1.2,
  fabric3dLightAngle: 42,
  fabric3dLightBackdrop: false,
  fabric3dAutoRotate: false,
  fabric3dCameraPreset: 'front',
  fabric3dDockCollapsed: false,
  // 3D Kinematics viewer
  kinematics3dPlaying: true,
  kinematics3dCameraPreset: 'front',
  kinematics3dLightBackdrop: false,
  kinematics3dDockCollapsed: false,
  // Interactive Editor
  editorActiveGbId: 'GB3',
  editorNeedles: 32,
  editorIsLivePreviewOpen: true,
  editorShowLiveFabricCard: true,
  editorSelectedGbForQuick: 'GB3',
  editorIsAutoZoom: true,
  editorZoom: 1,
  editorPreviewRepeatX: 1,
  editorPreviewRepeatY: 1,
  canvasBackdropStyle: 'dots_grid',
  canvasStepInterval: 1,
  playbackCourseStep: null,
  viewFocusMode: 'full',
  loupeEnabled: false,
};

const LOCAL_SIM_DISPLAY_KEY = 'wk_sim_display_prefs_v1';

export type LocalSimDisplayPrefs = Pick<
  SimulationWorkspacePrefs,
  | 'repeatX'
  | 'repeatY'
  | 'zoom'
  | 'isAutoZoom'
  | 'yarnThicknessScale'
  | 'fabric3dThickness'
  | 'gpu2dZoomFactor'
  | 'stitchVisualStyle'
  | 'showSoftColorPicker'
>;

export function loadLocalSimDisplayPrefs(): Partial<LocalSimDisplayPrefs> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_SIM_DISPLAY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<LocalSimDisplayPrefs>;
    const out: Partial<LocalSimDisplayPrefs> = {};
    if (typeof parsed.repeatX === 'number' && [1, 2, 3, 4].includes(Math.round(parsed.repeatX))) {
      out.repeatX = Math.round(parsed.repeatX);
    }
    if (typeof parsed.repeatY === 'number' && [1, 2, 3, 4].includes(Math.round(parsed.repeatY))) {
      out.repeatY = Math.round(parsed.repeatY);
    }
    if (typeof parsed.zoom === 'number' && Number.isFinite(parsed.zoom)) {
      out.zoom = Math.max(0.2, Math.min(8, Math.round(parsed.zoom * 100) / 100));
    }
    if (typeof parsed.isAutoZoom === 'boolean') {
      out.isAutoZoom = parsed.isAutoZoom;
    }
    if (typeof parsed.yarnThicknessScale === 'number' && Number.isFinite(parsed.yarnThicknessScale)) {
      const clamped = Math.max(0.2, Math.min(2.0, parsed.yarnThicknessScale));
      out.yarnThicknessScale = clamped;
      out.fabric3dThickness = clamped;
    }
    if (typeof parsed.gpu2dZoomFactor === 'number' && Number.isFinite(parsed.gpu2dZoomFactor)) {
      out.gpu2dZoomFactor = Math.max(0.25, Math.min(16, parsed.gpu2dZoomFactor));
    }
    if (
      parsed.stitchVisualStyle &&
      ['realistic_twist', 'loop_topology', 'technical_centerline', 'xray_wireframe'].includes(
        parsed.stitchVisualStyle
      )
    ) {
      out.stitchVisualStyle = parsed.stitchVisualStyle;
    }
    if (typeof parsed.showSoftColorPicker === 'boolean') {
      out.showSoftColorPicker = parsed.showSoftColorPicker;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveLocalSimDisplayPrefs(partial: Partial<SimulationWorkspacePrefs>): void {
  if (typeof window === 'undefined') return;
  const keys: (keyof LocalSimDisplayPrefs)[] = [
    'repeatX',
    'repeatY',
    'zoom',
    'isAutoZoom',
    'yarnThicknessScale',
    'fabric3dThickness',
    'gpu2dZoomFactor',
    'stitchVisualStyle',
    'showSoftColorPicker',
  ];
  const hasRelevant = keys.some((k) => partial[k] !== undefined);
  if (!hasRelevant) return;
  try {
    const existing = loadLocalSimDisplayPrefs();
    const next: Partial<LocalSimDisplayPrefs> = { ...existing };
    for (const k of keys) {
      if (partial[k] !== undefined) {
        (next as Record<string, unknown>)[k] = partial[k];
      }
    }
    window.localStorage.setItem(LOCAL_SIM_DISPLAY_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export const DEFAULT_MACHINE_PREFS: MachineWorkspacePrefs = {
  subTab: 'machine',
  targetYarnInput: 815,
  selectedPlannerGbs: [],
  plannerMode: 'proportional',
  plannerAdaptMode: 'trim_ends',
  plannerMaxRepeat: 96,
  isMaxRepeatManual: false,
  preventCourseOverlap: true,
  overlapMargin: 0,
  saveMachineName: '',
  savedGuideBarProfiles: [],
};

export function createDefaultWorkspaceState(
  uid: string,
  activePatternId = 'default'
): UserWorkspaceState {
  return {
    uid,
    activeTab: 'simulation',
    fabricWidthCm: 410,
    activePatternId,
    simulation: {
      ...DEFAULT_SIMULATION_PREFS,
      visibleBars: { ...DEFAULT_VISIBLE_BARS },
    },
    machinePrefs: {
      ...DEFAULT_MACHINE_PREFS,
      selectedPlannerGbs: [...DEFAULT_MACHINE_PREFS.selectedPlannerGbs],
    },
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeForFirestore<T>(input: T): T {
  if (input === null || input === undefined) {
    return null as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeForFirestore(item)) as T;
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = sanitizeForFirestore(v);
    }
    return out as T;
  }
  if (typeof input === 'number' && !Number.isFinite(input)) {
    return 0 as T;
  }
  return input;
}

function stripHeavyPatternFields(pattern?: PatternData): PatternData | undefined {
  if (!pattern) return undefined;
  const { thumbnail: _thumb, ...rest } = pattern;
  return sanitizeForFirestore(rest as PatternData);
}

const VALID_GB_IDS: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];
const VALID_3D_STYLES: Fabric3DRenderStyle[] = ['realistic', 'topology', 'wireframe'];
const VALID_3D_PRESETS: Fabric3DCameraPreset[] = ['front', 'back', 'iso', 'side', 'macro'];
const VALID_KIN_PRESETS: Kinematics3DCameraPreset[] = ['front', 'knitting', 'section', 'macro', 'top'];
const VALID_BACKDROP_STYLES: CanvasBackdropStyle[] = [
  'dots_grid',
  'fine_millimeter',
  'dots_only',
  'needle_columns',
  'clean_solid',
];

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

export function mergeWithWorkspaceDefaults(
  uid: string,
  raw?: Partial<UserWorkspaceState> | null
): UserWorkspaceState {
  const base = createDefaultWorkspaceState(uid);
  if (!raw || typeof raw !== 'object') return base;

  const validTabs: ActiveTab[] = [
    'simulation',
    'editor',
    'library',
    'machine',
    'planner',
    'combs',
    'analysis',
    'table',
    'settings',
    'logs',
    'admin',
  ];
  const safeTab =
    raw.activeTab && validTabs.includes(raw.activeTab) ? raw.activeTab : base.activeTab;

  const safeWidth =
    typeof raw.fabricWidthCm === 'number' &&
    Number.isFinite(raw.fabricWidthCm) &&
    raw.fabricWidthCm >= 10 &&
    raw.fabricWidthCm <= 2000
      ? Math.round(raw.fabricWidthCm * 10) / 10
      : base.fabricWidthCm;

  const simRaw = (raw.simulation || {}) as Partial<SimulationWorkspacePrefs>;
  const machineRaw = (raw.machinePrefs || {}) as Partial<MachineWorkspacePrefs>;

  const safeVisibleBars: Record<GuideBarId, boolean> = {
    GB1: simRaw.visibleBars?.GB1 ?? true,
    GB2: simRaw.visibleBars?.GB2 ?? true,
    GB3: simRaw.visibleBars?.GB3 ?? true,
    GB4: simRaw.visibleBars?.GB4 ?? true,
    GB5: simRaw.visibleBars?.GB5 ?? true,
    GB6: simRaw.visibleBars?.GB6 ?? true,
  };

  const clampScale = (v: unknown, fallback: number) => {
    const n = typeof v === 'number' ? Math.round(v) : fallback;
    return [1, 2, 3, 4].includes(n) ? n : fallback;
  };

  const safeSpeed = clampNum(simRaw.playbackSpeed, 0.25, 4, 1);

  const safePattern = raw.currentPatternSnapshot
    ? normalizePatternData(raw.currentPatternSnapshot) || undefined
    : undefined;

  return {
    uid,
    activeTab: safeTab,
    fabricWidthCm: safeWidth,
    activePatternId:
      typeof raw.activePatternId === 'string' && raw.activePatternId.trim()
        ? raw.activePatternId.trim().slice(0, 128)
        : safePattern?.id || base.activePatternId,
    ...(safePattern ? { currentPatternSnapshot: safePattern } : {}),
    simulation: {
      engineMode:
        simRaw.engineMode &&
        ['standard_2d', 'gpu_2d', 'fabric_3d', 'kinematics_3d'].includes(simRaw.engineMode)
          ? simRaw.engineMode
          : base.simulation.engineMode,
      displayMode: 'fabric',
      repeatX: clampScale(simRaw.repeatX, base.simulation.repeatX),
      repeatY: clampScale(simRaw.repeatY, base.simulation.repeatY),
      playbackSpeed: safeSpeed,
      visibleBars: safeVisibleBars,
      isolatedBar:
        simRaw.isolatedBar && VALID_GB_IDS.includes(simRaw.isolatedBar)
          ? simRaw.isolatedBar
          : null,
      activeThreadingBar:
        simRaw.activeThreadingBar && VALID_GB_IDS.includes(simRaw.activeThreadingBar)
          ? simRaw.activeThreadingBar
          : base.simulation.activeThreadingBar,
      showPores: simRaw.showPores ?? base.simulation.showPores,
      showNeedles: simRaw.showNeedles ?? base.simulation.showNeedles,
      showThreadingDots: simRaw.showThreadingDots ?? base.simulation.showThreadingDots,
      showStepNumbers: simRaw.showStepNumbers ?? base.simulation.showStepNumbers,
      isolateActiveBar: simRaw.isolateActiveBar ?? base.simulation.isolateActiveBar,
      isAutoZoom: simRaw.isAutoZoom ?? base.simulation.isAutoZoom,
      showAdvancedTools: simRaw.showAdvancedTools ?? base.simulation.showAdvancedTools,
      showSoftColorPicker: simRaw.showSoftColorPicker ?? base.simulation.showSoftColorPicker,
      softColors: simRaw.softColors ?? base.simulation.softColors,
      useWebGpu: simRaw.useWebGpu ?? base.simulation.useWebGpu,
      zoom: clampNum(simRaw.zoom, 0.2, 8, base.simulation.zoom),
      activeNeedleCount: Math.round(clampNum(simRaw.activeNeedleCount, 1, 300, base.simulation.activeNeedleCount)),
      manualInCount: Math.round(clampNum(simRaw.manualInCount, 0, 100, base.simulation.manualInCount)),
      manualOutCount: Math.round(clampNum(simRaw.manualOutCount, 0, 100, base.simulation.manualOutCount)),
      binaryStartState: simRaw.binaryStartState === '0' ? '0' : '1',
      binaryInvert: Boolean(simRaw.binaryInvert),
      binaryPatternText:
        typeof simRaw.binaryPatternText === 'string'
          ? simRaw.binaryPatternText.slice(0, 120)
          : base.simulation.binaryPatternText,
      showPerformanceHud: simRaw.showPerformanceHud ?? true,
      // GPU 2D viewport
      gpu2dLightBackdrop: Boolean(simRaw.gpu2dLightBackdrop),
      gpu2dZoomFactor: clampNum(simRaw.gpu2dZoomFactor, 0.25, 16, base.simulation.gpu2dZoomFactor),
      // 3D Fabric viewer
      fabric3dRenderStyle:
        simRaw.fabric3dRenderStyle && VALID_3D_STYLES.includes(simRaw.fabric3dRenderStyle)
          ? simRaw.fabric3dRenderStyle
          : base.simulation.fabric3dRenderStyle,
      yarnThicknessScale: clampNum(
        simRaw.yarnThicknessScale ?? simRaw.fabric3dThickness,
        0.2,
        2.0,
        base.simulation.yarnThicknessScale
      ),
      fabric3dThickness: clampNum(
        simRaw.fabric3dThickness ?? simRaw.yarnThicknessScale,
        0.2,
        2.0,
        base.simulation.fabric3dThickness
      ),
      fabric3dZDepth: clampNum(simRaw.fabric3dZDepth, 0.4, 3.0, base.simulation.fabric3dZDepth),
      fabric3dLightAngle: clampNum(simRaw.fabric3dLightAngle, 0, 360, base.simulation.fabric3dLightAngle),
      fabric3dLightBackdrop: Boolean(simRaw.fabric3dLightBackdrop),
      fabric3dAutoRotate: Boolean(simRaw.fabric3dAutoRotate),
      fabric3dCameraPreset:
        simRaw.fabric3dCameraPreset && VALID_3D_PRESETS.includes(simRaw.fabric3dCameraPreset)
          ? simRaw.fabric3dCameraPreset
          : base.simulation.fabric3dCameraPreset,
      fabric3dDockCollapsed: Boolean(simRaw.fabric3dDockCollapsed),
      // 3D Kinematics viewer
      kinematics3dPlaying: simRaw.kinematics3dPlaying ?? base.simulation.kinematics3dPlaying,
      kinematics3dCameraPreset:
        simRaw.kinematics3dCameraPreset && VALID_KIN_PRESETS.includes(simRaw.kinematics3dCameraPreset)
          ? simRaw.kinematics3dCameraPreset
          : base.simulation.kinematics3dCameraPreset,
      kinematics3dLightBackdrop: Boolean(simRaw.kinematics3dLightBackdrop),
      kinematics3dDockCollapsed: Boolean(simRaw.kinematics3dDockCollapsed),
      // Interactive Editor
      editorActiveGbId:
        simRaw.editorActiveGbId && VALID_GB_IDS.includes(simRaw.editorActiveGbId)
          ? simRaw.editorActiveGbId
          : base.simulation.editorActiveGbId,
      editorNeedles: Math.round(clampNum(simRaw.editorNeedles, 8, 96, base.simulation.editorNeedles)),
      editorIsLivePreviewOpen: simRaw.editorIsLivePreviewOpen ?? base.simulation.editorIsLivePreviewOpen,
      editorShowLiveFabricCard: simRaw.editorShowLiveFabricCard ?? base.simulation.editorShowLiveFabricCard,
      editorSelectedGbForQuick:
        simRaw.editorSelectedGbForQuick && VALID_GB_IDS.includes(simRaw.editorSelectedGbForQuick)
          ? simRaw.editorSelectedGbForQuick
          : base.simulation.editorSelectedGbForQuick,
      editorIsAutoZoom: simRaw.editorIsAutoZoom ?? base.simulation.editorIsAutoZoom,
      editorZoom: clampNum(simRaw.editorZoom, 0.25, 3, base.simulation.editorZoom),
      editorPreviewRepeatX: clampScale(simRaw.editorPreviewRepeatX, base.simulation.editorPreviewRepeatX),
      editorPreviewRepeatY: clampScale(simRaw.editorPreviewRepeatY, base.simulation.editorPreviewRepeatY),
      canvasBackdropStyle:
        simRaw.canvasBackdropStyle && VALID_BACKDROP_STYLES.includes(simRaw.canvasBackdropStyle)
          ? simRaw.canvasBackdropStyle
          : base.simulation.canvasBackdropStyle,
      canvasStepInterval:
        simRaw.canvasStepInterval === 2 || simRaw.canvasStepInterval === 4 || simRaw.canvasStepInterval === 8
          ? simRaw.canvasStepInterval
          : 1,
      viewFocusMode: 'full',
      loupeEnabled: Boolean(simRaw.loupeEnabled),
      playbackCourseStep:
        typeof simRaw.playbackCourseStep === 'number' &&
        Number.isFinite(simRaw.playbackCourseStep) &&
        simRaw.playbackCourseStep >= 1
          ? Math.round(simRaw.playbackCourseStep)
          : null,
    },
    machinePrefs: {
      subTab:
        machineRaw.subTab && ['machine', 'planner', 'bars'].includes(machineRaw.subTab)
          ? machineRaw.subTab
          : base.machinePrefs.subTab,
      targetYarnInput:
        typeof machineRaw.targetYarnInput === 'number' &&
        Number.isFinite(machineRaw.targetYarnInput) &&
        machineRaw.targetYarnInput >= 1
          ? Math.round(machineRaw.targetYarnInput)
          : base.machinePrefs.targetYarnInput,
      selectedPlannerGbs:
        Array.isArray(machineRaw.selectedPlannerGbs)
          ? (machineRaw.selectedPlannerGbs.filter((gb) =>
              VALID_GB_IDS.includes(gb)
            ) as GuideBarId[])
          : [...base.machinePrefs.selectedPlannerGbs],
      plannerMode:
        machineRaw.plannerMode &&
        ['proportional', 'preserve', 'alternate', 'width'].includes(machineRaw.plannerMode)
          ? machineRaw.plannerMode
          : base.machinePrefs.plannerMode,
      plannerAdaptMode:
        machineRaw.plannerAdaptMode === 'grouped' ? 'grouped' : 'trim_ends',
      plannerMaxRepeat:
        typeof machineRaw.plannerMaxRepeat === 'number' &&
        Number.isFinite(machineRaw.plannerMaxRepeat)
          ? Math.max(8, Math.min(300, Math.round(machineRaw.plannerMaxRepeat)))
          : base.machinePrefs.plannerMaxRepeat,
      isMaxRepeatManual: Boolean(machineRaw.isMaxRepeatManual),
      preventCourseOverlap: machineRaw.preventCourseOverlap ?? true,
      overlapMargin:
        machineRaw.overlapMargin === 1 || machineRaw.overlapMargin === 2
          ? machineRaw.overlapMargin
          : 0,
      saveMachineName:
        typeof machineRaw.saveMachineName === 'string'
          ? machineRaw.saveMachineName.slice(0, 120)
          : '',
      savedGuideBarProfiles: Array.isArray(machineRaw.savedGuideBarProfiles)
        ? (machineRaw.savedGuideBarProfiles
            .filter(
              (prof): prof is SavedGuideBarProfile =>
                Boolean(prof && typeof prof === 'object' && prof.id && prof.name && prof.guideBars)
            )
            .slice(0, 30) as SavedGuideBarProfile[])
        : [],
    },
    ...(raw.uiTheme ? { uiTheme: normalizeThemeId(raw.uiTheme) } : {}),
    ...(raw.uiScale ? { uiScale: normalizeUiScale(raw.uiScale) } : {}),
    ...(typeof raw.highContrastBorders === 'boolean'
      ? { highContrastBorders: raw.highContrastBorders }
      : {}),
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString(),
  };
}

/**
 * Loads ONLY the last explicitly saved record from Firebase Firestore.
 * NEVER reads localStorage so unsaved changes are never silently restored after reload.
 */
export async function loadUserWorkspace(uid: string): Promise<UserWorkspaceState | null> {
  if (!uid || uid === 'local') {
    return null;
  }

  try {
    const snap = await getDoc(doc(db, 'user_workspaces', uid));
    if (snap.exists()) {
      const cloudRaw = snap.data() as Partial<UserWorkspaceState>;
      return mergeWithWorkspaceDefaults(uid, cloudRaw);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_workspaces/${uid}`);
  }

  return null;
}

/**
 * Explicitly saves the complete user workspace state to Firebase Firestore.
 * Called ONLY when the user clicks the manual KAYDET button.
 */
export async function saveUserWorkspaceToCloud(
  uid: string,
  state: UserWorkspaceState
): Promise<void> {
  if (!uid || uid === 'local') {
    throw new Error('Bulut kaydı için oturum açmanız gerekiyor.');
  }

  const normalized = mergeWithWorkspaceDefaults(uid, {
    ...state,
    uid,
    updatedAt: new Date().toISOString(),
  });

  const payload = sanitizeForFirestore<UserWorkspaceState>({
    uid: normalized.uid,
    activeTab: normalized.activeTab,
    fabricWidthCm: normalized.fabricWidthCm,
    activePatternId: normalized.activePatternId || 'default',
    ...(normalized.currentPatternSnapshot
      ? { currentPatternSnapshot: stripHeavyPatternFields(normalized.currentPatternSnapshot) }
      : {}),
    simulation: normalized.simulation,
    machinePrefs: normalized.machinePrefs,
    ...(normalized.uiTheme ? { uiTheme: normalized.uiTheme } : {}),
    ...(normalized.uiScale ? { uiScale: normalized.uiScale } : {}),
    ...(typeof normalized.highContrastBorders === 'boolean'
      ? { highContrastBorders: normalized.highContrastBorders }
      : {}),
    updatedAt: normalized.updatedAt.slice(0, 60),
  });

  // Safety size guard (< 800KB well below Firestore 1MB limit)
  const serialized = JSON.stringify(payload);
  if (serialized.length > 800_000) {
    delete payload.currentPatternSnapshot;
  }

  try {
    await setDoc(doc(db, 'user_workspaces', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `user_workspaces/${uid}`);
    throw err;
  }
}
