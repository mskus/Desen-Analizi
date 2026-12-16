import {
  CanvasBackdropStyle,
  GuideBarConfig,
  GuideBarId,
  PatternData,
  StitchLoopMode,
  StitchVisualStyle,
} from '../../types';
import { getActiveCanvasColorHex, hexToNormalizedRgb } from '../../utils/themePalettes';
import { buildFourStepCourseBundles, resolveStitchLoopTopology } from './gpuUtils';

export type Gpu2DBackendType = 'webgpu' | 'webgl2' | 'none';

export interface WebGpuSupportInfo {
  supported: boolean;
  backend?: Gpu2DBackendType;
  adapterName: string;
  isFallbackAdapter?: boolean;
  reason?: string;
}

interface GpuSegmentInstance {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  r: number;
  g: number;
  b: number;
  a: number;
  halfWidth: number;
  kind: number; // 0 = yarn filament, 1 = shadow/flat, 2 = circular dot
}

const WGSL_SEGMENT_SHADER = /* wgsl */ `
struct Uniforms {
  resolution : vec2<f32>,
  _pad : vec2<f32>,
};

@group(0) @binding(0) var<uniform> u : Uniforms;

struct VSIn {
  @builtin(vertex_index) vid : u32,
  @location(0) p0p1 : vec4<f32>,
  @location(1) color : vec4<f32>,
  @location(2) meta : vec4<f32>, // x = halfWidth, y = kind (0=yarn, 1=flat/grid, 2=dot)
};

struct VSOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) color : vec4<f32>,
  @location(1) localUv : vec2<f32>,
  @location(2) kind : f32,
};

@vertex
fn vs_main(in : VSIn) -> VSOut {
  let vid = in.vid;
  let p0 = in.p0p1.xy;
  let p1 = in.p0p1.zw;
  let halfW = max(0.32, in.meta.x);
  let kind = in.meta.y;

  let delta = p1 - p0;
  let rawLen = length(delta);
  var dir = vec2<f32>(1.0, 0.0);
  if (rawLen > 0.0001) {
    dir = delta / rawLen;
  }
  let normal = vec2<f32>(-dir.y, dir.x);

  // Quad made of 2 triangles (6 vertices)
  var along = 0.0;
  var side = 0.0;
  if (vid == 0u) { along = 0.0; side = -1.0; }
  else if (vid == 1u) { along = 1.0; side = -1.0; }
  else if (vid == 2u) { along = 0.0; side = 1.0; }
  else if (vid == 3u) { along = 0.0; side = 1.0; }
  else if (vid == 4u) { along = 1.0; side = -1.0; }
  else { along = 1.0; side = 1.0; }

  var worldPos : vec2<f32>;
  var uv : vec2<f32>;

  if (kind > 1.5) {
    // Circular dot centered at p0 with radius = halfW
    let uDot = along * 2.0 - 1.0;
    let vDot = side;
    worldPos = p0 + vec2<f32>(uDot * halfW, vDot * halfW);
    uv = vec2<f32>(uDot, vDot);
  } else {
    // Round-capped filament segment
    let capExt = select(halfW * 0.55, 0.0, kind > 0.5);
    worldPos = mix(p0 - dir * capExt, p1 + dir * capExt, along) + normal * (side * halfW);
    uv = vec2<f32>(along * 2.0 - 1.0, side);
  }

  let ndcX = (worldPos.x / u.resolution.x) * 2.0 - 1.0;
  let ndcY = 1.0 - (worldPos.y / u.resolution.y) * 2.0;

  var out : VSOut;
  out.pos = vec4<f32>(ndcX, ndcY, 0.0, 1.0);
  out.color = in.color;
  out.localUv = uv;
  out.kind = kind;
  return out;
}

@fragment
fn fs_main(in : VSOut) -> @location(0) vec4<f32> {
  if (in.kind > 1.5) {
    // Anti-aliased circular dot with subtle rim highlight
    let r = length(in.localUv);
    let aa = 1.0 - smoothstep(0.76, 1.0, r);
    if (aa <= 0.001) {
      discard;
    }
    let rim = smoothstep(0.55, 0.9, r) * 0.22;
    let rgb = clamp(in.color.rgb + vec3<f32>(rim), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(rgb, in.color.a * aa);
  }

  let d = abs(in.localUv.y);
  let aa = 1.0 - smoothstep(0.84, 1.0, d);
  if (aa <= 0.001) {
    discard;
  }

  if (in.kind > 0.5) {
    // Flat guide / shadow / grid segment
    return vec4<f32>(in.color.rgb, in.color.a * aa);
  }

  // Cylindrical specular yarn shading + crisp dark edge contour separating overlap/underlap legs
  let core = max(0.0, 1.0 - d * d);
  let shade = 0.86 + core * 0.28;
  let spec = pow(core, 4.5) * 0.16;
  let baseRgb = clamp(in.color.rgb * shade + vec3<f32>(spec), vec3<f32>(0.0), vec3<f32>(1.0));
  let contour = smoothstep(0.58, 0.84, d);
  let outlineRgb = in.color.rgb * 0.18;
  let rgb = mix(baseRgb, outlineRgb, contour * 0.72);
  return vec4<f32>(rgb, in.color.a * aa);
}
`;

function hexToRgba(hex: string, alpha: number): [number, number, number, number] {
  const clean = (hex || '#38bdf8').replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r, g, b, alpha];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return [r, g, b, alpha];
  }
  return [0.22, 0.74, 0.97, alpha];
}

async function requestBestWebGpuAdapter(navGpu: any): Promise<{ adapter: any; isFallback: boolean } | null> {
  try {
    const hp = await navGpu.requestAdapter({ powerPreference: 'high-performance' });
    if (hp) return { adapter: hp, isFallback: Boolean(hp.isFallbackAdapter) };
  } catch {
    // Try default adapter
  }

  try {
    const def = await navGpu.requestAdapter();
    if (def) return { adapter: def, isFallback: Boolean(def.isFallbackAdapter) };
  } catch {
    // Try software fallback adapter
  }

  try {
    const fb = await navGpu.requestAdapter({ forceFallbackAdapter: true });
    if (fb) return { adapter: fb, isFallback: true };
  } catch {
    // No adapter available
  }

  return null;
}

let cachedProbePromise: Promise<WebGpuSupportInfo> | null = null;

export function probeWebGpuSupport(forceRefresh = false): Promise<WebGpuSupportInfo> {
  if (cachedProbePromise && !forceRefresh) return cachedProbePromise;

  cachedProbePromise = (async () => {
    if (typeof navigator === 'undefined') {
      return { supported: false, adapterName: 'Sunucu', reason: 'Tarayıcı ortamı yok' };
    }
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      return {
        supported: false,
        adapterName: 'Güvenli Bağlam Gerekli',
        reason: 'WebGPU yalnızca HTTPS veya localhost üzerinde çalışır',
      };
    }

    const nav = navigator as Navigator & { gpu?: any };
    if (!nav.gpu || typeof nav.gpu.requestAdapter !== 'function') {
      return {
        supported: false,
        adapterName: 'Desteklenmiyor',
        reason: 'Bu tarayıcı WebGPU API desteklemiyor (Chrome/Edge 113+ önerilir)',
      };
    }

    try {
      const found = await requestBestWebGpuAdapter(nav.gpu);
      if (!found?.adapter) {
        return {
          supported: false,
          adapterName: 'Adaptör Yok',
          reason: 'Sistemde kullanılabilir WebGPU GPU adaptörü bulunamadı',
        };
      }
      const { adapter, isFallback } = found;
      // Verify that a real GPUDevice & canvas WebGPU context can actually be acquired
      let testDevice: any = null;
      try {
        testDevice = await adapter.requestDevice();
      } catch (devErr) {
        return {
          supported: false,
          adapterName: 'Aygıt Kısıtlı',
          reason:
            devErr instanceof Error
              ? `WebGPU aygıtı açılamadı: ${devErr.message}`
              : 'WebGPU aygıtı bu sistemde başlatılamadı',
        };
      } finally {
        try {
          testDevice?.destroy?.();
        } catch {
          // ignore
        }
      }

      if (typeof document !== 'undefined') {
        const probeCanvas = document.createElement('canvas');
        const probeCtx = probeCanvas.getContext('webgpu');
        if (!probeCtx) {
          return {
            supported: false,
            adapterName: 'Bağlam Yok',
            reason: 'Canvas WebGPU bağlamı oluşturulamadı',
          };
        }
      }

      const info =
        (adapter.info as { description?: string; vendor?: string; architecture?: string } | undefined) ||
        undefined;
      const adapterName =
        info?.description ||
        [info?.vendor, info?.architecture].filter(Boolean).join(' ') ||
        (isFallback ? 'WebGPU Yazılım Adaptörü' : 'WebGPU Donanım Adaptörü');
      return { supported: true, adapterName, isFallbackAdapter: isFallback };
    } catch (err) {
      return {
        supported: false,
        adapterName: 'Kullanılamıyor',
        reason: err instanceof Error ? err.message : 'WebGPU başlatılamadı',
      };
    }
  })();

  return cachedProbePromise;
}

export interface WebGpu2DDrawParams {
  pattern: PatternData;
  guideBars: Record<GuideBarId, GuideBarConfig>;
  barsToDisplay: GuideBarId[];
  editingGbId?: GuideBarId;
  needleCols: number;
  repeatX: number;
  repeatY: number;
  canvasWidth: number;
  canvasHeight: number;
  padX: number;
  startY: number;
  needlePitch: number;
  coursePitch: number;
  showNeedleDots: boolean;
  showPoreMesh: boolean;
  paperTheme: 'dark' | 'white';
  canvasBackdropStyle?: CanvasBackdropStyle;
  canvasStepInterval?: 1 | 2 | 4 | 8;
  yarnThicknessScale?: number;
  stitchVisualStyle?: StitchVisualStyle;
  activeCourseProgress?: number | null;
  displayZoom?: number;
}

export interface WebGpu2DRenderResult {
  rendered: boolean;
  segmentCount: number;
  drawMs: number;
  error?: string;
}

function pushDashedLine(
  instances: GpuSegmentInstance[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  g: number,
  b: number,
  a: number,
  halfWidth: number,
  dashLen: number,
  gapLen: number,
  kind = 0
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.01) return;
  const ux = dx / dist;
  const uy = dy / dist;
  let pos = 0;
  while (pos < dist) {
    const end = Math.min(dist, pos + dashLen);
    instances.push({
      x0: x0 + ux * pos,
      y0: y0 + uy * pos,
      x1: x0 + ux * end,
      y1: y0 + uy * end,
      r,
      g,
      b,
      a,
      halfWidth,
      kind,
    });
    pos += dashLen + gapLen;
  }
}

function pushBackdropInstances(
  instances: GpuSegmentInstance[],
  params: {
    backdropStyle: CanvasBackdropStyle;
    stepInterval: 1 | 2 | 4 | 8;
    totalNeedles: number;
    totalCourses: number;
    padX: number;
    startY: number;
    needlePitch: number;
    coursePitch: number;
    showNeedleDots: boolean;
    isWhite: boolean;
  }
): void {
  const {
    backdropStyle,
    stepInterval,
    totalNeedles,
    totalCourses,
    padX,
    startY,
    needlePitch,
    coursePitch,
    showNeedleDots,
    isWhite,
  } = params;

  if (backdropStyle === 'clean_solid') {
    return;
  }

  const stride = Math.max(1, stepInterval);
  const topY = startY + 2;
  const botY = startY + totalCourses * coursePitch + 10;
  const leftX = padX - 8;
  const rightX = padX + Math.max(0, totalNeedles - 1) * needlePitch + 8;

  const minorColor = isWhite ? [0.22, 0.28, 0.36, 0.14] : [0.85, 0.9, 0.96, 0.08];
  const majorColor = isWhite ? [0.22, 0.28, 0.36, 0.24] : [0.85, 0.9, 0.96, 0.16];
  const stripeColor = isWhite ? [0.06, 0.1, 0.16, 0.04] : [1.0, 1.0, 1.0, 0.03];

  if (backdropStyle === 'needle_columns') {
    const bandHalfW = Math.max(1, (needlePitch * stride) * 0.5);
    for (let n = 0; n < totalNeedles; n += stride * 2) {
      const cx = padX + n * needlePitch + (stride - 1) * needlePitch * 0.5;
      instances.push({
        x0: cx,
        y0: topY,
        x1: cx,
        y1: botY,
        r: stripeColor[0],
        g: stripeColor[1],
        b: stripeColor[2],
        a: stripeColor[3],
        halfWidth: bandHalfW,
        kind: 1,
      });
    }
    for (let c = 0; c <= totalCourses; c += stride) {
      const y = startY + c * coursePitch;
      instances.push({
        x0: leftX,
        y0: y,
        x1: rightX,
        y1: y,
        r: minorColor[0],
        g: minorColor[1],
        b: minorColor[2],
        a: minorColor[3],
        halfWidth: 0.65,
        kind: 1,
      });
    }
  } else if (backdropStyle === 'fine_millimeter') {
    const colStep = totalNeedles > 220 ? 2 : 1;
    for (let n = 0; n < totalNeedles; n += colStep) {
      const x = padX + n * needlePitch;
      instances.push({
        x0: x,
        y0: topY,
        x1: x,
        y1: botY,
        r: minorColor[0],
        g: minorColor[1],
        b: minorColor[2],
        a: minorColor[3],
        halfWidth: 0.65,
        kind: 1,
      });
    }
    for (let c = 0; c <= totalCourses; c++) {
      const y = startY + c * coursePitch;
      instances.push({
        x0: leftX,
        y0: y,
        x1: rightX,
        y1: y,
        r: minorColor[0],
        g: minorColor[1],
        b: minorColor[2],
        a: minorColor[3],
        halfWidth: 0.65,
        kind: 1,
      });
    }
    const majorEvery = stride === 1 ? 4 : stride;
    for (let n = 0; n < totalNeedles; n += majorEvery) {
      const x = padX + n * needlePitch;
      instances.push({
        x0: x,
        y0: topY,
        x1: x,
        y1: botY,
        r: majorColor[0],
        g: majorColor[1],
        b: majorColor[2],
        a: majorColor[3],
        halfWidth: 0.85,
        kind: 1,
      });
    }
    for (let c = 0; c <= totalCourses; c += majorEvery) {
      const y = startY + c * coursePitch;
      instances.push({
        x0: leftX,
        y0: y,
        x1: rightX,
        y1: y,
        r: majorColor[0],
        g: majorColor[1],
        b: majorColor[2],
        a: majorColor[3],
        halfWidth: 0.85,
        kind: 1,
      });
    }
  } else if (backdropStyle === 'dots_grid') {
    const colStep = totalNeedles > 220 ? Math.max(2, stride) : stride;
    for (let n = 0; n < totalNeedles; n += colStep) {
      const x = padX + n * needlePitch;
      instances.push({
        x0: x,
        y0: topY,
        x1: x,
        y1: botY,
        r: minorColor[0],
        g: minorColor[1],
        b: minorColor[2],
        a: minorColor[3],
        halfWidth: 0.65,
        kind: 1,
      });
    }
    for (let c = 0; c <= totalCourses; c += stride) {
      const y = startY + c * coursePitch;
      instances.push({
        x0: leftX,
        y0: y,
        x1: rightX,
        y1: y,
        r: minorColor[0],
        g: minorColor[1],
        b: minorColor[2],
        a: minorColor[3],
        halfWidth: 0.65,
        kind: 1,
      });
    }
  }

  if (
    showNeedleDots &&
    (backdropStyle === 'dots_grid' || backdropStyle === 'dots_only') &&
    totalNeedles * totalCourses <= 26000
  ) {
    const dotColor = isWhite ? [0.32, 0.39, 0.49, 0.36] : [0.64, 0.72, 0.82, 0.28];
    for (let c = 0; c < totalCourses; c += stride) {
      const cy = startY + c * coursePitch + coursePitch * 0.5;
      for (let n = 0; n < totalNeedles; n += stride) {
        const nx = padX + n * needlePitch;
        instances.push({
          x0: nx,
          y0: cy,
          x1: nx,
          y1: cy,
          r: dotColor[0],
          g: dotColor[1],
          b: dotColor[2],
          a: dotColor[3],
          halfWidth: 2.0,
          kind: 2,
        });
      }
    }
  }
}

export class WebGpu2DRenderer {
  private device: any = null;
  private context: any = null;
  private pipeline: any = null;
  private uniformBuffer: any = null;
  private uniformBindGroup: any = null;
  private segmentBuffer: any = null;
  private segmentCapacity = 0;
  private format = 'bgra8unorm';
  private ready = false;
  private destroyed = false;
  private canvas: HTMLCanvasElement | null = null;
  private configuredWidth = 0;
  private configuredHeight = 0;
  private lastError: string | null = null;

  getLastError(): string | null {
    return this.lastError;
  }

  async init(canvas: HTMLCanvasElement): Promise<boolean> {
    if (this.destroyed) return false;
    this.lastError = null;
    const nav = navigator as Navigator & { gpu?: any };
    if (!nav.gpu || typeof nav.gpu.requestAdapter !== 'function') {
      this.lastError = 'Tarayıcı WebGPU desteklemiyor';
      return false;
    }

    try {
      const found = await requestBestWebGpuAdapter(nav.gpu);
      if (!found?.adapter) {
        this.lastError = 'WebGPU adaptörü alınamadı';
        return false;
      }

      const device = await found.adapter.requestDevice();
      if (this.destroyed) {
        device.destroy?.();
        return false;
      }

      const context = canvas.getContext('webgpu') as any;
      if (!context) {
        this.lastError = 'Canvas üzerinde WebGPU bağlamı oluşturulamadı';
        device.destroy?.();
        return false;
      }

      const format =
        typeof nav.gpu.getPreferredCanvasFormat === 'function'
          ? nav.gpu.getPreferredCanvasFormat()
          : 'bgra8unorm';

      device.pushErrorScope?.('validation');

      const shaderModule = device.createShaderModule({ code: WGSL_SEGMENT_SHADER });
      if (typeof shaderModule.getCompilationInfo === 'function') {
        const compInfo = await shaderModule.getCompilationInfo();
        const errMsg = compInfo?.messages?.find((m: any) => m.type === 'error');
        if (errMsg) {
          this.lastError = `WGSL Shader hatası: ${errMsg.message}`;
          device.destroy?.();
          return false;
        }
      }

      const pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: {
          module: shaderModule,
          entryPoint: 'vs_main',
          buffers: [
            {
              arrayStride: 48,
              stepMode: 'instance',
              attributes: [
                { shaderLocation: 0, offset: 0, format: 'float32x4' },
                { shaderLocation: 1, offset: 16, format: 'float32x4' },
                { shaderLocation: 2, offset: 32, format: 'float32x4' },
              ],
            },
          ],
        },
        fragment: {
          module: shaderModule,
          entryPoint: 'fs_main',
          targets: [
            {
              format,
              blend: {
                color: {
                  srcFactor: 'src-alpha',
                  dstFactor: 'one-minus-src-alpha',
                  operation: 'add',
                },
                alpha: {
                  srcFactor: 'one',
                  dstFactor: 'one-minus-src-alpha',
                  operation: 'add',
                },
              },
            },
          ],
        },
        primitive: {
          topology: 'triangle-list',
        },
      });

      const uniformBuffer = device.createBuffer({
        size: 16,
        usage:
          (globalThis as any).GPUBufferUsage.UNIFORM |
          (globalThis as any).GPUBufferUsage.COPY_DST,
      });

      const uniformBindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
      });

      const validationErr = await device.popErrorScope?.();
      if (validationErr) {
        this.lastError = validationErr.message || 'WebGPU pipeline doğrulama hatası';
        device.destroy?.();
        return false;
      }

      device.lost?.then((lostInfo: any) => {
        if (!this.destroyed) {
          this.lastError = lostInfo?.message || 'WebGPU aygıt bağlantısı kesildi';
          this.ready = false;
        }
      });

      this.canvas = canvas;
      this.device = device;
      this.context = context;
      this.pipeline = pipeline;
      this.uniformBuffer = uniformBuffer;
      this.uniformBindGroup = uniformBindGroup;
      this.format = format;
      this.configuredWidth = 0;
      this.configuredHeight = 0;
      this.ready = true;
      return true;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'WebGPU başlatma hatası';
      this.ready = false;
      return false;
    }
  }

  private configureSurface(texW: number, texH: number): void {
    if (!this.canvas || !this.context || !this.device) return;
    this.canvas.width = texW;
    this.canvas.height = texH;
    try {
      this.context.configure({
        device: this.device,
        format: this.format,
        alphaMode: 'opaque',
      });
    } catch {
      this.context.configure({
        device: this.device,
        format: this.format,
        alphaMode: 'premultiplied',
      });
    }
    this.configuredWidth = texW;
    this.configuredHeight = texH;
  }

  isReady(): boolean {
    return (
      this.ready &&
      !this.destroyed &&
      Boolean(this.device) &&
      Boolean(this.context) &&
      Boolean(this.uniformBindGroup)
    );
  }

  render(params: WebGpu2DDrawParams): WebGpu2DRenderResult {
    if (!this.isReady() || !this.canvas) {
      return { rendered: false, segmentCount: 0, drawMs: 0, error: this.lastError || 'WebGPU hazır değil' };
    }

    const t0 = performance.now();
    const { canvasWidth, canvasHeight, paperTheme } = params;

    if (canvasWidth <= 0 || canvasHeight <= 0) {
      return { rendered: false, segmentCount: 0, drawMs: 0, error: 'Geçersiz tuval boyutu' };
    }

    // True HiDPI / Retina sharpness (up to 2.5x DPR + CSS zoom boost, bounded by GPU maxTextureDimension2D)
    const maxTexDim = Math.min(8192, this.device.limits?.maxTextureDimension2D || 4096);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const zoomBoost = Math.max(1, Math.min(4.0, params.displayZoom ?? 1));
    const rawW = Math.max(1, Math.round(canvasWidth * dpr * zoomBoost));
    const rawH = Math.max(1, Math.round(canvasHeight * dpr * zoomBoost));
    const downScale = Math.min(1, maxTexDim / rawW, maxTexDim / rawH);
    const texW = Math.max(1, Math.floor(rawW * downScale));
    const texH = Math.max(1, Math.floor(rawH * downScale));

    try {
      // ALWAYS reconfigure whenever our tracked backing dimensions differ OR if DOM canvas dims were externally touched
      if (
        this.configuredWidth !== texW ||
        this.configuredHeight !== texH ||
        this.canvas.width !== texW ||
        this.canvas.height !== texH
      ) {
        this.configureSurface(texW, texH);
      }

      const isWhite = paperTheme === 'white';
      const { data, instanceCount } = buildGpu2DInstanceArray(params);

      const requiredBytes = Math.max(48, data.byteLength);
      if (!this.segmentBuffer || this.segmentCapacity < requiredBytes) {
        this.segmentBuffer?.destroy?.();
        const nextCap = Math.max(requiredBytes, Math.ceil(requiredBytes * 1.4));
        this.segmentBuffer = this.device.createBuffer({
          size: nextCap,
          usage:
            (globalThis as any).GPUBufferUsage.VERTEX |
            (globalThis as any).GPUBufferUsage.COPY_DST,
        });
        this.segmentCapacity = nextCap;
      }

      this.device.queue.writeBuffer(
        this.uniformBuffer,
        0,
        new Float32Array([canvasWidth, canvasHeight, 0, 0])
      );
      this.device.queue.writeBuffer(this.segmentBuffer, 0, data);

      let texture: any;
      try {
        texture = this.context.getCurrentTexture();
      } catch {
        // Recover from stale swapchain after tab/visibility change
        this.configureSurface(texW, texH);
        texture = this.context.getCurrentTexture();
      }

      const view = texture.createView();
      const encoder = this.device.createCommandEncoder();
      const themeRgb = hexToNormalizedRgb(
        getActiveCanvasColorHex(isWhite ? '#F5F5F5' : '#222831')
      );
      const clearColor = { r: themeRgb.r, g: themeRgb.g, b: themeRgb.b, a: 1.0 };

      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view,
            clearValue: clearColor,
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });

      if (instanceCount > 0) {
        pass.setPipeline(this.pipeline);
        pass.setBindGroup(0, this.uniformBindGroup);
        pass.setVertexBuffer(0, this.segmentBuffer);
        pass.draw(6, instanceCount, 0, 0);
      }

      pass.end();
      this.device.queue.submit([encoder.finish()]);

      this.lastError = null;
      return {
        rendered: true,
        segmentCount: instanceCount,
        drawMs: Math.round((performance.now() - t0) * 10) / 10,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebGPU çizim hatası';
      this.lastError = msg;
      this.configuredWidth = 0;
      this.configuredHeight = 0;
      return { rendered: false, segmentCount: 0, drawMs: 0, error: msg };
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.ready = false;
    this.configuredWidth = 0;
    this.configuredHeight = 0;
    try {
      this.uniformBuffer?.destroy?.();
      this.segmentBuffer?.destroy?.();
      this.context?.unconfigure?.();
      this.device?.destroy?.();
    } catch {
      // Ignore cleanup errors
    }
    this.uniformBuffer = null;
    this.uniformBindGroup = null;
    this.segmentBuffer = null;
    this.device = null;
    this.context = null;
    this.pipeline = null;
    this.canvas = null;
  }
}

/* ============================================================================
 * SHARED GPU 2D INSTANCE BUILDER & WEBGL2 INSTANCED GPU 2D FILAMENT RENDERER
 * Guarantees 100% GPU rendering across all browsers:
 *   Tier 1: WebGPU (native WGSL)
 *   Tier 2: WebGL2 GPU (native GLSL ES 3.00 instanced pipeline)
 * ========================================================================== */

function buildGpu2DInstanceArray(params: WebGpu2DDrawParams): {
  data: Float32Array;
  instanceCount: number;
} {
  const {
    pattern,
    guideBars,
    barsToDisplay,
    editingGbId,
    needleCols,
    repeatX,
    repeatY,
    padX,
    startY,
    needlePitch,
    coursePitch,
    showNeedleDots,
    showPoreMesh,
    paperTheme,
  } = params;

  const { bundles, barModes } = buildFourStepCourseBundles(pattern);
  const baseCourses = bundles.length;
  const totalNeedles = needleCols * repeatX;
  const totalCourses = Math.max(1, baseCourses * repeatY);
  const instances: GpuSegmentInstance[] = [];
  const isWhite = paperTheme === 'white';
  const backdropStyle = params.canvasBackdropStyle || 'dots_grid';
  const stepInterval = params.canvasStepInterval || 1;

  // 1. Theme-synced CAD backdrop
  pushBackdropInstances(instances, {
    backdropStyle,
    stepInterval,
    totalNeedles,
    totalCourses,
    padX,
    startY,
    needlePitch,
    coursePitch,
    showNeedleDots,
    isWhite,
  });

  // 2. Pore mesh indicators
  if (showPoreMesh && baseCourses > 0 && totalNeedles * totalCourses <= 32000) {
    const yarnPresent = new Uint8Array(totalCourses * totalNeedles);
    for (const gbId of barsToDisplay) {
      const gb = guideBars[gbId];
      if (!gb) continue;
      const tArr = gb.threadingArray;
      const mode: StitchLoopMode = barModes[gbId] || 'double_bed';
      for (let rep = 0; rep < repeatY; rep++) {
        for (let bIdx = 0; bIdx < baseCourses; bIdx++) {
          const c = rep * baseCourses + bIdx;
          const b = bundles[bIdx];
          const s1 = b.s1[gbId] ?? 0;
          const s2 = b.s2[gbId] ?? s1;
          const s3 = b.s3[gbId] ?? s2;
          const s4 = b.s4[gbId] ?? s3;
          const shift =
            mode === 'back_bed'
              ? Math.round((s3 + s4) * 0.5)
              : Math.round((s1 + s2) * 0.5);
          for (let g = 0; g < totalNeedles; g++) {
            const baseG = g % needleCols;
            const isTh =
              tArr && typeof tArr[baseG] === 'boolean' ? tArr[baseG] : baseG % 2 === 0;
            if (!isTh) continue;
            const actualNeedle = g + shift;
            if (actualNeedle >= 0 && actualNeedle < totalNeedles) {
              yarnPresent[c * totalNeedles + actualNeedle] = 1;
            }
          }
        }
      }
    }

    const rxPore = Math.max(2.5, needlePitch * 0.34);
    const ryPore = Math.max(2.5, coursePitch * 0.28);
    for (let c = 0; c < totalCourses; c++) {
      const cy = startY + c * coursePitch + coursePitch * 0.5;
      for (let n = 0; n < totalNeedles; n++) {
        if (yarnPresent[c * totalNeedles + n]) continue;
        const cx = padX + n * needlePitch;
        instances.push(
          { x0: cx, y0: cy - ryPore, x1: cx + rxPore, y1: cy, r: 0.22, g: 0.74, b: 0.97, a: 0.42, halfWidth: 0.75, kind: 1 },
          { x0: cx + rxPore, y0: cy, x1: cx, y1: cy + ryPore, r: 0.22, g: 0.74, b: 0.97, a: 0.42, halfWidth: 0.75, kind: 1 },
          { x0: cx, y0: cy + ryPore, x1: cx - rxPore, y1: cy, r: 0.22, g: 0.74, b: 0.97, a: 0.42, halfWidth: 0.75, kind: 1 },
          { x0: cx - rxPore, y0: cy, x1: cx, y1: cy - ryPore, r: 0.22, g: 0.74, b: 0.97, a: 0.42, halfWidth: 0.75, kind: 1 },
          { x0: cx - 3, y0: cy, x1: cx + 3, y1: cy, r: 0.22, g: 0.74, b: 0.97, a: 0.35, halfWidth: 0.7, kind: 1 },
          { x0: cx, y0: cy - 3, x1: cx, y1: cy + 3, r: 0.22, g: 0.74, b: 0.97, a: 0.35, halfWidth: 0.7, kind: 1 }
        );
      }
    }
  }

  // 4. Warp-knitting yarns & sculpted loop crowns
  const sortedBars = [...barsToDisplay].sort((a, b) => {
    if (editingGbId && a === editingGbId) return 1;
    if (editingGbId && b === editingGbId) return -1;
    const zA = guideBars[a]?.zIndex ?? (parseInt(a.replace('GB', ''), 10) || 1);
    const zB = guideBars[b]?.zIndex ?? (parseInt(b.replace('GB', ''), 10) || 1);
    return zA - zB;
  });

  const loopHalfW = Math.min(needlePitch * 0.27, 5.4);
  const loopH = Math.min(coursePitch * 0.32, 6.4);
  const visualStyle: StitchVisualStyle = params.stitchVisualStyle || 'realistic_twist';
  const hasRevealClip =
    typeof params.activeCourseProgress === 'number' && Number.isFinite(params.activeCourseProgress);
  const clipMaxY = hasRevealClip
    ? startY + Math.max(0, params.activeCourseProgress as number) * coursePitch
    : Infinity;

  const yarnScale = Math.max(0.2, Math.min(2.0, params.yarnThicknessScale ?? 0.55));
  for (const gbId of sortedBars) {
    const gb = guideBars[gbId];
    if (!gb) continue;
    const isEdited = editingGbId === gbId;
    const barOpacity = Math.max(0.15, Math.min(1.0, gb.opacity ?? 1.0));
    const yarnRadius = Math.max(
      0.65,
      Math.min(4.2, (0.85 + (gb.dtex || 150) / 140 + (isEdited ? 0.3 : 0)) * yarnScale)
    );
    const halfW = yarnRadius * 0.85;
    const lineStyle = gb.lineStyle || 'solid';
    const [r, g, b, a] = hexToRgba(gb.color, barOpacity);

    // Precompute style accent colors
    const axisR = Math.min(1, r * 0.5 + 0.5);
    const axisG = Math.min(1, g * 0.5 + 0.5);
    const axisB = Math.min(1, b * 0.5 + 0.5);
    const openR = Math.min(1, r * 0.65 + 0.28);
    const openG = Math.min(1, g * 0.65 + 0.34);
    const openB = Math.min(1, b * 0.65 + 0.4);
    const inlayR = Math.min(1, r * 0.6 + 0.38);
    const inlayG = Math.min(1, g * 0.6 + 0.25);
    const inlayB = Math.min(1, b * 0.6 + 0.04);

    const barMode: StitchLoopMode = barModes[gbId] || 'double_bed';
    if (baseCourses === 0) continue;

    for (let n = 0; n < totalNeedles; n++) {
      const baseN = n % needleCols;
      const isThreaded =
        gb.threadingArray && typeof gb.threadingArray[baseN] === 'boolean'
          ? gb.threadingArray[baseN]
          : baseN % 2 === 0;
      if (!isThreaded) continue;

      let prevAnchorX: number | null = null;
      let prevAnchorY: number | null = null;

      for (let rep = 0; rep < repeatY; rep++) {
        for (let bIdx = 0; bIdx < baseCourses; bIdx++) {
          const bundle = bundles[bIdx];
          const nextBundle = bundles[(bIdx + 1) % baseCourses];
          const c = rep * baseCourses + bIdx;

          const s1 = bundle.s1[gbId] ?? 0;
          const s2 = bundle.s2[gbId] ?? s1;
          const s3 = bundle.s3[gbId] ?? s2;
          const s4 = bundle.s4[gbId] ?? s3;
          const nextS1 = nextBundle.s1[gbId] ?? s1;
          const nextS3 = nextBundle.s3[gbId] ?? nextS1;

          const topo = resolveStitchLoopTopology(barMode, s1, s2, s3, s4, nextS1, nextS3);
          const isSkip = topo.isInlayOrSkip;
          const isClosed = topo.hasFrontOverlap ? topo.isFrontClosed : topo.isBackClosed;

          const primaryShift = topo.hasFrontOverlap
            ? topo.frontCenterStep
            : topo.hasBackOverlap
            ? topo.backCenterStep
            : (topo.inlayStartStep + topo.inlayEndStep) * 0.5;
          const targetNeedle = n + primaryShift;
          if (targetNeedle < -1 || targetNeedle > totalNeedles) {
            prevAnchorX = null;
            prevAnchorY = null;
            continue;
          }

          const px = padX + targetNeedle * needlePitch;
          const py = startY + c * coursePitch + coursePitch * 0.5;

          // Draw underlap / inlay connector from previous course anchor to current course anchor
          if (prevAnchorX !== null && prevAnchorY !== null) {
            const prevX = prevAnchorX;
            const prevY = prevAnchorY;

            if (prevY < clipMaxY) {
              let endX = px;
              let endY = py;
              if (py > clipMaxY && py > prevY) {
                const tClip = Math.max(0, Math.min(1, (clipMaxY - prevY) / (py - prevY)));
                endX = prevX + (px - prevX) * tClip;
                endY = clipMaxY;
              }

              let segHalfW = isSkip ? Math.max(0.5, halfW * 0.56) : halfW;
              let segAlpha = isSkip ? 0.42 : a;
              let sr = r;
              let sg = g;
              let sb = b;
              let segKind = 0;

              if (visualStyle === 'technical_centerline') {
                segAlpha = isSkip ? 0.22 : 0.35 * barOpacity;
              } else if (visualStyle === 'inlay_focus') {
                if (isSkip) {
                  segAlpha = 1.0;
                  segHalfW = Math.max(1.25, halfW * 1.32);
                  sr = Math.min(1, r + 0.14);
                  sg = Math.min(1, g + 0.14);
                  sb = Math.min(1, b + 0.14);
                } else {
                  segAlpha = 0.25 * barOpacity;
                }
              } else if (visualStyle === 'xray_wireframe') {
                segHalfW = Math.max(0.45, halfW * 0.44);
                segAlpha = isSkip ? 0.42 : 0.86 * barOpacity;
                segKind = 1;
              } else if (visualStyle === 'loop_topology') {
                if (isSkip) {
                  sr = inlayR;
                  sg = inlayG;
                  sb = inlayB;
                  segAlpha = 0.88;
                } else if (!isClosed) {
                  sr = openR;
                  sg = openG;
                  sb = openB;
                }
              }

              // Ambient occlusion drop shadow beneath solid yarns (both dark & light themes) for crisp 2D depth
              const drawShadow =
                (visualStyle === 'realistic_twist' || visualStyle === 'loop_topology') && !isSkip;
              if (drawShadow) {
                instances.push({
                  x0: prevX + 1.15,
                  y0: prevY + 1.35,
                  x1: endX + 1.15,
                  y1: endY + 1.35,
                  r: isWhite ? 0.06 : 0.02,
                  g: isWhite ? 0.09 : 0.03,
                  b: isWhite ? 0.16 : 0.06,
                  a: (isWhite ? 0.18 : 0.5) * barOpacity,
                  halfWidth: segHalfW * 1.18,
                  kind: 1,
                });
              }

              // Soft highlight halo behind inlaid/skipped yarn in inlay_focus mode
              if (visualStyle === 'inlay_focus' && isSkip) {
                instances.push({
                  x0: prevX,
                  y0: prevY,
                  x1: endX,
                  y1: endY,
                  r: sr,
                  g: sg,
                  b: sb,
                  a: 0.28,
                  halfWidth: segHalfW * 1.9,
                  kind: 1,
                });
              }

              if (isSkip && visualStyle !== 'inlay_focus') {
                pushDashedLine(
                  instances,
                  prevX,
                  prevY,
                  endX,
                  endY,
                  sr,
                  sg,
                  sb,
                  segAlpha,
                  segHalfW,
                  5,
                  4,
                  segKind
                );
              } else if (lineStyle === 'dashed') {
                pushDashedLine(
                  instances,
                  prevX,
                  prevY,
                  endX,
                  endY,
                  sr,
                  sg,
                  sb,
                  segAlpha,
                  segHalfW,
                  10,
                  7,
                  segKind
                );
              } else if (lineStyle === 'long-dash') {
                pushDashedLine(
                  instances,
                  prevX,
                  prevY,
                  endX,
                  endY,
                  sr,
                  sg,
                  sb,
                  segAlpha,
                  segHalfW,
                  18,
                  9,
                  segKind
                );
              } else if (lineStyle === 'dotted') {
                pushDashedLine(
                  instances,
                  prevX,
                  prevY,
                  endX,
                  endY,
                  sr,
                  sg,
                  sb,
                  segAlpha,
                  segHalfW,
                  3,
                  7,
                  segKind
                );
              } else {
                instances.push({
                  x0: prevX,
                  y0: prevY,
                  x1: endX,
                  y1: endY,
                  r: sr,
                  g: sg,
                  b: sb,
                  a: segAlpha,
                  halfWidth: segHalfW,
                  kind: segKind,
                });
              }

              // Crisp bright centerline axis right down the yarn center in technical_centerline mode
              if (visualStyle === 'technical_centerline') {
                instances.push({
                  x0: prevX,
                  y0: prevY,
                  x1: endX,
                  y1: endY,
                  r: axisR,
                  g: axisG,
                  b: axisB,
                  a: isSkip ? 0.55 : 0.96,
                  halfWidth: 0.62,
                  kind: 1,
                });
              }
            }
          }

          prevAnchorX = px;
          prevAnchorY = py;

          if (py > clipMaxY) continue;

          // Pure inlay horizontal weft segment across s1 -> s4 (no loop crown)
          if (isSkip && Math.abs(topo.inlayEndStep - topo.inlayStartStep) > 0.05) {
            const ix0 = padX + (n + topo.inlayStartStep) * needlePitch;
            const ix1 = padX + (n + topo.inlayEndStep) * needlePitch;
            instances.push({
              x0: ix0,
              y0: py,
              x1: ix1,
              y1: py,
              r: visualStyle === 'loop_topology' ? inlayR : r,
              g: visualStyle === 'loop_topology' ? inlayG : g,
              b: visualStyle === 'loop_topology' ? inlayB : b,
              a: visualStyle === 'inlay_focus' ? 1.0 : 0.55 * barOpacity,
              halfWidth: visualStyle === 'inlay_focus' ? Math.max(1.2, halfW * 1.25) : Math.max(0.55, halfW * 0.68),
              kind: 0,
            });
          }

          const push2DCrown = (
            cx: number,
            cy: number,
            closedLoop: boolean,
            widthMult: number,
            heightMult: number,
            alphaScale: number
          ) => {
            const hw = loopHalfW * widthMult;
            const lh = loopH * heightMult;
            const baseLy = cy + lh * 0.36;
            const midLy = cy - lh * 0.44;
            const topLy = cy - lh * 0.86;
            // Closed loop legs cross inward at the neck; open loop legs stay parallel wide
            const lx0 = closedLoop ? cx + hw * 0.34 : cx - hw;
            const rx0 = closedLoop ? cx - hw * 0.34 : cx + hw;
            const crownW = Math.max(0.55, halfW * 0.68);
            const crownA =
              (visualStyle === 'inlay_focus'
                ? 0.25 * barOpacity
                : visualStyle === 'technical_centerline'
                ? 0.35 * barOpacity
                : a) * alphaScale;
            const cr = visualStyle === 'loop_topology' && !closedLoop ? openR : r;
            const cg = visualStyle === 'loop_topology' && !closedLoop ? openG : g;
            const cb = visualStyle === 'loop_topology' && !closedLoop ? openB : b;

            // Ambient-occlusion drop shadow separating overlap crown cleanly from underlap legs
            if (visualStyle === 'realistic_twist' || visualStyle === 'loop_topology') {
              const shA = (isWhite ? 0.16 : 0.48) * barOpacity * alphaScale;
              const shR = isWhite ? 0.06 : 0.015;
              const shG = isWhite ? 0.09 : 0.025;
              const shB = isWhite ? 0.16 : 0.05;
              const shW = crownW * 1.2;
              const ox = 1.0;
              const oy = 1.2;
              instances.push(
                { x0: lx0 + ox, y0: baseLy + oy, x1: cx - hw * 0.78 + ox, y1: midLy + oy, r: shR, g: shG, b: shB, a: shA, halfWidth: shW, kind: 1 },
                { x0: cx - hw * 0.78 + ox, y0: midLy + oy, x1: cx - hw * 0.32 + ox, y1: topLy + oy, r: shR, g: shG, b: shB, a: shA, halfWidth: shW, kind: 1 },
                { x0: cx - hw * 0.32 + ox, y0: topLy + oy, x1: cx + hw * 0.32 + ox, y1: topLy + oy, r: shR, g: shG, b: shB, a: shA, halfWidth: shW, kind: 1 },
                { x0: cx + hw * 0.32 + ox, y0: topLy + oy, x1: cx + hw * 0.78 + ox, y1: midLy + oy, r: shR, g: shG, b: shB, a: shA, halfWidth: shW, kind: 1 },
                { x0: cx + hw * 0.78 + ox, y0: midLy + oy, x1: rx0 + ox, y1: baseLy + oy, r: shR, g: shG, b: shB, a: shA, halfWidth: shW, kind: 1 }
              );
            }

            // Draw back leg -> crown arch -> optional neck AO crossing shadow -> front crossing leg
            instances.push(
              { x0: lx0, y0: baseLy, x1: cx - hw * 0.78, y1: midLy, r: cr, g: cg, b: cb, a: crownA * 0.96, halfWidth: crownW, kind: 0 },
              { x0: cx - hw * 0.78, y0: midLy, x1: cx - hw * 0.32, y1: topLy, r: cr, g: cg, b: cb, a: crownA, halfWidth: crownW, kind: 0 },
              { x0: cx - hw * 0.32, y0: topLy, x1: cx + hw * 0.32, y1: topLy, r: cr, g: cg, b: cb, a: crownA, halfWidth: crownW * 1.06, kind: 0 },
              { x0: cx + hw * 0.32, y0: topLy, x1: cx + hw * 0.78, y1: midLy, r: cr, g: cg, b: cb, a: crownA, halfWidth: crownW, kind: 0 }
            );
            if (closedLoop) {
              instances.push({
                x0: cx,
                y0: cy + lh * 0.12,
                x1: cx,
                y1: cy + lh * 0.12,
                r: 0.02,
                g: 0.03,
                b: 0.06,
                a: (isWhite ? 0.28 : 0.55) * crownA,
                halfWidth: crownW * 1.25,
                kind: 2,
              });
            }
            instances.push({
              x0: cx + hw * 0.78,
              y0: midLy,
              x1: rx0,
              y1: baseLy,
              r: cr,
              g: cg,
              b: cb,
              a: crownA * 0.98,
              halfWidth: crownW,
              kind: 0,
            });

            if (visualStyle === 'technical_centerline') {
              instances.push(
                { x0: lx0, y0: baseLy, x1: cx - hw * 0.78, y1: midLy, r: axisR, g: axisG, b: axisB, a: 0.92, halfWidth: 0.55, kind: 1 },
                { x0: cx - hw * 0.78, y0: midLy, x1: cx - hw * 0.32, y1: topLy, r: axisR, g: axisG, b: axisB, a: 0.92, halfWidth: 0.55, kind: 1 },
                { x0: cx - hw * 0.32, y0: topLy, x1: cx + hw * 0.32, y1: topLy, r: axisR, g: axisG, b: axisB, a: 0.92, halfWidth: 0.55, kind: 1 },
                { x0: cx + hw * 0.32, y0: topLy, x1: cx + hw * 0.78, y1: midLy, r: axisR, g: axisG, b: axisB, a: 0.92, halfWidth: 0.55, kind: 1 },
                { x0: cx + hw * 0.78, y0: midLy, x1: rx0, y1: baseLy, r: axisR, g: axisG, b: axisB, a: 0.92, halfWidth: 0.55, kind: 1 }
              );
            }
          };

          const effectiveNeedlePx = needlePitch * Math.max(1, params.displayZoom ?? 1);
          if (!isSkip && (effectiveNeedlePx >= 8 || needlePitch >= 5.5) && visualStyle !== 'xray_wireframe') {
            if (topo.hasFrontOverlap) {
              const fPx = padX + (n + topo.frontCenterStep) * needlePitch;
              const fPy = topo.hasBackOverlap ? py - coursePitch * 0.1 : py;
              push2DCrown(
                fPx,
                fPy,
                topo.isFrontClosed,
                topo.widthScale,
                barMode === 'pillar' ? 1.12 : 1.0,
                1.0
              );

              // Terry / Pile protruding taller surface loop arch
              if (topo.pileAmplitude > 0) {
                push2DCrown(
                  fPx,
                  fPy - loopH * 0.28,
                  true,
                  1.14,
                  1.35 + topo.pileAmplitude * 0.12,
                  0.88
                );
              }
            }

            if (topo.hasBackOverlap) {
              const bPx = padX + (n + topo.backCenterStep) * needlePitch;
              const bPy = topo.hasFrontOverlap ? py + coursePitch * 0.16 : py;
              push2DCrown(
                bPx,
                bPy,
                topo.isBackClosed,
                topo.widthScale * 0.92,
                0.92,
                topo.hasFrontOverlap ? 0.68 : 0.95
              );
            }
          }

          const shouldDrawNode =
            showNeedleDots ||
            visualStyle === 'xray_wireframe' ||
            visualStyle === 'loop_topology';
          if (shouldDrawNode) {
            const nodeRadius =
              visualStyle === 'xray_wireframe'
                ? Math.max(2.0, Math.min(3.8, yarnRadius * 0.95))
                : Math.max(1.5, Math.min(3.4, yarnRadius * 0.88));
            let nr = isEdited ? Math.min(1, r + 0.12) : r;
            let ng = isEdited ? Math.min(1, g + 0.12) : g;
            let nb = isEdited ? Math.min(1, b + 0.12) : b;
            let na = isSkip ? 0.35 : a;

            if (visualStyle === 'loop_topology') {
              if (isSkip) {
                nr = 0.96; ng = 0.62; nb = 0.04; na = 0.95;
              } else if (isClosed) {
                nr = 0.2; ng = 0.83; nb = 0.6; na = 0.95;
              } else {
                nr = 0.56; ng = 0.85; nb = 0.98; na = 0.85;
              }
            } else if (visualStyle === 'inlay_focus') {
              na = isSkip ? 0.96 : 0.25;
            } else if (visualStyle === 'technical_centerline') {
              na = 0.42;
            }

            instances.push({
              x0: px,
              y0: py,
              x1: px,
              y1: py,
              r: nr,
              g: ng,
              b: nb,
              a: na,
              halfWidth: nodeRadius,
              kind: 2,
            });
          }
        }
      }
    }
  }

  // 5. Crisp glowing horizontal active-course scanline when course playback is active
  if (hasRevealClip && Number.isFinite(clipMaxY)) {
    const leftScanX = Math.max(6, padX - 18);
    const rightScanX = padX + (totalNeedles - 1) * needlePitch + 18;
    // Soft luminous glow band
    instances.push({
      x0: leftScanX,
      y0: clipMaxY - 4,
      x1: rightScanX,
      y1: clipMaxY - 4,
      r: 0.22,
      g: 0.74,
      b: 0.97,
      a: 0.22,
      halfWidth: 7.5,
      kind: 1,
    });
    // Crisp core scan line
    instances.push({
      x0: leftScanX,
      y0: clipMaxY,
      x1: rightScanX,
      y1: clipMaxY,
      r: 0.35,
      g: 0.85,
      b: 1.0,
      a: 0.95,
      halfWidth: 1.35,
      kind: 1,
    });
  }

  const instanceCount = instances.length;
  const floatsPerInstance = 12;
  const data = new Float32Array(Math.max(1, instanceCount) * floatsPerInstance);

  for (let i = 0; i < instanceCount; i++) {
    const seg = instances[i];
    const off = i * floatsPerInstance;
    data[off] = seg.x0;
    data[off + 1] = seg.y0;
    data[off + 2] = seg.x1;
    data[off + 3] = seg.y1;
    data[off + 4] = seg.r;
    data[off + 5] = seg.g;
    data[off + 6] = seg.b;
    data[off + 7] = seg.a;
    data[off + 8] = seg.halfWidth;
    data[off + 9] = seg.kind;
    data[off + 10] = 0;
    data[off + 11] = 0;
  }

  return { data, instanceCount };
}

const GLSL_VERTEX_SHADER = `#version 300 es
precision highp float;

uniform vec2 u_resolution;

layout(location = 0) in vec4 a_p0p1;
layout(location = 1) in vec4 a_color;
layout(location = 2) in vec4 a_meta;

out vec4 v_color;
out vec2 v_localUv;
out float v_kind;

void main() {
  int vid = gl_VertexID;
  vec2 p0 = a_p0p1.xy;
  vec2 p1 = a_p0p1.zw;
  float halfW = max(0.32, a_meta.x);
  float kind = a_meta.y;

  vec2 delta = p1 - p0;
  float rawLen = length(delta);
  vec2 dir = rawLen > 0.0001 ? (delta / rawLen) : vec2(1.0, 0.0);
  vec2 normal = vec2(-dir.y, dir.x);

  float along = 0.0;
  float side = 0.0;
  if (vid == 0) { along = 0.0; side = -1.0; }
  else if (vid == 1) { along = 1.0; side = -1.0; }
  else if (vid == 2) { along = 0.0; side = 1.0; }
  else if (vid == 3) { along = 0.0; side = 1.0; }
  else if (vid == 4) { along = 1.0; side = -1.0; }
  else { along = 1.0; side = 1.0; }

  vec2 worldPos;
  vec2 uv;
  if (kind > 1.5) {
    float uDot = along * 2.0 - 1.0;
    float vDot = side;
    worldPos = p0 + vec2(uDot * halfW, vDot * halfW);
    uv = vec2(uDot, vDot);
  } else {
    float capExt = kind > 0.5 ? 0.0 : (halfW * 0.55);
    worldPos = mix(p0 - dir * capExt, p1 + dir * capExt, along) + normal * (side * halfW);
    uv = vec2(along * 2.0 - 1.0, side);
  }

  float ndcX = (worldPos.x / u_resolution.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (worldPos.y / u_resolution.y) * 2.0;

  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
  v_color = a_color;
  v_localUv = uv;
  v_kind = kind;
}
`;

const GLSL_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec4 v_color;
in vec2 v_localUv;
in float v_kind;

out vec4 outColor;

void main() {
  if (v_kind > 1.5) {
    float r = length(v_localUv);
    float aa = 1.0 - smoothstep(0.76, 1.0, r);
    if (aa <= 0.001) discard;
    float rim = smoothstep(0.55, 0.9, r) * 0.22;
    vec3 rgb = clamp(v_color.rgb + vec3(rim), 0.0, 1.0);
    outColor = vec4(rgb, v_color.a * aa);
    return;
  }

  float d = abs(v_localUv.y);
  float aa = 1.0 - smoothstep(0.84, 1.0, d);
  if (aa <= 0.001) discard;

  if (v_kind > 0.5) {
    outColor = vec4(v_color.rgb, v_color.a * aa);
    return;
  }

  float core = max(0.0, 1.0 - d * d);
  float shade = 0.86 + core * 0.28;
  float spec = pow(core, 4.5) * 0.16;
  vec3 baseRgb = clamp(v_color.rgb * shade + vec3(spec), 0.0, 1.0);
  float contour = smoothstep(0.58, 0.84, d);
  vec3 outlineRgb = v_color.rgb * 0.18;
  vec3 rgb = mix(baseRgb, outlineRgb, contour * 0.72);
  outColor = vec4(rgb, v_color.a * aa);
}
`;

export class WebGl2DFilamentRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private instanceBuffer: WebGLBuffer | null = null;
  private resolutionLoc: WebGLUniformLocation | null = null;
  private ready = false;
  private destroyed = false;
  private lastError: string | null = null;
  private maxTexDim = 4096;

  getLastError(): string | null {
    return this.lastError;
  }

  init(canvas: HTMLCanvasElement): boolean {
    if (this.destroyed) return false;
    this.lastError = null;
    try {
      const gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      if (!gl) {
        this.lastError = 'WebGL2 bağlamı oluşturulamadı';
        return false;
      }

      const compile = (type: number, src: string): WebGLShader | null => {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          this.lastError = gl.getShaderInfoLog(shader) || 'WebGL2 shader derleme hatası';
          gl.deleteShader(shader);
          return null;
        }
        return shader;
      };

      const vs = compile(gl.VERTEX_SHADER, GLSL_VERTEX_SHADER);
      const fs = compile(gl.FRAGMENT_SHADER, GLSL_FRAGMENT_SHADER);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        return false;
      }

      const program = gl.createProgram();
      if (!program) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return false;
      }
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        this.lastError = gl.getProgramInfoLog(program) || 'WebGL2 program bağlantı hatası';
        gl.deleteProgram(program);
        return false;
      }

      const vao = gl.createVertexArray();
      const instanceBuffer = gl.createBuffer();
      if (!vao || !instanceBuffer) {
        gl.deleteProgram(program);
        return false;
      }

      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);

      const stride = 48; // 12 floats * 4 bytes
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, 0);
      gl.vertexAttribDivisor(0, 1);

      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 16);
      gl.vertexAttribDivisor(1, 1);

      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 32);
      gl.vertexAttribDivisor(2, 1);

      gl.bindVertexArray(null);

      this.gl = gl;
      this.canvas = canvas;
      this.program = program;
      this.vao = vao;
      this.instanceBuffer = instanceBuffer;
      this.resolutionLoc = gl.getUniformLocation(program, 'u_resolution');
      this.maxTexDim = Math.min(8192, Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || 4096);
      this.ready = true;
      return true;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'WebGL2 başlatma hatası';
      this.ready = false;
      return false;
    }
  }

  isReady(): boolean {
    return this.ready && !this.destroyed && Boolean(this.gl) && !this.gl?.isContextLost();
  }

  render(params: WebGpu2DDrawParams): WebGpu2DRenderResult {
    if (!this.isReady() || !this.gl || !this.canvas || !this.program || !this.vao || !this.instanceBuffer) {
      return { rendered: false, segmentCount: 0, drawMs: 0, error: this.lastError || 'WebGL2 hazır değil' };
    }

    const t0 = performance.now();
    const { canvasWidth, canvasHeight, paperTheme } = params;
    if (canvasWidth <= 0 || canvasHeight <= 0) {
      return { rendered: false, segmentCount: 0, drawMs: 0, error: 'Geçersiz tuval boyutu' };
    }

    try {
      const gl = this.gl;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const zoomBoost = Math.max(1, Math.min(4.0, params.displayZoom ?? 1));
      const rawW = Math.max(1, Math.round(canvasWidth * dpr * zoomBoost));
      const rawH = Math.max(1, Math.round(canvasHeight * dpr * zoomBoost));
      const downScale = Math.min(1, this.maxTexDim / rawW, this.maxTexDim / rawH);
      const texW = Math.max(1, Math.floor(rawW * downScale));
      const texH = Math.max(1, Math.floor(rawH * downScale));

      if (this.canvas.width !== texW || this.canvas.height !== texH) {
        this.canvas.width = texW;
        this.canvas.height = texH;
      }

      const { data, instanceCount } = buildGpu2DInstanceArray(params);
      const isWhite = paperTheme === 'white';

      gl.viewport(0, 0, texW, texH);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const themeRgb = hexToNormalizedRgb(
        getActiveCanvasColorHex(isWhite ? '#F5F5F5' : '#222831')
      );
      gl.clearColor(themeRgb.r, themeRgb.g, themeRgb.b, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (instanceCount > 0) {
        gl.useProgram(this.program);
        gl.uniform2f(this.resolutionLoc, canvasWidth, canvasHeight);
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, instanceCount);
        gl.bindVertexArray(null);
      }

      this.lastError = null;
      return {
        rendered: true,
        segmentCount: instanceCount,
        drawMs: Math.round((performance.now() - t0) * 10) / 10,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebGL2 çizim hatası';
      this.lastError = msg;
      return { rendered: false, segmentCount: 0, drawMs: 0, error: msg };
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.ready = false;
    try {
      if (this.gl) {
        if (this.instanceBuffer) this.gl.deleteBuffer(this.instanceBuffer);
        if (this.vao) this.gl.deleteVertexArray(this.vao);
        if (this.program) this.gl.deleteProgram(this.program);
      }
    } catch {
      // Ignore cleanup errors
    }
    this.gl = null;
    this.canvas = null;
    this.program = null;
    this.vao = null;
    this.instanceBuffer = null;
    this.resolutionLoc = null;
  }
}

export async function probeGpu2DSupport(forceRefresh = false): Promise<WebGpuSupportInfo> {
  const wg = await probeWebGpuSupport(forceRefresh);
  if (wg.supported) {
    return {
      ...wg,
      backend: 'webgpu',
    };
  }

  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      if (gl) {
        let adapterName = 'WebGL2 GPU';
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) {
          const raw = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
          if (typeof raw === 'string' && raw.trim()) adapterName = raw.trim();
        }
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return {
          supported: true,
          backend: 'webgl2',
          adapterName,
          isFallbackAdapter: /SwiftShader|llvmpipe|softpipe|Software/i.test(adapterName),
        };
      }
    } catch {
      // Ignore probe error
    }
  }

  return {
    supported: false,
    backend: 'none',
    adapterName: 'Desteklenmiyor',
    reason: wg.reason || 'GPU bağlamı bulunamadı',
  };
}

export class UnifiedGpu2DRenderer {
  private webgpu: WebGpu2DRenderer | null = null;
  private webgl2: WebGl2DFilamentRenderer | null = null;
  private activeBackend: Gpu2DBackendType = 'none';
  private lastError: string | null = null;

  getBackend(): Gpu2DBackendType {
    return this.activeBackend;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  async init(
    canvas: HTMLCanvasElement,
    preferredBackend: Gpu2DBackendType = 'webgpu'
  ): Promise<{ ok: boolean; backend: Gpu2DBackendType }> {
    this.destroy();

    if (preferredBackend === 'webgpu') {
      const wg = new WebGpu2DRenderer();
      const ok = await wg.init(canvas);
      if (ok) {
        this.webgpu = wg;
        this.activeBackend = 'webgpu';
        this.lastError = null;
        return { ok: true, backend: 'webgpu' };
      }
      this.lastError = wg.getLastError();
      wg.destroy();
    }

    // Automatic GPU Tier 2: WebGL2 instanced shader on the same canvas
    const gl2 = new WebGl2DFilamentRenderer();
    if (gl2.init(canvas)) {
      this.webgl2 = gl2;
      this.activeBackend = 'webgl2';
      this.lastError = null;
      return { ok: true, backend: 'webgl2' };
    }
    this.lastError = gl2.getLastError() || this.lastError;
    gl2.destroy();
    this.activeBackend = 'none';
    return { ok: false, backend: 'none' };
  }

  isReady(): boolean {
    if (this.activeBackend === 'webgpu') return Boolean(this.webgpu?.isReady());
    if (this.activeBackend === 'webgl2') return Boolean(this.webgl2?.isReady());
    return false;
  }

  render(params: WebGpu2DDrawParams): WebGpu2DRenderResult {
    if (this.activeBackend === 'webgpu' && this.webgpu) {
      return this.webgpu.render(params);
    }
    if (this.activeBackend === 'webgl2' && this.webgl2) {
      return this.webgl2.render(params);
    }
    return { rendered: false, segmentCount: 0, drawMs: 0, error: this.lastError || 'GPU motoru hazır değil' };
  }

  destroy(): void {
    this.webgpu?.destroy();
    this.webgl2?.destroy();
    this.webgpu = null;
    this.webgl2 = null;
    this.activeBackend = 'none';
  }
}

