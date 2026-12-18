import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import type {
  AppLanguage,
  BranchRecord,
  SettingsTab,
  UserRecord,
} from '../shared/types.ts';
import {
  ACCOUNTING_SECTIONS,
  type AccountingNavItem,
} from '../lib/accountingNav.ts';
import { t } from '../lib/i18n.ts';

interface SearchResultItem {
  key: string;
  label: string;
  sublabel: string;
  accountingItem?: AccountingNavItem;
  settingsTab?: SettingsTab;
}

interface CommandSearchModalProps {
  open: boolean;
  lang: AppLanguage;
  branches: BranchRecord[];
  users: UserRecord[];
  onClose: () => void;
  onSelectAccountingItem: (item: AccountingNavItem) => void;
  onSelectSettingsTab: (tab: SettingsTab) => void;
}

export function CommandSearchModal({
  open,
  lang,
  branches,
  users,
  onClose,
  onSelectAccountingItem,
  onSelectSettingsTab,
}: CommandSearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const items = useMemo<SearchResultItem[]>(() => {
    const list: SearchResultItem[] = [];

    for (const section of ACCOUNTING_SECTIONS) {
      for (const item of section.items) {
        list.push({
          key: `acc-${item.id}`,
          label: lang === 'ar' ? item.labelAr : item.labelEn,
          sublabel: `${t(lang, 'المحاسبة', 'Accounting')} / ${
            lang === 'ar' ? section.labelAr : section.labelEn
          }`,
          accountingItem: item,
        });
      }
    }

    for (const branch of branches) {
      list.push({
        key: `branch-${branch.id}`,
        label: lang === 'ar' ? branch.nameAr : branch.nameEn,
        sublabel: `${t(lang, 'فرع', 'Branch')} · ${branch.code}`,
        settingsTab: 'branches',
      });
    }

    for (const user of users) {
      list.push({
        key: `user-${user.id}`,
        label: user.fullName || user.email,
        sublabel: `${t(lang, 'مستخدم', 'User')} · ${user.email}`,
        settingsTab: 'users',
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return list.slice(0, 14);
    return list
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.sublabel.toLowerCase().includes(q),
      )
      .slice(0, 18);
  }, [lang, branches, users, query]);

  if (!open) return null;

  const handleSelect = (item: SearchResultItem) => {
    if (item.accountingItem) {
      onSelectAccountingItem(item.accountingItem);
    } else if (item.settingsTab) {
      onSelectSettingsTab(item.settingsTab);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-16 sm:pt-24 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'بحث سريع', 'Quick search')}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-[#E5E1EC] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[#E5E1EC] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[#714B67]" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(
              lang,
              'ابحث في أقسام المحاسبة، الموردين، الشحن، الشيكات، الفروع...',
              'Search Accounting, Vendors, Freight, Cheques, Branches...',
            )}
            className="w-full bg-transparent text-sm text-[#1E1B2E] placeholder:text-[#8E87A3] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#766F89] hover:bg-[#F3F1F6] hover:text-[#1E1B2E]"
            aria-label={t(lang, 'إغلاق البحث', 'Close search')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto py-2">
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-[#766F89]">
              {t(lang, 'لا توجد نتائج مطابقة.', 'No matching results.')}
            </p>
          ) : (
            <ul>
              {items.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => handleSelect(item)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-start transition-colors hover:bg-[#F8F4F7]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F1E9EF] text-[#714B67]">
                        <ArrowUpRight className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#1E1B2E]">
                          {item.label}
                        </p>
                        <p className="truncate text-xs text-[#766F89]">{item.sublabel}</p>
                      </div>
                    </div>
                    <span className="text-xs text-[#8E87A3] shrink-0">
                      {t(lang, 'انتقال', 'Open')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
