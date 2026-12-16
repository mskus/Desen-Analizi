import React, { useCallback, useEffect, useState } from 'react';
import { ActiveTab } from '../../types';
import { ArrowLeft, ArrowRight, Check, Compass, X } from 'lucide-react';

export const WK_TOUR_STORAGE_KEY = 'wk_tour_completed';

interface TourStepConfig {
  id: string;
  target: string; // data-tour attribute value
  title: string;
  description: string;
  ensureTab?: ActiveTab;
}

const TOUR_STEPS: TourStepConfig[] = [
  {
    id: 'top-bar',
    target: 'top-bar',
    title: 'CAD Komuta Merkezi & Hızlı Geçiş',
    description:
      'Aktif desen adına tıklayarak son desenler arasında anında geçiş yapabilir, desen adını düzenleyebilir veya her sekmeden Geri Al / İleri Al (Ctrl+Z / Ctrl+Y) kullanabilirsiniz.',
  },
  {
    id: 'left-rail',
    target: 'left-rail',
    title: 'Modül Gezinme Çubuğu',
    description:
      'Simülasyon, Editör, 4 Adımlı Tablo, Hedef Tel, Makine Profili, Taraklar ve Teknik Analiz ekranlarına tek tıkla geçin.',
  },
  {
    id: 'sim-modes',
    target: 'sim-modes',
    title: '2D / 3D Görünüm & Makro Araçları',
    description:
      'Kumaş 2D, Vektör 2D, 3D Kumaş ve 3D Tarak görünümlerini değiştirin; Makro odak ve 4x Büyüteç ile ilmek detaylarını yakından inceleyin.',
    ensureTab: 'simulation',
  },
  {
    id: 'advisor-badge',
    target: 'advisor-badge',
    title: 'Akıllı Mühendislik Asistanı',
    description:
      'Canlı sağlık rozeti devir, tansiyon, rapor sınırı ve tarak çakışmalarını sürekli denetler. Tıklayarak tek tıkla otomatik düzeltme uygulayabilirsiniz.',
  },
  {
    id: 'save-export',
    target: 'save-export',
    title: 'Kaydet, Versiyon & Teknik PDF',
    description:
      'Çalışmanızı kaydedin (Ctrl+S), yeni varyant oluşturun veya üretime hazır detaylı teknik PDF ile JSON/CSV çıktıları alın.',
  },
];

interface SpotlightTourOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: ActiveTab;
  onSwitchTab: (tab: ActiveTab) => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const SpotlightTourOverlay: React.FC<SpotlightTourOverlayProps> = ({
  isOpen,
  onClose,
  activeTab,
  onSwitchTab,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);

  const currentStep = TOUR_STEPS[stepIndex] || TOUR_STEPS[0];

  const markCompletedAndClose = useCallback(() => {
    try {
      window.localStorage.setItem(WK_TOUR_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setStepIndex(0);
    onClose();
  }, [onClose]);

  const measureTarget = useCallback(() => {
    if (!isOpen || !currentStep) return;
    const el = document.querySelector<HTMLElement>(`[data-tour="${currentStep.target}"]`);
    if (!el) {
      setTargetRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      setTargetRect(null);
      return;
    }
    const pad = 6;
    setTargetRect({
      top: Math.max(4, rect.top - pad),
      left: Math.max(4, rect.left - pad),
      width: Math.min(window.innerWidth - 8, rect.width + pad * 2),
      height: Math.min(window.innerHeight - 8, rect.height + pad * 2),
    });
  }, [isOpen, currentStep]);

  // If the step needs a specific tab (e.g. simulation for sim-modes), switch smoothly
  useEffect(() => {
    if (!isOpen || !currentStep) return;
    if (currentStep.ensureTab && activeTab !== currentStep.ensureTab) {
      onSwitchTab(currentStep.ensureTab);
    }
  }, [isOpen, currentStep, activeTab, onSwitchTab]);

  useEffect(() => {
    if (!isOpen) return;
    const raf1 = requestAnimationFrame(() => measureTarget());
    const timer = window.setTimeout(() => measureTarget(), 140);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        markCompletedAndClose();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        setStepIndex((prev) => {
          if (prev >= TOUR_STEPS.length - 1) {
            markCompletedAndClose();
            return 0;
          }
          return prev + 1;
        });
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      cancelAnimationFrame(raf1);
      window.clearTimeout(timer);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, measureTarget, markCompletedAndClose, stepIndex, activeTab]);

  if (!isOpen) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  // Compute safe tooltip card position
  const tooltipWidth = Math.min(350, typeof window !== 'undefined' ? window.innerWidth - 24 : 350);
  const tooltipStyle: React.CSSProperties = (() => {
    if (!targetRect || typeof window === 'undefined') {
      return {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: tooltipWidth,
      };
    }

    // If spotlight is the left rail (tall vertical bar on left), place card to its right
    if (currentStep.target === 'left-rail' && targetRect.left < 140 && window.innerWidth >= 640) {
      return {
        top: Math.min(window.innerHeight - 230, Math.max(76, targetRect.top + 36)),
        left: Math.min(window.innerWidth - tooltipWidth - 12, targetRect.left + targetRect.width + 14),
        width: tooltipWidth,
      };
    }

    const belowSpace = window.innerHeight - (targetRect.top + targetRect.height);
    const placeBelow = belowSpace >= 210;
    const rawTop = placeBelow
      ? targetRect.top + targetRect.height + 12
      : Math.max(16, targetRect.top - 200);
    const rawLeft = Math.max(
      12,
      Math.min(
        window.innerWidth - tooltipWidth - 12,
        targetRect.left + targetRect.width / 2 - tooltipWidth / 2
      )
    );

    return {
      top: rawTop,
      left: rawLeft,
      width: tooltipWidth,
    };
  })();

  return (
    <div
      className="fixed inset-0 z-[90] pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Etkileşimli Ekran Turu"
    >
      {/* Dimmed backdrop when no target rect found */}
      {!targetRect && (
        <div
          className="fixed inset-0 bg-[#080C14]/75 backdrop-blur-[1px] wk-animate-fade"
          onClick={markCompletedAndClose}
        />
      )}

      {/* Spotlight highlight box with 9999px dark shadow mask */}
      {targetRect && (
        <div
          aria-hidden="true"
          className="fixed rounded-xl border-2 border-[#98C1D9] pointer-events-none transition-all duration-300 ease-out"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            boxShadow:
              '0 0 0 9999px rgba(8, 12, 20, 0.72), 0 0 24px rgba(152, 193, 217, 0.45)',
          }}
        />
      )}

      {/* Step Tooltip Card */}
      <div
        style={tooltipStyle}
        className="fixed bg-[#1B2332]/98 backdrop-blur-md border border-[#98C1D9]/55 rounded-2xl shadow-2xl p-4 space-y-3 text-xs wk-modal-scale"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#98C1D9] tabular-nums">
            <Compass className="w-3.5 h-3.5" />
            <span>
              Adım {stepIndex + 1} / {TOUR_STEPS.length}
            </span>
          </span>
          <button
            type="button"
            onClick={markCompletedAndClose}
            className="text-[11px] font-semibold text-[#8EA2BA] hover:text-white inline-flex items-center gap-1 cursor-pointer wk-press"
          >
            <span>Atla</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Step Progress Dots */}
        <div className="flex items-center gap-1.5">
          {TOUR_STEPS.map((s, idx) => (
            <span
              key={s.id}
              className={`h-1 flex-1 rounded-full transition-colors ${
                idx <= stepIndex ? 'bg-[#98C1D9]' : 'bg-[#2A3548]'
              }`}
            />
          ))}
        </div>

        <div className="space-y-1">
          <h3 className="text-sm font-bold text-[#F1F5F9]">{currentStep.title}</h3>
          <p className="text-xs text-[#C8D5E5] leading-relaxed">
            {currentStep.description}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
            disabled={isFirst}
            className="h-8 px-2.5 rounded-lg bg-[#253042] hover:bg-[#323E52] disabled:opacity-35 text-[#E2ECF5] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed wk-press"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Geri</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isLast) {
                markCompletedAndClose();
              } else {
                setStepIndex((prev) => prev + 1);
              }
            }}
            className="h-8 px-3.5 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] font-bold inline-flex items-center gap-1.5 cursor-pointer wk-press"
          >
            {isLast ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Turu Bitir</span>
              </>
            ) : (
              <>
                <span>İleri</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
