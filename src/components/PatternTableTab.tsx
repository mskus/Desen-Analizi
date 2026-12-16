import React, { useState, useMemo, useEffect, useRef } from 'react';
import { PatternData, GuideBarId, RackTensionRow, PatternTableExtrasData } from '../types';
import {
  Table2,
  Download,
  Copy,
  Check,
  Layers,
  Info,
  RotateCcw,
  Undo2,
  Plus,
  MinusCircle,
  Trash2,
  Gauge,
  SlidersHorizontal,
  Sparkles,
  Lock,
  ArrowDownUp,
  Edit3,
  StickyNote,
  ChevronDown,
  ChevronUp,
  Filter,
  CheckSquare,
  Square,
  BookOpen,
  Code2,
  X,
  Repeat,
  Zap,
} from 'lucide-react';
import { CadWorkspaceLayout } from './ui/StudioPrimitives';
import {
  ALL_GB_IDS,
  ALL_DOUBLE_MODES,
  DEFAULT_HRD6_MODES,
  DEFAULT_DESCENDING_MODES,
  DEFAULT_SKIP_BEHAVIORS,
  StitchLoopMode,
  SkipBehaviorMode,
  DescendingStartMode,
  ComputedStepRow,
  CustomTableStepRow,
  TableCalcSettings,
  computeGuideBarFourStepSeries,
  extractPatternTableExtrasData,
  buildFinalFourStepRows,
  resolvePatternTableSettings,
  saveTableSettings,
  loadPatternTableExtras,
  savePatternTableExtras,
  generateAutoRackTensionRows,
  computePatternDifficulty,
} from '../utils/patternTableCalc';
import { calculateGuideBarMetrics } from '../utils/fabricCalculator';

export type { StitchLoopMode, SkipBehaviorMode };
export type TableNotationMode = '4_step' | '2_step';

interface PatternTableTabProps {
  pattern: PatternData;
  fabricWidthCm?: number;
  userEmail?: string;
  notationMode?: TableNotationMode;
  onChangeNotationMode?: (mode: TableNotationMode) => void;
  stitchGuideOpen?: boolean;
  onChangeStitchGuideOpen?: (open: boolean) => void;
  onUpdateTableExtras?: (
    mayDensity: string,
    rackTensionRows: RackTensionRow[],
    isRackManualOverride: boolean,
    rackNote?: string,
    tableExtras?: PatternTableExtrasData
  ) => void;
}

type StitchGuideCategory = 'Temel Örme' | 'Çözgülü Örgü' | 'Çift Plaka & Özel';

interface StitchModeMeta {
  label: string;
  shortCode: string;
  category: StitchGuideCategory;
  formula: string;
  formula2Step: string;
  example4Step: string;
  example2Step: string;
  description: string;
  detailedMechanics: string;
  usageArea: string;
  badgeClass: string;
}

const ALL_STITCH_LOOP_MODES: StitchLoopMode[] = [
  'closed_lap',
  'open_lap',
  'pillar',
  'tricot',
  'cord',
  'atlas',
  'double_bed',
  'front_bed',
  'back_bed',
  'inlay',
  'terry_pile',
];

const MODE_LABELS: Record<StitchLoopMode, StitchModeMeta> = {
  closed_lap: {
    label: 'Kapalı İlmek',
    shortCode: 'KP',
    category: 'Temel Örme',
    formula: "N · N+w · N'+w · N'",
    formula2Step: '1-0 / 1-2 (Zıt Yön)',
    example4Step: '0-1-2-1 · 2-1-0-1',
    example2Step: '1-0, 1-2',
    description: 'Overlap ve Underlap zıt yönlü (çapraz bacaklı kapalı boyun)',
    detailedMechanics:
      'İğne önü yatırma (Overlap: N→N+w) ile iğne arkası dönüş/geçiş (Underlap: N+w→N\') zıt yönde gerçekleşir. İplik bacakları ilmek boğazında birbirini çaprazlar, kilitli ve yüksek boyutsal kararlılığa sahip sıkı bir ilmek başı oluşturur.',
    usageArea: 'Zemin kilitleme, boyutsal stabilite gerektiren triko ve raşel dokular',
    badgeClass: 'bg-sky-950/80 text-sky-200 border-sky-700/70',
  },
  open_lap: {
    label: 'Açık İlmek',
    shortCode: 'AÇ',
    category: 'Temel Örme',
    formula: "N · N+w · N' · N'+w",
    formula2Step: '0-1 / 0-1 (Aynı Yön)',
    example4Step: '0-1-0-1 · 0-1-0-1',
    example2Step: '1-1, 1-1',
    description: 'Overlap ve Underlap aynı yönlü (paralel açık bacak)',
    detailedMechanics:
      'İğne önü yatırma ve iğne arkası geçiş aynı yanal yönde hareket eder. İlmek bacakları çaprazlanmadan paralel açık kalır; kumaşa yüksek esneklik, yumuşak tuşe ve pürüzsüz yüzey kazandırır.',
    usageArea: 'Elastik dantel, tül, ince astar ve yüksek esnemeli spor kumaşlar',
    badgeClass: 'bg-teal-950/80 text-teal-200 border-teal-700/70',
  },
  pillar: {
    label: 'Zincir (Pillar)',
    shortCode: 'ZN',
    category: 'Temel Örme',
    formula: 'N · N+w · N+w · N',
    formula2Step: '1-0 / 1-0 (Dikey Zincir)',
    example4Step: '0-1-1-0 · 0-1-1-0',
    example2Step: '1-0, 1-0',
    description: 'Tek iğne ekseninde yanal kaymasız dikey zincir kolonu',
    detailedMechanics:
      'İplik her kursta yalnızca kendi iğnesi etrafında (N↔N+w) dönerek komşu çubuğa geçmez. Boyuna yönde sıfıra yakın uzama ve çok yüksek çekme mukavemeti sağlar; komşu atkı/dolgu ipliklerini dikey sütunda bağlar.',
    usageArea: 'Teknik tekstil, ağ/file kenar kilidi, atkılı zemin taşıyıcı sütun',
    badgeClass: 'bg-indigo-950/80 text-indigo-200 border-indigo-700/70',
  },
  tricot: {
    label: 'Triko (1×1)',
    shortCode: 'TR',
    category: 'Çözgülü Örgü',
    formula: 'N · N+1 · N+2 · N+1',
    formula2Step: '1-0 / 1-2 (1 İğne Zikzak)',
    example4Step: '0-1-2-1 · 2-1-0-1',
    example2Step: '1-0, 1-2',
    description: '1 iğne atlamalı standart çözgülü triko zikzak örgüsü',
    detailedMechanics:
      'İki komşu iğne arasında simetrik kapalı zikzak hareketi kurar. Tek tarakta dahi bağımsız kumaş oluşturabilir; çift taraklı yapılarda karşı yönlü yatırmayla kıvrılmayı sıfırlar.',
    usageArea: 'Klasik triko astar, gömleklik, zemin sabitleme ve hafif rölyef tabanı',
    badgeClass: 'bg-emerald-950/80 text-emerald-200 border-emerald-700/70',
  },
  cord: {
    label: 'Kord (2×1)',
    shortCode: 'KR',
    category: 'Çözgülü Örgü',
    formula: 'N · N+1 · N+3 · N+2',
    formula2Step: '1-0 / 2-3 (2 İğne Yatırım)',
    example4Step: '0-1-3-2 · 3-2-0-1',
    example2Step: '1-0, 2-3',
    description: '2 iğne atlamalı geniş yatırımlı kord stabilizasyon örgüsü',
    detailedMechanics:
      'Underlap adımında 2 iğne aralığı atlayarak arka yüzde belirgin çapraz iplik yüzdürmeleri üretir. Enine esnemeyi ciddi ölçüde sınırlar, gramaj ve mekanik rijitliği yükseltir.',
    usageArea: 'Otomotiv döşemelik, halı taşıyıcı taban, yüksek gramajlı koruyucu katman',
    badgeClass: 'bg-cyan-950/80 text-cyan-200 border-cyan-700/70',
  },
  atlas: {
    label: 'Atlas (Merdiven)',
    shortCode: 'AT',
    category: 'Çözgülü Örgü',
    formula: 'Açık İlerleme · Kapalı Dönüş',
    formula2Step: '0-1 / 1-2 / 2-3 / 3-2',
    example4Step: '0-1-1-2 · 2-3-3-2',
    example2Step: '1-1, 2-2, 3-2, 2-1',
    description: 'Çok kurslu kademeli ilerleme ve dönüş tepesinde kapalı kilit',
    detailedMechanics:
      'Birden fazla kurs boyunca aynı yönde açık ilmeklerle kademeli ilerler, dönüş tepe/vadi noktasında iğne deliği oluşumunu engellemek için tek kurs kapalı ilmekle geri döner.',
    usageArea: 'Simetrik merdiven efektli yüzeyler, pürüzsüz giyimlik ve desenli şeritler',
    badgeClass: 'bg-violet-950/80 text-violet-200 border-violet-700/70',
  },
  double_bed: {
    label: 'Çift Ray İlmek',
    shortCode: 'ÇR',
    category: 'Çift Plaka & Özel',
    formula: 'N · N+w · N · N+w',
    formula2Step: '1-1 / 1-1 (Çift Plaka)',
    example4Step: '3-4-3-4 · 3-4-3-4',
    example2Step: '4-4, 4-4',
    description: 'Ön ve arka iğne yatağında çift plaka ilmek oluşumu',
    detailedMechanics:
      'Hem ön plaka hem arka plaka iğnelerinde ilmek başı oluşturarak iki katmanı birbirine kenetler. Spacer, çift yüzlü halı ve HRD6-EL kilit katmanlarında temel bağlama hareketidir.',
    usageArea: 'Çift plaka raşel (HRD6-EL), spacer ve çift yüzlü teknik kumaşlar',
    badgeClass: 'bg-[#293241] text-[#E0FBFC] border-[#3D5A80]',
  },
  front_bed: {
    label: 'Ön Ray İlmek',
    shortCode: 'ÖR',
    category: 'Çift Plaka & Özel',
    formula: 'N · N+w · N+w · N+w',
    formula2Step: '1-1 (Ön Plaka)',
    example4Step: '3-4-4-4 · 3-4-4-4',
    example2Step: '4-4, 4-4',
    description: 'Yalnızca ön iğne yatağında ilmek, arka yatakta bekleme',
    detailedMechanics:
      'İğne arkası (Step 3–4) aşamalarında iplik aynı iğne ekseninde kalarak yalnızca ön yüzey iğnelerinde ilmek oluşturur. Ön yüz desen ve pelüş tabanı oluşturmada kullanılır.',
    usageArea: 'Çift plaka makinelerde ön yüz yüzeyi ve efekt tarakları',
    badgeClass: 'bg-blue-950/80 text-blue-200 border-blue-700/70',
  },
  back_bed: {
    label: 'Arka Ray İlmek',
    shortCode: 'AR',
    category: 'Çift Plaka & Özel',
    formula: 'N · N · N · N+w',
    formula2Step: '0-1 (Arka Plaka)',
    example4Step: '3-3-3-4 · 3-3-3-4',
    example2Step: '3-4, 3-4',
    description: 'Yalnızca arka iğne yatağında ilmek, ön yatakta geçiş',
    detailedMechanics:
      'Ön plaka adımlarında sabit kalıp yalnızca arka plaka dönüşünde +w ilmek atar. Arka yüzey taban kilitleme ve çift plaka dengesi sağlamak için tercih edilir.',
    usageArea: 'Çift plaka arka yüz tabanı ve taşıyıcı denge tarağı',
    badgeClass: 'bg-slate-800/90 text-slate-200 border-slate-600/70',
  },
  inlay: {
    label: 'Atkı / Sabit (Inlay)',
    shortCode: 'TK',
    category: 'Çift Plaka & Özel',
    formula: 'N · N · N · N',
    formula2Step: '0-0 / 3-3 (İlmeksiz Atkı)',
    example4Step: '0-0-0-0 · 3-3-3-3',
    example2Step: '0-0, 3-3',
    description: 'İlmek başı oluşturmadan düz atkı / dolgu yatırması',
    detailedMechanics:
      'Overlap yapmadan iğne arkasından yalnızca yatay dolgu/atkı konumuna kayar. Zincir veya triko tarağının ilmekleri arasında sıkıştırılarak enine dayanım, dolgunluk ve rölyef kabartısı verir.',
    usageArea: 'Rölyef dolgu, kalın halı atkısı, jakar desen efekt ve teknik takviye',
    badgeClass: 'bg-amber-950/80 text-amber-200 border-amber-700/70',
  },
  terry_pile: {
    label: 'Havlu / Bukle',
    shortCode: 'HV',
    category: 'Çift Plaka & Özel',
    formula: "N · N+w · N+3w · N'",
    formula2Step: '1-0 / 4-0 (Yüksek Hav)',
    example4Step: '0-1-4-0 · 0-1-4-0',
    example2Step: '1-0, 4-0',
    description: 'Yüzeyde hav halkası oluşturacak yüksek salınımlı bukle adımı',
    detailedMechanics:
      'Step 3 aşamasında platin/hav pimi üzerinden yüksek genlikli yatırma (N+3w ve üzeri) yaparak kumaş yüzeyinde hacimli bukle halkaları oluşturur. Atlama (ATLA) aktifken hav yüksekliği dinamik değişir.',
    usageArea: 'Havlu, bukle yüzeyli otomotiv/ev tekstili ve yüksek havlı rölyef halı',
    badgeClass: 'bg-rose-950/80 text-rose-200 border-rose-700/70',
  },
};

const STEP_PHASE_META: Record<
  1 | 2 | 3 | 4,
  { code: string; label: string; badgeClass: string }
> = {
  1: {
    code: 'ÖN',
    label: 'Adım 1 · İğne Önü Başlangıç',
    badgeClass: 'bg-sky-950/80 text-sky-300 border-sky-700/60',
  },
  2: {
    code: 'OV',
    label: 'Adım 2 · Overlap (İğne Önü Yatırma)',
    badgeClass: 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60',
  },
  3: {
    code: 'AR',
    label: 'Adım 3 · İğne Arkası Dönüş',
    badgeClass: 'bg-indigo-950/80 text-indigo-300 border-indigo-700/60',
  },
  4: {
    code: 'UN',
    label: 'Adım 4 · Underlap (İğne Arkası Geçiş)',
    badgeClass: 'bg-amber-950/75 text-amber-300 border-amber-700/60',
  },
};

const STITCH_PATH_BY_MODE: Record<StitchLoopMode, string> = {
  closed_lap:
    'M 8 21 C 11 16, 17 13, 18 8 C 18.5 4.2, 16.5 2.5, 14 2.5 C 11.5 2.5, 9.5 4.2, 10 8 C 11 13, 17 16, 20 21',
  open_lap:
    'M 7 21 C 8.5 14, 9.5 11, 9.5 7.5 C 9.5 4, 11.5 2.5, 14 2.5 C 16.5 2.5, 18.5 4, 18.5 7.5 C 18.5 11, 19.5 14, 21 21',
  pillar:
    'M 11 10 C 10 6, 11.2 3, 14 3 C 16.8 3, 18 6, 17 10 C 16 13, 12 13, 11 16 C 10 19, 11.5 21.5, 14 21.5 C 16.5 21.5, 18 19, 17 16',
  tricot:
    'M 6 20 C 5.5 16, 10.5 16, 10 20 L 18 7 C 17.5 3.2, 22.5 3.2, 22 7 L 10 18',
  cord: 'M 4 19 C 3.5 15.5, 7 15.5, 6.5 19 L 21.5 6 C 21 2.8, 24.5 2.8, 24 6 L 6.5 19',
  atlas: 'M 5 21 L 12 15 L 21 9 C 23.5 7.5, 23.5 4.5, 20.5 4.5 L 12 9 L 6 14',
  double_bed:
    'M 6 9 C 6 3.5, 11.5 3.5, 11.5 9 L 16.5 15 C 16.5 20.5, 22 20.5, 22 15',
  front_bed: 'M 8 15 L 10 8 C 10.5 3.2, 17.5 3.2, 18 8 L 20 15',
  back_bed: 'M 8 9 L 10 16 C 10.5 20.8, 17.5 20.8, 18 16 L 20 9',
  inlay: 'M 3 12 L 25 12',
  terry_pile: 'M 4 19 L 9 19 C 9.5 10, 10.5 3, 14 3 C 17.5 3, 18.5 10, 19 19 L 24 19',
};

const StitchModeSvgIcon: React.FC<{
  mode: StitchLoopMode;
  color?: string;
  className?: string;
  animate?: boolean;
}> = ({ mode, color = '#98C1D9', className = 'w-7 h-6', animate = false }) => {
  const stroke = color;
  const muted = '#4F617B';
  const pathD = STITCH_PATH_BY_MODE[mode];
  const needleClass = animate ? 'wk-needle-beat' : '';

  return (
    <svg viewBox="0 0 28 24" fill="none" className={className} aria-hidden="true">
      {mode === 'closed_lap' && <circle cx="14" cy="6" r="1.4" fill={muted} className={needleClass} />}
      {mode === 'open_lap' && <circle cx="14" cy="6.5" r="1.4" fill={muted} className={needleClass} />}
      {mode === 'pillar' && (
        <line x1="14" y1="2" x2="14" y2="22" stroke={muted} strokeWidth="1" strokeDasharray="2 2" />
      )}
      {mode === 'tricot' && (
        <>
          <circle cx="8" cy="6" r="1.2" fill={muted} className={needleClass} />
          <circle cx="20" cy="6" r="1.2" fill={muted} className={needleClass} />
          <circle cx="8" cy="18" r="1.2" fill={muted} className={needleClass} />
          <circle cx="20" cy="18" r="1.2" fill={muted} className={needleClass} />
        </>
      )}
      {mode === 'cord' && (
        <>
          <circle cx="5" cy="12" r="1.1" fill={muted} className={needleClass} />
          <circle cx="14" cy="12" r="1.1" fill={muted} className={needleClass} />
          <circle cx="23" cy="12" r="1.1" fill={muted} className={needleClass} />
        </>
      )}
      {mode === 'atlas' && (
        <>
          <circle cx="6" cy="19" r="1.1" fill={muted} className={needleClass} />
          <circle cx="14" cy="12" r="1.1" fill={muted} className={needleClass} />
          <circle cx="22" cy="5" r="1.1" fill={muted} className={needleClass} />
        </>
      )}
      {mode === 'double_bed' && (
        <>
          <line x1="3" y1="6" x2="25" y2="6" stroke={muted} strokeWidth="1.2" strokeDasharray="2 2" />
          <line x1="3" y1="18" x2="25" y2="18" stroke={muted} strokeWidth="1.2" strokeDasharray="2 2" />
        </>
      )}
      {mode === 'front_bed' && (
        <>
          <line x1="3" y1="6" x2="25" y2="6" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="3" y1="18" x2="25" y2="18" stroke={muted} strokeWidth="1" strokeDasharray="2 2" />
        </>
      )}
      {mode === 'back_bed' && (
        <>
          <line x1="3" y1="6" x2="25" y2="6" stroke={muted} strokeWidth="1" strokeDasharray="2 2" />
          <line x1="3" y1="18" x2="25" y2="18" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.2" />
        </>
      )}
      {mode === 'inlay' && (
        <>
          <circle cx="7" cy="9" r="1.3" fill={muted} className={needleClass} />
          <circle cx="14" cy="15" r="1.3" fill={muted} className={needleClass} />
          <circle cx="21" cy="9" r="1.3" fill={muted} className={needleClass} />
        </>
      )}
      {mode === 'terry_pile' && (
        <line x1="3" y1="19" x2="25" y2="19" stroke={muted} strokeWidth="1.2" strokeDasharray="2 2" />
      )}

      {/* Base yarn silhouette */}
      <path
        d={pathD}
        stroke={stroke}
        strokeOpacity={animate ? 0.35 : 1}
        strokeWidth={mode === 'inlay' ? '2.2' : '2'}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Live animated yarn flow tracer when animate=true */}
      {animate && (
        <path
          d={pathD}
          pathLength={16}
          stroke="#E0FBFC"
          strokeWidth={mode === 'inlay' ? '2.4' : '2.1'}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="wk-stitch-tracer"
        />
      )}
    </svg>
  );
};

const DESC_MODE_LABELS: Record<DescendingStartMode, string> = {
  smooth_chain: 'Zincir Geçiş (±1)',
  low_first: 'Düşüş: Düşükten',
  high_first: 'Düşüş: Yüksekten',
};

const getNextDescendingMode = (mode: DescendingStartMode): DescendingStartMode => {
  if (mode === 'low_first') return 'smooth_chain';
  if (mode === 'smooth_chain') return 'high_first';
  return 'low_first';
};

const SKIP_SHORT_LABELS: Record<SkipBehaviorMode, string> = {
  front_skip: 'Atlama: Ön (a·a·a·b)',
  back_skip: 'Atlama: Arka (a·b·b·b)',
  full_skip: 'Atlama: Tam (N·N·N·N)',
};

const getNextSkipBehavior = (mode: SkipBehaviorMode): SkipBehaviorMode => {
  if (mode === 'front_skip') return 'back_skip';
  if (mode === 'back_skip') return 'full_skip';
  return 'front_skip';
};

export const PatternTableTab: React.FC<PatternTableTabProps> = ({
  pattern,
  fabricWidthCm = 410,
  userEmail,
  notationMode: controlledNotationMode,
  onChangeNotationMode,
  stitchGuideOpen: controlledStitchGuideOpen,
  onChangeStitchGuideOpen,
  onUpdateTableExtras,
}) => {
  const [internalNotationMode, setInternalNotationMode] = useState<TableNotationMode>('4_step');
  const notationMode = controlledNotationMode ?? internalNotationMode;
  const setNotationMode = (next: TableNotationMode) => {
    setInternalNotationMode(next);
    onChangeNotationMode?.(next);
  };

  const [internalStitchGuideOpen, setInternalStitchGuideOpen] = useState<boolean>(false);
  const isStitchGuideOpen = controlledStitchGuideOpen ?? internalStitchGuideOpen;
  const setStitchGuideOpen = (open: boolean) => {
    setInternalStitchGuideOpen(open);
    onChangeStitchGuideOpen?.(open);
  };

  const initialSettings = useMemo(() => resolvePatternTableSettings(pattern), [pattern.id]);
  const [barModes, setBarModes] = useState<Record<GuideBarId, StitchLoopMode>>(initialSettings.barModes);
  const [skipBehaviors, setSkipBehaviors] = useState<Record<GuideBarId, SkipBehaviorMode>>(
    initialSettings.skipBehaviors
  );
  const [loopWidth, setLoopWidth] = useState<number>(initialSettings.loopWidth);
  const [descendingStartModes, setDescendingStartModes] = useState<
    Record<GuideBarId, DescendingStartMode>
  >(initialSettings.descendingStartModes);
  const [selectedDescendingTarget, setSelectedDescendingTarget] = useState<'ALL' | GuideBarId>('ALL');
  const [showAllBars, setShowAllBars] = useState<boolean>(false);
  const [selectedCourse, setSelectedCourse] = useState<number | null>(1);
  const [selectedStepKey, setSelectedStepKey] = useState<string | null>('1-1');
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  // Stitch Guide Modal & 2'li / 4'lü Code Writer State
  const [guideCategory, setGuideCategory] = useState<'Tümü' | StitchGuideCategory>('Tümü');
  const [guideApplyBar, setGuideApplyBar] = useState<GuideBarId | 'ALL'>('GB1');
  const [codeWriterOpen, setCodeWriterOpen] = useState<boolean>(true);
  const [codeWriterBar, setCodeWriterBar] = useState<GuideBarId>('GB1');
  const [codeWriterType, setCodeWriterType] = useState<TableNotationMode>('2_step');
  const [codeWriterInput, setCodeWriterInput] = useState<string>('1-0, 1-2');
  const [codeWriterRepeat, setCodeWriterRepeat] = useState<boolean>(true);

  // Manual Kumaş Sıklığı (May), Rack Tansiyon Tablosu, Not & Table-only 4-Step Edits
  const initialExtras = useMemo(() => loadPatternTableExtras(pattern), [pattern.id]);
  const [mayDensity, setMayDensity] = useState<string>(initialExtras.mayDensity);
  const [rackTensionRows, setRackTensionRows] = useState<RackTensionRow[]>(
    initialExtras.rackTensionRows
  );
  const [isRackManualOverride, setIsRackManualOverride] = useState<boolean>(
    initialExtras.isRackManualOverride
  );
  const [rackNote, setRackNote] = useState<string>(initialExtras.rackNote || '');
  const [isTableManualOverride, setIsTableManualOverride] = useState<boolean>(
    Boolean(initialExtras.isTableManualOverride)
  );
  const [lockedTableRows, setLockedTableRows] = useState<ComputedStepRow[]>(
    initialExtras.lockedTableRows || []
  );
  const [manualTableOverrides, setManualTableOverrides] = useState<Record<string, number>>(
    initialExtras.manualTableOverrides || {}
  );
  const [tableSkipOverrides, setTableSkipOverrides] = useState<Record<string, boolean>>(
    initialExtras.tableSkipOverrides || {}
  );
  const [deletedStepKeys, setDeletedStepKeys] = useState<string[]>(
    initialExtras.deletedStepKeys || []
  );
  const [insertedStepsAfter, setInsertedStepsAfter] = useState<Record<string, CustomTableStepRow[]>>(
    initialExtras.insertedStepsAfter || {}
  );
  const [editingCell, setEditingCell] = useState<{ key: string; text: string } | null>(null);

  type TableUndoSnapshot = {
    isTableManualOverride: boolean;
    lockedTableRows: ComputedStepRow[];
    manualTableOverrides: Record<string, number>;
    tableSkipOverrides: Record<string, boolean>;
    deletedStepKeys: string[];
    insertedStepsAfter: Record<string, CustomTableStepRow[]>;
    selectedStepKey: string | null;
    selectedCourse: number | null;
  };

  const [showStitchConfig, setShowStitchConfig] = useState<boolean>(false);
  const [rowFilter, setRowFilter] = useState<'all' | 'skips' | 'manual'>('all');
  const [focusBarFilter, setFocusBarFilter] = useState<'ALL' | GuideBarId>('ALL');
  const [courseSearch, setCourseSearch] = useState<string>('');
  const [selectedStepKeys, setSelectedStepKeys] = useState<Set<string>>(() => new Set());
  const [batchTargetBar, setBatchTargetBar] = useState<GuideBarId>('GB1');
  const [batchAssignValue, setBatchAssignValue] = useState<string>('');
  const [undoStack, setUndoStack] = useState<TableUndoSnapshot[]>([]);
  const preEditSnapshotRef = useRef<TableUndoSnapshot | null>(null);
  const lastLoadedPatternIdRef = useRef<string>(pattern.id);

  // Reload when pattern changes
  useEffect(() => {
    if (lastLoadedPatternIdRef.current !== pattern.id) {
      lastLoadedPatternIdRef.current = pattern.id;
      const next = loadPatternTableExtras(pattern);
      const nextSettings = resolvePatternTableSettings(pattern);
      setBarModes(nextSettings.barModes);
      setSkipBehaviors(nextSettings.skipBehaviors);
      setLoopWidth(nextSettings.loopWidth);
      setDescendingStartModes(nextSettings.descendingStartModes);
      setMayDensity(next.mayDensity);
      setRackTensionRows(next.rackTensionRows);
      setIsRackManualOverride(next.isRackManualOverride);
      setRackNote(next.rackNote || '');
      setIsTableManualOverride(Boolean(next.isTableManualOverride));
      setLockedTableRows(next.lockedTableRows || []);
      setManualTableOverrides(next.manualTableOverrides || {});
      setTableSkipOverrides(next.tableSkipOverrides || {});
      setDeletedStepKeys(next.deletedStepKeys || []);
      setInsertedStepsAfter(next.insertedStepsAfter || {});
      setSelectedCourse(1);
      setSelectedStepKey('1-1');
      setSelectedStepKeys(new Set());
      setEditingCell(null);
      preEditSnapshotRef.current = null;
      setUndoStack([]);
    }
  }, [pattern]);

  // Sync external loopWidth updates triggered from header quick controls
  useEffect(() => {
    const extWidth = pattern.tableExtras?.settings?.loopWidth;
    if (typeof extWidth === 'number' && (extWidth === 1 || extWidth === 2) && extWidth !== loopWidth) {
      setLoopWidth(extWidth);
    }
  }, [pattern.tableExtras?.settings?.loopWidth, loopWidth]);

  // If NOT manually overridden, automatically keep Rack Tension Table synced to pattern skips
  useEffect(() => {
    if (!isRackManualOverride) {
      const autoRows = generateAutoRackTensionRows(pattern.rows, pattern.guideBars);
      setRackTensionRows(autoRows);
    }
  }, [pattern.rows, pattern.guideBars, isRackManualOverride]);

  useEffect(() => {
    saveTableSettings({
      barModes,
      skipBehaviors,
      skipBehavior: skipBehaviors.GB1,
      loopWidth,
      descendingStartModes,
    });
  }, [barModes, skipBehaviors, loopWidth, descendingStartModes]);

  const persistExtras = (patch?: {
    mayDensity?: string;
    rackTensionRows?: RackTensionRow[];
    isRackManualOverride?: boolean;
    rackNote?: string;
    isTableManualOverride?: boolean;
    lockedTableRows?: ComputedStepRow[];
    manualTableOverrides?: Record<string, number>;
    tableSkipOverrides?: Record<string, boolean>;
    deletedStepKeys?: string[];
    insertedStepsAfter?: Record<string, CustomTableStepRow[]>;
    settings?: TableCalcSettings;
  }) => {
    const nextMay = patch?.mayDensity ?? mayDensity;
    const nextRackRows = patch?.rackTensionRows ?? rackTensionRows;
    const nextManualOverride = patch?.isRackManualOverride ?? isRackManualOverride;
    const nextRackNote = patch?.rackNote ?? rackNote;
    const nextIsTableManual = patch?.isTableManualOverride ?? isTableManualOverride;
    const nextLockedRows = patch?.lockedTableRows ?? lockedTableRows;
    const nextTableOverrides = patch?.manualTableOverrides ?? manualTableOverrides;
    const nextTableSkips = patch?.tableSkipOverrides ?? tableSkipOverrides;
    const nextDeletedKeys = patch?.deletedStepKeys ?? deletedStepKeys;
    const nextInsertedMap = patch?.insertedStepsAfter ?? insertedStepsAfter;
    const nextSettings: TableCalcSettings = patch?.settings ?? {
      barModes,
      skipBehaviors,
      skipBehavior: skipBehaviors.GB1,
      loopWidth,
      descendingStartModes,
      descendingStartMode: descendingStartModes.GB1,
    };

    const fullExtras = {
      mayDensity: nextMay,
      rackTensionRows: nextRackRows,
      isRackManualOverride: nextManualOverride,
      rackNote: nextRackNote,
      isTableManualOverride: nextIsTableManual,
      lockedTableRows: nextLockedRows,
      manualTableOverrides: nextTableOverrides,
      tableSkipOverrides: nextTableSkips,
      deletedStepKeys: nextDeletedKeys,
      insertedStepsAfter: nextInsertedMap,
      settings: nextSettings,
    };

    saveTableSettings(nextSettings);
    savePatternTableExtras(pattern.id, fullExtras);
    onUpdateTableExtras?.(
      nextMay,
      nextRackRows,
      nextManualOverride,
      nextRackNote,
      extractPatternTableExtrasData(fullExtras)
    );
  };

  const applySettingsUpdate = (patch: Partial<TableCalcSettings>) => {
    const nextBarModes = patch.barModes ?? barModes;
    const nextSkipBehaviors = patch.skipBehaviors ?? skipBehaviors;
    const nextLoopWidth = patch.loopWidth ?? loopWidth;
    const nextDescendingModes = patch.descendingStartModes ?? descendingStartModes;
    const nextSettings: TableCalcSettings = {
      barModes: nextBarModes,
      skipBehaviors: nextSkipBehaviors,
      skipBehavior: nextSkipBehaviors.GB1,
      loopWidth: nextLoopWidth,
      descendingStartModes: nextDescendingModes,
      descendingStartMode: nextDescendingModes.GB1,
    };
    if (patch.barModes) setBarModes(nextBarModes);
    if (patch.skipBehaviors) setSkipBehaviors(nextSkipBehaviors);
    if (patch.loopWidth !== undefined) setLoopWidth(nextLoopWidth);
    if (patch.descendingStartModes) setDescendingStartModes(nextDescendingModes);
    persistExtras({ settings: nextSettings });
  };

  const handleMayChange = (val: string) => {
    setMayDensity(val);
    persistExtras({ mayDensity: val });
  };

  const handleRackNoteChange = (val: string) => {
    setRackNote(val);
    persistExtras({ rackNote: val });
  };

  const handleRackCourseChange = (rowIdx: number, val: string) => {
    const next = rackTensionRows.map((r, idx) =>
      idx === rowIdx ? { ...r, courseCount: val } : r
    );
    setRackTensionRows(next);
    setIsRackManualOverride(true);
    persistExtras({ rackTensionRows: next, isRackManualOverride: true });
  };

  const handleRackBarValueChange = (rowIdx: number, gbId: GuideBarId, val: string) => {
    const next = rackTensionRows.map((r, idx) =>
      idx === rowIdx
        ? {
            ...r,
            values: {
              ...r.values,
              [gbId]: val,
            },
          }
        : r
    );
    setRackTensionRows(next);
    setIsRackManualOverride(true);
    persistExtras({ rackTensionRows: next, isRackManualOverride: true });
  };

  const handleAddRackRow = () => {
    const defaultValues: Partial<Record<GuideBarId, string>> = {};
    ALL_GB_IDS.forEach((gbId) => {
      defaultValues[gbId] = '17500';
    });
    const next = [
      ...rackTensionRows,
      {
        id: `rack-row-${Date.now()}-${rackTensionRows.length}`,
        courseCount: '',
        values: defaultValues,
      },
    ];
    setRackTensionRows(next);
    setIsRackManualOverride(true);
    persistExtras({ rackTensionRows: next, isRackManualOverride: true });
  };

  const handleDeleteRackRow = (rowIdx: number) => {
    const next =
      rackTensionRows.length <= 1
        ? [
            {
              id: `rack-row-${Date.now()}-0`,
              courseCount: '',
              values: {},
            },
          ]
        : rackTensionRows.filter((_, idx) => idx !== rowIdx);
    setRackTensionRows(next);
    setIsRackManualOverride(true);
    persistExtras({ rackTensionRows: next, isRackManualOverride: true });
  };

  const handleRecalculateRackFromSkips = () => {
    const autoRows = generateAutoRackTensionRows(pattern.rows, pattern.guideBars);
    setRackTensionRows(autoRows);
    setIsRackManualOverride(false);
    persistExtras({ rackTensionRows: autoRows, isRackManualOverride: false });
  };

  const rows = pattern.rows || [];

  const activeGbIds = useMemo(
    () => ALL_GB_IDS.filter((id) => pattern.guideBars[id]?.active),
    [pattern.guideBars]
  );

  // Maksimum Tel Sayısı & Desen Zorluğu
  const maxTelCount = useMemo(() => {
    let total = 0;
    activeGbIds.forEach((id) => {
      const gb = pattern.guideBars[id];
      if (gb) {
        const calc = calculateGuideBarMetrics(
          id,
          gb,
          rows,
          pattern.machine,
          pattern.safety,
          fabricWidthCm
        );
        total += calc.requiredYarnCount;
      }
    });
    return total;
  }, [activeGbIds, pattern.guideBars, rows, pattern.machine, pattern.safety, fabricWidthCm]);

  const difficultyInfo = useMemo(
    () => computePatternDifficulty(rows, activeGbIds, pattern.machine?.rpm || 600),
    [rows, activeGbIds, pattern.machine?.rpm]
  );

  const totalSkipCount = useMemo(() => {
    let cnt = 0;
    rows.forEach((r) => {
      if (r.skips) {
        ALL_GB_IDS.forEach((id) => {
          if (r.skips?.[id]) cnt++;
        });
      }
    });
    return cnt;
  }, [rows]);

  const displayBars = useMemo(() => {
    if (showAllBars) return ALL_GB_IDS;
    return activeGbIds.length > 0 ? activeGbIds : ALL_GB_IDS;
  }, [showAllBars, activeGbIds]);

  // Expand every course row into 4 machine step rows + apply table-only edits
  // When `isTableManualOverride` is active, returns locked manual rows verbatim without auto-recalculation.
  // NEVER mutates pattern.rows or pattern.guideBars!
  const finalExpandedRows = useMemo<ComputedStepRow[]>(() => {
    return buildFinalFourStepRows(
      rows,
      { barModes, loopWidth, skipBehaviors, descendingStartModes },
      {
        isTableManualOverride,
        lockedTableRows,
        manualTableOverrides,
        tableSkipOverrides,
        deletedStepKeys,
        insertedStepsAfter,
      }
    );
  }, [
    rows,
    barModes,
    loopWidth,
    skipBehaviors,
    descendingStartModes,
    isTableManualOverride,
    lockedTableRows,
    manualTableOverrides,
    tableSkipOverrides,
    deletedStepKeys,
    insertedStepsAfter,
  ]);

  const filteredExpandedRows = useMemo<ComputedStepRow[]>(() => {
    const q = courseSearch.trim();
    let rangeMin: number | null = null;
    let rangeMax: number | null = null;
    if (q !== '') {
      const rangeMatch = q.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (rangeMatch) {
        const a = parseInt(rangeMatch[1], 10);
        const b = parseInt(rangeMatch[2], 10);
        rangeMin = Math.min(a, b);
        rangeMax = Math.max(a, b);
      } else if (/^\d+$/.test(q)) {
        const n = parseInt(q, 10);
        rangeMin = n;
        rangeMax = n;
      }
    }

    const barsToInspect = focusBarFilter !== 'ALL' ? [focusBarFilter] : displayBars;

    return finalExpandedRows.filter((item) => {
      if (rangeMin !== null && rangeMax !== null) {
        if (item.courseIndex < rangeMin || item.courseIndex > rangeMax) return false;
      }
      if (rowFilter === 'skips') {
        const hasSkip = barsToInspect.some((gbId) => Boolean(item.skippedBars?.[gbId]));
        if (!hasSkip) return false;
      } else if (rowFilter === 'manual') {
        const hasManual = barsToInspect.some((gbId) => {
          const cellKey = `${item.rowKey}-${gbId}`;
          const legacyKey = `${item.sourceCourseIndex ?? item.courseIndex}-${item.stepInCourse}-${gbId}`;
          return (
            typeof manualTableOverrides[cellKey] === 'number' ||
            (!item.isInserted && typeof manualTableOverrides[legacyKey] === 'number')
          );
        });
        if (!hasManual) return false;
      }
      return true;
    });
  }, [finalExpandedRows, courseSearch, rowFilter, focusBarFilter, displayBars, manualTableOverrides]);

  const activeSelectedRow = useMemo(() => {
    if (finalExpandedRows.length === 0) return null;
    if (selectedStepKey) {
      const exact = finalExpandedRows.find((r) => r.rowKey === selectedStepKey);
      if (exact) return exact;
    }
    if (selectedCourse !== null) {
      const byCourse = finalExpandedRows.find((r) => r.courseIndex === selectedCourse);
      if (byCourse) return byCourse;
    }
    return finalExpandedRows[0];
  }, [finalExpandedRows, selectedStepKey, selectedCourse]);

  const insertedStepsCount = useMemo(
    () =>
      Object.values(insertedStepsAfter).reduce(
        (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
        0
      ),
    [insertedStepsAfter]
  );

  const tableEditCount =
    Object.keys(manualTableOverrides).length +
    Object.keys(tableSkipOverrides).length +
    deletedStepKeys.length +
    insertedStepsCount;

  const displayCourseCount =
    finalExpandedRows.length > 0 ? Math.ceil(finalExpandedRows.length / 4) : rows.length;

  const cloneComputedRows = (list: ComputedStepRow[]): ComputedStepRow[] =>
    list.map((r) => ({
      ...r,
      values: { ...r.values },
      sourceValues: { ...r.sourceValues },
      skippedBars: { ...(r.skippedBars || {}) },
    }));

  const captureSnapshot = (): TableUndoSnapshot => ({
    isTableManualOverride,
    lockedTableRows: cloneComputedRows(lockedTableRows),
    manualTableOverrides: { ...manualTableOverrides },
    tableSkipOverrides: { ...tableSkipOverrides },
    deletedStepKeys: [...deletedStepKeys],
    insertedStepsAfter: Object.fromEntries(
      Object.entries(insertedStepsAfter).map(([k, list]) => [
        k,
        list.map((c) => ({
          ...c,
          values: { ...c.values },
          skippedBars: { ...(c.skippedBars || {}) },
        })),
      ])
    ),
    selectedStepKey,
    selectedCourse,
  });

  const pushUndoSnapshot = (snap?: TableUndoSnapshot) => {
    const targetSnap = snap ?? captureSnapshot();
    setUndoStack((prev) => [...prev.slice(-49), targetSnap]);
  };

  const applySnapshot = (snap: TableUndoSnapshot) => {
    setIsTableManualOverride(snap.isTableManualOverride);
    setLockedTableRows(snap.lockedTableRows);
    setManualTableOverrides(snap.manualTableOverrides);
    setTableSkipOverrides(snap.tableSkipOverrides);
    setDeletedStepKeys(snap.deletedStepKeys);
    setInsertedStepsAfter(snap.insertedStepsAfter);
    setSelectedStepKey(snap.selectedStepKey);
    setSelectedCourse(snap.selectedCourse);
    setEditingCell(null);
    persistExtras({
      isTableManualOverride: snap.isTableManualOverride,
      lockedTableRows: snap.lockedTableRows,
      manualTableOverrides: snap.manualTableOverrides,
      tableSkipOverrides: snap.tableSkipOverrides,
      deletedStepKeys: snap.deletedStepKeys,
      insertedStepsAfter: snap.insertedStepsAfter,
    });
  };

  const handleUndoTableEdit = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    applySnapshot(prev);
  };

  const handleLiveTableCellChange = (rowKey: string, cellKey: string, gbId: GuideBarId, raw: string) => {
    if (!(raw === '' || raw === '-' || /^-?\d+$/.test(raw))) return;
    setEditingCell({ key: cellKey, text: raw });

    const trimmed = raw.trim();
    if (/^-?\d+$/.test(trimmed)) {
      const parsed = parseInt(trimmed, 10);
      const baseList =
        isTableManualOverride && lockedTableRows.length > 0
          ? lockedTableRows
          : finalExpandedRows;
      const nextLockedRows = baseList.map((row) =>
        row.rowKey === rowKey
          ? {
              ...row,
              values: { ...row.values, [gbId]: parsed },
              sourceValues: { ...row.sourceValues },
              skippedBars: { ...(row.skippedBars || {}) },
            }
          : {
              ...row,
              values: { ...row.values },
              sourceValues: { ...row.sourceValues },
              skippedBars: { ...(row.skippedBars || {}) },
            }
      );
      const nextOverrides = {
        ...manualTableOverrides,
        [cellKey]: parsed,
      };
      setIsTableManualOverride(true);
      setLockedTableRows(nextLockedRows);
      setManualTableOverrides(nextOverrides);
      persistExtras({
        isTableManualOverride: true,
        lockedTableRows: nextLockedRows,
        manualTableOverrides: nextOverrides,
      });
    }
  };

  const handleInsertExtraCourse = () => {
    pushUndoSnapshot();
    const tStamp = Date.now();
    const rand = Math.random().toString(36).slice(2, 5);
    const baseValues: Record<GuideBarId, number> = activeSelectedRow
      ? { ...activeSelectedRow.values }
      : finalExpandedRows.length > 0
      ? { ...finalExpandedRows[finalExpandedRows.length - 1].values }
      : { GB1: 0, GB2: 0, GB3: 0, GB4: 0, GB5: 0, GB6: 0 };
    const baseSkips = activeSelectedRow ? { ...activeSelectedRow.skippedBars } : {};

    if (isTableManualOverride && lockedTableRows.length > 0) {
      const currentRows = cloneComputedRows(finalExpandedRows);
      let insertAt = currentRows.length;
      if (activeSelectedRow) {
        const lastCourseRowIdx = currentRows.reduce(
          (acc, r, idx) => (r.courseIndex === activeSelectedRow.courseIndex ? idx : acc),
          -1
        );
        if (lastCourseRowIdx >= 0) insertAt = lastCourseRowIdx + 1;
      }
      const refCourse = activeSelectedRow
        ? activeSelectedRow.courseIndex + 1
        : Math.ceil(currentRows.length / 4) + 1;

      const newLockedSteps: ComputedStepRow[] = ([1, 2, 3, 4] as const).map((stepNum, sIdx) => ({
        rowKey: `ins-c${stepNum}-${tStamp}-${rand}`,
        courseIndex: refCourse,
        sourceCourseIndex: refCourse,
        stepInCourse: stepNum,
        globalStepIndex: insertAt + sIdx + 1,
        values: { ...baseValues },
        sourceValues: { ...baseValues },
        skippedBars: { ...baseSkips },
        isInserted: true,
      }));

      const nextLocked = [
        ...currentRows.slice(0, insertAt),
        ...newLockedSteps,
        ...currentRows.slice(insertAt),
      ].map((item, idx) => ({
        ...item,
        courseIndex: Math.floor(idx / 4) + 1,
        stepInCourse: ((idx % 4) + 1) as 1 | 2 | 3 | 4,
        globalStepIndex: idx + 1,
      }));

      setLockedTableRows(nextLocked);
      setSelectedStepKey(newLockedSteps[0].rowKey);
      if (activeSelectedRow) setSelectedCourse(activeSelectedRow.courseIndex + 1);
      persistExtras({ isTableManualOverride: true, lockedTableRows: nextLocked });
      return;
    }

    let anchorKey = '__START__';
    if (activeSelectedRow) {
      const rowsInCourse = finalExpandedRows.filter(
        (r) => r.courseIndex === activeSelectedRow.courseIndex
      );
      const courseEndRow = rowsInCourse[rowsInCourse.length - 1] || activeSelectedRow;
      anchorKey = courseEndRow.rowKey;
    } else if (finalExpandedRows.length > 0) {
      anchorKey = finalExpandedRows[finalExpandedRows.length - 1].rowKey;
    }

    const courseSteps: CustomTableStepRow[] = [
      {
        id: `ins-c1-${tStamp}-${rand}`,
        values: { ...baseValues },
        skippedBars: { ...baseSkips },
      },
      {
        id: `ins-c2-${tStamp}-${rand}`,
        values: { ...baseValues },
        skippedBars: { ...baseSkips },
      },
      {
        id: `ins-c3-${tStamp}-${rand}`,
        values: { ...baseValues },
        skippedBars: { ...baseSkips },
      },
      {
        id: `ins-c4-${tStamp}-${rand}`,
        values: { ...baseValues },
        skippedBars: { ...baseSkips },
      },
    ];

    const existingList = insertedStepsAfter[anchorKey] || [];
    const nextInserted: Record<string, CustomTableStepRow[]> = {
      ...insertedStepsAfter,
      [anchorKey]: [...courseSteps, ...existingList],
    };
    setInsertedStepsAfter(nextInserted);
    setSelectedStepKey(courseSteps[0].id);
    if (activeSelectedRow) setSelectedCourse(activeSelectedRow.courseIndex + 1);
    persistExtras({ insertedStepsAfter: nextInserted });
  };

  const handleDeleteSelectedStep = () => {
    if (!activeSelectedRow) return;
    pushUndoSnapshot();
    const targetKey = activeSelectedRow.rowKey;
    const curIdx = finalExpandedRows.findIndex((r) => r.rowKey === targetKey);
    const nextNeighbor =
      curIdx >= 0
        ? finalExpandedRows[curIdx + 1] || finalExpandedRows[curIdx - 1] || null
        : null;

    if (isTableManualOverride && lockedTableRows.length > 0) {
      const nextLocked = cloneComputedRows(finalExpandedRows)
        .filter((r) => r.rowKey !== targetKey)
        .map((item, idx) => ({
          ...item,
          courseIndex: Math.floor(idx / 4) + 1,
          stepInCourse: ((idx % 4) + 1) as 1 | 2 | 3 | 4,
          globalStepIndex: idx + 1,
        }));
      const nextOverrides = { ...manualTableOverrides };
      ALL_GB_IDS.forEach((gb) => {
        delete nextOverrides[`${targetKey}-${gb}`];
      });
      setLockedTableRows(nextLocked);
      setManualTableOverrides(nextOverrides);
      if (nextNeighbor) {
        setSelectedStepKey(nextNeighbor.rowKey);
        setSelectedCourse(nextNeighbor.courseIndex);
      } else {
        setSelectedStepKey(null);
      }
      persistExtras({
        isTableManualOverride: true,
        lockedTableRows: nextLocked,
        manualTableOverrides: nextOverrides,
      });
      return;
    }

    if (activeSelectedRow.isInserted) {
      const nextInserted: Record<string, CustomTableStepRow[]> = {};
      let foundAnchor: string | null = null;
      let insertIndex = -1;

      Object.entries(insertedStepsAfter).forEach(([anchor, list]) => {
        if (!Array.isArray(list)) return;
        const idx = list.findIndex((c) => c.id === targetKey);
        if (idx !== -1) {
          foundAnchor = anchor;
          insertIndex = idx;
          const filtered = list.filter((c) => c.id !== targetKey);
          if (filtered.length > 0) nextInserted[anchor] = filtered;
        } else if (list.length > 0) {
          nextInserted[anchor] = [...list];
        }
      });

      // Re-parent any steps anchored after the removed custom step so nothing is orphaned
      const orphaned = nextInserted[targetKey];
      if (orphaned && orphaned.length > 0 && foundAnchor) {
        delete nextInserted[targetKey];
        const parentList = nextInserted[foundAnchor] || [];
        const safeIdx = Math.min(Math.max(0, insertIndex), parentList.length);
        nextInserted[foundAnchor] = [
          ...parentList.slice(0, safeIdx),
          ...orphaned,
          ...parentList.slice(safeIdx),
        ];
      }

      const nextOverrides = { ...manualTableOverrides };
      ALL_GB_IDS.forEach((gb) => {
        delete nextOverrides[`${targetKey}-${gb}`];
      });

      setInsertedStepsAfter(nextInserted);
      setManualTableOverrides(nextOverrides);
      if (nextNeighbor) {
        setSelectedStepKey(nextNeighbor.rowKey);
        setSelectedCourse(nextNeighbor.courseIndex);
      } else {
        setSelectedStepKey(null);
      }
      persistExtras({
        insertedStepsAfter: nextInserted,
        manualTableOverrides: nextOverrides,
      });
    } else {
      const nextDeleted = deletedStepKeys.includes(targetKey)
        ? deletedStepKeys
        : [...deletedStepKeys, targetKey];
      setDeletedStepKeys(nextDeleted);
      if (nextNeighbor) {
        setSelectedStepKey(nextNeighbor.rowKey);
        setSelectedCourse(nextNeighbor.courseIndex);
      } else {
        setSelectedStepKey(null);
      }
      persistExtras({ deletedStepKeys: nextDeleted });
    }
  };

  const handleToggleTableSkip = (gbId: GuideBarId) => {
    if (!activeSelectedRow) return;
    pushUndoSnapshot();

    if (isTableManualOverride && lockedTableRows.length > 0) {
      const targetCourseIdx = activeSelectedRow.courseIndex;
      const curSkip = Boolean(activeSelectedRow.skippedBars[gbId]);
      const nextSkip = !curSkip;

      // Build course-level series across all courses in finalExpandedRows so cyclic transitions apply accurately
      const courseOrder: number[] = [];
      const courseVals: number[] = [];
      const courseSkips: boolean[] = [];
      finalExpandedRows.forEach((row) => {
        if (!courseOrder.includes(row.courseIndex)) {
          courseOrder.push(row.courseIndex);
          courseVals.push(row.sourceValues?.[gbId] ?? row.values[gbId] ?? 0);
          courseSkips.push(
            row.courseIndex === targetCourseIdx ? nextSkip : Boolean(row.skippedBars?.[gbId])
          );
        }
      });

      const computedSeries = computeGuideBarFourStepSeries(
        courseVals,
        courseSkips,
        barModes[gbId],
        loopWidth,
        skipBehaviors[gbId],
        descendingStartModes[gbId]
      );
      const targetSeriesIdx = courseOrder.indexOf(targetCourseIdx);
      const newSteps =
        targetSeriesIdx >= 0 && computedSeries[targetSeriesIdx]
          ? computedSeries[targetSeriesIdx]
          : ([0, 0, 0, 0] as [number, number, number, number]);

      const nextLocked = cloneComputedRows(finalExpandedRows).map((row) => {
        if (row.courseIndex !== targetCourseIdx) return row;
        return {
          ...row,
          values: {
            ...row.values,
            [gbId]: newSteps[row.stepInCourse - 1] ?? row.values[gbId],
          },
          skippedBars: {
            ...(row.skippedBars || {}),
            [gbId]: nextSkip,
          },
        };
      });

      setLockedTableRows(nextLocked);
      persistExtras({ isTableManualOverride: true, lockedTableRows: nextLocked });
      return;
    }

    if (activeSelectedRow.isInserted) {
      const targetId = activeSelectedRow.rowKey;
      const nextInserted: Record<string, CustomTableStepRow[]> = {};
      Object.entries(insertedStepsAfter).forEach(([anchor, list]) => {
        nextInserted[anchor] = list.map((c) => {
          if (c.id !== targetId) return c;
          const curSkip = Boolean(c.skippedBars?.[gbId]);
          return {
            ...c,
            skippedBars: {
              ...(c.skippedBars || {}),
              [gbId]: !curSkip,
            },
          };
        });
      });
      setInsertedStepsAfter(nextInserted);
      persistExtras({ insertedStepsAfter: nextInserted });
      return;
    }

    const sourceCourseIdx = activeSelectedRow.sourceCourseIndex ?? activeSelectedRow.courseIndex;
    const skipKey = `${sourceCourseIdx}-${gbId}`;
    const sourceRow = rows.find((r, idx) => (r.courseIndex || idx + 1) === sourceCourseIdx);
    const baseSkip = Boolean(sourceRow?.skips?.[gbId]);
    const currentEffectiveSkip =
      skipKey in tableSkipOverrides ? Boolean(tableSkipOverrides[skipKey]) : baseSkip;
    const nextVal = !currentEffectiveSkip;

    const nextSkips = { ...tableSkipOverrides };
    if (nextVal === baseSkip) {
      delete nextSkips[skipKey];
    } else {
      nextSkips[skipKey] = nextVal;
    }
    setTableSkipOverrides(nextSkips);
    persistExtras({ tableSkipOverrides: nextSkips });
  };

  const handleResetManualTableOverrides = () => {
    if (isTableManualOverride || tableEditCount > 0) pushUndoSnapshot();
    setIsTableManualOverride(false);
    setLockedTableRows([]);
    setManualTableOverrides({});
    setTableSkipOverrides({});
    setDeletedStepKeys([]);
    setInsertedStepsAfter({});
    setEditingCell(null);
    preEditSnapshotRef.current = null;
    persistExtras({
      isTableManualOverride: false,
      lockedTableRows: [],
      manualTableOverrides: {},
      tableSkipOverrides: {},
      deletedStepKeys: [],
      insertedStepsAfter: {},
    });
  };

  const effectiveBatchBar: GuideBarId =
    focusBarFilter !== 'ALL'
      ? focusBarFilter
      : displayBars.includes(batchTargetBar)
      ? batchTargetBar
      : displayBars[0] || 'GB1';

  const toggleStepSelection = (rowKey: string) => {
    setSelectedStepKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    const filteredKeys = filteredExpandedRows.map((r) => r.rowKey);
    const allSelected =
      filteredKeys.length > 0 && filteredKeys.every((k) => selectedStepKeys.has(k));
    if (allSelected) {
      setSelectedStepKeys(new Set());
    } else {
      setSelectedStepKeys(new Set(filteredKeys));
    }
  };

  const applyBatchValueEdit = (mode: 'offset' | 'assign', numVal: number) => {
    if (selectedStepKeys.size === 0) return;
    pushUndoSnapshot();
    const gbId = effectiveBatchBar;
    const baseList =
      isTableManualOverride && lockedTableRows.length > 0
        ? lockedTableRows
        : finalExpandedRows;
    const nextOverrides = { ...manualTableOverrides };
    const nextLockedRows = baseList.map((row) => {
      if (!selectedStepKeys.has(row.rowKey)) {
        return {
          ...row,
          values: { ...row.values },
          sourceValues: { ...row.sourceValues },
          skippedBars: { ...(row.skippedBars || {}) },
        };
      }
      const nextVal =
        mode === 'assign'
          ? numVal
          : Math.max(0, (row.values[gbId] ?? 0) + numVal);
      nextOverrides[`${row.rowKey}-${gbId}`] = nextVal;
      return {
        ...row,
        values: { ...row.values, [gbId]: nextVal },
        sourceValues: { ...row.sourceValues },
        skippedBars: { ...(row.skippedBars || {}) },
      };
    });

    setIsTableManualOverride(true);
    setLockedTableRows(nextLockedRows);
    setManualTableOverrides(nextOverrides);
    persistExtras({
      isTableManualOverride: true,
      lockedTableRows: nextLockedRows,
      manualTableOverrides: nextOverrides,
    });
  };

  const applyBatchSkip = (nextSkip: boolean) => {
    if (selectedStepKeys.size === 0) return;
    pushUndoSnapshot();
    const gbId = effectiveBatchBar;

    if (isTableManualOverride && lockedTableRows.length > 0) {
      const targetCourseSet = new Set<number>();
      finalExpandedRows.forEach((r) => {
        if (selectedStepKeys.has(r.rowKey)) targetCourseSet.add(r.courseIndex);
      });
      const nextLocked = cloneComputedRows(finalExpandedRows).map((row) => {
        if (!targetCourseSet.has(row.courseIndex)) return row;
        return {
          ...row,
          skippedBars: {
            ...(row.skippedBars || {}),
            [gbId]: nextSkip,
          },
        };
      });
      setLockedTableRows(nextLocked);
      persistExtras({ isTableManualOverride: true, lockedTableRows: nextLocked });
      return;
    }

    const nextInserted = { ...insertedStepsAfter };
    const nextSkips = { ...tableSkipOverrides };
    finalExpandedRows.forEach((row) => {
      if (!selectedStepKeys.has(row.rowKey)) return;
      if (row.isInserted) {
        Object.entries(nextInserted).forEach(([anchor, list]) => {
          nextInserted[anchor] = list.map((c) =>
            c.id === row.rowKey
              ? { ...c, skippedBars: { ...(c.skippedBars || {}), [gbId]: nextSkip } }
              : c
          );
        });
      } else {
        const srcCourseIdx = row.sourceCourseIndex ?? row.courseIndex;
        const skipKey = `${srcCourseIdx}-${gbId}`;
        const sourceRow = rows.find((r, idx) => (r.courseIndex || idx + 1) === srcCourseIdx);
        const baseSkip = Boolean(sourceRow?.skips?.[gbId]);
        if (nextSkip === baseSkip) {
          delete nextSkips[skipKey];
        } else {
          nextSkips[skipKey] = nextSkip;
        }
      }
    });
    setInsertedStepsAfter(nextInserted);
    setTableSkipOverrides(nextSkips);
    persistExtras({ insertedStepsAfter: nextInserted, tableSkipOverrides: nextSkips });
  };

  const handleExportCsv = () => {
    const exportRows = filteredExpandedRows.length > 0 ? filteredExpandedRows : finalExpandedRows;
    const metaLines = [`# Hesap: ${userEmail || '-'}`, `# Desen: ${pattern.title}`];
    const header = ['Kurs', 'Adim', ...displayBars].join(',');
    const lines = exportRows.map((item) => {
      const courseLabel = item.stepInCourse === 1 ? String(item.courseIndex) : '';
      const stepLabel = String(item.stepInCourse);
      return [
        courseLabel,
        stepLabel,
        ...displayBars.map((gb) => String(item.values[gb])),
      ].join(',');
    });
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      encodeURIComponent([...metaLines, header, ...lines].join('\r\n'));
    const link = document.createElement('a');
    link.setAttribute('href', csvContent);
    link.setAttribute(
      'download',
      `${pattern.title.toLowerCase().replace(/\s+/g, '_')}_4adim_desen_tablosu.csv`
    );
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCopyTable = async () => {
    const header = ['Kurs', ...displayBars].join('\t');
    const lines = finalExpandedRows.map((item) => {
      const courseLabel = item.stepInCourse === 1 ? String(item.courseIndex) : '';
      return [courseLabel, ...displayBars.map((gb) => String(item.values[gb]))].join('\t');
    });
    try {
      await navigator.clipboard.writeText([header, ...lines].join('\n'));
      setCopyStatus('4 adımlı tablo panoya kopyalandı (Excel’e yapıştırabilirsiniz).');
      setTimeout(() => setCopyStatus(null), 2600);
    } catch {
      setCopyStatus('Kopyalama desteklenmiyor.');
      setTimeout(() => setCopyStatus(null), 2000);
    }
  };

  const selectedCourseSource = useMemo(() => {
    const cIdx =
      activeSelectedRow?.sourceCourseIndex ?? activeSelectedRow?.courseIndex ?? selectedCourse;
    if (cIdx === null) return null;
    return rows.find((r, idx) => (r.courseIndex || idx + 1) === cIdx) || null;
  }, [rows, selectedCourse, activeSelectedRow]);

  const targetBarsForControls =
    selectedDescendingTarget === 'ALL' ? displayBars : [selectedDescendingTarget];
  const firstSkipForControls = skipBehaviors[targetBarsForControls[0]];
  const allSameSkipForControls = targetBarsForControls.every(
    (id) => skipBehaviors[id] === firstSkipForControls
  );
  const firstDescModeForControls = descendingStartModes[targetBarsForControls[0]];
  const allSameDescModeForControls = targetBarsForControls.every(
    (id) => descendingStartModes[id] === firstDescModeForControls
  );
  const nextDescModeForControls: DescendingStartMode = allSameDescModeForControls
    ? getNextDescendingMode(firstDescModeForControls)
    : 'smooth_chain';
  const targetControlLabel =
    selectedDescendingTarget === 'ALL' ? 'Tümü' : selectedDescendingTarget;
  const descModeLabel = allSameDescModeForControls
    ? DESC_MODE_LABELS[firstDescModeForControls]
    : 'Düşüş: Karma';

  const perBarDetailedStats = useMemo(() => {
    const map: Record<
      GuideBarId,
      {
        minNeedle: number;
        maxNeedle: number;
        needleSpan: number;
        maxJump: number;
        activeCourses: number;
        skipCourses: number;
        firstCourseSteps: number[];
        wireCount: number;
        threading: string;
        yarnType: string;
        dtex: number;
      }
    > = {} as Record<GuideBarId, any>;

    ALL_GB_IDS.forEach((gbId) => {
      const gb = pattern.guideBars[gbId];
      let minNeedle = Number.POSITIVE_INFINITY;
      let maxNeedle = Number.NEGATIVE_INFINITY;
      let maxJump = 0;
      let activeCourses = 0;
      let skipCourses = 0;

      for (let i = 0; i < rows.length; i++) {
        const val = rows[i]?.[gbId] ?? 0;
        const isSkip = Boolean(rows[i]?.skips?.[gbId]);
        if (isSkip) skipCourses += 1;
        else activeCourses += 1;
        if (val < minNeedle) minNeedle = val;
        if (val > maxNeedle) maxNeedle = val;
        if (i > 0) {
          const prev = rows[i - 1]?.[gbId] ?? 0;
          const jump = Math.abs(val - prev);
          if (jump > maxJump) maxJump = jump;
        }
      }
      if (rows.length > 1) {
        const wrapJump = Math.abs((rows[0]?.[gbId] ?? 0) - (rows[rows.length - 1]?.[gbId] ?? 0));
        if (wrapJump > maxJump) maxJump = wrapJump;
      }
      if (!Number.isFinite(minNeedle)) minNeedle = 0;
      if (!Number.isFinite(maxNeedle)) maxNeedle = 0;

      const firstCourseSteps = finalExpandedRows
        .filter((r) => r.courseIndex === 1)
        .slice(0, 4)
        .map((r) => r.values[gbId] ?? 0);

      const metrics = gb
        ? calculateGuideBarMetrics(
            gbId,
            gb,
            rows,
            pattern.machine,
            pattern.safety,
            fabricWidthCm
          )
        : null;

      map[gbId] = {
        minNeedle,
        maxNeedle,
        needleSpan: Math.max(0, maxNeedle - minNeedle),
        maxJump,
        activeCourses,
        skipCourses,
        firstCourseSteps,
        wireCount: metrics?.requiredYarnCount ?? 0,
        threading: gb?.threading || '1 dolu 1 boş',
        yarnType: gb?.yarnType || 'Polyester',
        dtex: gb?.dtex || 75,
      };
    });

    return map;
  }, [pattern.guideBars, pattern.machine, pattern.safety, fabricWidthCm, rows, finalExpandedRows]);

  const visibleExpandedRows = useMemo<ComputedStepRow[]>(() => {
    if (notationMode === '2_step') {
      // In 2-step notation view, show Step 2 (OV - Overlap) and Step 4 (UN - Underlap) for every course
      return filteredExpandedRows.filter(
        (item) => item.stepInCourse === 2 || item.stepInCourse === 4
      );
    }
    return filteredExpandedRows;
  }, [filteredExpandedRows, notationMode]);

  // Parse 2'li (pairs: [OV, UN]) or 4'lü (quads: [ÖN, OV, AR, UN]) sequences for the selected Guide Bar
  const parsedCodeSequence = useMemo<{
    courses: Array<[number, number, number, number]>;
    error: string | null;
  }>(() => {
    const rawTokens = codeWriterInput
      .trim()
      .split(/[\s,;\/|–]+/)
      .filter(Boolean);
    if (rawTokens.length === 0) {
      return { courses: [], error: null };
    }
    const nums: number[] = [];
    for (const tok of rawTokens) {
      if (!/^-?\d+$/.test(tok)) {
        return { courses: [], error: `Geçersiz değer: "${tok}". Yalnızca tam sayı ve ayraç (- , / boşluk) kullanın.` };
      }
      nums.push(parseInt(tok, 10));
    }

    if (codeWriterType === '4_step') {
      if (nums.length % 4 !== 0) {
        return {
          courses: [],
          error: `4'lü format için kurs başına 4 sayı gerekir (şu an ${nums.length} sayı girildi).`,
        };
      }
      const courses: Array<[number, number, number, number]> = [];
      for (let i = 0; i < nums.length; i += 4) {
        courses.push([nums[i], nums[i + 1], nums[i + 2], nums[i + 3]]);
      }
      return { courses, error: null };
    }

    // 2_step: pairs of [OV, UN] per course
    if (nums.length % 2 !== 0) {
      return {
        courses: [],
        error: `2'li format için kurs başına 2 sayı (OV-UN) gerekir (şu an ${nums.length} sayı girildi).`,
      };
    }
    const pairCount = nums.length / 2;
    const isOpenMode = barModes[codeWriterBar] === 'open_lap';
    const courses: Array<[number, number, number, number]> = [];
    for (let c = 0; c < pairCount; c++) {
      const ov = nums[c * 2];
      const un = nums[c * 2 + 1];
      const prevUn = nums[((c - 1 + pairCount) % pairCount) * 2 + 1];
      const s1 = isOpenMode ? ov : prevUn;
      const s2 = ov;
      const s3 = ov;
      const s4 = un;
      courses.push([s1, s2, s3, s4]);
    }
    return { courses, error: null };
  }, [codeWriterInput, codeWriterType, barModes, codeWriterBar]);

  const handleLoadBarToCodeWriter = (gbId: GuideBarId, targetType: TableNotationMode) => {
    setCodeWriterBar(gbId);
    setCodeWriterType(targetType);
    const totalCourses = Math.max(1, displayCourseCount);
    const segments: string[] = [];
    for (let c = 1; c <= totalCourses; c++) {
      const courseRows = finalExpandedRows.filter((r) => r.courseIndex === c);
      if (courseRows.length >= 4) {
        if (targetType === '2_step') {
          segments.push(`${courseRows[1].values[gbId]}-${courseRows[3].values[gbId]}`);
        } else {
          segments.push(
            `${courseRows[0].values[gbId]}-${courseRows[1].values[gbId]}-${courseRows[2].values[gbId]}-${courseRows[3].values[gbId]}`
          );
        }
      }
    }
    setCodeWriterInput(segments.join(', '));
    setCodeWriterOpen(true);
  };

  const handleApplyCodeWriter = () => {
    if (parsedCodeSequence.error || parsedCodeSequence.courses.length === 0) return;
    pushUndoSnapshot();
    const gbId = displayBars.includes(codeWriterBar) ? codeWriterBar : displayBars[0] || 'GB1';
    const baseList =
      isTableManualOverride && lockedTableRows.length > 0
        ? cloneComputedRows(lockedTableRows)
        : cloneComputedRows(finalExpandedRows);

    const nextOverrides = { ...manualTableOverrides };
    const seq = parsedCodeSequence.courses;

    const nextLockedRows = baseList.map((row) => {
      const courseZeroIdx = Math.max(0, row.courseIndex - 1);
      const stepIdx = row.stepInCourse - 1;
      const shouldApply = codeWriterRepeat || courseZeroIdx < seq.length;
      if (!shouldApply) return row;

      const tuple = seq[courseZeroIdx % seq.length];
      const val = tuple[stepIdx] ?? row.values[gbId];
      nextOverrides[`${row.rowKey}-${gbId}`] = val;
      return {
        ...row,
        values: { ...row.values, [gbId]: val },
        sourceValues: { ...row.sourceValues },
        skippedBars: { ...(row.skippedBars || {}) },
      };
    });

    setIsTableManualOverride(true);
    setLockedTableRows(nextLockedRows);
    setManualTableOverrides(nextOverrides);
    persistExtras({
      isTableManualOverride: true,
      lockedTableRows: nextLockedRows,
      manualTableOverrides: nextOverrides,
    });
    setCopyStatus(
      `${gbId} tarağına ${seq.length} kursluk ${
        codeWriterType === '2_step' ? "2'li (OV/UN)" : "4'lü (ÖN·OV·AR·UN)"
      } ilmek yapısı uygulandı.`
    );
    setTimeout(() => setCopyStatus(null), 2800);
  };

  const handleApplyStitchModeFromGuide = (mode: StitchLoopMode) => {
    const updated = { ...barModes };
    if (guideApplyBar === 'ALL') {
      ALL_GB_IDS.forEach((id) => {
        updated[id] = mode;
      });
    } else {
      updated[guideApplyBar] = mode;
    }
    applySettingsUpdate({ barModes: updated });
    setCopyStatus(
      `${guideApplyBar === 'ALL' ? 'Tüm taraklar' : guideApplyBar} için "${
        MODE_LABELS[mode].label
      }" yapısı aktif edildi.`
    );
    setTimeout(() => setCopyStatus(null), 2600);
  };

  return (
    <CadWorkspaceLayout
      title="Desen Tablosu"
      subtitle="2'li / 4'lü zincir & rack tansiyon"
      meta={`${displayCourseCount}K · ${finalExpandedRows.length} Adım · Maks ${maxTelCount.toLocaleString('tr-TR')} Tel`}
      sidebar={null}
    >
      <div className="space-y-3.5 font-sans">
        {/* Streamlined Top Workspace Summary & Quick Controls Strip */}
        <section className="bg-[#1D2432] border border-[#324056] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <Table2 className="w-4 h-4 text-[#98C1D9] shrink-0" />
              <span className="font-bold text-[#F1F5F9]">Desen Tablosu</span>
            </div>
            <span className="text-[#4F617B]">·</span>
            <span className="font-mono text-[#E0FBFC] font-semibold tabular-nums">
              {displayCourseCount}K ({notationMode === '2_step' ? `${displayCourseCount * 2} Adım · 2'li` : `${finalExpandedRows.length} Adım · 4'lü`})
            </span>
            <span className="text-[#4F617B] hidden sm:inline">·</span>
            <span className="font-mono text-[#C8D5E5] tabular-nums hidden sm:inline">
              Maks {maxTelCount.toLocaleString('tr-TR')} Tel
            </span>
            <span className="text-[#4F617B] hidden md:inline">·</span>
            <span className="font-mono text-[#98C1D9] hidden md:inline">
              {difficultyInfo.shortLabel}
            </span>
            {totalSkipCount > 0 && (
              <>
                <span className="text-[#4F617B] hidden lg:inline">·</span>
                <span className="font-mono text-amber-300 tabular-nums hidden lg:inline">
                  {totalSkipCount} ATLA
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* 2'li / 4'lü Table View Toggle */}
            <div className="inline-flex items-center bg-[#151B26] border border-[#324056] rounded-lg p-0.5">
              {(
                [
                  { id: '2_step', label: "2'li (OV/UN)" },
                  { id: '4_step', label: "4'lü (ÖN·OV·AR·UN)" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNotationMode(opt.id)}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                    notationMode === opt.id
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#8EA2BA] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowAllBars((prev) => !prev)}
              className="h-8 px-2.5 bg-[#151B26] hover:bg-[#293241] text-[#E2ECF5] border border-[#324056] rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#98C1D9]" />
              <span>{showAllBars ? 'Tüm Taraklar' : 'Aktif Taraklar'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCodeWriterOpen((prev) => !prev)}
              className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer ${
                codeWriterOpen
                  ? 'bg-[#3D5A80]/35 text-[#E0FBFC] border-[#98C1D9]/55'
                  : 'bg-[#151B26] hover:bg-[#293241] text-[#C8D5E5] border-[#324056]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5 text-[#98C1D9]" />
              <span>Kod Yaz</span>
            </button>

            <button
              type="button"
              onClick={() => setShowStitchConfig((prev) => !prev)}
              className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer ${
                showStitchConfig
                  ? 'bg-[#3D5A80]/35 text-[#E0FBFC] border-[#98C1D9]/55'
                  : 'bg-[#151B26] hover:bg-[#293241] text-[#C8D5E5] border-[#324056]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#98C1D9]" />
              <span>Tarak Yapıları</span>
            </button>

            <button
              type="button"
              onClick={handleCopyTable}
              className="h-8 px-2.5 bg-[#293241] hover:bg-[#323E52] text-[#F1F5F9] border border-[#324056] rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Tabloyu panoya kopyala"
            >
              <Copy className="w-3.5 h-3.5 text-[#98C1D9]" />
              <span className="hidden sm:inline">Kopyala</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="h-8 px-2.5 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </section>

        {copyStatus && (
          <div className="bg-[#1D2432] border border-[#98C1D9]/60 text-[#E0FBFC] px-4 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2">
            <Check className="w-4 h-4 text-[#98C1D9] shrink-0" />
            <span>{copyStatus}</span>
          </div>
        )}

        {/* 2'li & 4'lü Stitch Code Writer Panel */}
        {codeWriterOpen && (
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-[#98C1D9] shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-[#F1F5F9]">
                  2'li ve 4'lü İlmek Yapısı Yaz &amp; Uygula
                </span>
                <span className="text-[11px] text-[#8EA2BA] hidden sm:inline">
                  Seçili tarağa zincir kodu yazarak tüm adımları tek tıkla doldurun
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {displayBars.map((gbId) => {
                  const gbColor = pattern.guideBars[gbId]?.color || '#98C1D9';
                  const active = codeWriterBar === gbId;
                  return (
                    <button
                      key={gbId}
                      type="button"
                      onClick={() => setCodeWriterBar(gbId)}
                      className={`h-7 px-2.5 rounded-md text-xs font-mono font-bold border cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]'
                          : 'bg-[#151B26] text-[#C8D5E5] border-[#324056] hover:text-white'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: gbColor }}
                      />
                      <span>{gbId}</span>
                    </button>
                  );
                })}
                <span className="h-4 w-px bg-[#253042] mx-0.5" />
                {(
                  [
                    { id: '2_step', label: "2'li (OV-UN)" },
                    { id: '4_step', label: "4'lü (ÖN-OV-AR-UN)" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setCodeWriterType(t.id);
                      if (t.id === '2_step' && codeWriterInput.includes('0-1-2-1')) {
                        setCodeWriterInput('1-0, 1-2');
                      } else if (t.id === '4_step' && codeWriterInput === '1-0, 1-2') {
                        setCodeWriterInput('0-1-2-1, 2-1-0-1');
                      }
                    }}
                    className={`h-7 px-2.5 rounded-md text-[11px] font-mono font-bold border cursor-pointer transition-colors ${
                      codeWriterType === t.id
                        ? 'bg-[#293241] text-[#E0FBFC] border-[#98C1D9]/60'
                        : 'bg-[#151B26] text-[#8EA2BA] border-[#324056] hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center gap-2">
              <div className="flex-1 flex items-center gap-2">
                <input
                  type="text"
                  value={codeWriterInput}
                  onChange={(e) => setCodeWriterInput(e.target.value)}
                  placeholder={
                    codeWriterType === '2_step'
                      ? "Örn: 1-0, 1-2 (Kurs 1 OV-UN, Kurs 2 OV-UN)"
                      : "Örn: 0-1-2-1, 2-1-0-1 (Kurs 1 ÖN-OV-AR-UN, Kurs 2 ...)"
                  }
                  className="flex-1 h-9 bg-[#10151F] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 text-xs font-mono text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleLoadBarToCodeWriter(codeWriterBar, codeWriterType)}
                  title="Seçili tarağın mevcut tablodaki zincir kodunu buraya çek"
                  className="h-9 px-2.5 bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#98C1D9] rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Tablodan Çek
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-[#C8D5E5] cursor-pointer select-none px-2">
                  <input
                    type="checkbox"
                    checked={codeWriterRepeat}
                    onChange={(e) => setCodeWriterRepeat(e.target.checked)}
                    className="accent-[#EE6C4D] rounded cursor-pointer"
                  />
                  <Repeat className="w-3.5 h-3.5 text-[#98C1D9]" />
                  <span>Tüm Kurslara Yay</span>
                </label>

                <button
                  type="button"
                  disabled={Boolean(parsedCodeSequence.error) || parsedCodeSequence.courses.length === 0}
                  onClick={handleApplyCodeWriter}
                  className="h-9 px-3.5 bg-[#EE6C4D] hover:bg-[#F27D60] disabled:opacity-45 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{codeWriterBar} Tarağına Uygula</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[#7C90AA] font-medium">Hazır Kalıp:</span>
                {[
                  { label: 'Triko', s2: '1-0, 1-2', s4: '0-1-2-1, 2-1-0-1' },
                  { label: 'Kapalı', s2: '1-0, 1-0', s4: '0-1-1-0, 0-1-1-0' },
                  { label: 'Açık', s2: '1-1, 1-1', s4: '0-1-0-1, 0-1-0-1' },
                  { label: 'Kord', s2: '1-0, 2-3', s4: '0-1-3-2, 3-2-0-1' },
                  { label: 'Atkı', s2: '0-0, 3-3', s4: '0-0-0-0, 3-3-3-3' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setCodeWriterInput(codeWriterType === '2_step' ? preset.s2 : preset.s4)
                    }
                    className="px-2 py-0.5 rounded bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#C8D5E5] font-mono cursor-pointer transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {parsedCodeSequence.error ? (
                <span className="text-rose-300 font-medium">{parsedCodeSequence.error}</span>
              ) : parsedCodeSequence.courses.length > 0 ? (
                <span className="font-mono text-[#98C1D9]">
                  Önizleme ({parsedCodeSequence.courses.length}K):{' '}
                  {parsedCodeSequence.courses
                    .slice(0, 3)
                    .map((c, idx) => `K${idx + 1} [${c.join('·')}]`)
                    .join(' | ')}
                  {parsedCodeSequence.courses.length > 3 ? ' …' : ''}
                </span>
              ) : null}
            </div>
          </section>
        )}

        {/* Detailed Per-Bar Stitch Structure Section */}
        {showStitchConfig && (
        <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#253042]">
            <div className="flex items-center gap-2 text-sm font-bold text-[#F1F5F9]">
              <span>Tarak Bazlı İlmek Yapısı ({displayBars.length} Tarak)</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => applySettingsUpdate({ barModes: { ...DEFAULT_HRD6_MODES } })}
                className="h-7 px-2.5 rounded-md bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#E0FBFC] font-semibold cursor-pointer"
              >
                HRD6-EL Karma
              </button>
              <button
                type="button"
                onClick={() => applySettingsUpdate({ barModes: { ...ALL_DOUBLE_MODES } })}
                className="h-7 px-2.5 rounded-md bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#C8D5E5] font-semibold cursor-pointer"
              >
                Tümü Çift Ray
              </button>
              <button
                type="button"
                onClick={() => {
                  applySettingsUpdate({
                    barModes: { ...DEFAULT_HRD6_MODES },
                    skipBehaviors: { ...DEFAULT_SKIP_BEHAVIORS },
                    loopWidth: 1,
                    descendingStartModes: { ...DEFAULT_DESCENDING_MODES },
                  });
                  setSelectedDescendingTarget('ALL');
                }}
                className="h-7 px-2.5 rounded-md bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#98C1D9] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Sıfırla</span>
              </button>
            </div>
          </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {displayBars.map((gbId) => {
                const gb = pattern.guideBars[gbId];
                const gbColor = gb?.color || '#3D5A80';
                const currentMode = barModes[gbId];
                const currentDescMode = descendingStartModes[gbId];
                const currentSkipMode = skipBehaviors[gbId];
                const isActive = gb?.active ?? true;
                const modeMeta = MODE_LABELS[currentMode] || MODE_LABELS.double_bed;
                const stats = perBarDetailedStats[gbId];
                const isTargeted = selectedDescendingTarget === gbId;

                return (
                  <div
                    key={gbId}
                    className={`bg-[#151B26] border rounded-xl p-3.5 space-y-3 transition-colors ${
                      isTargeted
                        ? 'border-[#98C1D9] ring-1 ring-[#98C1D9]/35'
                        : isActive
                        ? 'border-[#324056] hover:border-[#465B7A]'
                        : 'border-[#253042] opacity-65'
                    }`}
                  >
                    {/* Card Header: Bar ID, Yarn & Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-sm shrink-0"
                            style={{ backgroundColor: gbColor }}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedDescendingTarget(isTargeted ? 'ALL' : gbId)
                            }
                            title="Bu tarağı hedef olarak seç / bırak"
                            className="text-sm font-extrabold font-mono tracking-tight cursor-pointer hover:underline"
                            style={{ color: gbColor }}
                          >
                            {gbId}
                          </button>
                          <span className="text-xs font-medium text-[#C8D5E5] truncate">
                            {stats.yarnType} · {stats.dtex} dtex
                          </span>
                        </div>
                        <p className="text-[11px] text-[#8EA2BA] mt-0.5 leading-snug">
                          {modeMeta.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          title={modeMeta.label}
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border leading-tight ${modeMeta.badgeClass}`}
                        >
                          {modeMeta.shortCode}
                        </span>
                        <span
                          className={`text-[11px] font-mono font-semibold ${
                            isActive ? 'text-emerald-300' : 'text-[#7C90AA]'
                          }`}
                        >
                          {isActive ? 'Aktif' : 'Pasif'}
                        </span>
                      </div>
                    </div>

                    {/* Stitch Mode Selector + SVG Diagram */}
                    <div className="flex items-center gap-2.5">
                      <div
                        title={`${modeMeta.label} (${modeMeta.shortCode})`}
                        className="w-11 h-9 rounded-lg bg-[#10151F] border border-[#324056] flex items-center justify-center shrink-0"
                      >
                        <StitchModeSvgIcon mode={currentMode} color={gbColor} className="w-8 h-6" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <select
                          value={currentMode}
                          onChange={(e) =>
                            applySettingsUpdate({
                              barModes: {
                                ...barModes,
                                [gbId]: e.target.value as StitchLoopMode,
                              },
                            })
                          }
                          aria-label={`${gbId} İlmek Türü`}
                          className="w-full h-9 bg-[#10151F] border border-[#324056] hover:border-[#4F6688] rounded-lg px-2.5 text-xs font-semibold text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9] cursor-pointer"
                        >
                          <optgroup label="Temel Örme İlmekleri">
                            <option value="closed_lap">{MODE_LABELS.closed_lap.label} ({MODE_LABELS.closed_lap.shortCode})</option>
                            <option value="open_lap">{MODE_LABELS.open_lap.label} ({MODE_LABELS.open_lap.shortCode})</option>
                            <option value="pillar">{MODE_LABELS.pillar.label} ({MODE_LABELS.pillar.shortCode})</option>
                          </optgroup>
                          <optgroup label="Çözgülü Yapı Örgüleri">
                            <option value="tricot">{MODE_LABELS.tricot.label} ({MODE_LABELS.tricot.shortCode})</option>
                            <option value="cord">{MODE_LABELS.cord.label} ({MODE_LABELS.cord.shortCode})</option>
                            <option value="atlas">{MODE_LABELS.atlas.label} ({MODE_LABELS.atlas.shortCode})</option>
                          </optgroup>
                          <optgroup label="Çift Plaka & Özel Yapılar">
                            <option value="double_bed">{MODE_LABELS.double_bed.label} ({MODE_LABELS.double_bed.shortCode})</option>
                            <option value="front_bed">{MODE_LABELS.front_bed.label} ({MODE_LABELS.front_bed.shortCode})</option>
                            <option value="back_bed">{MODE_LABELS.back_bed.label} ({MODE_LABELS.back_bed.shortCode})</option>
                            <option value="inlay">{MODE_LABELS.inlay.label} ({MODE_LABELS.inlay.shortCode})</option>
                            <option value="terry_pile">{MODE_LABELS.terry_pile.label} ({MODE_LABELS.terry_pile.shortCode})</option>
                          </optgroup>
                        </select>
                      </div>
                    </div>

                    {/* Detailed Per-Bar Engineering Metrics (2x2 Grid) */}
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="bg-[#10151F] border border-[#253042] rounded-lg px-2.5 py-1.5">
                        <div className="text-[10px] text-[#7C90AA] font-medium">İğne Aralığı &amp; Yatırma</div>
                        <div className="font-mono font-bold text-[#F1F5F9] tabular-nums mt-0.5">
                          İ{stats.minNeedle}–İ{stats.maxNeedle}{' '}
                          <span className="text-[#98C1D9] font-semibold">(Maks ±{stats.maxJump}İ)</span>
                        </div>
                      </div>
                      <div className="bg-[#10151F] border border-[#253042] rounded-lg px-2.5 py-1.5">
                        <div className="text-[10px] text-[#7C90AA] font-medium">Tahar &amp; Toplam Tel</div>
                        <div className="font-mono font-bold text-[#F1F5F9] tabular-nums mt-0.5 truncate" title={`${stats.threading} · ${stats.wireCount.toLocaleString('tr-TR')} tel`}>
                          {stats.threading} · {stats.wireCount.toLocaleString('tr-TR')}
                        </div>
                      </div>
                      <div className="bg-[#10151F] border border-[#253042] rounded-lg px-2.5 py-1.5">
                        <div className="text-[10px] text-[#7C90AA] font-medium">Kurs Dağılımı</div>
                        <div className="font-mono font-bold tabular-nums mt-0.5 flex items-center gap-1.5">
                          <span className="text-emerald-300">{stats.activeCourses} Örme</span>
                          <span className="text-[#4F617B]">·</span>
                          <span className={stats.skipCourses > 0 ? 'text-amber-300' : 'text-[#7C90AA]'}>
                            {stats.skipCourses} Atla
                          </span>
                        </div>
                      </div>
                      <div className="bg-[#10151F] border border-[#253042] rounded-lg px-2.5 py-1.5">
                        <div className="text-[10px] text-[#7C90AA] font-medium">
                          1. Kurs Zincir ({modeMeta.formula})
                        </div>
                        <div className="font-mono font-bold text-[#E0FBFC] tabular-nums mt-0.5">
                          {stats.firstCourseSteps.length > 0
                            ? stats.firstCourseSteps.join(' · ')
                            : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Comfortable Direction & Skip Controls */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          applySettingsUpdate({
                            descendingStartModes: {
                              ...descendingStartModes,
                              [gbId]: getNextDescendingMode(descendingStartModes[gbId]),
                            },
                          })
                        }
                        title={`${gbId} için tüm kurslarda geçiş/düşüş yönünü değiştir (Zincir ±1 / Düşükten / Yüksekten)`}
                        className={`h-8.5 px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors flex items-center justify-center gap-1.5 ${
                          currentDescMode === 'smooth_chain'
                            ? 'bg-emerald-950/70 text-emerald-200 border-emerald-800 hover:bg-emerald-900/70'
                            : currentDescMode === 'low_first'
                            ? 'bg-[#3D5A80]/30 text-[#E0FBFC] border-[#98C1D9]/50 hover:bg-[#3D5A80]/50'
                            : 'bg-[#293241] text-[#F1F5F9] border-[#324056] hover:bg-[#323E52]'
                        }`}
                      >
                        <ArrowDownUp className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{DESC_MODE_LABELS[currentDescMode]}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          applySettingsUpdate({
                            skipBehaviors: {
                              ...skipBehaviors,
                              [gbId]: getNextSkipBehavior(skipBehaviors[gbId]),
                            },
                          })
                        }
                        title={`${gbId} için atlama (skip) modunu değiştir (Ön Atla / Arka Atla / Tam Atla)`}
                        className="h-8.5 px-2.5 rounded-lg text-[11px] font-mono font-semibold border cursor-pointer transition-colors bg-amber-950/60 text-amber-200 border-amber-700/70 hover:bg-amber-900/70 truncate"
                      >
                        {SKIP_SHORT_LABELS[currentSkipMode]}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
        </section>
        )}

      {/* Main Content Grid: Left = 4-Step Table | Right = Kumaş Sıklığı (May) + Rack Tansiyon Tablosu */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Main 4-Step Machine Pattern Table */}
        <section className="xl:col-span-7 rounded-xl border overflow-hidden bg-[#10151F] border-[#324056]">
          {/* Table Status Bar */}
          <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2.5 text-xs bg-[#1D2432] border-[#324056] text-[#F1F5F9]">
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <span className="text-sm text-[#E0FBFC] font-bold">
                {notationMode === '2_step'
                  ? "2'li Makine Desen Zinciri (OV / UN)"
                  : "4'lü Makine Desen Zinciri"}
              </span>
              <span className="text-[#4F617B]">·</span>
              <span className="font-mono text-xs text-[#C8D5E5]">
                {pattern.title} ({displayCourseCount} Kurs)
              </span>
              {isTableManualOverride ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-950/90 border border-amber-700 text-amber-300">
                  <Lock className="w-3 h-3" />
                  <span>Elle Girildi (Sabit)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-normal text-[#A7B7CC]">
                  <Edit3 className="w-3.5 h-3.5 text-[#98C1D9]" />
                  <span>Ana deseni değiştirmez</span>
                </span>
              )}
              {(isTableManualOverride || tableEditCount > 0) && (
                <button
                  type="button"
                  onClick={handleResetManualTableOverrides}
                  title="Elle sabitlenen tabloyu sıfırla ve otomatik hesaplamaya dön"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-950/90 hover:bg-amber-900/90 text-amber-200 border border-amber-700 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Otomatiğe Dön</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedCourseSource && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
                  <span className="text-[#A7B7CC] font-sans font-semibold">
                    Kurs {selectedCourseSource.courseIndex || activeSelectedRow?.sourceCourseIndex || activeSelectedRow?.courseIndex} Ham:
                  </span>
                  {displayBars.map((gbId) => {
                    const isBarSkipped = Boolean(selectedCourseSource.skips?.[gbId]);
                    return (
                      <span
                        key={gbId}
                        className={`px-2 py-0.5 rounded border font-bold ${
                          isBarSkipped
                            ? 'bg-amber-950/80 border-amber-600 text-amber-300'
                            : 'bg-[#151B26] border-[#324056] text-[#F1F5F9]'
                        }`}
                      >
                        {gbId}:{selectedCourseSource[gbId] ?? 0}
                        {isBarSkipped ? ' (ATLA)' : ''}
                      </span>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={handleExportCsv}
                className="h-8 px-3 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Tabloyu CSV (Excel uyumlu) olarak indir"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>CSV İndir</span>
              </button>
            </div>
          </div>

          {/* Filter & Multi-Selection Toolbar */}
          <div className="px-4 py-2.5 border-b bg-[#131924] border-[#253042] flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs text-[#8EA2BA] font-semibold mr-0.5">
                <Filter className="w-3.5 h-3.5 text-[#98C1D9]" />
                <span>Filtre:</span>
              </span>
              {(
                [
                  ['all', 'Tümü'],
                  ['skips', 'Yalnızca ATLA'],
                  ['manual', 'Elle Değiştirilen'],
                ] as const
              ).map(([fId, fLabel]) => (
                <button
                  key={fId}
                  type="button"
                  onClick={() => setRowFilter(fId)}
                  className={`h-8 px-2.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    rowFilter === fId
                      ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                      : 'bg-[#1D2432] text-[#C8D5E5] border-[#324056] hover:text-white'
                  }`}
                >
                  {fLabel}
                </button>
              ))}

              <select
                value={focusBarFilter}
                onChange={(e) => setFocusBarFilter(e.target.value as 'ALL' | GuideBarId)}
                aria-label="Odak Tarak Filtresi"
                className="h-8 bg-[#1D2432] border border-[#324056] rounded-lg px-2.5 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
              >
                <option value="ALL">Tarak: Tümü</option>
                {displayBars.map((gbId) => (
                  <option key={gbId} value={gbId}>
                    Odak: {gbId}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Kurs (ör. 1-8)"
                className="w-28 h-8 bg-[#1D2432] border border-[#324056] rounded-lg px-2.5 text-xs font-mono text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
              />
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-mono text-[#8EA2BA] tabular-nums">
                {filteredExpandedRows.length} / {finalExpandedRows.length} adım
              </span>
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="h-8 px-3 rounded-lg bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[#98C1D9] font-semibold cursor-pointer transition-colors"
              >
                {filteredExpandedRows.length > 0 &&
                filteredExpandedRows.every((r) => selectedStepKeys.has(r.rowKey))
                  ? 'Seçimi Kaldır'
                  : 'Görünümü Seç'}
              </button>
            </div>
          </div>

          {selectedStepKeys.size > 0 && (
            <div className="px-4 py-2.5 border-b bg-[#1B2638] border-[#3D5A80] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-bold text-[#E0FBFC] bg-[#3D5A80] px-2.5 py-1 rounded-md text-xs">
                  {selectedStepKeys.size} Adım Seçili
                </span>
                <select
                  value={effectiveBatchBar}
                  onChange={(e) => setBatchTargetBar(e.target.value as GuideBarId)}
                  aria-label="Toplu İşlem Tarağı"
                  className="h-8 bg-[#10151F] border border-[#324056] rounded-lg px-2.5 text-xs font-mono font-bold text-[#F1F5F9]"
                >
                  {displayBars.map((gbId) => (
                    <option key={gbId} value={gbId}>
                      {gbId}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => applyBatchValueEdit('offset', -1)}
                  className="h-8 px-3 rounded-lg bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] font-mono font-bold text-xs cursor-pointer"
                >
                  -1
                </button>
                <button
                  type="button"
                  onClick={() => applyBatchValueEdit('offset', 1)}
                  className="h-8 px-3 rounded-lg bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] font-mono font-bold text-xs cursor-pointer"
                >
                  +1
                </button>
                <div className="inline-flex items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={batchAssignValue}
                    onChange={(e) => setBatchAssignValue(e.target.value.replace(/[^0-9-]/g, ''))}
                    placeholder="Değer"
                    className="w-18 h-8 bg-[#10151F] border border-[#324056] rounded-lg px-2.5 text-xs font-mono text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                  />
                  <button
                    type="button"
                    disabled={!/^-?\d+$/.test(batchAssignValue.trim())}
                    onClick={() => applyBatchValueEdit('assign', parseInt(batchAssignValue.trim(), 10))}
                    className="h-8 px-3 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] disabled:opacity-40 text-[#E0FBFC] font-semibold text-xs cursor-pointer"
                  >
                    Ata
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => applyBatchSkip(true)}
                  className="h-8 px-3 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white font-semibold text-xs cursor-pointer"
                >
                  ATLA Aç
                </button>
                <button
                  type="button"
                  onClick={() => applyBatchSkip(false)}
                  className="h-8 px-3 rounded-lg bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#C8D5E5] font-semibold text-xs cursor-pointer"
                >
                  ATLA Kapa
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStepKeys(new Set())}
                className="text-xs font-semibold text-[#98C1D9] hover:text-white cursor-pointer"
              >
                Seçimi Temizle
              </button>
            </div>
          )}

          {/* Table-Only Step Editing Bar (Ekstra Kurs Ekle / Çıkar + Geri Al + Tablo Atlama) */}
          <div className="px-4 py-2.5 border-b bg-[#151B26] border-[#253042] flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#A7B7CC] mr-0.5">
                {activeSelectedRow ? (
                  <span>
                    Seçili:{' '}
                    <strong className="text-[#E0FBFC] font-mono">
                      K{activeSelectedRow.courseIndex}·{activeSelectedRow.stepInCourse}
                    </strong>
                  </span>
                ) : (
                  <span>Tablo İşlemleri:</span>
                )}
              </span>

              <button
                type="button"
                onClick={handleInsertExtraCourse}
                title="Seçili kursun altına yeni bir kurs (4 adım) ekleyerek kurs sayısını artır (ana deseni etkilemez)"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ekstra Kurs Ekle</span>
              </button>

              <button
                type="button"
                onClick={handleDeleteSelectedStep}
                disabled={!activeSelectedRow}
                title="Seçili adımı yalnızca 4 adımlı tablodan çıkar (ana deseni etkilemez)"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold bg-rose-950/70 hover:bg-rose-900/80 disabled:opacity-40 text-rose-200 border border-rose-700/70 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <MinusCircle className="w-3.5 h-3.5 text-rose-400" />
                <span>Adımı Çıkar</span>
              </button>

              <button
                type="button"
                onClick={handleUndoTableEdit}
                disabled={undoStack.length === 0}
                title="Tabloda yapılan son değişikliği geri al"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold bg-[#293241] hover:bg-[#323E52] disabled:opacity-40 text-[#F1F5F9] border border-[#324056] cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Undo2 className="w-3.5 h-3.5 text-[#98C1D9]" />
                <span>Geri Al{undoStack.length > 0 ? ` (${undoStack.length})` : ''}</span>
              </button>
            </div>

            {activeSelectedRow && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-[#A7B7CC] mr-1">
                  Tablo Atlama:
                </span>
                {displayBars.map((gbId) => {
                  const isSkipped = Boolean(activeSelectedRow.skippedBars[gbId]);
                  const srcCourseIdx =
                    activeSelectedRow.sourceCourseIndex ?? activeSelectedRow.courseIndex;
                  const skipKey = `${srcCourseIdx}-${gbId}`;
                  const hasOverride =
                    !activeSelectedRow.isInserted && skipKey in tableSkipOverrides;
                  return (
                    <button
                      key={gbId}
                      type="button"
                      onClick={() => handleToggleTableSkip(gbId)}
                      title={`${gbId} için yalnızca bu tabloda ${
                        isSkipped ? 'Atlama Yapma' : 'Atlama Yap'
                      }`}
                      className={`h-7 px-2 rounded-md text-[11px] font-mono font-bold border cursor-pointer transition-colors ${
                        isSkipped
                          ? 'bg-[#EE6C4D] hover:bg-[#E05A3B] text-white border-[#EE6C4D]'
                          : 'bg-[#1D2432] hover:bg-[#293241] text-[#C8D5E5] border-[#324056]'
                      } ${hasOverride ? 'ring-1 ring-[#98C1D9]' : ''}`}
                    >
                      {gbId}: {isSkipped ? 'ATLA' : 'Normal'}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Scrollable High-Density 4-Step Table */}
          <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
            <table className="w-full text-center font-mono text-xs sm:text-sm border-collapse tabular-nums">
              <thead className="sticky top-0 z-10 bg-[#1D2432] text-[#F1F5F9] border-b border-[#324056]">
                <tr>
                  <th className="py-2.5 px-2 w-10 border-r border-[#253042]">
                    <button
                      type="button"
                      onClick={handleSelectAllFiltered}
                      title="Filtrelenen tüm adımları seç / bırak"
                      className="inline-flex items-center justify-center text-[#98C1D9] hover:text-white cursor-pointer"
                    >
                      {filteredExpandedRows.length > 0 &&
                      filteredExpandedRows.every((r) => selectedStepKeys.has(r.rowKey)) ? (
                        <CheckSquare className="w-3.5 h-3.5" />
                      ) : (
                        <Square className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </th>
                  <th className="py-2 px-2 sm:px-3 w-24 sm:w-28 border-r font-bold text-xs border-[#253042] text-[#A7B7CC]">
                    Kurs / Adım
                  </th>
                  {displayBars.map((gbId) => {
                    const gb = pattern.guideBars[gbId];
                    const gbColor = gb?.color || '#3D5A80';
                    const isDimmed = focusBarFilter !== 'ALL' && focusBarFilter !== gbId;
                    const colMode = barModes[gbId] || 'double_bed';
                    const colMeta = MODE_LABELS[colMode] || MODE_LABELS.double_bed;
                    return (
                      <th
                        key={gbId}
                        title={`${gbId} · ${colMeta.label} (${colMeta.shortCode}): ${colMeta.description}`}
                        className={`py-1.5 px-2 sm:px-3 border-r font-bold border-[#253042] transition-opacity ${
                          isDimmed ? 'opacity-40' : ''
                        }`}
                        style={{
                          color: gbColor,
                          borderBottom: `2px solid ${gbColor}`,
                        }}
                      >
                        <div className="flex flex-col items-center justify-center gap-0.5">
                          <div className="flex items-center justify-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-xs shrink-0"
                              style={{ backgroundColor: gbColor }}
                            />
                            <span>{gbId}</span>
                          </div>
                          <div className="flex items-center justify-center gap-1">
                            <StitchModeSvgIcon mode={colMode} color={gbColor} className="w-4 h-3.5 shrink-0" />
                            <span className={`px-1 py-px rounded text-[9px] font-mono font-bold border leading-none ${colMeta.badgeClass}`}>
                              {colMeta.shortCode}
                            </span>
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {visibleExpandedRows.length === 0 ? (
                  <tr>
                    <td colSpan={displayBars.length + 2} className="py-8 text-center text-xs text-[#7C90AA]">
                      Seçili filtre kriterlerine uygun adım bulunamadı.
                    </td>
                  </tr>
                ) : (
                  visibleExpandedRows.map((item) => {
                  const isCourseStart =
                    notationMode === '2_step'
                      ? item.stepInCourse === 2
                      : item.stepInCourse === 1;
                  const isCourseEnd = item.stepInCourse === 4;
                  const isSelectedStep = activeSelectedRow?.rowKey === item.rowKey;
                  const isSelectedCourse = activeSelectedRow?.courseIndex === item.courseIndex;
                  const isChecked = selectedStepKeys.has(item.rowKey);
                  const isEvenStep = item.stepInCourse % 2 === 0;

                  let rowBgClass = '';
                  let rowTextClass = '';

                  if (isSelectedStep) {
                    rowBgClass = 'bg-[#3D5A80]/45';
                    rowTextClass = 'text-white font-extrabold';
                  } else if (isChecked) {
                    rowBgClass = 'bg-[#3D5A80]/30';
                    rowTextClass = 'text-[#E0FBFC] font-semibold';
                  } else if (isSelectedCourse) {
                    rowBgClass = isEvenStep ? 'bg-[#3D5A80]/22' : 'bg-[#3D5A80]/12';
                    rowTextClass = 'text-[#F1F5F9] font-semibold';
                  } else {
                    rowBgClass = isEvenStep ? 'bg-[#151B26]' : 'bg-[#10151F]';
                    rowTextClass = 'text-[#F1F5F9] font-medium';
                  }

                  const borderBottomClass = isCourseEnd
                    ? 'border-b-2 border-[#324056]'
                    : 'border-b border-[#253042]';

                  const cellBorderRight = 'border-r border-[#253042]';

                  return (
                    <tr
                      key={item.rowKey}
                      onClick={() => {
                        setSelectedStepKey(item.rowKey);
                        setSelectedCourse(item.courseIndex);
                      }}
                      className={`${rowBgClass} ${rowTextClass} ${borderBottomClass} cursor-pointer transition-colors hover:brightness-105`}
                    >
                      <td
                        className={`py-1 px-1.5 ${cellBorderRight}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleStepSelection(item.rowKey);
                        }}
                      >
                        <button
                          type="button"
                          aria-label={`Adım seç K${item.courseIndex}-${item.stepInCourse}`}
                          className="inline-flex items-center justify-center text-[#98C1D9] hover:text-white cursor-pointer"
                        >
                          {isChecked ? (
                            <CheckSquare className="w-3.5 h-3.5 text-[#EE6C4D]" />
                          ) : (
                            <Square className="w-3.5 h-3.5 opacity-60" />
                          )}
                        </button>
                      </td>
                      <td className={`py-1 px-1.5 sm:px-2 ${cellBorderRight}`}>
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1 min-w-0">
                            {isCourseStart ? (
                              <span className="inline-block font-bold text-[#98C1D9] tabular-nums">
                                {item.courseIndex}
                              </span>
                            ) : (
                              <span className="text-[10px] select-none text-[#7C90AA] tabular-nums pl-1">
                                ·{item.stepInCourse}
                              </span>
                            )}
                            {item.isInserted && (
                              <span
                                title="Tabloya sonradan eklenen ekstra adım"
                                className="px-1 py-px rounded text-[8px] font-sans font-bold bg-cyan-950/90 text-cyan-300 border border-cyan-700/70 leading-none"
                              >
                                EK
                              </span>
                            )}
                            {isTableManualOverride && isCourseStart && (
                              <span title="Elle sabitlenmiş tablo satırı" className="text-amber-400">
                                <Lock className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </div>
                          <span
                            title={STEP_PHASE_META[item.stepInCourse].label}
                            className={`px-1 py-px rounded text-[9px] font-mono font-bold border leading-none shrink-0 ${STEP_PHASE_META[item.stepInCourse].badgeClass}`}
                          >
                            {STEP_PHASE_META[item.stepInCourse].code}
                          </span>
                        </div>
                      </td>

                      {displayBars.map((gbId) => {
                        const val = item.values[gbId];
                        const cellKey = `${item.rowKey}-${gbId}`;
                        const legacyKey = `${item.sourceCourseIndex ?? item.courseIndex}-${item.stepInCourse}-${gbId}`;
                        const isManuallyEdited =
                          typeof manualTableOverrides[cellKey] === 'number' ||
                          (!item.isInserted && typeof manualTableOverrides[legacyKey] === 'number');
                        const isEditingThis = editingCell?.key === cellKey;
                        const isSkipped = Boolean(item.skippedBars[gbId]);
                        const gbColor = pattern.guideBars[gbId]?.color || '#3D5A80';
                        const cellBarMode = barModes[gbId] || 'double_bed';
                        const isTerryPeakStep =
                          cellBarMode === 'terry_pile' &&
                          item.stepInCourse === 3 &&
                          !isSkipped &&
                          Math.abs(val - (item.sourceValues[gbId] ?? val)) >= 2;

                        const cellStateClass = isManuallyEdited
                          ? 'bg-[#3D5A80]/35 text-[#E0FBFC] font-bold'
                          : isSkipped
                          ? 'bg-amber-950/45 text-amber-300 font-bold'
                          : isTerryPeakStep
                          ? 'bg-rose-950/35 text-rose-200 font-bold'
                          : '';

                        return (
                          <td
                            key={gbId}
                            className={`p-0.5 sm:px-2 ${cellBorderRight} ${cellStateClass}`}
                            title={`Kurs ${item.courseIndex} · ${STEP_PHASE_META[item.stepInCourse].label} · ${gbId} (${MODE_LABELS[cellBarMode].label}): ${val}${
                              isManuallyEdited ? ' · ELLE DÜZENLENDİ' : ''
                            }${isSkipped ? ' · ATLAMA AKTİF' : ''}${
                              isTerryPeakStep ? ' · YÜKSEK HAV SALINIMI' : ''
                            }`}
                          >
                            <div className="inline-flex items-center justify-center gap-1 w-full">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={isEditingThis ? editingCell.text : String(val)}
                                onFocus={(e) => {
                                  setSelectedStepKey(item.rowKey);
                                  setSelectedCourse(item.courseIndex);
                                  preEditSnapshotRef.current = captureSnapshot();
                                  setEditingCell({ key: cellKey, text: String(val) });
                                  e.target.select();
                                }}
                                onChange={(e) => {
                                  handleLiveTableCellChange(item.rowKey, cellKey, gbId, e.target.value);
                                }}
                                onBlur={() => {
                                  const snap = preEditSnapshotRef.current;
                                  if (snap) {
                                    const changed =
                                      snap.isTableManualOverride !== isTableManualOverride ||
                                      snap.manualTableOverrides[cellKey] !== manualTableOverrides[cellKey] ||
                                      JSON.stringify(snap.lockedTableRows) !== JSON.stringify(lockedTableRows);
                                    if (changed) {
                                      pushUndoSnapshot(snap);
                                    }
                                    preEditSnapshotRef.current = null;
                                  }
                                  setEditingCell(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    (e.target as HTMLInputElement).blur();
                                  } else if (e.key === 'Escape') {
                                    const snap = preEditSnapshotRef.current;
                                    preEditSnapshotRef.current = null;
                                    if (snap) {
                                      applySnapshot(snap);
                                    } else {
                                      setEditingCell(null);
                                    }
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                aria-label={`Kurs ${item.courseIndex} Adım ${item.stepInCourse} ${gbId}`}
                                className={`w-12 sm:w-14 text-center font-mono text-xs sm:text-sm py-1 px-1 rounded transition-colors focus:outline-none tabular-nums ${
                                  isEditingThis
                                    ? 'bg-[#10151F] border border-[#98C1D9] text-white ring-1 ring-[#98C1D9]/40'
                                    : isManuallyEdited
                                    ? 'bg-[#3D5A80]/35 border border-[#98C1D9]/60 text-[#E0FBFC] hover:border-[#98C1D9]'
                                    : 'bg-transparent border border-transparent hover:bg-[#10151F]/70 hover:border-[#324056]'
                                }`}
                                style={
                                  !isEditingThis && !isManuallyEdited && !isSkipped && isCourseStart
                                    ? { color: gbColor }
                                    : undefined
                                }
                              />
                              {isSkipped && isCourseStart && (
                                <span className="text-[9px] px-1 rounded font-sans font-bold bg-[#EE6C4D] text-white shrink-0">
                                  ATLA
                                </span>
                              )}
                              {isManuallyEdited && !isEditingThis && (
                                <span
                                  title="Elle değiştirilmiş adım değeri"
                                  className="text-[8px] px-1 py-px rounded font-mono font-bold bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/50 shrink-0 leading-none"
                                >
                                  EL
                                </span>
                              )}
                              {isTerryPeakStep && !isManuallyEdited && (
                                <span
                                  title="Yüksek salınımlı havlu/bukle tepesi"
                                  className="text-[8px] px-1 py-px rounded font-mono font-bold bg-rose-900/80 text-rose-200 border border-rose-600/60 shrink-0 leading-none"
                                >
                                  HAV
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Footer Info Note */}
          <div className="px-3.5 py-2 border-t text-[11px] flex flex-wrap items-center justify-between gap-2 bg-[#1D2432] border-[#324056] text-[#A7B7CC]">
            <div className="flex flex-wrap items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 text-[#98C1D9]" />
              <span className="font-mono text-[10px]">
                <strong className="text-sky-300">ÖN</strong> Ön Başlangıç ·{' '}
                <strong className="text-emerald-300">OV</strong> Overlap ·{' '}
                <strong className="text-indigo-300">AR</strong> Arka Dönüş ·{' '}
                <strong className="text-amber-300">UN</strong> Underlap ·{' '}
                <strong className="text-[#E0FBFC]">EL</strong> Elle ·{' '}
                <strong className="text-[#EE6C4D]">ATLA</strong> Atlama ·{' '}
                <strong className="text-cyan-300">EK</strong> Eklenen
              </span>
            </div>
            <span className="font-mono font-semibold text-[#E0FBFC]">
              {notationMode === '2_step' ? '1 Kurs = 2 Adım (OV / UN)' : '1 Kurs = 4 Adım (ÖN · OV · AR · UN)'}
            </span>
          </div>
        </section>

        {/* Right Column: Manual Kumaş Sıklığı (May) + Auto/Manual Rack Tansiyon Tablosu */}
        <div className="xl:col-span-5 space-y-3.5">
          {/* Kumaş Sıklığı (May) Card */}
          <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-[#293241] border border-[#324056] rounded-lg text-[#98C1D9]">
                  <Gauge className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-xs sm:text-sm font-bold text-[#F1F5F9]">
                    Kumaş Sıklığı (May)
                  </h2>
                  <p className="text-[11px] text-[#A7B7CC]">
                    PNG dosya adına (Örn: 6,54M) ve rapor görseline eklenir.
                  </p>
                </div>
              </div>
              {mayDensity.trim() !== '' && (
                <span className="font-mono text-xs font-bold text-[#E0FBFC] tabular-nums">
                  {mayDensity.replace('.', ',')} May
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="may-density-input"
                className="text-xs font-medium text-[#A7B7CC] whitespace-nowrap"
              >
                May Değeri:
              </label>
              <input
                id="may-density-input"
                type="text"
                inputMode="decimal"
                value={mayDensity}
                onChange={(e) => handleMayChange(e.target.value)}
                placeholder="Örn: 6,54"
                className="flex-1 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 py-2 text-sm font-mono font-bold text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
              />
            </div>
          </section>

          {/* Rack Tansiyon Tablosu */}
          <section className="bg-[#10151F] border border-[#324056] rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#1D2432] border-b border-[#324056] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#98C1D9] shrink-0" />
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="text-xs sm:text-sm font-bold text-[#F1F5F9]">
                      Rack Tansiyon Tablosu
                    </h2>
                    {isRackManualOverride ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-950/90 border border-amber-700 text-amber-300">
                        <Lock className="w-2.5 h-2.5" />
                        Elle Girildi (Sabit)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#98C1D9]">
                        <Sparkles className="w-3 h-3" />
                        Otomatik
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#A7B7CC]">
                    Elle müdahale edilebilir; değişiklik desene yansımaz.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAddRackRow}
                  className="px-2.5 py-1 bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Satır Ekle</span>
                </button>
                <button
                  type="button"
                  onClick={handleRecalculateRackFromSkips}
                  title="Atlamalara göre otomatik yeniden hesapla"
                  className="px-2.5 py-1 bg-[#293241] hover:bg-[#323E52] text-[#F1F5F9] border border-[#324056] rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3 text-[#98C1D9]" />
                  <span>Otomatik</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-center font-mono text-xs border-collapse tabular-nums">
                <thead className="bg-[#151B26] text-[#F1F5F9] border-b border-[#324056]">
                  <tr>
                    <th className="py-2 px-2 w-12 border-r border-[#253042] font-bold text-[11px] text-[#A7B7CC]">
                      Sayı
                    </th>
                    <th className="py-2 px-2 w-24 border-r border-[#253042] font-bold text-[11px] text-[#98C1D9]">
                      Kurs No
                    </th>
                    {displayBars.map((gbId) => {
                      const gbColor = pattern.guideBars[gbId]?.color || '#3D5A80';
                      return (
                        <th
                          key={gbId}
                          className="py-2 px-2 border-r border-[#253042] font-bold text-xs min-w-[78px]"
                          style={{
                            color: gbColor,
                            borderBottom: `2px solid ${gbColor}`,
                          }}
                        >
                          {gbId}
                        </th>
                      );
                    })}
                    <th className="py-2 px-1.5 w-9 text-[11px] text-[#A7B7CC]">Sil</th>
                  </tr>
                </thead>
                <tbody>
                  {rackTensionRows.map((rRow, rIdx) => {
                    const isEven = rIdx % 2 === 1;
                    return (
                      <tr
                        key={rRow.id}
                        className={`${
                          isEven ? 'bg-[#151B26]' : 'bg-[#10151F]'
                        } border-b border-[#253042]`}
                      >
                        <td className="py-1.5 px-2 border-r border-[#253042] font-bold text-[#98C1D9]">
                          {rIdx}
                        </td>

                        <td className="p-1 border-r border-[#253042]">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={rRow.courseCount}
                            onChange={(e) => handleRackCourseChange(rIdx, e.target.value)}
                            placeholder="29"
                            className="w-full bg-[#1D2432] border border-[#324056] focus:border-[#98C1D9] rounded px-1.5 py-1 text-center text-xs font-mono font-bold text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                          />
                        </td>

                        {displayBars.map((gbId) => {
                          const cellVal = rRow.values[gbId] ?? '';
                          const numVal = parseFloat(cellVal);
                          const isSkipTension = !isNaN(numVal) && numVal > 0 && numVal <= 5000;
                          return (
                            <td key={gbId} className="p-1 border-r border-[#253042]">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={cellVal}
                                onChange={(e) =>
                                  handleRackBarValueChange(rIdx, gbId, e.target.value)
                                }
                                placeholder="17500"
                                className={`w-full rounded px-1.5 py-1 text-center text-xs font-mono font-bold placeholder:text-[#7C90AA] focus:outline-none border ${
                                  isSkipTension
                                    ? 'bg-amber-950/50 border-amber-600/80 text-amber-300 focus:border-amber-400'
                                    : 'bg-[#1D2432] border-[#324056] text-emerald-300 focus:border-[#98C1D9]'
                                }`}
                              />
                            </td>
                          );
                        })}

                        <td className="p-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteRackRow(rIdx)}
                            title="Satırı Sil"
                            className="p-1 text-[#7C90AA] hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 mx-auto" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-3.5 py-2 bg-[#1D2432] border-t border-[#324056] text-[11px] text-[#A7B7CC] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                <span>
                  Normal: <strong className="text-emerald-300">17500</strong> · Atlama:{' '}
                  <strong className="text-amber-300">3000</strong>
                </span>
              </div>
              <span className="text-[11px] text-[#7C90AA]">
                Desen değiştirilmeden hesaplanır
              </span>
            </div>

            {/* Rack Tansiyon Altı Not Alanı (PNG / PDF Raporunda Görünür) */}
            <div className="p-3.5 bg-[#151B26] border-t border-[#324056] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="rack-note-input"
                  className="text-xs font-semibold text-[#E0FBFC] flex items-center gap-1.5"
                >
                  <StickyNote className="w-3.5 h-3.5 text-[#EE6C4D] shrink-0" />
                  <span>Operatör &amp; Rapor Notu (PNG / PDF)</span>
                </label>
                {rackNote.trim() !== '' && (
                  <button
                    type="button"
                    onClick={() => handleRackNoteChange('')}
                    className="text-[11px] text-[#A7B7CC] hover:text-rose-300 cursor-pointer"
                  >
                    Temizle
                  </button>
                )}
              </div>
              <textarea
                id="rack-note-input"
                rows={3}
                value={rackNote}
                onChange={(e) => handleRackNoteChange(e.target.value)}
                placeholder="Makine operatörü, iplik gerginliği, kalite veya numune notu ekleyin (PNG ve PDF çıktılarına otomatik eklenir)..."
                className="w-full bg-[#10151F] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none resize-y"
              />
            </div>
          </section>
        </div>
      </div>
      </div>

      {/* Detailed Interactive İlmek Rehberi Modal */}
      {isStitchGuideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Detaylı İlmek Yapıları Rehberi"
          className="fixed inset-0 z-[85] bg-[#0B1018]/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 wk-animate-fade"
          onClick={() => setStitchGuideOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[90vh] bg-[#1D2432] border border-[#3D5A80]/70 rounded-2xl shadow-2xl flex flex-col overflow-hidden wk-modal-scale"
          >
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-[#293241] border-b border-[#324056] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#151B26] border border-[#3D5A80] flex items-center justify-center shrink-0 text-[#98C1D9]">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-[#F1F5F9] truncate">
                    Çözgülü Örme İlmek Yapıları &amp; 2'li / 4'lü Rehber
                  </h2>
                  <p className="text-xs text-[#98C1D9] truncate">
                    11 temel çözgülü ilmek yapısının mekanik davranışı, 2'li (OV/UN) &amp; 4'lü (ÖN·OV·AR·UN) formülleri
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-[#A7B7CC] hidden sm:inline">Hedef Tarak:</span>
                <select
                  value={guideApplyBar}
                  onChange={(e) => setGuideApplyBar(e.target.value as GuideBarId | 'ALL')}
                  aria-label="Rehberden Uygulanacak Hedef Tarak"
                  className="h-8 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-xs font-mono font-bold text-[#E0FBFC] focus:outline-none focus:border-[#98C1D9]"
                >
                  <option value="ALL">Tüm Taraklar</option>
                  {displayBars.map((gbId) => (
                    <option key={gbId} value={gbId}>
                      {gbId}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setStitchGuideOpen(false)}
                  aria-label="Rehberi Kapat"
                  className="w-8 h-8 rounded-lg bg-[#151B26] border border-[#324056] text-[#A7B7CC] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Visual 4'lü vs 2'li Diagram + Category Filter */}
            <div className="px-5 py-3 bg-[#151B26] border-b border-[#253042] flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2 py-1 rounded bg-sky-950/80 border border-sky-700/60 text-sky-300 font-mono font-bold">
                  1 · ÖN (Başlangıç)
                </span>
                <span className="text-[#4F617B]">→</span>
                <span className="px-2 py-1 rounded bg-emerald-950/80 border border-emerald-700/60 text-emerald-300 font-mono font-bold">
                  2 · OV (Overlap / İğne Önü)
                </span>
                <span className="text-[#4F617B]">→</span>
                <span className="px-2 py-1 rounded bg-indigo-950/80 border border-indigo-700/60 text-indigo-300 font-mono font-bold">
                  3 · AR (Arka Dönüş)
                </span>
                <span className="text-[#4F617B]">→</span>
                <span className="px-2 py-1 rounded bg-amber-950/80 border border-amber-700/60 text-amber-300 font-mono font-bold">
                  4 · UN (Underlap / İğne Arkası)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {(['Tümü', 'Temel Örme', 'Çözgülü Örgü', 'Çift Plaka & Özel'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setGuideCategory(cat)}
                      className={`h-7 px-2.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                        guideCategory === cat
                          ? 'bg-[#3D5A80] text-[#E0FBFC] border-[#98C1D9]/60'
                          : 'bg-[#1D2432] text-[#A7B7CC] border-[#324056] hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Detailed Cards Scroll Area */}
            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              {ALL_STITCH_LOOP_MODES.filter(
                (m) => guideCategory === 'Tümü' || MODE_LABELS[m].category === guideCategory
              ).map((mode) => {
                const meta = MODE_LABELS[mode];
                return (
                  <article
                    key={mode}
                    className="bg-[#151B26] border border-[#324056] hover:border-[#4F6688] rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-14 h-12 rounded-xl bg-[#10151F] border border-[#324056] flex items-center justify-center shrink-0">
                            <StitchModeSvgIcon
                              mode={mode}
                              color="#98C1D9"
                              className="w-11 h-9"
                              animate={true}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-bold text-[#F1F5F9] truncate">
                                {meta.label}
                              </h3>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${meta.badgeClass}`}
                              >
                                {meta.shortCode}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#8EA2BA] mt-0.5">
                              {meta.category}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleApplyStitchModeFromGuide(mode)}
                          className="h-8 px-3 rounded-lg bg-[#3D5A80] hover:bg-[#4A6C96] text-[#E0FBFC] text-xs font-semibold shrink-0 cursor-pointer transition-colors"
                        >
                          {guideApplyBar === 'ALL' ? 'Tümüne Uygula' : `${guideApplyBar}'e Uygula`}
                        </button>
                      </div>

                      <p className="text-xs text-[#C8D5E5] leading-relaxed">
                        {meta.detailedMechanics}
                      </p>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="bg-[#10151F] border border-[#253042] rounded-lg p-2 space-y-0.5">
                          <div className="text-[10px] text-[#7C90AA] font-semibold">
                            4'lü Formül (ÖN·OV·AR·UN)
                          </div>
                          <div className="font-mono font-bold text-[#E0FBFC]">
                            {meta.formula}
                          </div>
                          <div className="font-mono text-[10px] text-[#98C1D9]">
                            Örn: {meta.example4Step}
                          </div>
                        </div>
                        <div className="bg-[#10151F] border border-[#253042] rounded-lg p-2 space-y-0.5">
                          <div className="text-[10px] text-[#7C90AA] font-semibold">
                            2'li Formül (OV / UN)
                          </div>
                          <div className="font-mono font-bold text-emerald-300">
                            {meta.formula2Step}
                          </div>
                          <div className="font-mono text-[10px] text-[#98C1D9]">
                            Örn: {meta.example2Step}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#253042] flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#8EA2BA] truncate">
                        <strong className="text-[#C8D5E5]">Kullanım:</strong> {meta.usageArea}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCodeWriterType('2_step');
                          setCodeWriterInput(meta.example2Step);
                          setCodeWriterOpen(true);
                          setStitchGuideOpen(false);
                        }}
                        className="text-[#98C1D9] hover:text-[#E0FBFC] font-mono font-semibold shrink-0 cursor-pointer"
                      >
                        Koda Aktar →
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </CadWorkspaceLayout>
  );
};
