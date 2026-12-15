import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GuideBarConfig, GuideBarId, PatternData } from '../../types';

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

export function createYarnTwistBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);

  // Diagonal helical multi-filament ply twist lines
  for (let i = -128; i < 256; i += 10) {
    const grad = ctx.createLinearGradient(i, 0, i + 10, 0);
    grad.addColorStop(0, '#454545');
    grad.addColorStop(0.5, '#e5e5e5');
    grad.addColorStop(1, '#454545');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 2);
  tex.needsUpdate = true;
  return tex;
}

export interface YarnCoursePoint {
  x: number;
  y: number;
  z: number;
  isSkip: boolean;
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
  const base = 0.065 + Math.sqrt(safeDtex / 150) * 0.072;
  return Math.max(0.045, Math.min(0.32, base * scaleMultiplier));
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
  const rows = Array.isArray(pattern.rows) && pattern.rows.length > 0 ? pattern.rows : [];
  const needleSpan = getPatternNeedleSpan(pattern);
  const rx = Math.max(1, Math.min(4, Math.round(repeatX)));
  const ry = Math.max(1, Math.min(6, Math.round(repeatY)));

  const activeBars = GUIDE_BAR_IDS.filter(
    (id) => pattern.guideBars?.[id]?.active && visibleBars[id] !== false
  ).sort((a, b) => (pattern.guideBars[a]?.zIndex ?? 3) - (pattern.guideBars[b]?.zIndex ?? 3));

  const pitchX = 1.0;
  const pitchY = 1.15;
  const totalCourses = Math.max(1, rows.length * ry);
  const totalCols = needleSpan * rx;
  let totalSegments = 0;

  // Use simplified loop geometry when stitch count is very high so 200+ needle fabrics stay at 60 FPS
  const estimatedStitches = totalCols * totalCourses * Math.max(1, activeBars.length);
  const compactLoops = estimatedStitches > 12000;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const bars: BarYarnStrands[] = activeBars.map((gbId, layerIdx) => {
    const cfg = pattern.guideBars[gbId];
    const zIndex = cfg.zIndex ?? layerIdx + 1;
    const zLayer = (zIndex - 3.5) * 0.28;
    const radius = dtexToRadius(cfg.dtex, thicknessMultiplier);

    const strands: YarnCoursePoint[][] = [];

    for (let colIdx = 0; colIdx < totalCols; colIdx++) {
      if (!isNeedleThreaded(cfg, colIdx, needleSpan)) continue;

      const points: YarnCoursePoint[] = [];

      for (let repYIdx = 0; repYIdx < ry; repYIdx++) {
        for (let rIdx = 0; rIdx < rows.length; rIdx++) {
          const row = rows[rIdx];
          const shog = typeof row[gbId] === 'number' ? row[gbId] : 0;
          const isSkip = Boolean(row.skips?.[gbId]);
          const courseNum = repYIdx * rows.length + rIdx;

          const targetNeedle = colIdx + shog;
          // Mirror SimulationTab Y direction (course 0 at bottom or top, consistent vertical flow)
          const wx = targetNeedle * pitchX;
          const wy = courseNum * pitchY;

          if (wx < minX) minX = wx;
          if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;

          if (!isSkip && !compactLoops) {
            points.push({ x: wx - 0.19, y: wy - 0.22, z: zLayer - 0.08, isSkip: false });
            points.push({ x: wx, y: wy + 0.18, z: zLayer + 0.18, isSkip: false });
            points.push({ x: wx + 0.19, y: wy - 0.2, z: zLayer - 0.08, isSkip: false });
          } else {
            points.push({ x: wx, y: wy, z: isSkip ? zLayer - 0.16 : zLayer + 0.12, isSkip });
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
  geometry: THREE.BufferGeometry;
  strandCount: number;
}

/**
 * Builds TexMind-inspired continuous 3D Catmull-Rom tubular warp-knitted stitch geometries
 * across 100% of the full pattern width & course height (NO needle or course truncation!).
 * Dynamically adapts tube tessellation density for huge 96–300 needle patterns so WebGL2 stays smooth.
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
    pitchX?: number;
    pitchY?: number;
    overrideCourses?: number;
  }
): {
  barMeshes: TexMindBarMeshData[];
  totalWidth: number;
  totalHeight: number;
  totalCols: number;
  totalCourses: number;
  totalLoops: number;
  bounds: PatternBounds2D;
} {
  const rows = Array.isArray(pattern.rows) && pattern.rows.length > 0 ? pattern.rows : [];
  const needleSpan = getPatternNeedleSpan(pattern);
  const rx = Math.max(1, Math.min(4, Math.round(options.repeatX)));
  const ry = Math.max(1, Math.min(8, Math.round(options.repeatY)));
  const pitchX = options.pitchX ?? 1.0;
  const pitchY = options.pitchY ?? 1.08;
  const zDepth = options.zDepthMultiplier ?? 1.0;

  const totalCols = needleSpan * rx;
  const totalCourses = options.overrideCourses
    ? Math.max(rows.length, options.overrideCourses)
    : Math.max(1, rows.length * ry);

  const activeBars = GUIDE_BAR_IDS.filter(
    (id) => pattern.guideBars?.[id]?.active && options.visibleBars[id] !== false
  ).sort((a, b) => (pattern.guideBars[a]?.zIndex ?? 3) - (pattern.guideBars[b]?.zIndex ?? 3));

  const barMeshes: TexMindBarMeshData[] = [];
  let totalLoops = 0;

  if (rows.length === 0) {
    const w = totalCols * pitchX;
    return {
      barMeshes: [],
      totalWidth: w,
      totalHeight: pitchY,
      totalCols,
      totalCourses: 1,
      totalLoops: 0,
      bounds: { minX: 0, maxX: w, minY: 0, maxY: pitchY, width: w, height: pitchY, centerX: w / 2, centerY: pitchY / 2 },
    };
  }

  // Adaptive LOD budget: keep 100% of needles & courses visible while bounding total GPU triangles
  const workload = totalCols * totalCourses * Math.max(1, activeBars.length);
  let detailMode: 'high' | 'medium' | 'compact' = 'high';
  let radialSegs = options.radialSegments ?? 8;
  let segsPerCourse = 8;

  if (workload > 9000) {
    detailMode = 'compact';
    radialSegs = Math.min(radialSegs, 4);
    segsPerCourse = 3;
  } else if (workload > 2400) {
    detailMode = 'medium';
    radialSegs = Math.min(radialSegs, 5);
    segsPerCourse = 5;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  activeBars.forEach((gbId, layerIdx) => {
    const cfg = pattern.guideBars[gbId];
    const zIndex = cfg.zIndex ?? layerIdx + 1;
    const zBase = (zIndex - 3.5) * 0.24 * zDepth;
    const radius = dtexToRadius(cfg.dtex, options.thicknessMultiplier ?? 1.0);

    const geometriesToMerge: THREE.BufferGeometry[] = [];
    let strandCount = 0;

    for (let colIdx = 0; colIdx < totalCols; colIdx++) {
      if (!isNeedleThreaded(cfg, colIdx, needleSpan)) continue;

      const pts: THREE.Vector3[] = [];
      for (let c = 0; c < totalCourses; c++) {
        const rIdx = c % rows.length;
        const prevIdx = (c - 1 + rows.length) % rows.length;
        const nextIdx = (c + 1) % rows.length;

        const row = rows[rIdx];
        const prevRow = rows[prevIdx];
        const nextRow = rows[nextIdx];

        const shog = typeof row[gbId] === 'number' ? row[gbId] : 0;
        const prevShog = typeof prevRow[gbId] === 'number' ? prevRow[gbId] : shog;
        const nextShog = typeof nextRow[gbId] === 'number' ? nextRow[gbId] : shog;
        const isSkip = Boolean(row.skips?.[gbId]);

        const wx = (colIdx + shog) * pitchX;
        const wy = c * pitchY;

        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;

        if (!isSkip) {
          totalLoops++;
          const inDir = Math.sign(shog - prevShog);
          const outDir = Math.sign(nextShog - shog);
          const lapSign = outDir !== 0 ? outDir : inDir !== 0 ? -inDir : 1;

          if (detailMode === 'high') {
            // Full 7-point Omega needle loop head + closed/open leg crossings
            pts.push(
              new THREE.Vector3(wx - 0.16 * lapSign * pitchX, wy - 0.34 * pitchY, zBase - 0.13 * zDepth)
            );
            pts.push(
              new THREE.Vector3(wx - 0.25 * lapSign * pitchX, wy - 0.04 * pitchY, zBase + 0.07 * zDepth)
            );
            pts.push(
              new THREE.Vector3(wx - 0.21 * lapSign * pitchX, wy + 0.27 * pitchY, zBase + 0.22 * zDepth)
            );
            pts.push(new THREE.Vector3(wx, wy + 0.37 * pitchY, zBase + 0.27 * zDepth));
            pts.push(
              new THREE.Vector3(wx + 0.21 * lapSign * pitchX, wy + 0.27 * pitchY, zBase + 0.22 * zDepth)
            );
            pts.push(
              new THREE.Vector3(wx + 0.24 * lapSign * pitchX, wy - 0.05 * pitchY, zBase + 0.04 * zDepth)
            );
            pts.push(
              new THREE.Vector3(wx + 0.15 * lapSign * pitchX, wy - 0.3 * pitchY, zBase - 0.13 * zDepth)
            );
          } else if (detailMode === 'medium') {
            // 5-point crisp Omega loop arch (fast for 48–120 needle full patterns)
            pts.push(
              new THREE.Vector3(wx - 0.2 * lapSign * pitchX, wy - 0.24 * pitchY, zBase - 0.1 * zDepth)
            );
            pts.push(
              new THREE.Vector3(wx - 0.22 * lapSign * pitchX, wy + 0.22 * pitchY, zBase + 0.18 * zDepth)
            );
            pts.push(new THREE.Vector3(wx, wy + 0.35 * pitchY, zBase + 0.26 * zDepth));
            pts.push(
              new THREE.Vector3(wx + 0.22 * lapSign * pitchX, wy + 0.22 * pitchY, zBase + 0.18 * zDepth)
            );
            pts.push(
              new THREE.Vector3(wx + 0.18 * lapSign * pitchX, wy - 0.24 * pitchY, zBase - 0.1 * zDepth)
            );
          } else {
            // 3-point sculptural loop crest (ultra-fast for 120–300 needle full fabrics!)
            pts.push(
              new THREE.Vector3(wx - 0.2 * lapSign * pitchX, wy - 0.18 * pitchY, zBase - 0.09 * zDepth)
            );
            pts.push(new THREE.Vector3(wx, wy + 0.32 * pitchY, zBase + 0.24 * zDepth));
            pts.push(
              new THREE.Vector3(wx + 0.2 * lapSign * pitchX, wy - 0.18 * pitchY, zBase - 0.09 * zDepth)
            );
          }
        } else {
          // Weft / inlay / skip float sits flat on the technical back
          pts.push(new THREE.Vector3(wx, wy - 0.1 * pitchY, zBase - 0.18 * zDepth));
          if (detailMode === 'high') {
            pts.push(new THREE.Vector3(wx, wy + 0.12 * pitchY, zBase - 0.18 * zDepth));
          }
        }
      }

      if (pts.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
        const tubularSegments = Math.max(
          totalCourses * 2,
          Math.min(480, Math.round(totalCourses * segsPerCourse))
        );
        const tubeGeo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegs, false);
        geometriesToMerge.push(tubeGeo);
        strandCount++;
      }
    }

    if (geometriesToMerge.length > 0) {
      const merged = mergeGeometries(geometriesToMerge, false);
      geometriesToMerge.forEach((g) => g.dispose());
      if (merged) {
        merged.computeVertexNormals();
        barMeshes.push({
          gbId,
          color: cfg.color || '#38bdf8',
          opacity: typeof cfg.opacity === 'number' ? Math.max(0.25, Math.min(1, cfg.opacity)) : 1,
          geometry: merged,
          strandCount,
        });
      }
    }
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
    barMeshes,
    totalWidth: width,
    totalHeight: height,
    totalCols,
    totalCourses,
    totalLoops,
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
  const rows = pattern.rows || [];
  if (rows.length === 0) return { collidingBars: [], warnings: [] };
  const idx = ((courseIndex % rows.length) + rows.length) % rows.length;
  const prevIdx = (idx - 1 + rows.length) % rows.length;
  const row = rows[idx];
  const prevRow = rows[prevIdx];
  const maxJump = pattern.safety?.maxSafeShoggingJump ?? 6;

  const activeBars = GUIDE_BAR_IDS.filter((id) => pattern.guideBars?.[id]?.active);
  const collidingSet = new Set<GuideBarId>();
  const warnings: string[] = [];

  for (const gbId of activeBars) {
    const currVal = typeof row[gbId] === 'number' ? row[gbId] : 0;
    const prevVal = typeof prevRow[gbId] === 'number' ? prevRow[gbId] : 0;
    const jump = Math.abs(currVal - prevVal);
    if (jump > maxJump) {
      collidingSet.add(gbId);
      warnings.push(`${gbId}: Kurs ${idx + 1} aşırı yanal kayma (${jump} iğne > ${maxJump})`);
    }
  }

  for (let i = 0; i < activeBars.length; i++) {
    for (let j = i + 1; j < activeBars.length; j++) {
      const a = activeBars[i];
      const b = activeBars[j];
      const va = typeof row[a] === 'number' ? row[a] : 0;
      const vb = typeof row[b] === 'number' ? row[b] : 0;
      const skipA = Boolean(row.skips?.[a]);
      const skipB = Boolean(row.skips?.[b]);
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
