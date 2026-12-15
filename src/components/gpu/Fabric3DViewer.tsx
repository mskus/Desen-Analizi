import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Fabric3DCameraPreset,
  Fabric3DRenderStyle,
  GuideBarId,
  PatternData,
  SimulationWorkspacePrefs,
} from '../../types';
import {
  buildTexMindFabricGeometries,
  computeFitCameraDistance,
  createYarnTwistBumpTexture,
  detectGpuCapability,
  disposeObject3D,
  PatternBounds2D,
} from './gpuUtils';
import {
  Box,
  Maximize2,
  Sun,
  Moon,
  RefreshCw,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { getActiveCanvasColorHex, isActiveThemeLight } from '../../utils/themePalettes';

interface Fabric3DViewerProps {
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

type CameraPreset = Fabric3DCameraPreset;
type TexMindRenderStyle = Fabric3DRenderStyle;

export const Fabric3DViewer: React.FC<Fabric3DViewerProps> = ({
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

  const [internalRenderStyle, setInternalRenderStyle] = useState<TexMindRenderStyle>(
    simPrefs?.fabric3dRenderStyle ?? 'realistic'
  );
  const renderStyle: TexMindRenderStyle = simPrefs?.fabric3dRenderStyle ?? internalRenderStyle;
  const setRenderStyle = (val: TexMindRenderStyle) => {
    setInternalRenderStyle(val);
    onChangeSimPrefs?.({ fabric3dRenderStyle: val });
  };

  const [internalRx, setInternalRx] = useState(Math.max(1, Math.min(4, repeatX)));
  const [internalRy, setInternalRy] = useState(Math.max(1, Math.min(4, repeatY)));
  const rx = onChangeRepeatX ? Math.max(1, Math.min(4, repeatX)) : internalRx;
  const ry = onChangeRepeatY ? Math.max(1, Math.min(4, repeatY)) : internalRy;
  const setRx = (v: number) => (onChangeRepeatX ? onChangeRepeatX(v) : setInternalRx(v));
  const setRy = (v: number) => (onChangeRepeatY ? onChangeRepeatY(v) : setInternalRy(v));

  const [internalThickness, setInternalThickness] = useState(simPrefs?.fabric3dThickness ?? 1.12);
  const thickness = simPrefs?.fabric3dThickness ?? internalThickness;
  const setThickness = (val: number) => {
    setInternalThickness(val);
    onChangeSimPrefs?.({ fabric3dThickness: val });
  };

  const [internalZDepth, setInternalZDepth] = useState(simPrefs?.fabric3dZDepth ?? 1.2);
  const zDepth = simPrefs?.fabric3dZDepth ?? internalZDepth;
  const setZDepth = (val: number) => {
    setInternalZDepth(val);
    onChangeSimPrefs?.({ fabric3dZDepth: val });
  };

  const [internalLightAngle, setInternalLightAngle] = useState(simPrefs?.fabric3dLightAngle ?? 42);
  const lightAngle = simPrefs?.fabric3dLightAngle ?? internalLightAngle;
  const setLightAngle = (val: number) => {
    setInternalLightAngle(val);
    onChangeSimPrefs?.({ fabric3dLightAngle: val });
  };

  const [internalLightBackdrop, setInternalLightBackdrop] = useState(
    simPrefs?.fabric3dLightBackdrop ?? false
  );
  const lightBackdrop = simPrefs?.fabric3dLightBackdrop ?? internalLightBackdrop;
  const setLightBackdrop = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(lightBackdrop) : updater;
    setInternalLightBackdrop(next);
    onChangeSimPrefs?.({ fabric3dLightBackdrop: next });
  };

  const [internalAutoRotate, setInternalAutoRotate] = useState(simPrefs?.fabric3dAutoRotate ?? false);
  const autoRotate = simPrefs?.fabric3dAutoRotate ?? internalAutoRotate;
  const setAutoRotate = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(autoRotate) : updater;
    setInternalAutoRotate(next);
    onChangeSimPrefs?.({ fabric3dAutoRotate: next });
  };

  const [internalActivePreset, setInternalActivePreset] = useState<CameraPreset>(
    simPrefs?.fabric3dCameraPreset ?? 'front'
  );
  const activePreset: CameraPreset = simPrefs?.fabric3dCameraPreset ?? internalActivePreset;
  const setActivePreset = (val: CameraPreset) => {
    setInternalActivePreset(val);
    onChangeSimPrefs?.({ fabric3dCameraPreset: val });
  };

  const [internalDockCollapsed, setInternalDockCollapsed] = useState(
    simPrefs?.fabric3dDockCollapsed ?? false
  );
  const dockCollapsed = simPrefs?.fabric3dDockCollapsed ?? internalDockCollapsed;
  const setDockCollapsed = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(dockCollapsed) : updater;
    setInternalDockCollapsed(next);
    onChangeSimPrefs?.({ fabric3dDockCollapsed: next });
  };
  const backdropStyle = simPrefs?.canvasBackdropStyle || 'dots_grid';
  const stepInterval = simPrefs?.canvasStepInterval || 1;

  const [loopStats, setLoopStats] = useState({
    bars: 0,
    loops: 0,
    cols: 0,
    courses: 0,
  });

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const boundsRef = useRef<PatternBounds2D>({
    minX: 0,
    maxX: 20,
    minY: 0,
    maxY: 16,
    width: 20,
    height: 16,
    centerX: 10,
    centerY: 8,
  });
  const autoRotateRef = useRef(false);
  autoRotateRef.current = autoRotate;

  const positionCameraForPreset = (
    preset: CameraPreset,
    cam: THREE.PerspectiveCamera,
    ctrl: OrbitControls,
    bounds: PatternBounds2D
  ) => {
    const cx = bounds.centerX;
    const cy = bounds.centerY;
    const fitDist = computeFitCameraDistance(bounds.width, bounds.height, cam.fov, cam.aspect, 1.16);
    ctrl.target.set(cx, cy, 0);

    switch (preset) {
      case 'front':
        cam.position.set(cx, cy, fitDist);
        break;
      case 'back':
        cam.position.set(cx, cy, -fitDist);
        break;
      case 'side':
        cam.position.set(cx + fitDist * 0.92, cy, fitDist * 0.25);
        break;
      case 'macro': {
        const macroDist = Math.max(5.5, Math.min(18, fitDist * 0.28));
        cam.position.set(cx + macroDist * 0.35, cy - macroDist * 0.3, macroDist);
        break;
      }
      case 'iso':
      default:
        cam.position.set(cx + fitDist * 0.32, cy - fitDist * 0.26, fitDist * 0.94);
        break;
    }
    ctrl.update();
  };

  const applyCameraPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    positionCameraForPreset(preset, cam, ctrl, boundsRef.current);
  };

  useEffect(() => {
    if (!keyLightRef.current) return;
    const rad = (lightAngle * Math.PI) / 180;
    const { centerX, centerY, width, height } = boundsRef.current;
    const radius = Math.max(24, Math.max(width, height) * 0.9);
    keyLightRef.current.position.set(
      centerX + Math.cos(rad) * radius,
      centerY + radius * 0.55,
      Math.sin(rad) * radius
    );
  }, [lightAngle]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !gpuInfo.supported) return;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(440, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !gpuInfo.isSoftwareRenderer,
      powerPreference: 'high-performance',
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = lightBackdrop ? 1.02 : 1.15;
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

    // Procedural studio environment for crisp fiber sheen & highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Build 100% of the full pattern (NO needle or course truncation!)
    const built = buildTexMindFabricGeometries(pattern, {
      repeatX: rx,
      repeatY: ry,
      visibleBars,
      thicknessMultiplier: thickness,
      zDepthMultiplier: zDepth,
      radialSegments: gpuInfo.isSoftwareRenderer ? 5 : 8,
    });

    boundsRef.current = built.bounds;
    setLoopStats({
      bars: built.barMeshes.length,
      loops: built.totalLoops,
      cols: built.totalCols,
      courses: built.totalCourses,
    });

    const maxExtent = Math.max(built.bounds.width, built.bounds.height, 16);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, maxExtent * 18 + 200);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !gpuInfo.isSoftwareRenderer;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.0;
    controls.maxDistance = maxExtent * 6 + 60;
    controlsRef.current = controls;

    positionCameraForPreset(activePreset, camera, controls, built.bounds);

    // Three-point studio lighting scaled to full pattern extent
    const { centerX, centerY } = built.bounds;
    const lightDist = Math.max(24, maxExtent * 0.9);
    scene.add(new THREE.HemisphereLight('#f0f9ff', '#1e293b', lightBackdrop ? 0.92 : 0.72));

    const rad = (lightAngle * Math.PI) / 180;
    const keyLight = new THREE.DirectionalLight('#fffaf0', lightBackdrop ? 1.3 : 1.75);
    keyLight.position.set(
      centerX + Math.cos(rad) * lightDist,
      centerY + lightDist * 0.55,
      Math.sin(rad) * lightDist
    );
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const rimLight = new THREE.DirectionalLight('#38bdf8', lightBackdrop ? 0.6 : 0.95);
    rimLight.position.set(centerX - lightDist, centerY - lightDist * 0.5, -lightDist);
    scene.add(rimLight);

    const backFillLight = new THREE.DirectionalLight('#cbd5e1', 0.65);
    backFillLight.position.set(centerX, centerY, -lightDist * 1.1);
    scene.add(backFillLight);

    // Subtle technical reference grid behind the full fabric sheet
    if (backdropStyle !== 'clean_solid') {
      const isLightSurface = lightBackdrop || isActiveThemeLight();
      const gridSize = maxExtent * 1.35;
      const densityFactor = backdropStyle === 'fine_millimeter' ? 0.9 : 0.5 / Math.max(1, stepInterval * 0.5);
      const gridDivisions = Math.min(96, Math.max(8, Math.round(maxExtent * densityFactor)));
      const gridPlane = new THREE.GridHelper(
        gridSize,
        gridDivisions,
        isLightSurface ? '#94a3b8' : '#334155',
        isLightSurface ? '#cbd5e1' : '#1e293b'
      );
      gridPlane.rotation.x = Math.PI / 2;
      gridPlane.position.set(centerX, centerY, -1.8);
      scene.add(gridPlane);
    }

    const bumpTex = renderStyle === 'realistic' ? createYarnTwistBumpTexture() : null;
    if (bumpTex) {
      bumpTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }

    built.barMeshes.forEach((bar) => {
      if (renderStyle === 'wireframe') {
        const transMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(bar.color),
          roughness: 0.45,
          metalness: 0.1,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        });
        scene.add(new THREE.Mesh(bar.geometry, transMat));

        const wireMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(bar.color),
          wireframe: true,
          transparent: true,
          opacity: 0.55,
        });
        scene.add(new THREE.Mesh(bar.geometry, wireMat));
      } else if (renderStyle === 'topology') {
        const topoMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(bar.color),
          roughness: 0.34,
          metalness: 0.04,
          clearcoat: 0.25,
          clearcoatRoughness: 0.35,
          transparent: bar.opacity < 0.99,
          opacity: bar.opacity,
        });
        scene.add(new THREE.Mesh(bar.geometry, topoMat));
      } else {
        const yarnMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(bar.color),
          roughness: 0.72,
          metalness: 0.02,
          sheen: 0.65,
          sheenRoughness: 0.65,
          sheenColor: new THREE.Color('#ffffff'),
          bumpMap: bumpTex || undefined,
          bumpScale: bumpTex ? 0.045 : 0,
          transparent: bar.opacity < 0.99,
          opacity: bar.opacity,
        });
        scene.add(new THREE.Mesh(bar.geometry, yarnMat));
      }
    });

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.autoRotate = !gpuInfo.isSoftwareRenderer && autoRotateRef.current;
      controls.autoRotateSpeed = 1.1;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      const curW = Math.max(300, container.clientWidth);
      const curH = Math.max(440, container.clientHeight);
      camera.aspect = curW / curH;
      camera.updateProjectionMatrix();
      renderer.setSize(curW, curH);
    });
    resizeObserver.observe(container);

    const themeObserver = new MutationObserver(() => {
      if (!lightBackdrop) {
        scene.background = new THREE.Color(getActiveCanvasColorHex());
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-wk-theme', 'data-wk-mode'],
    });

    captureCbRef.current?.(() => {
      controls.update();
      renderer.render(scene, camera);
      return renderer.domElement;
    });

    return () => {
      captureCbRef.current?.(null);
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      if (bumpTex) bumpTex.dispose();
      envTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, [pattern, rx, ry, thickness, zDepth, renderStyle, lightBackdrop, backdropStyle, stepInterval, visibleBars, gpuInfo]);

  if (!gpuInfo.supported || contextLost) {
    return (
      <div className="w-full h-[calc(100vh-140px)] lg:h-[calc(100vh-58px)] min-h-[440px] bg-transparent flex flex-col items-center justify-center p-6 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-amber-400" />
        <div className="text-sm font-bold text-[#F1F5F9]">
          {contextLost ? '3D Sahne Bağlamı Yenileniyor' : '3D Donanım Hızlandırma Algılanamadı'}
        </div>
        <p className="text-xs text-[#A7B7CC] max-w-md">
          Tarayıcınızda donanım hızlandırması kapalı olabilir. 2D Simülasyon görünümünden çalışmaya devam edebilirsiniz.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[calc(100vh-140px)] lg:h-[calc(100vh-58px)] min-h-[440px] bg-transparent overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Spec Badge (Zero Center Occlusion) */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 bg-[#1D2432]/92 border border-[#324056] rounded-lg px-3 py-1.5 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-[#98C1D9]">
          <Box className="w-3.5 h-3.5" />
          <span>3D Tam Kumaş &amp; İlmek</span>
        </span>
        <span className="text-[#4F617B]">·</span>
        <span className="font-mono text-[11px] text-[#F1F5F9] tabular-nums">
          {loopStats.cols} iğne × {loopStats.courses} kurs
        </span>
        <span className="hidden md:inline text-[#4F617B]">·</span>
        <span className="hidden md:inline font-mono text-[11px] text-[#A7B7CC] tabular-nums">
          {loopStats.bars} tarak · {loopStats.loops.toLocaleString('tr-TR')} ilmek
        </span>
      </div>

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 max-w-[96%] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-1 px-3 py-0.5 rounded-t-lg bg-[#1D2432]/95 border border-b-0 border-[#324056] text-[10px] font-semibold text-[#A7B7CC] hover:text-[#E0FBFC] flex items-center gap-1 cursor-pointer"
        >
          {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          <span>{dockCollapsed ? 'Kontrolleri Göster' : 'Kontrolleri Gizle'}</span>
        </button>

        {!dockCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-2 bg-[#1D2432]/95 border border-[#324056] rounded-xl px-3 py-2 text-[11px] text-[#F1F5F9] shadow-2xl">
            {/* Render Style */}
            <div className="flex items-center gap-1">
              {(
                [
                  ['realistic', 'Gerçekçi Lif'],
                  ['topology', 'Topoloji'],
                  ['wireframe', 'Kesit'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRenderStyle(id)}
                  className={`px-2 py-1 rounded font-semibold transition-colors cursor-pointer ${
                    renderStyle === id
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'bg-[#151B26] text-[#A7B7CC] hover:bg-[#293241] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <span className="text-[#324056]">|</span>

            {/* Camera Presets */}
            <div className="flex items-center gap-1">
              {(
                [
                  ['front', 'Tam Ön'],
                  ['back', 'Arka'],
                  ['iso', 'İzo'],
                  ['side', 'Yan'],
                  ['macro', 'Mikro'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyCameraPreset(id)}
                  className={`px-2 py-1 rounded font-semibold transition-colors cursor-pointer ${
                    activePreset === id
                      ? 'bg-[#3D5A80] text-[#E0FBFC] ring-1 ring-[#98C1D9]/50'
                      : 'bg-[#151B26] text-[#A7B7CC] hover:bg-[#293241] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <span className="text-[#324056]">|</span>

            {/* Standardized Repeat X & Y (1x–4x) */}
            <div className="flex items-center gap-1">
              <span className="text-[#7C90AA]">X:</span>
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRx(n)}
                  className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold cursor-pointer ${
                    rx === n ? 'bg-[#3D5A80] text-[#E0FBFC]' : 'bg-[#151B26] text-[#A7B7CC] hover:text-white'
                  }`}
                >
                  {n}x
                </button>
              ))}
              <span className="text-[#7C90AA] ml-1">Y:</span>
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRy(n)}
                  className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold cursor-pointer ${
                    ry === n ? 'bg-[#3D5A80] text-[#E0FBFC]' : 'bg-[#151B26] text-[#A7B7CC] hover:text-white'
                  }`}
                >
                  {n}x
                </button>
              ))}
            </div>

            <label className="flex items-center gap-1">
              <span className="text-[#A7B7CC]">İplik:</span>
              <input
                type="range"
                min="0.6"
                max="1.9"
                step="0.1"
                value={thickness}
                onChange={(e) => setThickness(parseFloat(e.target.value))}
                className="w-12 accent-[#98C1D9]"
              />
            </label>

            <label className="flex items-center gap-1">
              <span className="text-[#A7B7CC]">Derinlik:</span>
              <input
                type="range"
                min="0.6"
                max="2.0"
                step="0.1"
                value={zDepth}
                onChange={(e) => setZDepth(parseFloat(e.target.value))}
                className="w-12 accent-[#98C1D9]"
              />
            </label>

            <label className="hidden lg:flex items-center gap-1">
              <span className="text-[#A7B7CC]">Işık:</span>
              <input
                type="range"
                min="0"
                max="360"
                step="10"
                value={lightAngle}
                onChange={(e) => setLightAngle(parseInt(e.target.value, 10))}
                className="w-12 accent-[#EE6C4D]"
              />
            </label>

            <button
              type="button"
              onClick={() => applyCameraPreset('front')}
              title="Tam Deseni Ekrana Sığdır"
              className="p-1.5 rounded bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              title="360° Otomatik Döndür"
              className={`p-1.5 rounded cursor-pointer ${
                autoRotate ? 'bg-[#3D5A80] text-[#E0FBFC]' : 'bg-[#293241] text-[#A7B7CC] hover:bg-[#323E52]'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${autoRotate ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setLightBackdrop((v) => !v)}
              title={lightBackdrop ? 'Koyu CAD Zemin' : 'Açık Teknik Zemin'}
              className="p-1.5 rounded bg-[#293241] text-[#A7B7CC] hover:bg-[#323E52] hover:text-[#E0FBFC] cursor-pointer"
            >
              {lightBackdrop ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
