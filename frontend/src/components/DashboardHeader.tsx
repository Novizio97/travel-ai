import { useState } from 'react';
import { Menu, Plus, X } from 'lucide-react';
import type { NavSection } from '../types/place';

interface DashboardHeaderProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onOpenAddForm: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string }> = [
  { id: 'semua', label: 'Semua Tempat' },
  { id: 'trip', label: 'Rencana Trip' },
  { id: 'perlu-ditinjau', label: 'Perlu Ditinjau' },
  { id: 'simulasi', label: 'Info Simulasi' },
];

export function DashboardHeader({
  activeSection,
  onSelectSection,
  onOpenAddForm,
  onLogout,
}: DashboardHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (section: NavSection) => {
    onSelectSection(section);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#061817]/82 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-4 px-4 sm:h-[72px] sm:gap-8 sm:px-6 lg:px-8">
        {/* Zone 1: Editorial Wordmark — Single-line serif inspired by Reference 2 */}
        <button
          type="button"
          onClick={() => handleNavClick('semua')}
          className="font-serif text-xl font-semibold tracking-tight text-white transition-opacity hover:opacity-90 sm:text-[22px] whitespace-nowrap shrink-0"
        >
          Travel AI
        </button>

        {/* Zone 2: Clean Editorial Text Navigation (Desktop) */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-white font-semibold'
                    : 'text-[#9BBDB8] hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-[2px] bg-[#EA6A47]"
                  />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onLogout}
            className="py-1.5 text-[#7CA39D] transition-colors hover:text-white whitespace-nowrap shrink-0"
          >
            Keluar
          </button>
        </nav>

        {/* Zone 3: Single Restrained Primary Action + Mobile Menu Trigger */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenAddForm}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#2DD4BF] px-4 py-2 text-xs font-semibold text-[#052320] transition-colors hover:bg-[#5EEAD4] sm:px-5 sm:text-sm whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Tempat</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-menu"
            aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-[#D8F3EE] hover:bg-white/[0.1] md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <nav
          id="mobile-nav-menu"
          aria-label="Navigasi seluler"
          className="border-t border-white/[0.08] bg-[#071C1B] px-4 py-3 md:hidden"
        >
          <div className="flex flex-col space-y-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-white/[0.08] text-[#5EEAD4]'
                      : 'text-[#C2DFDA] hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onLogout();
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium text-[#8BB6B0] hover:bg-white/[0.05] hover:text-white"
            >
              Keluar
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
