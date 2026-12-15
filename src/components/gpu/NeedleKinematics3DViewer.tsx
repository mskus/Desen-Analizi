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
  buildTexMindFabricGeometries,
  computeFitCameraDistance,
  createYarnTwistBumpTexture,
  detectCourseClashes,
  detectGpuCapability,
  disposeObject3D,
  getPatternNeedleSpan,
  GUIDE_BAR_IDS,
  isNeedleThreaded,
} from './gpuUtils';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  AlertTriangle,
  Cog,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { getActiveCanvasColorHex } from '../../utils/themePalettes';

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
}

type KinematicsCameraPreset = Kinematics3DCameraPreset;

function getKnittingPhaseLabel(frac: number): string {
  if (frac < 0.25) return '1. İğne Yükselişi & Eski İlmek Açılması';
  if (frac < 0.5) return '2. Tarak Ön Salınımı & Üst Yatırma (Overlap)';
  if (frac < 0.75) return '3. Geri Salınım & Sürgülü Kanca Kapanışı';
  return '4. İğne İnişi & İlmek Düşürme (Knock-Over)';
}

export const NeedleKinematics3DViewer: React.FC<NeedleKinematics3DViewerProps> = ({
  pattern,
  visibleBars,
  playbackSpeed = 1,
  onChangePlaybackSpeed,
  repeatX = 1,
  repeatY = 2,
  simPrefs,
  onChangeSimPrefs,
  onRegisterCanvasCapture,
  externalCourseStep,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const captureCbRef = useRef(onRegisterCanvasCapture);
  captureCbRef.current = onRegisterCanvasCapture;
  const [gpuInfo] = useState(() => detectGpuCapability());
  const [contextLost, setContextLost] = useState(false);

  const rows = pattern.rows && pattern.rows.length > 0 ? pattern.rows : [];
  const totalCourses = Math.max(1, rows.length);
  // Show 100% of pattern width scaled by repeatX (1x–4x pattern width)
  const baseNeedleSpan = getPatternNeedleSpan(pattern);
  const safeRx = Math.max(1, Math.min(4, Math.round(repeatX)));
  const needleSpan = baseNeedleSpan * safeRx;

  // Scale visible emerging fabric window height proportionally with repeatY (1x–4x) without truncating 2x–4x!
  const fabricPitchY = 0.88;
  const safeRy = Math.max(1, Math.min(4, Math.round(repeatY)));
  const baseFabricCourses = Math.max(8, rows.length);
  const visibleFabricCourses = Math.min(240, baseFabricCourses * safeRy);
  const fabricWindowHeight = visibleFabricCourses * fabricPitchY;
  const rollerY = -(fabricWindowHeight + 0.65);

  const [internalPlaying, setInternalPlaying] = useState(simPrefs?.kinematics3dPlaying ?? true);
  const isPlaying = simPrefs?.kinematics3dPlaying ?? internalPlaying;
  const setIsPlaying = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(isPlaying) : updater;
    setInternalPlaying(next);
    onChangeSimPrefs?.({ kinematics3dPlaying: next });
  };

  const [internalSpeed, setInternalSpeed] = useState(playbackSpeed);
  const speed = onChangePlaybackSpeed ? playbackSpeed : internalSpeed;
  const setSpeed = (v: number) =>
    onChangePlaybackSpeed ? onChangePlaybackSpeed(v) : setInternalSpeed(v);
  const [currentCourse, setCurrentCourse] = useState(0);
  const [phaseLabel, setPhaseLabel] = useState('1. İğne Yükselişi & Eski İlmek Açılması');

  const [internalCamPreset, setInternalCamPreset] = useState<KinematicsCameraPreset>(
    simPrefs?.kinematics3dCameraPreset ?? 'front'
  );
  const camPreset: KinematicsCameraPreset = simPrefs?.kinematics3dCameraPreset ?? internalCamPreset;
  const setCamPreset = (val: KinematicsCameraPreset) => {
    setInternalCamPreset(val);
    onChangeSimPrefs?.({ kinematics3dCameraPreset: val });
  };

  const [internalLightBackdrop, setInternalLightBackdrop] = useState(
    simPrefs?.kinematics3dLightBackdrop ?? false
  );
  const lightBackdrop = simPrefs?.kinematics3dLightBackdrop ?? internalLightBackdrop;
  const setLightBackdrop = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(lightBackdrop) : updater;
    setInternalLightBackdrop(next);
    onChangeSimPrefs?.({ kinematics3dLightBackdrop: next });
  };

  const [internalDockCollapsed, setInternalDockCollapsed] = useState(
    simPrefs?.kinematics3dDockCollapsed ?? false
  );
  const dockCollapsed = simPrefs?.kinematics3dDockCollapsed ?? internalDockCollapsed;
  const setDockCollapsed = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(dockCollapsed) : updater;
    setInternalDockCollapsed(next);
    onChangeSimPrefs?.({ kinematics3dDockCollapsed: next });
  };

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
      case 'macro':
        // Close-up right onto the compound needles, sliding tongues, guide eyes & newly formed Omega loops
        ctrl.target.set(cx, 0.8, 0.15);
        cam.position.set(cx + 5.5, 2.6, 9.5);
        break;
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
    controls.minDistance = 2.8;
    controls.maxDistance = maxExtent * 5 + 80;
    controlsRef.current = controls;

    positionCameraForPreset(camPreset, camera, controls);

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
    const repeatPeriodHeight = Math.max(1, rows.length) * fabricPitchY;
    const totalScrollCourses = visibleFabricCourses + Math.max(rows.length, 4) * 2 + 4;

    const liveFabricRoot = new THREE.Group();
    liveFabricRoot.position.set(0, 0, 0.22);
    scene.add(liveFabricRoot);

    const fabricData = buildTexMindFabricGeometries(pattern, {
      repeatX: safeRx,
      repeatY: Math.max(2, Math.ceil(totalScrollCourses / Math.max(1, rows.length))),
      visibleBars: { GB1: true, GB2: true, GB3: true, GB4: true, GB5: true, GB6: true },
      thicknessMultiplier: 1.08,
      zDepthMultiplier: 1.12,
      radialSegments: gpuInfo.isSoftwareRenderer ? 4 : 6,
      pitchX: 1.0,
      pitchY: fabricPitchY,
      overrideCourses: totalScrollCourses,
    });

    const bumpTex = createYarnTwistBumpTexture();
    const fabricBarMeshes: Partial<Record<GuideBarId, THREE.Mesh>> = {};

    fabricData.barMeshes.forEach((bm) => {
      const mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(bm.color),
        roughness: 0.68,
        metalness: 0.03,
        sheen: 0.55,
        sheenColor: new THREE.Color('#ffffff'),
        bumpMap: bumpTex || undefined,
        bumpScale: bumpTex ? 0.04 : 0,
        clippingPlanes: [topClipPlane, bottomClipPlane],
        clipShadows: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(bm.geometry, mat);
      liveFabricRoot.add(mesh);
      fabricBarMeshes[bm.gbId] = mesh;
    });

    // 4. ALL SIX GUIDE BARS (GB1–GB6) + LIVE DYNAMIC WARP YARN THREADS ACROSS FULL WIDTH
    const guideBarEntries: Partial<
      Record<
        GuideBarId,
        {
          group: THREE.Group;
          railMat: THREE.MeshStandardMaterial;
          baseColor: THREE.Color;
          baseZ: number;
          baseY: number;
          threadedCols: number[];
          yarnLine: THREE.LineSegments;
          yarnPosAttr: THREE.BufferAttribute;
        }
      >
    > = {};

    const eyeGeo = new THREE.CylinderGeometry(0.048, 0.038, 1.12, 5);
    const tipGeo = new THREE.TorusGeometry(0.072, 0.022, 5, 8);

    GUIDE_BAR_IDS.forEach((gbId, barIdx) => {
      const cfg = pattern.guideBars?.[gbId];
      if (!cfg?.active) return;

      const baseColor = new THREE.Color(cfg.color || '#38bdf8');
      const railMat = new THREE.MeshStandardMaterial({
        color: baseColor.clone(),
        metalness: 0.45,
        roughness: 0.34,
      });

      const barGroup = new THREE.Group();
      const baseZ = (barIdx - 2.5) * 0.58;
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
        eyeInst.frustumCulled = false;
        tipInst.frustumCulled = false;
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
        });
        eyeInst.instanceMatrix.needsUpdate = true;
        tipInst.instanceMatrix.needsUpdate = true;
        barGroup.add(eyeInst);
        barGroup.add(tipInst);
      }

      const positions = new Float32Array(Math.max(1, threadedCols.length) * 4 * 3);
      const yarnGeo = new THREE.BufferGeometry();
      const yarnPosAttr = new THREE.BufferAttribute(positions, 3);
      yarnGeo.setAttribute('position', yarnPosAttr);
      const yarnMat = new THREE.LineBasicMaterial({
        color: baseColor.clone(),
        transparent: true,
        opacity: 0.9,
      });
      const yarnLine = new THREE.LineSegments(yarnGeo, yarnMat);
      yarnLine.frustumCulled = false;
      scene.add(yarnLine);

      scene.add(barGroup);
      guideBarEntries[gbId] = {
        group: barGroup,
        railMat,
        baseColor,
        baseZ,
        baseY,
        threadedCols,
        yarnLine,
        yarnPosAttr,
      };
    });

    const clock = new THREE.Clock();
    const dangerColor = new THREE.Color('#ef4444');
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());

      if (isPlayingRef.current && rows.length > 0) {
        courseFloatRef.current =
          (courseFloatRef.current + dt * 0.72 * speedRef.current) % rows.length;
      }

      const totalF = courseFloatRef.current;
      const cIdx = rows.length > 0 ? Math.floor(totalF) % rows.length : 0;
      const frac = totalF - Math.floor(totalF);
      const nextIdx = rows.length > 0 ? (cIdx + 1) % rows.length : 0;

      if (cIdx !== lastUiCourseRef.current) {
        lastUiCourseRef.current = cIdx;
        setCurrentCourse(cIdx);
      }
      const pBucket = Math.min(3, Math.floor(frac * 4));
      if (pBucket !== lastPhaseBucketRef.current) {
        lastPhaseBucketRef.current = pBucket;
        setPhaseLabel(getKnittingPhaseLabel(frac));
      }

      // 4-phase realistic warp-knitting needle & tongue stroke
      let needleY = 0;
      let tongueExtraY = 0;
      let swingZ = 0;

      if (frac < 0.25) {
        const t = frac / 0.25;
        needleY = -0.65 + t * 1.35;
        tongueExtraY = -0.25;
        swingZ = -0.85 + t * 0.45;
      } else if (frac < 0.5) {
        const t = (frac - 0.25) / 0.25;
        needleY = 0.7;
        tongueExtraY = -0.25;
        swingZ = -0.4 + Math.sin(t * Math.PI * 0.5) * 1.45;
      } else if (frac < 0.75) {
        const t = (frac - 0.5) / 0.25;
        needleY = 0.7 - t * 0.35;
        tongueExtraY = -0.25 + t * 0.62;
        swingZ = 1.05 - t * 1.9;
      } else {
        const t = (frac - 0.75) / 0.25;
        needleY = 0.35 - t * 1.0;
        tongueExtraY = 0.37 - t * 0.12;
        swingZ = -0.85;
      }

      needleGroup.position.y = needleY;
      tongueGroup.position.y = needleY + tongueExtraY;

      // Scroll live knitted 3D fabric downward cleanly right out of the trick plate down to the take-down roller
      const knockPull = frac >= 0.75 ? ((frac - 0.75) / 0.25) * 0.18 : 0;
      const scrollCourses = (cIdx + frac * 0.82 + knockPull) % Math.max(1, rows.length);
      const offsetY = rollerY - 1.0 - scrollCourses * fabricPitchY + repeatPeriodHeight * 0;
      liveFabricRoot.position.y = offsetY;

      takeDownRoller.rotation.x = -(cIdx + frac) * 1.25;

      const clash = detectCourseClashes(pattern, cIdx);
      const clashSet = new Set(clash.collidingBars);
      const curRow = rows[cIdx];
      const nxtRow = rows[nextIdx];

      GUIDE_BAR_IDS.forEach((gbId) => {
        const visible = visibleBarsRef.current[gbId] !== false;
        const fabMesh = fabricBarMeshes[gbId];
        if (fabMesh) fabMesh.visible = visible;

        const entry = guideBarEntries[gbId];
        if (!entry) return;

        entry.group.visible = visible;
        entry.yarnLine.visible = visible;

        const v0 = curRow && typeof curRow[gbId] === 'number' ? curRow[gbId] : 0;
        const v1 = nxtRow && typeof nxtRow[gbId] === 'number' ? nxtRow[gbId] : v0;

        let shogNeedle = v0;
        if (frac >= 0.25 && frac < 0.5) {
          const t = (frac - 0.25) / 0.25;
          shogNeedle = v0 + (v1 - v0) * 0.45 * t;
        } else if (frac >= 0.5 && frac < 0.75) {
          shogNeedle = v0 + (v1 - v0) * 0.45;
        } else if (frac >= 0.75) {
          const t = (frac - 0.75) / 0.25;
          shogNeedle = v0 + (v1 - v0) * (0.45 + 0.55 * t);
        }

        const swingArcY = Math.cos(swingZ * 0.85) * 0.24;
        entry.group.position.x = shogNeedle;
        entry.group.position.z = entry.baseZ + swingZ;
        entry.group.position.y = entry.baseY + swingArcY;

        if (clashSet.has(gbId)) {
          entry.railMat.color.lerpColors(entry.baseColor, dangerColor, 0.82);
          entry.railMat.emissive.set('#991b1b');
        } else {
          entry.railMat.color.copy(entry.baseColor);
          entry.railMat.emissive.set('#000000');
        }

        const arr = entry.yarnPosAttr.array as Float32Array;
        const eyeY = entry.group.position.y - 0.64;
        const eyeZ = entry.group.position.z;
        const hookY = Math.max(-0.1, 1.02 + needleY);
        const hookZ = 0.14;

        for (let k = 0; k < entry.threadedCols.length; k++) {
          const col = entry.threadedCols[k];
          const eyeX = col + shogNeedle;
          const baseOffset = k * 12;

          arr[baseOffset + 0] = col + v0 * 0.25;
          arr[baseOffset + 1] = 6.2;
          arr[baseOffset + 2] = entry.baseZ * 0.55;

          arr[baseOffset + 3] = eyeX;
          arr[baseOffset + 4] = eyeY;
          arr[baseOffset + 5] = eyeZ;

          arr[baseOffset + 6] = eyeX;
          arr[baseOffset + 7] = eyeY;
          arr[baseOffset + 8] = eyeZ;

          arr[baseOffset + 9] = col + v0;
          arr[baseOffset + 10] = hookY;
          arr[baseOffset + 11] = hookZ;
        }
        entry.yarnPosAttr.needsUpdate = true;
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
      if (bumpTex) bumpTex.dispose();
      envTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, [pattern, baseNeedleSpan, safeRx, safeRy, needleSpan, visibleFabricCourses, rollerY, lightBackdrop, gpuInfo]);

  const jumpToCourse = (nextCourse: number) => {
    const safe = ((nextCourse % totalCourses) + totalCourses) % totalCourses;
    courseFloatRef.current = safe;
    lastUiCourseRef.current = safe;
    setCurrentCourse(safe);
    setPhaseLabel(getKnittingPhaseLabel(0));
  };

  useEffect(() => {
    if (typeof externalCourseStep === 'number' && externalCourseStep >= 1) {
      const targetIdx = Math.max(0, Math.min(totalCourses - 1, externalCourseStep - 1));
      courseFloatRef.current = targetIdx;
      lastUiCourseRef.current = targetIdx;
      setCurrentCourse(targetIdx);
      setPhaseLabel(getKnittingPhaseLabel(0));
    }
  }, [externalCourseStep, totalCourses]);

  const activeRow = rows[currentCourse];

  if (!gpuInfo.supported || contextLost) {
    return (
      <div className="w-full h-[calc(100vh-140px)] lg:h-[calc(100vh-58px)] min-h-[440px] bg-transparent flex flex-col items-center justify-center p-6 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-amber-400" />
        <div className="text-sm font-bold text-[#F1F5F9]">3D Canlı Örme Motoru Başlatılamadı</div>
        <p className="text-xs text-[#A7B7CC]">Tarayıcınızda 3D donanım desteği gereklidir.</p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[calc(100vh-140px)] lg:h-[calc(100vh-58px)] min-h-[440px] bg-transparent overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Live Course & Phase Spec Badge */}
      <div className="absolute top-3 left-3 z-10 space-y-1.5 max-w-xl">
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

        {activeRow && (
          <div className="flex flex-wrap items-center gap-1 bg-[#1D2432]/90 border border-[#324056] rounded-lg px-2 py-1 text-[11px] font-mono">
            {activeBarIds.map((gbId) => {
              const cfg = pattern.guideBars[gbId];
              const isClash = clashInfo.collidingBars.includes(gbId);
              const isVisible = visibleBars[gbId] !== false;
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
                  <span>
                    {gbId}:{activeRow[gbId]}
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
          <div className="flex flex-wrap items-center justify-center gap-2 bg-[#1D2432]/95 border border-[#324056] rounded-xl px-3 py-2 text-xs shadow-2xl">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                jumpToCourse(currentCourse - 1);
              }}
              className="p-1.5 rounded bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] cursor-pointer"
              title="Önceki Kurs"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className={`px-3 py-1.5 rounded font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                isPlaying
                  ? 'bg-[#EE6C4D] hover:bg-[#E05A3B] text-white'
                  : 'bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC]'
              }`}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Duraklat' : 'Oynat'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                jumpToCourse(currentCourse + 1);
              }}
              className="p-1.5 rounded bg-[#293241] hover:bg-[#323E52] text-[#E0FBFC] cursor-pointer"
              title="Sonraki Kurs"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <input
              type="range"
              min={0}
              max={Math.max(0, totalCourses - 1)}
              value={currentCourse}
              onChange={(e) => {
                setIsPlaying(false);
                jumpToCourse(parseInt(e.target.value, 10));
              }}
              className="w-24 sm:w-36 accent-[#98C1D9]"
              aria-label="Kurs Konumu"
            />

            <div className="flex items-center gap-1">
              <span className="text-[11px] text-[#7C90AA]">Hız:</span>
              {[0.5, 1, 2, 3, 4].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpeed(sp)}
                  className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold cursor-pointer ${
                    Math.abs(speed - sp) < 0.05
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'bg-[#151B26] text-[#A7B7CC] hover:text-white'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>

            <span className="text-[#324056]">|</span>

            <div className="flex flex-wrap items-center gap-1 text-[11px]">
              {(
                [
                  ['front', 'Tam Desen'],
                  ['knitting', 'Örme Açısı'],
                  ['macro', 'İğne Yakın'],
                  ['section', 'Yan Kesit'],
                  ['top', 'Üstten'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyCameraPreset(id)}
                  className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                    camPreset === id
                      ? 'bg-[#3D5A80] text-[#E0FBFC] ring-1 ring-[#98C1D9]/50'
                      : 'bg-[#151B26] text-[#A7B7CC] hover:bg-[#293241] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setLightBackdrop((v) => !v)}
              title={lightBackdrop ? 'Koyu Zemin' : 'Açık Teknik Zemin'}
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
