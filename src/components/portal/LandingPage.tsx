import React, { useEffect, useRef, useState } from 'react';
import { PortalView, PricingCatalog, SupportTicket } from '../../types';
import heroCadImg from '../../assets/images/hero_warpknitt_3d_cad_1797343751827.jpg';
import raschelLoomImg from '../../assets/images/raschel_loom_hero_1797367644583.jpg';
import warpFabricImg from '../../assets/images/warp_knitted_fabric_1797367642109.jpg';
import yarnBeamsImg from '../../assets/images/textile_warp_beams_1797367642653.jpg';
import { submitSupportTicket, SUPPORT_CATEGORY_LABELS } from '../../services/supportService';
import {
  Play,
  Pause,
  RotateCcw,
  ArrowRight,
  Layers,
  Cog,
  Sliders,
  Table2,
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Mail,
  Building2,
  ShieldCheck,
  BookOpen,
} from 'lucide-react';

interface LandingPageProps {
  onNavigate: (view: PortalView) => void;
  onStartDemo: () => void;
  demoExpired?: boolean;
  pricingCatalog: PricingCatalog;
}

type DemoSimMode = 'fabric_2d' | 'vector_2d' | 'fabric_3d' | 'kinematics_3d';

const DEMO_SIM_MODES: { id: DemoSimMode; label: string; caption: string }[] = [
  { id: 'fabric_2d', label: 'Kumaş 2D', caption: 'GB1–GB4 Çok Taraklı Kumaş Örgüsü' },
  { id: 'vector_2d', label: 'Vektör 2D', caption: 'Overlap & Underlap Topoloji Çizgisi' },
  { id: 'fabric_3d', label: '3D Kumaş', caption: 'Katman Derinliği ve İlmek Hacmi' },
  { id: 'kinematics_3d', label: '3D Tarak', caption: 'Tarak Salınımı ve İğne Kinematikleri' },
];

const SimulationVideoShowcase: React.FC<{ onStartDemo: () => void; demoExpired: boolean }> = ({
  onStartDemo,
  demoExpired,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<DemoSimMode>('fabric_2d');
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const phaseRef = useRef(0);
  const modeRef = useRef<DemoSimMode>(mode);
  const playingRef = useRef(isPlaying);
  modeRef.current = mode;
  playingRef.current = isPlaying;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTime = performance.now();
    const LOOP_SECONDS = 12;

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (playingRef.current && !prefersReducedMotion) {
        phaseRef.current = (phaseRef.current + dt) % LOOP_SECONDS;
        setProgress(phaseRef.current / LOOP_SECONDS);
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || 720;
      const cssH = canvas.clientHeight || 400;
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Studio Canvas Background + subtle millimeter dot grid
      ctx.fillStyle = '#0E131D';
      ctx.fillRect(0, 0, cssW, cssH);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      const gridStep = 24;
      for (let gx = 16; gx < cssW; gx += gridStep) {
        for (let gy = 16; gy < cssH; gy += gridStep) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      const t = phaseRef.current;
      const loopRatio = (t % LOOP_SECONDS) / LOOP_SECONDS;
      const currentMode = modeRef.current;

      const cols = 12;
      const rows = 8;
      const padX = Math.max(36, cssW * 0.08);
      const padY = Math.max(34, cssH * 0.11);
      const colW = (cssW - padX * 2) / (cols - 1);
      const rowH = (cssH - padY * 2) / rows;
      const activeCourses = currentMode === 'kinematics_3d' ? rows : 1.5 + loopRatio * (rows + 0.5);

      const bars = [
        { id: 'GB1', color: '#5B9BD5', shiftAmp: 1, zOffset: 0, width: 3.4, glow: 'rgba(91,155,213,0.35)' },
        { id: 'GB2', color: '#6BA67E', shiftAmp: -1, zOffset: 2.2, width: 3.0, glow: 'rgba(107,166,126,0.35)' },
        { id: 'GB3', color: '#D1A05E', shiftAmp: 2, zOffset: 4.5, width: 2.7, glow: 'rgba(209,160,94,0.35)' },
        { id: 'GB4', color: '#E07A5F', shiftAmp: 0, zOffset: 6.8, width: 2.4, glow: 'rgba(224,122,95,0.35)' },
      ];

      if (currentMode === 'kinematics_3d') {
        // Animated mechanical knitting zone: needles + guide bars shogging live
        const bedY = cssH * 0.62;
        const barOsc = Math.sin(t * 2.2);
        const needleStrokePhase = (Math.sin(t * 4.4) + 1) * 0.5;

        // Sinker & Knock-over line
        ctx.strokeStyle = 'rgba(152, 193, 217, 0.35)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(padX - 18, bedY);
        ctx.lineTo(cssW - padX + 18, bedY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Animated formed fabric strips dropping below knock-over bar
        bars.forEach((b, bIdx) => {
          ctx.strokeStyle = b.color;
          ctx.lineWidth = b.width;
          ctx.lineCap = 'round';
          for (let c = 0; c < cols; c++) {
            const bx = padX + c * colW;
            ctx.beginPath();
            ctx.moveTo(bx, bedY);
            for (let k = 1; k <= 4; k++) {
              const ky = bedY + k * 24;
              const shog = (k % 2 === 0 ? 1 : -1) * b.shiftAmp * colW * 0.35;
              ctx.bezierCurveTo(bx + shog * 0.6, ky - 14, bx + shog, ky - 6, bx + shog * 0.35, ky);
            }
            ctx.stroke();
          }

          // Oscillating Guide Bar rail above needles
          const railY = cssH * 0.16 + bIdx * 24;
          const railShiftX = barOsc * (b.shiftAmp === 0 ? 0.3 : b.shiftAmp) * 18;
          ctx.fillStyle = 'rgba(29, 36, 50, 0.92)';
          ctx.strokeStyle = b.color;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(padX - 16 + railShiftX, railY - 7, cssW - padX * 2 + 32, 14, 5);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#E2E8F0';
          ctx.font = 'bold 10px monospace';
          ctx.fillText(b.id, padX - 10 + railShiftX, railY + 3.5);

          // Thread carrier tubes feeding down toward needles
          ctx.strokeStyle = b.color;
          ctx.lineWidth = 1.6;
          for (let c = 0; c < cols; c += 2) {
            const gx = padX + c * colW + railShiftX;
            const nx = padX + c * colW;
            ctx.beginPath();
            ctx.moveTo(gx, railY + 7);
            ctx.lineTo(nx, bedY - needleStrokePhase * 28);
            ctx.stroke();
          }
        });

        // Compound Needles oscillating vertically
        for (let c = 0; c < cols; c++) {
          const nx = padX + c * colW;
          const topY = bedY - 12 - needleStrokePhase * 42;
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(nx, topY);
          ctx.lineTo(nx, bedY + 52);
          ctx.stroke();

          // Needle hook
          ctx.strokeStyle = '#E0FBFC';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(nx + 2.5, topY + 2, 3, Math.PI, 0, false);
          ctx.stroke();
        }
      } else {
        // Needle markers along columns
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        for (let r = 0; r <= rows; r++) {
          const py = cssH - padY - r * rowH;
          for (let c = 0; c < cols; c++) {
            const px = padX + c * colW;
            ctx.beginPath();
            ctx.arc(px, py, currentMode === 'vector_2d' ? 2.2 : 1.6, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Draw yarns per guide bar across active courses
        bars.forEach((b, bIdx) => {
          const is3D = currentMode === 'fabric_3d';
          const isVector = currentMode === 'vector_2d';

          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          for (let c = 0; c < cols - 1; c++) {
            if (bIdx === 2 && c % 2 === 1) continue; // Partial inlay/pattern spacing on GB3

            const drawPass = (pass: 'shadow' | 'body' | 'highlight') => {
              ctx.beginPath();
              for (let r = 0; r < Math.min(rows, activeCourses); r++) {
                const segFrac = Math.min(1, Math.max(0, activeCourses - r));
                const dir = r % 2 === 0 ? 1 : -1;
                const x0 = padX + (c + (r % 2 === 0 ? 0 : b.shiftAmp * 0.45)) * colW + (is3D ? b.zOffset * 0.5 : 0);
                const y0 = cssH - padY - r * rowH - (is3D ? b.zOffset * 0.35 : 0);
                const xMid = x0 + dir * colW * (b.shiftAmp === 0 ? 0.14 : 0.48 * Math.abs(b.shiftAmp));
                const yPeak = y0 - rowH * (0.62 + 0.18 * segFrac);
                const xEnd = padX + (c + ((r + 1) % 2 === 0 ? 0 : b.shiftAmp * 0.45)) * colW + (is3D ? b.zOffset * 0.5 : 0);
                const yEnd = cssH - padY - (r + segFrac) * rowH - (is3D ? b.zOffset * 0.35 : 0);

                if (r === 0) ctx.moveTo(x0, y0);
                if (isVector) {
                  ctx.lineTo(xMid, yPeak);
                  ctx.lineTo(xEnd, yEnd);
                } else {
                  ctx.bezierCurveTo(x0 - dir * 7, y0 - rowH * 0.45, xMid - dir * 6, yPeak - 4, xMid, yPeak);
                  ctx.bezierCurveTo(xMid + dir * 6, yPeak, xEnd, yEnd + 6, xEnd, yEnd);
                }
              }

              if (pass === 'shadow') {
                ctx.strokeStyle = 'rgba(5, 8, 16, 0.72)';
                ctx.lineWidth = b.width * (is3D ? 2.2 : 1.7);
              } else if (pass === 'body') {
                ctx.strokeStyle = b.color;
                ctx.lineWidth = isVector ? 2.0 : is3D ? b.width * 1.4 : b.width * 1.15;
              } else {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
                ctx.lineWidth = Math.max(1, b.width * 0.38);
              }
              ctx.stroke();
            };

            if (!isVector) drawPass('shadow');
            drawPass('body');
            if (is3D) drawPass('highlight');
          }
        });

        // Glowing active course scanline
        if (activeCourses < rows + 0.2) {
          const scanY = cssH - padY - Math.min(rows, activeCourses) * rowH;
          const grad = ctx.createLinearGradient(0, scanY - 12, 0, scanY + 12);
          grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
          grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.32)');
          grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(padX - 24, scanY - 12, cssW - padX * 2 + 48, 24);

          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(padX - 24, scanY);
          ctx.lineTo(cssW - padX + 24, scanY);
          ctx.stroke();
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const currentMeta = DEMO_SIM_MODES.find((m) => m.id === mode) || DEMO_SIM_MODES[0];
  const currentSec = Math.round(progress * 12);

  return (
    <section className="border-b border-[#253042] bg-[#10151F]/65">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="text-xs font-mono tracking-[0.12em] text-[#98C1D9] font-semibold mb-1">
              CANLI SİMÜLASYON ÖNİZLEMESİ
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-[#F1F5F9]">
              2D Kumaş, Vektör ve 3D Tarak Hareketlerini Saniyeler İçinde İzleyin
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-[#151B26] border border-[#324056] p-1 rounded-xl">
            {DEMO_SIM_MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#A7B7CC] hover:text-white hover:bg-[#293241]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Video-Player Frame */}
        <div className="rounded-2xl overflow-hidden border border-[#324056] bg-[#0E131D] shadow-2xl">
          <div className="relative aspect-[16/8.5] sm:aspect-[16/7.2] w-full">
            <canvas ref={canvasRef} className="w-full h-full block" />

            {/* Floating Mode Label */}
            <div className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-[#151B26]/90 border border-[#324056] text-xs flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-mono font-bold text-[#E0FBFC]">{currentMeta.label}</span>
              <span className="text-[#4F617B] hidden sm:inline">·</span>
              <span className="text-[#A7B7CC] hidden sm:inline">{currentMeta.caption}</span>
            </div>

            {!demoExpired && (
              <button
                type="button"
                onClick={onStartDemo}
                className="hidden sm:inline-flex absolute top-3 right-3 h-8 px-3 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-xs font-bold items-center gap-1.5 cursor-pointer transition-colors shadow-lg"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Stüdyoda Dene</span>
              </button>
            )}
          </div>

          {/* Video Transport Controls */}
          <div className="px-4 py-2.5 bg-[#151B26] border-t border-[#253042] flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              aria-label={isPlaying ? 'Duraklat' : 'Oynat'}
              className="w-8 h-8 rounded-lg bg-[#293241] hover:bg-[#3D5A80] text-[#E0FBFC] flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
            </button>
            <button
              type="button"
              onClick={() => {
                phaseRef.current = 0;
                setProgress(0);
              }}
              aria-label="Başa Sar"
              className="w-8 h-8 rounded-lg bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[#A7B7CC] hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <div className="flex-1 h-2 bg-[#0E131D] rounded-full overflow-hidden border border-[#253042]">
              <div
                className="h-full bg-gradient-to-r from-[#5B9BD5] via-[#98C1D9] to-[#6BA67E] transition-all duration-100"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>

            <span className="font-mono text-[11px] text-[#A7B7CC] tabular-nums shrink-0">
              00:{String(currentSec).padStart(2, '0')} / 00:12
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigate,
  onStartDemo,
  demoExpired = false,
  pricingCatalog,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>('sales');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);
    setSubmitting(true);
    try {
      await submitSupportTicket({
        name,
        email,
        company,
        phone,
        category,
        subject,
        message,
        source: 'landing',
      });
      setName('');
      setEmail('');
      setCompany('');
      setPhone('');
      setSubject('');
      setMessage('');
      setSubmitSuccess(
        'Mesajınız destek ekibimize ve süper yönetici paneline iletildi. En kısa sürede sizinle iletişime geçeceğiz.'
      );
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Mesaj gönderilirken bir hata oluştu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#151B26] text-[#F1F5F9]">
      {/* HERO SECTION — Pure Textile Engineering & Warp Knitting Craftsmanship */}
      <section className="border-b border-[#253042]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="text-xs font-mono tracking-[0.14em] text-[#98C1D9] font-semibold">
                ÇÖZGÜLÜ ÖRME DESEN, TAHAR VE ÜRETİM PLANLAMA PLATFORMU
              </div>

              <h1
                className="font-bold tracking-tight text-[#F1F5F9] leading-[1.08]"
                style={{ fontSize: 'clamp(2rem, 3.5vw, 3.25rem)' }}
              >
                Raşel ve Triko Tezgahları İçin Numune Öncesi Kusursuz Desen Mühendisliği
              </h1>

              <p className="text-base text-[#A7B7CC] leading-relaxed max-w-xl">
                Tezgaha çözgü leventi takmadan önce GB1–GB6 tarak hareketlerini, tahar dizilimlerini, dtex iplik kalınlıklarını ve iğne kancası ilmek bağlantılarını doğrudan üretim gerçekliğinde görün ve doğrulayın.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!demoExpired ? (
                  <button
                    type="button"
                    onClick={onStartDemo}
                    className="px-6 py-3.5 rounded-xl bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-sm font-bold transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>15 Dakikalık Demoyu Başlat</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('pricing')}
                    className="px-6 py-3.5 rounded-xl bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-sm font-bold transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <span>Üyelik Paketlerini İncele</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate('pricing')}
                  className="px-5 py-3.5 rounded-xl bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] text-sm font-semibold transition-colors cursor-pointer"
                >
                  Paketler &amp; Fiyatlandırma
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('wiki')}
                  className="px-4 py-3.5 rounded-xl bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#A7B7CC] hover:text-[#F1F5F9] text-sm font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Kullanım Kılavuzu</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#253042] text-xs">
                <div>
                  <div className="font-mono font-bold text-base text-[#E0FBFC]">GB1–GB6</div>
                  <div className="text-[#7C90AA] mt-0.5">Çok Taraklı Örme</div>
                </div>
                <div>
                  <div className="font-mono font-bold text-base text-[#E0FBFC]">E14–E40</div>
                  <div className="text-[#7C90AA] mt-0.5">Fayn &amp; İğne Hesabı</div>
                </div>
                <div>
                  <div className="font-mono font-bold text-base text-[#E0FBFC]">480 Kurs</div>
                  <div className="text-[#7C90AA] mt-0.5">Rack &amp; Sarfiyat Tablosu</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl overflow-hidden border border-[#324056] bg-[#1D2432]">
                <img
                  src={raschelLoomImg}
                  alt="Endüstriyel raşel çözgülü örme makinesi üretim hattı"
                  className="w-full aspect-video object-cover block"
                />
                <div className="px-4 py-3 border-t border-[#324056] bg-[#10151F] flex flex-wrap items-center justify-between gap-2 text-xs text-[#A7B7CC]">
                  <span className="font-medium text-[#E0FBFC]">
                    Raşel · Triko · Jakarlı Tül · Teknik Örme &amp; Halı Kumaşları
                  </span>
                  <span className="font-mono text-[#98C1D9] font-semibold">TMK TEKSTİL</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE SIMULATION VIDEO & ANIMATION SHOWCASE */}
      <SimulationVideoShowcase onStartDemo={onStartDemo} demoExpired={demoExpired} />

      {/* TEXTILE SHOWCASE GALLERY — Real Application & Fabric Structure Photos */}
      <section className="border-b border-[#253042] bg-[#10151F]/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="text-xs font-mono tracking-[0.12em] text-[#98C1D9] font-semibold mb-1">
                SEKTÖREL UYGULAMA ALANLARI
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-[#F1F5F9]">
                İplikten Bitmiş Kumaşa Tüm Örme Süreci Tek Stüdyoda
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-[#1D2432] border border-[#324056] rounded-2xl overflow-hidden flex flex-col">
              <img
                src={warpFabricImg}
                alt="Çözgülü örme spacer file ve kadife kumaş dokusu"
                className="w-full aspect-[4/3] object-cover block"
              />
              <div className="p-5 space-y-2 flex-1">
                <div className="text-xs font-mono text-[#98C1D9] font-semibold">
                  KUMAŞ DOKUSU &amp; İLMEK ANALİZİ
                </div>
                <h3 className="text-base font-bold text-[#F1F5F9]">
                  Tül, Kadife, Halı ve Teknik File Yapıları
                </h3>
                <p className="text-xs text-[#A7B7CC] leading-relaxed">
                  Kapalı ve açık ilmeklerin, gözenek açıklıklarının ve çok katmanlı lif kalınlıklarının kumaş yüzeyi üzerindeki gerçek etkisini üretim öncesi görün.
                </p>
              </div>
            </div>

            <div className="bg-[#1D2432] border border-[#324056] rounded-2xl overflow-hidden flex flex-col">
              <img
                src={yarnBeamsImg}
                alt="Çözgülü örme cağlığı ve polyester iplik bobinleri"
                className="w-full aspect-[4/3] object-cover block"
              />
              <div className="p-5 space-y-2 flex-1">
                <div className="text-xs font-mono text-[#98C1D9] font-semibold">
                  LEVENT &amp; HEDEF TEL PLANLAMA
                </div>
                <h3 className="text-base font-bold text-[#F1F5F9]">
                  Eşit Tel Dağıtımlı Tahar ve Cağlık Uyumu
                </h3>
                <p className="text-xs text-[#A7B7CC] leading-relaxed">
                  Elimizdeki çözgü leventindeki tel sayısına ve kumaş enine göre tüm taraklara eşit tel dağıtan tahar dizilimini saniyeler içinde hesaplayın.
                </p>
              </div>
            </div>

            <div className="bg-[#1D2432] border border-[#324056] rounded-2xl overflow-hidden flex flex-col">
              <img
                src={heroCadImg}
                alt="WARPKNITT tarak hareketleri ve ilmek bağlantı simülasyonu"
                className="w-full aspect-[4/3] object-cover block"
              />
              <div className="p-5 space-y-2 flex-1">
                <div className="text-xs font-mono text-[#98C1D9] font-semibold">
                  TARAK SALINIMI &amp; İĞNE HAREKETİ
                </div>
                <h3 className="text-base font-bold text-[#F1F5F9]">
                  İğne Kırmadan Güvenli Tezgah Başlangıcı
                </h3>
                <p className="text-xs text-[#A7B7CC] leading-relaxed">
                  GB1–GB6 tarak raylarının iğne aralarından geçişini adım adım takip edin; aşırı atlama ve tarak çakışmalarını henüz desen aşamasında yakalayın.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* TEXTILE ENGINEERING MODULES */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="text-xs font-mono tracking-[0.12em] text-[#98C1D9] font-semibold mb-1">
              TEKNİK YETENEKLER
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-[#F1F5F9]">
              Çözgülü Örme Fabrikaları ve Desen Odaları İçin Bütünleşik Araçlar
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-2xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#98C1D9]">
              <span className="font-mono text-xs font-semibold">01 · KUMAŞ &amp; İLMEK İNCELEME</span>
              <Layers className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              Gerçek dtex ve Katman Sırasıyla İlmek Yapısı
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Her tarağa ayrı dtex numarası, renk ve geçirgenlik tanımlayın. Ön yüz ilmek başları (overlap) ile arka yüz bağlantılarını (underlap) tek bir tarağı izole ederek kolayca doğrulayın.
            </p>
          </div>

          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-2xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#98C1D9]">
              <span className="font-mono text-xs font-semibold">02 · TARAK &amp; İĞNE UYUMU</span>
              <Cog className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              GB1–GB6 Tarak Rayları ve Kanca Yatırım Kontrolü
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Tarak raylarının yükseklik farkını, yanal kayma (shog) mesafesini ve kurs ilerleyişini canlı olarak izleyin. Makine operatörüne geçmeden önce tarak salınım emniyetinden emin olun.
            </p>
          </div>

          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-2xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#E0FBFC]">
              <span className="font-mono text-xs font-semibold">03 · ZİNCİR EDİTÖRÜ &amp; PLANLAYICI</span>
              <Sliders className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              Oran Korumalı Eşit Tel &amp; Taar Planlayıcı
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Standart zincir notasyonlarıyla desen yazın; yeni makine iğne sayısına geçerken tüm taraklara eşit tel dağıtan otomatik tahar planlamasıyla levent hazırlığını hızlandırın.
            </p>
          </div>

          <div className="bg-[#1D2432] border border-[#324056] hover:border-[#3D5A80] transition-colors rounded-2xl p-6 space-y-2.5">
            <div className="flex items-center justify-between text-[#EE6C4D]">
              <span className="font-mono text-xs font-semibold">04 · MAKİNE PROFİLİ &amp; ÜRETİM KARTI</span>
              <Table2 className="w-4 h-4" />
            </div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">
              Kesin İğne Hesabı, Rack Tansiyon ve Gramaj Analizi
            </h3>
            <p className="text-sm text-[#A7B7CC] leading-relaxed">
              Tezgah faynını (E14–E40), çalışma enini ve kesin toplam iğne sayısını kaydedin; 480 kurs (rack) iplik sarfiyatı, m² gramaj tahmini ve üretim raporlarını PDF/CSV olarak alın.
            </p>
          </div>
        </div>
      </section>

      {/* CONTACT & SUPPORT SECTION (#iletisim) */}
      <section id="iletisim" className="border-t border-[#253042] bg-[#10151F]/70 scroll-mt-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div>
                <div className="text-xs font-mono tracking-[0.12em] text-[#98C1D9] font-semibold mb-1.5">
                  İLETİŞİM &amp; TEKNİK DESTEK
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#F1F5F9] leading-tight">
                  Desen Odanız veya Tezgah Kurulumunuz İçin Bize Ulaşın
                </h2>
                <p className="text-sm text-[#A7B7CC] mt-3 leading-relaxed">
                  Özel fabrika lisanslaması, mevcut tezgahlarınıza göre makine profili tanımlama, tahar danışmanlığı veya teknik destek için mesaj bırakabilirsiniz. Tüm talepler doğrudan yönetici destek paneline düşer ve hızla yanıtlanır.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-4 rounded-xl bg-[#1D2432] border border-[#324056] flex items-start gap-3">
                  <Mail className="w-4 h-4 text-[#98C1D9] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[#F1F5F9]">Doğrudan Destek &amp; Lisans E-postası</div>
                    <div className="font-mono text-[#E0FBFC] mt-0.5">
                      {pricingCatalog.supportEmail || 'msafakkus@gmail.com'}
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#1D2432] border border-[#324056] flex items-start gap-3">
                  <Building2 className="w-4 h-4 text-[#98C1D9] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[#F1F5F9]">Kurumsal Uygulama &amp; Eğitim</div>
                    <div className="text-[#A7B7CC] mt-0.5 leading-relaxed">
                      Raşel ve triko desen departmanlarınız için çok kullanıcılı hesap kurulumu ve ekip eğitimi.
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#1D2432] border border-[#324056] flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-[#EE6C4D] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[#F1F5F9]">Hesap İçi Canlı Yanıt Takibi</div>
                    <div className="text-[#A7B7CC] mt-0.5 leading-relaxed">
                      Üye girişi yaptıktan sonra Ayarlar &gt; Destek Taleplerim ekranından gönderdiğiniz mesajları ve yönetici yanıtlarını canlı takip edebilirsiniz.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="lg:col-span-7 bg-[#1D2432] border border-[#324056] rounded-2xl p-6 sm:p-8 space-y-4"
            >
              <div className="border-b border-[#253042] pb-3">
                <h3 className="text-lg font-bold text-[#F1F5F9]">Destek &amp; İletişim Formu</h3>
                <p className="text-xs text-[#A7B7CC] mt-0.5">
                  Formu doldurduğunuzda talebiniz anında süper yönetici destek kutusuna iletilir.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">Ad Soyad *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Örn. Mehmet Kaya"
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">E-posta Adresi *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@tekstil.com"
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">Firma / Fabrika Adı</label>
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Örn. Anadolu Örme Tekstil A.Ş."
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">Telefon</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="05XX XXX XX XX"
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">Talep Türü</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 text-sm text-[#F1F5F9] focus:outline-none"
                  >
                    {(Object.entries(SUPPORT_CATEGORY_LABELS) as [SupportTicket['category'], string][]).map(
                      ([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#A7B7CC] mb-1.5">Konu *</label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Örn. Kurumsal Paket veya Desen Desteği"
                    className="w-full h-10 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-semibold text-[#A7B7CC] mb-1.5">Mesajınız *</label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Makine tipiniz (Raşel/Triko), fayn değeri, kullanıcı sayınız veya sorunuz hakkında bilgi yazın..."
                  className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg p-3.5 text-sm text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none resize-none"
                />
              </div>

              {submitError && (
                <div className="p-3.5 rounded-lg bg-rose-950/50 border border-rose-800/80 text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {submitSuccess && (
                <div className="p-3.5 rounded-lg bg-emerald-950/50 border border-emerald-800/80 text-emerald-200 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{submitSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-5 rounded-xl bg-[#EE6C4D] hover:bg-[#E05A3B] disabled:opacity-60 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Mesajı Gönder</span>
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* QUIET FOOTER */}
      <footer className="border-t border-[#253042] bg-[#10151F]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#7C90AA]">
          <div className="font-semibold text-[#A7B7CC]">
            WARPKNITT · Çözgülü Örme Desen Tasarım ve Üretim Planlama Platformu
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => onNavigate('pricing')} className="hover:text-[#F1F5F9] cursor-pointer transition-colors">
              Fiyatlandırma
            </button>
            <button type="button" onClick={() => onNavigate('wiki')} className="hover:text-[#F1F5F9] cursor-pointer transition-colors">
              Kullanım Kılavuzu
            </button>
            <a href="#iletisim" className="hover:text-[#F1F5F9] transition-colors">
              İletişim
            </a>
            <button type="button" onClick={() => onNavigate('login')} className="hover:text-[#F1F5F9] cursor-pointer transition-colors">
              Üye Girişi
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
