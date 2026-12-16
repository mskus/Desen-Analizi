/// <reference lib="webworker" />
import * as THREE from 'three';
import type { GuideBarId, PatternData, StitchVisualStyle } from '../types';
import {
  buildTexMindFabricGeometriesV2,
  type MacroWindowOptions,
  type PatternBounds2D,
  type TexMindBarMeshData,
} from '../components/gpu/gpuUtils';
import type { TableCalcSettings } from '../utils/patternTableCalc';
import {
  computeTechnicalAnalysis,
  type TechnicalAnalysisResult,
} from '../utils/technicalAnalysisHelper';

export interface BuildFabric3DOptions {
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

export interface SerializedBufferGeometry {
  position: Float32Array;
  normal?: Float32Array;
  uv?: Float32Array;
  index?: Uint16Array | Uint32Array;
}

export interface SerializedBarMeshData {
  gbId: GuideBarId;
  color: string;
  opacity: number;
  zIndex: number;
  layerOrder: number;
  strandCount: number;
  geometry: SerializedBufferGeometry;
  centerlineGeometry?: SerializedBufferGeometry;
  knitGeometry?: SerializedBufferGeometry;
  inlayGeometry?: SerializedBufferGeometry;
  closedLoopGeometry?: SerializedBufferGeometry;
  openLoopGeometry?: SerializedBufferGeometry;
  nodePositions?: Float32Array;
}

export interface SerializedFabric3DResult {
  barMeshes: SerializedBarMeshData[];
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

export interface ComputeAnalysisParams {
  pattern: PatternData;
  fabricWidthCm: number;
  targetFabricMeters?: number;
  wastePct?: number;
}

export type CadWorkerRequest =
  | {
      type: 'BUILD_FABRIC_3D';
      requestId: number;
      pattern: PatternData;
      options: BuildFabric3DOptions;
    }
  | {
      type: 'COMPUTE_ANALYSIS';
      requestId: number;
      pattern: PatternData;
      fabricWidthCm: number;
      targetFabricMeters?: number;
      wastePct?: number;
    };

export type CadWorkerResponse =
  | {
      type: 'BUILD_FABRIC_3D_RESULT';
      requestId: number;
      result: SerializedFabric3DResult;
    }
  | {
      type: 'COMPUTE_ANALYSIS_RESULT';
      requestId: number;
      result: TechnicalAnalysisResult;
    }
  | {
      type: 'ERROR';
      task: 'BUILD_FABRIC_3D' | 'COMPUTE_ANALYSIS';
      requestId: number;
      error: string;
    };

function pushTransferableBuffer(
  arr: ArrayBufferView,
  seenBuffers: Set<ArrayBuffer>,
  transferables: Transferable[]
): void {
  const buf = arr.buffer;
  if (buf instanceof ArrayBuffer && !seenBuffers.has(buf)) {
    seenBuffers.add(buf);
    transferables.push(buf);
  }
}

function toOwnedFloat32Array(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined
): Float32Array | undefined {
  if (!attr) return undefined;
  const raw = attr.array;
  if (raw instanceof Float32Array) {
    if (raw.byteOffset === 0 && raw.byteLength === raw.buffer.byteLength) {
      return raw;
    }
    return raw.slice();
  }
  return new Float32Array(raw);
}

function toOwnedIndexArray(
  indexAttr: THREE.BufferAttribute | null
): Uint16Array | Uint32Array | undefined {
  if (!indexAttr) return undefined;
  const raw = indexAttr.array;
  if (raw instanceof Uint16Array || raw instanceof Uint32Array) {
    if (raw.byteOffset === 0 && raw.byteLength === raw.buffer.byteLength) {
      return raw;
    }
    return raw.slice();
  }
  return new Uint32Array(raw);
}

function serializeAndDisposeGeometry(
  geo: THREE.BufferGeometry | undefined,
  seenBuffers: Set<ArrayBuffer>,
  transferables: Transferable[]
): SerializedBufferGeometry | undefined {
  if (!geo) return undefined;

  const position =
    toOwnedFloat32Array(geo.getAttribute('position')) ?? new Float32Array(0);
  const normal = toOwnedFloat32Array(geo.getAttribute('normal'));
  const uv = toOwnedFloat32Array(geo.getAttribute('uv'));
  const index = toOwnedIndexArray(geo.getIndex());

  pushTransferableBuffer(position, seenBuffers, transferables);
  if (normal) pushTransferableBuffer(normal, seenBuffers, transferables);
  if (uv) pushTransferableBuffer(uv, seenBuffers, transferables);
  if (index) pushTransferableBuffer(index, seenBuffers, transferables);

  geo.dispose();

  return {
    position,
    ...(normal ? { normal } : {}),
    ...(uv ? { uv } : {}),
    ...(index ? { index } : {}),
  };
}

function serializeBarMesh(
  bar: TexMindBarMeshData,
  seenBuffers: Set<ArrayBuffer>,
  transferables: Transferable[]
): SerializedBarMeshData {
  const geometry =
    serializeAndDisposeGeometry(bar.geometry, seenBuffers, transferables) ?? {
      position: new Float32Array(0),
    };
  const centerlineGeometry = serializeAndDisposeGeometry(
    bar.centerlineGeometry,
    seenBuffers,
    transferables
  );
  const knitGeometry = serializeAndDisposeGeometry(
    bar.knitGeometry,
    seenBuffers,
    transferables
  );
  const inlayGeometry = serializeAndDisposeGeometry(
    bar.inlayGeometry,
    seenBuffers,
    transferables
  );
  const closedLoopGeometry = serializeAndDisposeGeometry(
    bar.closedLoopGeometry,
    seenBuffers,
    transferables
  );
  const openLoopGeometry = serializeAndDisposeGeometry(
    bar.openLoopGeometry,
    seenBuffers,
    transferables
  );

  let nodePositions: Float32Array | undefined;
  if (bar.nodePositions && bar.nodePositions.length > 0) {
    nodePositions =
      bar.nodePositions.byteOffset === 0 &&
      bar.nodePositions.byteLength === bar.nodePositions.buffer.byteLength
        ? bar.nodePositions
        : bar.nodePositions.slice();
    pushTransferableBuffer(nodePositions, seenBuffers, transferables);
  }

  return {
    gbId: bar.gbId,
    color: bar.color,
    opacity: bar.opacity,
    zIndex: bar.zIndex,
    layerOrder: bar.layerOrder,
    strandCount: bar.strandCount,
    geometry,
    ...(centerlineGeometry ? { centerlineGeometry } : {}),
    ...(knitGeometry ? { knitGeometry } : {}),
    ...(inlayGeometry ? { inlayGeometry } : {}),
    ...(closedLoopGeometry ? { closedLoopGeometry } : {}),
    ...(openLoopGeometry ? { openLoopGeometry } : {}),
    ...(nodePositions ? { nodePositions } : {}),
  };
}

const workerScope = self as DedicatedWorkerGlobalScope;

workerScope.onmessage = (event: MessageEvent<CadWorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'BUILD_FABRIC_3D') {
    try {
      const built = buildTexMindFabricGeometriesV2(msg.pattern, msg.options);
      const seenBuffers = new Set<ArrayBuffer>();
      const transferables: Transferable[] = [];

      const barMeshes = built.barMeshes.map((bar) =>
        serializeBarMesh(bar, seenBuffers, transferables)
      );

      const response: CadWorkerResponse = {
        type: 'BUILD_FABRIC_3D_RESULT',
        requestId: msg.requestId,
        result: {
          barMeshes,
          totalWidth: built.totalWidth,
          totalHeight: built.totalHeight,
          totalCols: built.totalCols,
          totalCourses: built.totalCourses,
          renderedCols: built.renderedCols,
          renderedCourses: built.renderedCourses,
          courseStart: built.courseStart,
          isMacroWindowed: built.isMacroWindowed,
          totalLoops: built.totalLoops,
          openLoops: built.openLoops,
          closedLoops: built.closedLoops,
          inlayCount: built.inlayCount,
          bounds: built.bounds,
        },
      };

      workerScope.postMessage(response, transferables);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      const response: CadWorkerResponse = {
        type: 'ERROR',
        task: 'BUILD_FABRIC_3D',
        requestId: msg.requestId,
        error: errorMsg,
      };
      workerScope.postMessage(response);
    }
    return;
  }

  if (msg.type === 'COMPUTE_ANALYSIS') {
    try {
      const result = computeTechnicalAnalysis({
        pattern: msg.pattern,
        fabricWidthCm: msg.fabricWidthCm,
        targetFabricMeters: msg.targetFabricMeters,
        wastePct: msg.wastePct,
      });

      const response: CadWorkerResponse = {
        type: 'COMPUTE_ANALYSIS_RESULT',
        requestId: msg.requestId,
        result,
      };

      workerScope.postMessage(response);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      const response: CadWorkerResponse = {
        type: 'ERROR',
        task: 'COMPUTE_ANALYSIS',
        requestId: msg.requestId,
        error: errorMsg,
      };
      workerScope.postMessage(response);
    }
  }
};
