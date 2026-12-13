import { PatternData, GuideBarId } from '../types';

/**
 * Generates an accurate thumbnail showing the ENTIRE warp knitted pattern
 * (full needle repeat including full shogging span + all courses) fitted cleanly with zero clipping.
 */
export function generatePatternThumbnail(pattern: PatternData): string {
  if (typeof document === 'undefined') return '';

  const width = 320;
  const height = 200;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Dark studio background
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#0a0f1d');
  grad.addColorStop(1, '#05070f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const guideBars = pattern.guideBars;
  const rows = pattern.rows || [];
  if (rows.length === 0 || !guideBars) return canvas.toDataURL('image/png');

  const activeGbIds = (['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'] as GuideBarId[])
    .filter((id) => guideBars[id]?.active)
    .sort((a, b) => (guideBars[a]?.zIndex ?? 1) - (guideBars[b]?.zIndex ?? 1));

  if (activeGbIds.length === 0) return canvas.toDataURL('image/png');

  // Actual full pattern needle repeat width
  const safetyCols =
    pattern.safety?.maxAllowedNeedleNumber !== undefined &&
    pattern.safety.maxAllowedNeedleNumber >= 3
      ? Math.max(4, Math.min(300, Math.round(pattern.safety.maxAllowedNeedleNumber) + 1))
      : 0;
  const maxThreadingLen = activeGbIds.reduce((mx, id) => {
    const len = guideBars[id]?.threadingArray?.length || 0;
    return Math.max(mx, len);
  }, 0);
  const needleCols = Math.max(4, safetyCols || maxThreadingLen || 16);

  // Show ALL courses of the pattern (only repeat short < 8-course patterns twice so they read clearly)
  const repeatY = rows.length < 8 ? 2 : 1;
  const totalCourses = Math.max(1, rows.length * repeatY);

  // Compute exact horizontal bounding box [minXNeedle .. maxXNeedle] across all threaded yarns & shifts
  let minXNeedle = Infinity;
  let maxXNeedle = -Infinity;

  const barThreadedGuides = new Map<GuideBarId, number[]>();
  activeGbIds.forEach((gbId) => {
    const gb = guideBars[gbId];
    const tArr =
      gb?.threadingArray && gb.threadingArray.length > 0 ? gb.threadingArray : [true];
    const guides: number[] = [];
    for (let n = 0; n < needleCols; n++) {
      if (tArr[n % tArr.length] ?? true) {
        guides.push(n);
      }
    }
    barThreadedGuides.set(gbId, guides);

    if (guides.length === 0) return;
    let barMinShift = Infinity;
    let barMaxShift = -Infinity;
    for (const row of rows) {
      const s = row[gbId] || 0;
      if (s < barMinShift) barMinShift = s;
      if (s > barMaxShift) barMaxShift = s;
    }
    if (Number.isFinite(barMinShift)) {
      minXNeedle = Math.min(minXNeedle, guides[0] + barMinShift);
      maxXNeedle = Math.max(maxXNeedle, guides[guides.length - 1] + barMaxShift);
    }
  });

  if (!Number.isFinite(minXNeedle) || !Number.isFinite(maxXNeedle)) {
    minXNeedle = 0;
    maxXNeedle = needleCols - 1;
  }

  const spanX = Math.max(1, maxXNeedle - minXNeedle);
  const spanY = Math.max(1, totalCourses - 1);

  const padX = 10;
  const padY = 10;
  const usableWidth = width - padX * 2;
  const usableHeight = height - padY * 2;

  const pitchX = usableWidth / spanX;
  const pitchY = usableHeight / spanY;

  // Adaptive stroke & dot sizing so dense (e.g. 64+ needle / 80+ course) patterns remain crisp
  const strokeWidth = Math.max(0.85, Math.min(2.2, Math.min(pitchX, pitchY) * 0.42));
  const dotRadius = Math.max(0.6, Math.min(1.4, strokeWidth * 0.65));

  // Subtle background wale lines
  const waleStep = Math.max(1, Math.ceil(spanX / 24));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let n = Math.ceil(minXNeedle); n <= Math.floor(maxXNeedle); n += waleStep) {
    const nx = padX + (n - minXNeedle) * pitchX;
    ctx.moveTo(nx, padY);
    ctx.lineTo(nx, height - padY);
  }
  ctx.stroke();

  // Draw yarns for every active guide bar without clipping any shifted yarn
  activeGbIds.forEach((gbId) => {
    const gb = guideBars[gbId];
    const threadedGuides = barThreadedGuides.get(gbId) || [];
    if (!gb || threadedGuides.length === 0) return;

    const gbColor = gb.color || '#38bdf8';
    const barOpacity = gb.opacity ?? 0.9;

    ctx.save();
    ctx.strokeStyle = gbColor;
    ctx.fillStyle = gbColor;
    ctx.lineWidth = strokeWidth;
    ctx.globalAlpha = barOpacity;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    threadedGuides.forEach((g) => {
      ctx.beginPath();
      let prevX = 0;
      let prevY = 0;

      for (let c = 0; c < totalCourses; c++) {
        const row = rows[c % rows.length];
        const shift = row[gbId] || 0;
        const x = padX + (g + shift - minXNeedle) * pitchX;
        const y = padY + c * pitchY;

        if (c === 0) {
          ctx.moveTo(x, y);
        } else {
          const cpY = (y + prevY) / 2;
          ctx.bezierCurveTo(prevX, cpY, x, cpY, x, y);
        }
        prevX = x;
        prevY = y;
      }
      ctx.stroke();

      // Stitch nodes when density allows clear visibility
      if (spanX <= 48 && totalCourses <= 48) {
        for (let c = 0; c < totalCourses; c++) {
          const row = rows[c % rows.length];
          const shift = row[gbId] || 0;
          const x = padX + (g + shift - minXNeedle) * pitchX;
          const y = padY + c * pitchY;
          ctx.beginPath();
          ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });

    ctx.restore();
  });

  // Subtle frame border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  try {
    const webp = canvas.toDataURL('image/webp', 0.85);
    if (webp && webp.startsWith('data:image/webp')) return webp;
  } catch {
    // Fallback to PNG
  }
  return canvas.toDataURL('image/png');
}
