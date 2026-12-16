import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * Shared WARPKNITT Studio Design System Primitives
 * Palette Foundation:
 *   Primary Steel Blue : #3D5A80
 *   Secondary Mist Blue: #98C1D9
 *   Light Cyan         : #E0FBFC
 *   Accent Coral       : #EE6C4D
 *   Dark Navy          : #293241
 */

interface StudioPageHeaderProps {
  title: string;
  subtitle?: string;
  meta?: React.ReactNode;
  metaItems?: Array<string | React.ReactNode>;
  actions?: React.ReactNode;
  className?: string;
}

export const StudioPageHeader: React.FC<StudioPageHeaderProps> = ({
  title,
  subtitle,
  meta,
  metaItems = [],
  actions,
  className = '',
}) => {
  const validMeta = metaItems.filter((item) => item !== null && item !== undefined && item !== '');

  return (
    <header
      className={`flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-[#324056]/80 ${className}`}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="font-display text-lg sm:text-xl font-bold text-[#F1F5F9] tracking-tight">
            {title}
          </h1>
          {validMeta.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#98C1D9] tabular-nums">
              {validMeta.map((item, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && (
                    <span className="text-[#4E617C]" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className={idx === 0 ? 'text-[#E0FBFC] font-medium' : ''}>{item}</span>
                </React.Fragment>
              ))}
            </div>
          )}
          {meta && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#98C1D9] tabular-nums">
              {meta}
            </div>
          )}
        </div>
        {subtitle && <p className="text-xs text-[#A7B7CC] max-w-2xl leading-relaxed">{subtitle}</p>}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  );
};

interface StudioPanelProps {
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}

export const StudioPanel: React.FC<StudioPanelProps> = ({
  children,
  className = '',
  elevated = false,
}) => (
  <section
    className={`rounded-xl border ${
      elevated
        ? 'bg-[#293241] border-[#3D5A80]/60'
        : 'bg-[#1D2432] border-[#324056]'
    } ${className}`}
  >
    {children}
  </section>
);

export type StudioButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
export type StudioButtonSize = 'xs' | 'sm' | 'md';

interface StudioButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: StudioButtonVariant;
  size?: StudioButtonSize;
}

const BUTTON_VARIANT_STYLES: Record<StudioButtonVariant, string> = {
  primary:
    'bg-[#3D5A80] hover:bg-[#4A6C96] active:bg-[#334D6E] text-[#E0FBFC] border border-[#5477A3]/60',
  accent:
    'bg-[#EE6C4D] hover:bg-[#F27D60] active:bg-[#D95A3C] text-white border border-[#F5957D]/40',
  secondary:
    'bg-[#293241] hover:bg-[#323E52] active:bg-[#232B38] text-[#E2ECF5] border border-[#3B4C66]',
  ghost:
    'bg-transparent hover:bg-[#293241] text-[#A7B7CC] hover:text-[#E0FBFC] border border-transparent',
  danger:
    'bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-700/70',
};

const BUTTON_SIZE_STYLES: Record<StudioButtonSize, string> = {
  xs: 'h-7 px-2 text-xs rounded-lg gap-1.5',
  sm: 'h-8 px-2.5 text-xs rounded-lg gap-1.5',
  md: 'h-9 px-3.5 text-sm rounded-lg gap-2',
};

export const StudioButton: React.FC<StudioButtonProps> = ({
  variant = 'secondary',
  size = 'sm',
  className = '',
  type = 'button',
  ...props
}) => (
  <button
    type={type}
    className={`inline-flex items-center justify-center font-semibold wk-press whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${BUTTON_VARIANT_STYLES[variant]} ${BUTTON_SIZE_STYLES[size]} ${className}`}
    {...props}
  />
);

interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

interface StudioSegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
  fullWidth?: boolean;
}

export function StudioSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
  fullWidth = false,
}: StudioSegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`${
        fullWidth ? 'flex w-full' : 'inline-flex'
      } items-center gap-1 p-1 bg-[#151B26] border border-[#324056] rounded-xl overflow-x-auto no-scrollbar ${className}`}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`${
              fullWidth ? 'flex-1' : ''
            } min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold wk-press inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-[#3D5A80] text-[#E0FBFC] shadow-xs'
                : 'text-[#A7B7CC] hover:text-[#F1F5F9] hover:bg-[#293241]/70'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {opt.badge !== undefined && opt.badge !== '' && (
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  active ? 'text-[#E0FBFC]/90' : 'text-[#7C90AA]'
                }`}
              >
                ({opt.badge})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface MobileBottomSheetProps {
  isOpen?: boolean;
  open?: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const MobileBottomSheet: React.FC<MobileBottomSheetProps> = ({
  isOpen,
  open,
  onClose,
  title,
  subtitle,
  children,
}) => {
  const visible = Boolean(isOpen ?? open);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, onClose]);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0B1018]/80 backdrop-blur-xs wk-animate-fade"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[85vh] bg-[#1D2432]/98 backdrop-blur-md border-t sm:border border-[#3D5A80]/60 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden wk-modal-scale pb-safe"
      >
        <div className="flex items-center justify-center pt-2 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-[#4E617C]" />
        </div>
        <div className="px-4 py-3 border-b border-[#324056] bg-[#293241]/70 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-[#F1F5F9] truncate">{title}</h2>
            {subtitle && (
              <p className="text-[11px] text-[#98C1D9] truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#151B26] border border-[#324056] text-[#A7B7CC] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-[#324056]/70">
          {children}
        </div>
      </div>
    </div>
  );
};

interface CadSidebarSectionProps {
  title?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const CadSidebarSection: React.FC<CadSidebarSectionProps> = ({
  title,
  right,
  children,
  className = '',
}) => (
  <div className={`p-2.5 space-y-1.5 ${className}`}>
    {(title || right) && (
      <div className="flex items-center justify-between gap-2">
        {title && <span className="text-xs font-semibold text-[#98C1D9]">{title}</span>}
        {right && <div className="shrink-0">{right}</div>}
      </div>
    )}
    {children}
  </div>
);

interface CadWorkspaceLayoutProps {
  title: string;
  subtitle?: string;
  meta?: React.ReactNode;
  sidebar?: React.ReactNode | null;
  mobileTriggerLabel?: string;
  topStrip?: React.ReactNode;
  children: React.ReactNode;
  defaultCollapsed?: boolean;
  sidebarWidthClass?: string;
  className?: string;
}

export const CadWorkspaceLayout: React.FC<CadWorkspaceLayoutProps> = ({
  title,
  subtitle,
  meta,
  sidebar,
  mobileTriggerLabel = 'Araçlar & Ayarlar',
  topStrip,
  children,
  defaultCollapsed = false,
  sidebarWidthClass = 'lg:w-[244px] xl:w-[254px]',
  className = '',
}) => {
  const [collapsed, setCollapsed] = React.useState(defaultCollapsed);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const hasSidebar = Boolean(sidebar);

  return (
    <div className={`w-full max-w-none px-2 sm:px-3 py-2 space-y-2 ${className}`}>
      {topStrip}

      {/* Mobile / Tablet compact CAD trigger bar (< lg) */}
      {hasSidebar && (
        <div className="flex lg:hidden items-center justify-between gap-2 bg-[#1D2432] border border-[#324056] rounded-xl px-2.5 py-1.5">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-[#F1F5F9] truncate">{title}</div>
            {meta && <div className="text-[11px] font-mono text-[#98C1D9] truncate tabular-nums">{meta}</div>}
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="h-8 px-2.5 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <svg
              className="w-3.5 h-3.5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="21" y1="4" x2="14" y2="4" />
              <line x1="10" y1="4" x2="3" y2="4" />
              <line x1="21" y1="12" x2="12" y2="12" />
              <line x1="8" y1="12" x2="3" y2="12" />
              <line x1="21" y1="20" x2="16" y2="20" />
              <line x1="12" y1="20" x2="3" y2="20" />
              <line x1="14" y1="2" x2="14" y2="6" />
              <line x1="8" y1="10" x2="8" y2="14" />
              <line x1="16" y1="18" x2="16" y2="22" />
            </svg>
            <span>{mobileTriggerLabel}</span>
          </button>
        </div>
      )}

      {/* Desktop CAD split: Optional left collapsible inspector sidebar + Right full-bleed workspace */}
      {hasSidebar ? (
        <div className="flex flex-col lg:flex-row items-start gap-2.5">
          {collapsed ? (
            <aside className="hidden lg:flex flex-col items-center py-2 px-1 w-9 shrink-0 bg-[#1D2432] border border-[#324056] rounded-xl lg:h-[calc(100vh-64px)] lg:sticky lg:top-[56px]">
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                title={`${title} Panelini Aç`}
                className="w-7 h-7 rounded-lg bg-[#293241] hover:bg-[#3D5A80] text-[#E0FBFC] flex items-center justify-center cursor-pointer transition-colors"
              >
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="18" height="18" x="3" y="3" rx="2" />
                  <path d="M9 3v18" />
                  <path d="m14 9 3 3-3 3" />
                </svg>
              </button>
              <span
                className="mt-4 text-[11px] font-semibold text-[#98C1D9] tracking-wide select-none"
                style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
              >
                {title}
              </span>
            </aside>
          ) : (
            <aside
              className={`hidden lg:flex lg:flex-col ${sidebarWidthClass} shrink-0 bg-[#1D2432] border border-[#324056] rounded-xl lg:h-[calc(100vh-64px)] lg:sticky lg:top-[56px] overflow-hidden`}
            >
              {/* CAD Inspector Header */}
              <div className="px-3 py-2 bg-[#293241]/80 border-b border-[#324056] flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#F1F5F9] truncate">{title}</div>
                  {meta ? (
                    <div className="text-[11px] font-mono text-[#98C1D9] truncate tabular-nums mt-0.5">
                      {meta}
                    </div>
                  ) : subtitle ? (
                    <div className="text-[11px] text-[#A7B7CC] truncate mt-0.5">{subtitle}</div>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => setCollapsed(true)}
                  title="Sol Paneli Daralt"
                  className="w-7 h-7 rounded-md bg-[#151B26] hover:bg-[#323E52] border border-[#324056] text-[#98C1D9] hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <svg
                    className="w-3.5 h-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect width="18" height="18" x="3" y="3" rx="2" />
                    <path d="M9 3v18" />
                    <path d="m16 15-3-3 3-3" />
                  </svg>
                </button>
              </div>

              {/* Scrollable stacked CAD tool sections */}
              <div className="flex-1 overflow-y-auto divide-y divide-[#324056]/80">
                {sidebar}
              </div>
            </aside>
          )}

          {/* Right Main CAD Content Viewport */}
          <div className="flex-1 min-w-0 w-full">{children}</div>
        </div>
      ) : (
        <div className="w-full min-w-0">{children}</div>
      )}

      {/* Mobile / Tablet Bottom Sheet */}
      {hasSidebar && (
        <MobileBottomSheet
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          title={title}
          subtitle={subtitle}
        >
          <div className="divide-y divide-[#324056]/80">{sidebar}</div>
        </MobileBottomSheet>
      )}
    </div>
  );
};

