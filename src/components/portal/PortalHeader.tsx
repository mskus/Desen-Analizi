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
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: { id: PortalView; label: string }[] = [
    { id: 'landing', label: 'Ana Sayfa' },
    { id: 'pricing', label: 'Fiyatlandırma' },
    { id: 'wiki', label: 'Kullanım Kılavuzu' },
  ];

  const isMemberSignedIn = Boolean(userProfile);

  return (
    <header className="sticky top-0 z-40 bg-[#070A12]/95 backdrop-blur-md border-b border-slate-800/90">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Left: Pure Brand Wordmark */}
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            onNavigate('landing');
          }}
          className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2.5"
        >
          <span className="w-7 h-7 rounded-lg bg-sky-600/20 border border-sky-500/40 flex items-center justify-center text-sky-400 font-mono text-xs font-bold">
            WK
          </span>
          <span>WARPKNITT</span>
        </button>

        {/* Center: Clean Navigation */}
        <nav className="hidden md:flex items-center gap-1" aria-label="Portal menüsü">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-white bg-slate-800/90'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {userProfile && (userProfile.role === 'super_admin' || userProfile.role === 'admin') && (
            <button
              type="button"
              onClick={onEnterCad}
              className="px-3.5 py-2 rounded-lg text-sm font-medium text-emerald-400 hover:text-emerald-300 hover:bg-emerald-950/40 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Yönetim</span>
            </button>
          )}
        </nav>

        {/* Right: Always-accessible Üye Girişi + Demo / CAD action */}
        <div className="flex items-center gap-2 shrink-0">
          {canEnterCad && (
            <button
              type="button"
              onClick={onEnterCad}
              className="hidden sm:flex px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs sm:text-sm font-semibold transition-colors items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>
                {isDemoActive && demoRemainingLabel
                  ? `Demo (${demoRemainingLabel})`
                  : 'CAD Çalışma Alanı'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {!canEnterCad && (
            <button
              type="button"
              onClick={onStartDemo}
              className="hidden sm:flex px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs sm:text-sm font-semibold transition-colors items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current text-sky-400" />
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
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'login' || activeView === 'register'
                  ? 'bg-sky-700 text-white border border-sky-500'
                  : 'bg-sky-600 hover:bg-sky-500 text-white'
              }`}
            >
              <LogIn className="w-4 h-4" />
              <span>Üye Girişi</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="px-3 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0 max-w-[140px] truncate cursor-pointer"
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
            className="md:hidden p-2 rounded-lg bg-[#0F172A] border border-slate-800 text-slate-300"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-800 bg-[#0B1120] px-4 py-4 space-y-2">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate(item.id);
              }}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold ${
                activeView === item.id
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-300 hover:bg-slate-800/50'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-2">
            {canEnterCad ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onEnterCad();
                }}
                className="col-span-2 py-2.5 px-3 rounded-lg bg-sky-600 text-white text-sm font-semibold flex items-center justify-center gap-2"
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
                  className="py-2.5 px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200 text-sm font-semibold"
                >
                  15 Dk Demo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate('login');
                  }}
                  className="py-2.5 px-3 rounded-lg bg-sky-600 text-white text-sm font-semibold"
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
