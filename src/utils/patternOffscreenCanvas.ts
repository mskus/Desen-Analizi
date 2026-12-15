import { GuideBarId, PatternData } from '../types';
import { getPatternNeedleSpan } from '../components/gpu/gpuUtils';

const ALL_GB_IDS: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];

/**
 * Renders a crisp high-resolution offscreen 2D fabric preview canvas for any pattern,
 * used when exporting a Pattern PDF from outside the live Simulation viewport.
 */
export function renderOffscreenPatternPreviewCanvas(
  pattern: PatternData,
  repeatX = 2,
  repeatY = 2
): HTMLCanvasElement {
  const needleCols = getPatternNeedleSpan(pattern);
  const rows = pattern.rows || [];
  const totalNeedles = needleCols * Math.max(1, Math.min(4, repeatX));
  const totalCourses = Math.max(1, rows.length * Math.max(1, Math.min(4, repeatY)));

  const needlePitch = totalNeedles > 64 ? 14 : 20;
  const coursePitch = totalCourses > 32 ? 18 : 24;
  const padX = 28;
  const padY = 28;

  const width = Math.max(480, Math.round(padX * 2 + Math.max(1, totalNeedles - 1) * needlePitch));
  const height = Math.max(360, Math.round(padY * 2 + totalCourses * coursePitch));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#0B1018';
  ctx.fillRect(0, 0, width, height);

  // Subtle millimeter grid
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.25)';
  ctx.lineWidth = 1;
  for (let n = 0; n < totalNeedles; n += 2) {
    const x = padX + n * needlePitch;
    ctx.beginPath();
    ctx.moveTo(x, padY);
    ctx.lineTo(x, height - padY);
    ctx.stroke();
  }
  for (let c = 0; c <= totalCourses; c += 2) {
    const y = padY + c * coursePitch;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(width - padX, y);
    ctx.stroke();
  }

  const activeBars = ALL_GB_IDS.filter((id) => Boolean(pattern.guideBars?.[id]?.active)).sort(
    (a, b) => (pattern.guideBars[a]?.zIndex ?? 1) - (pattern.guideBars[b]?.zIndex ?? 1)
  );

  for (const gbId of activeBars) {
    const gb = pattern.guideBars[gbId];
    if (!gb) continue;
    const tArr = gb.threadingArray || [];
    const radius = Math.max(1.2, Math.min(3.2, (gb.dtex || 150) / 110));

    ctx.save();
    ctx.strokeStyle = gb.color || '#98C1D9';
    ctx.lineCap = 'round';

    for (let g = 0; g < totalNeedles; g++) {
      const baseG = g % needleCols;
      const isThreaded = typeof tArr[baseG] === 'boolean' ? tArr[baseG] : baseG % 2 === 0;
      if (!isThreaded) continue;

      for (let rep = 0; rep < Math.max(1, Math.min(4, repeatY)); rep++) {
        for (let rIdx = 0; rIdx < rows.length; rIdx++) {
          const c = rep * rows.length + rIdx;
          const row = rows[rIdx];
          const shift = Number(row[gbId] ?? 0);
          const actualNeedle = g + shift;
          if (actualNeedle < 0 || actualNeedle >= totalNeedles) continue;

          const x = padX + actualNeedle * needlePitch;
          const y = padY + c * coursePitch + coursePitch * 0.5;
          const isSkip = Boolean(row.skips?.[gbId]);

          if (c > 0) {
            const prevRow = rIdx === 0 ? rows[rows.length - 1] : rows[rIdx - 1];
            const prevShift = Number(prevRow[gbId] ?? 0);
            const prevNeedle = g + prevShift;
            if (prevNeedle >= 0 && prevNeedle < totalNeedles) {
              const px = padX + prevNeedle * needlePitch;
              const py = padY + (c - 1) * coursePitch + coursePitch * 0.5;
              ctx.globalAlpha = isSkip ? 0.35 : Math.max(0.25, gb.opacity ?? 1);
              ctx.lineWidth = isSkip ? radius * 1.1 : radius * 1.7;
              ctx.setLineDash(isSkip ? [4, 4] : []);
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(x, y);
              ctx.stroke();
            }
          }
        }
      }
    }
    ctx.restore();
  }

  return canvas;
}
