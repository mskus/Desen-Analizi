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
  buildTexMindFabricGeometriesV2,
  computeFitCameraDistance,
  createYarnTwistBumpTexture,
  detectGpuCapability,
  disposeObject3D,
  PatternBounds2D,
  resolveStitchVisualStyle,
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

  // Automatically upgrade tube radialSegments to 12 when in macro preset or zoomed in close
  const [isCloseZoom, setIsCloseZoom] = useState(false);
  const highDetailMacro = activePreset === 'macro' || isCloseZoom;

  // Preserve manual camera orbit state across seamless LOD upgrade transitions
  const preservedCameraRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    patternKey: string;
  } | null>(null);
  const currentPatternKey = `${pattern.id}_${rx}_${ry}`;

  const [loopStats, setLoopStats] = useState({
    bars: 0,
    loops: 0,
    cols: 0,
    courses: 0,
    openLoops: 0,
    closedLoops: 0,
    inlayCount: 0,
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
    renderer.toneMappingExposure = lightBackdrop ? 1.02 : 1.16;
    renderer.localClippingEnabled = true;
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

    // Procedural studio environment for crisp multi-filament sheen & velvet highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Build 100% of the full pattern with v2 true-loop engine & style-specific geometry channels
    const built = buildTexMindFabricGeometriesV2(pattern, {
      repeatX: rx,
      repeatY: ry,
      visibleBars,
      thicknessMultiplier: thickness,
      zDepthMultiplier: zDepth,
      radialSegments: highDetailMacro ? 12 : gpuInfo.isSoftwareRenderer ? 6 : 8,
      highDetailMacro,
      styleHint: visualStyle,
      pitchY: PITCH_Y,
    });

    setLoopStats({
      bars: built.barMeshes.length,
      loops: built.totalLoops,
      cols: built.totalCols,
      courses: built.totalCourses,
      openLoops: built.openLoops,
      closedLoops: built.closedLoops,
      inlayCount: built.inlayCount,
    });
    boundsRef.current = built.bounds;

    const maxExtent = Math.max(built.bounds.width, built.bounds.height, 16);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, maxExtent * 18 + 200);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !gpuInfo.isSoftwareRenderer;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.0;
    controls.maxDistance = maxExtent * 6 + 60;
    controlsRef.current = controls;

    // Restore camera seamlessly if only style or close-zoom LOD changed; otherwise frame preset
    const saved = preservedCameraRef.current;
    if (saved && saved.patternKey === currentPatternKey) {
      camera.position.copy(saved.pos);
      controls.target.copy(saved.target);
      controls.update();
    } else {
      positionCameraForPreset(activePreset, camera, controls, built.bounds);
    }

    const fitDistForLod = computeFitCameraDistance(
      built.bounds.width,
      built.bounds.height,
      camera.fov,
      camera.aspect,
      1.16
    );
    const onControlEnd = () => {
      preservedCameraRef.current = {
        pos: camera.position.clone(),
        target: controls.target.clone(),
        patternKey: currentPatternKey,
      };
      if (activePreset === 'macro') return;
      const dist = camera.position.distanceTo(controls.target);
      if (!isCloseZoom && dist < Math.max(8, fitDistForLod * 0.42)) {
        setIsCloseZoom(true);
      } else if (isCloseZoom && dist > Math.max(10, fitDistForLod * 0.54)) {
        setIsCloseZoom(false);
      }
    };
    controls.addEventListener('end', onControlEnd);

    // Three-point studio lighting scaled to full pattern extent
    const { centerX, centerY } = built.bounds;
    const lightDist = Math.max(24, maxExtent * 0.9);
    scene.add(new THREE.HemisphereLight('#f0f9ff', '#1e293b', lightBackdrop ? 0.94 : 0.76));

    const rad = (lightAngle * Math.PI) / 180;
    const keyLight = new THREE.DirectionalLight('#fffaf0', lightBackdrop ? 1.32 : 1.82);
    keyLight.position.set(
      centerX + Math.cos(rad) * lightDist,
      centerY + lightDist * 0.55,
      Math.sin(rad) * lightDist
    );
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const rimLight = new THREE.DirectionalLight('#38bdf8', lightBackdrop ? 0.62 : 0.98);
    rimLight.position.set(centerX - lightDist, centerY - lightDist * 0.5, -lightDist);
    scene.add(rimLight);

    const backFillLight = new THREE.DirectionalLight('#cbd5e1', 0.68);
    backFillLight.position.set(centerX, centerY, -lightDist * 1.1);
    scene.add(backFillLight);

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
      scene.add(gridPlane);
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
      scene.add(shadowPlane);
    }

    // Smooth horizontal clipping plane for zero-rebuild 60 FPS course-by-course knitting reveal
    const courseClipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
    const clipPlanes = [courseClipPlane];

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
    scene.add(scanGroup);

    const needsBumpTex =
      visualStyle === 'realistic_twist' || visualStyle === 'inlay_focus';
    const bumpTex = needsBumpTex ? createYarnTwistBumpTexture() : null;
    if (bumpTex) {
      bumpTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }

    const unitNodeSphere = new THREE.SphereGeometry(0.085, 8, 8);
    const unitCrossRing = new THREE.TorusGeometry(0.095, 0.024, 6, 12);
    const dummy = new THREE.Object3D();

    built.barMeshes.forEach((bar) => {
      const baseColor = new THREE.Color(bar.color);

      if (visualStyle === 'xray_wireframe') {
        const ghostMat = new THREE.MeshStandardMaterial({
          color: baseColor,
          roughness: 0.5,
          metalness: 0.08,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          clippingPlanes: clipPlanes,
        });
        scene.add(new THREE.Mesh(bar.geometry, ghostMat));

        const wireMat = new THREE.MeshBasicMaterial({
          color: baseColor,
          wireframe: true,
          transparent: true,
          opacity: 0.72,
          clippingPlanes: clipPlanes,
        });
        scene.add(new THREE.Mesh(bar.geometry, wireMat));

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
          scene.add(nodeInst);
        }
      } else if (visualStyle === 'technical_centerline') {
        const transBodyMat = new THREE.MeshPhysicalMaterial({
          color: baseColor,
          roughness: 0.45,
          metalness: 0.04,
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
          clippingPlanes: clipPlanes,
        });
        scene.add(new THREE.Mesh(bar.geometry, transBodyMat));

        if (bar.centerlineGeometry) {
          const axisColor = baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.48);
          const axisMat = new THREE.LineBasicMaterial({
            color: axisColor,
            transparent: true,
            opacity: 0.96,
            clippingPlanes: clipPlanes,
          });
          scene.add(new THREE.LineSegments(bar.centerlineGeometry, axisMat));
        }
      } else if (visualStyle === 'inlay_focus') {
        const hasSplit = Boolean(bar.knitGeometry || bar.inlayGeometry);
        if (hasSplit) {
          if (bar.knitGeometry) {
            const dimColor = baseColor.clone().lerp(new THREE.Color('#64748b'), 0.35);
            const dimMat = new THREE.MeshPhysicalMaterial({
              color: dimColor,
              roughness: 0.65,
              metalness: 0.02,
              transparent: true,
              opacity: 0.25,
              depthWrite: false,
              clippingPlanes: clipPlanes,
            });
            scene.add(new THREE.Mesh(bar.knitGeometry, dimMat));
          }
          if (bar.inlayGeometry) {
            const inlayMat = new THREE.MeshPhysicalMaterial({
              color: baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.12),
              emissive: baseColor,
              emissiveIntensity: 0.26,
              roughness: 0.36,
              metalness: 0.04,
              clearcoat: 0.32,
              sheen: 0.65,
              sheenColor: new THREE.Color('#ffffff'),
              bumpMap: bumpTex || undefined,
              bumpScale: bumpTex ? 0.04 : 0,
              clippingPlanes: clipPlanes,
            });
            scene.add(new THREE.Mesh(bar.inlayGeometry, inlayMat));
          }
        } else {
          const fallbackDim = new THREE.MeshPhysicalMaterial({
            color: baseColor,
            roughness: 0.65,
            transparent: true,
            opacity: 0.25,
            depthWrite: false,
            clippingPlanes: clipPlanes,
          });
          scene.add(new THREE.Mesh(bar.geometry, fallbackDim));
        }
      } else if (visualStyle === 'loop_topology') {
        const hasSplit = Boolean(
          bar.closedLoopGeometry || bar.openLoopGeometry || bar.inlayGeometry
        );
        if (hasSplit) {
          if (bar.closedLoopGeometry) {
            const closedMat = new THREE.MeshPhysicalMaterial({
              color: baseColor.clone(),
              emissive: baseColor.clone().multiplyScalar(0.14),
              roughness: 0.28,
              metalness: 0.05,
              clearcoat: 0.42,
              clearcoatRoughness: 0.24,
              transparent: bar.opacity < 0.99,
              opacity: bar.opacity,
              clippingPlanes: clipPlanes,
            });
            scene.add(new THREE.Mesh(bar.closedLoopGeometry, closedMat));
          }
          if (bar.openLoopGeometry) {
            const openColor = baseColor.clone().lerp(new THREE.Color('#e0f2fe'), 0.32);
            const openMat = new THREE.MeshPhysicalMaterial({
              color: openColor,
              roughness: 0.42,
              metalness: 0.02,
              sheen: 0.55,
              sheenColor: new THREE.Color('#bae6fd'),
              transparent: true,
              opacity: Math.min(bar.opacity, 0.86),
              clippingPlanes: clipPlanes,
            });
            scene.add(new THREE.Mesh(bar.openLoopGeometry, openMat));
          }
          if (bar.inlayGeometry) {
            const inlayColor = baseColor.clone().lerp(new THREE.Color('#f59e0b'), 0.36);
            const inlayMat = new THREE.MeshStandardMaterial({
              color: inlayColor,
              emissive: new THREE.Color('#b45309'),
              emissiveIntensity: 0.18,
              roughness: 0.52,
              metalness: 0.08,
              clippingPlanes: clipPlanes,
            });
            scene.add(new THREE.Mesh(bar.inlayGeometry, inlayMat));
          }
        } else {
          const topoMat = new THREE.MeshPhysicalMaterial({
            color: baseColor,
            roughness: 0.32,
            metalness: 0.04,
            clearcoat: 0.3,
            clearcoatRoughness: 0.3,
            transparent: bar.opacity < 0.99,
            opacity: bar.opacity,
            clippingPlanes: clipPlanes,
          });
          scene.add(new THREE.Mesh(bar.geometry, topoMat));
        }

        // Crisp neck-crossing micro-rings highlighting closed-loop leg intersections
        if (bar.nodePositions && bar.nodePositions.length >= 3) {
          const count = Math.floor(bar.nodePositions.length / 3);
          const crossMat = new THREE.MeshBasicMaterial({
            color: '#34d399',
            transparent: true,
            opacity: 0.82,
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
          scene.add(crossInst);
        }
      } else {
        // realistic_twist: 512px 3-ply multi-filament bump texture + velvet/polyester sheen
        const yarnMat = new THREE.MeshPhysicalMaterial({
          color: baseColor,
          roughness: 0.66,
          metalness: 0.02,
          sheen: 0.78,
          sheenRoughness: 0.52,
          sheenColor: new THREE.Color('#ffffff'),
          clearcoat: 0.06,
          clearcoatRoughness: 0.65,
          bumpMap: bumpTex || undefined,
          bumpScale: bumpTex ? 0.055 : 0,
          transparent: bar.opacity < 0.99,
          opacity: bar.opacity,
          clippingPlanes: clipPlanes,
        });
        scene.add(new THREE.Mesh(bar.geometry, yarnMat));
      }
    });

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);

      // Update smooth course-by-course reveal clipping plane & glowing scanline without rebuilding scene
      const progress = activeCourseProgressRef.current;
      if (progress !== null && progress !== undefined) {
        const clamped = Math.max(0, Math.min(built.totalCourses, progress));
        const activeY = clamped * PITCH_Y - 0.15 * PITCH_Y;
        courseClipPlane.constant = activeY;
        scanGroup.visible = true;
        scanGroup.position.set(centerX, activeY, 0);
        const pulse = 0.78 + 0.22 * Math.sin(performance.now() * 0.008);
        scanLineMat.opacity = pulse;
      } else {
        courseClipPlane.constant = 1e6;
        scanGroup.visible = false;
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
      controls.removeEventListener('end', onControlEnd);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      unitNodeSphere.dispose();
      unitCrossRing.dispose();
      if (bumpTex) bumpTex.dispose();
      envTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();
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
            <span className="text-emerald-300" title="Kapalı İlmek (çapraz bacaklı)">
              Kapalı: {loopStats.closedLoops.toLocaleString('tr-TR')}
            </span>
            <span className="text-[#4F617B]">/</span>
            <span className="text-sky-300" title="Açık İlmek (açık U yayı)">
              Açık: {loopStats.openLoops.toLocaleString('tr-TR')}
            </span>
            <span className="text-[#4F617B]">/</span>
            <span className="text-amber-300" title="Atlama / Düz Yatırma (Inlay)">
              Atlama: {loopStats.inlayCount.toLocaleString('tr-TR')}
            </span>
          </span>
          {highDetailMacro && (
            <>
              <span className="text-[#4F617B]">·</span>
              <span
                className="text-[10px] font-semibold text-sky-300"
                title="Yakın çekim yüksek çözünürlüklü yuvarlatılmış iplik geometrisi aktif"
              >
                Mikro Detay
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
