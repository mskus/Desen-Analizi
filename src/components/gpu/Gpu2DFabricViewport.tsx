import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GuideBarId, PatternData, SimulationWorkspacePrefs } from '../../types';
import {
  buildBarYarnStrands,
  detectGpuCapability,
  disposeObject3D,
} from './gpuUtils';
import { Cpu, ZoomIn, ZoomOut, Maximize2, Sun, Moon, AlertTriangle } from 'lucide-react';
import { getActiveCanvasColorHex, isActiveThemeLight } from '../../utils/themePalettes';

interface Gpu2DFabricViewportProps {
  pattern: PatternData;
  visibleBars: Record<GuideBarId, boolean>;
  onToggleBar?: (gbId: GuideBarId) => void;
  repeatX?: number;
  repeatY?: number;
  onChangeRepeatX?: (val: number) => void;
  onChangeRepeatY?: (val: number) => void;
  simPrefs?: SimulationWorkspacePrefs;
  onChangeSimPrefs?: (partial: Partial<SimulationWorkspacePrefs>) => void;
  onRegisterCanvasCapture?: (getter: (() => HTMLCanvasElement | null) | null) => void;
}

export const Gpu2DFabricViewport: React.FC<Gpu2DFabricViewportProps> = ({
  pattern,
  visibleBars,
  repeatX = 2,
  repeatY = 2,
  onChangeRepeatX,
  onChangeRepeatY,
  simPrefs,
  onChangeSimPrefs,
  onRegisterCanvasCapture,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const captureCbRef = useRef(onRegisterCanvasCapture);
  captureCbRef.current = onRegisterCanvasCapture;
  const [gpuInfo] = useState(() => detectGpuCapability());
  const [contextLost, setContextLost] = useState(false);
  const [internalLightBackdrop, setInternalLightBackdrop] = useState(
    simPrefs?.gpu2dLightBackdrop ?? false
  );
  const lightBackdrop = simPrefs?.gpu2dLightBackdrop ?? internalLightBackdrop;
  const setLightBackdrop = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(lightBackdrop) : updater;
    setInternalLightBackdrop(next);
    onChangeSimPrefs?.({ gpu2dLightBackdrop: next });
  };

  const [internalRx, setInternalRx] = useState(Math.max(1, Math.min(4, repeatX)));
  const [internalRy, setInternalRy] = useState(Math.max(1, Math.min(4, repeatY)));
  const rx = onChangeRepeatX ? Math.max(1, Math.min(4, repeatX)) : internalRx;
  const ry = onChangeRepeatY ? Math.max(1, Math.min(4, repeatY)) : internalRy;
  const setRx = (v: number) => (onChangeRepeatX ? onChangeRepeatX(v) : setInternalRx(v));
  const setRy = (v: number) => (onChangeRepeatY ? onChangeRepeatY(v) : setInternalRy(v));

  const [internalZoomFactor, setInternalZoomFactor] = useState(simPrefs?.gpu2dZoomFactor ?? 1);
  const zoomFactor = simPrefs?.gpu2dZoomFactor ?? internalZoomFactor;
  const setZoomFactor = (updater: number | ((prev: number) => number)) => {
    const raw = typeof updater === 'function' ? updater(zoomFactor) : updater;
    const next = Math.round(Math.max(0.4, Math.min(14, raw)) * 100) / 100;
    setInternalZoomFactor(next);
    onChangeSimPrefs?.({ gpu2dZoomFactor: next });
  };

  const panOffsetRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(zoomFactor);
  zoomRef.current = zoomFactor;
  const updateFrustumRef = useRef<(() => void) | null>(null);
  const prevFitKeyRef = useRef<string>(`${pattern.id}_${rx}_${ry}`);

  const backdropStyle = simPrefs?.canvasBackdropStyle || 'dots_grid';
  const stepInterval = simPrefs?.canvasStepInterval || 1;

  const built = useMemo(
    () => buildBarYarnStrands(pattern, rx, ry, visibleBars, 1.05),
    [pattern, rx, ry, visibleBars]
  );

  // Reset pan & zoom ONLY when pattern or repeats change after mount (NOT on tab return!)
  useEffect(() => {
    const nextKey = `${pattern.id}_${rx}_${ry}`;
    if (prevFitKeyRef.current !== nextKey) {
      prevFitKeyRef.current = nextKey;
      panOffsetRef.current = { x: 0, y: 0 };
      zoomRef.current = 1;
      setZoomFactor(1);
    }
  }, [pattern.id, rx, ry]);

  // Apply zoom button updates immediately to the active OrthographicCamera
  useEffect(() => {
    zoomRef.current = zoomFactor;
    if (updateFrustumRef.current) {
      updateFrustumRef.current();
    }
  }, [zoomFactor]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !gpuInfo.supported) return;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(420, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !gpuInfo.isSoftwareRenderer,
      powerPreference: 'high-performance',
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, gpuInfo.isSoftwareRenderer ? 1 : 2)
    );
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(
      lightBackdrop ? '#EAEAE6' : getActiveCanvasColorHex()
    );

    const { bounds } = built;
    const fitW = Math.max(8, bounds.width + 2.5);
    const fitH = Math.max(8, bounds.height + 2.5);

    const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
    camera.position.set(bounds.centerX, bounds.centerY, 35);
    camera.lookAt(bounds.centerX, bounds.centerY, 0);

    // Crisp bright 2D CAD illumination
    scene.add(new THREE.HemisphereLight('#ffffff', '#334155', 1.0));
    const dirLight = new THREE.DirectionalLight('#f8fafc', 0.72);
    dirLight.position.set(bounds.centerX + 12, bounds.centerY + 20, 32);
    scene.add(dirLight);

    const group = new THREE.Group();
    scene.add(group);

    // Subtle needle & course reference grid matching selected canvasBackdropStyle & stepInterval
    if (backdropStyle !== 'clean_solid') {
      const isLightSurface = lightBackdrop || isActiveThemeLight();
      const stride = Math.max(1, stepInterval);
      const colStart = Math.floor(bounds.minX);
      const colEnd = Math.ceil(bounds.maxX);
      const rowStart = Math.floor(bounds.minY);
      const rowEnd = Math.ceil(bounds.maxY);

      if (backdropStyle === 'dots_only') {
        const dotPoints: THREE.Vector3[] = [];
        for (let x = colStart; x <= colEnd; x += stride) {
          for (let y = rowStart; y <= rowEnd; y += stride) {
            dotPoints.push(new THREE.Vector3(x - 0.08, y, -2));
            dotPoints.push(new THREE.Vector3(x + 0.08, y, -2));
            dotPoints.push(new THREE.Vector3(x, y - 0.08, -2));
            dotPoints.push(new THREE.Vector3(x, y + 0.08, -2));
          }
        }
        const dotGeo = new THREE.BufferGeometry().setFromPoints(dotPoints);
        const dotMat = new THREE.LineBasicMaterial({
          color: isLightSurface ? '#94a3b8' : '#475569',
          transparent: true,
          opacity: 0.55,
        });
        group.add(new THREE.LineSegments(dotGeo, dotMat));
      } else {
        const linePoints: THREE.Vector3[] = [];
        const baseColStep = colEnd - colStart > 140 ? 4 : colEnd - colStart > 70 ? 2 : 1;
        const baseRowStep = rowEnd - rowStart > 90 ? 4 : rowEnd - rowStart > 45 ? 2 : 1;
        const colStep =
          backdropStyle === 'fine_millimeter' ? baseColStep : Math.max(baseColStep, stride);
        const rowStep =
          backdropStyle === 'fine_millimeter' ? baseRowStep : Math.max(baseRowStep, stride);

        for (let x = colStart; x <= colEnd; x += colStep) {
          linePoints.push(new THREE.Vector3(x, bounds.minY - 0.5, -2));
          linePoints.push(new THREE.Vector3(x, bounds.maxY + 0.5, -2));
        }
        if (backdropStyle !== 'needle_columns') {
          for (let y = rowStart; y <= rowEnd; y += rowStep) {
            linePoints.push(new THREE.Vector3(bounds.minX - 0.5, y, -2));
            linePoints.push(new THREE.Vector3(bounds.maxX + 0.5, y, -2));
          }
        }
        const gridGeo = new THREE.BufferGeometry().setFromPoints(linePoints);
        const gridMat = new THREE.LineBasicMaterial({
          color: isLightSurface ? '#cbd5e1' : '#334155',
          transparent: true,
          opacity: backdropStyle === 'fine_millimeter' ? 0.52 : 0.36,
        });
        group.add(new THREE.LineSegments(gridGeo, gridMat));
      }
    }

    // GPU Instanced Yarn Segments + Stitch Nodes per Guide Bar (100% of needles & courses!)
    const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 6, 1);
    const unitNode = new THREE.SphereGeometry(1, 6, 6);
    const dummy = new THREE.Object3D();
    const upVec = new THREE.Vector3(0, 1, 0);
    const dirVec = new THREE.Vector3();
    const midVec = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();

    built.bars.forEach((bar) => {
      let segCount = 0;
      let nodeCount = 0;
      bar.strands.forEach((strand) => {
        segCount += Math.max(0, strand.length - 1);
        nodeCount += strand.length;
      });
      if (segCount === 0) return;

      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(bar.color),
        roughness: 0.58,
        metalness: 0.05,
        transparent: bar.opacity < 0.99,
        opacity: bar.opacity,
      });

      const segMesh = new THREE.InstancedMesh(unitCyl, mat, segCount);
      const nodeMesh = new THREE.InstancedMesh(unitNode, mat, nodeCount);
      segMesh.frustumCulled = false;
      nodeMesh.frustumCulled = false;

      let sIdx = 0;
      let nIdx = 0;

      bar.strands.forEach((strand) => {
        for (let i = 0; i < strand.length; i++) {
          const pt = strand[i];
          dummy.position.set(pt.x, pt.y, bar.zLayer * 0.45 + (pt.isSkip ? -0.1 : 0.08));
          dummy.quaternion.identity();
          const r = pt.isSkip ? bar.radius * 0.65 : bar.radius * 1.15;
          dummy.scale.set(r, r, r * 0.6);
          dummy.updateMatrix();
          nodeMesh.setMatrixAt(nIdx++, dummy.matrix);

          if (i < strand.length - 1) {
            const nxt = strand[i + 1];
            p1.set(pt.x, pt.y, bar.zLayer * 0.45);
            p2.set(nxt.x, nxt.y, bar.zLayer * 0.45);
            dirVec.subVectors(p2, p1);
            const len = dirVec.length();
            midVec.addVectors(p1, p2).multiplyScalar(0.5);

            dummy.position.copy(midVec);
            if (len > 0.0001) {
              dummy.quaternion.setFromUnitVectors(upVec, dirVec.normalize());
            } else {
              dummy.quaternion.identity();
            }
            const segR = pt.isSkip || nxt.isSkip ? bar.radius * 0.72 : bar.radius * 1.05;
            dummy.scale.set(segR, Math.max(0.01, len), segR * 0.7);
            dummy.updateMatrix();
            segMesh.setMatrixAt(sIdx++, dummy.matrix);
          }
        }
      });

      segMesh.instanceMatrix.needsUpdate = true;
      nodeMesh.instanceMatrix.needsUpdate = true;
      group.add(segMesh);
      group.add(nodeMesh);
    });

    const updateCameraFrustum = () => {
      const curW = Math.max(300, container.clientWidth);
      const curH = Math.max(420, container.clientHeight);
      const curAspect = curW / curH;

      // Exact aspect-aware fit so 100% of pattern width AND height are visible at zoom = 1
      const fitHalfH = Math.max(fitH * 0.54, (fitW * 0.54) / curAspect) / zoomRef.current;
      const fitHalfW = fitHalfH * curAspect;

      camera.left = -fitHalfW;
      camera.right = fitHalfW;
      camera.top = fitHalfH;
      camera.bottom = -fitHalfH;

      const cx = bounds.centerX + panOffsetRef.current.x;
      const cy = bounds.centerY + panOffsetRef.current.y;
      camera.position.set(cx, cy, 35);
      camera.lookAt(cx, cy, 0);
      camera.updateProjectionMatrix();
      renderer.setSize(curW, curH);
      renderer.render(scene, camera);
    };

    updateFrustumRef.current = updateCameraFrustum;
    updateCameraFrustum();

    // Pan & Zoom interactions
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      const worldPerPx = (camera.right - camera.left) / Math.max(1, container.clientWidth);
      panOffsetRef.current.x -= dx * worldPerPx;
      panOffsetRef.current.y += dy * worldPerPx;
      updateCameraFrustum();
    };
    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.14 : 0.88;
      const next = Math.max(0.4, Math.min(14, zoomRef.current * factor));
      zoomRef.current = next;
      setZoomFactor(next);
      updateCameraFrustum();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resizeObserver = new ResizeObserver(() => updateCameraFrustum());
    resizeObserver.observe(container);

    const themeObserver = new MutationObserver(() => {
      if (!lightBackdrop) {
        scene.background = new THREE.Color(getActiveCanvasColorHex());
        renderer.render(scene, camera);
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-wk-theme', 'data-wk-mode'],
    });

    captureCbRef.current?.(() => {
      renderer.render(scene, camera);
      return renderer.domElement;
    });

    return () => {
      updateFrustumRef.current = null;
      resizeObserver.disconnect();
      themeObserver.disconnect();
      captureCbRef.current?.(null);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      unitCyl.dispose();
      unitNode.dispose();
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, [built, lightBackdrop, backdropStyle, stepInterval, gpuInfo]);

  if (!gpuInfo.supported || contextLost) {
    return (
      <div className="w-full h-[calc(100vh-140px)] lg:h-[calc(100vh-58px)] min-h-[440px] bg-transparent flex flex-col items-center justify-center p-6 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-amber-400" />
        <div className="text-sm font-bold text-[#F1F5F9]">
          {contextLost ? '2D Görünüm Bağlamı Yenileniyor' : '2D Donanım Hızlandırma Kullanılamıyor'}
        </div>
        <p className="text-xs text-[#A7B7CC] max-w-md">
          Tarayıcı donanım hızlandırma ayarlarını kontrol edin veya Kumaş 2D görünümüne geçin.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[calc(100vh-140px)] lg:h-[calc(100vh-58px)] min-h-[440px] bg-transparent overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top-Left Compact Spec Badge */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 bg-[#1D2432]/92 border border-[#324056] rounded-lg px-3 py-1.5 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-[#98C1D9]">
          <Cpu className="w-3.5 h-3.5" />
          <span>Vektör 2D</span>
        </span>
        <span className="text-[#4F617B]">·</span>
        <span className="font-mono text-[#F1F5F9] tabular-nums">
          {built.totalCols} iğne × {built.totalCourses} kurs
        </span>
        <span className="hidden md:inline text-[#4F617B]">·</span>
        <span className="hidden md:inline font-mono text-[11px] text-[#A7B7CC] tabular-nums">
          {built.totalSegments.toLocaleString('tr-TR')} segment
        </span>
      </div>

      {/* Bottom Unified Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 max-w-[96%] flex flex-wrap items-center justify-center gap-2 bg-[#1D2432]/95 border border-[#324056] rounded-xl px-3 py-2 text-xs shadow-2xl">
        <div className="flex items-center gap-1 text-[#A7B7CC]">
          <span className="text-[11px] text-[#7C90AA]">X:</span>
          {[1, 2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setRx(n)}
              className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                rx === n ? 'bg-[#3D5A80] text-[#E0FBFC]' : 'bg-[#151B26] text-[#A7B7CC] hover:text-white'
              }`}
            >
              {n}x
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 text-[#A7B7CC]">
          <span className="text-[11px] text-[#7C90AA]">Y:</span>
          {[1, 2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setRy(n)}
              className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                ry === n ? 'bg-[#3D5A80] text-[#E0FBFC]' : 'bg-[#151B26] text-[#A7B7CC] hover:text-white'
              }`}
            >
              {n}x
            </button>
          ))}
        </div>

        <span className="text-[#324056]">|</span>

        <button
          type="button"
          onClick={() => setZoomFactor((z) => Math.min(14, z * 1.25))}
          title="Yakınlaştır"
          className="p-1.5 rounded bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] cursor-pointer transition-colors"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <span className="font-mono text-[11px] text-[#F1F5F9] min-w-[44px] text-center tabular-nums">
          {Math.round(zoomFactor * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoomFactor((z) => Math.max(0.4, z * 0.8))}
          title="Uzaklaştır"
          className="p-1.5 rounded bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] cursor-pointer transition-colors"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            panOffsetRef.current = { x: 0, y: 0 };
            zoomRef.current = 1;
            setZoomFactor(1);
            if (updateFrustumRef.current) updateFrustumRef.current();
          }}
          className="px-2.5 py-1 rounded bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
        >
          <Maximize2 className="w-3 h-3" />
          <span>Tam Sığdır</span>
        </button>

        <button
          type="button"
          onClick={() => setLightBackdrop((v) => !v)}
          title={lightBackdrop ? 'Koyu Zemin' : 'Açık Teknik Zemin'}
          className="p-1.5 rounded bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] cursor-pointer transition-colors"
        >
          {lightBackdrop ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};
