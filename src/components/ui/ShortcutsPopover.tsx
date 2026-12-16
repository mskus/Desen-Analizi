import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, X } from 'lucide-react';
import { ActiveTab } from '../../types';
import {
  GLOBAL_SHORTCUTS,
  PAGE_SHORTCUTS,
  ShortcutGroup,
  getAllShortcutGroups,
} from '../../data/keyboardShortcuts';

interface ShortcutsPopoverProps {
  activeTab: ActiveTab;
}

type ScopeView = 'page' | 'global' | 'all';

export const ShortcutsPopover: React.FC<ShortcutsPopoverProps> = ({ activeTab }) => {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<ScopeView>('page');
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Reset to current page view whenever activeTab changes
  useEffect(() => {
    setScope('page');
  }, [activeTab]);

  // Global '?' shortcut to toggle the contextual shortcuts guide
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (isEditing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '?') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const currentPageGroup: ShortcutGroup = PAGE_SHORTCUTS[activeTab] || GLOBAL_SHORTCUTS;

  const groupsToDisplay: ShortcutGroup[] =
    scope === 'page'
      ? [currentPageGroup]
      : scope === 'global'
      ? [GLOBAL_SHORTCUTS]
      : getAllShortcutGroups();

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`${currentPageGroup.title} Klavye Kısayolları (?)`}
        className={`h-8 px-2 sm:px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
          open
            ? 'bg-[#3D5A80] border-[#98C1D9]/70 text-[#E0FBFC]'
            : 'bg-[#293241] hover:bg-[#323E52] border-[#324056] text-[#F1F5F9]'
        }`}
      >
        <Keyboard className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
        <span className="hidden xl:inline">Kısayollar</span>
        <kbd className="hidden 2xl:inline px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#151B26] border border-[#324056] text-[#A7B7CC]">
          ?
        </kbd>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Klavye Kısayolları"
          className="fixed sm:absolute right-2 sm:right-0 top-14 sm:top-[calc(100%+8px)] w-[calc(100vw-16px)] sm:w-[420px] max-h-[78vh] flex flex-col bg-[#1D2432] border border-[#324056] rounded-xl shadow-2xl z-50 overflow-hidden wk-animate-popover"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-[#253042] bg-[#151B26]/80 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-[#98C1D9] shrink-0" />
                <h3 className="text-sm font-bold text-[#F1F5F9] truncate">
                  {scope === 'page'
                    ? `${currentPageGroup.title} Kısayolları`
                    : scope === 'global'
                    ? 'Genel Stüdyo Kısayolları'
                    : 'Tüm Klavye Kısayolları'}
                </h3>
              </div>
              <p className="text-[11px] text-[#A7B7CC] mt-0.5 truncate">
                {scope === 'page'
                  ? currentPageGroup.subtitle
                  : scope === 'global'
                  ? GLOBAL_SHORTCUTS.subtitle
                  : 'Aktif sayfa ve diğer modüllerin tam klavye rehberi'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Kısayolları kapat"
              className="w-7 h-7 rounded-lg bg-[#293241] hover:bg-[#323E52] text-[#A7B7CC] hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Scope Segmented Switcher */}
          <div className="px-3.5 py-2 border-b border-[#253042] flex items-center justify-between gap-2 bg-[#19202D]">
            <div className="inline-flex items-center gap-1 p-0.5 bg-[#151B26] border border-[#324056] rounded-lg">
              {(
                [
                  { id: 'page', label: 'Bu Sayfa' },
                  { id: 'global', label: 'Genel' },
                  { id: 'all', label: 'Tümü' },
                ] as { id: ScopeView; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setScope(tab.id)}
                  className={`h-6.5 px-2.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    scope === tab.id
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#A7B7CC] hover:text-[#F1F5F9]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] font-mono text-[#7C90AA] tabular-nums whitespace-nowrap">
              {groupsToDisplay.reduce((sum, g) => sum + g.items.length, 0)} kısayol
            </span>
          </div>

          {/* Animated Shortcut List */}
          <div
            key={`${activeTab}-${scope}`}
            className="flex-1 overflow-y-auto p-3.5 space-y-4"
          >
            {groupsToDisplay.map((group, gIdx) => (
              <div key={group.id} className="space-y-1.5">
                {scope === 'all' && (
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#98C1D9] pb-1 border-b border-[#253042]">
                    <span>{group.title}</span>
                    {group.tab === activeTab && (
                      <span className="text-[10px] font-mono text-emerald-300">Aktif Sayfa</span>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  {group.items.map((item, idx) => {
                    const delayMs = Math.min(260, (gIdx * 4 + idx) * 24);
                    return (
                      <div
                        key={`${group.id}-${idx}`}
                        style={{ animationDelay: `${delayMs}ms` }}
                        className="wk-shortcut-item flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg bg-[#151B26] hover:bg-[#242E40] border border-[#253042] hover:border-[#3D5A80]/70 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F1F5F9] leading-snug">
                            {item.action}
                          </div>
                          {item.detail && (
                            <div className="text-[11px] text-[#A7B7CC] leading-snug mt-0.5">
                              {item.detail}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.keys.map((k, kIdx) => (
                            <React.Fragment key={kIdx}>
                              {kIdx > 0 && k !== '–' && item.keys[kIdx - 1] !== '–' && (
                                <span className="text-[10px] text-[#7C90AA] font-mono">+</span>
                              )}
                              {k === '–' ? (
                                <span className="text-[10px] text-[#7C90AA] font-mono px-0.5">–</span>
                              ) : (
                                <kbd className="min-w-[24px] h-6 px-1.5 inline-flex items-center justify-center rounded-md bg-[#293241] border border-[#3B4C66] border-b-2 text-[11px] font-mono font-bold text-[#E0FBFC] shadow-xs whitespace-nowrap">
                                  {k}
                                </kbd>
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Quiet Footer */}
          <div className="px-4 py-2 border-t border-[#253042] bg-[#151B26]/70 flex items-center justify-between text-[11px] text-[#7C90AA]">
            <span>İpucu: İstediğiniz zaman ? tuşuna basın</span>
            <span className="font-mono">Esc kapatır</span>
          </div>
        </div>
      )}
    </div>
  );
};
