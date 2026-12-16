export type GuideBarId = 'GB1' | 'GB2' | 'GB3' | 'GB4' | 'GB5' | 'GB6';

export type LineStyle = 'solid' | 'dashed' | 'long-dash' | 'dotted' | 'dash-dot' | 'dash-dot-dot';

export type StitchLoopMode =
  | 'closed_lap'
  | 'open_lap'
  | 'pillar'
  | 'tricot'
  | 'cord'
  | 'atlas'
  | 'double_bed'
  | 'front_bed'
  | 'back_bed'
  | 'inlay'
  | 'terry_pile';

export interface GuideBarConfig {
  id: GuideBarId;
  name: string;
  active: boolean;
  color: string;
  yarnType: 'Elastan' | 'Polyester' | 'Naylon' | 'Pamuk' | 'Viskon';
  dtex: number;
  threading: string; // e.g. "Full", "1-in 1-out", "1-in 3-out"
  threadingArray: boolean[]; // exact needle-by-needle state (true = Dolu / In, false = Boş / Out) for 16 needles
  tension: number; // cN
  opacity?: number; // 0.1 to 1.0 (Saydamlık)
  zIndex?: number; // 1 to 6 (Katman sırası, önde/arkada durması)
  lineStyle?: LineStyle; // Çizgi türü
}

export interface SafetyConfig {
  maxSafeShoggingJump: number; // Maximum allowed needle jump per course (default: 2-6 needles)
  maxAllowedNeedleNumber: number; // Maximum needle coordinate (e.g. 18)
  enableClashDetection: boolean; // Detect bar-to-bar collision or cross tension
  maxSafeRpm: number; // Machine speed warning threshold
  autoClampJumps: boolean; // Automatically clamp values exceeding safety
  warnOnEmptyNeedleKnitting: boolean; // Warn if yarn empty
}

export interface PatternWarning {
  id: string;
  courseIndex: number;
  gbId: GuideBarId;
  type: 'excessive_jump' | 'empty_needle' | 'clash' | 'out_of_bounds';
  message: string;
  severity: 'error' | 'warning';
  needle: number;
}

export interface MachineProfile {
  brandModel: string;
  gauge: string; // e.g. "E22", "E28", "E32"
  workingWidthMm: number;
  workingWidthInch: number;
  totalNeedles?: number; // Opsiyonel kesin toplam makine iğnesi (girilmezse En × Fayn ile hesaplanır)
  maxGuideBars: number;
  powerKw: number;
  voltageV: number;
  coursesPerCm: number;
  walesPerCm: number;
  rpm: number;
  efficiency: number; // %
  selvageNeedles?: number; // Kenar / emniyet payı (iğne)
  beamSections?: number; // Levent / seksiyon sayısı (çözgü tel bölümü için)
  deductMovementSpan?: boolean; // Tarak hareket payını etkin iğneden düş
  machineType?: string; // Makine tipi / seri (ör. HKS 3-M, RDPJ 6/2, HDR)
  loadFactorPct?: number; // Ortalama motor yük faktörü (%)
  electricityPriceTryPerKwh?: number; // Elektrik birim fiyatı (TL/kWh)
  shiftsPerDay?: number; // Günlük vardiya sayısı
  shiftHours?: number; // Vardiya süresi (saat)
  wastePctDefault?: number; // Varsayılan fire oranı (%)
}

export interface SavedMachineProfile {
  id: string;
  name: string;
  machine: MachineProfile;
  widthCm: number;
  ownerUid?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PatternRow {
  id: string;
  courseIndex: number;
  stepIndex?: number; // 1, 2, 3, 4
  GB1: number;
  GB2: number;
  GB3: number;
  GB4: number;
  GB5: number;
  GB6: number;
  skips?: Partial<Record<GuideBarId, boolean>>; // true if course step is skipped/missed (atlama ipliği)
  notation?: string; // e.g. "9-10-9-10"
}

export interface RackTensionRow {
  id: string;
  courseCount: string; // "Kurs numarası" (ör. 29, 2)
  values: Partial<Record<GuideBarId, string>>; // Tarak başına rack tansiyon değeri (ör. 17500, 3000)
}

export interface PatternData {
  id: string;
  title: string;
  category: 'Halı & Zemin' | 'Bukle & Havlı' | 'Peluş / Kadife' | 'Rölyef & Jakar' | 'Otomotiv Halısı' | 'File / Ağ' | 'Geometrik' | 'Esnek / Spor' | 'Kadife / 3D' | 'Teknik';
  description: string;
  difficulty: 'Kolay' | 'Orta' | 'İleri';
  createdAt: string;
  rows: PatternRow[];
  guideBars: Record<GuideBarId, GuideBarConfig>;
  machine: MachineProfile;
  safety: SafetyConfig;
  repeatX: number;
  repeatY: number;
  authorId?: string;
  ownerUid?: string;
  ownerEmail?: string;
  version?: number;
  versionNote?: string;
  tags?: string[];
  isFavorite?: boolean;
  thumbnail?: string;
  updatedAt?: string;
  mayDensity?: string;
  rackTensionRows?: RackTensionRow[];
  isRackManualOverride?: boolean;
  rackNote?: string;
  tableExtras?: PatternTableExtrasData;
}

export interface PatternVersionEntry {
  id: string;
  patternId: string;
  version: number;
  note?: string;
  savedAt: string;
  savedByUid: string;
  savedByEmail: string;
  snapshot: PatternData;
}

export interface CustomTableStepSnapshot {
  id: string;
  label?: string;
  values: Record<GuideBarId, number>;
  skippedBars?: Partial<Record<GuideBarId, boolean>>;
}

export interface LockedTableStepSnapshot {
  rowKey: string;
  courseIndex: number;
  sourceCourseIndex?: number;
  stepInCourse: 1 | 2 | 3 | 4;
  globalStepIndex: number;
  values: Record<GuideBarId, number>;
  sourceValues: Record<GuideBarId, number>;
  skippedBars: Partial<Record<GuideBarId, boolean>>;
  isInserted?: boolean;
}

export interface PatternTableSettingsSnapshot {
  barModes: Record<GuideBarId, StitchLoopMode>;
  skipBehaviors: Record<GuideBarId, 'front_skip' | 'back_skip' | 'full_skip'>;
  skipBehavior?: 'front_skip' | 'back_skip' | 'full_skip';
  loopWidth: number;
  descendingStartModes: Record<GuideBarId, 'smooth_chain' | 'low_first' | 'high_first'>;
  descendingStartMode?: 'smooth_chain' | 'low_first' | 'high_first';
}

export interface PatternTableExtrasData {
  isTableManualOverride?: boolean;
  lockedTableRows?: LockedTableStepSnapshot[];
  manualTableOverrides?: Record<string, number>;
  tableSkipOverrides?: Record<string, boolean>;
  deletedStepKeys?: string[];
  insertedStepsAfter?: Record<string, CustomTableStepSnapshot[]>;
  settings?: PatternTableSettingsSnapshot;
}

export type ActiveTab = 'simulation' | 'editor' | 'library' | 'machine' | 'planner' | 'combs' | 'analysis' | 'table' | 'settings' | 'logs' | 'admin';

export type ThemePaletteId =
  | 'standard'
  | 'vscode_dark_plus'
  | 'nord_polar'
  | 'tokyo_night'
  | 'catppuccin_mocha'
  | 'one_dark_soft'
  | 'gruvbox_soft'
  | 'quiet_light';

export type UiScaleMode = 'xs_compact' | 'compact' | 'standard' | 'comfortable' | 'large';

export type PortalView = 'landing' | 'pricing' | 'wiki' | 'login' | 'register' | 'reset';

export type UserRole = 'super_admin' | 'admin' | 'pro' | 'starter' | 'viewer' | 'suspended';

export type PlanTier = 'demo' | 'atolye' | 'pro' | 'kurumsal';

export type AccountStatus = 'active' | 'pending' | 'expired' | 'suspended';

export interface UserPermissions {
  canUse3D: boolean;
  canSavePatterns: boolean;
  canDeletePatterns: boolean;
  canManageMachines: boolean;
  canExport: boolean;
  canViewLogs: boolean;
  canManageUsers: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  company?: string;
  phone?: string;
  photoURL?: string;
  emailVerified: boolean;
  role: UserRole;
  plan: PlanTier;
  status: AccountStatus;
  permissions: UserPermissions;
  createdAt: string;
  updatedAt?: string;
  lastLoginAt?: string;
  activeSessionId?: string;
  expiresAt?: string | null;
  authProvider?: 'google' | 'password';
  notes?: string;
}

export interface AccountInvite {
  id: string;
  email: string;
  displayName?: string;
  company?: string;
  role: UserRole;
  plan: PlanTier;
  durationDays: number;
  permissions: UserPermissions;
  invitedBy: string;
  createdAt: string;
  claimed?: boolean;
  claimedAt?: string;
}

export interface SubscriptionRequest {
  id: string;
  uid?: string;
  email: string;
  fullName: string;
  company?: string;
  phone?: string;
  plan: PlanTier;
  billingCycle: 'monthly' | 'yearly';
  amountTry: number;
  paymentMethod: 'bank_transfer' | 'iyzico';
  referenceNote?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  processedAt?: string;
  processedBy?: string;
  adminNote?: string;
}

export interface PricingTierConfig {
  id: PlanTier;
  name: string;
  audience: string;
  monthlyPriceTry: number;
  yearlyPriceTry: number;
  highlighted?: boolean;
  limits: {
    gpu2D: string;
    threeDViewer: string;
    kinematics3D: string;
    cloudPatterns: string;
    machineProfiles: string;
    exports: string;
    teamSeats: string;
  };
  features: string[];
}

export interface PricingCatalog {
  tiers: PricingTierConfig[];
  bankName: string;
  iban: string;
  accountHolder: string;
  supportEmail: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface DemoSession {
  uid: string;
  email: string;
  clientId: string;
  startedAtMs: number;
  expiresAtMs: number;
  lastSeenAt: string;
  userAgent?: string;
  gpuRenderer?: string;
  convertedUserId?: string;
  serverSignature?: string;
}

export type SimulationEngineMode = 'standard_2d' | 'gpu_2d' | 'fabric_3d' | 'kinematics_3d';

export type SimulationDisplayMode = 'fabric' | 'technical' | 'dual';

export type SaveSyncStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export type Fabric3DRenderStyle = 'realistic' | 'topology' | 'wireframe';
export type StitchVisualStyle =
  | 'realistic_twist'
  | 'loop_topology'
  | 'technical_centerline'
  | 'inlay_focus'
  | 'xray_wireframe';
export type Fabric3DCameraPreset = 'front' | 'back' | 'iso' | 'side' | 'macro';
export type Kinematics3DCameraPreset = 'front' | 'knitting' | 'section' | 'macro' | 'top';
export type CanvasBackdropStyle =
  | 'dots_grid'
  | 'fine_millimeter'
  | 'dots_only'
  | 'needle_columns'
  | 'clean_solid';

export interface SavedGuideBarProfile {
  id: string;
  name: string;
  guideBars: Record<GuideBarId, GuideBarConfig>;
  createdAt: string;
}

export interface SimulationWorkspacePrefs {
  engineMode: SimulationEngineMode;
  displayMode: SimulationDisplayMode;
  repeatX: number;
  repeatY: number;
  playbackSpeed: number;
  visibleBars: Record<GuideBarId, boolean>;
  isolatedBar: GuideBarId | null;
  activeThreadingBar: GuideBarId;
  showPores: boolean;
  showNeedles: boolean;
  showThreadingDots: boolean;
  showStepNumbers: boolean;
  isolateActiveBar: boolean;
  isAutoZoom: boolean;
  showAdvancedTools: boolean;
  showSoftColorPicker: boolean;
  softColors: boolean;
  useWebGpu: boolean;
  zoom: number;
  activeNeedleCount: number;
  manualInCount: number;
  manualOutCount: number;
  binaryStartState: '1' | '0';
  binaryInvert: boolean;
  binaryPatternText: string;
  showPerformanceHud: boolean;
  // Unified Stitch Visual Style & Yarn Quality across all 2D & 3D views
  stitchVisualStyle?: StitchVisualStyle;
  // GPU 2D viewport state
  gpu2dLightBackdrop: boolean;
  gpu2dZoomFactor: number;
  // 3D Fabric viewer state (including Topoloji!)
  fabric3dRenderStyle: Fabric3DRenderStyle;
  yarnThicknessScale: number;
  fabric3dThickness: number;
  fabric3dZDepth: number;
  fabric3dLightAngle: number;
  fabric3dLightBackdrop: boolean;
  fabric3dAutoRotate: boolean;
  fabric3dCameraPreset: Fabric3DCameraPreset;
  fabric3dDockCollapsed: boolean;
  // 3D Kinematics viewer state
  kinematics3dPlaying: boolean;
  kinematics3dCameraPreset: Kinematics3DCameraPreset;
  kinematics3dLightBackdrop: boolean;
  kinematics3dDockCollapsed: boolean;
  // Interactive Editor state
  editorActiveGbId: GuideBarId;
  editorNeedles: number;
  editorIsLivePreviewOpen: boolean;
  editorShowLiveFabricCard: boolean;
  editorSelectedGbForQuick: GuideBarId;
  editorIsAutoZoom: boolean;
  editorZoom: number;
  editorPreviewRepeatX: number;
  editorPreviewRepeatY: number;
  // Shared Canvas Backdrop & Course Playback
  canvasBackdropStyle: CanvasBackdropStyle;
  canvasStepInterval: 1 | 2 | 4 | 8;
  playbackCourseStep?: number | null;
  // Macro Focus (center 12-16 needles x 8-10 courses) vs Full Fabric & 4x ProCAD Loupe
  viewFocusMode?: 'macro' | 'full';
  loupeEnabled?: boolean;
}

export interface MachineWorkspacePrefs {
  subTab: 'machine' | 'planner' | 'bars';
  targetYarnInput: number;
  selectedPlannerGbs: GuideBarId[];
  plannerMode: 'proportional' | 'preserve' | 'alternate' | 'width';
  plannerAdaptMode: 'grouped' | 'trim_ends';
  plannerMaxRepeat: number;
  isMaxRepeatManual: boolean;
  preventCourseOverlap: boolean;
  overlapMargin: 0 | 1 | 2;
  saveMachineName: string;
  savedGuideBarProfiles?: SavedGuideBarProfile[];
}

export interface UserWorkspaceState {
  uid: string;
  activeTab: ActiveTab;
  fabricWidthCm: number;
  activePatternId: string;
  currentPatternSnapshot?: PatternData;
  simulation: SimulationWorkspacePrefs;
  machinePrefs: MachineWorkspacePrefs;
  uiTheme?: ThemePaletteId;
  uiScale?: UiScaleMode;
  highContrastBorders?: boolean;
  deletedPatternIds?: string[];
  updatedAt: string;
}

export interface MailLogRecord {
  id: string;
  to: string;
  subject: string;
  templateType: 'invite' | 'activation' | 'role_update' | 'security_alert' | 'custom';
  sentBy: string;
  sentAt: string;
  gmailMessageId?: string;
  summary?: string;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
  labelIds?: string[];
}

export type SupportTicketStatus = 'open' | 'answered' | 'closed';

export interface SupportTicketReply {
  id: string;
  senderEmail: string;
  senderName: string;
  senderRole: 'super_admin' | 'user';
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  uid?: string;
  name: string;
  email: string;
  company?: string;
  phone?: string;
  subject: string;
  category: 'technical' | 'sales' | 'pattern' | 'account';
  message: string;
  source: 'landing' | 'settings' | 'portal';
  status: SupportTicketStatus;
  createdAt: string;
  updatedAt: string;
  adminReply?: string;
  repliedBy?: string;
  repliedAt?: string;
  replies?: SupportTicketReply[];
}

export interface SiteBrandingSeoConfig {
  brandName: string;
  logoUrl: string;
  faviconUrl: string;
  seoTitle: string;
  seoDescription: string;
  googleVerification: string;
  yandexVerification: string;
  bingVerification: string;
  updatedAt: string;
  updatedBy?: string;
}
