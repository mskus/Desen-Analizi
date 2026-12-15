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
import { Box, AlertTriangle } from 'lucide-react';
import { getActiveCanvasColorHex, isActiveThemeLight } from '../../utils/themePalettes';

export interface Fabric3DViewerActions {
  applyPreset: (preset: Fabric3DCameraPreset) => void;
  fitView: () => void;
}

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
  actionsRef?: React.MutableRefObject<Fabric3DViewerActions | null>;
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
  actionsRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const captureCbRef = useRef(onRegisterCanvasCapture);
  captureCbRef.current = onRegisterCanvasCapture;
  const [gpuInfo] = useState(() => detectGpuCapability());
  const [contextLost, setContextLost] = useState(false);

  const renderStyle: TexMindRenderStyle = simPrefs?.fabric3dRenderStyle ?? 'realistic';

  const [internalRx] = useState(Math.max(1, Math.min(4, repeatX)));
  const [internalRy] = useState(Math.max(1, Math.min(4, repeatY)));
  const rx = onChangeRepeatX ? Math.max(1, Math.min(4, repeatX)) : internalRx;
  const ry = onChangeRepeatY ? Math.max(1, Math.min(4, repeatY)) : internalRy;

  const thickness = Math.max(
    0.2,
    Math.min(2.0, simPrefs?.yarnThicknessScale ?? simPrefs?.fabric3dThickness ?? 0.55)
  );
  const zDepth = simPrefs?.fabric3dZDepth ?? 1.2;
  const lightAngle = simPrefs?.fabric3dLightAngle ?? 42;
  const lightBackdrop = simPrefs?.fabric3dLightBackdrop ?? false;
  const autoRotate = simPrefs?.fabric3dAutoRotate ?? false;
  const activePreset: CameraPreset = simPrefs?.fabric3dCameraPreset ?? 'front';
  const setActivePreset = (val: CameraPreset) => {
    onChangeSimPrefs?.({ fabric3dCameraPreset: val });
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
    if (!actionsRef) return;
    actionsRef.current = {
      applyPreset: applyCameraPreset,
      fitView: () => applyCameraPreset('front'),
    };
    return () => {
      actionsRef.current = null;
    };
  });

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
      <div className="w-full h-[calc(100vh-120px)] lg:h-[calc(100vh-14px)] min-h-[440px] bg-transparent flex flex-col items-center justify-center p-6 text-center space-y-3">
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
    <div className="relative w-full h-[calc(100vh-120px)] lg:h-[calc(100vh-14px)] min-h-[440px] bg-transparent overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Spec Badge (Zero Center Occlusion) */}
      <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-2 bg-[#1D2432]/90 border border-[#324056] rounded-lg px-2.5 py-1 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-[#98C1D9]">
          <Box className="w-3.5 h-3.5" />
          <span>3D Kumaş &amp; İlmek</span>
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
    </div>
  );
};
