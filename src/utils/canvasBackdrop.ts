import { CanvasBackdropStyle } from '../types';
import { getActiveCanvasColorHex, isActiveThemeLight } from './themePalettes';

export interface CanvasBackdropOption {
  id: CanvasBackdropStyle;
  label: string;
  shortLabel: string;
  description: string;
}

export const CANVAS_BACKDROP_OPTIONS: CanvasBackdropOption[] = [
  {
    id: 'dots_grid',
    label: 'Nokta + İnce Izgara',
    shortLabel: 'Nokta + Izgara',
    description: 'Standart teknik CAD noktaları ve kurs/iğne koordinat çizgileri',
  },
  {
    id: 'fine_millimeter',
    label: 'Milimetrik Teknik Izgara',
    shortLabel: 'Milimetrik',
    description: 'Ana ve ara kılavuz çizgili klasik milimetrik teknik kağıt düzeni',
  },
  {
    id: 'dots_only',
    label: 'Sade İğne Noktaları',
    shortLabel: 'Sade Nokta',
    description: 'Çizgisiz, sadece seçili adım aralığına göre yerleştirilmiş iğne noktaları',
  },
  {
    id: 'needle_columns',
    label: 'İğne Şeritleri (Zebra)',
    shortLabel: 'Şeritli',
    description: 'Tek/çift iğne sütunlarını veya kurs bantlarını hafifçe ayıran zemin',
  },
  {
    id: 'clean_solid',
    label: 'Düz Mat Stüdyo Zemini',
    shortLabel: 'Düz Zemin',
    description: 'Izgara ve nokta olmadan saf kumaş / iplik görünümü',
  },
];

export const CANVAS_STEP_INTERVAL_OPTIONS: Array<{ value: 1 | 2 | 4 | 8; label: string }> = [
  { value: 1, label: '1 Adım (Her İğne)' },
  { value: 2, label: '2 Adım (1/2)' },
  { value: 4, label: '4 Adım (1/4)' },
  { value: 8, label: '8 Adım (1/8)' },
];

export interface DrawCanvasBackdropParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  style: CanvasBackdropStyle;
  stepInterval: 1 | 2 | 4 | 8;
  originX: number;
  originY: number;
  colStepPx: number;
  rowStepPx: number;
  cols: number;
  rows: number;
  canvasBgHex?: string;
}

export function drawCanvasBackdrop({
  ctx,
  width,
  height,
  style,
  stepInterval,
  originX,
  originY,
  colStepPx,
  rowStepPx,
  cols,
  rows,
  canvasBgHex,
}: DrawCanvasBackdropParams): { bgHex: string; isLight: boolean } {
  const isLight = isActiveThemeLight();
  const bgHex = canvasBgHex || getActiveCanvasColorHex(isLight ? '#F5F5F5' : '#222831');

  ctx.save();
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, width, height);

  if (style === 'clean_solid') {
    ctx.restore();
    return { bgHex, isLight };
  }

  const safeCols = Math.max(1, cols);
  const safeRows = Math.max(1, rows);
  const stride = Math.max(1, stepInterval);

  const gridStroke = isLight ? 'rgba(51, 65, 85, 0.11)' : 'rgba(148, 163, 184, 0.09)';
  const majorStroke = isLight ? 'rgba(51, 65, 85, 0.22)' : 'rgba(148, 163, 184, 0.18)';
  const stripeFill = isLight ? 'rgba(15, 23, 42, 0.035)' : 'rgba(255, 255, 255, 0.024)';
  const dotFill = isLight ? 'rgba(51, 65, 85, 0.38)' : 'rgba(203, 213, 225, 0.28)';
  const majorDotFill = isLight ? 'rgba(30, 41, 59, 0.62)' : 'rgba(152, 193, 217, 0.54)';

  if (style === 'needle_columns') {
    const bandWidth = colStepPx * stride;
    ctx.fillStyle = stripeFill;
    for (let c = 0; c < safeCols; c += stride * 2) {
      const x = originX + c * colStepPx;
      ctx.fillRect(x - colStepPx * 0.5, 0, bandWidth, height);
    }
    ctx.strokeStyle = gridStroke;
    ctx.lineWidth = 0.8;
    for (let r = 0; r <= safeRows; r += stride) {
      const y = originY + r * rowStepPx;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (style === 'fine_millimeter') {
    // Minor grid lines at every needle/course
    ctx.strokeStyle = gridStroke;
    ctx.lineWidth = 0.65;
    for (let c = 0; c <= safeCols; c++) {
      const x = originX + c * colStepPx;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let r = 0; r <= safeRows; r++) {
      const y = originY + r * rowStepPx;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Major lines every `stride` (or 4 when stride === 1)
    const majorEvery = stride === 1 ? 4 : stride;
    ctx.strokeStyle = majorStroke;
    ctx.lineWidth = 1.1;
    for (let c = 0; c <= safeCols; c += majorEvery) {
      const x = originX + c * colStepPx;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let r = 0; r <= safeRows; r += majorEvery) {
      const y = originY + r * rowStepPx;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (style === 'dots_grid') {
    ctx.strokeStyle = gridStroke;
    ctx.lineWidth = 0.75;
    for (let c = 0; c <= safeCols; c += stride) {
      const x = originX + c * colStepPx;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let r = 0; r <= safeRows; r += stride) {
      const y = originY + r * rowStepPx;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  // Draw dots for dots_grid and dots_only
  if (style === 'dots_grid' || style === 'dots_only') {
    const dotRadius = Math.max(1.2, Math.min(2.3, colStepPx * 0.08));
    for (let r = 0; r < safeRows; r += stride) {
      const y = originY + r * rowStepPx;
      for (let c = 0; c < safeCols; c += stride) {
        const x = originX + c * colStepPx;
        const isMajor = c % (stride * 4) === 0 && r % (stride * 4) === 0;
        ctx.fillStyle = isMajor ? majorDotFill : dotFill;
        ctx.beginPath();
        ctx.arc(x, y, isMajor ? dotRadius * 1.25 : dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
  return { bgHex, isLight };
}
