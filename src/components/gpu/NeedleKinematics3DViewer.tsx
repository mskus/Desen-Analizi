import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  GuideBarId,
  Kinematics3DCameraPreset,
  PatternData,
  SimulationWorkspacePrefs,
} from '../../types';
import {
  buildFourStepCourseBundles,
  buildTexMindFabricGeometriesV2,
  computeFitCameraDistance,
  createTwistedWarpTubeGeometry,
  createYarnMicroAlbedoTexture,
  createYarnMicroRoughnessTexture,
  createYarnTwistBumpTexture,
  detectCourseClashes,
  detectGpuCapability,
  disposeObject3D,
  dtexToRadius,
  getPatternNeedleSpan,
  GUIDE_BAR_IDS,
  isNeedleThreaded,
} from './gpuUtils';
import { AlertTriangle, Cog } from 'lucide-react';
import { getActiveCanvasColorHex } from '../../utils/themePalettes';

export interface Kinematics3DViewerActions {
  applyPreset: (preset: Kinematics3DCameraPreset) => void;
  jumpToCourse: (courseIndex: number) => void;
  fitHorizontal: () => void;
  fitFull: () => void;
}

export interface KinematicsTelemetry {
  currentCourse: number;
  totalCourses: number;
  phaseLabel: string;
  warnings: string[];
}

interface NeedleKinematics3DViewerProps {
  pattern: PatternData;
  visibleBars: Record<GuideBarId, boolean>;
  onToggleBar?: (gbId: GuideBarId) => void;
  playbackSpeed?: number;
  onChangePlaybackSpeed?: (val: number) => void;
  repeatX?: number;
  repeatY?: number;
  simPrefs?: SimulationWorkspacePrefs;
  onChangeSimPrefs?: (partial: Partial<SimulationWorkspacePrefs>) => void;
  onRegisterCanvasCapture?: (getter: (() => HTMLCanvasElement | null) | null) => void;
  externalCourseStep?: number | null;
  actionsRef?: React.MutableRefObject<Kinematics3DViewerActions | null>;
  onTelemetryChange?: (info: KinematicsTelemetry) => void;
}

type KinematicsCameraPreset = Kinematics3DCameraPreset;

function getKnittingPhaseLabel(frac: number): string {
  if (frac < 0.25) return 'Adım 1 · İğne Önü Başlangıç & Yükseliş';
  if (frac < 0.5) return 'Adım 2 · Üst Yatırma (Overlap)';
  if (frac < 0.75) return 'Adım 3 · İğne Arkası Dönüş & Kanca Kapanışı';
  return 'Adım 4 · Alt Yatırma (Underlap) & İlmek Düşürme';
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function easeInOutSine(t: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
}

export const NeedleKinematics3DViewer: React.FC<NeedleKinematics3DViewerProps> = ({
  pattern,
  visibleBars,
  playbackSpeed = 1,
  repeatX = 1,
  repeatY = 2,
  simPrefs,
  onChangeSimPrefs,
  onRegisterCanvasCapture,
  externalCourseStep,
  actionsRef,
  onTelemetryChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const captureCbRef = useRef(onRegisterCanvasCapture);
  captureCbRef.current = onRegisterCanvasCapture;
  const [gpuInfo] = useState(() => detectGpuCapability());
  const [contextLost, setContextLost] = useState(false);

  const fourStepContext = useMemo(() => buildFourStepCourseBundles(pattern), [pattern]);
  const courseBundles = fourStepContext.bundles;
  const barModes = fourStepContext.barModes;
  const totalCourses = Math.max(1, courseBundles.length);
  // Show 100% of pattern width scaled by repeatX (1x–4x pattern width)
  const baseNeedleSpan = getPatternNeedleSpan(pattern);
  const safeRx = Math.max(1, Math.min(4, Math.round(repeatX)));
  const needleSpan = baseNeedleSpan * safeRx;

  // Scale visible emerging fabric window height proportionally with repeatY (1x–4x) without truncating 2x–4x!
  const fabricPitchY = 0.88;
  const safeRy = Math.max(1, Math.min(4, Math.round(repeatY)));
  const baseFabricCourses = Math.max(8, courseBundles.length);
  const visibleFabricCourses = Math.min(240, baseFabricCourses * safeRy);
  const fabricWindowHeight = visibleFabricCourses * fabricPitchY;
  const rollerY = -(fabricWindowHeight + 0.65);

  const isPlaying = simPrefs?.kinematics3dPlaying ?? true;
  const speed = playbackSpeed;
  const [currentCourse, setCurrentCourse] = useState(0);
  const [activePhaseStep, setActivePhaseStep] = useState<0 | 1 | 2 | 3>(0);
  const [phaseLabel, setPhaseLabel] = useState('Adım 1 · İğne Önü Başlangıç & Yükseliş');
  const yarnThicknessScale = Math.max(0.2, Math.min(2.0, simPrefs?.yarnThicknessScale ?? 0.55));

  const camPreset: KinematicsCameraPreset = simPrefs?.kinematics3dCameraPreset ?? 'front';
  const setCamPreset = (val: KinematicsCameraPreset) => {
    onChangeSimPrefs?.({ kinematics3dCameraPreset: val });
  };

  const lightBackdrop = simPrefs?.kinematics3dLightBackdrop ?? false;

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const courseFloatRef = useRef(0);
  const lastUiCourseRef = useRef(-1);
  const lastPhaseBucketRef = useRef(-1);
  const visibleBarsRef = useRef(visibleBars);
  visibleBarsRef.current = visibleBars;

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const clashInfo = useMemo(
    () => detectCourseClashes(pattern, currentCourse),
    [pattern, currentCourse]
  );

  const activeBarIds = useMemo(
    () => GUIDE_BAR_IDS.filter((id) => pattern.guideBars?.[id]?.active),
    [pattern]
  );

  const positionCameraForPreset = (
    preset: KinematicsCameraPreset,
    cam: THREE.PerspectiveCamera,
    ctrl: OrbitControls
  ) => {
    const cx = (needleSpan - 1) * 0.5;
    const totalSceneW = needleSpan + 6;
    const totalSceneH = fabricWindowHeight + 9.2;
    const midY = (6.4 + rollerY) * 0.5;
    const fullFitDist = computeFitCameraDistance(totalSceneW, totalSceneH, cam.fov, cam.aspect, 1.14);

    switch (preset) {
      case 'front':
        // Complete full-width front view showing ALL needles, ALL guide bars, and the ENTIRE emerging fabric!
        ctrl.target.set(cx, midY, 0.2);
        cam.position.set(cx, midY + 1.5, fullFitDist);
        break;
      case 'knitting':
        // Three-quarter elevated perspective framing the full needle bed + full fabric
        ctrl.target.set(cx, midY + 0.6, 0.2);
        cam.position.set(cx + fullFitDist * 0.34, midY + fullFitDist * 0.22, fullFitDist * 0.92);
        break;
      case 'section': {
        const secDist = Math.max(14, Math.min(48, fullFitDist * 0.58));
        ctrl.target.set(cx, 0.4, 0);
        cam.position.set(cx + secDist * 0.9, 2.8, secDist * 0.42);
        break;
      }
      case 'macro': {
        // Close-up framing center 12-16 compound needles, guide eyes, twisted warp yarns & top 8-10 courses
        const macroW = Math.min(Math.max(6, needleSpan), 14.5);
        const macroH = 9.5;
        const macroDist = Math.max(
          7.2,
          computeFitCameraDistance(macroW, macroH, cam.fov, cam.aspect, 1.12)
        );
        ctrl.target.set(cx, 0.25, 0.15);
        cam.position.set(cx + macroDist * 0.28, 2.35, macroDist * 0.94);
        break;
      }
      case 'top':
        ctrl.target.set(cx, 1.2, 0);
        cam.position.set(cx, fullFitDist * 0.95, fullFitDist * 0.28);
        break;
    }
    ctrl.update();
  };

  const applyCameraPreset = (preset: KinematicsCameraPreset) => {
    setCamPreset(preset);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    positionCameraForPreset(preset, cam, ctrl);
  };

  const prevFocusModeRef = useRef(simPrefs?.viewFocusMode);
  useEffect(() => {
    const mode = simPrefs?.viewFocusMode;
    if (!mode || mode === prevFocusModeRef.current) return;
    prevFocusModeRef.current = mode;
    applyCameraPreset(mode === 'macro' ? 'macro' : 'front');
  }, [simPrefs?.viewFocusMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !gpuInfo.supported) return;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(460, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !gpuInfo.isSoftwareRenderer,
      powerPreference: 'high-performance',
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = lightBackdrop ? 1.04 : 1.15;
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, gpuInfo.isSoftwareRenderer ? 1 : 2.5)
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

    // Procedural studio environment map for metallic compound needles & brushed guide bars
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const cx = (needleSpan - 1) * 0.5;
    const maxExtent = Math.max(needleSpan + 6, fabricWindowHeight + 10);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, maxExtent * 16 + 200);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !gpuInfo.isSoftwareRenderer;
    controls.dampingFactor = 0.07;
    controls.zoomToCursor = true;
    controls.minDistance = 2.8;
    controls.maxDistance = maxExtent * 5 + 80;
    controlsRef.current = controls;

    const initialPreset: KinematicsCameraPreset =
      camPreset === 'macro' ? 'front' : camPreset;
    positionCameraForPreset(initialPreset, camera, controls);

    // Three-point mechanical + textile studio lighting scaled to full machine bed width
    const lightDist = Math.max(24, maxExtent * 0.85);
    scene.add(new THREE.HemisphereLight('#f0f9ff', '#0f172a', lightBackdrop ? 0.92 : 0.78));
    const keyLight = new THREE.DirectionalLight('#fffaf0', lightBackdrop ? 1.3 : 1.75);
    keyLight.position.set(cx + lightDist * 0.6, lightDist * 0.8, lightDist * 0.8);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#38bdf8', lightBackdrop ? 0.6 : 1.0);
    rimLight.position.set(cx - lightDist * 0.7, lightDist * 0.3, -lightDist * 0.7);
    scene.add(rimLight);
    const fabricFill = new THREE.DirectionalLight('#e2e8f0', 0.72);
    fabricFill.position.set(cx, rollerY * 0.6, lightDist * 0.6);
    scene.add(fabricFill);

    // 1. STATIC TRICK PLATE / KNOCK-OVER BAR & TAKE-DOWN ROLLER (Full Needle Bed Width)
    const machineFrameMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.72,
      roughness: 0.34,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#d8e2ec',
      metalness: 0.88,
      roughness: 0.18,
    });
    const tongueMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      metalness: 0.82,
      roughness: 0.24,
    });

    const trickPlateFront = new THREE.Mesh(
      new THREE.BoxGeometry(needleSpan + 4, 0.42, 0.55),
      machineFrameMat
    );
    trickPlateFront.position.set(cx, -0.32, 0.68);
    scene.add(trickPlateFront);

    const trickPlateBack = new THREE.Mesh(
      new THREE.BoxGeometry(needleSpan + 4, 0.42, 0.55),
      machineFrameMat
    );
    trickPlateBack.position.set(cx, -0.32, -0.68);
    scene.add(trickPlateBack);

    const rollerMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      metalness: 0.65,
      roughness: 0.38,
    });
    const takeDownRoller = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, needleSpan + 5, 20),
      rollerMat
    );
    takeDownRoller.rotation.z = Math.PI / 2;
    takeDownRoller.position.set(cx, rollerY, 0.52);
    scene.add(takeDownRoller);

    const topBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, needleSpan + 6, 14),
      machineFrameMat
    );
    topBeam.rotation.z = Math.PI / 2;
    topBeam.position.set(cx, 6.2, 0);
    scene.add(topBeam);

    // 2. RECIPROCATING COMPOUND NEEDLES + SLIDING TONGUES (All Needles across Full Pattern)
    const needleGroup = new THREE.Group();
    scene.add(needleGroup);

    const tongueGroup = new THREE.Group();
    scene.add(tongueGroup);

    const needleCount = needleSpan + 4;
    const shaftGeo = new THREE.CylinderGeometry(0.075, 0.085, 2.05, 6);
    const hookGeo = new THREE.TorusGeometry(0.135, 0.052, 5, 10, Math.PI * 1.15);
    const tongueGeo = new THREE.BoxGeometry(0.055, 1.35, 0.065);

    const shaftInst = new THREE.InstancedMesh(shaftGeo, steelMat, needleCount);
    const hookInst = new THREE.InstancedMesh(hookGeo, steelMat, needleCount);
    const tongueInst = new THREE.InstancedMesh(tongueGeo, tongueMat, needleCount);
    shaftInst.frustumCulled = false;
    hookInst.frustumCulled = false;
    tongueInst.frustumCulled = false;

    const dummy = new THREE.Object3D();

    const needleBedBar = new THREE.Mesh(
      new THREE.BoxGeometry(needleSpan + 4.5, 0.45, 0.48),
      machineFrameMat
    );
    needleBedBar.position.set(cx, -1.25, -0.05);
    needleGroup.add(needleBedBar);

    for (let i = 0; i < needleCount; i++) {
      const nx = i - 2;
      dummy.position.set(nx, -0.05, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      shaftInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(nx, 1.02, 0.07);
      dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.updateMatrix();
      hookInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(nx, 0.28, 0.13);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      tongueInst.setMatrixAt(i, dummy.matrix);
    }
    shaftInst.instanceMatrix.needsUpdate = true;
    hookInst.instanceMatrix.needsUpdate = true;
    tongueInst.instanceMatrix.needsUpdate = true;
    needleGroup.add(shaftInst);
    needleGroup.add(hookInst);
    tongueGroup.add(tongueInst);

    // 3. LIVE FULL-WIDTH KNITTED 3D FABRIC EMERGING DIRECTLY FROM THE NEEDLES!
    const topClipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.18);
    const bottomClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), Math.abs(rollerY) - 0.1);
    const bundleCount = Math.max(1, courseBundles.length);
    const repeatPeriodHeight = bundleCount * fabricPitchY;
    const totalScrollCourses = visibleFabricCourses + Math.max(bundleCount, 4) * 2 + 4;

    const liveFabricRoot = new THREE.Group();
    liveFabricRoot.position.set(0, 0, 0.22);
    scene.add(liveFabricRoot);

    const fabricData = buildTexMindFabricGeometriesV2(pattern, {
      repeatX: safeRx,
      repeatY: Math.max(2, Math.ceil(totalScrollCourses / bundleCount)),
      visibleBars: { GB1: true, GB2: true, GB3: true, GB4: true, GB5: true, GB6: true },
      thicknessMultiplier: yarnThicknessScale,
      zDepthMultiplier: 1.32,
      radialSegments: gpuInfo.isSoftwareRenderer ? 6 : 12,
      highDetailMacro: camPreset === 'macro',
      pitchX: 1.0,
      pitchY: fabricPitchY,
      overrideCourses: totalScrollCourses,
    });

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const bumpTex = createYarnTwistBumpTexture({
      twistDirection: 'Z',
      totalCourses: totalScrollCourses,
    });
    const roughTex = createYarnMicroRoughnessTexture({
      twistDirection: 'Z',
      totalCourses: totalScrollCourses,
    });
    const albedoTex = createYarnMicroAlbedoTexture({
      twistDirection: 'Z',
      totalCourses: totalScrollCourses,
    });
    const warpBumpTex = createYarnTwistBumpTexture({
      twistDirection: 'S',
      totalCourses: 6,
    });
    [bumpTex, roughTex, albedoTex, warpBumpTex].forEach((t) => {
      if (t) t.anisotropy = maxAniso;
    });

    const fabricBarMeshes: Partial<Record<GuideBarId, THREE.Mesh>> = {};

    fabricData.barMeshes.forEach((bm) => {
      const baseColor = new THREE.Color(bm.color);
      const layerShade = 0.76 + bm.layerOrder * 0.24;
      const mat = new THREE.MeshPhysicalMaterial({
        color: baseColor.clone().multiplyScalar(layerShade),
        map: albedoTex || undefined,
        roughness: 0.62,
        roughnessMap: roughTex || undefined,
        metalness: 0.0,
        sheen: 0.38,
        sheenRoughness: 0.64,
        sheenColor: baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.42),
        envMapIntensity: 0.5 + bm.layerOrder * 0.25,
        bumpMap: bumpTex || undefined,
        bumpScale: bumpTex ? 0.09 : 0,
        clippingPlanes: [topClipPlane, bottomClipPlane],
        clipShadows: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(bm.geometry, mat);
      liveFabricRoot.add(mesh);
      fabricBarMeshes[bm.gbId] = mesh;
    });

    // Subtle glowing tension highlight band along the active needle-hook knitting zone (Phases 2 & 3)
    const catchGlowGeo = new THREE.PlaneGeometry(needleSpan + 2.2, 0.55);
    const catchGlowMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const catchGlowBand = new THREE.Mesh(catchGlowGeo, catchGlowMat);
    catchGlowBand.position.set(cx, 1.0, 0.19);
    scene.add(catchGlowBand);

    const catchLineGeo = new THREE.BoxGeometry(needleSpan + 2.0, 0.045, 0.045);
    const catchLineMat = new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const catchLineBar = new THREE.Mesh(catchLineGeo, catchLineMat);
    catchLineBar.position.set(cx, 1.0, 0.21);
    scene.add(catchLineBar);

    // 4. ALL SIX GUIDE BARS (GB1–GB6) + SEMI-TRANSPARENT CYLINDRICAL WARP YARNS + ACTIVE GUIDE-EYE RINGS
    const guideBarEntries: Partial<
      Record<
        GuideBarId,
        {
          group: THREE.Group;
          railMat: THREE.MeshStandardMaterial;
          eyeRingMat: THREE.MeshStandardMaterial;
          upperYarnMat: THREE.MeshPhysicalMaterial;
          lowerYarnMat: THREE.MeshPhysicalMaterial;
          baseColor: THREE.Color;
          yarnRadius: number;
          baseZ: number;
          baseY: number;
          threadedCols: number[];
          upperYarnInst: THREE.InstancedMesh | null;
          lowerYarnInst: THREE.InstancedMesh | null;
        }
      >
    > = {};

    const eyeGeo = new THREE.CylinderGeometry(0.048, 0.038, 1.12, 8);
    const tipGeo = new THREE.TorusGeometry(0.072, 0.022, 8, 12);
    const activeEyeRingGeo = new THREE.TorusGeometry(0.115, 0.026, 8, 16);
    const warpYarnGeo = createTwistedWarpTubeGeometry(
      gpuInfo.isSoftwareRenderer ? 8 : 12,
      14
    );

    GUIDE_BAR_IDS.forEach((gbId, barIdx) => {
      const cfg = pattern.guideBars?.[gbId];
      if (!cfg?.active) return;

      const baseColor = new THREE.Color(cfg.color || '#38bdf8');
      const yarnRadius = dtexToRadius(cfg.dtex, yarnThicknessScale);
      const railMat = new THREE.MeshStandardMaterial({
        color: baseColor.clone(),
        metalness: 0.45,
        roughness: 0.34,
      });
      const eyeRingMat = new THREE.MeshStandardMaterial({
        color: baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.45),
        emissive: new THREE.Color('#38bdf8'),
        emissiveIntensity: 0.45,
        metalness: 0.25,
        roughness: 0.22,
        transparent: true,
        opacity: 0.9,
      });

      const barGroup = new THREE.Group();
      const baseZ = (barIdx - 2.5) * 0.66;
      const baseY = 3.05 + Math.abs(barIdx - 2.5) * 0.14;
      barGroup.position.set(0, baseY, baseZ);

      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(needleSpan + 4.5, 0.24, 0.18),
        railMat
      );
      rail.position.set(cx, 0.52, 0);
      barGroup.add(rail);

      const threadedCols: number[] = [];
      for (let n = 0; n < needleSpan; n++) {
        if (isNeedleThreaded(cfg, n, baseNeedleSpan)) threadedCols.push(n);
      }

      if (threadedCols.length > 0) {
        const eyeInst = new THREE.InstancedMesh(eyeGeo, railMat, threadedCols.length);
        const tipInst = new THREE.InstancedMesh(tipGeo, railMat, threadedCols.length);
        const activeRingInst = new THREE.InstancedMesh(
          activeEyeRingGeo,
          eyeRingMat,
          threadedCols.length
        );
        eyeInst.frustumCulled = false;
        tipInst.frustumCulled = false;
        activeRingInst.frustumCulled = false;
        threadedCols.forEach((nIdx, k) => {
          dummy.position.set(nIdx, -0.05, 0);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          eyeInst.setMatrixAt(k, dummy.matrix);

          dummy.position.set(nIdx, -0.64, 0);
          dummy.rotation.set(0, Math.PI / 2, 0);
          dummy.updateMatrix();
          tipInst.setMatrixAt(k, dummy.matrix);

          // Glowing active-step guide-eye indicator ring encircling each eyelet tip
          dummy.position.set(nIdx, -0.64, 0);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          activeRingInst.setMatrixAt(k, dummy.matrix);
        });
        eyeInst.instanceMatrix.needsUpdate = true;
        tipInst.instanceMatrix.needsUpdate = true;
        activeRingInst.instanceMatrix.needsUpdate = true;
        barGroup.add(eyeInst);
        barGroup.add(tipInst);
        barGroup.add(activeRingInst);
      }

      // Upper warp yarns: slim semi-transparent cylindrical multi-filament yarns from beam to guide eyes
      const upperYarnMat = new THREE.MeshPhysicalMaterial({
        color: baseColor.clone(),
        roughness: 0.62,
        metalness: 0.0,
        sheen: 0.38,
        sheenRoughness: 0.62,
        sheenColor: baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.42),
        envMapIntensity: 0.72,
        bumpMap: warpBumpTex || undefined,
        bumpScale: warpBumpTex ? 0.075 : 0,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      // Lower active knitting yarns: full-clarity twisted cylindrical yarns feeding the compound needle hooks
      const lowerYarnMat = new THREE.MeshPhysicalMaterial({
        color: baseColor.clone(),
        emissive: baseColor.clone(),
        emissiveIntensity: 0,
        roughness: 0.58,
        metalness: 0.0,
        sheen: 0.38,
        sheenRoughness: 0.58,
        sheenColor: baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.45),
        envMapIntensity: 0.75,
        bumpMap: warpBumpTex || undefined,
        bumpScale: warpBumpTex ? 0.085 : 0,
        transparent: true,
        opacity: 0.94,
      });

      let upperYarnInst: THREE.InstancedMesh | null = null;
      let lowerYarnInst: THREE.InstancedMesh | null = null;
      if (threadedCols.length > 0) {
        upperYarnInst = new THREE.InstancedMesh(warpYarnGeo, upperYarnMat, threadedCols.length);
        lowerYarnInst = new THREE.InstancedMesh(warpYarnGeo, lowerYarnMat, threadedCols.length);
        upperYarnInst.frustumCulled = false;
        lowerYarnInst.frustumCulled = false;
        scene.add(upperYarnInst);
        scene.add(lowerYarnInst);
      }

      scene.add(barGroup);
      guideBarEntries[gbId] = {
        group: barGroup,
        railMat,
        eyeRingMat,
        upperYarnMat,
        lowerYarnMat,
        baseColor,
        yarnRadius,
        baseZ,
        baseY,
        threadedCols,
        upperYarnInst,
        lowerYarnInst,
      };
    });

    const clock = new THREE.Clock();
    const dangerColor = new THREE.Color('#ef4444');
    const stepPhaseColors = [
      new THREE.Color('#38bdf8'), // Adım 1: İğne Önü Başlangıç
      new THREE.Color('#fb923c'), // Adım 2: Overlap (Sıcak Mercan/Turuncu)
      new THREE.Color('#34d399'), // Adım 3: İğne Arkası Dönüş
      new THREE.Color('#22d3ee'), // Adım 4: Underlap
    ];
    const upVec = new THREE.Vector3(0, 1, 0);
    const pStart = new THREE.Vector3();
    const pEnd = new THREE.Vector3();
    const segDir = new THREE.Vector3();
    const segMid = new THREE.Vector3();
    let rafId = 0;

    const orientYarnRod = (
      mesh: THREE.InstancedMesh,
      index: number,
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
      radius: number
    ) => {
      pStart.set(ax, ay, az);
      pEnd.set(bx, by, bz);
      segDir.subVectors(pEnd, pStart);
      const len = segDir.length();
      segMid.addVectors(pStart, pEnd).multiplyScalar(0.5);
      dummy.position.copy(segMid);
      if (len > 0.0001) {
        dummy.quaternion.setFromUnitVectors(upVec, segDir.divideScalar(len));
      } else {
        dummy.quaternion.identity();
      }
      dummy.scale.set(radius, Math.max(0.01, len), radius);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    };

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());

      if (isPlayingRef.current && courseBundles.length > 0) {
        courseFloatRef.current =
          (courseFloatRef.current + dt * 0.72 * speedRef.current) % courseBundles.length;
      }

      const totalF = courseFloatRef.current;
      const cIdx = courseBundles.length > 0 ? Math.floor(totalF) % courseBundles.length : 0;
      const frac = totalF - Math.floor(totalF);
      const nextIdx = courseBundles.length > 0 ? (cIdx + 1) % courseBundles.length : 0;

      if (cIdx !== lastUiCourseRef.current) {
        lastUiCourseRef.current = cIdx;
        setCurrentCourse(cIdx);
      }
      const pBucket = Math.min(3, Math.floor(frac * 4)) as 0 | 1 | 2 | 3;
      if (pBucket !== lastPhaseBucketRef.current) {
        lastPhaseBucketRef.current = pBucket;
        setActivePhaseStep(pBucket);
        setPhaseLabel(getKnittingPhaseLabel(frac));
      }

      // 4-phase smooth cam-profile needle, sliding tongue & guide-bar swing motion (easeInOutSine / smoothstep)
      let needleY = 0;
      let tongueExtraY = 0;
      let swingZ = 0;

      if (frac < 0.25) {
        const u = frac / 0.25;
        const s = easeInOutSine(u);
        needleY = -0.65 + s * 1.35;
        tongueExtraY = -0.25;
        swingZ = -0.85 + smoothstep01(u) * 0.45;
      } else if (frac < 0.5) {
        const u = (frac - 0.25) / 0.25;
        const s = easeInOutSine(u);
        needleY = 0.7;
        tongueExtraY = -0.25;
        swingZ = -0.4 + s * 1.45;
      } else if (frac < 0.75) {
        const u = (frac - 0.5) / 0.25;
        const s = easeInOutSine(u);
        needleY = 0.7 - s * 0.35;
        tongueExtraY = -0.25 + smoothstep01(u) * 0.62;
        swingZ = 1.05 - s * 1.9;
      } else {
        const u = (frac - 0.75) / 0.25;
        const s = easeInOutSine(u);
        needleY = 0.35 - s * 1.0;
        tongueExtraY = 0.37 - smoothstep01(u) * 0.12;
        swingZ = -0.85;
      }

      needleGroup.position.y = needleY;
      tongueGroup.position.y = needleY + tongueExtraY;

      // Phase 2 & 3 tension / yarn-catch highlight pulse along active needle hook zone
      const catchPulse =
        frac >= 0.25 && frac < 0.75
          ? Math.pow(Math.sin(((frac - 0.25) / 0.5) * Math.PI), 0.85)
          : 0;
      const activeHookY = Math.max(-0.1, 1.02 + needleY);
      catchGlowBand.position.y = activeHookY - 0.05;
      catchGlowMat.opacity = catchPulse * 0.28;
      catchLineBar.position.y = activeHookY;
      catchLineMat.opacity = catchPulse * 0.62;

      // Smoothly scroll live knitted 3D fabric downward out of the trick plate to the take-down roller
      const knockPull = frac >= 0.75 ? smoothstep01((frac - 0.75) / 0.25) * 0.18 : 0;
      const scrollCourses = (cIdx + frac * 0.82 + knockPull) % bundleCount;
      const offsetY = rollerY - 1.0 - scrollCourses * fabricPitchY + repeatPeriodHeight * 0;
      liveFabricRoot.position.y = offsetY;

      takeDownRoller.rotation.x = -(cIdx + frac) * 1.25;

      const clash = detectCourseClashes(pattern, cIdx);
      const clashSet = new Set(clash.collidingBars);
      const curBundle = courseBundles[cIdx];
      const nxtBundle = courseBundles[nextIdx];

      GUIDE_BAR_IDS.forEach((gbId) => {
        const visible = visibleBarsRef.current[gbId] !== false;
        const fabMesh = fabricBarMeshes[gbId];
        if (fabMesh) fabMesh.visible = visible;

        const entry = guideBarEntries[gbId];
        if (!entry) return;

        entry.group.visible = visible;
        if (entry.upperYarnInst) entry.upperYarnInst.visible = visible;
        if (entry.lowerYarnInst) entry.lowerYarnInst.visible = visible;

        const barMode = barModes[gbId] || 'double_bed';
        const s1 = curBundle ? (curBundle.s1[gbId] ?? 0) : 0;
        const s2 = curBundle ? (curBundle.s2[gbId] ?? s1) : s1;
        const s3 = curBundle ? (curBundle.s3[gbId] ?? s2) : s2;
        const s4 = curBundle ? (curBundle.s4[gbId] ?? s3) : s3;
        const nextS1 = nxtBundle ? (nxtBundle.s1[gbId] ?? s4) : s4;

        // 4-step exact guide bar lateral shogging across all 4 knitting phases:
        // Phase 1 (0.00–0.25): Step 1 (Front Start)
        // Phase 2 (0.25–0.50): Step 1 -> Step 2 (Overlap)
        // Phase 3 (0.50–0.75): Step 2 -> Step 3 (Back Return / Terry Pile Swing)
        // Phase 4 (0.75–1.00): Step 3 -> Step 4 -> Next Step 1 (Underlap)
        let shogNeedle = s1;
        if (frac < 0.25) {
          shogNeedle = s1;
        } else if (frac < 0.5) {
          const s = easeInOutSine((frac - 0.25) / 0.25);
          shogNeedle = s1 + (s2 - s1) * s;
        } else if (frac < 0.75) {
          const s = easeInOutSine((frac - 0.5) / 0.25);
          shogNeedle = s2 + (s3 - s2) * s;
        } else {
          const u = (frac - 0.75) / 0.25;
          if (u < 0.55) {
            const s = easeInOutSine(u / 0.55);
            shogNeedle = s3 + (s4 - s3) * s;
          } else {
            const s = easeInOutSine((u - 0.55) / 0.45);
            shogNeedle = s4 + (nextS1 - s4) * s;
          }
        }

        // Mode-aware Z swing: inlay or front-skip stays behind the needles instead of wrapping the front hook
        const isFrontSuppressed = barMode === 'inlay' || barMode === 'back_bed' || s1 === s2;
        let barSwingZ = isFrontSuppressed ? Math.min(swingZ, -0.35) : swingZ;
        if (barMode === 'terry_pile' && frac >= 0.45 && frac < 0.8) {
          const pileBump = Math.sin(((frac - 0.45) / 0.35) * Math.PI);
          barSwingZ += pileBump * 0.42;
        }

        const swingArcY = Math.cos(barSwingZ * 0.85) * 0.24;
        entry.group.position.x = shogNeedle;
        entry.group.position.z = entry.baseZ + barSwingZ;
        entry.group.position.y = entry.baseY + swingArcY;

        // Highlight the luminous guide-eye ring according to active Step 1–4 motion
        const stepDelta =
          pBucket === 0
            ? Math.abs(s1 - (curBundle ? s1 : 0))
            : pBucket === 1
            ? Math.abs(s2 - s1)
            : pBucket === 2
            ? Math.abs(s3 - s2)
            : Math.abs(s4 - s3) + Math.abs(nextS1 - s4);
        const phasePulse = 0.55 + 0.45 * Math.sin(((frac * 4) % 1) * Math.PI);
        const isMovingThisStep = stepDelta > 0.01;

        if (clashSet.has(gbId)) {
          entry.railMat.color.lerpColors(entry.baseColor, dangerColor, 0.82);
          entry.railMat.emissive.set('#991b1b');
          entry.eyeRingMat.color.copy(dangerColor);
          entry.eyeRingMat.emissive.copy(dangerColor);
          entry.eyeRingMat.emissiveIntensity = 1.15;
          entry.lowerYarnMat.emissive.set('#ef4444');
          entry.lowerYarnMat.emissiveIntensity = 0.55;
        } else {
          entry.railMat.color.copy(entry.baseColor);
          entry.railMat.emissive.set('#000000');
          const phaseCol = stepPhaseColors[pBucket];
          entry.eyeRingMat.color.lerpColors(entry.baseColor, phaseCol, isMovingThisStep ? 0.72 : 0.35);
          entry.eyeRingMat.emissive.copy(phaseCol);
          entry.eyeRingMat.emissiveIntensity = isMovingThisStep
            ? 0.65 + phasePulse * 0.7
            : 0.25 + phasePulse * 0.2;
          entry.eyeRingMat.opacity = isMovingThisStep ? 0.96 : 0.68;
          // Subtle brightness/tension highlight when needle hook catches the yarn in Phases 2 & 3
          const activeCatch = isFrontSuppressed ? catchPulse * 0.15 : catchPulse;
          entry.lowerYarnMat.emissive.copy(entry.baseColor).lerp(new THREE.Color('#ffffff'), 0.28);
          entry.lowerYarnMat.emissiveIntensity = activeCatch * 0.36;
        }

        if (entry.upperYarnInst && entry.lowerYarnInst && visible) {
          const eyeY = entry.group.position.y - 0.64;
          const eyeZ = entry.group.position.z;
          const hookZ = isFrontSuppressed ? -0.18 : 0.14;
          const anchorStep = barMode === 'back_bed' ? (s3 + s4) * 0.5 : (s1 + s2) * 0.5;
          // Slimmer semi-transparent upper warp filament + crisp tensioned lower knitting yarn
          const upperRadius = entry.yarnRadius * 0.82;
          const lowerRadius = entry.yarnRadius * (1 + catchPulse * 0.08);

          for (let k = 0; k < entry.threadedCols.length; k++) {
            const col = entry.threadedCols[k];
            const eyeX = col + shogNeedle;

            orientYarnRod(
              entry.upperYarnInst,
              k,
              col + s1 * 0.25,
              6.2,
              entry.baseZ * 0.55,
              eyeX,
              eyeY,
              eyeZ,
              upperRadius
            );

            orientYarnRod(
              entry.lowerYarnInst,
              k,
              eyeX,
              eyeY,
              eyeZ,
              col + anchorStep,
              activeHookY,
              hookZ,
              lowerRadius
            );
          }
          entry.upperYarnInst.instanceMatrix.needsUpdate = true;
          entry.lowerYarnInst.instanceMatrix.needsUpdate = true;
        }
      });

      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    const resizeObserver = new ResizeObserver(() => {
      const curW = Math.max(300, container.clientWidth);
      const curH = Math.max(460, container.clientHeight);
      camera.aspect = curW / curH;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, gpuInfo.isSoftwareRenderer ? 1 : 2.5)
      );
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
      shaftGeo.dispose();
      hookGeo.dispose();
      tongueGeo.dispose();
      eyeGeo.dispose();
      tipGeo.dispose();
      activeEyeRingGeo.dispose();
      warpYarnGeo.dispose();
      catchGlowGeo.dispose();
      catchLineGeo.dispose();
      if (bumpTex) bumpTex.dispose();
      if (roughTex) roughTex.dispose();
      if (albedoTex) albedoTex.dispose();
      if (warpBumpTex) warpBumpTex.dispose();
      envTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, [pattern, fourStepContext, baseNeedleSpan, safeRx, safeRy, needleSpan, visibleFabricCourses, rollerY, lightBackdrop, yarnThicknessScale, gpuInfo]);

  const jumpToCourse = (nextCourse: number) => {
    const safe = ((nextCourse % totalCourses) + totalCourses) % totalCourses;
    courseFloatRef.current = safe;
    lastUiCourseRef.current = safe;
    setCurrentCourse(safe);
    setPhaseLabel(getKnittingPhaseLabel(0));
  };

  useEffect(() => {
    if (!actionsRef) return;
    actionsRef.current = {
      applyPreset: applyCameraPreset,
      jumpToCourse,
      fitHorizontal: () => applyCameraPreset('front'),
      fitFull: () => applyCameraPreset('front'),
    };
    return () => {
      actionsRef.current = null;
    };
  });

  const telemetryCbRef = useRef(onTelemetryChange);
  telemetryCbRef.current = onTelemetryChange;
  useEffect(() => {
    telemetryCbRef.current?.({
      currentCourse,
      totalCourses,
      phaseLabel,
      warnings: clashInfo.warnings,
    });
  }, [currentCourse, totalCourses, phaseLabel, clashInfo.warnings]);

  useEffect(() => {
    if (typeof externalCourseStep === 'number' && externalCourseStep >= 1) {
      const targetIdx = Math.max(0, Math.min(totalCourses - 1, externalCourseStep - 1));
      courseFloatRef.current = targetIdx;
      lastUiCourseRef.current = targetIdx;
      setCurrentCourse(targetIdx);
      setPhaseLabel(getKnittingPhaseLabel(0));
    }
  }, [externalCourseStep, totalCourses]);

  const activeBundle = courseBundles[currentCourse];

  if (!gpuInfo.supported || contextLost) {
    return (
      <div className="w-full h-[calc(100vh-124px)] lg:h-[calc(100vh-64px)] min-h-[440px] bg-transparent flex flex-col items-center justify-center p-6 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-amber-400" />
        <div className="text-sm font-bold text-[#F1F5F9]">3D Canlı Örme Motoru Başlatılamadı</div>
        <p className="text-xs text-[#A7B7CC]">Tarayıcınızda 3D donanım desteği gereklidir.</p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[calc(100vh-124px)] lg:h-[calc(100vh-64px)] min-h-[440px] bg-transparent overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Live Course & Phase Spec Badge */}
      <div className="absolute top-14 left-3 z-10 space-y-1.5 max-w-xl">
        <div className="flex flex-wrap items-center gap-2 bg-[#1D2432]/92 border border-[#324056] rounded-lg px-3 py-1.5 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-[#98C1D9]">
            <Cog className="w-3.5 h-3.5" />
            <span>3D Tarak &amp; Canlı Kumaş</span>
          </span>
          <span className="text-[#4F617B]">·</span>
          <span className="font-mono text-[#F1F5F9] font-bold tabular-nums">
            Kurs {currentCourse + 1}/{totalCourses}
          </span>
          <span className="text-[#4F617B]">·</span>
          <span className="font-mono text-[11px] text-[#A7B7CC] tabular-nums">
            {needleSpan}İ ({safeRx}x) · {visibleFabricCourses}K ({safeRy}x)
          </span>
        </div>

        <div className="bg-[#1D2432]/90 border border-[#98C1D9]/35 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#E0FBFC] inline-block">
          {phaseLabel}
        </div>

        {activeBundle && (
          <div className="flex flex-wrap items-center gap-1 bg-[#1D2432]/90 border border-[#324056] rounded-lg px-2 py-1 text-[11px] font-mono">
            {activeBarIds.map((gbId) => {
              const cfg = pattern.guideBars[gbId];
              const isClash = clashInfo.collidingBars.includes(gbId);
              const isVisible = visibleBars[gbId] !== false;
              const steps = [
                activeBundle.s1[gbId] ?? 0,
                activeBundle.s2[gbId] ?? 0,
                activeBundle.s3[gbId] ?? 0,
                activeBundle.s4[gbId] ?? 0,
              ];
              return (
                <span
                  key={gbId}
                  className={`px-1.5 py-0.5 rounded flex items-center gap-1 tabular-nums ${
                    !isVisible
                      ? 'bg-[#10151F] text-[#7C90AA] border border-[#253042]'
                      : isClash
                      ? 'bg-rose-950 text-rose-200 border border-rose-500/70'
                      : 'bg-[#151B26] text-[#F1F5F9] border border-[#324056]'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{
                      backgroundColor: isClash ? '#ef4444' : cfg.color,
                      opacity: isVisible ? 1 : 0.3,
                    }}
                  />
                  <span>{gbId}:</span>
                  <span className="inline-flex items-center gap-0.5">
                    {steps.map((val, idx) => (
                      <React.Fragment key={idx}>
                        {idx > 0 && <span className="text-[#4F617B]">·</span>}
                        <span
                          className={
                            idx === activePhaseStep
                              ? 'text-[#E0FBFC] font-bold underline decoration-[#98C1D9]'
                              : 'text-[#A7B7CC]'
                          }
                        >
                          {val}
                        </span>
                      </React.Fragment>
                    ))}
                  </span>
                </span>
              );
            })}
          </div>
        )}

        {clashInfo.warnings.length > 0 && (
          <div className="bg-rose-950/95 border border-rose-600/80 rounded-lg px-3 py-1.5 text-[11px] text-rose-100 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {clashInfo.warnings.slice(0, 2).map((w, idx) => (
                <div key={idx}>{w}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
