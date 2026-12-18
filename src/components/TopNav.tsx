import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Globe,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  Search,
  Settings,
  User as UserIcon,
} from 'lucide-react';
import type { AppLanguage, CurrentSessionInfo } from '../shared/types.ts';
import { getAppLabel, type AppId } from '../lib/accountingNav.ts';
import { t } from '../lib/i18n.ts';
import { BrandLogo } from './BrandLogo.tsx';

interface TopNavProps {
  lang: AppLanguage;
  activeApp: AppId;
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  onToggleLanguage: () => void;
  onOpenLauncher: () => void;
  onOpenSearch: () => void;
  onToggleMobileMenu: () => void;
  onNavigateHome: () => void;
  onOpenSettings: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopNav({
  lang,
  activeApp,
  session,
  authLoading,
  onToggleLanguage,
  onOpenLauncher,
  onOpenSearch,
  onToggleMobileMenu,
  onNavigateHome,
  onOpenSettings,
  onSignIn,
  onSignOut,
}: TopNavProps) {
  const [accountOpen, setAccountOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accountOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [accountOpen]);

  const displayName = session?.user.fullName || session?.user.email.split('@')[0] || '';
  const roleLabel = session
    ? lang === 'ar'
      ? session.user.roleNameAr || t(lang, 'غير محدد', 'Unassigned')
      : session.user.roleNameEn || t(lang, 'غير محدد', 'Unassigned')
    : '';

  return (
    <header className="sticky top-0 z-30 flex h-12 w-full items-center justify-between gap-3 bg-[#714B67] px-3 sm:px-4 text-white">
      {/* Start Zone: Mobile Menu + App Launcher + Brand + Active App */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/90 transition-colors hover:bg-white/12 md:hidden shrink-0"
          aria-label={t(lang, 'فتح القائمة', 'Open menu')}
        >
          <Menu className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onOpenLauncher}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/15 shrink-0"
          aria-label={t(lang, 'مشغل التطبيقات', 'Application Launcher')}
          title={t(lang, 'مشغل التطبيقات', 'Application Launcher')}
        >
          <LayoutGrid className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onNavigateHome}
          className="inline-flex items-center gap-2 rounded-lg px-1.5 py-1 text-white transition-colors hover:bg-white/12 whitespace-nowrap shrink-0"
        >
          <BrandLogo className="h-6 w-6 text-white" />
          <span className="text-sm font-semibold tracking-tight whitespace-nowrap shrink-0">
            {t(lang, 'فهد ERP', 'Fahd ERP')}
          </span>
        </button>

        <span className="text-white/40" aria-hidden="true">
          /
        </span>
        <span className="truncate text-sm font-medium text-white/95">
          {getAppLabel(lang, activeApp)}
        </span>
      </div>

      {/* End Zone: Quick Search + Language Switcher + Account Menu */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          className="inline-flex h-8 items-center gap-2 rounded-lg bg-white/12 px-2.5 text-sm text-white/90 transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
          aria-label={t(lang, 'بحث سريع', 'Quick search')}
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline text-xs text-white/90">
            {t(lang, 'بحث...', 'Search...')}
          </span>
          <kbd className="hidden lg:inline rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] text-white/80">
            Ctrl+K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onToggleLanguage}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-xs font-medium text-white transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
          aria-label={t(lang, 'التبديل إلى الإنجليزية', 'Switch to Arabic')}
        >
          <Globe className="h-3.5 w-3.5 shrink-0" />
          <span>{lang === 'ar' ? 'EN' : 'العربية'}</span>
        </button>

        {authLoading ? (
          <div className="h-8 w-20 animate-pulse rounded-lg bg-white/15" aria-hidden="true" />
        ) : session ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setAccountOpen((prev) => !prev)}
              className="inline-flex h-8 items-center gap-2 rounded-lg px-2 text-sm text-white transition-colors hover:bg-white/15 whitespace-nowrap shrink-0"
              aria-expanded={accountOpen}
              aria-haspopup="menu"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/20 text-[11px] font-semibold uppercase text-white shrink-0">
                {displayName.slice(0, 1) || 'U'}
              </span>
              <span className="hidden max-w-[120px] truncate text-xs font-medium sm:inline">
                {displayName}
              </span>
              <ChevronDown className="hidden h-3.5 w-3.5 text-white/80 sm:inline shrink-0" />
            </button>

            {accountOpen && (
              <div
                role="menu"
                className="absolute end-0 top-10 z-40 w-64 rounded-xl border border-[#E5E1EC] bg-white py-2 text-[#1E1B2E] shadow-xl"
              >
                <div className="border-b border-[#E5E1EC] px-4 py-2.5">
                  <p className="truncate text-sm font-semibold text-[#1E1B2E]">{displayName}</p>
                  <p className="truncate text-xs text-[#766F89]">{session.user.email}</p>
                  <p className="mt-1 text-xs text-[#534D66]">
                    {roleLabel}
                    {session.user.branchNameAr || session.user.branchNameEn ? (
                      <>
                        {' · '}
                        {lang === 'ar'
                          ? session.user.branchNameAr || session.user.branchNameEn
                          : session.user.branchNameEn || session.user.branchNameAr}
                      </>
                    ) : null}
                  </p>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      onOpenSettings();
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-start text-sm text-[#1E1B2E] transition-colors hover:bg-[#F8F4F7]"
                  >
                    <Settings className="h-4 w-4 text-[#714B67]" />
                    <span>{t(lang, 'الإعدادات', 'Settings')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      onSignOut();
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-start text-sm text-[#DC2626] transition-colors hover:bg-[#FEF2F2]"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{t(lang, 'تسجيل الخروج', 'Sign Out')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-[#5C3B54] transition-colors hover:bg-[#F8F4F7] whitespace-nowrap shrink-0"
          >
            <LogIn className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{t(lang, 'تسجيل الدخول', 'Sign In')}</span>
            <UserIcon className="h-3.5 w-3.5 sm:hidden" />
          </button>
        )}
      </div>
    </header>
  );
}
