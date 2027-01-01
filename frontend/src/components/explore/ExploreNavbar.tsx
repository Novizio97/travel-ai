import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  Download,
  LogOut,
  Menu,
  Moon,
  Plus,
  Server,
  Sun,
  User,
  X,
} from 'lucide-react';
import { travelApi } from '../../services/travelApi';
import type { ExploreNavTab, ThemeMode } from '../../types/explore';

interface ExploreNavbarProps {
  activeTab: ExploreNavTab;
  savedCount: number;
  pendingReviewCount?: number;
  actorLabel?: string;
  theme: ThemeMode;
  onNavigateTab: (tab: ExploreNavTab) => void;
  onToggleTheme: () => void;
  onOpenIntegrationDrawer: () => void;
  onOpenAddPlace: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{ id: ExploreNavTab; label: string }> = [
  { id: 'explore', label: 'Explore' },
  { id: 'saved', label: 'Recommendation Place' },
  { id: 'trips', label: 'Plan Trip' },
  { id: 'shopping', label: 'Shopping' },
];

export function ExploreNavbar({
  activeTab,
  savedCount,
  pendingReviewCount = 0,
  actorLabel = 'Private Space',
  theme,
  onNavigateTab,
  onToggleTheme,
  onOpenIntegrationDrawer,
  onOpenAddPlace,
  onLogout,
}: ExploreNavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleSelectTab = (tab: ExploreNavTab) => {
    onNavigateTab(tab);
    setMobileOpen(false);
    setProfileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#9FD0F6]/65 bg-[#E5F4FF]/68 shadow-[0_4px_20px_rgba(36,99,166,0.08)] backdrop-blur-xl transition-colors dark:border-[#E9DED5]/[0.08] dark:bg-[#140E13]/74 dark:shadow-[0_6px_24px_rgba(0,0,0,0.38)]">
      <div className="mx-auto flex h-16 w-full items-center justify-between gap-4 px-4 sm:h-[72px] sm:gap-8 sm:px-6 lg:px-10 xl:px-12 2xl:px-16">
        {/* Zone 1: Single-line TRAVEL AI Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleSelectTab('explore')}
          className="inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#3987D8] to-[#2463A6] text-white shadow-[0_4px_12px_rgba(36,99,166,0.28)] dark:border dark:border-[#C48650]/35 dark:from-[#682A30] dark:to-[#3A1D23] dark:text-[#E9DED5] dark:shadow-[0_4px_14px_rgba(104,42,48,0.35)]">
            <Compass className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-serif text-xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5]">
            TRAVEL AI
          </span>
        </button>

        {/* Zone 2: Clean 4-Tab Primary Navigation (Desktop) */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-8 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive =
              activeTab === item.id ||
              (item.id === 'saved' && activeTab === 'collection') ||
              (item.id === 'explore' && activeTab === 'discovery');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'font-semibold text-[#17324D] dark:text-[#E9DED5]'
                    : 'text-[#284C70] hover:text-[#17324D] dark:text-[#A6978E] dark:hover:text-[#E9DED5]'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'saved' && savedCount > 0 && (
                  <span className="ml-1.5 font-mono text-[11px] text-[#58738D] tabular-nums dark:text-[#A6978E]">
                    {savedCount}
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[1px] h-[2px] rounded-full bg-[#2463A6] dark:bg-[#A95635]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: User / Profile Menu Trigger with Live Notification Badge (+ Mobile Menu) */}
        <div className="flex items-center gap-2 shrink-0" ref={menuRef}>
          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileOpen((prev) => !prev)}
              aria-expanded={profileOpen}
              aria-haspopup="menu"
              aria-label={
                pendingReviewCount > 0
                  ? `Open profile menu (${pendingReviewCount} pending notifications)`
                  : 'Open profile and workspace preferences'
              }
              className="relative inline-flex min-h-[40px] items-center gap-2.5 rounded-full border border-[#9FD0F6] bg-white/92 p-1.5 sm:py-1 sm:pl-3.5 sm:pr-1.5 text-xs font-medium text-[#17324D] shadow-[0_4px_14px_rgba(36,99,166,0.09)] transition-all duration-200 hover:border-[#3987D8] hover:bg-white active:scale-[0.97] dark:border-[#E9DED5]/[0.11] dark:bg-[#191316]/95 dark:text-[#E9DED5] dark:shadow-none dark:hover:border-[#C48650]/35 dark:hover:bg-[#261419]/90 whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">{actorLabel}</span>
              <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-[#2463A6] text-white dark:border dark:border-[#682A30]/60 dark:bg-[#261419] dark:text-[#C48650]">
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                {pendingReviewCount > 0 && (
                  <span
                    aria-label={`${pendingReviewCount} notifikasi menunggu tinjauan`}
                    className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white ring-2 ring-white dark:ring-[#191316]"
                  >
                    {pendingReviewCount > 99 ? '99+' : pendingReviewCount}
                  </span>
                )}
              </span>
            </button>

            {profileOpen && (
              <div
                role="menu"
                aria-label="Profile menu"
                className="animate-dropdown-enter absolute right-0 mt-2 w-68 overflow-hidden rounded-2xl border border-[#B8E0FA] bg-white/98 py-2 shadow-[0_20px_48px_rgba(36,99,166,0.18)] backdrop-blur-xl dark:border-[#E9DED5]/[0.11] dark:bg-[#191316]/98 dark:shadow-[0_22px_54px_rgba(0,0,0,0.65)]"
              >
                <div className="border-b border-[#E5F4FF] px-4 py-3 dark:border-[#E9DED5]/[0.08]">
                  <p className="text-sm font-semibold text-[#17324D] dark:text-[#E9DED5]">
                    {actorLabel}
                  </p>
                  <p className="mt-0.5 text-xs text-[#58738D] dark:text-[#A6978E]">
                    SQLite + Ollama Local · Label audit
                  </p>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleSelectTab('knowledge')}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-[#17324D] transition-colors hover:bg-[#F1F8FF] dark:text-[#E9DED5] dark:hover:bg-[#261419]/80"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <BookOpen className="h-4 w-4 text-[#2463A6] dark:text-[#C48650]" aria-hidden="true" />
                      <span>Knowledge &amp; Review</span>
                    </span>
                    {pendingReviewCount > 0 && (
                      <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 font-mono text-[11px] font-bold text-white">
                        {pendingReviewCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenAddPlace();
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-[#17324D] transition-colors hover:bg-[#F1F8FF] dark:text-[#E9DED5] dark:hover:bg-[#261419]/80"
                  >
                    <Plus className="h-4 w-4 text-[#2463A6] dark:text-[#C48650]" aria-hidden="true" />
                    <span>Tambah Tempat Manual</span>
                  </button>

                  <a
                    role="menuitem"
                    href={travelApi.exportExcelUrl}
                    download="travel-ai-places.xlsx"
                    onClick={() => setProfileOpen(false)}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-[#17324D] transition-colors hover:bg-[#F1F8FF] dark:text-[#E9DED5] dark:hover:bg-[#261419]/80"
                  >
                    <Download className="h-4 w-4 text-[#3987D8] dark:text-[#C48650]" aria-hidden="true" />
                    <span>Export Excel (.xlsx)</span>
                  </a>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleTheme();
                      setProfileOpen(false);
                    }}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-[#17324D] transition-colors hover:bg-[#F1F8FF] dark:text-[#E9DED5] dark:hover:bg-[#261419]/80"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      {theme === 'dark' ? (
                        <Sun className="h-4 w-4 text-[#C48650]" aria-hidden="true" />
                      ) : (
                        <Moon className="h-4 w-4 text-[#2463A6]" aria-hidden="true" />
                      )}
                      <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenIntegrationDrawer();
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-[#17324D] transition-colors hover:bg-[#F1F8FF] dark:text-[#E9DED5] dark:hover:bg-[#261419]/80"
                  >
                    <Server className="h-4 w-4 text-[#3987D8] dark:text-[#A6978E]" aria-hidden="true" />
                    <span>System &amp; API Status</span>
                  </button>
                </div>

                <div className="border-t border-[#E5F4FF] pt-1 dark:border-[#E9DED5]/[0.08]">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      onLogout();
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-xs font-medium text-rose-600 transition-colors hover:bg-[#F1F8FF] dark:text-rose-300 dark:hover:bg-[#261419]/80"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Kunci / Keluar Sesi</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="travel-mobile-nav"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#9FD0F6] bg-white/90 text-[#17324D] hover:bg-[#F1F8FF] dark:border-[#E9DED5]/[0.11] dark:bg-[#191316] dark:text-[#E9DED5] dark:hover:bg-[#261419] md:hidden"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          id="travel-mobile-nav"
          aria-label="Mobile navigation"
          className="animate-dropdown-enter border-t border-[#B8E0FA] bg-[#F1F8FF]/96 px-4 py-3 backdrop-blur-xl dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13]/96 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive =
                activeTab === item.id ||
                (item.id === 'saved' && activeTab === 'collection') ||
                (item.id === 'explore' && activeTab === 'discovery');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center justify-between rounded-xl px-3.5 text-left text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-white font-semibold text-[#2463A6] shadow-xs dark:border dark:border-[#682A30]/50 dark:bg-[#261419] dark:text-[#E9DED5] dark:shadow-none'
                      : 'text-[#4B6B8A] hover:bg-white/70 hover:text-[#17324D] dark:text-[#A6978E] dark:hover:bg-[#191316] dark:hover:text-[#E9DED5]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'saved' && (
                    <span className="font-mono text-xs tabular-nums">{savedCount}</span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleSelectTab('knowledge')}
              className="flex min-h-[44px] items-center justify-between rounded-xl px-3.5 text-left text-sm font-medium text-[#4B6B8A] hover:bg-white/70 hover:text-[#17324D] dark:text-[#A6978E] dark:hover:bg-[#191316] dark:hover:text-[#E9DED5]"
            >
              <span>Knowledge &amp; Review</span>
              {pendingReviewCount > 0 && (
                <span className="rounded-full bg-rose-600 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                  {pendingReviewCount}
                </span>
              )}
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
