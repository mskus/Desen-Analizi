import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Fabric3DCameraPreset,
  GuideBarId,
  PatternData,
  SimulationWorkspacePrefs,
  StitchVisualStyle,
} from '../../types';
import {
  computeFitCameraDistance,
  createYarnMicroAlbedoTexture,
  createYarnMicroRoughnessTexture,
  createYarnTwistBumpTexture,
  detectGpuCapability,
  disposeObject3D,
  PatternBounds2D,
  resolveStitchVisualStyle,
  TexMindFabricV2Result,
} from './gpuUtils';
import {
  buildFabric3DAsync,
  isStaleWorkerError,
} from '../../workers/cadWorkerClient';
import { Box, AlertTriangle, Loader2 } from 'lucide-react';
import { getActiveCanvasColorHex, isActiveThemeLight } from '../../utils/themePalettes';

export interface Fabric3DViewerActions {
  applyPreset: (preset: Fabric3DCameraPreset) => void;
  fitView: () => void;
  fitHorizontal: () => void;
  fitFull: () => void;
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
  activeCourseProgress?: number | null;
}

type CameraPreset = Fabric3DCameraPreset;

const STYLE_LABELS: Record<StitchVisualStyle, string> = {
  realistic_twist: 'Gerçekçi Bükümlü',
  loop_topology: 'Açık / Kapalı İlmek',
  technical_centerline: 'Teknik Merkez Çizgisi',
  inlay_focus: 'Atlama / Yatırma Odak',
  xray_wireframe: 'İskelet / Topoloji',
};

const PITCH_Y = 1.08;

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
  activeCourseProgress = null,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const captureCbRef = useRef(onRegisterCanvasCapture);
  captureCbRef.current = onRegisterCanvasCapture;
  const [gpuInfo] = useState(() => detectGpuCapability());
  const [contextLost, setContextLost] = useState(false);

  const visualStyle: StitchVisualStyle = resolveStitchVisualStyle(simPrefs);

  const [internalRx] = useState(Math.max(1, Math.min(4, repeatX)));
  const [internalRy] = useState(Math.max(1, Math.min(4, repeatY)));
  const rx = onChangeRepeatX ? Math.max(1, Math.min(4, repeatX)) : internalRx;
  const ry = onChangeRepeatY ? Math.max(1, Math.min(4, repeatY)) : internalRy;

  const thickness = Math.max(
    0.2,
    Math.min(2.0, simPrefs?.yarnThicknessScale ?? simPrefs?.fabric3dThickness ?? 0.55)
  );
  const zDepth = simPrefs?.fabric3dZDepth ?? 1.35;
  const lightAngle = simPrefs?.fabric3dLightAngle ?? 42;
  const lightBackdrop = simPrefs?.fabric3dLightBackdrop ?? false;
  const autoRotate = simPrefs?.fabric3dAutoRotate ?? false;
  const activePreset: CameraPreset = simPrefs?.fabric3dCameraPreset ?? 'front';
  const setActivePreset = (val: CameraPreset) => {
    onChangeSimPrefs?.({ fabric3dCameraPreset: val });
  };
  const backdropStyle = simPrefs?.canvasBackdropStyle || 'dots_grid';
  const stepInterval = simPrefs?.canvasStepInterval || 1;

  // Automatically enable high-detail 12-segment yarn tubes on close zoom
  const [isCloseZoom, setIsCloseZoom] = useState(false);
  const highDetailMacro = activePreset === 'macro' || isCloseZoom;

  // Preserve manual camera orbit state across seamless LOD/style transitions
  const preservedCameraRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    patternKey: string;
  } | null>(null);
  const currentPatternKey = `${pattern.id}_${rx}_${ry}`;

  const [isUpdating3D, setIsUpdating3D] = useState(false);

  const [loopStats, setLoopStats] = useState({
    bars: 0,
    loops: 0,
    cols: 0,
    courses: 0,
    renderedCols: 0,
    renderedCourses: 0,
    isMacroWindowed: false,
    openLoops: 0,
    closedLoops: 0,
    inlayCount: 0,
  });

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const backFillLightRef = useRef<THREE.DirectionalLight | null>(null);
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
  const activeCourseProgressRef = useRef<number | null>(activeCourseProgress);
  activeCourseProgressRef.current = activeCourseProgress;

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
        // Frame the center 12-16 needles x 8-10 courses cleanly for TexMind/ProCAD macro stitch inspection
        const macroW = Math.min(Math.max(4, bounds.width), 14.5);
        const macroH = Math.min(Math.max(4, bounds.height), 9.5 * PITCH_Y);
        const macroDist = Math.max(
          5.2,
          computeFitCameraDistance(macroW, macroH, cam.fov, cam.aspect, 1.18)
        );
        cam.position.set(cx + macroDist * 0.2, cy - macroDist * 0.16, macroDist * 0.96);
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
    preservedCameraRef.current = null;
    setActivePreset(preset);
    if (preset !== 'macro') {
      setIsCloseZoom(false);
    }
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    positionCameraForPreset(preset, cam, ctrl, boundsRef.current);
  };

  const fitHorizontal3D = () => {
    preservedCameraRef.current = null;
    setActivePreset('front');
    setIsCloseZoom(false);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const bounds = boundsRef.current;
    const vFov = (cam.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.5, cam.aspect));
    const horizDist = Math.max(6, ((bounds.width + 1.5) * 0.5) / Math.tan(hFov / 2) * 1.06);
    ctrl.target.set(bounds.centerX, bounds.centerY, 0);
    cam.position.set(bounds.centerX, bounds.centerY, horizDist);
    ctrl.update();
  };

  useEffect(() => {
    if (!actionsRef) return;
    actionsRef.current = {
      applyPreset: applyCameraPreset,
      fitView: fitHorizontal3D,
      fitHorizontal: fitHorizontal3D,
      fitFull: () => applyCameraPreset('front'),
    };
    return () => {
      actionsRef.current = null;
    };
  });

  const prevFocusModeRef = useRef(simPrefs?.viewFocusMode);
  useEffect(() => {
    const mode = simPrefs?.viewFocusMode;
    if (!mode || mode === prevFocusModeRef.current) return;
    prevFocusModeRef.current = mode;
    if (mode === 'macro') {
      applyCameraPreset('macro');
    } else {
      fitHorizontal3D();
    }
  }, [simPrefs?.viewFocusMode]);

  const updateStudioLightPositions = (angleDeg: number, bounds: PatternBounds2D) => {
    const rad = (angleDeg * Math.PI) / 180;
    const { centerX, centerY, width, height } = bounds;
    const radius = Math.max(22, Math.max(width, height) * 0.95);

    if (keyLightRef.current) {
      // Grazing-to-frontal warm studio key light so yarn twist bump relief shifts clearly with lightAngle
      keyLightRef.current.position.set(
        centerX + Math.cos(rad) * radius,
        centerY + Math.sin(rad * 0.65) * radius * 0.45 + radius * 0.34,
        (0.32 + 0.68 * Math.abs(Math.sin(rad))) * radius
      );
    }
    if (rimLightRef.current) {
      // Counter-angled cool rim light behind fabric separating rear bars & loop contours
      const rimRad = rad + Math.PI * 0.85;
      rimLightRef.current.position.set(
        centerX + Math.cos(rimRad) * radius * 1.05,
        centerY - radius * 0.32,
        -radius * 0.86
      );
    }
    if (backFillLightRef.current) {
      const fillRad = rad - Math.PI * 0.55;
      backFillLightRef.current.position.set(
        centerX + Math.cos(fillRad) * radius * 0.85,
        centerY - radius * 0.25,
        radius * 0.42
      );
    }
  };

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const fabricGroupRef = useRef<THREE.Group | null>(null);
  const dynamicCleanupRef = useRef<(() => void) | null>(null);
  const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6));
  const scanGroupRef = useRef<THREE.Group | null>(null);
  const scanLineMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const activeMetaRef = useRef<{
    totalCourses: number;
    isMacroWindowed: boolean;
    bounds: PatternBounds2D;
  } | null>(null);
  const hasBuiltOnceRef = useRef(false);

  const lightAngleRef = useRef(lightAngle);
  lightAngleRef.current = lightAngle;
  const lightBackdropRef = useRef(lightBackdrop);
  lightBackdropRef.current = lightBackdrop;
  const activePresetRef = useRef<CameraPreset>(activePreset);
  activePresetRef.current = activePreset;
  const currentPatternKeyRef = useRef(currentPatternKey);
  currentPatternKeyRef.current = currentPatternKey;
  const isCloseZoomRef = useRef(isCloseZoom);
  isCloseZoomRef.current = isCloseZoom;

  const disposeBuiltGeometries = (built: TexMindFabricV2Result) => {
    built.barMeshes.forEach((bar) => {
      bar.geometry.dispose();
      bar.centerlineGeometry?.dispose();
      bar.knitGeometry?.dispose();
      bar.inlayGeometry?.dispose();
      bar.closedLoopGeometry?.dispose();
      bar.openLoopGeometry?.dispose();
    });
  };

  useEffect(() => {
    updateStudioLightPositions(lightAngle, boundsRef.current);
  }, [lightAngle]);

  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (scene) {
      scene.background = new THREE.Color(lightBackdrop ? '#EAEAE6' : getActiveCanvasColorHex());
    }
    if (renderer) {
      renderer.toneMappingExposure = lightBackdrop ? 0.96 : 1.04;
    }
    if (hemiLightRef.current) hemiLightRef.current.intensity = lightBackdrop ? 0.68 : 0.48;
    if (keyLightRef.current) keyLightRef.current.intensity = lightBackdrop ? 1.48 : 1.92;
    if (rimLightRef.current) rimLightRef.current.intensity = lightBackdrop ? 0.72 : 1.12;
    if (backFillLightRef.current) backFillLightRef.current.intensity = lightBackdrop ? 0.42 : 0.52;
  }, [lightBackdrop]);

  // Persistent WebGLRenderer / Scene / Studio Lighting / OrbitControls / RAF loop (never torn down during worker builds)
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !gpuInfo.supported || contextLost) return;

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
    renderer.toneMappingExposure = lightBackdropRef.current ? 0.96 : 1.04;
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, gpuInfo.isSoftwareRenderer ? 1 : 2.5)
    );
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(
      lightBackdropRef.current ? '#EAEAE6' : getActiveCanvasColorHex()
    );
    sceneRef.current = scene;

    // Procedural studio environment for natural subtle yarn sheen & depth reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const initialBounds = boundsRef.current;
    const initialMaxExtent = Math.max(initialBounds.width, initialBounds.height, 16);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, initialMaxExtent * 18 + 200);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !gpuInfo.isSoftwareRenderer;
    controls.dampingFactor = 0.07;
    controls.zoomToCursor = true;
    controls.minDistance = 2.0;
    controls.maxDistance = initialMaxExtent * 6 + 60;
    controlsRef.current = controls;

    positionCameraForPreset(
      activePresetRef.current === 'macro' ? 'front' : activePresetRef.current,
      camera,
      controls,
      initialBounds
    );

    const onControlEnd = () => {
      preservedCameraRef.current = {
        pos: camera.position.clone(),
        target: controls.target.clone(),
        patternKey: currentPatternKeyRef.current,
      };
      if (activePresetRef.current === 'macro') return;
      const curBounds = boundsRef.current;
      const fitDistForLod = computeFitCameraDistance(
        curBounds.width,
        curBounds.height,
        camera.fov,
        camera.aspect,
        1.16
      );
      const dist = camera.position.distanceTo(controls.target);
      if (!isCloseZoomRef.current && dist < Math.max(8, fitDistForLod * 0.42)) {
        setIsCloseZoom(true);
      } else if (isCloseZoomRef.current && dist > Math.max(10, fitDistForLod * 0.54)) {
        setIsCloseZoom(false);
      }
    };
    controls.addEventListener('end', onControlEnd);

    // Balanced textile studio lighting rig (low ambient so directional key/rim lights carve twist relief)
    const hemiLight = new THREE.HemisphereLight(
      '#eef6ff',
      '#162033',
      lightBackdropRef.current ? 0.68 : 0.48
    );
    scene.add(hemiLight);
    hemiLightRef.current = hemiLight;

    const keyLight = new THREE.DirectionalLight('#fff7eb', lightBackdropRef.current ? 1.48 : 1.92);
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const rimLight = new THREE.DirectionalLight('#7dd3fc', lightBackdropRef.current ? 0.72 : 1.12);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    const backFillLight = new THREE.DirectionalLight(
      '#cbd5e1',
      lightBackdropRef.current ? 0.42 : 0.52
    );
    scene.add(backFillLight);
    backFillLightRef.current = backFillLight;

    updateStudioLightPositions(lightAngleRef.current, initialBounds);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);

      // Update smooth course-by-course reveal clipping plane & glowing scanline without rebuilding scene
      const progress = activeCourseProgressRef.current;
      const meta = activeMetaRef.current;
      const scanGroup = scanGroupRef.current;
      const scanLineMat = scanLineMatRef.current;
      const courseClipPlane = clipPlaneRef.current;

      if (progress !== null && progress !== undefined && meta && scanGroup && scanLineMat) {
        const clamped = Math.max(0, Math.min(meta.totalCourses, progress));
        const activeY = meta.isMacroWindowed
          ? meta.bounds.minY + (clamped / Math.max(1, meta.totalCourses)) * meta.bounds.height
          : clamped * PITCH_Y - 0.15 * PITCH_Y;
        courseClipPlane.constant = activeY;
        scanGroup.visible = true;
        scanGroup.position.set(meta.bounds.centerX, activeY, 0);
        const pulse = 0.78 + 0.22 * Math.sin(performance.now() * 0.008);
        scanLineMat.opacity = pulse;
      } else {
        courseClipPlane.constant = 1e6;
        if (scanGroup) scanGroup.visible = false;
      }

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
      renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, gpuInfo.isSoftwareRenderer ? 1 : 2.5)
      );
      renderer.setSize(curW, curH);
    });
    resizeObserver.observe(container);

    const themeObserver = new MutationObserver(() => {
      if (!lightBackdropRef.current) {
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
      controls.removeEventListener('end', onControlEnd);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);

      if (fabricGroupRef.current) {
        scene.remove(fabricGroupRef.current);
        fabricGroupRef.current = null;
      }
      dynamicCleanupRef.current?.();
      dynamicCleanupRef.current = null;
      scanGroupRef.current = null;
      scanLineMatRef.current = null;
      activeMetaRef.current = null;
      hasBuiltOnceRef.current = false;

      envTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();

      sceneRef.current = null;
      rendererRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      hemiLightRef.current = null;
      keyLightRef.current = null;
      rimLightRef.current = null;
      backFillLightRef.current = null;
    };
  }, [gpuInfo, contextLost]);

  // Async Web Worker 3D fabric geometry builder with 45ms debounce & seamless mesh swap (old 3D model stays interactive)
  useEffect(() => {
    if (!gpuInfo.supported || contextLost) return;

    let cancelled = false;
    setIsUpdating3D(true);
    const delayMs = hasBuiltOnceRef.current ? 45 : 0;

    const timer = window.setTimeout(() => {
      buildFabric3DAsync(pattern, {
        repeatX: rx,
        repeatY: ry,
        visibleBars,
        thicknessMultiplier: thickness,
        zDepthMultiplier: zDepth,
        radialSegments: gpuInfo.isSoftwareRenderer ? 8 : 12,
        highDetailMacro,
        styleHint: visualStyle,
        pitchY: PITCH_Y,
      })
        .then((built) => {
          const scene = sceneRef.current;
          const renderer = rendererRef.current;
          const camera = cameraRef.current;
          const controls = controlsRef.current;
          if (cancelled || !scene || !renderer || !camera || !controls) {
            disposeBuiltGeometries(built);
            return;
          }

          const { centerX, centerY } = built.bounds;
          const maxExtent = Math.max(built.bounds.width, built.bounds.height, 16);
          const nextGroup = new THREE.Group();

          // Subtle technical reference grid behind the full fabric sheet
          if (backdropStyle !== 'clean_solid') {
            const isLightSurface = lightBackdrop || isActiveThemeLight();
            const gridSize = maxExtent * 1.35;
            const densityFactor =
              backdropStyle === 'fine_millimeter' ? 0.9 : 0.5 / Math.max(1, stepInterval * 0.5);
            const gridDivisions = Math.min(96, Math.max(8, Math.round(maxExtent * densityFactor)));
            const gridPlane = new THREE.GridHelper(
              gridSize,
              gridDivisions,
              isLightSurface ? '#94a3b8' : '#334155',
              isLightSurface ? '#cbd5e1' : '#1e293b'
            );
            gridPlane.rotation.x = Math.PI / 2;
            gridPlane.position.set(centerX, centerY, -1.9);
            nextGroup.add(gridPlane);
          }

          // Soft contact shadow backdrop directly behind the fabric sheet in realistic mode
          if (visualStyle === 'realistic_twist') {
            const shadowMat = new THREE.MeshBasicMaterial({
              color: lightBackdrop ? '#94a3b8' : '#06080d',
              transparent: true,
              opacity: lightBackdrop ? 0.14 : 0.34,
              depthWrite: false,
            });
            const shadowPlane = new THREE.Mesh(
              new THREE.PlaneGeometry(built.bounds.width + 0.6, built.bounds.height + 0.6),
              shadowMat
            );
            shadowPlane.position.set(centerX, centerY, -zDepth * 0.88 - 0.18);
            nextGroup.add(shadowPlane);
          }

          // Shared horizontal clipping plane for zero-rebuild 60 FPS course-by-course knitting reveal
          const clipPlanes = [clipPlaneRef.current];

          // Glowing active-course scan bar & highlight plane
          const scanGroup = new THREE.Group();
          scanGroup.visible = false;
          const scanWidth = built.bounds.width + 1.8;
          const scanLineGeo = new THREE.BoxGeometry(scanWidth, 0.085, zDepth * 1.55 + 0.45);
          const scanLineMat = new THREE.MeshBasicMaterial({
            color: '#38bdf8',
            transparent: true,
            opacity: 0.92,
          });
          const scanCoreBar = new THREE.Mesh(scanLineGeo, scanLineMat);
          scanGroup.add(scanCoreBar);

          const scanHaloGeo = new THREE.PlaneGeometry(scanWidth, PITCH_Y * 0.95);
          const scanHaloMat = new THREE.MeshBasicMaterial({
            color: '#5B9BD5',
            transparent: true,
            opacity: 0.18,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const scanHalo = new THREE.Mesh(scanHaloGeo, scanHaloMat);
          scanHalo.position.set(0, -PITCH_Y * 0.35, zDepth * 0.65);
          scanGroup.add(scanHalo);
          scanGroup.position.set(centerX, built.bounds.minY, 0);
          nextGroup.add(scanGroup);

          const needsYarnMaps =
            visualStyle === 'realistic_twist' ||
            visualStyle === 'inlay_focus' ||
            visualStyle === 'loop_topology';
          const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          const texCourses = Math.max(1, built.renderedCourses);
          const bumpTexZ = needsYarnMaps
            ? createYarnTwistBumpTexture({ twistDirection: 'Z', totalCourses: texCourses })
            : null;
          const bumpTexS = needsYarnMaps
            ? createYarnTwistBumpTexture({ twistDirection: 'S', totalCourses: texCourses })
            : null;
          const roughTexZ =
            visualStyle === 'realistic_twist'
              ? createYarnMicroRoughnessTexture({ twistDirection: 'Z', totalCourses: texCourses })
              : null;
          const roughTexS =
            visualStyle === 'realistic_twist'
              ? createYarnMicroRoughnessTexture({ twistDirection: 'S', totalCourses: texCourses })
              : null;
          const albedoTexZ =
            visualStyle === 'realistic_twist'
              ? createYarnMicroAlbedoTexture({ twistDirection: 'Z', totalCourses: texCourses })
              : null;
          const albedoTexS =
            visualStyle === 'realistic_twist'
              ? createYarnMicroAlbedoTexture({ twistDirection: 'S', totalCourses: texCourses })
              : null;

          [bumpTexZ, bumpTexS, roughTexZ, roughTexS, albedoTexZ, albedoTexS].forEach((t) => {
            if (t) t.anisotropy = maxAniso;
          });

          const unitNodeSphere = new THREE.SphereGeometry(0.085, 8, 8);
          const unitCrossRing = new THREE.TorusGeometry(0.095, 0.024, 6, 12);
          const dummy = new THREE.Object3D();

          built.barMeshes.forEach((bar) => {
            const baseColor = new THREE.Color(bar.color);
            // Alternate Z-twist and S-twist across adjacent guide bars for authentic textile weave interplay
            const useSTwist = Math.abs(Math.round(bar.zIndex)) % 2 === 1;
            const bumpTex = useSTwist ? bumpTexS : bumpTexZ;
            const roughTex = useSTwist ? roughTexS : roughTexZ;
            const albedoTex = useSTwist ? albedoTexS : albedoTexZ;

            // Subtle depth darkening & lower environment reflection on rear guide bars (smaller zIndex)
            const layerShade = 0.74 + bar.layerOrder * 0.26;
            const layerEnvIntensity = 0.46 + bar.layerOrder * 0.29; // max 0.75 on front-most bar
            const layeredColor = baseColor.clone().multiplyScalar(layerShade);

            if (visualStyle === 'xray_wireframe') {
              const ghostMat = new THREE.MeshStandardMaterial({
                color: layeredColor,
                roughness: 0.55,
                metalness: 0.06,
                envMapIntensity: 0.5,
                transparent: true,
                opacity: 0.16,
                depthWrite: false,
                clippingPlanes: clipPlanes,
              });
              nextGroup.add(new THREE.Mesh(bar.geometry, ghostMat));

              const wireMat = new THREE.MeshBasicMaterial({
                color: baseColor,
                wireframe: true,
                transparent: true,
                opacity: 0.72,
                clippingPlanes: clipPlanes,
              });
              nextGroup.add(new THREE.Mesh(bar.geometry, wireMat));

              if (bar.nodePositions && bar.nodePositions.length >= 3) {
                const count = Math.floor(bar.nodePositions.length / 3);
                const nodeColor = baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.45);
                const nodeMat = new THREE.MeshBasicMaterial({
                  color: nodeColor,
                  clippingPlanes: clipPlanes,
                });
                const nodeInst = new THREE.InstancedMesh(unitNodeSphere, nodeMat, count);
                nodeInst.frustumCulled = false;
                for (let i = 0; i < count; i++) {
                  dummy.position.set(
                    bar.nodePositions[i * 3],
                    bar.nodePositions[i * 3 + 1],
                    bar.nodePositions[i * 3 + 2]
                  );
                  dummy.rotation.set(0, 0, 0);
                  dummy.scale.set(1, 1, 1);
                  dummy.updateMatrix();
                  nodeInst.setMatrixAt(i, dummy.matrix);
                }
                nodeInst.instanceMatrix.needsUpdate = true;
                nextGroup.add(nodeInst);
              }
            } else if (visualStyle === 'technical_centerline') {
              const transBodyMat = new THREE.MeshPhysicalMaterial({
                color: layeredColor,
                roughness: 0.58,
                metalness: 0.02,
                envMapIntensity: 0.55,
                transparent: true,
                opacity: 0.35,
                depthWrite: false,
                clippingPlanes: clipPlanes,
              });
              nextGroup.add(new THREE.Mesh(bar.geometry, transBodyMat));

              if (bar.centerlineGeometry) {
                const axisColor = baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.48);
                const axisMat = new THREE.LineBasicMaterial({
                  color: axisColor,
                  transparent: true,
                  opacity: 0.96,
                  clippingPlanes: clipPlanes,
                });
                nextGroup.add(new THREE.LineSegments(bar.centerlineGeometry, axisMat));
              }
            } else if (visualStyle === 'inlay_focus') {
              const hasSplit = Boolean(bar.knitGeometry || bar.inlayGeometry);
              if (hasSplit) {
                if (bar.knitGeometry) {
                  const dimColor = layeredColor.clone().lerp(new THREE.Color('#64748b'), 0.35);
                  const dimMat = new THREE.MeshPhysicalMaterial({
                    color: dimColor,
                    roughness: 0.72,
                    metalness: 0.02,
                    envMapIntensity: 0.45,
                    transparent: true,
                    opacity: 0.25,
                    depthWrite: false,
                    clippingPlanes: clipPlanes,
                  });
                  nextGroup.add(new THREE.Mesh(bar.knitGeometry, dimMat));
                }
                if (bar.inlayGeometry) {
                  const inlayMat = new THREE.MeshPhysicalMaterial({
                    color: baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.1),
                    emissive: baseColor,
                    emissiveIntensity: 0.22,
                    roughness: 0.58,
                    metalness: 0.02,
                    sheen: 0.38,
                    sheenRoughness: 0.62,
                    sheenColor: baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.4),
                    envMapIntensity: 0.75,
                    bumpMap: bumpTex || undefined,
                    bumpScale: bumpTex ? 0.085 : 0,
                    clippingPlanes: clipPlanes,
                  });
                  nextGroup.add(new THREE.Mesh(bar.inlayGeometry, inlayMat));
                }
              } else {
                const fallbackDim = new THREE.MeshPhysicalMaterial({
                  color: layeredColor,
                  roughness: 0.7,
                  envMapIntensity: 0.5,
                  transparent: true,
                  opacity: 0.25,
                  depthWrite: false,
                  clippingPlanes: clipPlanes,
                });
                nextGroup.add(new THREE.Mesh(bar.geometry, fallbackDim));
              }
            } else if (visualStyle === 'loop_topology') {
              const hasSplit = Boolean(
                bar.closedLoopGeometry || bar.openLoopGeometry || bar.inlayGeometry
              );
              if (hasSplit) {
                // Closed loops: vibrant warm coral/terracotta tone for instant topological contrast
                if (bar.closedLoopGeometry) {
                  const closedColor = baseColor
                    .clone()
                    .lerp(new THREE.Color('#ff6b4a'), 0.6)
                    .multiplyScalar(0.84 + bar.layerOrder * 0.16);
                  const closedMat = new THREE.MeshPhysicalMaterial({
                    color: closedColor,
                    emissive: new THREE.Color('#c2410c'),
                    emissiveIntensity: 0.14,
                    roughness: 0.56,
                    metalness: 0.02,
                    sheen: 0.38,
                    sheenRoughness: 0.58,
                    sheenColor: new THREE.Color('#fecdd3'),
                    envMapIntensity: layerEnvIntensity,
                    bumpMap: bumpTex || undefined,
                    bumpScale: bumpTex ? 0.08 : 0,
                    transparent: bar.opacity < 0.99,
                    opacity: bar.opacity,
                    clippingPlanes: clipPlanes,
                  });
                  nextGroup.add(new THREE.Mesh(bar.closedLoopGeometry, closedMat));
                }
                // Open loops: crisp cool cyan tone cleanly separated from warm coral closed loops
                if (bar.openLoopGeometry) {
                  const openColor = baseColor
                    .clone()
                    .lerp(new THREE.Color('#22d3ee'), 0.64)
                    .multiplyScalar(0.84 + bar.layerOrder * 0.16);
                  const openMat = new THREE.MeshPhysicalMaterial({
                    color: openColor,
                    emissive: new THREE.Color('#0e7490'),
                    emissiveIntensity: 0.12,
                    roughness: 0.58,
                    metalness: 0.02,
                    sheen: 0.36,
                    sheenRoughness: 0.6,
                    sheenColor: new THREE.Color('#a5f3fc'),
                    envMapIntensity: layerEnvIntensity,
                    bumpMap: bumpTex || undefined,
                    bumpScale: bumpTex ? 0.075 : 0,
                    transparent: bar.opacity < 0.99,
                    opacity: Math.min(bar.opacity, 0.94),
                    clippingPlanes: clipPlanes,
                  });
                  nextGroup.add(new THREE.Mesh(bar.openLoopGeometry, openMat));
                }
                if (bar.inlayGeometry) {
                  const inlayColor = baseColor.clone().lerp(new THREE.Color('#f59e0b'), 0.52);
                  const inlayMat = new THREE.MeshStandardMaterial({
                    color: inlayColor,
                    emissive: new THREE.Color('#b45309'),
                    emissiveIntensity: 0.16,
                    roughness: 0.62,
                    metalness: 0.04,
                    envMapIntensity: 0.65,
                    bumpMap: bumpTex || undefined,
                    bumpScale: bumpTex ? 0.07 : 0,
                    clippingPlanes: clipPlanes,
                  });
                  nextGroup.add(new THREE.Mesh(bar.inlayGeometry, inlayMat));
                }
              } else {
                const topoMat = new THREE.MeshPhysicalMaterial({
                  color: layeredColor,
                  roughness: 0.6,
                  metalness: 0.02,
                  sheen: 0.38,
                  envMapIntensity: layerEnvIntensity,
                  bumpMap: bumpTex || undefined,
                  bumpScale: bumpTex ? 0.08 : 0,
                  transparent: bar.opacity < 0.99,
                  opacity: bar.opacity,
                  clippingPlanes: clipPlanes,
                });
                nextGroup.add(new THREE.Mesh(bar.geometry, topoMat));
              }

              // Warm coral neck-crossing micro-rings highlighting closed-loop leg intersections
              if (bar.nodePositions && bar.nodePositions.length >= 3) {
                const count = Math.floor(bar.nodePositions.length / 3);
                const crossMat = new THREE.MeshBasicMaterial({
                  color: '#fb7185',
                  transparent: true,
                  opacity: 0.86,
                  clippingPlanes: clipPlanes,
                });
                const crossInst = new THREE.InstancedMesh(unitCrossRing, crossMat, count);
                crossInst.frustumCulled = false;
                for (let i = 0; i < count; i++) {
                  dummy.position.set(
                    bar.nodePositions[i * 3],
                    bar.nodePositions[i * 3 + 1],
                    bar.nodePositions[i * 3 + 2]
                  );
                  dummy.rotation.set(0, 0, 0);
                  dummy.scale.set(1, 1, 1);
                  dummy.updateMatrix();
                  crossInst.setMatrixAt(i, dummy.matrix);
                }
                crossInst.instanceMatrix.needsUpdate = true;
                nextGroup.add(crossInst);
              }
            } else {
              // realistic_twist: 256px S/Z-twist multi-filament bump + micro-roughness + subtle fiber albedo + matte textile sheen
              const yarnMat = new THREE.MeshPhysicalMaterial({
                color: layeredColor,
                map: albedoTex || undefined,
                roughness: 0.62,
                roughnessMap: roughTex || undefined,
                metalness: 0.0,
                sheen: 0.38,
                sheenRoughness: 0.64,
                sheenColor: baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.42),
                clearcoat: 0,
                envMapIntensity: layerEnvIntensity,
                bumpMap: bumpTex || undefined,
                bumpScale: bumpTex ? 0.09 : 0,
                transparent: bar.opacity < 0.99,
                opacity: bar.opacity,
                clippingPlanes: clipPlanes,
              });
              nextGroup.add(new THREE.Mesh(bar.geometry, yarnMat));
            }
          });

          // Atomic mesh swap: remove old group & safely release GPU buffers/materials/textures
          if (fabricGroupRef.current) {
            scene.remove(fabricGroupRef.current);
          }
          dynamicCleanupRef.current?.();

          scene.add(nextGroup);
          fabricGroupRef.current = nextGroup;
          scanGroupRef.current = scanGroup;
          scanLineMatRef.current = scanLineMat;
          dynamicCleanupRef.current = () => {
            disposeObject3D(nextGroup);
            disposeBuiltGeometries(built);
            unitNodeSphere.dispose();
            unitCrossRing.dispose();
            bumpTexZ?.dispose();
            bumpTexS?.dispose();
            roughTexZ?.dispose();
            roughTexS?.dispose();
            albedoTexZ?.dispose();
            albedoTexS?.dispose();
          };

          boundsRef.current = built.bounds;
          activeMetaRef.current = {
            totalCourses: built.totalCourses,
            isMacroWindowed: built.isMacroWindowed,
            bounds: built.bounds,
          };
          hasBuiltOnceRef.current = true;

          camera.far = maxExtent * 18 + 200;
          camera.updateProjectionMatrix();
          controls.maxDistance = maxExtent * 6 + 60;
          updateStudioLightPositions(lightAngleRef.current, built.bounds);

          // Restore camera seamlessly if only style or close-zoom LOD changed; otherwise frame full fabric horizontally
          const saved = preservedCameraRef.current;
          if (saved && saved.patternKey === currentPatternKey) {
            camera.position.copy(saved.pos);
            controls.target.copy(saved.target);
            controls.update();
          } else {
            positionCameraForPreset(
              activePresetRef.current === 'macro' ? 'front' : activePresetRef.current,
              camera,
              controls,
              built.bounds
            );
            preservedCameraRef.current = {
              pos: camera.position.clone(),
              target: controls.target.clone(),
              patternKey: currentPatternKey,
            };
          }

          setLoopStats({
            bars: built.barMeshes.length,
            loops: built.totalLoops,
            cols: built.totalCols,
            courses: built.totalCourses,
            renderedCols: built.renderedCols,
            renderedCourses: built.renderedCourses,
            isMacroWindowed: false,
            openLoops: built.openLoops,
            closedLoops: built.closedLoops,
            inlayCount: built.inlayCount,
          });
          setIsUpdating3D(false);
        })
        .catch((err) => {
          if (cancelled || isStaleWorkerError(err)) return;
          console.error('3D fabric geometry worker error:', err);
          setIsUpdating3D(false);
        });
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    pattern,
    rx,
    ry,
    thickness,
    zDepth,
    visualStyle,
    highDetailMacro,
    lightBackdrop,
    backdropStyle,
    stepInterval,
    visibleBars,
    gpuInfo,
    contextLost,
    currentPatternKey,
  ]);

  if (!gpuInfo.supported || contextLost) {
    return (
      <div className="w-full h-[calc(100vh-124px)] lg:h-[calc(100vh-64px)] min-h-[440px] bg-transparent flex flex-col items-center justify-center p-6 text-center space-y-3">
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
    <div className="relative w-full h-[calc(100vh-124px)] lg:h-[calc(100vh-64px)] min-h-[440px] bg-transparent overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Spec Badge */}
      <div className="absolute top-14 left-3 z-10 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-2 bg-[#1D2432]/92 border border-[#324056] rounded-lg px-2.5 py-1 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-[#98C1D9]">
            <Box className="w-3.5 h-3.5" />
            <span>3D Kumaş</span>
          </span>
          <span className="text-[#4F617B]">·</span>
          <span className="text-[11px] font-medium text-[#E0FBFC]">
            {STYLE_LABELS[visualStyle]}
          </span>
          <span className="text-[#4F617B]">·</span>
          <span className="font-mono text-[11px] text-[#F1F5F9] tabular-nums">
            {loopStats.cols} iğne × {loopStats.courses} kurs
          </span>
          <span className="hidden md:inline text-[#4F617B]">·</span>
          <span className="hidden md:inline font-mono text-[11px] tabular-nums flex items-center gap-1.5">
            <span className="text-orange-300" title="Kapalı İlmek (çapraz bacaklı, sıcak mercan vurgu)">
              Kapalı: {loopStats.closedLoops.toLocaleString('tr-TR')}
            </span>
            <span className="text-[#4F617B]">/</span>
            <span className="text-cyan-300" title="Açık İlmek (açık U yayı, serin camgöbeği vurgu)">
              Açık: {loopStats.openLoops.toLocaleString('tr-TR')}
            </span>
            <span className="text-[#4F617B]">/</span>
            <span className="text-amber-300" title="Atlama / Düz Yatırma (Inlay)">
              Atlama: {loopStats.inlayCount.toLocaleString('tr-TR')}
            </span>
          </span>
          {(loopStats.isMacroWindowed || highDetailMacro) && (
            <>
              <span className="text-[#4F617B]">·</span>
              <span
                className="text-[10px] font-semibold text-sky-300"
                title="Makro yüksek çözünürlüklü 12-segment çok lifli iplik geometrisi aktif"
              >
                {loopStats.isMacroWindowed
                  ? `Makro ${loopStats.renderedCols}İ×${loopStats.renderedCourses}K`
                  : 'Mikro Detay'}
              </span>
            </>
          )}
          {isUpdating3D && (
            <>
              <span className="text-[#4F617B]">·</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#98C1D9]">
                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                <span>Güncelleniyor...</span>
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
