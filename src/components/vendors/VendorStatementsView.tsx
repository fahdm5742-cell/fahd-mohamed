import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, LogIn, RefreshCw, Shield } from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type AppLanguage,
  type BranchRecord,
  type CurrentSessionInfo,
  type VendorRecord,
} from '../../shared/types.ts';
import type {
  DerivedSettlementStatus,
  VendorStatementResult,
} from '../../shared/accountingTypes.ts';
import { accountingApi } from '../../lib/accountingApi.ts';
import { formatMoneyDisplay } from '../../lib/accountingMath.ts';
import { t } from '../../lib/i18n.ts';

interface VendorStatementsViewProps {
  lang: AppLanguage;
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  vendors: VendorRecord[];
  branches: BranchRecord[];
  initialVendorId?: number | null;
  onSignIn: () => void;
  onGoDashboard: () => void;
  onGoVendors: () => void;
}

function getStatusLabel(lang: AppLanguage, status: DerivedSettlementStatus): string {
  switch (status) {
    case 'unpaid':
      return t(lang, 'غير مسددة', 'Unpaid');
    case 'partial':
      return t(lang, 'مسددة جزئياً', 'Partial');
    case 'paid':
      return t(lang, 'مسددة', 'Paid');
    case 'overpaid':
      return t(lang, 'مدفوعة بالزيادة', 'Overpaid');
    case 'unallocated':
      return t(lang, 'غير مخصصة', 'Unallocated');
  }
}

function getStatusCls(status: DerivedSettlementStatus): string {
  switch (status) {
    case 'paid':
      return 'text-emerald-700 font-semibold';
    case 'partial':
      return 'text-amber-700 font-semibold';
    case 'unpaid':
      return 'text-rose-700 font-semibold';
    case 'overpaid':
      return 'text-sky-700 font-semibold';
    case 'unallocated':
      return 'text-[#714B67] font-semibold';
  }
}

export function VendorStatementsView({
  lang,
  session,
  authLoading,
  vendors,
  branches,
  initialVendorId = null,
  onSignIn,
  onGoDashboard,
  onGoVendors,
}: VendorStatementsViewProps) {
  const [vendorFilter, setVendorFilter] = useState(
    initialVendorId ? String(initialVendorId) : '',
  );
  const [branchFilter, setBranchFilter] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [statement, setStatement] = useState<VendorStatementResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canView = Boolean(
    session &&
      session.user.status === 'active' &&
      (session.isSuperAdmin ||
        session.permissions.accounting?.view ||
        session.permissions.vendors?.view),
  );

  const loadStatement = useCallback(async () => {
    if (!session || !canView || !vendorFilter) {
      setStatement(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await accountingApi.getVendorStatement({
        vendorId: Number(vendorFilter),
        branchId: branchFilter ? Number(branchFilter) : null,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        currency: currencyFilter || undefined,
        paymentStatus: statusFilter || undefined,
      });
      setStatement(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر تحميل كشف حساب المورد.', 'Failed to load vendor statement.'),
      );
      setStatement(null);
    } finally {
      setLoading(false);
    }
  }, [session, canView, vendorFilter, branchFilter, dateFrom, dateTo, currencyFilter, statusFilter, lang]);

  useEffect(() => {
    if (!authLoading && session && canView && vendorFilter) {
      void loadStatement();
    } else if (!vendorFilter) {
      setStatement(null);
    }
  }, [authLoading, session, canView, vendorFilter, loadStatement]);

  const inputCls =
    'rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs text-[#1E1B2E] focus:border-[#714B67] focus:outline-none disabled:bg-[#F3F1F6] disabled:text-[#766F89]';

  const baseCurrency = statement?.baseCurrency ?? 'SAR';

  if (!authLoading && !session) {
    return (
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-10 text-center">
        <LogIn className="mx-auto h-6 w-6 text-[#714B67]" />
        <h2 className="mt-3 text-base font-bold text-[#1E1B2E]">
          {t(lang, 'سجّل الدخول لعرض كشوف حسابات الموردين', 'Sign in to view Vendor Statements')}
        </h2>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-4 rounded-lg bg-[#714B67] px-5 py-2 text-xs font-semibold text-white"
        >
          {t(lang, 'تسجيل الدخول', 'Sign In')}
        </button>
      </div>
    );
  }

  if (!authLoading && session && !canView) {
    return (
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-10 text-center">
        <Shield className="mx-auto h-6 w-6 text-amber-600" />
        <h2 className="mt-3 text-base font-bold text-[#1E1B2E]">
          {t(lang, 'ليس لديك صلاحية عرض كشوف الحسابات', 'Access Denied')}
        </h2>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Control Panel */}
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <nav
              className="flex flex-wrap items-center gap-1.5 text-xs text-[#766F89]"
              aria-label={t(lang, 'مسار التنقل', 'Breadcrumb')}
            >
              <button type="button" onClick={onGoDashboard} className="hover:text-[#714B67]">
                {t(lang, 'المحاسبة', 'Accounting')}
              </button>
              <span aria-hidden="true">/</span>
              <button type="button" onClick={onGoVendors} className="hover:text-[#714B67]">
                {t(lang, 'الموردون', 'Vendors')}
              </button>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-[#714B67]">
                {t(lang, 'كشوف حسابات الموردين', 'Vendor Statements')}
              </span>
            </nav>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#1E1B2E]">
              {t(lang, 'كشوف حسابات الموردين', 'Vendor Statements')}
            </h1>
            <p className="mt-1 text-xs text-[#534D66]">
              {t(
                lang,
                'كشف حساب ديناميكي مستخرج حصراً من القيود المرحّلة على حسابات الذمم الدائنة والتسويات المعتمدة.',
                'Dynamic statement generated strictly from posted payable journal lines and active reconciliations.',
              )}
            </p>
          </div>
          {vendorFilter && (
            <button
              type="button"
              onClick={() => void loadStatement()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-xs font-medium text-[#534D66] hover:bg-[#F8F7FA]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t(lang, 'تحديث', 'Refresh')}</span>
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 gap-2.5 border-t border-[#E5E1EC] pt-3.5 sm:grid-cols-2 lg:grid-cols-6">
          <select
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className={inputCls}
            aria-label={t(lang, 'اختر المورد', 'Select vendor')}
          >
            <option value="">{t(lang, 'اختر المورد...', 'Select Vendor...')}</option>
            {vendors.map((v) => (
              <option key={v.id} value={String(v.id)}>
                {v.code} — {v.name}
              </option>
            ))}
          </select>

          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            disabled={!session?.isSuperAdmin}
            className={inputCls}
            aria-label={t(lang, 'الفرع', 'Branch')}
          >
            <option value="">{t(lang, 'كل الفروع', 'All Branches')}</option>
            {branches.map((b) => (
              <option key={b.id} value={String(b.id)}>
                {lang === 'ar' ? b.nameAr : b.nameEn}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={`${inputCls} font-mono`}
            aria-label={t(lang, 'من تاريخ', 'From date')}
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={`${inputCls} font-mono`}
            aria-label={t(lang, 'إلى تاريخ', 'To date')}
          />

          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className={inputCls}
            aria-label={t(lang, 'العملة', 'Currency')}
          >
            <option value="">{t(lang, 'كل العملات', 'All Currencies')}</option>
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={inputCls}
            aria-label={t(lang, 'حالة السداد', 'Payment Status')}
          >
            <option value="">{t(lang, 'كل حالات السداد', 'All Payment Statuses')}</option>
            <option value="unpaid">{t(lang, 'غير مسددة', 'Unpaid')}</option>
            <option value="partial">{t(lang, 'مسددة جزئياً', 'Partial')}</option>
            <option value="paid">{t(lang, 'مسددة', 'Paid')}</option>
            <option value="overpaid">{t(lang, 'مدفوعة بالزيادة', 'Overpaid')}</option>
            <option value="unallocated">{t(lang, 'غير مخصصة', 'Unallocated')}</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Cards when loaded */}
      {statement && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-xl border border-[#E5E1EC] bg-white px-4 py-3">
            <div className="text-[11px] font-medium text-[#766F89]">
              {t(lang, 'الرصيد الافتتاحي', 'Opening Balance')}
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-[#1E1B2E]">
              {formatMoneyDisplay(statement.openingBalance, baseCurrency)}{' '}
              <span className="text-[11px] font-normal text-[#766F89]">{baseCurrency}</span>
            </div>
          </div>
          <div className="rounded-xl border border-[#E5E1EC] bg-white px-4 py-3">
            <div className="text-[11px] font-medium text-[#766F89]">
              {t(lang, 'إجمالي المدين', 'Total Debit')}
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-[#1E1B2E]">
              {formatMoneyDisplay(statement.totalDebit, baseCurrency)}
            </div>
          </div>
          <div className="rounded-xl border border-[#E5E1EC] bg-white px-4 py-3">
            <div className="text-[11px] font-medium text-[#766F89]">
              {t(lang, 'إجمالي الدائن', 'Total Credit')}
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-[#1E1B2E]">
              {formatMoneyDisplay(statement.totalCredit, baseCurrency)}
            </div>
          </div>
          <div className="rounded-xl border border-[#E5E1EC] bg-white px-4 py-3">
            <div className="text-[11px] font-medium text-[#766F89]">
              {t(lang, 'الرصيد الختامي', 'Closing Balance')}
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-[#714B67]">
              {formatMoneyDisplay(statement.closingBalance, baseCurrency)}{' '}
              <span className="text-[11px] font-normal text-[#766F89]">{baseCurrency}</span>
            </div>
          </div>
          <div className="rounded-xl border border-[#E5E1EC] bg-white px-4 py-3">
            <div className="text-[11px] font-medium text-[#766F89]">
              {t(lang, 'إجمالي المستحق المفتوح', 'Open Payable')}
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-rose-700">
              {formatMoneyDisplay(statement.totalRemainingPayable, baseCurrency)}
            </div>
          </div>
        </div>
      )}

      {/* Statement Table */}
      <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E1EC] bg-[#F8F7FA] px-5 py-3 text-xs">
          <span className="font-semibold text-[#1E1B2E]">
            {statement?.vendor
              ? `${statement.vendor.code} — ${statement.vendor.name}`
              : t(lang, 'كشف حساب المورد (القيود المرحّلة فقط)', 'Vendor Statement (Posted Entries Only)')}
          </span>
          <span className="font-mono text-[#534D66] tabular-nums">
            {t(lang, 'الرصيد الافتتاحي المرحّل:', 'Opening Balance:')}{' '}
            {statement ? `${formatMoneyDisplay(statement.openingBalance, baseCurrency)} ${baseCurrency}` : '—'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1160px] border-collapse text-start">
            <thead>
              <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA]/60 text-xs font-semibold text-[#534D66]">
                <th className="px-3 py-3 text-start">{t(lang, 'التاريخ', 'Date')}</th>
                <th className="px-3 py-3 text-start">{t(lang, 'رقم المستند', 'Document No.')}</th>
                <th className="px-3 py-3 text-start">{t(lang, 'البيان', 'Description')}</th>
                <th className="px-3 py-3 text-end">{t(lang, 'مدين', 'Debit')}</th>
                <th className="px-3 py-3 text-end">{t(lang, 'دائن', 'Credit')}</th>
                <th className="px-3 py-3 text-end">{t(lang, 'الرصيد التراكمي', 'Running Balance')}</th>
                <th className="px-3 py-3 text-start">{t(lang, 'الاستحقاق', 'Due Date')}</th>
                <th className="px-3 py-3 text-end">{t(lang, 'المبلغ الأصلي', 'Original Amount')}</th>
                <th className="px-3 py-3 text-end">{t(lang, 'المسوّى', 'Reconciled')}</th>
                <th className="px-3 py-3 text-end">{t(lang, 'المتبقي', 'Remaining')}</th>
                <th className="px-3 py-3 text-start">{t(lang, 'حالة السداد', 'Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8F2] text-xs">
              {!vendorFilter ? (
                <tr>
                  <td colSpan={11} className="px-6 py-16 text-center text-[#766F89]">
                    {t(
                      lang,
                      'اختر مورداً من القائمة أعلاه لعرض كشف الحساب المرحّل.',
                      'Select a vendor above to load their posted account statement.',
                    )}
                  </td>
                </tr>
              ) : loading && !statement ? (
                <tr>
                  <td colSpan={11} className="px-6 py-16 text-center text-[#766F89]">
                    {t(lang, 'جارٍ استخراج كشف الحساب...', 'Generating vendor statement...')}
                  </td>
                </tr>
              ) : !statement || statement.lines.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-6 py-16 text-center">
                    <p className="text-sm font-semibold text-[#1E1B2E]">
                      {t(lang, 'لا توجد قيود مرحّلة مطابقة', 'No Posted Payable Lines Found')}
                    </p>
                    <p className="mx-auto mt-1 max-w-md text-xs text-[#766F89]">
                      {t(
                        lang,
                        'تُحتسب كشوف الحسابات حصراً من القيود المرحّلة على حسابات الذمم الدائنة. المسودات غير المرحّلة لا تظهر هنا.',
                        'Statements include posted payable journal lines only. Draft entries and draft transactions do not appear here.',
                      )}
                    </p>
                  </td>
                </tr>
              ) : (
                statement.lines.map((line) => (
                  <tr key={line.lineId} className="hover:bg-[#F8F7FA]/70">
                    <td className="px-3 py-3 font-mono tabular-nums whitespace-nowrap">
                      {line.transactionDate}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#714B67]">{line.documentNumber}</div>
                      {line.reference && (
                        <div className="font-mono text-[11px] text-[#766F89]">{line.reference}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 max-w-[200px] truncate" title={line.description}>
                      {line.description || '—'}
                    </td>
                    <td className="px-3 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                      {formatMoneyDisplay(line.debit, baseCurrency)}
                    </td>
                    <td className="px-3 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                      {formatMoneyDisplay(line.credit, baseCurrency)}
                    </td>
                    <td className="px-3 py-3 text-end font-mono tabular-nums font-semibold whitespace-nowrap text-[#1E1B2E]">
                      {formatMoneyDisplay(line.runningBalance, baseCurrency)}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums whitespace-nowrap">
                      {line.dueDate || '—'}
                    </td>
                    <td className="px-3 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                      {formatMoneyDisplay(line.originalAmount, baseCurrency)}
                    </td>
                    <td className="px-3 py-3 text-end font-mono tabular-nums whitespace-nowrap text-emerald-700">
                      {formatMoneyDisplay(line.reconciledAmount, baseCurrency)}
                    </td>
                    <td className="px-3 py-3 text-end font-mono tabular-nums font-semibold whitespace-nowrap">
                      {formatMoneyDisplay(line.remainingBalance, baseCurrency)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className={getStatusCls(line.paymentStatus)}>
                        {getStatusLabel(lang, line.paymentStatus)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
