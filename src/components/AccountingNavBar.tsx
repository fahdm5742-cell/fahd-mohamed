import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { AppLanguage, SettingsTab } from '../shared/types.ts';
import {
  ACCOUNTING_SECTIONS,
  type AccountingNavItem,
  type AccountingSectionId,
  type AppId,
} from '../lib/accountingNav.ts';
import { SETTINGS_TABS, t } from '../lib/i18n.ts';

interface AccountingNavBarProps {
  lang: AppLanguage;
  activeApp: AppId;
  activeAccountingItemId: string;
  activeSettingsTab: SettingsTab;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectAccountingItem: (item: AccountingNavItem) => void;
  onSelectSettingsTab: (tab: SettingsTab) => void;
}

export function AccountingNavBar({
  lang,
  activeApp,
  activeAccountingItemId,
  activeSettingsTab,
  mobileOpen,
  onCloseMobile,
  onSelectAccountingItem,
  onSelectSettingsTab,
}: AccountingNavBarProps) {
  const [openSection, setOpenSection] = useState<AccountingSectionId | null>(null);
  const [mobileExpanded, setMobileExpanded] = useState<AccountingSectionId | null>('vendors');
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openSection) return;
    const handleOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenSection(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenSection(null);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openSection]);

  const activeItemSectionId =
    ACCOUNTING_SECTIONS.find((sec) =>
      sec.items.some((item) => item.id === activeAccountingItemId),
    )?.id ?? 'dashboard';

  const MobileChevron = lang === 'ar' ? ChevronLeft : ChevronRight;

  return (
    <>
      {/* Desktop / Tablet Odoo 17 Top Navigation Ribbon */}
      <div
        ref={navRef}
        className="sticky top-12 z-20 hidden border-b border-[#E5E1EC] bg-white md:block"
      >
        <div className="flex h-11 items-center gap-1 px-4 sm:px-6 overflow-x-auto md:overflow-visible">
          {activeApp === 'accounting' ? (
            ACCOUNTING_SECTIONS.map((section) => {
              const hasDropdown = section.items.length > 1;
              const isActive = activeItemSectionId === section.id;
              const isOpen = openSection === section.id;

              if (!hasDropdown) {
                const onlyItem = section.items[0]!;
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => {
                      setOpenSection(null);
                      onSelectAccountingItem(onlyItem);
                    }}
                    className={`relative inline-flex h-11 items-center px-3 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'text-[#714B67]'
                        : 'text-[#534D66] hover:text-[#1E1B2E]'
                    }`}
                  >
                    <span>{lang === 'ar' ? section.labelAr : section.labelEn}</span>
                    {isActive && (
                      <span
                        className="absolute inset-x-2 bottom-0 h-0.5 rounded-t bg-[#714B67]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              }

              return (
                <div key={section.id} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenSection((prev) => (prev === section.id ? null : section.id))
                    }
                    aria-expanded={isOpen}
                    aria-haspopup="menu"
                    className={`relative inline-flex h-11 items-center gap-1 px-3 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive || isOpen
                        ? 'text-[#714B67]'
                        : 'text-[#534D66] hover:text-[#1E1B2E]'
                    }`}
                  >
                    <span>{lang === 'ar' ? section.labelAr : section.labelEn}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-[#714B67]' : 'text-[#8E87A3]'
                      }`}
                    />
                    {isActive && (
                      <span
                        className="absolute inset-x-2 bottom-0 h-0.5 rounded-t bg-[#714B67]"
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  {isOpen && (
                    <div
                      role="menu"
                      className="absolute start-0 top-11 z-40 mt-0.5 w-64 rounded-xl border border-[#E5E1EC] bg-white py-1.5 shadow-xl"
                    >
                      {section.items.map((item) => {
                        const isItemActive = item.id === activeAccountingItemId;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenSection(null);
                              onSelectAccountingItem(item);
                            }}
                            className={`flex w-full items-center justify-between gap-2 px-4 py-2 text-start text-[13px] transition-colors ${
                              isItemActive
                                ? 'bg-[#F8F4F7] font-semibold text-[#714B67]'
                                : 'text-[#1E1B2E] hover:bg-[#F8F7FA]'
                            }`}
                          >
                            <span className="truncate">
                              {lang === 'ar' ? item.labelAr : item.labelEn}
                            </span>
                            {!item.implemented && (
                              <span className="text-[11px] font-normal text-[#8E87A3] shrink-0">
                                {t(lang, 'قريباً', 'Dev')}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            SETTINGS_TABS.map((tab) => {
              const isActive = activeSettingsTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectSettingsTab(tab.id)}
                  className={`relative inline-flex h-11 items-center px-3 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#714B67]'
                      : 'text-[#534D66] hover:text-[#1E1B2E]'
                  }`}
                >
                  <span>{lang === 'ar' ? tab.labelAr : tab.labelEn}</span>
                  {isActive && (
                    <span
                      className="absolute inset-x-2 bottom-0 h-0.5 rounded-t bg-[#714B67]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-80 max-w-[88vw] flex-col bg-white shadow-2xl">
            <div className="flex h-12 items-center justify-between border-b border-[#E5E1EC] px-4">
              <span className="text-sm font-semibold text-[#1E1B2E]">
                {activeApp === 'accounting'
                  ? t(lang, 'قائمة المحاسبة', 'Accounting Menu')
                  : t(lang, 'إعدادات النظام', 'Settings Menu')}
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                className="rounded-lg p-1.5 text-[#766F89] hover:bg-[#F3F1F6]"
                aria-label={t(lang, 'إغلاق القائمة', 'Close menu')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              {activeApp === 'accounting'
                ? ACCOUNTING_SECTIONS.map((section) => {
                    const hasDropdown = section.items.length > 1;
                    const isExpanded = mobileExpanded === section.id;

                    if (!hasDropdown) {
                      const onlyItem = section.items[0]!;
                      const isActive = activeAccountingItemId === onlyItem.id;
                      return (
                        <button
                          key={section.id}
                          type="button"
                          onClick={() => {
                            onSelectAccountingItem(onlyItem);
                            onCloseMobile();
                          }}
                          className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium ${
                            isActive
                              ? 'bg-[#F1E9EF] text-[#5C3B54]'
                              : 'text-[#1E1B2E] hover:bg-[#F8F7FA]'
                          }`}
                        >
                          <span>{lang === 'ar' ? section.labelAr : section.labelEn}</span>
                        </button>
                      );
                    }

                    return (
                      <div key={section.id} className="rounded-lg">
                        <button
                          type="button"
                          onClick={() =>
                            setMobileExpanded((prev) =>
                              prev === section.id ? null : section.id,
                            )
                          }
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-[#1E1B2E] hover:bg-[#F8F7FA]"
                        >
                          <span>{lang === 'ar' ? section.labelAr : section.labelEn}</span>
                          <MobileChevron
                            className={`h-4 w-4 text-[#766F89] transition-transform ${
                              isExpanded ? 'rotate-90' : ''
                            }`}
                          />
                        </button>

                        {isExpanded && (
                          <div className="ms-3 mt-0.5 space-y-0.5 border-s border-[#E5E1EC] ps-2.5 pb-1">
                            {section.items.map((item) => {
                              const isActive = item.id === activeAccountingItemId;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => {
                                    onSelectAccountingItem(item);
                                    onCloseMobile();
                                  }}
                                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-[13px] ${
                                    isActive
                                      ? 'bg-[#F8F4F7] font-semibold text-[#714B67]'
                                      : 'text-[#534D66] hover:bg-[#F8F7FA]'
                                  }`}
                                >
                                  <span className="truncate">
                                    {lang === 'ar' ? item.labelAr : item.labelEn}
                                  </span>
                                  {!item.implemented && (
                                    <span className="text-[11px] text-[#8E87A3] shrink-0">
                                      {t(lang, 'قريباً', 'Dev')}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                : SETTINGS_TABS.map((tab) => {
                    const isActive = activeSettingsTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          onSelectSettingsTab(tab.id);
                          onCloseMobile();
                        }}
                        className={`flex w-full items-center rounded-lg px-3 py-2.5 text-sm font-medium ${
                          isActive
                            ? 'bg-[#F1E9EF] text-[#5C3B54]'
                            : 'text-[#1E1B2E] hover:bg-[#F8F7FA]'
                        }`}
                      >
                        {lang === 'ar' ? tab.labelAr : tab.labelEn}
                      </button>
                    );
                  })}
            </nav>
          </aside>
        </div>
      )}
    </>
  );
}
