import { GuideBarId, MachineProfile, PatternData } from '../types';
import { GuideBarCalculationResult } from './fabricCalculator';
import { ALL_GB_IDS, wrapCanvasText } from './patternTableCalc';

export interface TechnicalConsumptionBarRow {
  gbId: GuideBarId;
  name: string;
  color: string;
  yarnType: string;
  dtex: number;
  tension: number;
  requiredYarnCount: number;
  yarnsPerBeam: number;
  runSummary: string;
  filledCount: number;
  emptyCount: number;
  repeatWidth: number;
  yarnKm: number;
  netKg: number;
  wasteKg: number;
  grossKg: number;
}

export interface TechnicalAlertItem {
  severity: 'error' | 'warning' | 'ok';
  title: string;
  detail: string;
}

export interface TechnicalDossierPdfParams {
  pattern: PatternData;
  fabricWidthCm: number;
  machine: MachineProfile;
  targetFabricMeters: number;
  wastePct: number;
  estProductionHours: number;
  estEnergyKwh: number;
  estEnergyCostTry: number;
  barRows: TechnicalConsumptionBarRow[];
  totalNetKg: number;
  totalWasteKg: number;
  totalGrossKg: number;
  alerts: TechnicalAlertItem[];
  autoSummary: string;
  technicalNotes: string;
  barCalculations?: Partial<Record<GuideBarId, GuideBarCalculationResult>>;
  userEmail?: string;
}

const PAGE_W = 1240;
const PAGE_H = 1754; // A4 Portrait ratio
const PDF_DPR = 1.85;
const PAD_X = 36;
const AVAIL_W = PAGE_W - PAD_X * 2;
const HEADER_Y = 22;
const HEADER_H = 50;
const FOOTER_H = 42;

function createPageCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(PAGE_W * PDF_DPR);
  canvas.height = Math.round(PAGE_H * PDF_DPR);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  ctx.scale(PDF_DPR, PDF_DPR);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#0B111C';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  pattern: PatternData,
  machine: MachineProfile,
  fabricWidthCm: number,
  badgeText: string
): void {
  ctx.fillStyle = '#131C2B';
  ctx.fillRect(PAD_X, HEADER_Y, AVAIL_W, HEADER_H);
  ctx.strokeStyle = '#2F3F57';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(PAD_X, HEADER_Y, AVAIL_W, HEADER_H);

  ctx.fillStyle = '#EE6C4D';
  ctx.fillRect(PAD_X, HEADER_Y, 5, HEADER_H);

  ctx.fillStyle = '#E0FBFC';
  ctx.font = 'bold 18px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `WARPKNITT  |  TEKNİK MÜHENDİSLİK DOSYASI  —  ${(pattern.title || 'DESEN').toUpperCase()}`,
    PAD_X + 16,
    HEADER_Y + 23
  );

  ctx.fillStyle = '#98C1D9';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText(
    `${machine.brandModel || 'Çözgülü Örme'}  •  ${machine.gauge || 'E22'}  •  ${fabricWidthCm} cm  •  ${pattern.rows.length} Kurs`,
    PAD_X + 16,
    HEADER_Y + 41
  );

  ctx.fillStyle = '#98C1D9';
  ctx.font = 'bold 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(badgeText, PAGE_W - PAD_X - 14, HEADER_Y + 30);
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  pageNum: number,
  totalPages: number,
  dateStr: string,
  userEmail?: string
): void {
  const lineY = PAGE_H - FOOTER_H;
  ctx.strokeStyle = '#253247';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD_X, lineY);
  ctx.lineTo(PAGE_W - PAD_X, lineY);
  ctx.stroke();

  const accountPart = userEmail?.trim() ? `Hesap: ${userEmail.trim()}` : 'Teknik Üretim Raporu';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `TMK TEKSTİL  •  ${accountPart}`,
    PAD_X,
    PAGE_H - 16
  );

  ctx.fillStyle = '#98C1D9';
  ctx.font = 'bold 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`Sayfa ${pageNum} / ${totalPages}   |   ${dateStr}`, PAGE_W - PAD_X, PAGE_H - 16);
}

function drawSectionBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  title: string,
  rightNote?: string
): number {
  ctx.fillStyle = '#182234';
  ctx.fillRect(x, y, w, 30);
  ctx.strokeStyle = '#2F3F57';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, 30);

  ctx.fillStyle = '#98C1D9';
  ctx.fillRect(x, y, 4, 30);

  ctx.fillStyle = '#E0FBFC';
  ctx.font = 'bold 13.5px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(title, x + 12, y + 20);

  if (rightNote) {
    ctx.fillStyle = '#A7B7CC';
    ctx.font = '600 11.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(rightNote, x + w - 12, y + 20);
  }
  return y + 36;
}

function drawPatternDiagramBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pattern: PatternData,
  activeBars: GuideBarId[]
): void {
  ctx.fillStyle = '#0D1420';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#2F3F57';
  ctx.lineWidth = 1.1;
  ctx.strokeRect(x, y, w, h);

  const rows = pattern.rows || [];
  if (rows.length === 0 || activeBars.length === 0) {
    ctx.fillStyle = '#7C90AA';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Desen hareket verisi bulunmuyor.', x + w / 2, y + h / 2);
    return;
  }

  // Compute min/max needle coordinate across active bars
  let minVal = Infinity;
  let maxVal = -Infinity;
  rows.forEach((r) => {
    activeBars.forEach((gbId) => {
      const v = Number(r[gbId] ?? 0);
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    });
  });
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    minVal = 0;
    maxVal = 12;
  }
  const spanMin = Math.max(0, Math.floor(minVal) - 1);
  const spanMax = Math.max(spanMin + 6, Math.ceil(maxVal) + 1);
  const needleSpan = Math.max(1, spanMax - spanMin);

  const legendH = 26;
  const padL = 56;
  const padR = 24;
  const padT = 18;
  const padB = 34;

  const plotX = x + padL;
  const plotY = y + legendH + padT;
  const plotW = w - padL - padR;
  const plotH = h - legendH - padT - padB;

  // Legend top bar
  let lx = x + 14;
  activeBars.forEach((gbId) => {
    const gb = pattern.guideBars[gbId];
    const col = gb?.color || '#98C1D9';
    ctx.fillStyle = col;
    ctx.fillRect(lx, y + 9, 11, 11);
    ctx.fillStyle = '#F1F5F9';
    ctx.font = 'bold 11.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    const label = `${gbId} (${gb?.dtex || 167}dtex)`;
    ctx.fillText(label, lx + 16, y + 18);
    lx += ctx.measureText(label).width + 32;
  });

  // Grid & Needle numbers on X axis
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 0.8;
  const xStep = needleSpan > 24 ? 2 : 1;
  for (let n = spanMin; n <= spanMax; n += xStep) {
    const nx = plotX + ((n - spanMin) / needleSpan) * plotW;
    ctx.beginPath();
    ctx.moveTo(nx, plotY);
    ctx.lineTo(nx, plotY + plotH);
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(n), nx, plotY + plotH + 16);
  }

  // Course grid on Y axis
  const courseCount = rows.length;
  const courseStep = Math.max(1, Math.ceil(courseCount / 14));
  for (let i = 0; i < courseCount; i++) {
    const cy =
      courseCount === 1
        ? plotY + plotH / 2
        : plotY + plotH - (i / Math.max(1, courseCount - 1)) * plotH;
    ctx.strokeStyle = i % courseStep === 0 ? '#243247' : '#141D2D';
    ctx.beginPath();
    ctx.moveTo(plotX, cy);
    ctx.lineTo(plotX + plotW, cy);
    ctx.stroke();

    if (i % courseStep === 0 || i === courseCount - 1) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`K${rows[i].courseIndex || i + 1}`, plotX - 10, cy + 3.5);
    }
  }

  // Axis captions
  ctx.fillStyle = '#7C90AA';
  ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('İğne Konumu (Rapor Koordinatı)', plotX + plotW / 2, y + h - 6);

  // Draw bar trajectories bottom-up
  activeBars.forEach((gbId, bIdx) => {
    const gb = pattern.guideBars[gbId];
    const col = gb?.color || '#98C1D9';
    const xJitter = (bIdx - (activeBars.length - 1) / 2) * 2.2;

    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.beginPath();

    rows.forEach((r, idx) => {
      const val = Number(r[gbId] ?? 0);
      const px = plotX + ((val - spanMin) / needleSpan) * plotW + xJitter;
      const py =
        courseCount === 1
          ? plotY + plotH / 2
          : plotY + plotH - (idx / Math.max(1, courseCount - 1)) * plotH;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Points & Skip markers
    rows.forEach((r, idx) => {
      const val = Number(r[gbId] ?? 0);
      const px = plotX + ((val - spanMin) / needleSpan) * plotW + xJitter;
      const py =
        courseCount === 1
          ? plotY + plotH / 2
          : plotY + plotH - (idx / Math.max(1, courseCount - 1)) * plotH;
      const isSkip = Boolean(r.skips?.[gbId]);

      ctx.beginPath();
      ctx.arc(px, py, isSkip ? 4.2 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isSkip ? '#F59E0B' : col;
      ctx.fill();
      if (isSkip) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    });
  });
}

export async function buildTechnicalDossierPdf(params: TechnicalDossierPdfParams): Promise<Blob> {
  const {
    pattern,
    fabricWidthCm,
    machine,
    targetFabricMeters,
    wastePct,
    estProductionHours,
    estEnergyKwh,
    estEnergyCostTry,
    barRows,
    totalNetKg,
    totalWasteKg,
    totalGrossKg,
    alerts,
    autoSummary,
    technicalNotes,
    userEmail,
  } = params;

  const activeBars = ALL_GB_IDS.filter((id) => Boolean(pattern.guideBars?.[id]?.active));
  const totalNeedles =
    machine.totalNeedles && machine.totalNeedles > 0
      ? machine.totalNeedles
      : Math.round((fabricWidthCm / 2.54) * (parseFloat(machine.gauge?.replace(/[^\d.]/g, '') || '22') || 22));

  const pageCanvases: HTMLCanvasElement[] = [];

  // =========================================================================
  // PAGE 1: MAKİNE / İĞNE ÖZETİ + TARAK & İPLİK KONFİGÜRASYONU + DESEN ŞEMASI
  // =========================================================================
  const p1 = createPageCanvas();
  pageCanvases.push(p1.canvas);
  drawHeader(p1.ctx, pattern, machine, fabricWidthCm, 'BÖLÜM 1 / 2');

  const ctx1 = p1.ctx;
  let y1 = HEADER_Y + HEADER_H + 18;

  // Section 1: Machine & Production Grid
  y1 = drawSectionBanner(
    ctx1,
    PAD_X,
    y1,
    AVAIL_W,
    '1. MAKİNE, FAYN & İĞNE PARAMETRELERİ',
    `Verim: %${machine.efficiency || 85}`
  );

  const specCards = [
    { label: 'Makine Modeli', value: machine.brandModel || 'Standart Çözgülü Örme' },
    { label: 'Fayn (Gauge)', value: machine.gauge || 'E22' },
    { label: 'Çalışma Eni', value: `${fabricWidthCm} cm (${(fabricWidthCm / 2.54).toFixed(1)}")` },
    { label: 'Toplam İğne', value: `${totalNeedles.toLocaleString('tr-TR')} İğne` },
    { label: 'Çalışma Hızı', value: `${machine.rpm || 600} RPM` },
    { label: 'Kumaş Sıklığı', value: `${machine.coursesPerCm || 14}K × ${machine.walesPerCm || 11}S / cm` },
    { label: 'Güç / Gerilim', value: `${machine.powerKw || 18.5} kW · ${machine.voltageV || 380} V` },
    { label: 'Yük / Vardiya', value: `%${machine.loadFactorPct ?? 75} · ${machine.shiftsPerDay ?? 3}×${machine.shiftHours ?? 8}s` },
  ];

  const cardCols = 4;
  const cardGap = 10;
  const cardW = Math.floor((AVAIL_W - cardGap * (cardCols - 1)) / cardCols);
  const cardH = 54;

  specCards.forEach((sc, idx) => {
    const col = idx % cardCols;
    const row = Math.floor(idx / cardCols);
    const cx = PAD_X + col * (cardW + cardGap);
    const cy = y1 + row * (cardH + 8);
    ctx1.fillStyle = '#111827';
    ctx1.fillRect(cx, cy, cardW, cardH);
    ctx1.strokeStyle = '#253247';
    ctx1.lineWidth = 1;
    ctx1.strokeRect(cx, cy, cardW, cardH);

    ctx1.fillStyle = '#7C90AA';
    ctx1.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
    ctx1.textAlign = 'left';
    ctx1.fillText(sc.label, cx + 10, cy + 19);

    ctx1.fillStyle = '#F1F5F9';
    ctx1.font = 'bold 13px "JetBrains Mono", monospace';
    ctx1.fillText(sc.value, cx + 10, cy + 40);
  });

  y1 += Math.ceil(specCards.length / cardCols) * (cardH + 8) + 12;

  // Section 2: Active Guide Bars & Threading Table
  y1 = drawSectionBanner(
    ctx1,
    PAD_X,
    y1,
    AVAIL_W,
    '2. AKTİF TARAKLAR, İPLİK & TAAR DİZİLİMİ',
    `${activeBars.length} Aktif Tarak`
  );

  const gbHeaders = [
    { label: 'Tarak', w: 72 },
    { label: 'İplik Türü', w: 118 },
    { label: 'dtex', w: 74 },
    { label: 'Tansiyon', w: 84 },
    { label: 'Dolu / Boş', w: 116 },
    { label: 'Taar Dizilimi', w: 464 },
    { label: 'Toplam Tel', w: 120 },
    { label: 'Levent Tel', w: AVAIL_W - 1048 },
  ];

  const gbHeaderH = 30;
  const gbRowH = 28;
  const gbTableH = gbHeaderH + Math.max(1, barRows.length) * gbRowH;

  ctx1.fillStyle = '#0D1420';
  ctx1.fillRect(PAD_X, y1, AVAIL_W, gbTableH);
  ctx1.strokeStyle = '#2F3F57';
  ctx1.strokeRect(PAD_X, y1, AVAIL_W, gbTableH);

  ctx1.fillStyle = '#162032';
  ctx1.fillRect(PAD_X, y1, AVAIL_W, gbHeaderH);

  let hx = PAD_X;
  gbHeaders.forEach((col) => {
    ctx1.fillStyle = '#98C1D9';
    ctx1.font = 'bold 11px "Plus Jakarta Sans", sans-serif';
    ctx1.textAlign = 'left';
    ctx1.fillText(col.label, hx + 8, y1 + 19);
    hx += col.w;
  });

  if (barRows.length === 0) {
    ctx1.fillStyle = '#7C90AA';
    ctx1.font = '600 12px "Plus Jakarta Sans", sans-serif';
    ctx1.textAlign = 'center';
    ctx1.fillText('Aktif tarak bulunmuyor.', PAD_X + AVAIL_W / 2, y1 + gbHeaderH + 18);
  } else {
    barRows.forEach((row, rIdx) => {
      const ry = y1 + gbHeaderH + rIdx * gbRowH;
      ctx1.fillStyle = rIdx % 2 === 1 ? '#111927' : '#0D1420';
      ctx1.fillRect(PAD_X + 1, ry, AVAIL_W - 2, gbRowH);

      let cx = PAD_X;
      // Swatch + GB ID
      ctx1.fillStyle = row.color;
      ctx1.fillRect(cx + 8, ry + 8, 12, 12);
      ctx1.fillStyle = '#F1F5F9';
      ctx1.font = 'bold 11.5px "JetBrains Mono", monospace';
      ctx1.textAlign = 'left';
      ctx1.fillText(row.gbId, cx + 26, ry + 18);
      cx += gbHeaders[0].w;

      const vals = [
        row.yarnType,
        `${row.dtex}`,
        `${row.tension} cN`,
        `${row.filledCount}D / ${row.emptyCount}B`,
        row.runSummary.length > 48 ? `${row.runSummary.slice(0, 45)}…` : row.runSummary,
        `${row.requiredYarnCount.toLocaleString('tr-TR')} T`,
        `${row.yarnsPerBeam.toLocaleString('tr-TR')} T`,
      ];
      vals.forEach((v, idx) => {
        ctx1.fillStyle = idx === 5 ? '#E0FBFC' : '#CBD5E1';
        ctx1.font = idx >= 4 ? '600 11px "JetBrains Mono", monospace' : '600 11.5px "Plus Jakarta Sans", sans-serif';
        ctx1.fillText(v, cx + 8, ry + 18);
        cx += gbHeaders[idx + 1].w;
      });
    });
  }

  y1 += gbTableH + 18;

  // Section 3: Desen Şeması (Bottom of Page 1)
  y1 = drawSectionBanner(
    ctx1,
    PAD_X,
    y1,
    AVAIL_W,
    '3. DESEN ŞEMASI (KURS × TARAK HAREKET DİYAGRAMI)',
    `Rapor: ${pattern.rows.length} Kurs`
  );
  const diagramH = Math.max(260, PAGE_H - FOOTER_H - 18 - y1);
  drawPatternDiagramBox(ctx1, PAD_X, y1, AVAIL_W, diagramH, pattern, activeBars);

  // =========================================================================
  // PAGE 2: İPLİK TÜKETİMİ & FİRE + TEKNİK UYARILAR + ÖZET & NOTLAR
  // =========================================================================
  const p2 = createPageCanvas();
  pageCanvases.push(p2.canvas);
  drawHeader(p2.ctx, pattern, machine, fabricWidthCm, 'BÖLÜM 2 / 2');

  const ctx2 = p2.ctx;
  let y2 = HEADER_Y + HEADER_H + 18;

  // Section 4: Yarn Consumption & Waste
  y2 = drawSectionBanner(
    ctx2,
    PAD_X,
    y2,
    AVAIL_W,
    '4. İPLİK TÜKETİMİ, FİRE & ENERJİ HESABI',
    `Hedef: ${targetFabricMeters.toLocaleString('tr-TR')} m · Fire: %${wastePct}`
  );

  const consKpis = [
    { label: 'Net İplik İhtiyacı', value: `${totalNetKg.toFixed(2)} kg`, accent: '#E0FBFC' },
    { label: `Fire Payı (%${wastePct})`, value: `${totalWasteKg.toFixed(2)} kg`, accent: '#FCD34D' },
    { label: 'Toplam Brüt İplik', value: `${totalGrossKg.toFixed(2)} kg`, accent: '#34D399' },
    {
      label: 'Tahmini Süre & Elektrik',
      value: `${estProductionHours.toFixed(1)} s · ${estEnergyKwh.toFixed(1)} kWh (${Math.round(estEnergyCostTry).toLocaleString('tr-TR')} ₺)`,
      accent: '#98C1D9',
    },
  ];

  const kpiW = Math.floor((AVAIL_W - 30) / 4);
  consKpis.forEach((k, idx) => {
    const kx = PAD_X + idx * (kpiW + 10);
    ctx2.fillStyle = '#111827';
    ctx2.fillRect(kx, y2, kpiW, 56);
    ctx2.strokeStyle = '#253247';
    ctx2.strokeRect(kx, y2, kpiW, 56);

    ctx2.fillStyle = '#7C90AA';
    ctx2.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
    ctx2.textAlign = 'left';
    ctx2.fillText(k.label, kx + 10, y2 + 20);

    ctx2.fillStyle = k.accent;
    ctx2.font = 'bold 13px "JetBrains Mono", monospace';
    ctx2.fillText(k.value, kx + 10, y2 + 42);
  });

  y2 += 68;

  const consCols = [
    { label: 'Tarak', w: 96 },
    { label: 'İplik Türü', w: 150 },
    { label: 'dtex', w: 90 },
    { label: 'Tel Sayısı', w: 140 },
    { label: 'Toplam Uzunluk', w: 170 },
    { label: 'Net (kg)', w: 170 },
    { label: 'Fire (kg)', w: 170 },
    { label: 'Brüt (kg)', w: AVAIL_W - 986 },
  ];
  const cHeaderH = 28;
  const cRowH = 26;
  const cTotalH = cHeaderH + (barRows.length + 1) * cRowH;

  ctx2.fillStyle = '#0D1420';
  ctx2.fillRect(PAD_X, y2, AVAIL_W, cTotalH);
  ctx2.strokeStyle = '#2F3F57';
  ctx2.strokeRect(PAD_X, y2, AVAIL_W, cTotalH);

  ctx2.fillStyle = '#162032';
  ctx2.fillRect(PAD_X, y2, AVAIL_W, cHeaderH);

  let chx = PAD_X;
  consCols.forEach((col) => {
    ctx2.fillStyle = '#98C1D9';
    ctx2.font = 'bold 11px "Plus Jakarta Sans", sans-serif';
    ctx2.textAlign = 'left';
    ctx2.fillText(col.label, chx + 10, y2 + 18);
    chx += col.w;
  });

  let totalKm = 0;
  barRows.forEach((r, idx) => {
    totalKm += r.yarnKm;
    const ry = y2 + cHeaderH + idx * cRowH;
    ctx2.fillStyle = idx % 2 === 1 ? '#111927' : '#0D1420';
    ctx2.fillRect(PAD_X + 1, ry, AVAIL_W - 2, cRowH);

    let cx = PAD_X;
    ctx2.fillStyle = r.color;
    ctx2.fillRect(cx + 10, ry + 7, 11, 11);
    ctx2.fillStyle = '#F1F5F9';
    ctx2.font = 'bold 11.5px "JetBrains Mono", monospace';
    ctx2.fillText(r.gbId, cx + 27, ry + 17);
    cx += consCols[0].w;

    const cells = [
      r.yarnType,
      String(r.dtex),
      r.requiredYarnCount.toLocaleString('tr-TR'),
      `${r.yarnKm.toFixed(1)} km`,
      `${r.netKg.toFixed(2)} kg`,
      `${r.wasteKg.toFixed(2)} kg`,
      `${r.grossKg.toFixed(2)} kg`,
    ];
    cells.forEach((val, cIdx) => {
      ctx2.fillStyle = cIdx === 6 ? '#34D399' : '#CBD5E1';
      ctx2.font = '600 11.5px "JetBrains Mono", monospace';
      ctx2.fillText(val, cx + 10, ry + 17);
      cx += consCols[cIdx + 1].w;
    });
  });

  // Grand total row
  const totY = y2 + cHeaderH + barRows.length * cRowH;
  ctx2.fillStyle = '#182438';
  ctx2.fillRect(PAD_X + 1, totY, AVAIL_W - 2, cRowH);
  let tx = PAD_X;
  ctx2.fillStyle = '#E0FBFC';
  ctx2.font = 'bold 11.5px "Plus Jakarta Sans", sans-serif';
  ctx2.fillText('TOPLAM', tx + 10, totY + 17);
  tx += consCols[0].w + consCols[1].w + consCols[2].w + consCols[3].w;
  [
    `${totalKm.toFixed(1)} km`,
    `${totalNetKg.toFixed(2)} kg`,
    `${totalWasteKg.toFixed(2)} kg`,
    `${totalGrossKg.toFixed(2)} kg`,
  ].forEach((val, idx) => {
    ctx2.fillStyle = idx === 3 ? '#34D399' : '#E0FBFC';
    ctx2.font = 'bold 11.5px "JetBrains Mono", monospace';
    ctx2.fillText(val, tx + 10, totY + 17);
    tx += consCols[idx + 4].w;
  });

  y2 += cTotalH + 20;

  // Section 5: Technical Alerts & Auto Summary
  y2 = drawSectionBanner(
    ctx2,
    PAD_X,
    y2,
    AVAIL_W,
    '5. TEKNİK UYARILAR & OTOMATİK MÜHENDİSLİK ÖZETİ',
    `${alerts.filter((a) => a.severity !== 'ok').length} Uyarı`
  );

  ctx2.font = '600 12px "Plus Jakarta Sans", sans-serif';
  const summaryLines = wrapCanvasText(ctx2, autoSummary, AVAIL_W - 28);
  const summaryBoxH = 22 + summaryLines.length * 18 + 10;

  ctx2.fillStyle = '#111827';
  ctx2.fillRect(PAD_X, y2, AVAIL_W, summaryBoxH);
  ctx2.strokeStyle = '#2F3F57';
  ctx2.strokeRect(PAD_X, y2, AVAIL_W, summaryBoxH);

  ctx2.fillStyle = '#E0FBFC';
  summaryLines.forEach((line, idx) => {
    ctx2.fillText(line, PAD_X + 14, y2 + 22 + idx * 18);
  });

  y2 += summaryBoxH + 12;

  alerts.slice(0, 7).forEach((al) => {
    const borderCol =
      al.severity === 'error' ? '#E11D48' : al.severity === 'warning' ? '#D97706' : '#059669';
    const badgeBg =
      al.severity === 'error' ? '#4C0519' : al.severity === 'warning' ? '#451A03' : '#022C22';
    const badgeTxt =
      al.severity === 'error' ? 'KRİTİK' : al.severity === 'warning' ? 'UYARI' : 'UYGUN';

    ctx2.fillStyle = '#0D1420';
    ctx2.fillRect(PAD_X, y2, AVAIL_W, 40);
    ctx2.strokeStyle = borderCol;
    ctx2.strokeRect(PAD_X, y2, AVAIL_W, 40);

    ctx2.fillStyle = badgeBg;
    ctx2.fillRect(PAD_X + 10, y2 + 10, 68, 20);
    ctx2.fillStyle = '#F8FAFC';
    ctx2.font = 'bold 10.5px "JetBrains Mono", monospace';
    ctx2.textAlign = 'center';
    ctx2.fillText(badgeTxt, PAD_X + 44, y2 + 24);

    ctx2.textAlign = 'left';
    ctx2.fillStyle = '#F1F5F9';
    ctx2.font = 'bold 12px "Plus Jakarta Sans", sans-serif';
    ctx2.fillText(`${al.title}:`, PAD_X + 90, y2 + 24);
    const titleW = ctx2.measureText(`${al.title}: `).width;

    ctx2.fillStyle = '#CBD5E1';
    ctx2.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
    const maxDetailLen = 105;
    const detailStr =
      al.detail.length > maxDetailLen ? `${al.detail.slice(0, maxDetailLen - 1)}…` : al.detail;
    ctx2.fillText(detailStr, PAD_X + 92 + titleW, y2 + 24);

    y2 += 46;
  });

  y2 += 10;

  // Section 6: Technical Notes
  const availNoteH = PAGE_H - FOOTER_H - 18 - y2;
  if (availNoteH >= 90) {
    y2 = drawSectionBanner(ctx2, PAD_X, y2, AVAIL_W, '6. TEKNİK & OPERATÖR NOTLARI');
    const noteBodyH = Math.max(60, PAGE_H - FOOTER_H - 18 - y2);
    ctx2.fillStyle = '#0D1420';
    ctx2.fillRect(PAD_X, y2, AVAIL_W, noteBodyH);
    ctx2.strokeStyle = '#2F3F57';
    ctx2.strokeRect(PAD_X, y2, AVAIL_W, noteBodyH);

    const safeNotes =
      technicalNotes.trim() ||
      'Örme öncesi levent tansiyon dengesi, tarak sıfırlama kalibrasyonu ve iğne uyumu kontrol edilmelidir.';
    ctx2.font = '500 12px "Plus Jakarta Sans", sans-serif';
    const noteLines = wrapCanvasText(ctx2, safeNotes, AVAIL_W - 28);
    ctx2.fillStyle = '#E2E8F0';
    noteLines.slice(0, Math.floor((noteBodyH - 20) / 18)).forEach((line, idx) => {
      ctx2.fillText(line, PAD_X + 14, y2 + 24 + idx * 18);
    });
  }

  const now = new Date();
  const dateStr = `${now.getDate().toString().padStart(2, '0')}.${(now.getMonth() + 1)
    .toString()
    .padStart(2, '0')}.${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now
    .getMinutes()
    .toString()
    .padStart(2, '0')}`;

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const totalPages = pageCanvases.length;
  pageCanvases.forEach((canvas, idx) => {
    const pCtx = canvas.getContext('2d');
    if (pCtx) drawFooter(pCtx, idx + 1, totalPages, dateStr, userEmail);
    if (idx > 0) pdf.addPage('a4', 'portrait');
    const imgData = canvas.toDataURL('image/png', 1.0);
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
  });

  return pdf.output('blob');
}
