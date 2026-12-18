import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  LogIn,
  Settings,
} from 'lucide-react';
import type {
  AppLanguage,
  CurrentSessionInfo,
  SettingsTab,
  SetupOverview,
} from '../shared/types.ts';
import {
  ACCOUNTING_SECTIONS,
  findAccountingItem,
  type AccountingNavItem,
} from '../lib/accountingNav.ts';
import { t } from '../lib/i18n.ts';

interface AccountingDashboardViewProps {
  lang: AppLanguage;
  session: CurrentSessionInfo | null;
  overview: SetupOverview | null;
  onSelectAccountingItem: (item: AccountingNavItem) => void;
  onSelectSettingsTab: (tab: SettingsTab) => void;
  onSignIn: () => void;
}

export function AccountingDashboardView({
  lang,
  session,
  overview,
  onSelectAccountingItem,
  onSelectSettingsTab,
  onSignIn,
}: AccountingDashboardViewProps) {
  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  const companyDisplayName = overview
    ? lang === 'ar'
      ? overview.companyNameAr || overview.companyNameEn
      : overview.companyNameEn || overview.companyNameAr
    : '';

  const overviewCards: Array<{
    key: string;
    title: string;
    value: string;
    subtitle: string;
    targetItemId: string;
  }> = [
    {
      key: 'financial_overview',
      title: t(lang, 'الملخص المالي العام', 'Financial Overview'),
      value: '—',
      subtitle: t(lang, 'قيد التطوير · بدون أرصدة تجريبية', 'Under development · No sample balances'),
      targetItemId: 'general_ledger',
    },
    {
      key: 'supplier_balances',
      title: t(lang, 'أرصدة الموردين', 'Supplier Balances'),
      value: '—',
      subtitle: t(lang, 'محلي وخارجي ضمن سجل موحد', 'Local & external unified register'),
      targetItemId: 'vendor_outstanding_balances',
    },
    {
      key: 'freight_balances',
      title: t(lang, 'أرصدة الشحن الخارجي', 'Freight Balances'),
      value: '—',
      subtitle: t(lang, 'وكلاء الشحن وبوالص الشحن', 'Shipping agents & bills of lading'),
      targetItemId: 'freight_transactions',
    },
    {
      key: 'upcoming_payments',
      title: t(lang, 'المدفوعات القادمة', 'Upcoming Payments'),
      value: '—',
      subtitle: t(lang, 'مواعيد الاستحقاق والشيكات', 'Scheduled due dates & cheques'),
      targetItemId: 'due_date_reports',
    },
    {
      key: 'overdue_payments',
      title: t(lang, 'المدفوعات المتأخرة', 'Overdue Payments'),
      value: '—',
      subtitle: t(lang, 'ذمم الموردين والشحن المتأخرة', 'Past-due vendor & freight bills'),
      targetItemId: 'vendor_aging',
    },
  ];

  const setupItems: Array<{
    key: SettingsTab;
    title: string;
    value: string;
    done: boolean;
  }> = [
    {
      key: 'company',
      title: t(lang, 'الشركة', 'Company'),
      value: !session
        ? '—'
        : overview?.companyConfigured
          ? t(lang, `مكتمل · ${overview.baseCurrency}`, `Ready · ${overview.baseCurrency}`)
          : t(lang, 'غير مهيأ', 'Not set'),
      done: Boolean(session && overview?.companyConfigured),
    },
    {
      key: 'branches',
      title: t(lang, 'الفروع', 'Branches'),
      value: !session ? '—' : `${overview?.activeBranchCount ?? 0} / ${overview?.branchCount ?? 0}`,
      done: Boolean(session && (overview?.branchCount ?? 0) > 0),
    },
    {
      key: 'users',
      title: t(lang, 'المستخدمون', 'Users'),
      value: !session ? '—' : String(overview?.userCount ?? 0),
      done: Boolean(session && (overview?.userCount ?? 0) > 0),
    },
    {
      key: 'roles',
      title: t(lang, 'الأدوار', 'Roles'),
      value: !session ? '—' : String(overview?.roleCount ?? 0),
      done: Boolean(session && (overview?.roleCount ?? 0) > 0),
    },
  ];

  const directorySections = ACCOUNTING_SECTIONS.filter(
    (section) => section.id !== 'dashboard' && section.id !== 'configuration',
  );

  return (
    <div className="space-y-6">
      {/* Control Panel Breadcrumb & Header */}
      <div className="flex flex-col gap-3 border-b border-[#E5E1EC] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#766F89]">
            {t(lang, 'المحاسبة', 'Accounting')}
            <span className="mx-1.5" aria-hidden="true">/</span>
            <span className="text-[#714B67]">{t(lang, 'لوحة التحكم', 'Dashboard')}</span>
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1E1B2E]">
            {companyDisplayName
              ? t(lang, `محاسبة ${companyDisplayName}`, `${companyDisplayName} — Accounting`)
              : t(lang, 'المحاسبة — النظرة العامة الموحدة', 'Accounting — Unified Overview')}
          </h1>
          <p className="mt-1 text-sm text-[#534D66]">
            {t(
              lang,
              'تطبيق محاسبي موحد يضم الموردين والشحن الخارجي والمدفوعات والشيكات والحسابات والتقارير ضمن قاعدة بيانات واحدة.',
              'One integrated Accounting application unifying Vendors, External Freight, Payments, Cheques, General Ledger, and Reporting.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!session ? (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 rounded-lg bg-[#714B67] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#5C3B54] whitespace-nowrap"
            >
              <LogIn className="h-4 w-4" />
              <span>{t(lang, 'تسجيل الدخول', 'Sign In')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSelectSettingsTab('company')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#714B67] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#5C3B54] whitespace-nowrap"
            >
              <Settings className="h-4 w-4" />
              <span>{t(lang, 'إعدادات الشركة', 'Company Setup')}</span>
            </button>
          )}
        </div>
      </div>

      {/* 5 Requested Financial Overview Cards (honest empty state, zero fake balances) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {overviewCards.map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => onSelectAccountingItem(findAccountingItem(card.targetItemId))}
            className="flex flex-col justify-between rounded-xl border border-[#E5E1EC] bg-white p-4 text-start transition-colors hover:border-[#CAAEC3] hover:bg-[#FCFBFD]"
          >
            <p className="text-xs font-semibold text-[#534D66]">{card.title}</p>
            <p className="mt-4 font-mono text-2xl font-semibold text-[#1E1B2E] tabular-nums">
              {card.value}
            </p>
            <p className="mt-1.5 text-[11px] leading-snug text-[#766F89]">{card.subtitle}</p>
          </button>
        ))}
      </section>

      {/* Live Administrative Setup Readiness (real PostgreSQL counts only) */}
      <section className="rounded-xl border border-[#E5E1EC] bg-white p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-[#E5E1EC] pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#1E1B2E]">
              {t(lang, 'حالة التأسيس (بيانات فعلية)', 'Configuration Readiness (Live Records)')}
            </h2>
            <p className="mt-0.5 text-xs text-[#766F89]">
              {session
                ? t(lang, 'القيم التالية مقروءة مباشرة من قاعدة البيانات الموحدة.', 'Values loaded directly from the unified PostgreSQL database.')
                : t(lang, 'سجّل الدخول لعرض وتحديث إعدادات الشركة والفروع والمستخدمين والأدوار.', 'Sign in to view and manage company, branches, users, and roles.')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectSettingsTab('company')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#714B67] hover:text-[#5C3B54] whitespace-nowrap"
          >
            <span>{t(lang, 'فتح الإعدادات', 'Open Configuration')}</span>
            <ArrowIcon className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {setupItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectSettingsTab(item.key)}
              className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E1EC] bg-[#F8F7FA]/70 px-3.5 py-3 text-start transition-colors hover:border-[#CAAEC3] hover:bg-white"
            >
              <div className="min-w-0">
                <p className="text-xs text-[#766F89]">{item.title}</p>
                <p className="mt-0.5 truncate font-mono text-sm font-semibold text-[#1E1B2E] tabular-nums">
                  {item.value}
                </p>
              </div>
              {item.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-[#D4CEE0]" />
              )}
            </button>
          ))}
        </div>
      </section>

      {/* Integrated Accounting Structure Directory */}
      <section className="rounded-xl border border-[#E5E1EC] bg-white p-5">
        <div className="border-b border-[#E5E1EC] pb-3.5">
          <h2 className="text-sm font-semibold text-[#1E1B2E]">
            {t(lang, 'أقسام تطبيق المحاسبة الموحد', 'Integrated Accounting Sections')}
          </h2>
          <p className="mt-0.5 text-xs text-[#766F89]">
            {t(
              lang,
              'جميع الحركات المالية التالية تعمل ضمن محرك محاسبي واحد ودفتر أستاذ مشترك دون تكرار للبيانات. الحقول والأرصدة قيد التطوير.',
              'All sections below operate on a single accounting engine and shared general ledger with zero duplicated records. Transaction logic is currently under development.',
            )}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {directorySections.map((section) => (
            <div
              key={section.id}
              className="rounded-lg border border-[#E5E1EC] p-4"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#F3F1F6]">
                <h3 className="text-sm font-semibold text-[#1E1B2E]">
                  {lang === 'ar' ? section.labelAr : section.labelEn}
                </h3>
                <span className="text-[11px] text-[#8E87A3] tabular-nums">
                  {section.items.length}
                </span>
              </div>
              <ul className="mt-2.5 space-y-1">
                {section.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onSelectAccountingItem(item)}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-start text-xs text-[#534D66] transition-colors hover:bg-[#F8F4F7] hover:text-[#714B67]"
                    >
                      <span className="truncate">
                        {lang === 'ar' ? item.labelAr : item.labelEn}
                      </span>
                      <ArrowIcon className="h-3 w-3 shrink-0 opacity-60" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
