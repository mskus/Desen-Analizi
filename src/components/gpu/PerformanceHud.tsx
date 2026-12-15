import React, { useEffect, useState } from 'react';
import { Activity, ChevronLeft, ChevronRight } from 'lucide-react';
import { detectGpuCapability } from './gpuUtils';
import { probeWebGpuSupport } from './webgpu2dRenderer';

interface PerformanceHudProps {
  visible?: boolean;
  onToggleVisible?: (visible: boolean) => void;
}

interface RealPerfSnapshot {
  fps: number;
  frameMs: number;
  jsHeapMb: number | null;
  logicalCores: number | null;
  gpuBackend: string;
  gpuName: string;
}

export const PerformanceHud: React.FC<PerformanceHudProps> = ({
  visible = true,
  onToggleVisible,
}) => {
  const [collapsed, setCollapsed] = useState(!visible);
  const [snapshot, setSnapshot] = useState<RealPerfSnapshot>(() => {
    const webgl = detectGpuCapability();
    const cores =
      typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
        ? navigator.hardwareConcurrency
        : null;
    return {
      fps: 0,
      frameMs: 0,
      jsHeapMb: null,
      logicalCores: cores,
      gpuBackend: webgl.supported ? 'WebGL2' : 'Canvas 2D',
      gpuName: webgl.rendererName || 'Bilinmiyor',
    };
  });

  useEffect(() => {
    setCollapsed(!visible);
  }, [visible]);

  useEffect(() => {
    let active = true;
    probeWebGpuSupport()
      .then((info) => {
        if (!active) return;
        if (info.supported) {
          setSnapshot((prev) => ({
            ...prev,
            gpuBackend: 'WebGPU',
            gpuName: info.adapterName || prev.gpuName,
          }));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Real requestAnimationFrame FPS & frame duration sampling (lightweight, UI update every 450ms)
  useEffect(() => {
    if (collapsed) return;

    let rafId = 0;
    let frameCount = 0;
    let windowStart = performance.now();
    let lastFrameTime = windowStart;
    let accumFrameMs = 0;

    const tick = (now: number) => {
      const dt = now - lastFrameTime;
      lastFrameTime = now;
      if (dt > 0 && dt < 1000) {
        frameCount++;
        accumFrameMs += dt;
      }

      const elapsed = now - windowStart;
      if (elapsed >= 450 && frameCount > 0) {
        const realFps = Math.round((frameCount * 1000) / elapsed);
        const avgMs = Math.round((accumFrameMs / frameCount) * 10) / 10;

        // Read Chrome/Edge performance.memory ONLY if genuinely exposed by browser
        const perfMem = (performance as Performance & { memory?: { usedJSHeapSize?: number } })
          .memory;
        const jsHeapMb =
          perfMem && typeof perfMem.usedJSHeapSize === 'number'
            ? Math.round(perfMem.usedJSHeapSize / (1024 * 1024))
            : null;

        setSnapshot((prev) => ({
          ...prev,
          fps: realFps,
          frameMs: avgMs,
          jsHeapMb,
        }));

        frameCount = 0;
        accumFrameMs = 0;
        windowStart = now;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [collapsed]);

  const handleToggle = () => {
    const nextCollapsed = !collapsed;
    setCollapsed(nextCollapsed);
    onToggleVisible?.(!nextCollapsed);
  };

  const fpsColor =
    snapshot.fps >= 50
      ? 'text-emerald-400'
      : snapshot.fps >= 28
      ? 'text-amber-400'
      : snapshot.fps > 0
      ? 'text-rose-400'
      : 'text-slate-400';

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={handleToggle}
        title="Performans Göstergesini Aç (FPS / CPU / GPU)"
        className="fixed right-0 top-20 z-30 bg-[#0B1120]/90 hover:bg-[#111827] border border-r-0 border-slate-700/90 rounded-l-lg px-1.5 py-2 text-slate-300 hover:text-white shadow-lg flex flex-col items-center gap-1 cursor-pointer backdrop-blur-sm"
      >
        <ChevronLeft className="w-3.5 h-3.5 text-sky-400" />
        <Activity className="w-3.5 h-3.5" />
      </button>
    );
  }

  return (
    <aside
      aria-label="Performans Paneli"
      className="fixed right-2 top-16 z-30 w-[166px] bg-[#0B1120]/92 backdrop-blur-md border border-slate-700/80 rounded-lg shadow-xl text-[11px] text-slate-200 select-none"
    >
      <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-800">
        <div className="flex items-center gap-1.5 font-semibold text-slate-200">
          <Activity className="w-3 h-3 text-sky-400 shrink-0" />
          <span>Performans</span>
        </div>
        <button
          type="button"
          onClick={handleToggle}
          title="Paneli Gizle"
          className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="px-2.5 py-2 space-y-1.5 font-mono">
        {/* Real FPS */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-400 font-sans">FPS</span>
          <span className={`font-bold tabular-nums ${fpsColor}`}>
            {snapshot.fps > 0 ? `${snapshot.fps} FPS` : 'Ölçülüyor'}
          </span>
        </div>

        {snapshot.frameMs > 0 && (
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="text-slate-500 font-sans">Kare Süresi</span>
            <span className="text-slate-300 tabular-nums">{snapshot.frameMs.toFixed(1)} ms</span>
          </div>
        )}

        <div className="border-t border-slate-800/80 pt-1.5 space-y-1">
          {/* CPU Utilization — Honest browser API reporting (never faked!) */}
          <div
            className="flex items-center justify-between gap-1"
            title="Tarayıcı güvenlik kısıtı nedeniyle işletim sistemi CPU yüzdesine doğrudan erişilemez"
          >
            <span className="text-slate-400 font-sans">CPU</span>
            <span className="text-[10px] text-slate-400 font-sans">Desteklenmiyor</span>
          </div>
          {snapshot.logicalCores !== null && (
            <div className="flex items-center justify-between gap-1 text-[10px]">
              <span className="text-slate-500 font-sans">Çekirdek</span>
              <span className="text-slate-300 tabular-nums">{snapshot.logicalCores} izlek</span>
            </div>
          )}

          {/* GPU Utilization — Honest browser API reporting (never faked!) */}
          <div
            className="flex items-center justify-between gap-1 pt-0.5"
            title={`Aktif Grafik API: ${snapshot.gpuBackend} (${snapshot.gpuName}). Tarayıcılar donanım GPU kullanım yüzdesini paylaşmaz.`}
          >
            <span className="text-slate-400 font-sans">GPU</span>
            <span className="text-[10px] text-slate-400 font-sans">Mevcut değil</span>
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span className="text-slate-500 font-sans">Motor</span>
            <span className="text-sky-300 truncate max-w-[92px]" title={snapshot.gpuName}>
              {snapshot.gpuBackend}
            </span>
          </div>

          {snapshot.jsHeapMb !== null && (
            <div className="flex items-center justify-between gap-1 text-[10px]">
              <span className="text-slate-500 font-sans">JS Bellek</span>
              <span className="text-slate-300 tabular-nums">{snapshot.jsHeapMb} MB</span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
