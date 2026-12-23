import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  GuideBarId,
  PatternData,
  SimulationWorkspacePrefs,
  StitchVisualStyle,
} from '../../types';
import {
  buildBarYarnStrands,
  detectGpuCapability,
  disposeObject3D,
  resolveStitchVisualStyle,
} from './gpuUtils';
import { Cpu, AlertTriangle } from 'lucide-react';
import { getActiveCanvasColorHex, isActiveThemeLight } from '../../utils/themePalettes';

export interface Gpu2DViewerActions {
  zoomIn: () => void;
  zoomOut: () => void;
  fitView: () => void;
  fitHorizontal: () => void;
  fitVertical: () => void;
  fitFull: () => void;
}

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
  actionsRef?: React.MutableRefObject<Gpu2DViewerActions | null>;
  activeCourseProgress?: number | null;
}

const STYLE_LABELS: Record<StitchVisualStyle, string> = {
  realistic_twist: 'Gerçekçi Bükümlü',
  loop_topology: 'Açık / Kapalı İlmek',
  technical_centerline: 'Teknik Merkez Çizgisi',
  inlay_focus: 'Atlama / Yatırma Odak',
  xray_wireframe: 'İskelet / Topoloji',
};

const PITCH_Y = 1.15;

export const Gpu2DFabricViewport: React.FC<Gpu2DFabricViewportProps> = ({
  pattern,
  visibleBars,
  repeatX = 1,
  repeatY = 1,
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
  const lightBackdrop = simPrefs?.gpu2dLightBackdrop ?? false;
  const visualStyle: StitchVisualStyle = resolveStitchVisualStyle(simPrefs);

  const [internalRx] = useState(Math.max(1, Math.min(4, repeatX)));
  const [internalRy] = useState(Math.max(1, Math.min(4, repeatY)));
  const rx = onChangeRepeatX ? Math.max(1, Math.min(4, repeatX)) : internalRx;
  const ry = onChangeRepeatY ? Math.max(1, Math.min(4, repeatY)) : internalRy;

  const isAutoZoom = simPrefs?.isAutoZoom ?? true;
  const [internalZoomFactor, setInternalZoomFactor] = useState(simPrefs?.gpu2dZoomFactor ?? 1);
  const zoomFactor = simPrefs?.gpu2dZoomFactor ?? internalZoomFactor;
  const setZoomFactor = (
    updater: number | ((prev: number) => number),
    nextAutoZoom?: boolean
  ) => {
    const raw = typeof updater === 'function' ? updater(zoomFactor) : updater;
    const next = Math.round(Math.max(0.4, Math.min(24, raw)) * 100) / 100;
    setInternalZoomFactor(next);
    onChangeSimPrefs?.({
      gpu2dZoomFactor: next,
      ...(nextAutoZoom !== undefined ? { isAutoZoom: nextAutoZoom } : {}),
    });
  };

  const panOffsetRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(zoomFactor);
  zoomRef.current = zoomFactor;
  const updateFrustumRef = useRef<(() => void) | null>(null);
  const updateRevealRef = useRef<((progress: number | null) => void) | null>(null);
  const activeCourseProgressRef = useRef<number | null>(activeCourseProgress);
  activeCourseProgressRef.current = activeCourseProgress;
  const prevFitKeyRef = useRef<string>('');

  const backdropStyle = simPrefs?.canvasBackdropStyle || 'dots_grid';
  const stepInterval = simPrefs?.canvasStepInterval || 1;
  const yarnThicknessScale = Math.max(0.2, Math.min(2.0, simPrefs?.yarnThicknessScale ?? 0.55));

  const built = useMemo(
    () => buildBarYarnStrands(pattern, rx, ry, visibleBars, yarnThicknessScale),
    [pattern, rx, ry, visibleBars, yarnThicknessScale]
  );

  // Compute orthographic zoom factor that cleanly fits the fabric width edge-to-edge horizontally
  const computeHorizontalFitZoom = () => {
    const container = containerRef.current;
    const curW = Math.max(300, container?.clientWidth || 960);
    const curH = Math.max(420, container?.clientHeight || 620);
    const curAspect = curW / curH;
    const fitW = Math.max(8, built.bounds.width + 2.5);
    const fitH = Math.max(8, built.bounds.height + 2.5);
    const baseHalfH = Math.max(fitH * 0.54, (fitW * 0.54) / curAspect);
    const horizHalfH = (fitW * 0.52) / curAspect;
    if (horizHalfH <= 0.01) return 1;
    return Math.round(Math.max(0.6, Math.min(24, baseHalfH / horizHalfH)) * 100) / 100;
  };

  // Compute orthographic zoom factor that cleanly fits the fabric height edge-to-edge vertically
  const computeVerticalFitZoom = () => {
    const container = containerRef.current;
    const curW = Math.max(300, container?.clientWidth || 960);
    const curH = Math.max(420, container?.clientHeight || 620);
    const curAspect = curW / curH;
    const fitW = Math.max(8, built.bounds.width + 2.5);
    const fitH = Math.max(8, built.bounds.height + 2.5);
    const baseHalfH = Math.max(fitH * 0.54, (fitW * 0.54) / curAspect);
    const vertHalfH = fitH * 0.52;
    if (vertHalfH <= 0.01) return 1;
    return Math.round(Math.max(0.4, Math.min(24, baseHalfH / vertHalfH)) * 100) / 100;
  };

  const applyFitHorizontal = () => {
    const nextZoom = computeHorizontalFitZoom();
    panOffsetRef.current = { x: 0, y: 0 };
    zoomRef.current = nextZoom;
    setZoomFactor(nextZoom, true);
    updateFrustumRef.current?.();
  };

  const applyFitVertical = () => {
    const nextZoom = computeVerticalFitZoom();
    panOffsetRef.current = { x: 0, y: 0 };
    zoomRef.current = nextZoom;
    setZoomFactor(nextZoom, false);
    updateFrustumRef.current?.();
  };

  const applyFitFull = () => {
    panOffsetRef.current = { x: 0, y: 0 };
    zoomRef.current = 1;
    setZoomFactor(1, false);
    updateFrustumRef.current?.();
  };

  useEffect(() => {
    if (!actionsRef) return;
    actionsRef.current = {
      zoomIn: () => setZoomFactor((z) => Math.min(24, z * 1.25), false),
      zoomOut: () => setZoomFactor((z) => Math.max(0.4, z * 0.8), false),
      fitView: applyFitHorizontal,
      fitHorizontal: applyFitHorizontal,
      fitVertical: applyFitVertical,
      fitFull: applyFitFull,
    };
    return () => {
      actionsRef.current = null;
    };
  });

  // Fit horizontally automatically ONLY when isAutoZoom is active; preserve manual user zoom otherwise
  useEffect(() => {
    const nextKey = `${pattern.id}_${rx}_${ry}`;
    if (prevFitKeyRef.current !== nextKey) {
      prevFitKeyRef.current = nextKey;
      if (isAutoZoom) {
        applyFitHorizontal();
      }
    }
  }, [pattern.id, rx, ry, isAutoZoom]);

  // Apply zoom button updates immediately to the active OrthographicCamera
  useEffect(() => {
    zoomRef.current = zoomFactor;
    if (updateFrustumRef.current) {
      updateFrustumRef.current();
    }
  }, [zoomFactor]);

  // Apply smooth course playback reveal without rebuilding WebGL scene
  useEffect(() => {
    updateRevealRef.current?.(activeCourseProgress);
  }, [activeCourseProgress]);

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

    const { bounds } = built;
    const fitW = Math.max(8, bounds.width + 2.5);
    const fitH = Math.max(8, bounds.height + 2.5);

    const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
    camera.position.set(bounds.centerX, bounds.centerY, 35);
    camera.lookAt(bounds.centerX, bounds.centerY, 0);

    // Crisp bright 2D CAD illumination
    scene.add(new THREE.HemisphereLight('#ffffff', '#334155', 1.05));
    const dirLight = new THREE.DirectionalLight('#f8fafc', 0.78);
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

    // Horizontal course reveal clipping plane & glowing scanline bar
    const courseClipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
    const clipPlanes = [courseClipPlane];

    const scanGroup = new THREE.Group();
    scanGroup.visible = false;
    const scanWidth = bounds.width + 2.0;
    const scanCore = new THREE.Mesh(
      new THREE.PlaneGeometry(scanWidth, 0.14),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.95 })
    );
    scanCore.position.set(0, 0, 6);
    scanGroup.add(scanCore);
    const scanGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(scanWidth, 0.85),
      new THREE.MeshBasicMaterial({
        color: '#5B9BD5',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      })
    );
    scanGlow.position.set(0, -0.35, 5.8);
    scanGroup.add(scanGlow);
    scanGroup.position.set(bounds.centerX, bounds.minY, 0);
    scene.add(scanGroup);

    // GPU Instanced Yarn Segments + Stitch Nodes per Guide Bar
    const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
    const unitNode = new THREE.SphereGeometry(1, 8, 8);
    const dummy = new THREE.Object3D();
    const upVec = new THREE.Vector3(0, 1, 0);
    const dirVec = new THREE.Vector3();
    const midVec = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    const tmpColor = new THREE.Color();

    built.bars.forEach((bar) => {
      let knitSegCount = 0;
      let inlaySegCount = 0;
      let nodeCount = 0;
      bar.strands.forEach((strand) => {
        nodeCount += strand.length;
        for (let i = 0; i < strand.length - 1; i++) {
          if (strand[i].isSkip || strand[i + 1].isSkip) inlaySegCount++;
          else knitSegCount++;
        }
      });
      const totalSegs = knitSegCount + inlaySegCount;
      if (totalSegs === 0) return;

      const baseColor = new THREE.Color(bar.color);
      const isInlayFocus = visualStyle === 'inlay_focus';
      const isCenterline = visualStyle === 'technical_centerline';
      const isWireframe = visualStyle === 'xray_wireframe';
      const isTopology = visualStyle === 'loop_topology';
      const isRealistic = visualStyle === 'realistic_twist';

      // Ambient-occlusion drop shadow + crisp dark contour silhouette for overlap/underlap leg separation
      if (isRealistic || isTopology) {
        const isLightSurface = lightBackdrop || isActiveThemeLight();
        const shadowMat = new THREE.MeshBasicMaterial({
          color: isLightSurface ? '#1e293b' : '#04070d',
          transparent: true,
          opacity: (isLightSurface ? 0.2 : 0.44) * bar.opacity,
          depthWrite: false,
          clippingPlanes: clipPlanes,
        });
        const shadowMesh = new THREE.InstancedMesh(unitCyl, shadowMat, totalSegs);
        shadowMesh.frustumCulled = false;

        const outlineMat = new THREE.MeshBasicMaterial({
          color: isLightSurface ? '#0f172a' : '#050810',
          transparent: true,
          opacity: (isLightSurface ? 0.55 : 0.72) * bar.opacity,
          depthWrite: false,
          clippingPlanes: clipPlanes,
        });
        const outlineMesh = new THREE.InstancedMesh(unitCyl, outlineMat, totalSegs);
        outlineMesh.frustumCulled = false;

        let shIdx = 0;
        bar.strands.forEach((strand) => {
          for (let i = 0; i < strand.length - 1; i++) {
            const pt = strand[i];
            const nxt = strand[i + 1];
            const zBase = bar.zLayer * 0.45;
            const segR = pt.isSkip || nxt.isSkip ? bar.radius * 0.74 : bar.radius * 1.1;

            // Soft offset AO shadow
            p1.set(pt.x + 0.085, pt.y - 0.095, zBase - 0.16);
            p2.set(nxt.x + 0.085, nxt.y - 0.095, zBase - 0.16);
            dirVec.subVectors(p2, p1);
            const len = dirVec.length();
            midVec.addVectors(p1, p2).multiplyScalar(0.5);
            dummy.position.copy(midVec);
            if (len > 0.0001) dummy.quaternion.setFromUnitVectors(upVec, dirVec.normalize());
            else dummy.quaternion.identity();
            dummy.scale.set(segR * 1.18, Math.max(0.01, len), segR * 0.35);
            dummy.updateMatrix();
            shadowMesh.setMatrixAt(shIdx, dummy.matrix);

            // Crisp dark contour rim directly behind each yarn leg
            p1.set(pt.x, pt.y, zBase - 0.055);
            p2.set(nxt.x, nxt.y, zBase - 0.055);
            midVec.addVectors(p1, p2).multiplyScalar(0.5);
            dummy.position.copy(midVec);
            dummy.scale.set(segR * 1.24, Math.max(0.01, len + segR * 0.35), segR * 0.42);
            dummy.updateMatrix();
            outlineMesh.setMatrixAt(shIdx, dummy.matrix);

            shIdx++;
          }
        });
        shadowMesh.instanceMatrix.needsUpdate = true;
        outlineMesh.instanceMatrix.needsUpdate = true;
        group.add(shadowMesh);
        group.add(outlineMesh);
      }

      // Main knit / full segment mesh
      const knitMat = new THREE.MeshStandardMaterial({
        color: isTopology ? new THREE.Color('#ffffff') : baseColor,
        roughness: isRealistic ? 0.56 : 0.48,
        metalness: 0.04,
        transparent: isInlayFocus || isCenterline || bar.opacity < 0.99,
        opacity: isInlayFocus ? 0.25 : isCenterline ? 0.35 : bar.opacity,
        depthWrite: !(isInlayFocus || isCenterline),
        clippingPlanes: clipPlanes,
      });

      const segCountMain = isInlayFocus ? knitSegCount : totalSegs;
      const segMesh =
        segCountMain > 0 ? new THREE.InstancedMesh(unitCyl, knitMat, segCountMain) : null;
      if (segMesh) segMesh.frustumCulled = false;

      // Dedicated opaque accented inlay mesh in inlay_focus mode
      let inlayMesh: THREE.InstancedMesh | null = null;
      if (isInlayFocus && inlaySegCount > 0) {
        const inlayMat = new THREE.MeshStandardMaterial({
          color: baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.15),
          emissive: baseColor,
          emissiveIntensity: 0.3,
          roughness: 0.36,
          metalness: 0.04,
          clippingPlanes: clipPlanes,
        });
        inlayMesh = new THREE.InstancedMesh(unitCyl, inlayMat, inlaySegCount);
        inlayMesh.frustumCulled = false;
      }

      const nodeMat = new THREE.MeshStandardMaterial({
        color: isTopology ? new THREE.Color('#ffffff') : baseColor,
        roughness: 0.45,
        metalness: 0.05,
        transparent: isInlayFocus || isCenterline || bar.opacity < 0.99,
        opacity: isInlayFocus ? 0.28 : isCenterline ? 0.4 : bar.opacity,
        depthWrite: !(isInlayFocus || isCenterline),
        clippingPlanes: clipPlanes,
      });
      const nodeMesh = new THREE.InstancedMesh(unitNode, nodeMat, nodeCount);
      nodeMesh.frustumCulled = false;

      const centerlinePts: number[] = [];

      let sIdx = 0;
      let iIdx = 0;
      let nIdx = 0;

      const openTint = baseColor.clone().lerp(new THREE.Color('#bae6fd'), 0.38);
      const inlayTint = baseColor.clone().lerp(new THREE.Color('#f59e0b'), 0.45);
      const closedNodeColor = new THREE.Color('#34d399');

      bar.strands.forEach((strand) => {
        for (let i = 0; i < strand.length; i++) {
          const pt = strand[i];
          dummy.position.set(pt.x, pt.y, bar.zLayer * 0.45 + (pt.isSkip ? -0.1 : 0.1));
          dummy.quaternion.identity();
          const baseNodeR = pt.isSkip ? bar.radius * 0.65 : bar.radius * 1.15;
          const r = isWireframe ? Math.max(0.085, bar.radius * 1.25) : baseNodeR;
          dummy.scale.set(r, r, r * 0.6);
          dummy.updateMatrix();
          nodeMesh.setMatrixAt(nIdx, dummy.matrix);
          if (isTopology) {
            tmpColor.copy(
              pt.isSkip ? inlayTint : pt.isClosed ? closedNodeColor : openTint
            );
            nodeMesh.setColorAt(nIdx, tmpColor);
          }
          nIdx++;

          if (i < strand.length - 1) {
            const nxt = strand[i + 1];
            const isInlaySeg = pt.isSkip || nxt.isSkip;
            p1.set(pt.x, pt.y, bar.zLayer * 0.45);
            p2.set(nxt.x, nxt.y, bar.zLayer * 0.45);

            if (isCenterline) {
              centerlinePts.push(p1.x, p1.y, p1.z + 0.18, p2.x, p2.y, p2.z + 0.18);
            }

            dirVec.subVectors(p2, p1);
            const len = dirVec.length();
            midVec.addVectors(p1, p2).multiplyScalar(0.5);

            dummy.position.copy(midVec);
            if (len > 0.0001) {
              dummy.quaternion.setFromUnitVectors(upVec, dirVec.normalize());
            } else {
              dummy.quaternion.identity();
            }

            if (isInlayFocus && isInlaySeg && inlayMesh) {
              const segR = bar.radius * 1.25;
              dummy.scale.set(segR, Math.max(0.01, len), segR * 0.7);
              dummy.updateMatrix();
              inlayMesh.setMatrixAt(iIdx++, dummy.matrix);
            } else if (segMesh) {
              const segR = isWireframe
                ? Math.max(0.035, bar.radius * 0.46)
                : isInlaySeg
                ? bar.radius * 0.72
                : bar.radius * 1.05;
              dummy.scale.set(segR, Math.max(0.01, len), segR * 0.7);
              dummy.updateMatrix();
              segMesh.setMatrixAt(sIdx, dummy.matrix);
              if (isTopology) {
                tmpColor.copy(
                  isInlaySeg ? inlayTint : pt.isClosed ? baseColor : openTint
                );
                segMesh.setColorAt(sIdx, tmpColor);
              }
              sIdx++;
            }
          }
        }
      });

      if (segMesh) {
        segMesh.instanceMatrix.needsUpdate = true;
        if (segMesh.instanceColor) segMesh.instanceColor.needsUpdate = true;
        group.add(segMesh);
      }
      if (inlayMesh) {
        inlayMesh.instanceMatrix.needsUpdate = true;
        group.add(inlayMesh);
      }
      nodeMesh.instanceMatrix.needsUpdate = true;
      if (nodeMesh.instanceColor) nodeMesh.instanceColor.needsUpdate = true;
      group.add(nodeMesh);

      if (isCenterline && centerlinePts.length > 0) {
        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(centerlinePts, 3));
        const axisColor = baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.5);
        const lineMat = new THREE.LineBasicMaterial({
          color: axisColor,
          transparent: true,
          opacity: 0.96,
          clippingPlanes: clipPlanes,
        });
        group.add(new THREE.LineSegments(lineGeo, lineMat));
      }
    });

    const applyReveal = (progress: number | null) => {
      if (progress !== null && progress !== undefined) {
        const clamped = Math.max(0, Math.min(built.totalCourses, progress));
        const activeY = clamped * PITCH_Y - 0.15 * PITCH_Y;
        courseClipPlane.constant = activeY;
        scanGroup.visible = true;
        scanGroup.position.set(bounds.centerX, activeY, 0);
      } else {
        courseClipPlane.constant = 1e6;
        scanGroup.visible = false;
      }
      renderer.render(scene, camera);
    };

    const updateCameraFrustum = () => {
      const curW = Math.max(300, container.clientWidth);
      const curH = Math.max(420, container.clientHeight);
      const curAspect = curW / curH;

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
      renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, gpuInfo.isSoftwareRenderer ? 1 : 2.5)
      );
      renderer.setSize(curW, curH);
      applyReveal(activeCourseProgressRef.current);
    };

    updateFrustumRef.current = updateCameraFrustum;
    updateRevealRef.current = applyReveal;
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
      if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
        const worldPerPx = (camera.right - camera.left) / Math.max(1, container.clientWidth);
        const rawDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        panOffsetRef.current.x += rawDelta * worldPerPx * 0.75;
        updateCameraFrustum();
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      const ndcX = rect.width > 0 ? ((e.clientX - rect.left) / rect.width) * 2 - 1 : 0;
      const ndcY = rect.height > 0 ? -(((e.clientY - rect.top) / rect.height) * 2 - 1) : 0;
      const curW = Math.max(300, container.clientWidth);
      const curH = Math.max(420, container.clientHeight);
      const curAspect = curW / curH;
      const oldHalfH = Math.max(fitH * 0.54, (fitW * 0.54) / curAspect) / zoomRef.current;
      const oldHalfW = oldHalfH * curAspect;
      const worldX = bounds.centerX + panOffsetRef.current.x + ndcX * oldHalfW;
      const worldY = bounds.centerY + panOffsetRef.current.y + ndcY * oldHalfH;

      const factor = e.deltaY < 0 ? 1.14 : 0.88;
      const next = Math.max(0.4, Math.min(24, zoomRef.current * factor));
      const newHalfH = Math.max(fitH * 0.54, (fitW * 0.54) / curAspect) / next;
      const newHalfW = newHalfH * curAspect;

      panOffsetRef.current = {
        x: worldX - bounds.centerX - ndcX * newHalfW,
        y: worldY - bounds.centerY - ndcY * newHalfH,
      };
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
      updateRevealRef.current = null;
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
  }, [built, visualStyle, lightBackdrop, backdropStyle, stepInterval, gpuInfo]);

  if (!gpuInfo.supported || contextLost) {
    return (
      <div className="w-full h-[calc(100vh-124px)] lg:h-[calc(100vh-64px)] min-h-[440px] bg-transparent flex flex-col items-center justify-center p-6 text-center space-y-3">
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
    <div className="relative w-full h-[calc(100vh-124px)] lg:h-[calc(100vh-64px)] min-h-[440px] bg-transparent overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top-Left Compact Spec Badge */}
      <div className="absolute top-14 left-3 z-10 flex flex-wrap items-center gap-2 bg-[#1D2432]/90 border border-[#324056] rounded-lg px-2.5 py-1 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-[#98C1D9]">
          <Cpu className="w-3.5 h-3.5" />
          <span>Vektör 2D</span>
        </span>
        <span className="text-[#4F617B]">·</span>
        <span className="text-[11px] font-medium text-[#E0FBFC]">
          {STYLE_LABELS[visualStyle]}
        </span>
        <span className="text-[#4F617B]">·</span>
        <span className="font-mono text-[#F1F5F9] tabular-nums">
          {built.totalCols} iğne × {built.totalCourses} kurs
        </span>
        <span className="hidden md:inline text-[#4F617B]">·</span>
        <span className="hidden md:inline font-mono text-[11px] text-[#A7B7CC] tabular-nums">
          {built.totalSegments.toLocaleString('tr-TR')} segment
        </span>
        <span className="hidden xl:inline text-[#4F617B]">·</span>
        <span className="hidden xl:inline text-[11px] text-[#7C90AA]">
          Shift + Sürükle/Tekerlek: Kaydır
        </span>
      </div>
    </div>
  );
};
