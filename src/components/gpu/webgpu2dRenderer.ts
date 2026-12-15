import { CanvasBackdropStyle, GuideBarConfig, GuideBarId, PatternData } from '../../types';
import { getActiveCanvasColorHex, hexToNormalizedRgb } from '../../utils/themePalettes';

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
  let aa = 1.0 - smoothstep(0.74, 1.0, d);
  if (aa <= 0.001) {
    discard;
  }

  if (in.kind > 0.5) {
    // Flat guide / shadow / grid segment
    return vec4<f32>(in.color.rgb, in.color.a * aa);
  }

  // Cylindrical specular yarn shading across filament width
  let core = max(0.0, 1.0 - d * d);
  let shade = 0.84 + core * 0.28;
  let spec = pow(core, 4.0) * 0.14;
  let rgb = clamp(in.color.rgb * shade + vec3<f32>(spec), vec3<f32>(0.0), vec3<f32>(1.0));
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
    const {
      pattern,
      guideBars,
      barsToDisplay,
      editingGbId,
      needleCols,
      repeatX,
      repeatY,
      canvasWidth,
      canvasHeight,
      padX,
      startY,
      needlePitch,
      coursePitch,
      showNeedleDots,
      showPoreMesh,
      paperTheme,
    } = params;

    if (canvasWidth <= 0 || canvasHeight <= 0) {
      return { rendered: false, segmentCount: 0, drawMs: 0, error: 'Geçersiz tuval boyutu' };
    }

    // Fit physical backing buffer inside GPU maxTextureDimension2D without ever failing on large 4x repeats!
    const maxTexDim = Math.min(8192, this.device.limits?.maxTextureDimension2D || 4096);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const rawW = Math.max(1, Math.round(canvasWidth * dpr));
    const rawH = Math.max(1, Math.round(canvasHeight * dpr));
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

      const rows = pattern.rows || [];
      const totalNeedles = needleCols * repeatX;
      const totalCourses = rows.length * repeatY;
      const instances: GpuSegmentInstance[] = [];
      const isWhite = paperTheme === 'white';
      const backdropStyle = params.canvasBackdropStyle || 'dots_grid';
      const stepInterval = params.canvasStepInterval || 1;

      // 1. Theme-synced CAD backdrop (dots, millimeter grid, columns, or solid)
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

      // 2. Pore mesh indicators on empty stitch cells (matching Canvas 2D's showPoreMesh)
      if (showPoreMesh && totalNeedles * totalCourses <= 32000) {
        const yarnPresent = new Uint8Array(totalCourses * totalNeedles);
        for (const gbId of barsToDisplay) {
          const gb = guideBars[gbId];
          if (!gb) continue;
          const tArr = gb.threadingArray;
          for (let rep = 0; rep < repeatY; rep++) {
            for (let rIdx = 0; rIdx < rows.length; rIdx++) {
              const c = rep * rows.length + rIdx;
              const shift = rows[rIdx][gbId] || 0;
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
            // Diamond outline + subtle center cross for open pore visibility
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

      // 4. Warp-knitting yarns & sculpted loop nodes per guide bar (back-to-front by zIndex, editing bar on top)
      const sortedBars = [...barsToDisplay].sort((a, b) => {
        if (editingGbId && a === editingGbId) return 1;
        if (editingGbId && b === editingGbId) return -1;
        const zA = guideBars[a]?.zIndex ?? (parseInt(a.replace('GB', ''), 10) || 1);
        const zB = guideBars[b]?.zIndex ?? (parseInt(b.replace('GB', ''), 10) || 1);
        return zA - zB;
      });

      const loopHalfW = Math.min(needlePitch * 0.27, 5.4);
      const loopH = Math.min(coursePitch * 0.32, 6.4);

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

        for (let n = 0; n < totalNeedles; n++) {
          const baseN = n % needleCols;
          const isThreaded =
            gb.threadingArray && typeof gb.threadingArray[baseN] === 'boolean'
              ? gb.threadingArray[baseN]
              : baseN % 2 === 0;
          if (!isThreaded) continue;

          for (let rep = 0; rep < repeatY; rep++) {
            for (let rIdx = 0; rIdx < rows.length; rIdx++) {
              const row = rows[rIdx];
              const c = rep * rows.length + rIdx;
              const shift = typeof row[gbId] === 'number' ? row[gbId] : 0;
              const targetNeedle = n + shift;
              if (targetNeedle < 0 || targetNeedle >= totalNeedles) continue;

              const px = padX + targetNeedle * needlePitch;
              const py = startY + c * coursePitch + coursePitch * 0.5;
              const isSkip = Boolean(row.skips?.[gbId]);

              // Connect from previous course
              if (c > 0) {
                const prevRow = rIdx === 0 ? rows[rows.length - 1] : rows[rIdx - 1];
                const prevShift = typeof prevRow[gbId] === 'number' ? prevRow[gbId] : 0;
                const prevNeedle = n + prevShift;
                if (prevNeedle >= 0 && prevNeedle < totalNeedles) {
                  const prevX = padX + prevNeedle * needlePitch;
                  const prevY = startY + (c - 1) * coursePitch + coursePitch * 0.5;

                  const segHalfW = isSkip ? Math.max(0.5, halfW * 0.56) : halfW;
                  const segAlpha = isSkip ? 0.36 : a;

                  // Subtle drop shadow for crisp layered yarn separation
                  if (!isSkip && !isWhite) {
                    instances.push({
                      x0: prevX + 1.1,
                      y0: prevY + 1.2,
                      x1: px + 1.1,
                      y1: py + 1.2,
                      r: 0.02,
                      g: 0.03,
                      b: 0.06,
                      a: 0.42 * barOpacity,
                      halfWidth: segHalfW * 1.12,
                      kind: 1,
                    });
                  }

                  if (isSkip) {
                    pushDashedLine(instances, prevX, prevY, px, py, r, g, b, segAlpha, segHalfW, 5, 4, 0);
                  } else if (lineStyle === 'dashed') {
                    pushDashedLine(instances, prevX, prevY, px, py, r, g, b, segAlpha, segHalfW, 10, 7, 0);
                  } else if (lineStyle === 'long-dash') {
                    pushDashedLine(instances, prevX, prevY, px, py, r, g, b, segAlpha, segHalfW, 18, 9, 0);
                  } else if (lineStyle === 'dotted') {
                    pushDashedLine(instances, prevX, prevY, px, py, r, g, b, segAlpha, segHalfW, 3, 7, 0);
                  } else {
                    instances.push({
                      x0: prevX,
                      y0: prevY,
                      x1: px,
                      y1: py,
                      r,
                      g,
                      b,
                      a: segAlpha,
                      halfWidth: segHalfW,
                      kind: 0,
                    });
                  }
                }
              }

              // Sculpted omega stitch crown on knitted stitches
              if (!isSkip && needlePitch >= 12) {
                const lx0 = px - loopHalfW;
                const rx0 = px + loopHalfW;
                const baseLy = py + loopH * 0.35;
                const midLy = py - loopH * 0.45;
                const topLy = py - loopH * 0.85;
                const crownW = Math.max(0.55, halfW * 0.68);
                instances.push(
                  { x0: lx0, y0: baseLy, x1: px - loopHalfW * 0.75, y1: midLy, r, g, b, a: a * 0.95, halfWidth: crownW, kind: 0 },
                  { x0: px - loopHalfW * 0.75, y0: midLy, x1: px - loopHalfW * 0.3, y1: topLy, r, g, b, a, halfWidth: crownW, kind: 0 },
                  { x0: px - loopHalfW * 0.3, y0: topLy, x1: px + loopHalfW * 0.3, y1: topLy, r, g, b, a, halfWidth: crownW * 1.05, kind: 0 },
                  { x0: px + loopHalfW * 0.3, y0: topLy, x1: px + loopHalfW * 0.75, y1: midLy, r, g, b, a, halfWidth: crownW, kind: 0 },
                  { x0: px + loopHalfW * 0.75, y0: midLy, x1: rx0, y1: baseLy, r, g, b, a: a * 0.95, halfWidth: crownW, kind: 0 }
                );
              }

              // Active stitch circular needle node dot (when showNeedleDots is enabled)
              if (showNeedleDots) {
                const nodeRadius = Math.max(1.5, Math.min(3.4, yarnRadius * 0.88));
                instances.push({
                  x0: px,
                  y0: py,
                  x1: px,
                  y1: py,
                  r: isEdited ? Math.min(1, r + 0.12) : r,
                  g: isEdited ? Math.min(1, g + 0.12) : g,
                  b: isEdited ? Math.min(1, b + 0.12) : b,
                  a: isSkip ? 0.35 : a,
                  halfWidth: nodeRadius,
                  kind: 2,
                });
              }
            }
          }
        }
      }

      const instanceCount = instances.length;
      const floatsPerInstance = 12; // p0(2), p1(2), color(4), meta(4)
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

  const rows = pattern.rows || [];
  const totalNeedles = needleCols * repeatX;
  const totalCourses = rows.length * repeatY;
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
  if (showPoreMesh && totalNeedles * totalCourses <= 32000) {
    const yarnPresent = new Uint8Array(totalCourses * totalNeedles);
    for (const gbId of barsToDisplay) {
      const gb = guideBars[gbId];
      if (!gb) continue;
      const tArr = gb.threadingArray;
      for (let rep = 0; rep < repeatY; rep++) {
        for (let rIdx = 0; rIdx < rows.length; rIdx++) {
          const c = rep * rows.length + rIdx;
          const shift = rows[rIdx][gbId] || 0;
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

    for (let n = 0; n < totalNeedles; n++) {
      const baseN = n % needleCols;
      const isThreaded =
        gb.threadingArray && typeof gb.threadingArray[baseN] === 'boolean'
          ? gb.threadingArray[baseN]
          : baseN % 2 === 0;
      if (!isThreaded) continue;

      for (let rep = 0; rep < repeatY; rep++) {
        for (let rIdx = 0; rIdx < rows.length; rIdx++) {
          const row = rows[rIdx];
          const c = rep * rows.length + rIdx;
          const shift = typeof row[gbId] === 'number' ? row[gbId] : 0;
          const targetNeedle = n + shift;
          if (targetNeedle < 0 || targetNeedle >= totalNeedles) continue;

          const px = padX + targetNeedle * needlePitch;
          const py = startY + c * coursePitch + coursePitch * 0.5;
          const isSkip = Boolean(row.skips?.[gbId]);

          if (c > 0) {
            const prevRow = rIdx === 0 ? rows[rows.length - 1] : rows[rIdx - 1];
            const prevShift = typeof prevRow[gbId] === 'number' ? prevRow[gbId] : 0;
            const prevNeedle = n + prevShift;
            if (prevNeedle >= 0 && prevNeedle < totalNeedles) {
              const prevX = padX + prevNeedle * needlePitch;
              const prevY = startY + (c - 1) * coursePitch + coursePitch * 0.5;
              const segHalfW = isSkip ? Math.max(0.5, halfW * 0.56) : halfW;
              const segAlpha = isSkip ? 0.36 : a;

              if (!isSkip && !isWhite) {
                instances.push({
                  x0: prevX + 1.1,
                  y0: prevY + 1.2,
                  x1: px + 1.1,
                  y1: py + 1.2,
                  r: 0.02,
                  g: 0.03,
                  b: 0.06,
                  a: 0.42 * barOpacity,
                  halfWidth: segHalfW * 1.12,
                  kind: 1,
                });
              }

              if (isSkip) {
                pushDashedLine(instances, prevX, prevY, px, py, r, g, b, segAlpha, segHalfW, 5, 4, 0);
              } else if (lineStyle === 'dashed') {
                pushDashedLine(instances, prevX, prevY, px, py, r, g, b, segAlpha, segHalfW, 10, 7, 0);
              } else if (lineStyle === 'long-dash') {
                pushDashedLine(instances, prevX, prevY, px, py, r, g, b, segAlpha, segHalfW, 18, 9, 0);
              } else if (lineStyle === 'dotted') {
                pushDashedLine(instances, prevX, prevY, px, py, r, g, b, segAlpha, segHalfW, 3, 7, 0);
              } else {
                instances.push({
                  x0: prevX,
                  y0: prevY,
                  x1: px,
                  y1: py,
                  r,
                  g,
                  b,
                  a: segAlpha,
                  halfWidth: segHalfW,
                  kind: 0,
                });
              }
            }
          }

          if (!isSkip && needlePitch >= 12) {
            const lx0 = px - loopHalfW;
            const rx0 = px + loopHalfW;
            const baseLy = py + loopH * 0.35;
            const midLy = py - loopH * 0.45;
            const topLy = py - loopH * 0.85;
            const crownW = Math.max(0.55, halfW * 0.68);
            instances.push(
              { x0: lx0, y0: baseLy, x1: px - loopHalfW * 0.75, y1: midLy, r, g, b, a: a * 0.95, halfWidth: crownW, kind: 0 },
              { x0: px - loopHalfW * 0.75, y0: midLy, x1: px - loopHalfW * 0.3, y1: topLy, r, g, b, a, halfWidth: crownW, kind: 0 },
              { x0: px - loopHalfW * 0.3, y0: topLy, x1: px + loopHalfW * 0.3, y1: topLy, r, g, b, a, halfWidth: crownW * 1.05, kind: 0 },
              { x0: px + loopHalfW * 0.3, y0: topLy, x1: px + loopHalfW * 0.75, y1: midLy, r, g, b, a, halfWidth: crownW, kind: 0 },
              { x0: px + loopHalfW * 0.75, y0: midLy, x1: rx0, y1: baseLy, r, g, b, a: a * 0.95, halfWidth: crownW, kind: 0 }
            );
          }

          if (showNeedleDots) {
            const nodeRadius = Math.max(1.5, Math.min(3.4, yarnRadius * 0.88));
            instances.push({
              x0: px,
              y0: py,
              x1: px,
              y1: py,
              r: isEdited ? Math.min(1, r + 0.12) : r,
              g: isEdited ? Math.min(1, g + 0.12) : g,
              b: isEdited ? Math.min(1, b + 0.12) : b,
              a: isSkip ? 0.35 : a,
              halfWidth: nodeRadius,
              kind: 2,
            });
          }
        }
      }
    }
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
  float aa = 1.0 - smoothstep(0.74, 1.0, d);
  if (aa <= 0.001) discard;

  if (v_kind > 0.5) {
    outColor = vec4(v_color.rgb, v_color.a * aa);
    return;
  }

  float core = max(0.0, 1.0 - d * d);
  float shade = 0.84 + core * 0.28;
  float spec = pow(core, 4.0) * 0.14;
  vec3 rgb = clamp(v_color.rgb * shade + vec3(spec), 0.0, 1.0);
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
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rawW = Math.max(1, Math.round(canvasWidth * dpr));
      const rawH = Math.max(1, Math.round(canvasHeight * dpr));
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

