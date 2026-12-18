import { useMemo, useState } from 'react';
import {
  FileText,
  Filter,
  Layers,
  LayoutList,
  Search,
  Settings,
} from 'lucide-react';
import type { AppLanguage, SettingsTab } from '../shared/types.ts';
import {
  findAccountingSection,
  type AccountingNavItem,
} from '../lib/accountingNav.ts';
import { t } from '../lib/i18n.ts';

interface AccountingPlaceholderViewProps {
  lang: AppLanguage;
  item: AccountingNavItem;
  onGoDashboard: () => void;
  onSelectSettingsTab: (tab: SettingsTab) => void;
}

export function AccountingPlaceholderView({
  lang,
  item,
  onGoDashboard,
  onSelectSettingsTab,
}: AccountingPlaceholderViewProps) {
  const [search, setSearch] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [selectedGroupBy, setSelectedGroupBy] = useState('none');
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');

  const section = findAccountingSection(item.sectionId);

  const columns = item.columns ?? [
    { key: 'ref', labelAr: 'المرجع', labelEn: 'Reference' },
    { key: 'date', labelAr: 'التاريخ', labelEn: 'Date' },
    { key: 'partner', labelAr: 'الطرف / الحساب', labelEn: 'Partner / Account' },
    { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount' },
    { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
  ];

  const filters = item.filters ?? [
    { key: 'all', labelAr: 'الكل', labelEn: 'All' },
    { key: 'open', labelAr: 'مفتوح', labelEn: 'Open' },
    { key: 'posted', labelAr: 'مرحّل', labelEn: 'Posted' },
  ];

  const groupByOptions = item.groupByOptions ?? [
    { key: 'none', labelAr: 'بدون تجميع', labelEn: 'None' },
    { key: 'partner', labelAr: 'الطرف / المورد', labelEn: 'Partner' },
    { key: 'branch', labelAr: 'الفرع', labelEn: 'Branch' },
    { key: 'currency', labelAr: 'العملة', labelEn: 'Currency' },
  ];

  const formFields = item.formFields ?? [
    {
      key: 'reference',
      labelAr: 'المرجع / الرقم التسلسلي',
      labelEn: 'Reference / Sequence',
      groupAr: 'البيانات الأساسية',
      groupEn: 'General',
      typeLabelAr: 'تسلسل تلقائي',
      typeLabelEn: 'Sequence',
    },
    {
      key: 'partner',
      labelAr: 'المورد / وكيل الشحن / الطرف',
      labelEn: 'Vendor / Agent / Partner',
      groupAr: 'البيانات الأساسية',
      groupEn: 'General',
      typeLabelAr: 'سجل الشركاء الموحد',
      typeLabelEn: 'Shared Partner',
    },
    {
      key: 'branch',
      labelAr: 'الفرع',
      labelEn: 'Branch',
      groupAr: 'الربط المحاسبي',
      groupEn: 'Accounting Link',
      typeLabelAr: 'ربط بالفروع',
      typeLabelEn: 'Branch Link',
    },
    {
      key: 'currency',
      labelAr: 'العملة وسعر الصرف',
      labelEn: 'Currency & FX Rate',
      groupAr: 'الربط المحاسبي',
      groupEn: 'Accounting Link',
      typeLabelAr: 'متعدد العملات',
      typeLabelEn: 'Multi-Currency',
    },
    {
      key: 'journal_entry',
      labelAr: 'القيد المحاسبي الموحد',
      labelEn: 'Linked Journal Entry',
      groupAr: 'الربط المحاسبي',
      groupEn: 'Accounting Link',
      typeLabelAr: 'محرك المحاسبة الموحد',
      typeLabelEn: 'Unified Accounting Engine',
    },
    {
      key: 'due_date',
      labelAr: 'تاريخ الاستحقاق',
      labelEn: 'Due Date',
      groupAr: 'الربط المحاسبي',
      groupEn: 'Accounting Link',
      typeLabelAr: 'تاريخ',
      typeLabelEn: 'Date',
    },
  ];

  const filteredColumns = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return columns;
    const matches = columns.filter(
      (col) =>
        col.labelAr.toLowerCase().includes(q) || col.labelEn.toLowerCase().includes(q),
    );
    return matches.length > 0 ? matches : columns;
  }, [columns, search]);

  const groupedFormFields = useMemo(() => {
    const map = new Map<string, typeof formFields>();
    for (const f of formFields) {
      const label = lang === 'ar' ? f.groupAr : f.groupEn;
      const list = map.get(label) ?? [];
      list.push(f);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [formFields, lang]);

  return (
    <div className="space-y-5">
      {/* Odoo 17 Control Panel */}
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-4 sm:p-5 space-y-4">
        {/* Top Row: Breadcrumbs + View Mode */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[#766F89]" aria-label={t(lang, 'مسار التنقل', 'Breadcrumb')}>
              <button
                type="button"
                onClick={onGoDashboard}
                className="hover:text-[#714B67] transition-colors"
              >
                {t(lang, 'المحاسبة', 'Accounting')}
              </button>
              <span aria-hidden="true">/</span>
              <span>{lang === 'ar' ? section.labelAr : section.labelEn}</span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-[#714B67]">
                {lang === 'ar' ? item.labelAr : item.labelEn}
              </span>
            </nav>

            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#1E1B2E]">
              {lang === 'ar' ? item.labelAr : item.labelEn}
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#534D66]">
              {lang === 'ar' ? item.descriptionAr : item.descriptionEn}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 rounded-lg bg-[#F3F1F6] p-1">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-white text-[#1E1B2E] shadow-sm'
                    : 'text-[#534D66] hover:text-[#1E1B2E]'
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" />
                <span>{t(lang, 'قائمة', 'List')}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('form')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'form'
                    ? 'bg-white text-[#1E1B2E] shadow-sm'
                    : 'text-[#534D66] hover:text-[#1E1B2E]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{t(lang, 'نموذج', 'Form')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Search, Filters & Group-By Row */}
        <div className="flex flex-col gap-2.5 border-t border-[#E5E1EC] pt-3.5 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#766F89]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                lang,
                `بحث في ${item.labelAr}...`,
                `Search ${item.labelEn}...`,
              )}
              className="w-full rounded-lg border border-[#D4CEE0] bg-[#F8F7FA]/50 py-2 ps-9 pe-3 text-sm text-[#1E1B2E] placeholder:text-[#8E87A3] focus:border-[#714B67] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-1.5 text-xs text-[#534D66]">
              <Filter className="h-3.5 w-3.5 text-[#766F89]" />
              <span>{t(lang, 'تصفية:', 'Filter:')}</span>
              <select
                value={selectedFilter}
                onChange={(e) => setSelectedFilter(e.target.value)}
                className="bg-transparent font-medium text-[#1E1B2E] focus:outline-none"
              >
                {filters.map((f) => (
                  <option key={f.key} value={f.key}>
                    {lang === 'ar' ? f.labelAr : f.labelEn}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-1.5 text-xs text-[#534D66]">
              <Layers className="h-3.5 w-3.5 text-[#766F89]" />
              <span>{t(lang, 'تجميع حسب:', 'Group by:')}</span>
              <select
                value={selectedGroupBy}
                onChange={(e) => setSelectedGroupBy(e.target.value)}
                className="bg-transparent font-medium text-[#1E1B2E] focus:outline-none"
              >
                {groupByOptions.map((g) => (
                  <option key={g.key} value={g.key}>
                    {lang === 'ar' ? g.labelAr : g.labelEn}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* Honest Under-Development Notice */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E5E1EC] bg-[#F8F4F7] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs leading-relaxed text-[#5C3B54]">
          <span className="font-semibold">
            {t(lang, 'قيد التطوير:', 'Under Development:')}
          </span>{' '}
          {t(
            lang,
            'تم اعتماد الهيكل والتنقل ضمن تطبيق المحاسبة الموحد. سيتم تفعيل الحركات الفعلية بعد مراجعة البنية دون عرض أي أرصدة أو بيانات وهمية.',
            'Navigation and unified Accounting structure are in place. Transaction logic will be enabled after architecture review with zero fake balances or mock records.',
          )}
          {item.linkedEntityAr || item.linkedEntityEn ? (
            <>
              {' · '}
              <span className="font-medium">
                {lang === 'ar' ? item.linkedEntityAr : item.linkedEntityEn}
              </span>
            </>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => onSelectSettingsTab('company')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#714B67] hover:underline whitespace-nowrap shrink-0"
        >
          <Settings className="h-3.5 w-3.5" />
          <span>{t(lang, 'إعدادات الشركة', 'Company Setup')}</span>
        </button>
      </div>

      {/* List View or Form Blueprint View */}
      {viewMode === 'list' ? (
        <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-start">
              <thead>
                <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                  {filteredColumns.map((col) => (
                    <th key={col.key} className="px-4 py-3 text-start whitespace-nowrap">
                      {lang === 'ar' ? col.labelAr : col.labelEn}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={filteredColumns.length} className="px-6 py-16 text-center">
                    <p className="text-sm font-semibold text-[#1E1B2E]">
                      {t(lang, 'لا توجد سجلات بعد', 'No records yet')}
                    </p>
                    <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#766F89]">
                      {t(
                        lang,
                        'هذه الشاشة مرتبطة بمحرك المحاسبة الموحد وقاعدة بيانات PostgreSQL المشتركة. لا يتم توليد أي معاملات وهمية.',
                        'This view is wired to the unified Accounting structure and shared PostgreSQL architecture. No mock transactions are generated.',
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => setViewMode('form')}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3.5 py-2 text-xs font-medium text-[#1E1B2E] transition-colors hover:bg-[#F8F7FA]"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#714B67]" />
                      <span>{t(lang, 'معاينة هيكل النموذج', 'Preview Form Structure')}</span>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[#E5E1EC] bg-white p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E1EC] pb-4">
            <div>
              <h2 className="text-base font-semibold text-[#1E1B2E]">
                {t(lang, `هيكل نموذج: ${item.labelAr}`, `Form Blueprint: ${item.labelEn}`)}
              </h2>
              <p className="mt-0.5 text-xs text-[#766F89]">
                {t(
                  lang,
                  'معاينة للحقول المخططة التي ستربط هذه الشاشة بالقيود اليومية ودليل الحسابات الموحد.',
                  'Read-only preview of planned fields linking this view to the unified journal entries and chart of accounts.',
                )}
              </p>
            </div>
            <span className="text-xs font-medium text-[#766F89]">
              {t(lang, 'عرض للمراجعة فقط', 'Read-only preview')}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {groupedFormFields.map(([groupTitle, fields]) => (
              <div key={groupTitle} className="space-y-3">
                <h3 className="text-xs font-semibold text-[#714B67] border-b border-[#F3F1F6] pb-1.5">
                  {groupTitle}
                </h3>
                <div className="space-y-3">
                  {fields.map((field) => (
                    <div key={field.key}>
                      <label className="mb-1 flex items-center justify-between text-xs text-[#534D66]">
                        <span className="font-medium">
                          {lang === 'ar' ? field.labelAr : field.labelEn}
                        </span>
                        <span className="text-[11px] text-[#8E87A3]">
                          {lang === 'ar' ? field.typeLabelAr : field.typeLabelEn}
                        </span>
                      </label>
                      <div className="h-9 w-full rounded-lg border border-dashed border-[#D4CEE0] bg-[#F8F7FA]/70 px-3 flex items-center text-xs text-[#8E87A3]">
                        {t(lang, 'قيد التطوير', 'Under development')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
