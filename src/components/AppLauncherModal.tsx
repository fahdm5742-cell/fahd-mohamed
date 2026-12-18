import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Search, Settings, X } from 'lucide-react';
import type { AppLanguage } from '../shared/types.ts';
import type { AppId } from '../lib/accountingNav.ts';
import { t } from '../lib/i18n.ts';

interface AppLauncherEntry {
  id: AppId;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  tileClass: string;
  icon: 'accounting' | 'settings';
}

const LAUNCHER_APPS: AppLauncherEntry[] = [
  {
    id: 'accounting',
    nameAr: 'المحاسبة',
    nameEn: 'Accounting',
    descAr: 'التطبيق الموحد للموردين، الشحن الخارجي، المدفوعات، الشيكات، الحسابات، والتقارير.',
    descEn: 'Unified app for Vendors, External Freight, Payments, Cheques, Accounts, and Reporting.',
    tileClass: 'bg-[#714B67] text-white',
    icon: 'accounting',
  },
  {
    id: 'settings',
    nameAr: 'الإعدادات',
    nameEn: 'Settings',
    descAr: 'إعدادات الشركة، الفروع، المستخدمين، الأدوار والصلاحيات.',
    descEn: 'Company profile, branches, users, roles, and permissions.',
    tileClass: 'bg-[#5C3B54] text-white',
    icon: 'settings',
  },
];

interface AppLauncherModalProps {
  open: boolean;
  lang: AppLanguage;
  activeApp: AppId;
  onSelectApp: (appId: AppId) => void;
  onClose: () => void;
}

export function AppLauncherModal({
  open,
  lang,
  activeApp,
  onSelectApp,
  onClose,
}: AppLauncherModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return LAUNCHER_APPS;
    return LAUNCHER_APPS.filter(
      (app) =>
        app.nameAr.toLowerCase().includes(q) ||
        app.nameEn.toLowerCase().includes(q) ||
        app.descAr.toLowerCase().includes(q) ||
        app.descEn.toLowerCase().includes(q),
    );
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F8F7FA]/98 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'مشغل التطبيقات', 'Application Launcher')}
    >
      <div className="flex h-12 items-center justify-between border-b border-[#E5E1EC] bg-white px-4 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-[#1E1B2E]">
            {t(lang, 'فهد ERP', 'Fahd ERP')}
          </span>
          <span className="text-xs text-[#766F89]">
            {t(lang, 'تطبيقان متكاملان', '2 integrated applications')}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E1EC] bg-white px-3 text-xs font-medium text-[#534D66] transition-colors hover:bg-[#F3F1F6] hover:text-[#1E1B2E]"
        >
          <X className="h-3.5 w-3.5" />
          <span>{t(lang, 'إغلاق', 'Close')}</span>
        </button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-2xl">
          <div className="mx-auto mb-10 max-w-md">
            <div className="relative">
              <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#766F89]" />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t(lang, 'ابحث في التطبيقات...', 'Search applications...')}
                className="w-full rounded-xl border border-[#D4CEE0] bg-white py-3 ps-11 pe-4 text-sm text-[#1E1B2E] placeholder:text-[#8E87A3] shadow-sm transition-colors focus:border-[#714B67] focus:outline-none"
              />
            </div>
          </div>

          {filteredApps.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#766F89]">
              {t(lang, 'لا توجد تطبيقات مطابقة.', 'No matching applications.')}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {filteredApps.map((app) => {
                const isActive = activeApp === app.id;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => {
                      onSelectApp(app.id);
                      onClose();
                    }}
                    className={`group flex flex-col items-center rounded-2xl border p-8 text-center transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg ${
                      isActive
                        ? 'border-[#714B67] bg-white ring-1 ring-[#714B67]/20'
                        : 'border-[#E5E1EC] bg-white hover:border-[#CAAEC3]'
                    }`}
                  >
                    <span
                      className={`mb-4 flex h-16 w-16 items-center justify-center rounded-2xl shadow-sm transition-transform duration-150 group-hover:scale-105 ${app.tileClass}`}
                    >
                      {app.icon === 'accounting' ? (
                        <BookOpen className="h-8 w-8" />
                      ) : (
                        <Settings className="h-8 w-8" />
                      )}
                    </span>
                    <span className="text-lg font-bold text-[#1E1B2E]">
                      {lang === 'ar' ? app.nameAr : app.nameEn}
                    </span>
                    <span className="mt-2 max-w-xs text-xs leading-relaxed text-[#766F89]">
                      {lang === 'ar' ? app.descAr : app.descEn}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
