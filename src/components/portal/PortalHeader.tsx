import React, { useState } from 'react';
import { PortalView, UserProfile } from '../../types';
import { Menu, X, Play, LogIn, ArrowRight, ShieldCheck } from 'lucide-react';

interface PortalHeaderProps {
  activeView: PortalView;
  onNavigate: (view: PortalView) => void;
  onStartDemo: () => void;
  isDemoActive: boolean;
  demoRemainingLabel?: string;
  userProfile: UserProfile | null;
  canEnterCad: boolean;
  onEnterCad: () => void;
  brandName?: string;
  logoUrl?: string;
}

export const PortalHeader: React.FC<PortalHeaderProps> = ({
  activeView,
  onNavigate,
  onStartDemo,
  isDemoActive,
  demoRemainingLabel,
  userProfile,
  canEnterCad,
  onEnterCad,
  brandName = 'WARPKNITT',
  logoUrl,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: { id: PortalView; label: string }[] = [
    { id: 'landing', label: 'Ana Sayfa' },
    { id: 'pricing', label: 'Fiyatlandırma' },
    { id: 'wiki', label: 'Kullanım Kılavuzu' },
  ];

  const isMemberSignedIn = Boolean(userProfile);

  const handleContactJump = () => {
    setMobileMenuOpen(false);
    if (activeView !== 'landing') {
      onNavigate('landing');
      window.setTimeout(() => {
        document.getElementById('iletisim')?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
    } else {
      document.getElementById('iletisim')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-[#293241]/95 backdrop-blur-md border-b border-[#324056]">
      <div className="max-w-7xl mx-auto px-3 sm:px-5 h-12 flex items-center justify-between gap-3">
        {/* Left: Brand Wordmark */}
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            onNavigate('landing');
          }}
          className="text-sm font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#98C1D9] rounded-md px-1 py-0.5"
        >
          <span className="w-6 h-6 rounded-md bg-[#3D5A80] border border-[#98C1D9]/35 flex items-center justify-center text-[#E0FBFC] font-mono text-[11px] font-bold overflow-hidden">
            {logoUrl ? (
              <img src={logoUrl} alt={brandName} className="w-5 h-5 object-contain" />
            ) : (
              brandName.trim().slice(0, 2).toUpperCase() || 'WK'
            )}
          </span>
          <span className="tracking-wide">{brandName || 'WARPKNITT'}</span>
        </button>

        {/* Center: Clean Textile Portal Navigation */}
        <nav className="hidden md:flex items-center gap-0.5" aria-label="Portal menüsü">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`h-8 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#E0FBFC] bg-[#3D5A80] border border-[#98C1D9]/30'
                    : 'text-[#A7B7CC] hover:text-[#F1F5F9] hover:bg-[#323E52]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleContactJump}
            className="h-8 px-3 rounded-md text-xs font-semibold text-[#A7B7CC] hover:text-[#F1F5F9] hover:bg-[#323E52] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            İletişim
          </button>
          {userProfile && (userProfile.role === 'super_admin' || userProfile.role === 'admin') && (
            <>
              <span className="h-4 w-px bg-[#324056] mx-1" aria-hidden="true" />
              <button
                type="button"
                onClick={onEnterCad}
                className="h-8 px-3 rounded-md text-xs font-semibold text-[#98C1D9] hover:text-[#E0FBFC] hover:bg-[#323E52] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Yönetim</span>
              </button>
            </>
          )}
        </nav>

        {/* Right: Member Sign-in + Demo / Workspace action */}
        <div className="flex items-center gap-1.5 shrink-0">
          {canEnterCad && (
            <button
              type="button"
              onClick={onEnterCad}
              className="hidden sm:flex h-8 px-3 rounded-md bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-xs font-semibold transition-colors items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="tabular-nums">
                {isDemoActive && demoRemainingLabel
                  ? `Demo (${demoRemainingLabel})`
                  : 'Tasarım Stüdyosu'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}

          {!canEnterCad && (
            <button
              type="button"
              onClick={onStartDemo}
              className="hidden sm:flex h-8 px-3 rounded-md bg-[#1D2432] hover:bg-[#323E52] border border-[#324056] text-[#E0FBFC] text-xs font-semibold transition-colors items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current text-[#EE6C4D]" />
              <span>15 Dk Demo</span>
            </button>
          )}

          {!isMemberSignedIn ? (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('login');
              }}
              className={`h-8 px-3 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'login' || activeView === 'register'
                  ? 'bg-[#3D5A80] text-[#E0FBFC] border border-[#98C1D9]/40'
                  : 'bg-[#3D5A80] hover:bg-[#496B96] text-[#F1F5F9]'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Üye Girişi</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="h-8 px-2.5 rounded-md bg-[#1D2432] hover:bg-[#323E52] border border-[#324056] text-[#F1F5F9] text-xs font-semibold whitespace-nowrap shrink-0 max-w-[150px] truncate cursor-pointer"
              title={userProfile?.email}
            >
              {userProfile?.displayName || 'Hesabım'}
            </button>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Menüyü aç"
            className="md:hidden w-8 h-8 flex items-center justify-center rounded-md bg-[#1D2432] border border-[#324056] text-[#A7B7CC] hover:text-[#F1F5F9]"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#324056] bg-[#1D2432] px-4 py-4 space-y-2">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate(item.id);
              }}
              className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                activeView === item.id
                  ? 'bg-[#3D5A80] text-[#E0FBFC]'
                  : 'text-[#A7B7CC] hover:bg-[#293241] hover:text-[#F1F5F9]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleContactJump}
            className="w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-semibold text-[#A7B7CC] hover:bg-[#293241] hover:text-[#F1F5F9] transition-colors"
          >
            İletişim &amp; Destek
          </button>
          <div className="pt-2.5 border-t border-[#324056] grid grid-cols-2 gap-2">
            {canEnterCad ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onEnterCad();
                }}
                className="col-span-2 py-2.5 px-3 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <span>CAD Çalışma Alanı</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onStartDemo();
                  }}
                  className="py-2.5 px-3 rounded-lg bg-[#293241] border border-[#324056] text-[#E0FBFC] text-sm font-semibold"
                >
                  15 Dk Demo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate('login');
                  }}
                  className="py-2.5 px-3 rounded-lg bg-[#3D5A80] text-[#F1F5F9] text-sm font-semibold"
                >
                  Üye Girişi
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
