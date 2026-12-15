import { GuideBarConfig, GuideBarId, PatternData } from '../../types';

export interface WebGpuSupportInfo {
  supported: boolean;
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
  let halfW = max(0.65, in.meta.x);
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

      // 1. Vertical needle guide lines (matching Canvas 2D visual hierarchy)
      const guideLineColor = isWhite ? [0.76, 0.82, 0.89, 0.45] : [1.0, 1.0, 1.0, 0.08];
      const topY = startY + 2;
      const botY = startY + totalCourses * coursePitch + 10;
      const colStep = totalNeedles > 220 ? 2 : 1;
      for (let n = 0; n < totalNeedles; n += colStep) {
        const x = padX + n * needlePitch;
        instances.push({
          x0: x,
          y0: topY,
          x1: x,
          y1: botY,
          r: guideLineColor[0],
          g: guideLineColor[1],
          b: guideLineColor[2],
          a: guideLineColor[3],
          halfWidth: 0.65,
          kind: 1,
        });
      }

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

      // 3. Background needle dots across the grid
      if (showNeedleDots && totalNeedles * totalCourses <= 26000) {
        const dotColor = isWhite ? [0.48, 0.55, 0.66, 0.4] : [0.58, 0.64, 0.72, 0.24];
        for (let c = 0; c < totalCourses; c++) {
          const cy = startY + c * coursePitch + coursePitch * 0.5;
          for (let n = 0; n < totalNeedles; n++) {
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

      for (const gbId of sortedBars) {
        const gb = guideBars[gbId];
        if (!gb) continue;
        const isEdited = editingGbId === gbId;
        const barOpacity = Math.max(0.15, Math.min(1.0, gb.opacity ?? 1.0));
        const yarnRadius = Math.max(2.5, Math.min(6.0, (gb.dtex || 150) / 40 + (isEdited ? 1.8 : 1.0)));
        const halfW = yarnRadius * 1.05;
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

                  const segHalfW = isSkip ? Math.max(1.2, halfW * 0.58) : halfW;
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
                const crownW = Math.max(1.25, halfW * 0.72);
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
                const nodeRadius = Math.max(3.1, yarnRadius * 0.85);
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
      const clearColor = isWhite
        ? { r: 0.96, g: 0.97, b: 0.99, a: 1.0 }
        : { r: 0.031, g: 0.047, b: 0.098, a: 1.0 };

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
