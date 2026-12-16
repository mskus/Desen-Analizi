import * as THREE from 'three';
import type { PatternData } from '../types';
import {
  buildTexMindFabricGeometriesV2,
  type TexMindBarMeshData,
  type TexMindFabricV2Result,
} from '../components/gpu/gpuUtils';
import {
  computeTechnicalAnalysis,
  type TechnicalAnalysisResult,
} from '../utils/technicalAnalysisHelper';
import type {
  BuildFabric3DOptions,
  CadWorkerRequest,
  CadWorkerResponse,
  ComputeAnalysisParams,
  SerializedBarMeshData,
  SerializedBufferGeometry,
  SerializedFabric3DResult,
} from './cadCompute.worker';

export type { BuildFabric3DOptions, ComputeAnalysisParams };

export class StaleWorkerRequestError extends Error {
  readonly isStale = true;
  constructor(task: string) {
    super(`Stale worker request superseded (${task})`);
    this.name = 'StaleWorkerRequestError';
  }
}

export function isStaleWorkerError(err: unknown): boolean {
  return (
    err instanceof StaleWorkerRequestError ||
    (typeof err === 'object' && err !== null && (err as { isStale?: boolean }).isStale === true)
  );
}

interface PendingTask<T> {
  requestId: number;
  channel: string;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
  fallback: () => T;
}

let workerInstance: Worker | null = null;
let workerFailed = false;

let build3dSeq = 0;
let analysisSeq = 0;

let latestBuild3dId = 0;
const latestAnalysisIdByChannel = new Map<string, number>();

const pendingBuild3d = new Map<number, PendingTask<TexMindFabricV2Result>>();
const pendingAnalysis = new Map<number, PendingTask<TechnicalAnalysisResult>>();

function reconstructBufferGeometry(
  serialized: SerializedBufferGeometry | undefined
): THREE.BufferGeometry | undefined {
  if (!serialized) return undefined;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(serialized.position, 3));
  if (serialized.normal) {
    geo.setAttribute('normal', new THREE.BufferAttribute(serialized.normal, 3));
  }
  if (serialized.uv) {
    geo.setAttribute('uv', new THREE.BufferAttribute(serialized.uv, 2));
  }
  if (serialized.index) {
    geo.setIndex(new THREE.BufferAttribute(serialized.index, 1));
  }
  geo.computeBoundingSphere();
  return geo;
}

function reconstructBarMesh(serialized: SerializedBarMeshData): TexMindBarMeshData {
  const geometry =
    reconstructBufferGeometry(serialized.geometry) ?? new THREE.BufferGeometry();
  const centerlineGeometry = reconstructBufferGeometry(serialized.centerlineGeometry);
  const knitGeometry = reconstructBufferGeometry(serialized.knitGeometry);
  const inlayGeometry = reconstructBufferGeometry(serialized.inlayGeometry);
  const closedLoopGeometry = reconstructBufferGeometry(serialized.closedLoopGeometry);
  const openLoopGeometry = reconstructBufferGeometry(serialized.openLoopGeometry);

  return {
    gbId: serialized.gbId,
    color: serialized.color,
    opacity: serialized.opacity,
    zIndex: serialized.zIndex,
    layerOrder: serialized.layerOrder,
    strandCount: serialized.strandCount,
    geometry,
    ...(centerlineGeometry ? { centerlineGeometry } : {}),
    ...(knitGeometry ? { knitGeometry } : {}),
    ...(inlayGeometry ? { inlayGeometry } : {}),
    ...(closedLoopGeometry ? { closedLoopGeometry } : {}),
    ...(openLoopGeometry ? { openLoopGeometry } : {}),
    ...(serialized.nodePositions ? { nodePositions: serialized.nodePositions } : {}),
  };
}

function reconstructFabric3DResult(
  serialized: SerializedFabric3DResult
): TexMindFabricV2Result {
  return {
    barMeshes: serialized.barMeshes.map(reconstructBarMesh),
    totalWidth: serialized.totalWidth,
    totalHeight: serialized.totalHeight,
    totalCols: serialized.totalCols,
    totalCourses: serialized.totalCourses,
    renderedCols: serialized.renderedCols,
    renderedCourses: serialized.renderedCourses,
    courseStart: serialized.courseStart,
    isMacroWindowed: serialized.isMacroWindowed,
    totalLoops: serialized.totalLoops,
    openLoops: serialized.openLoops,
    closedLoops: serialized.closedLoops,
    inlayCount: serialized.inlayCount,
    bounds: serialized.bounds,
  };
}

function flushAllPendingWithFallback(): void {
  pendingBuild3d.forEach((task, id) => {
    pendingBuild3d.delete(id);
    if (id !== latestBuild3dId) {
      task.reject(new StaleWorkerRequestError('BUILD_FABRIC_3D'));
      return;
    }
    try {
      task.resolve(task.fallback());
    } catch (err) {
      task.reject(err);
    }
  });

  pendingAnalysis.forEach((task, id) => {
    pendingAnalysis.delete(id);
    if (id !== latestAnalysisIdByChannel.get(task.channel)) {
      task.reject(new StaleWorkerRequestError('COMPUTE_ANALYSIS'));
      return;
    }
    try {
      task.resolve(task.fallback());
    } catch (err) {
      task.reject(err);
    }
  });
}

function getSingletonWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') {
    return null;
  }
  if (workerInstance) {
    return workerInstance;
  }

  try {
    const w = new Worker(new URL('./cadCompute.worker.ts', import.meta.url), {
      type: 'module',
    });

    w.onmessage = (event: MessageEvent<CadWorkerResponse>) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === 'BUILD_FABRIC_3D_RESULT') {
        const pending = pendingBuild3d.get(msg.requestId);
        pendingBuild3d.delete(msg.requestId);
        if (!pending) return;

        if (msg.requestId !== latestBuild3dId) {
          pending.reject(new StaleWorkerRequestError('BUILD_FABRIC_3D'));
          return;
        }
        try {
          pending.resolve(reconstructFabric3DResult(msg.result));
        } catch {
          // Safe fallback if buffer reconstruction fails for any reason
          try {
            pending.resolve(pending.fallback());
          } catch (err) {
            pending.reject(err);
          }
        }
        return;
      }

      if (msg.type === 'COMPUTE_ANALYSIS_RESULT') {
        const pending = pendingAnalysis.get(msg.requestId);
        pendingAnalysis.delete(msg.requestId);
        if (!pending) return;

        if (msg.requestId !== latestAnalysisIdByChannel.get(pending.channel)) {
          pending.reject(new StaleWorkerRequestError('COMPUTE_ANALYSIS'));
          return;
        }
        pending.resolve(msg.result);
        return;
      }

      if (msg.type === 'ERROR') {
        if (msg.task === 'BUILD_FABRIC_3D') {
          const pending = pendingBuild3d.get(msg.requestId);
          pendingBuild3d.delete(msg.requestId);
          if (!pending) return;
          if (msg.requestId !== latestBuild3dId) {
            pending.reject(new StaleWorkerRequestError('BUILD_FABRIC_3D'));
            return;
          }
          try {
            pending.resolve(pending.fallback());
          } catch (err) {
            pending.reject(err);
          }
        } else if (msg.task === 'COMPUTE_ANALYSIS') {
          const pending = pendingAnalysis.get(msg.requestId);
          pendingAnalysis.delete(msg.requestId);
          if (!pending) return;
          if (msg.requestId !== latestAnalysisIdByChannel.get(pending.channel)) {
            pending.reject(new StaleWorkerRequestError('COMPUTE_ANALYSIS'));
            return;
          }
          try {
            pending.resolve(pending.fallback());
          } catch (err) {
            pending.reject(err);
          }
        }
      }
    };

    w.onerror = () => {
      workerFailed = true;
      workerInstance = null;
      try {
        w.terminate();
      } catch {
        // ignore
      }
      flushAllPendingWithFallback();
    };

    workerInstance = w;
    return w;
  } catch {
    workerFailed = true;
    workerInstance = null;
    return null;
  }
}

/**
 * Offloads 3D fabric BufferGeometry construction to the singleton CAD Web Worker
 * with zero-copy ArrayBuffer transfer, stale-request guarding, and automatic sync fallback.
 */
export function buildFabric3DAsync(
  pattern: PatternData,
  options: BuildFabric3DOptions
): Promise<TexMindFabricV2Result> {
  const requestId = ++build3dSeq;
  latestBuild3dId = requestId;

  // Immediately reject any older pending 3D build requests as stale so they never overwrite newer state
  pendingBuild3d.forEach((task, oldId) => {
    if (oldId < requestId) {
      pendingBuild3d.delete(oldId);
      task.reject(new StaleWorkerRequestError('BUILD_FABRIC_3D'));
    }
  });

  const syncFallback = () => buildTexMindFabricGeometriesV2(pattern, options);
  const worker = getSingletonWorker();
  if (!worker) {
    return Promise.resolve().then(syncFallback);
  }

  return new Promise<TexMindFabricV2Result>((resolve, reject) => {
    pendingBuild3d.set(requestId, {
      requestId,
      channel: 'build3d',
      resolve,
      reject,
      fallback: syncFallback,
    });

    const payload: CadWorkerRequest = {
      type: 'BUILD_FABRIC_3D',
      requestId,
      pattern,
      options,
    };

    try {
      worker.postMessage(payload);
    } catch {
      pendingBuild3d.delete(requestId);
      try {
        resolve(syncFallback());
      } catch (err) {
        reject(err);
      }
    }
  });
}

/**
 * Offloads heavy technical analysis (gauge, tension, consumption, collisions) to the
 * singleton CAD Web Worker with per-channel stale-request guarding and automatic sync fallback.
 */
export function computeTechnicalAnalysisAsync(
  params: ComputeAnalysisParams,
  channel = 'default'
): Promise<TechnicalAnalysisResult> {
  const requestId = ++analysisSeq;
  latestAnalysisIdByChannel.set(channel, requestId);

  // Reject any older pending analysis requests on the same channel as stale
  pendingAnalysis.forEach((task, oldId) => {
    if (task.channel === channel && oldId < requestId) {
      pendingAnalysis.delete(oldId);
      task.reject(new StaleWorkerRequestError('COMPUTE_ANALYSIS'));
    }
  });

  const syncFallback = () => computeTechnicalAnalysis(params);
  const worker = getSingletonWorker();
  if (!worker) {
    return Promise.resolve().then(syncFallback);
  }

  return new Promise<TechnicalAnalysisResult>((resolve, reject) => {
    pendingAnalysis.set(requestId, {
      requestId,
      channel,
      resolve,
      reject,
      fallback: syncFallback,
    });

    const payload: CadWorkerRequest = {
      type: 'COMPUTE_ANALYSIS',
      requestId,
      pattern: params.pattern,
      fabricWidthCm: params.fabricWidthCm,
      targetFabricMeters: params.targetFabricMeters,
      wastePct: params.wastePct,
    };

    try {
      worker.postMessage(payload);
    } catch {
      pendingAnalysis.delete(requestId);
      try {
        resolve(syncFallback());
      } catch (err) {
        reject(err);
      }
    }
  });
}
