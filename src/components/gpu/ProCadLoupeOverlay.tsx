import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

interface ProCadLoupeOverlayProps {
  enabled: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  getSourceCanvases: () => HTMLCanvasElement[];
  zoomFactor?: number;
  modeLabel?: string;
  coordResolver?: (clientX: number, clientY: number) => string | null;
  onClose?: () => void;
}

const LOUPE_SIZE_PX = 196;

/**
 * Circular 4x ProCAD-style Optical Loupe pinned in the bottom-right corner of the simulation viewport.
 * Samples whichever active canvas layer(s) are directly under the user's pointer across Kumaş 2D,
 * Vektör 2D, 3D Kumaş, and 3D Tarak without interfering with orbit/pan/scroll or the bottom playback bar.
 */
export const ProCadLoupeOverlay: React.FC<ProCadLoupeOverlayProps> = ({
  enabled,
  containerRef,
  getSourceCanvases,
  zoomFactor = 4,
  modeLabel,
  coordResolver,
  onClose,
}) => {
  const lensCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const getSourcesRef = useRef(getSourceCanvases);
  getSourcesRef.current = getSourceCanvases;
  const coordResolverRef = useRef(coordResolver);
  coordResolverRef.current = coordResolver;

  const [hasSignal, setHasSignal] = useState(false);
  const [coordText, setCoordText] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      pointerPosRef.current = null;
      setHasSignal(false);
      setCoordText(null);
      return;
    }

    const host = containerRef.current;
    if (!host) return;

    let rafId = 0;

    const paintLens = (clientX: number, clientY: number) => {
      const lens = lensCanvasRef.current;
      if (!lens) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetPx = Math.round(LOUPE_SIZE_PX * dpr);
      if (lens.width !== targetPx || lens.height !== targetPx) {
        lens.width = targetPx;
        lens.height = targetPx;
      }

      const ctx = lens.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, LOUPE_SIZE_PX, LOUPE_SIZE_PX);

      // Clip to circular optical lens
      const r = LOUPE_SIZE_PX / 2;
      ctx.beginPath();
      ctx.arc(r, r, r - 1, 0, Math.PI * 2);
      ctx.clip();

      // Neutral dark CAD optical backing
      ctx.fillStyle = '#0f141e';
      ctx.fillRect(0, 0, LOUPE_SIZE_PX, LOUPE_SIZE_PX);

      const sources = getSourcesRef.current().filter(
        (c) => c && c.width > 0 && c.height > 0
      );

      let drewAny = false;
      const sampleCssW = LOUPE_SIZE_PX / Math.max(1.5, zoomFactor);
      const sampleCssH = LOUPE_SIZE_PX / Math.max(1.5, zoomFactor);

      for (const src of sources) {
        const rect = src.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;

        const relX = clientX - rect.left;
        const relY = clientY - rect.top;
        if (relX < -sampleCssW || relY < -sampleCssH || relX > rect.width + sampleCssW || relY > rect.height + sampleCssH) {
          continue;
        }

        const scaleX = src.width / rect.width;
        const scaleY = src.height / rect.height;

        const sx = (relX - sampleCssW * 0.5) * scaleX;
        const sy = (relY - sampleCssH * 0.5) * scaleY;
        const sw = sampleCssW * scaleX;
        const sh = sampleCssH * scaleY;

        try {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(src, sx, sy, sw, sh, 0, 0, LOUPE_SIZE_PX, LOUPE_SIZE_PX);
          drewAny = true;
        } catch {
          // Ignore tainted/unready canvas frame
        }
      }

      if (!drewAny) {
        ctx.fillStyle = '#64748b';
        ctx.font = '600 11px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('İmleci kumaş üzerine', r, r - 6);
        ctx.fillText('getirin (4x İnceleme)', r, r + 10);
      }

      // Precision ProCAD optical reticle (crosshair + concentric measurement ring)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      // Horizontal crosshair with center gap
      ctx.moveTo(10, r);
      ctx.lineTo(r - 12, r);
      ctx.moveTo(r + 12, r);
      ctx.lineTo(LOUPE_SIZE_PX - 10, r);
      // Vertical crosshair with center gap
      ctx.moveTo(r, 10);
      ctx.lineTo(r, r - 12);
      ctx.moveTo(r, r + 12);
      ctx.lineTo(r, LOUPE_SIZE_PX - 10);
      ctx.stroke();

      // Fine inner target ring
      ctx.strokeStyle = 'rgba(224, 251, 252, 0.72)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(r, r, 10, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle outer graduated ring
      ctx.strokeStyle = 'rgba(152, 193, 217, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(r, r, r - 12, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle inner vignette shadow for optical depth
      const vig = ctx.createRadialGradient(r, r, r * 0.68, r, r, r);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, LOUPE_SIZE_PX, LOUPE_SIZE_PX);

      ctx.restore();
      setHasSignal(drewAny);
    };

    const schedulePaint = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const pos = pointerPosRef.current;
        if (!pos) return;
        paintLens(pos.x, pos.y);
      });
    };

    // Draw initial standby frame centered on container
    const initRect = host.getBoundingClientRect();
    pointerPosRef.current = {
      x: initRect.left + initRect.width * 0.5,
      y: initRect.top + initRect.height * 0.5,
    };
    schedulePaint();

    const onPointerMove = (e: PointerEvent) => {
      pointerPosRef.current = { x: e.clientX, y: e.clientY };
      if (coordResolverRef.current) {
        setCoordText(coordResolverRef.current(e.clientX, e.clientY));
      } else {
        setCoordText(null);
      }
      schedulePaint();
    };

    const onWheel = () => {
      if (pointerPosRef.current) schedulePaint();
    };

    host.addEventListener('pointermove', onPointerMove, { passive: true });
    host.addEventListener('wheel', onWheel, { passive: true });

    // Periodic gentle refresh for animated 3D / course playback frames while cursor is stationary
    const intervalId = window.setInterval(() => {
      if (pointerPosRef.current) schedulePaint();
    }, 110);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.clearInterval(intervalId);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('wheel', onWheel);
    };
  }, [enabled, containerRef, zoomFactor]);

  if (!enabled) return null;

  return (
    <div
      className="pointer-events-auto absolute bottom-16 right-4 z-30 flex flex-col items-end gap-1.5 select-none"
      aria-label="4x ProCAD İlmek Büyüteci"
    >
      {/* Compact Header Pill */}
      <div className="flex items-center gap-1.5 bg-[#151B26]/95 border border-[#3D5A80] rounded-lg px-2 py-1 text-[11px] shadow-xl">
        <Search className="w-3 h-3 text-[#38bdf8] shrink-0" />
        <span className="font-mono font-bold text-[#E0FBFC]">{zoomFactor}x</span>
        <span className="text-[#4F617B]">·</span>
        <span className="font-mono text-[#98C1D9] tabular-nums max-w-[130px] truncate">
          {coordText || modeLabel || 'İlmek Büyüteci'}
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="Büyüteci Kapat (L)"
            className="ml-0.5 w-4 h-4 rounded hover:bg-[#293241] text-[#98C1D9] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Circular 4x Optical Lens */}
      <div
        className={`relative rounded-full p-[3px] shadow-2xl transition-colors ${
          hasSignal
            ? 'bg-gradient-to-br from-[#38bdf8] via-[#3D5A80] to-[#1D2432]'
            : 'bg-[#324056]'
        }`}
        style={{
          width: `${LOUPE_SIZE_PX + 6}px`,
          height: `${LOUPE_SIZE_PX + 6}px`,
        }}
      >
        <canvas
          ref={lensCanvasRef}
          style={{
            width: `${LOUPE_SIZE_PX}px`,
            height: `${LOUPE_SIZE_PX}px`,
          }}
          className="block rounded-full bg-[#0f141e]"
        />
      </div>
    </div>
  );
};
