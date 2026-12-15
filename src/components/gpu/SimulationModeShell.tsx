import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  ActiveTab,
  GuideBarConfig,
  GuideBarId,
  MachineProfile,
  PatternData,
  PatternRow,
  SafetyConfig,
} from '../../types';
import { SimulationTab } from '../SimulationTab';
import { GUIDE_BAR_IDS, getPatternNeedleSpan } from './gpuUtils';
import { Layers, Cpu, Box, Cog, Lock, ArrowRight, Eye, EyeOff, Focus } from 'lucide-react';

const Gpu2DFabricViewport = lazy(() =>
  import('./Gpu2DFabricViewport').then((m) => ({ default: m.Gpu2DFabricViewport }))
);
const Fabric3DViewer = lazy(() =>
  import('./Fabric3DViewer').then((m) => ({ default: m.Fabric3DViewer }))
);
const NeedleKinematics3DViewer = lazy(() =>
  import('./NeedleKinematics3DViewer').then((m) => ({ default: m.NeedleKinematics3DViewer }))
);

type RenderEngineMode = 'cpu2d' | 'gpu2d' | 'fabric3d' | 'kinematics3d';

interface SimulationModeShellProps {
  pattern: PatternData;
  onChangeGuideBar: (id: GuideBarId, updated: GuideBarConfig) => void;
  onChangeRows: (newRows: PatternRow[]) => void;
  onChangeSafety?: (updatedSafety: SafetyConfig) => void;
  onChangeMachine?: (updatedMachine: MachineProfile) => void;
  onOpenSafetySettings?: () => void;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  fabricWidthCm: number;
  onChangeFabricWidth: (widthCm: number) => void;
  canUse3D: boolean;
  onOpenPricing?: () => void;
}

const GpuLoader = () => (
  <div className="w-full h-[560px] bg-[#0B1120] border border-slate-800 rounded-xl flex items-center justify-center text-xs text-slate-300">
    <div className="flex items-center gap-2.5 bg-[#0F172A] border border-slate-800 px-4 py-2.5 rounded-lg">
      <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-700 border-t-sky-500 animate-spin" />
      <span>WebGL2 GPU sahnesi hazırlanıyor...</span>
    </div>
  </div>
);

export const SimulationModeShell: React.FC<SimulationModeShellProps> = ({
  pattern,
  onChangeGuideBar,
  onChangeRows,
  onChangeSafety,
  onChangeMachine,
  onOpenSafetySettings,
  activeTab,
  setActiveTab,
  onToggleFullscreen,
  isFullscreen,
  fabricWidthCm,
  onChangeFabricWidth,
  canUse3D,
  onOpenPricing,
}) => {
  const [engineMode, setEngineMode] = useState<RenderEngineMode>('cpu2d');
  const [soloMode, setSoloMode] = useState<boolean>(false);
  const [visibleBars, setVisibleBars] = useState<Record<GuideBarId, boolean>>({
    GB1: true,
    GB2: true,
    GB3: true,
    GB4: true,
    GB5: true,
    GB6: true,
  });

  const needleSpan = useMemo(() => getPatternNeedleSpan(pattern), [pattern]);

  const modes: {
    id: RenderEngineMode;
    label: string;
    icon: React.ReactNode;
    requires3D?: boolean;
  }[] = [
    { id: 'cpu2d', label: '2D Standart & Planlayıcı', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'gpu2d', label: 'GPU 2D (WebGL2)', icon: <Cpu className="w-3.5 h-3.5" /> },
    { id: 'fabric3d', label: '3D Kumaş & İlmek', icon: <Box className="w-3.5 h-3.5" />, requires3D: true },
    {
      id: 'kinematics3d',
      label: '3D Tarak (GB1–GB6) & İğne',
      icon: <Cog className="w-3.5 h-3.5" />,
      requires3D: true,
    },
  ];

  const handleToggleBar = (gbId: GuideBarId) => {
    const cfg = pattern.guideBars?.[gbId];
    if (!cfg) return;

    // If the guide bar is inactive in machine config, activate it and make it visible
    if (!cfg.active) {
      onChangeGuideBar(gbId, { ...cfg, active: true });
      if (soloMode) {
        setVisibleBars({
          GB1: gbId === 'GB1',
          GB2: gbId === 'GB2',
          GB3: gbId === 'GB3',
          GB4: gbId === 'GB4',
          GB5: gbId === 'GB5',
          GB6: gbId === 'GB6',
        });
      } else {
        setVisibleBars((prev) => ({ ...prev, [gbId]: true }));
      }
      return;
    }

    if (soloMode) {
      setVisibleBars({
        GB1: gbId === 'GB1',
        GB2: gbId === 'GB2',
        GB3: gbId === 'GB3',
        GB4: gbId === 'GB4',
        GB5: gbId === 'GB5',
        GB6: gbId === 'GB6',
      });
    } else {
      setVisibleBars((prev) => ({ ...prev, [gbId]: prev[gbId] === false }));
    }
  };

  const handleShowAllBars = () => {
    setSoloMode(false);
    setVisibleBars({
      GB1: true,
      GB2: true,
      GB3: true,
      GB4: true,
      GB5: true,
      GB6: true,
    });
  };

  const handleHideAllBars = () => {
    setSoloMode(false);
    setVisibleBars({
      GB1: false,
      GB2: false,
      GB3: false,
      GB4: false,
      GB5: false,
      GB6: false,
    });
  };

  const activeVisibleCount = GUIDE_BAR_IDS.filter(
    (id) => pattern.guideBars?.[id]?.active && visibleBars[id] !== false
  ).length;
  const totalActiveCount = GUIDE_BAR_IDS.filter((id) => pattern.guideBars?.[id]?.active).length;

  const isLocked = (engineMode === 'fabric3d' || engineMode === 'kinematics3d') && !canUse3D;

  return (
    <div className="w-full">
      {/* Compact GPU / 3D Mode Switcher + Unified Guide Bar (Tarak GB1–GB6) Selector */}
      <div className="max-w-[1600px] mx-auto px-2 sm:px-3 pt-2.5 pb-1 space-y-1.5">
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {modes.map((m) => {
              const active = engineMode === m.id;
              const locked = Boolean(m.requires3D && !canUse3D);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setEngineMode(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'bg-[#0B1120] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                  {locked && <Lock className="w-3 h-3 text-amber-400" />}
                </button>
              );
            })}
          </div>
          <div className="hidden lg:flex items-center gap-2 text-[11px] font-mono text-slate-400">
            <span>
              Desen: <strong className="text-slate-200">{pattern.title}</strong>
            </span>
            <span className="text-slate-700">|</span>
            <span>{needleSpan} iğne</span>
            <span className="text-slate-700">|</span>
            <span>{pattern.rows.length} kurs</span>
          </div>
        </div>

        {/* Unified Guide Bar Selector across ALL 4 Simulation Screens */}
        <div className="bg-[#0B1120] border border-slate-800/90 rounded-xl px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1 pr-1">
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              <span>Tarak Seçimi:</span>
            </span>

            {GUIDE_BAR_IDS.map((gbId) => {
              const cfg = pattern.guideBars?.[gbId];
              const isActive = Boolean(cfg?.active);
              const isVisible = isActive && visibleBars[gbId] !== false;

              return (
                <button
                  key={gbId}
                  type="button"
                  onClick={() => handleToggleBar(gbId)}
                  title={
                    !isActive
                      ? `${gbId} şu an pasif — tıklayarak aktif et ve göster`
                      : soloMode
                      ? `Yalnızca ${gbId} tarağını izole et`
                      : isVisible
                      ? `${gbId} (${cfg?.name || gbId}) gizle`
                      : `${gbId} (${cfg?.name || gbId}) göster`
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    !isActive
                      ? 'bg-slate-950/60 border-slate-800/80 text-slate-500 hover:border-slate-700 hover:text-slate-300'
                      : isVisible
                      ? 'bg-slate-900 border-slate-600 text-white shadow-sm'
                      : 'bg-slate-950/80 border-slate-800 text-slate-500 line-through opacity-70 hover:opacity-100'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20"
                    style={{
                      backgroundColor: isActive ? cfg?.color || '#38bdf8' : '#334155',
                      opacity: isVisible ? 1 : 0.35,
                    }}
                  />
                  <span>{gbId}</span>
                  {!isActive && (
                    <span className="text-[9px] font-sans uppercase text-slate-500">Pasif</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSoloMode((v) => !v)}
              title="Aktifken bir tarağa tıkladığınızda yalnızca o tarak tek başına gösterilir"
              className={`px-2 py-1 rounded-md font-semibold flex items-center gap-1 border transition-colors cursor-pointer ${
                soloMode
                  ? 'bg-amber-600/20 border-amber-500/70 text-amber-200'
                  : 'bg-[#0F172A] border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              <Focus className="w-3 h-3" />
              <span>Tekli İzole</span>
            </button>

            <button
              type="button"
              onClick={handleShowAllBars}
              className="px-2 py-1 rounded-md bg-[#0F172A] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 font-semibold cursor-pointer"
            >
              Tümü ({activeVisibleCount}/{totalActiveCount})
            </button>

            <button
              type="button"
              onClick={handleHideAllBars}
              title="Tüm tarakları gizle"
              className="p-1 rounded-md bg-[#0F172A] border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Render Selected Mode */}
      {engineMode === 'cpu2d' ? (
        <SimulationTab
          pattern={pattern}
          onChangeGuideBar={onChangeGuideBar}
          onChangeRows={onChangeRows}
          onChangeSafety={onChangeSafety}
          onChangeMachine={onChangeMachine}
          onOpenSafetySettings={onOpenSafetySettings || (() => {})}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          onToggleFullscreen={onToggleFullscreen}
          isFullscreen={isFullscreen}
          fabricWidthCm={fabricWidthCm}
          onChangeFabricWidth={onChangeFabricWidth}
          externalVisibleBars={visibleBars}
          onExternalVisibleBarsChange={setVisibleBars}
        />
      ) : (
        <div className="max-w-[1600px] mx-auto px-2 sm:px-3 py-2">
          {isLocked ? (
            <div className="w-full h-[520px] bg-[#0F172A] border border-slate-800 rounded-xl flex flex-col items-center justify-center p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-amber-950/60 border border-amber-700/60 flex items-center justify-center text-amber-400">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="text-lg font-bold text-white">
                  3D Kumaş ve Tarak Kinematik Yetkisi Gerekiyor
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Mevcut hesabınızda 3D GPU modülleri kapalıdır. Profesyonel 3D CAD paketine geçerek veya yöneticinizden 3D modül yetkisi talep ederek bu ekranları açabilirsiniz.
                </p>
              </div>
              {onOpenPricing && (
                <button
                  type="button"
                  onClick={onOpenPricing}
                  className="px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <span>Paketleri İncele</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <Suspense fallback={<GpuLoader />}>
              {engineMode === 'gpu2d' && (
                <Gpu2DFabricViewport
                  pattern={pattern}
                  visibleBars={visibleBars}
                  onToggleBar={handleToggleBar}
                />
              )}
              {engineMode === 'fabric3d' && (
                <Fabric3DViewer
                  pattern={pattern}
                  visibleBars={visibleBars}
                  onToggleBar={handleToggleBar}
                />
              )}
              {engineMode === 'kinematics3d' && (
                <NeedleKinematics3DViewer
                  pattern={pattern}
                  visibleBars={visibleBars}
                  onToggleBar={handleToggleBar}
                />
              )}
            </Suspense>
          )}
        </div>
      )}
    </div>
  );
};
