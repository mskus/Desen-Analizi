import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  Fabric3DRenderStyle,
  GuideBarConfig,
  GuideBarId,
  PatternData,
  SimulationWorkspacePrefs,
  StitchVisualStyle,
} from '../../types';
import {
  buildFinalFourStepRows,
  ComputedStepRow,
  DEFAULT_HRD6_MODES,
  loadPatternTableExtras,
  resolvePatternTableSettings,
  StitchLoopMode,
  TableCalcSettings,
} from '../../utils/patternTableCalc';

export function resolveStitchVisualStyle(
  simPrefs?: Partial<SimulationWorkspacePrefs> | null
): StitchVisualStyle {
  if (simPrefs?.stitchVisualStyle && simPrefs.stitchVisualStyle !== 'inlay_focus') {
    return simPrefs.stitchVisualStyle;
  }
  const legacy: Fabric3DRenderStyle | undefined = simPrefs?.fabric3dRenderStyle;
  if (legacy === 'wireframe') return 'xray_wireframe';
  if (legacy === 'topology') return 'loop_topology';
  return 'realistic_twist';
}

export const GUIDE_BAR_IDS: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];

export interface GpuCapabilityInfo {
  supported: boolean;
  rendererName: string;
  isSoftwareRenderer: boolean;
}

export interface PatternBounds2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export function detectGpuCapability(): GpuCapabilityInfo {
  if (typeof document === 'undefined') {
    return { supported: false, rendererName: 'Sunucu', isSoftwareRenderer: true };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { supported: false, rendererName: 'WebGL Yok', isSoftwareRenderer: true };
    }
    let rendererName = 'WebGL2 GPU';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const raw = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      if (typeof raw === 'string' && raw.trim()) {
        rendererName = raw.trim();
      }
    }
    const isSoftwareRenderer = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      rendererName
    );
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, rendererName, isSoftwareRenderer };
  } catch {
    return { supported: false, rendererName: 'WebGL Hata', isSoftwareRenderer: true };
  }
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const disposeMat = (m: THREE.Material) => {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        if (std.bumpMap) std.bumpMap.dispose();
        if (std.roughnessMap) std.roughnessMap.dispose();
        if (std.normalMap) std.normalMap.dispose();
        if (std.aoMap) std.aoMap.dispose();
        m.dispose();
      };
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach(disposeMat);
      } else {
        disposeMat(mesh.material);
      }
    }
  });
}

export interface YarnTextureOptions {
  twistDirection?: 'S' | 'Z';
  totalCourses?: number;
}

function computeYarnRepeatU(totalCourses?: number): number {
  const safeCourses = Math.max(1, totalCourses ?? 6);
  return Math.max(4, Math.min(240, Math.round(safeCourses * 3.5 * 10) / 10));
}

/**
 * Generates a sharp 256×256 seamless multi-filament S/Z-twist bump heightmap with deep
 * inter-ply valley creases and fine micro-filament fiber ridges.
 * Repeat along the yarn axis scales dynamically with totalCourses * 3.5 for natural twist density.
 */
export function createYarnTwistBumpTexture(
  options: YarnTextureOptions = {}
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const dirSign = options.twistDirection === 'S' ? -1 : 1;
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size; // circumference around yarn tube
    for (let x = 0; x < size; x++) {
      const u = x / size; // length along yarn axis

      // 3-ply primary helical twist (S or Z direction, seamless integer tiling)
      const plyPhase = twoPi * (u * 3.0 + dirSign * v * 3.0);
      const plyCos = 0.5 + 0.5 * Math.cos(plyPhase);
      // Rounded fiber bundle dome with crisp deep valley grooves between plies
      const plyDome = Math.pow(plyCos, 0.46);
      const valleyGroove = Math.pow(Math.max(0, Math.min(1, plyCos * 1.12 - 0.08)), 1.65);

      // Multi-filament micro-strands twisted slightly steeper inside each ply
      const microPhase =
        twoPi * (u * 18.0 + dirSign * v * 12.0) + Math.sin(plyPhase) * 0.55;
      const microStrand = Math.pow(0.5 + 0.5 * Math.cos(microPhase), 0.72);

      // Secondary high-frequency combed filament striations
      const finePhase = twoPi * (u * 42.0 + dirSign * v * 27.0);
      const fineStriation = 0.5 + 0.5 * Math.sin(finePhase);

      // Deep crevice attenuation ensures inter-ply grooves carve dark shadows in bump shading
      const rawHeight =
        plyDome * 0.54 +
        valleyGroove * 0.22 +
        microStrand * 0.17 +
        fineStriation * 0.07;
      const height = Math.max(0, Math.min(1, rawHeight * (0.35 + 0.65 * valleyGroove)));

      const val = Math.round(height * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(computeYarnRepeatU(options.totalCourses), 2);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a matching 256×256 linear roughness texture where inter-ply grooves are matte/rough
 * and raised filament crowns carry subtle silky textile specular response (no plastic sheen).
 */
export function createYarnMicroRoughnessTexture(
  options: YarnTextureOptions = {}
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const dirSign = options.twistDirection === 'S' ? -1 : 1;
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const plyPhase = twoPi * (u * 3.0 + dirSign * v * 3.0);
      const plyCrest = 0.5 + 0.5 * Math.cos(plyPhase);
      const microPhase = twoPi * (u * 18.0 + dirSign * v * 12.0) + Math.sin(plyPhase) * 0.55;
      const microCrest = 0.5 + 0.5 * Math.cos(microPhase);

      // Roughness multiplier in [0.76..1.0]: valleys stay very matte (1.0), filament peaks slightly smoother (0.76)
      const roughVal = Math.max(
        0.74,
        Math.min(1.0, 1.0 - plyCrest * 0.16 - microCrest * 0.08)
      );
      const byteVal = Math.round(roughVal * 255);
      const idx = (y * size + x) * 4;
      data[idx] = byteVal;
      data[idx + 1] = byteVal;
      data[idx + 2] = byteVal;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  // Linear data texture (NoColorSpace) for PBR roughnessMap
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(computeYarnRepeatU(options.totalCourses), 2);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle 256×256 sRGB fiber-tone variation & micro-AO texture multiplied with yarn color
 * so inter-ply valleys naturally darken and individual multi-filaments show authentic spun depth.
 */
export function createYarnMicroAlbedoTexture(
  options: YarnTextureOptions = {}
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const dirSign = options.twistDirection === 'S' ? -1 : 1;
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const plyPhase = twoPi * (u * 3.0 + dirSign * v * 3.0);
      const plyCrest = Math.pow(0.5 + 0.5 * Math.cos(plyPhase), 0.55);
      const microPhase = twoPi * (u * 18.0 + dirSign * v * 12.0) + Math.sin(plyPhase) * 0.5;
      const microFiber = 0.5 + 0.5 * Math.cos(microPhase);
      const fineJitter = 0.5 + 0.5 * Math.sin(twoPi * (u * 42.0 + dirSign * v * 27.0));

      // Subtle multi-filament luminance in [0.68..1.0] preserving yarn hue while carving ply depth
      const lum = Math.max(
        0.66,
        Math.min(1.0, 0.66 + plyCrest * 0.24 + microFiber * 0.07 + fineJitter * 0.03)
      );
      const val = Math.round(lum * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(computeYarnRepeatU(options.totalCourses), 2);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface YarnCoursePoint {
  x: number;
  y: number;
  z: number;
  isSkip: boolean;
  isClosed?: boolean;
}

export interface BarYarnStrands {
  gbId: GuideBarId;
  color: string;
  radius: number;
  opacity: number;
  zLayer: number;
  strands: YarnCoursePoint[][];
}

/**
 * Matches SimulationTab.tsx needle column span exactly (up to 300 needles, never cropping patterns).
 */
export function getPatternNeedleSpan(pattern: PatternData): number {
  const safetyMax = pattern.safety?.maxAllowedNeedleNumber ?? 18;
  return Math.max(4, Math.min(300, safetyMax + 1));
}

export function isNeedleThreaded(
  cfg: GuideBarConfig | undefined,
  needleIndex: number,
  needleSpan: number
): boolean {
  if (!cfg) return false;
  const baseN = ((needleIndex % needleSpan) + needleSpan) % needleSpan;
  const arr = cfg.threadingArray;
  if (Array.isArray(arr) && arr.length > 0) {
    if (typeof arr[baseN] === 'boolean') return arr[baseN];
    return Boolean(arr[baseN % arr.length]);
  }
  return baseN % 2 === 0;
}

export function dtexToRadius(dtex: number, scaleMultiplier = 1): number {
  const safeDtex = Math.max(20, Math.min(2400, dtex || 150));
  const base = 0.044 + Math.sqrt(safeDtex / 150) * 0.054;
  return Math.max(0.018, Math.min(0.3, base * scaleMultiplier));
}

/**
 * Builds a unit-height, unit-radius 3-ply helically twisted cylindrical tube geometry
 * for crisp 3D warp yarns in NeedleKinematics3DViewer (replaces flat cylinders / 1px lines).
 */
export function createTwistedWarpTubeGeometry(
  radialSegments = 12,
  heightSegments = 14
): THREE.CylinderGeometry {
  const rSegs = Math.max(8, radialSegments);
  const hSegs = Math.max(6, heightSegments);
  const geo = new THREE.CylinderGeometry(1, 1, 1, rSegs, hSegs, true);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const theta = Math.atan2(z, x);
    const yNorm = y + 0.5; // 0..1 along tube height
    // Subtle 3-ply helical twist lobing along the yarn axis
    const plyLobe = 1.0 + 0.11 * Math.cos(3.0 * theta + yNorm * Math.PI * 10.0);
    pos.setXYZ(i, x * plyLobe, y, z * plyLobe);
    if (uv) {
      uv.setXY(i, uv.getX(i), yNorm * 4.5);
    }
  }
  pos.needsUpdate = true;
  if (uv) uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Computes perspective camera distance so an axis-aligned width × height box fits completely
 * within the viewport regardless of aspect ratio.
 */
export function computeFitCameraDistance(
  boxWidth: number,
  boxHeight: number,
  fovDeg: number,
  aspect: number,
  padding = 1.18
): number {
  const safeAspect = Math.max(0.35, aspect || 1.5);
  const vFovRad = (fovDeg * Math.PI) / 180;
  const halfTanV = Math.tan(vFovRad / 2);
  const halfTanH = halfTanV * safeAspect;
  const distV = (Math.max(2, boxHeight) * 0.5) / halfTanV;
  const distH = (Math.max(2, boxWidth) * 0.5) / halfTanH;
  return Math.max(distV, distH) * padding;
}

export interface FourStepCourseBundle {
  courseIndex: number;
  s1: Record<GuideBarId, number>;
  s2: Record<GuideBarId, number>;
  s3: Record<GuideBarId, number>;
  s4: Record<GuideBarId, number>;
  skippedBars: Partial<Record<GuideBarId, boolean>>;
}

export interface FourStepPatternContext {
  bundles: FourStepCourseBundle[];
  barModes: Record<GuideBarId, StitchLoopMode>;
  settings: TableCalcSettings;
  expandedRows: ComputedStepRow[];
}

/**
 * Single Source of Truth helper: builds per-course [s1, s2, s3, s4] bundles and active StitchLoopModes
 * from `pattern.rows` + `pattern.tableExtras` (with automatic backward-compatible defaults).
 */
export function buildFourStepCourseBundles(
  pattern: PatternData,
  overrideSettings?: Partial<TableCalcSettings> | null
): FourStepPatternContext {
  const rows = Array.isArray(pattern.rows) && pattern.rows.length > 0 ? pattern.rows : [];
  const settings = resolvePatternTableSettings(pattern, overrideSettings);
  const tableExtras = loadPatternTableExtras(pattern);
  const expandedRows = buildFinalFourStepRows(rows, settings, tableExtras);

  const bundles: FourStepCourseBundle[] = [];
  for (let i = 0; i < expandedRows.length; i += 4) {
    const r1 = expandedRows[i];
    if (!r1) continue;
    const r2 = expandedRows[i + 1] ?? r1;
    const r3 = expandedRows[i + 2] ?? r2;
    const r4 = expandedRows[i + 3] ?? r3;
    bundles.push({
      courseIndex: r1.courseIndex || Math.floor(i / 4) + 1,
      s1: r1.values,
      s2: r2.values,
      s3: r3.values,
      s4: r4.values,
      skippedBars: {
        ...(r1.skippedBars || {}),
        ...(r2.skippedBars || {}),
        ...(r3.skippedBars || {}),
        ...(r4.skippedBars || {}),
      },
    });
  }

  const barModes: Record<GuideBarId, StitchLoopMode> = {
    ...DEFAULT_HRD6_MODES,
    ...(settings.barModes || {}),
  };

  return { bundles, barModes, settings, expandedRows };
}

export interface StitchStepTopology {
  mode: StitchLoopMode;
  hasFrontOverlap: boolean;
  hasBackOverlap: boolean;
  isInlayOrSkip: boolean;
  isFrontClosed: boolean;
  isBackClosed: boolean;
  frontDir: number;
  backDir: number;
  frontCenterStep: number;
  backCenterStep: number;
  inlayStartStep: number;
  inlayEndStep: number;
  widthScale: number;
  pileAmplitude: number;
}

/**
 * Shared topology interpreter for all 11 StitchLoopMode values across 3D Fabric, 2D Vector, and 2D Fabric renderers.
 */
export function resolveStitchLoopTopology(
  mode: StitchLoopMode,
  s1: number,
  s2: number,
  s3: number,
  s4: number,
  nextS1: number,
  nextS3: number
): StitchStepTopology {
  const isDoubleBed = mode === 'double_bed';
  const isBackOnly = mode === 'back_bed';
  const isInlayMode = mode === 'inlay';

  const hasFrontOverlap = !isInlayMode && !isBackOnly && s1 !== s2;
  const hasBackOverlap = (isDoubleBed || isBackOnly) && s3 !== s4;
  const isInlayOrSkip = !hasFrontOverlap && !hasBackOverlap;

  const frontDir = s2 !== s1 ? Math.sign(s2 - s1) : 1;
  const backDir = s4 !== s3 ? Math.sign(s4 - s3) : 1;

  // Determine closed vs open lap from mode semantics + 4-step chain directions
  let isFrontClosed = false;
  if (hasFrontOverlap) {
    if (mode === 'closed_lap' || mode === 'pillar' || mode === 'terry_pile') {
      isFrontClosed = true;
    } else if (mode === 'open_lap') {
      isFrontClosed = false;
    } else if (mode === 'tricot' || mode === 'cord' || mode === 'atlas') {
      // For single-bed warp modes, Step 3 -> Step 4 encodes the return/underlap orientation
      const returnDir = s4 !== s3 ? Math.sign(s4 - s3) : Math.sign(nextS1 - s2);
      isFrontClosed = returnDir !== 0 && frontDir !== returnDir;
    } else {
      // double_bed / front_bed legacy & chain check
      const underDir = Math.sign(nextS1 - s2);
      isFrontClosed = underDir !== 0 && frontDir !== underDir;
    }
  }

  let isBackClosed = false;
  if (hasBackOverlap) {
    const nextBackStart = isBackOnly ? nextS3 : nextS1;
    const underBackDir = Math.sign(nextBackStart - s4);
    isBackClosed = underBackDir !== 0 && backDir !== underBackDir;
  }

  const widthScale = mode === 'pillar' ? 0.78 : 1.0;
  const pileAmplitude =
    mode === 'terry_pile' && hasFrontOverlap
      ? Math.max(1, Math.min(4, Math.abs(s3 - s2)))
      : 0;

  return {
    mode,
    hasFrontOverlap,
    hasBackOverlap,
    isInlayOrSkip,
    isFrontClosed,
    isBackClosed,
    frontDir,
    backDir,
    frontCenterStep: (s1 + s2) * 0.5,
    backCenterStep: (s3 + s4) * 0.5,
    inlayStartStep: s1,
    inlayEndStep: s4,
    widthScale,
    pileAmplitude,
  };
}

export function buildBarYarnStrands(
  pattern: PatternData,
  repeatX: number,
  repeatY: number,
  visibleBars: Record<GuideBarId, boolean>,
  thicknessMultiplier = 1
): {
  bars: BarYarnStrands[];
  totalWidth: number;
  totalHeight: number;
  totalCols: number;
  totalCourses: number;
  totalSegments: number;
  bounds: PatternBounds2D;
} {
  const { bundles, barModes } = buildFourStepCourseBundles(pattern);
  const baseCourseCount = bundles.length;
  const needleSpan = getPatternNeedleSpan(pattern);
  const rx = Math.max(1, Math.min(4, Math.round(repeatX)));
  const ry = Math.max(1, Math.min(6, Math.round(repeatY)));

  const activeBars = GUIDE_BAR_IDS.filter(
    (id) => pattern.guideBars?.[id]?.active && visibleBars[id] !== false
  ).sort((a, b) => (pattern.guideBars[a]?.zIndex ?? 3) - (pattern.guideBars[b]?.zIndex ?? 3));

  const pitchX = 1.0;
  const pitchY = 1.15;
  const totalCourses = Math.max(1, baseCourseCount * ry);
  const totalCols = needleSpan * rx;
  let totalSegments = 0;

  // Preserve full 5-point loop geometry on 176-needle fabrics for sharp macro inspection
  const estimatedStitches = totalCols * totalCourses * Math.max(1, activeBars.length);
  const compactLoops = estimatedStitches > 42000;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const trackBounds = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  const bars: BarYarnStrands[] = activeBars.map((gbId, layerIdx) => {
    const cfg = pattern.guideBars[gbId];
    const zIndex = cfg.zIndex ?? layerIdx + 1;
    const zLayer = (zIndex - 3.5) * 0.36;
    const radius = dtexToRadius(cfg.dtex, thicknessMultiplier);
    const barMode: StitchLoopMode = barModes[gbId] || 'double_bed';

    const strands: YarnCoursePoint[][] = [];

    if (baseCourseCount === 0) {
      return {
        gbId,
        color: cfg.color || '#38bdf8',
        radius,
        opacity: typeof cfg.opacity === 'number' ? Math.max(0.2, Math.min(1, cfg.opacity)) : 1,
        zLayer,
        strands,
      };
    }

    for (let colIdx = 0; colIdx < totalCols; colIdx++) {
      if (!isNeedleThreaded(cfg, colIdx, needleSpan)) continue;

      const points: YarnCoursePoint[] = [];

      for (let repYIdx = 0; repYIdx < ry; repYIdx++) {
        for (let bIdx = 0; bIdx < baseCourseCount; bIdx++) {
          const bundle = bundles[bIdx];
          const nextBundle = bundles[(bIdx + 1) % baseCourseCount];
          const s1 = bundle.s1[gbId] ?? 0;
          const s2 = bundle.s2[gbId] ?? s1;
          const s3 = bundle.s3[gbId] ?? s2;
          const s4 = bundle.s4[gbId] ?? s3;
          const nextS1 = nextBundle.s1[gbId] ?? s1;
          const nextS3 = nextBundle.s3[gbId] ?? nextS1;

          const topo = resolveStitchLoopTopology(barMode, s1, s2, s3, s4, nextS1, nextS3);
          const courseNum = repYIdx * baseCourseCount + bIdx;
          const wy = courseNum * pitchY;

          if (topo.isInlayOrSkip) {
            const xStart = (colIdx + topo.inlayStartStep) * pitchX;
            const xEnd = (colIdx + topo.inlayEndStep) * pitchX;
            const zInlay = zLayer - 0.24;
            trackBounds(xStart, wy);
            points.push({ x: xStart, y: wy - 0.08 * pitchY, z: zInlay, isSkip: true, isClosed: false });
            if (Math.abs(xEnd - xStart) > 0.05) {
              trackBounds(xEnd, wy);
              points.push({ x: xEnd, y: wy + 0.08 * pitchY, z: zInlay, isSkip: true, isClosed: false });
            }
            continue;
          }

          const pushVectorLoop = (
            cx: number,
            cy: number,
            zBedOffset: number,
            dir: number,
            isClosed: boolean,
            widthScale: number
          ) => {
            trackBounds(cx, cy);
            if (compactLoops) {
              points.push({ x: cx, y: cy, z: zLayer + zBedOffset, isSkip: false, isClosed });
              return;
            }
            const d = dir >= 0 ? 1 : -1;
            const hw = 0.22 * widthScale * pitchX;
            const zNeck = zLayer + zBedOffset - 0.08;
            const zHead = zLayer + zBedOffset + 0.16;
            if (isClosed) {
              // Crossed legs at neck with ±Z separation
              points.push({ x: cx + 0.08 * d * widthScale, y: cy - 0.24 * pitchY, z: zNeck + 0.04, isSkip: false, isClosed: true });
              points.push({ x: cx - hw * d, y: cy + 0.14 * pitchY, z: zHead, isSkip: false, isClosed: true });
              points.push({ x: cx, y: cy + 0.34 * pitchY, z: zHead + 0.04, isSkip: false, isClosed: true });
              points.push({ x: cx + hw * d, y: cy + 0.14 * pitchY, z: zHead, isSkip: false, isClosed: true });
              points.push({ x: cx - 0.08 * d * widthScale, y: cy - 0.22 * pitchY, z: zNeck - 0.04, isSkip: false, isClosed: true });
            } else {
              // Open parallel U-arch legs
              points.push({ x: cx - 0.23 * d * widthScale, y: cy - 0.22 * pitchY, z: zNeck, isSkip: false, isClosed: false });
              points.push({ x: cx - hw * d, y: cy + 0.16 * pitchY, z: zHead, isSkip: false, isClosed: false });
              points.push({ x: cx, y: cy + 0.34 * pitchY, z: zHead + 0.04, isSkip: false, isClosed: false });
              points.push({ x: cx + hw * d, y: cy + 0.16 * pitchY, z: zHead, isSkip: false, isClosed: false });
              points.push({ x: cx + 0.23 * d * widthScale, y: cy - 0.22 * pitchY, z: zNeck, isSkip: false, isClosed: false });
            }
          };

          if (topo.hasFrontOverlap) {
            const frontCx = (colIdx + topo.frontCenterStep) * pitchX;
            const frontCy = topo.hasBackOverlap ? wy - 0.12 * pitchY : wy;
            const frontZ = barMode === 'double_bed' ? 0.22 : 0.12;
            pushVectorLoop(frontCx, frontCy, frontZ, topo.frontDir, topo.isFrontClosed, topo.widthScale);

            // Surface terry pile arch protruding forward (+Z) and slightly taller (+Y)
            if (topo.pileAmplitude > 0 && !compactLoops) {
              const pileLift = 0.28 + topo.pileAmplitude * 0.06;
              const pileArchY = frontCy + (0.42 + topo.pileAmplitude * 0.05) * pitchY;
              const pileSpread = 0.18 * pitchX;
              points.push({ x: frontCx - pileSpread, y: frontCy + 0.15 * pitchY, z: zLayer + frontZ + 0.16, isSkip: false, isClosed: true });
              points.push({ x: frontCx, y: pileArchY, z: zLayer + frontZ + pileLift, isSkip: false, isClosed: true });
              points.push({ x: frontCx + pileSpread, y: frontCy + 0.12 * pitchY, z: zLayer + frontZ + 0.14, isSkip: false, isClosed: true });
            }
          }

          if (topo.hasBackOverlap) {
            const backCx = (colIdx + topo.backCenterStep) * pitchX;
            const backCy = topo.hasFrontOverlap ? wy + 0.24 * pitchY : wy;
            const backZ = barMode === 'double_bed' ? -0.22 : -0.14;
            pushVectorLoop(backCx, backCy, backZ, topo.backDir, topo.isBackClosed, topo.widthScale);
          }
        }
      }

      if (points.length >= 2) {
        totalSegments += points.length - 1;
        strands.push(points);
      }
    }

    return {
      gbId,
      color: cfg.color || '#38bdf8',
      radius,
      opacity: typeof cfg.opacity === 'number' ? Math.max(0.2, Math.min(1, cfg.opacity)) : 1,
      zLayer,
      strands,
    };
  });

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = totalCols * pitchX;
    minY = 0;
    maxY = totalCourses * pitchY;
  }

  const width = Math.max(4, maxX - minX + 1.2);
  const height = Math.max(4, maxY - minY + 1.2);

  return {
    bars,
    totalWidth: width,
    totalHeight: height,
    totalCols,
    totalCourses,
    totalSegments,
    bounds: {
      minX: minX - 0.6,
      maxX: maxX + 0.6,
      minY: minY - 0.6,
      maxY: maxY + 0.6,
      width,
      height,
      centerX: (minX + maxX) * 0.5,
      centerY: (minY + maxY) * 0.5,
    },
  };
}

export interface TexMindBarMeshData {
  gbId: GuideBarId;
  color: string;
  opacity: number;
  zIndex: number;
  /** Normalized 0 (back-most bar) -> 1 (front-most bar) depth factor for layer shading contrast */
  layerOrder: number;
  geometry: THREE.BufferGeometry;
  strandCount: number;
  centerlineGeometry?: THREE.BufferGeometry;
  knitGeometry?: THREE.BufferGeometry;
  inlayGeometry?: THREE.BufferGeometry;
  closedLoopGeometry?: THREE.BufferGeometry;
  openLoopGeometry?: THREE.BufferGeometry;
  nodePositions?: Float32Array;
}

export interface MacroWindowOptions {
  enabled: boolean;
  maxCols?: number;
  maxCourses?: number;
}

function appendCurveCenterline(
  targetPositions: number[],
  curve: THREE.CatmullRomCurve3,
  samples: number
): void {
  const pts = curve.getPoints(Math.max(4, samples));
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    targetPositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
}

function mergeOptionalGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | undefined {
  if (geos.length === 0) return undefined;
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  if (!merged) return undefined;
  merged.computeVertexNormals();
  return merged;
}

/**
 * Unified 3D fabric geometry builder: delegates directly to the 4-step single-source-of-truth
 * `buildTexMindFabricGeometriesV2` engine so every 3D viewport shares identical stitch topology.
 */
export function buildTexMindFabricGeometries(
  pattern: PatternData,
  options: {
    repeatX: number;
    repeatY: number;
    visibleBars: Record<GuideBarId, boolean>;
    thicknessMultiplier?: number;
    zDepthMultiplier?: number;
    radialSegments?: number;
    highDetailMacro?: boolean;
    macroWindow?: MacroWindowOptions;
    styleHint?: StitchVisualStyle;
    pitchX?: number;
    pitchY?: number;
    overrideCourses?: number;
    tableSettings?: TableCalcSettings;
  }
): {
  barMeshes: TexMindBarMeshData[];
  totalWidth: number;
  totalHeight: number;
  totalCols: number;
  totalCourses: number;
  renderedCols: number;
  renderedCourses: number;
  isMacroWindowed: boolean;
  totalLoops: number;
  bounds: PatternBounds2D;
} {
  const res = buildTexMindFabricGeometriesV2(pattern, options);
  return {
    barMeshes: res.barMeshes,
    totalWidth: res.totalWidth,
    totalHeight: res.totalHeight,
    totalCols: res.totalCols,
    totalCourses: res.totalCourses,
    renderedCols: res.renderedCols,
    renderedCourses: res.renderedCourses,
    isMacroWindowed: res.isMacroWindowed,
    totalLoops: res.totalLoops,
    bounds: res.bounds,
  };
}

export interface TexMindFabricV2Result {
  barMeshes: TexMindBarMeshData[];
  totalWidth: number;
  totalHeight: number;
  totalCols: number;
  totalCourses: number;
  renderedCols: number;
  renderedCourses: number;
  courseStart: number;
  isMacroWindowed: boolean;
  totalLoops: number;
  openLoops: number;
  closedLoops: number;
  inlayCount: number;
  bounds: PatternBounds2D;
}

function pushSafeControlPoint(pts: THREE.Vector3[], x: number, y: number, z: number): void {
  if (pts.length > 0) {
    const prev = pts[pts.length - 1];
    const dx = prev.x - x;
    const dy = prev.y - y;
    const dz = prev.z - z;
    if (dx * dx + dy * dy + dz * dz < 1e-6) {
      return;
    }
  }
  pts.push(new THREE.Vector3(x, y, z));
}

function appendV2LoopPoints(
  pts: THREE.Vector3[],
  params: {
    cx: number;
    cy: number;
    zBed: number;
    bedSign: 1 | -1;
    barLayerOffset: number;
    dirOver: number;
    isClosed: boolean;
    radius: number;
    pitchX: number;
    pitchY: number;
    zDepth: number;
    detailMode: 'high' | 'medium' | 'compact';
    loopSpanNeedles: number;
    widthScale?: number;
  }
): { entryX: number; exitX: number; exitY: number } {
  const {
    cx,
    cy,
    zBed,
    bedSign,
    barLayerOffset,
    dirOver,
    isClosed,
    radius,
    pitchX,
    pitchY,
    zDepth,
    detailMode,
    loopSpanNeedles,
    widthScale = 1.0,
  } = params;

  const d = dirOver >= 0 ? 1 : -1;
  // Scale loop width subtly for wider overlaps or tight vertical pillar chain stitches
  const widthFactor =
    Math.min(1.25, Math.max(0.95, 0.72 + loopSpanNeedles * 0.28)) * widthScale;
  const halfShoulderX = 0.22 * widthFactor * pitchX;
  const halfLegX = 0.25 * widthFactor * pitchX;

  const zHead = zBed + bedSign * (0.21 * zDepth) + barLayerOffset * 0.42;
  const zCrownApex = zHead + bedSign * (0.06 * zDepth);
  const zShoulder = zBed + bedSign * (0.12 * zDepth) + barLayerOffset * 0.52;
  const zNeckBase = zBed - bedSign * (0.07 * zDepth) + barLayerOffset * 0.72;

  // Closed loop legs cross at the neck and separate clearly along Z
  const crossZOffset = Math.max(0.58 * radius, 0.036 * zDepth);
  const neckY = cy - 0.22 * pitchY;
  const crownY = cy + (widthScale < 0.9 ? 0.62 : 0.56) * pitchY;

  if (isClosed) {
    const entryX = cx + 0.08 * widthScale * d * pitchX;
    const exitX = cx - 0.08 * widthScale * d * pitchX;
    const zEntryNeck = zNeckBase + bedSign * crossZOffset;
    const zExitNeck = zNeckBase - bedSign * crossZOffset;

    if (detailMode === 'compact') {
      // Minimum 5 control points so 176+ needle fabrics retain rounded crowns & crossed legs
      pushSafeControlPoint(pts, entryX, neckY, zEntryNeck);
      pushSafeControlPoint(pts, cx - halfShoulderX * d, cy + 0.26 * pitchY, zHead);
      pushSafeControlPoint(pts, cx, crownY, zCrownApex);
      pushSafeControlPoint(pts, cx + halfShoulderX * d, cy + 0.26 * pitchY, zHead);
      pushSafeControlPoint(pts, exitX, neckY, zExitNeck);
    } else {
      // 7-point sculptural closed Omega loop with Z-separated crossing legs
      pushSafeControlPoint(pts, entryX, neckY - 0.04 * pitchY, zEntryNeck);
      pushSafeControlPoint(pts, cx - halfLegX * d, cy + 0.06 * pitchY, zShoulder);
      pushSafeControlPoint(pts, cx - halfShoulderX * d, cy + 0.40 * pitchY, zHead);
      pushSafeControlPoint(pts, cx, crownY + 0.04 * pitchY, zCrownApex);
      pushSafeControlPoint(pts, cx + halfShoulderX * d, cy + 0.40 * pitchY, zHead);
      pushSafeControlPoint(pts, cx + halfLegX * d, cy + 0.06 * pitchY, zShoulder);
      pushSafeControlPoint(pts, exitX, neckY - 0.04 * pitchY, zExitNeck);
    }

    return { entryX, exitX, exitY: neckY };
  }

  // Open loop: legs stay uncrossed forming a clean open U-arch
  const entryX = cx - 0.24 * widthFactor * d * pitchX;
  const exitX = cx + 0.24 * widthFactor * d * pitchX;

  if (detailMode === 'compact') {
    // Minimum 5 control points for rounded open U-arch in compact mode
    pushSafeControlPoint(pts, entryX, neckY, zNeckBase);
    pushSafeControlPoint(pts, cx - halfShoulderX * d, cy + 0.28 * pitchY, zHead);
    pushSafeControlPoint(pts, cx, crownY, zCrownApex);
    pushSafeControlPoint(pts, cx + halfShoulderX * d, cy + 0.28 * pitchY, zHead);
    pushSafeControlPoint(pts, exitX, neckY, zNeckBase);
  } else {
    // 7-point smooth open U-arch loop
    pushSafeControlPoint(pts, entryX, neckY - 0.04 * pitchY, zNeckBase);
    pushSafeControlPoint(pts, cx - halfLegX * d, cy + 0.08 * pitchY, zShoulder);
    pushSafeControlPoint(pts, cx - halfShoulderX * d, cy + 0.40 * pitchY, zHead);
    pushSafeControlPoint(pts, cx, crownY + 0.04 * pitchY, zCrownApex);
    pushSafeControlPoint(pts, cx + halfShoulderX * d, cy + 0.40 * pitchY, zHead);
    pushSafeControlPoint(pts, cx + halfLegX * d, cy + 0.08 * pitchY, zShoulder);
    pushSafeControlPoint(pts, exitX, neckY - 0.04 * pitchY, zNeckBase);
  }

  return { entryX, exitX, exitY: neckY };
}

/**
 * Isolated v2 True-Loop 3D Geometry Engine (Test):
 * Consumes the 4-step machine notation `[s1, s2, s3, s4]` and `barModes` from `buildFinalFourStepRows`,
 * derives Closed Loops (Z-separated crossed legs), Open Loops (uncrossed U-arch), and Inlays/Skips,
 * separates Front/Back needle beds along `±zDepth * 0.45`, layers underlaps by `zIndex`,
 * and preserves at least 5 control points per loop even in compact mode for 176+ needle patterns.
 */
export function buildTexMindFabricGeometriesV2(
  pattern: PatternData,
  options: {
    repeatX: number;
    repeatY: number;
    visibleBars: Record<GuideBarId, boolean>;
    thicknessMultiplier?: number;
    zDepthMultiplier?: number;
    radialSegments?: number;
    highDetailMacro?: boolean;
    macroWindow?: MacroWindowOptions;
    styleHint?: StitchVisualStyle;
    pitchX?: number;
    pitchY?: number;
    overrideCourses?: number;
    tableSettings?: TableCalcSettings;
  }
): TexMindFabricV2Result {
  const rows = Array.isArray(pattern.rows) && pattern.rows.length > 0 ? pattern.rows : [];
  const needleSpan = getPatternNeedleSpan(pattern);
  const rx = Math.max(1, Math.min(4, Math.round(options.repeatX)));
  const ry = Math.max(1, Math.min(8, Math.round(options.repeatY)));
  const pitchX = options.pitchX ?? 1.0;
  const pitchY = options.pitchY ?? 1.08;
  const zDepth = options.zDepthMultiplier ?? 1.0;

  const totalCols = needleSpan * rx;

  if (rows.length === 0) {
    const w = totalCols * pitchX;
    return {
      barMeshes: [],
      totalWidth: w,
      totalHeight: pitchY,
      totalCols,
      totalCourses: 1,
      renderedCols: totalCols,
      renderedCourses: 1,
      courseStart: 0,
      isMacroWindowed: false,
      totalLoops: 0,
      openLoops: 0,
      closedLoops: 0,
      inlayCount: 0,
      bounds: {
        minX: 0,
        maxX: w,
        minY: 0,
        maxY: pitchY,
        width: w,
        height: pitchY,
        centerX: w / 2,
        centerY: pitchY / 2,
      },
    };
  }

  const { bundles: courseBundles, barModes } = buildFourStepCourseBundles(
    pattern,
    options.tableSettings
  );

  const baseCourseCount = Math.max(1, courseBundles.length);
  const totalCourses = options.overrideCourses
    ? Math.max(baseCourseCount, options.overrideCourses)
    : Math.max(1, baseCourseCount * ry);

  const activeBars = GUIDE_BAR_IDS.filter(
    (id) => pattern.guideBars?.[id]?.active && options.visibleBars[id] !== false
  ).sort((a, b) => (pattern.guideBars[a]?.zIndex ?? 3) - (pattern.guideBars[b]?.zIndex ?? 3));

  // Optional Macro Focus Region Windowing: when active on wide/tall fabrics, generate ONLY
  // the center 12–16 needles × 10 courses at guaranteed maximum geometry quality (7-point Omega, 12-seg, 14 segs/course)
  const useMacroWindow = Boolean(options.macroWindow?.enabled);
  const maxMacroCols = Math.max(8, Math.min(24, options.macroWindow?.maxCols ?? 16));
  const maxMacroCourses = Math.max(6, Math.min(20, options.macroWindow?.maxCourses ?? 10));
  const isMacroWindowed =
    useMacroWindow && (totalCols > maxMacroCols || totalCourses > maxMacroCourses);

  const colStart = isMacroWindowed
    ? Math.max(0, Math.floor((totalCols - Math.min(totalCols, maxMacroCols)) / 2))
    : 0;
  const colEnd = isMacroWindowed
    ? Math.min(totalCols, colStart + Math.min(totalCols, maxMacroCols))
    : totalCols;
  const courseStart = isMacroWindowed
    ? Math.max(0, Math.floor((totalCourses - Math.min(totalCourses, maxMacroCourses)) / 2))
    : 0;
  const courseEnd = isMacroWindowed
    ? Math.min(totalCourses, courseStart + Math.min(totalCourses, maxMacroCourses))
    : totalCourses;

  const renderedCols = Math.max(1, colEnd - colStart);
  const renderedCourses = Math.max(1, courseEnd - courseStart);

  // Adaptive tessellation budget: guaranteed highest quality in Macro Window mode
  const workload = renderedCols * renderedCourses * Math.max(1, activeBars.length);
  const wantMacro = Boolean(options.highDetailMacro) || useMacroWindow;
  let detailMode: 'high' | 'medium' | 'compact' = 'high';
  let radialSegs = Math.max(8, options.radialSegments ?? 12);
  let segsPerLoop = wantMacro ? 14 : 11;

  if (useMacroWindow) {
    // Glass-smooth macro stitch quality: full 7-point Omega loop, 12 radial segments, 14 tubular segs/course
    detailMode = 'high';
    radialSegs = Math.max(10, options.radialSegments ?? 12);
    segsPerLoop = 14;
  } else if (workload > 14000) {
    detailMode = 'compact';
    radialSegs = wantMacro ? 12 : Math.min(radialSegs, workload > 32000 ? 8 : 10);
    segsPerLoop = wantMacro ? 10 : 7;
  } else if (workload > 3200) {
    detailMode = 'medium';
    radialSegs = wantMacro ? 12 : Math.min(radialSegs, 12);
    segsPerLoop = wantMacro ? 12 : 9;
  }

  const frontBedZ = zDepth * 0.56;
  const backBedZ = -zDepth * 0.56;

  const barMeshes: TexMindBarMeshData[] = [];
  let totalLoops = 0;
  let openLoops = 0;
  let closedLoops = 0;
  let inlayCount = 0;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const activeBarCount = Math.max(1, activeBars.length);

  activeBars.forEach((gbId, layerIdx) => {
    const cfg = pattern.guideBars[gbId];
    const zIndex = cfg.zIndex ?? layerIdx + 1;
    const layerOrder = activeBarCount > 1 ? layerIdx / (activeBarCount - 1) : 1;
    // Distinct 0.34 * zDepth guide-bar layer spacing so rear bars separate cleanly behind front bars
    const barLayerOffset = (zIndex - 3.5) * 0.34 * zDepth;
    const radius = dtexToRadius(cfg.dtex, options.thicknessMultiplier ?? 1.0);
    const bedMode: StitchLoopMode = barModes[gbId] || 'double_bed';

    const geometriesToMerge: THREE.BufferGeometry[] = [];
    const closedGeos: THREE.BufferGeometry[] = [];
    const openGeos: THREE.BufferGeometry[] = [];
    const inlayGeos: THREE.BufferGeometry[] = [];
    const centerlineCoords: number[] = [];
    const nodeCoords: number[] = [];
    const needCenterline = options.styleHint === 'technical_centerline';
    const needNodes =
      options.styleHint === 'xray_wireframe' || options.styleHint === 'loop_topology';
    const needSplit =
      options.styleHint === 'loop_topology' || options.styleHint === 'inlay_focus';
    let strandCount = 0;

    for (let colIdx = colStart; colIdx < colEnd; colIdx++) {
      if (!isNeedleThreaded(cfg, colIdx, needleSpan)) continue;

      const pts: THREE.Vector3[] = [];
      let strandLoopActions = 0;

      for (let c = courseStart; c < courseEnd; c++) {
        const bundle = courseBundles[c % baseCourseCount];
        const nextBundle = courseBundles[(c + 1) % baseCourseCount];

        const s1 = bundle.s1[gbId] ?? 0;
        const s2 = bundle.s2[gbId] ?? s1;
        const s3 = bundle.s3[gbId] ?? s2;
        const s4 = bundle.s4[gbId] ?? s3;

        const nextS1 = nextBundle.s1[gbId] ?? s1;
        const nextS2 = nextBundle.s2[gbId] ?? nextS1;
        const nextS3 = nextBundle.s3[gbId] ?? nextS2;
        const nextS4 = nextBundle.s4[gbId] ?? nextS3;

        const wy = c * pitchY;
        const nextWy = (c + 1) * pitchY;
        const isLastCourse = c === courseEnd - 1;

        const topo = resolveStitchLoopTopology(bedMode, s1, s2, s3, s4, nextS1, nextS3);
        const { hasFrontOverlap, hasBackOverlap } = topo;

        // Track last exit coordinate so underlap transitions cleanly on the bar's zIndex layer
        let lastExitX = (colIdx + topo.frontCenterStep) * pitchX;
        let lastExitY = wy;
        let lastBedSign: 1 | -1 | 0 = 0;
        const courseStartPtIdx = Math.max(0, pts.length - 1);
        let courseCategory: 'closed' | 'open' | 'inlay' = 'open';

        if (topo.isInlayOrSkip) {
          // Pure inlay / skip: draw flat weft-laying strand behind ground yarns, zero loop head
          inlayCount++;
          courseCategory = 'inlay';
          const inlayStartX = (colIdx + topo.inlayStartStep) * pitchX;
          const inlayEndX = (colIdx + topo.inlayEndStep) * pitchX;
          const zInlay =
            bedMode === 'inlay'
              ? -0.26 * zDepth + barLayerOffset
              : bedMode === 'front_bed'
              ? frontBedZ - 0.16 * zDepth + barLayerOffset
              : bedMode === 'back_bed'
              ? backBedZ + 0.16 * zDepth + barLayerOffset
              : -0.22 * zDepth + barLayerOffset;

          pushSafeControlPoint(pts, inlayStartX, wy - 0.08 * pitchY, zInlay);
          if (Math.abs(inlayEndX - inlayStartX) > 0.05) {
            pushSafeControlPoint(pts, inlayEndX, wy + 0.12 * pitchY, zInlay);
          } else if (detailMode !== 'compact') {
            pushSafeControlPoint(pts, inlayStartX, wy + 0.12 * pitchY, zInlay);
          }

          lastExitX = inlayEndX;
          lastExitY = wy + 0.12 * pitchY;
          lastBedSign = bedMode === 'front_bed' ? 1 : bedMode === 'back_bed' ? -1 : 0;
        } else {
          let sawClosed = false;
          // 1. Front Needle Bed Loop (s1 -> s2)
          if (hasFrontOverlap) {
            const isClosed = topo.isFrontClosed;

            totalLoops++;
            strandLoopActions++;
            if (isClosed) {
              closedLoops++;
              sawClosed = true;
            } else {
              openLoops++;
            }

            const frontCx = (colIdx + topo.frontCenterStep) * pitchX;
            const frontCy = hasBackOverlap ? wy - 0.12 * pitchY : wy;
            const zFrontPlane =
              bedMode === 'double_bed' || bedMode === 'front_bed'
                ? frontBedZ
                : frontBedZ * 0.55;
            const res = appendV2LoopPoints(pts, {
              cx: frontCx,
              cy: frontCy,
              zBed: zFrontPlane,
              bedSign: 1,
              barLayerOffset,
              dirOver: topo.frontDir,
              isClosed,
              radius,
              pitchX,
              pitchY,
              zDepth,
              detailMode,
              loopSpanNeedles: Math.abs(s2 - s1),
              widthScale: topo.widthScale,
            });
            if (needNodes) {
              if (options.styleHint === 'loop_topology' && isClosed) {
                nodeCoords.push(
                  frontCx,
                  frontCy - 0.22 * pitchY,
                  zFrontPlane - 0.06 * zDepth + barLayerOffset * 0.5
                );
              } else if (options.styleHint === 'xray_wireframe') {
                nodeCoords.push(
                  frontCx,
                  frontCy + 0.56 * pitchY,
                  zFrontPlane + 0.23 * zDepth + barLayerOffset * 0.25
                );
              }
            }
            lastExitX = res.exitX;
            lastExitY = res.exitY;
            lastBedSign = 1;

            // Terry / Pile protruding surface loop arch rising outward in +Z scaled by Step 3 sinker swing
            if (topo.pileAmplitude > 0) {
              const pileZPeak =
                zFrontPlane + (0.48 + Math.min(0.45, topo.pileAmplitude * 0.11)) * zDepth + barLayerOffset * 0.2;
              const pileZShoulder =
                zFrontPlane + (0.30 + Math.min(0.28, topo.pileAmplitude * 0.07)) * zDepth + barLayerOffset * 0.2;
              const pileSpread = 0.22 * pitchX;
              const pileYPeak = frontCy + (0.46 + Math.min(0.26, topo.pileAmplitude * 0.06)) * pitchY;
              const d = topo.frontDir >= 0 ? 1 : -1;

              pushSafeControlPoint(pts, frontCx - pileSpread * d, frontCy + 0.14 * pitchY, pileZShoulder);
              pushSafeControlPoint(pts, frontCx, pileYPeak, pileZPeak);
              pushSafeControlPoint(pts, frontCx + pileSpread * d, frontCy + 0.10 * pitchY, pileZShoulder);
              pushSafeControlPoint(
                pts,
                res.exitX,
                frontCy - 0.18 * pitchY,
                zFrontPlane - 0.08 * zDepth + barLayerOffset * 0.5
              );
              strandLoopActions++;
            }
          } else if (bedMode === 'double_bed' && bundle.skippedBars[gbId]) {
            inlayCount++;
          }

          // Spacer core bridge when double_bed knits both front and back beds in the same course
          if (hasFrontOverlap && hasBackOverlap) {
            const backCx = (colIdx + topo.backCenterStep) * pitchX;
            pushSafeControlPoint(
              pts,
              (lastExitX + backCx) * 0.5,
              wy + 0.06 * pitchY,
              barLayerOffset
            );
          }

          // 2. Back Needle Bed Loop (s3 -> s4) — strictly for double_bed and back_bed modes
          if (hasBackOverlap) {
            const isClosedBack = topo.isBackClosed;

            totalLoops++;
            strandLoopActions++;
            if (isClosedBack) {
              closedLoops++;
              sawClosed = true;
            } else {
              openLoops++;
            }

            const backCx = (colIdx + topo.backCenterStep) * pitchX;
            const backCy = hasFrontOverlap ? wy + 0.28 * pitchY : wy;
            const res = appendV2LoopPoints(pts, {
              cx: backCx,
              cy: backCy,
              zBed: backBedZ,
              bedSign: -1,
              barLayerOffset,
              dirOver: topo.backDir,
              isClosed: isClosedBack,
              radius,
              pitchX,
              pitchY,
              zDepth,
              detailMode,
              loopSpanNeedles: Math.abs(s4 - s3),
              widthScale: topo.widthScale,
            });
            if (needNodes) {
              if (options.styleHint === 'loop_topology' && isClosedBack) {
                nodeCoords.push(
                  backCx,
                  backCy - 0.22 * pitchY,
                  backBedZ + 0.06 * zDepth + barLayerOffset * 0.5
                );
              } else if (options.styleHint === 'xray_wireframe') {
                nodeCoords.push(
                  backCx,
                  backCy + 0.56 * pitchY,
                  backBedZ - 0.23 * zDepth + barLayerOffset * 0.25
                );
              }
            }
            lastExitX = res.exitX;
            lastExitY = res.exitY;
            lastBedSign = -1;
          } else if (bedMode === 'double_bed' && bundle.skippedBars[gbId]) {
            inlayCount++;
          }

          courseCategory = sawClosed ? 'closed' : 'open';
        }

        // 3. Inter-course Underlap Waypoint layered by zIndex so guide bar underlaps never collide
        if (!isLastCourse) {
          const nextHasFront =
            bedMode !== 'inlay' && bedMode !== 'back_bed' && nextS1 !== nextS2;
          const nextHasBack =
            (bedMode === 'double_bed' || bedMode === 'back_bed') && nextS3 !== nextS4;
          const nextTargetStep = nextHasFront
            ? (nextS1 + nextS2) * 0.5
            : nextHasBack
            ? (nextS3 + nextS4) * 0.5
            : nextS1;
          const nextEntryX = (colIdx + nextTargetStep) * pitchX;
          const lateralDist = Math.abs(nextEntryX - lastExitX);

          // For tricot/cord/atlas/closed_lap/open_lap, also route through Step 4 underlap target if distinct
          const hasUnderlapMid =
            bedMode !== 'double_bed' &&
            bedMode !== 'back_bed' &&
            bedMode !== 'inlay' &&
            bedMode !== 'pillar' &&
            bedMode !== 'terry_pile' &&
            Math.abs(s4 - topo.frontCenterStep) >= 0.9;

          if (detailMode !== 'compact' || lateralDist >= pitchX * 0.75 || hasUnderlapMid) {
            const zUnderlap =
              bedMode === 'inlay'
                ? -0.26 * zDepth + barLayerOffset
                : bedMode === 'front_bed'
                ? frontBedZ - 0.22 * zDepth + barLayerOffset
                : bedMode === 'back_bed'
                ? backBedZ + 0.22 * zDepth + barLayerOffset
                : lastBedSign === 1 && !nextHasBack
                ? (bedMode === 'double_bed' ? frontBedZ : frontBedZ * 0.55) - 0.22 * zDepth + barLayerOffset
                : lastBedSign === -1 && !nextHasFront
                ? backBedZ + 0.22 * zDepth + barLayerOffset
                : barLayerOffset;

            const underlapX = hasUnderlapMid
              ? (colIdx + (s4 + nextTargetStep) * 0.5) * pitchX
              : (lastExitX + nextEntryX) * 0.5;

            pushSafeControlPoint(
              pts,
              underlapX,
              (lastExitY + (nextWy - 0.22 * pitchY)) * 0.5,
              zUnderlap
            );
          }
        }

        if (needSplit) {
          const segPts = pts.slice(courseStartPtIdx);
          if (segPts.length >= 2) {
            const segCurve = new THREE.CatmullRomCurve3(segPts, false, 'centripetal', 0.45);
            const segTube = new THREE.TubeGeometry(
              segCurve,
              Math.max(4, Math.min(18, segPts.length * (detailMode === 'compact' ? 1 : 2))),
              radius,
              radialSegs,
              false
            );
            if (courseCategory === 'inlay') inlayGeos.push(segTube);
            else if (courseCategory === 'closed') closedGeos.push(segTube);
            else openGeos.push(segTube);
          }
        }
      }

      if (pts.length >= 2) {
        for (let p = 0; p < pts.length; p++) {
          const pt = pts[p];
          if (pt.x < minX) minX = pt.x;
          if (pt.x > maxX) maxX = pt.x;
          if (pt.y < minY) minY = pt.y;
          if (pt.y > maxY) maxY = pt.y;
        }

        const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
        const minSegs = Math.max(renderedCourses * 3, strandLoopActions * 5);
        const desiredSegs = Math.round(
          Math.max(
            strandLoopActions * segsPerLoop,
            renderedCourses * segsPerLoop,
            pts.length * (detailMode === 'compact' ? 1.25 : 1.75)
          )
        );
        const tubularSegments = Math.max(minSegs, Math.min(920, desiredSegs));
        const tubeGeo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegs, false);
        geometriesToMerge.push(tubeGeo);
        if (needCenterline) {
          appendCurveCenterline(centerlineCoords, curve, Math.min(tubularSegments, 260));
        }
        strandCount++;
      }
    }

    if (geometriesToMerge.length > 0) {
      const merged = mergeGeometries(geometriesToMerge, false);
      geometriesToMerge.forEach((g) => g.dispose());
      if (merged) {
        merged.computeVertexNormals();
        let centerlineGeometry: THREE.BufferGeometry | undefined;
        if (centerlineCoords.length > 0) {
          centerlineGeometry = new THREE.BufferGeometry();
          centerlineGeometry.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(centerlineCoords, 3)
          );
        }
        const closedLoopGeometry = needSplit ? mergeOptionalGeometries(closedGeos) : undefined;
        const openLoopGeometry = needSplit ? mergeOptionalGeometries(openGeos) : undefined;
        const inlayGeometry = needSplit ? mergeOptionalGeometries(inlayGeos) : undefined;
        let knitGeometry: THREE.BufferGeometry | undefined;
        if (options.styleHint === 'inlay_focus') {
          const knitParts: THREE.BufferGeometry[] = [];
          if (closedLoopGeometry) knitParts.push(closedLoopGeometry.clone());
          if (openLoopGeometry) knitParts.push(openLoopGeometry.clone());
          knitGeometry = mergeOptionalGeometries(knitParts);
        }

        barMeshes.push({
          gbId,
          color: cfg.color || '#38bdf8',
          opacity: typeof cfg.opacity === 'number' ? Math.max(0.25, Math.min(1, cfg.opacity)) : 1,
          zIndex,
          layerOrder,
          geometry: merged,
          strandCount,
          centerlineGeometry,
          knitGeometry,
          inlayGeometry,
          closedLoopGeometry,
          openLoopGeometry,
          nodePositions: nodeCoords.length > 0 ? new Float32Array(nodeCoords) : undefined,
        });
      }
    }
  });

  if (!Number.isFinite(minX)) {
    minX = colStart * pitchX;
    maxX = colEnd * pitchX;
    minY = courseStart * pitchY;
    maxY = courseEnd * pitchY;
  }

  const width = Math.max(4, maxX - minX + 1.2);
  const height = Math.max(4, maxY - minY + 1.2);

  return {
    barMeshes,
    totalWidth: width,
    totalHeight: height,
    totalCols,
    totalCourses,
    renderedCols,
    renderedCourses,
    courseStart,
    isMacroWindowed,
    totalLoops,
    openLoops,
    closedLoops,
    inlayCount,
    bounds: {
      minX: minX - 0.6,
      maxX: maxX + 0.6,
      minY: minY - 0.6,
      maxY: maxY + 0.6,
      width,
      height,
      centerX: (minX + maxX) * 0.5,
      centerY: (minY + maxY) * 0.5,
    },
  };
}

export function detectCourseClashes(
  pattern: PatternData,
  courseIndex: number
): { collidingBars: GuideBarId[]; warnings: string[] } {
  const { bundles, barModes } = buildFourStepCourseBundles(pattern);
  if (bundles.length === 0) return { collidingBars: [], warnings: [] };
  const idx = ((courseIndex % bundles.length) + bundles.length) % bundles.length;
  const prevIdx = (idx - 1 + bundles.length) % bundles.length;
  const bundle = bundles[idx];
  const prevBundle = bundles[prevIdx];
  const maxJump = pattern.safety?.maxSafeShoggingJump ?? 6;

  const activeBars = GUIDE_BAR_IDS.filter((id) => pattern.guideBars?.[id]?.active);
  const collidingSet = new Set<GuideBarId>();
  const warnings: string[] = [];

  for (const gbId of activeBars) {
    const mode = barModes[gbId] || 'double_bed';
    const currVal = bundle.s1[gbId] ?? 0;
    const prevVal = prevBundle.s4[gbId] ?? prevBundle.s1[gbId] ?? 0;
    const jump = Math.abs(currVal - prevVal);
    // Allow terry_pile sinker swing amplitude without false positive clash warnings
    const effectiveLimit = mode === 'terry_pile' ? Math.max(maxJump, 8) : maxJump;
    if (jump > effectiveLimit) {
      collidingSet.add(gbId);
      warnings.push(`${gbId}: Kurs ${idx + 1} aşırı yanal kayma (${jump} iğne > ${effectiveLimit})`);
    }
  }

  for (let i = 0; i < activeBars.length; i++) {
    for (let j = i + 1; j < activeBars.length; j++) {
      const a = activeBars[i];
      const b = activeBars[j];
      const va = bundle.s1[a] ?? 0;
      const vb = bundle.s1[b] ?? 0;
      const skipA = Boolean(bundle.skippedBars[a]) || barModes[a] === 'inlay';
      const skipB = Boolean(bundle.skippedBars[b]) || barModes[b] === 'inlay';
      if (
        !skipA &&
        !skipB &&
        va === vb &&
        Math.abs((pattern.guideBars[a].zIndex ?? i) - (pattern.guideBars[b].zIndex ?? j)) === 0
      ) {
        collidingSet.add(a);
        collidingSet.add(b);
        warnings.push(`${a} & ${b}: Aynı katman ve iğne pozisyonunda çakışma (${va})`);
      }
    }
  }

  return { collidingBars: Array.from(collidingSet), warnings };
}
