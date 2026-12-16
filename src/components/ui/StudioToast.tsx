import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Sparkles,
  X,
} from 'lucide-react';

export type StudioToastTone = 'success' | 'info' | 'warning' | 'error';

export interface StudioToastItem {
  id: string;
  title?: string;
  message: string;
  tone: StudioToastTone;
  durationMs: number;
}

interface StudioToastStackProps {
  toasts: StudioToastItem[];
  onDismiss: (id: string) => void;
}

const TONE_STYLES: Record<
  StudioToastTone,
  {
    container: string;
    iconColor: string;
    progressBar: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  success: {
    container: 'bg-[#17212E]/95 border-emerald-500/45 text-[#ECFEF5]',
    iconColor: 'text-emerald-400',
    progressBar: 'bg-emerald-400/80',
    Icon: CheckCircle2,
  },
  info: {
    container: 'bg-[#17212E]/95 border-[#98C1D9]/45 text-[#E0FBFC]',
    iconColor: 'text-[#98C1D9]',
    progressBar: 'bg-[#98C1D9]/80',
    Icon: Sparkles,
  },
  warning: {
    container: 'bg-[#221D16]/95 border-amber-500/50 text-amber-100',
    iconColor: 'text-amber-400',
    progressBar: 'bg-amber-400/85',
    Icon: AlertTriangle,
  },
  error: {
    container: 'bg-[#24161B]/95 border-rose-500/55 text-rose-100',
    iconColor: 'text-rose-400',
    progressBar: 'bg-rose-400/85',
    Icon: Info,
  },
};

export const StudioToastStack: React.FC<StudioToastStackProps> = ({
  toasts,
  onDismiss,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed top-14 right-3 sm:right-4 z-[80] flex flex-col gap-2 w-[min(360px,calc(100vw-24px))] pointer-events-none"
    >
      {toasts.map((toast) => {
        const style = TONE_STYLES[toast.tone];
        const Icon = style.Icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto relative overflow-hidden rounded-xl border shadow-2xl backdrop-blur-md wk-toast-in ${style.container}`}
          >
            <div className="px-3.5 py-2.5 flex items-start gap-2.5">
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.iconColor}`} />
              <div className="flex-1 min-w-0">
                {toast.title && (
                  <div className="text-xs font-bold leading-snug">{toast.title}</div>
                )}
                <div className="text-xs opacity-90 leading-relaxed break-words">
                  {toast.message}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Bildirimi kapat"
                className="w-6 h-6 rounded-md hover:bg-white/10 inline-flex items-center justify-center shrink-0 opacity-75 hover:opacity-100 transition-opacity cursor-pointer wk-press"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-[2px] w-full bg-white/10">
              <div
                className={`h-full w-full wk-toast-progress ${style.progressBar}`}
                style={{ animationDuration: `${toast.durationMs}ms` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
