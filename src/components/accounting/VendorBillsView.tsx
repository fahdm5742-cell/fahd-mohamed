import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  LogIn,
  Plus,
  RefreshCw,
  Shield,
  X,
} from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type AppLanguage,
  type BranchRecord,
  type CurrentSessionInfo,
  type VendorRecord,
} from '../../shared/types.ts';
import type {
  AccountRecord,
  JournalRecord,
  VendorBillRecord,
} from '../../shared/accountingTypes.ts';
import { accountingApi } from '../../lib/accountingApi.ts';
import {
  convertAmountToBase,
  formatMoneyDisplay,
  parseExchangeRate,
  parsePositiveAmount,
  scaledToAmountString,
} from '../../lib/accountingMath.ts';
import { todayIsoDate } from '../../lib/decimal.ts';
import { t } from '../../lib/i18n.ts';

interface VendorBillsViewProps {
  lang: AppLanguage;
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  vendors: VendorRecord[];
  branches: BranchRecord[];
  baseCurrency: string;
  initialVendorId?: number | null;
  embedded?: boolean;
  onSignIn: () => void;
  onGoDashboard: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

function hasBillPerm(
  session: CurrentSessionInfo | null,
  action: 'view' | 'create' | 'approve',
): boolean {
  if (!session || session.user.status !== 'active') return false;
  if (session.isSuperAdmin) return true;
  if (action === 'approve') {
    return Boolean(session.permissions.accounting?.approve || session.permissions.vendors?.approve);
  }
  return Boolean(
    session.permissions.accounting?.[action] ||
      session.permissions.vendors?.[action] ||
      session.permissions.external_suppliers?.[action],
  );
}

function getPaymentStatusLabel(lang: AppLanguage, status: VendorBillRecord['paymentStatus']): string {
  switch (status) {
    case 'draft':
      return t(lang, 'مسودة', 'Draft');
    case 'unpaid':
      return t(lang, 'غير مسددة', 'Unpaid');
    case 'partial':
      return t(lang, 'مسددة جزئياً', 'Partial');
    case 'paid':
      return t(lang, 'مسددة بالكامل', 'Paid');
    case 'overpaid':
      return t(lang, 'مدفوعة بالزيادة', 'Overpaid');
    case 'unallocated':
      return t(lang, 'غير مخصصة', 'Unallocated');
  }
}

function getPaymentStatusCls(status: VendorBillRecord['paymentStatus']): string {
  switch (status) {
    case 'paid':
      return 'text-emerald-700 font-semibold';
    case 'partial':
      return 'text-amber-700 font-semibold';
    case 'unpaid':
      return 'text-rose-700 font-semibold';
    case 'overpaid':
      return 'text-sky-700 font-semibold';
    default:
      return 'text-[#714B67] font-medium';
  }
}

export function VendorBillsView({
  lang,
  session,
  authLoading,
  vendors,
  branches,
  baseCurrency,
  initialVendorId = null,
  embedded = false,
  onSignIn,
  onGoDashboard,
  onToast,
}: VendorBillsViewProps) {
  const [bills, setBills] = useState<VendorBillRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [journals, setJournals] = useState<JournalRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [postingId, setPostingId] = useState<number | null>(null);

  const [vendorFilter, setVendorFilter] = useState(initialVendorId ? String(initialVendorId) : '');
  const [branchFilter, setBranchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Create modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [vendorId, setVendorId] = useState(initialVendorId ? String(initialVendorId) : '');
  const [branchId, setBranchId] = useState('');
  const [journalId, setJournalId] = useState('');
  const [debitAccountId, setDebitAccountId] = useState('');
  const [payableAccountId, setPayableAccountId] = useState('');
  const [billDate, setBillDate] = useState(todayIsoDate());
  const [dueDate, setDueDate] = useState(todayIsoDate());
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');
  const [amountCurrency, setAmountCurrency] = useState('');
  const [currency, setCurrency] = useState(baseCurrency);
  const [exchangeRate, setExchangeRate] = useState('1.00000000');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canView = hasBillPerm(session, 'view');
  const canCreate = hasBillPerm(session, 'create');
  const canApprove = hasBillPerm(session, 'approve');

  const loadData = useCallback(async () => {
    if (!session || !canView) return;
    setLoading(true);
    setError(null);
    try {
      const [billsRes, accRes, jRes] = await Promise.all([
        accountingApi.listVendorBills({
          vendorId: vendorFilter ? Number(vendorFilter) : null,
          branchId: branchFilter ? Number(branchFilter) : null,
          status: statusFilter || undefined,
        }),
        accountingApi.listAccounts({ activeOnly: true }),
        accountingApi.listJournals({ activeOnly: true }),
      ]);
      setBills(billsRes.bills);
      setAccounts(accRes.accounts);
      setJournals(jRes.journals);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر تحميل فواتير الموردين.', 'Failed to load vendor bills.'),
      );
    } finally {
      setLoading(false);
    }
  }, [session, canView, vendorFilter, branchFilter, statusFilter, lang]);

  useEffect(() => {
    if (!authLoading && session && canView) {
      void loadData();
    }
  }, [authLoading, session, canView, loadData]);

  const payableAccounts = useMemo(
    () => accounts.filter((a) => a.accountType === 'payable' && a.allowReconciliation),
    [accounts],
  );

  const purchaseJournals = useMemo(
    () => journals.filter((j) => j.journalType === 'purchase' || j.journalType === 'general'),
    [journals],
  );

  const previewBaseAmount = useMemo(() => {
    const amt = parsePositiveAmount(amountCurrency);
    const rate = parseExchangeRate(exchangeRate);
    if (amt === null || rate === null) return null;
    if (currency.toUpperCase() === baseCurrency.toUpperCase()) {
      return scaledToAmountString(amt);
    }
    return scaledToAmountString(convertAmountToBase(amt, rate, baseCurrency));
  }, [amountCurrency, exchangeRate, currency, baseCurrency]);

  const openCreateModal = () => {
    const defaultJournal =
      purchaseJournals.find((j) => j.journalType === 'purchase') ?? purchaseJournals[0];
    const defaultPayable =
      defaultJournal?.defaultCreditAccountId &&
      payableAccounts.some((a) => a.id === defaultJournal.defaultCreditAccountId)
        ? String(defaultJournal.defaultCreditAccountId)
        : payableAccounts[0]
          ? String(payableAccounts[0].id)
          : '';
    const defaultDebit = defaultJournal?.defaultDebitAccountId
      ? String(defaultJournal.defaultDebitAccountId)
      : '';
    const preVendor = initialVendorId ? vendors.find((v) => v.id === initialVendorId) : undefined;

    setVendorId(initialVendorId ? String(initialVendorId) : '');
    setBranchId(session?.user.branchId ? String(session.user.branchId) : '');
    setJournalId(defaultJournal ? String(defaultJournal.id) : '');
    setDebitAccountId(defaultDebit);
    setPayableAccountId(defaultPayable);
    setBillDate(todayIsoDate());
    setDueDate(todayIsoDate());
    setReference('');
    setDescription('');
    setAmountCurrency('');
    const cur = preVendor?.currency ?? baseCurrency;
    setCurrency(cur);
    setExchangeRate(cur.toUpperCase() === baseCurrency.toUpperCase() ? '1.00000000' : '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    if (!vendorId || !journalId || !debitAccountId || !payableAccountId) {
      setFormError(
        t(
          lang,
          'يرجى تحديد المورد واليومية وحساب المدين (المصروف/المخزون) وحساب الذمم الدائنة.',
          'Please select Vendor, Journal, Debit Account, and Payable Account.',
        ),
      );
      return;
    }

    if (parsePositiveAmount(amountCurrency) === null) {
      setFormError(t(lang, 'يرجى إدخال مبلغ صحيح أكبر من صفر.', 'Please enter a valid positive amount.'));
      return;
    }

    if (parseExchangeRate(exchangeRate) === null) {
      setFormError(t(lang, 'يرجى إدخال سعر صرف صحيح أكبر من صفر.', 'Please enter a valid positive exchange rate.'));
      return;
    }

    setSaving(true);
    try {
      const res = await accountingApi.createVendorBill({
        vendorId: Number(vendorId),
        branchId: branchId ? Number(branchId) : null,
        journalId: Number(journalId),
        debitAccountId: Number(debitAccountId),
        payableAccountId: Number(payableAccountId),
        billDate,
        dueDate,
        reference: reference.trim(),
        description: description.trim(),
        amountCurrency: amountCurrency.trim(),
        currency: currency.trim().toUpperCase(),
        exchangeRate: exchangeRate.trim(),
      });
      setModalOpen(false);
      onToast(
        'success',
        t(
          lang,
          `تم حفظ مسودة الفاتورة ${res.bill.billNumber}. الترحيل إجراء منفصل.`,
          `Draft bill ${res.bill.billNumber} saved. Posting is a separate step.`,
        ),
      );
      await loadData();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر حفظ فاتورة المورد.', 'Failed to save vendor bill.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePostBill = async (bill: VendorBillRecord) => {
    if (!canApprove || postingId !== null) return;
    setPostingId(bill.id);
    setError(null);
    try {
      const res = await accountingApi.postVendorBill(bill.id);
      onToast(
        'success',
        t(
          lang,
          `تم ترحيل الفاتورة ${res.bill.billNumber} وتوليد القيد ${res.bill.journalEntryNumber ?? ''}.`,
          `Bill ${res.bill.billNumber} posted (${res.bill.journalEntryNumber ?? ''}).`,
        ),
      );
      await loadData();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر ترحيل الفاتورة.', 'Failed to post vendor bill.');
      setError(msg);
      onToast('error', msg);
    } finally {
      setPostingId(null);
    }
  };

  const inputCls =
    'rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs text-[#1E1B2E] focus:border-[#714B67] focus:outline-none disabled:bg-[#F3F1F6] disabled:text-[#766F89]';
  const modalInputCls =
    'w-full rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-sm text-[#1E1B2E] focus:border-[#714B67] focus:outline-none';

  if (!authLoading && !session) {
    return (
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-10 text-center">
        <LogIn className="mx-auto h-6 w-6 text-[#714B67]" />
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
          {t(lang, 'ليس لديك صلاحية عرض فواتير الموردين', 'Access Denied')}
        </h2>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            {!embedded && (
              <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[#766F89]">
                <button type="button" onClick={onGoDashboard} className="hover:text-[#714B67]">
                  {t(lang, 'المحاسبة', 'Accounting')}
                </button>
                <span>/</span>
                <span>{t(lang, 'الموردون', 'Vendors')}</span>
                <span>/</span>
                <span className="font-medium text-[#714B67]">
                  {t(lang, 'فواتير الموردين', 'Vendor Bills')}
                </span>
              </nav>
            )}
            <h2 className={`${embedded ? 'text-lg' : 'mt-1.5 text-xl'} font-bold tracking-tight text-[#1E1B2E]`}>
              {t(lang, 'فواتير الموردين (قابلة للترحيل)', 'Vendor Bills (Postable)')}
            </h2>
            <p className="mt-1 text-xs text-[#534D66]">
              {t(
                lang,
                'تُحفظ الفواتير كمسودات ولا تُرحّل تلقائياً. عند الترحيل يُنشأ قيد مزدوج: مدين (الحساب المختار صراحةً) / دائن (الذمم الدائنة).',
                'Bills are created as drafts and never auto-posted. Posting generates a balanced entry: Debit (explicitly configured account) / Credit (Accounts Payable).',
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-xs font-medium text-[#534D66] hover:bg-[#F8F7FA]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t(lang, 'تحديث', 'Refresh')}</span>
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5E3C56]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t(lang, 'فاتورة مورد جديدة', 'New Vendor Bill')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 border-t border-[#E5E1EC] pt-3.5 sm:grid-cols-3">
          <select value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} className={inputCls}>
            <option value="">{t(lang, 'كل الموردين', 'All Vendors')}</option>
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
          >
            <option value="">
              {session?.isSuperAdmin
                ? t(lang, 'كل الفروع', 'All Branches')
                : t(lang, 'فرع الحساب فقط', 'My Branch Scope')}
            </option>
            {branches.map((b) => (
              <option key={b.id} value={String(b.id)}>
                {lang === 'ar' ? b.nameAr : b.nameEn}
              </option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls}>
            <option value="">{t(lang, 'كل الحالات', 'All Statuses')}</option>
            <option value="draft">{t(lang, 'مسودة', 'Draft')}</option>
            <option value="posted">{t(lang, 'مرحّلة', 'Posted')}</option>
            <option value="reversed">{t(lang, 'معكوسة', 'Reversed')}</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] border-collapse text-start">
            <thead>
              <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                <th className="px-3.5 py-3 text-start">{t(lang, 'رقم الفاتورة', 'Bill No.')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'المورد', 'Vendor')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'التاريخ', 'Bill Date')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'الاستحقاق', 'Due Date')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'الحساب المدين', 'Debit Account')}</th>
                <th className="px-3.5 py-3 text-end">{t(lang, 'المبلغ', 'Amount')}</th>
                <th className="px-3.5 py-3 text-end">{t(lang, 'المعادل بالأساسية', 'Base Amount')}</th>
                <th className="px-3.5 py-3 text-end">{t(lang, 'المسوّى', 'Reconciled')}</th>
                <th className="px-3.5 py-3 text-end">{t(lang, 'المتبقي', 'Remaining')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'القيد', 'Entry')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'حالة السداد', 'Payment Status')}</th>
                <th className="px-3.5 py-3 text-end">{t(lang, 'إجراء', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8F2] text-xs">
              {bills.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-6 py-14 text-center text-[#766F89]">
                    {loading
                      ? t(lang, 'جارٍ تحميل الفواتير...', 'Loading vendor bills...')
                      : t(lang, 'لا توجد فواتير موردين بعد.', 'No vendor bills recorded yet.')}
                  </td>
                </tr>
              ) : (
                bills.map((bill) => (
                  <tr key={bill.id} className="hover:bg-[#F8F7FA]/70">
                    <td className="px-3.5 py-3 font-mono font-semibold text-[#714B67] whitespace-nowrap">
                      {bill.billNumber}
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <div className="font-semibold text-[#1E1B2E]">{bill.vendorName}</div>
                      <div className="font-mono text-[11px] text-[#766F89]">{bill.vendorCode}</div>
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums whitespace-nowrap">{bill.billDate}</td>
                    <td className="px-3.5 py-3 font-mono tabular-nums whitespace-nowrap">{bill.dueDate}</td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <span className="font-mono text-[#766F89]">{bill.debitAccountCode}</span>{' '}
                      <span>{lang === 'ar' ? bill.debitAccountNameAr : bill.debitAccountNameEn}</span>
                    </td>
                    <td className="px-3.5 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                      {formatMoneyDisplay(bill.amountCurrency, bill.currency)} {bill.currency}
                    </td>
                    <td className="px-3.5 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                      {formatMoneyDisplay(bill.amountBase, bill.baseCurrency)} {bill.baseCurrency}
                    </td>
                    <td className="px-3.5 py-3 text-end font-mono tabular-nums whitespace-nowrap text-emerald-700">
                      {formatMoneyDisplay(bill.reconciledBase, bill.baseCurrency)}
                    </td>
                    <td className="px-3.5 py-3 text-end font-mono tabular-nums font-semibold whitespace-nowrap">
                      {formatMoneyDisplay(bill.remainingBase, bill.baseCurrency)}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-[#534D66] whitespace-nowrap">
                      {bill.journalEntryNumber || '—'}
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <span className={getPaymentStatusCls(bill.paymentStatus)}>
                        {getPaymentStatusLabel(lang, bill.paymentStatus)}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-end whitespace-nowrap">
                      {bill.status === 'draft' && canApprove ? (
                        <button
                          type="button"
                          onClick={() => void handlePostBill(bill)}
                          disabled={postingId === bill.id}
                          className="inline-flex items-center gap-1 rounded-md bg-[#714B67] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#5E3C56] disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{postingId === bill.id ? '...' : t(lang, 'ترحيل', 'Post')}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#766F89]">
                          {bill.status === 'posted'
                            ? t(lang, 'مرحّلة', 'Posted')
                            : bill.status === 'reversed'
                              ? t(lang, 'معكوسة', 'Reversed')
                              : t(lang, 'مسودة', 'Draft')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B2E]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E5E1EC] bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E1EC] bg-[#F8F7FA] px-5 py-3.5">
              <h3 className="text-base font-bold text-[#1E1B2E]">
                {t(lang, 'فاتورة مورد جديدة (مسودة)', 'New Vendor Bill (Draft)')}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-[#766F89] hover:bg-[#ECE8F2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4 p-5">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {formError}
                </div>
              )}
              <div className="rounded-lg border border-[#E5E1EC] bg-[#F8F4F7] px-3.5 py-2.5 text-xs text-[#5C3B54]">
                {t(
                  lang,
                  'لا يتم تصنيف تكاليف الشحن كمصروف تلقائياً. اختر حساب المدين المناسب صراحةً (مشتريات / مخزون / شحن خارجي وفق السياسة المعتمدة).',
                  'Freight costs are never auto-classified as expenses. Explicitly select the appropriate debit account (Purchases, Inventory, or Freight Cost per approved policy).',
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'المورد', 'Vendor')} *
                  </label>
                  <select
                    value={vendorId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setVendorId(nextId);
                      const v = vendors.find((item) => String(item.id) === nextId);
                      if (v) {
                        setCurrency(v.currency);
                        if (v.currency.toUpperCase() === baseCurrency.toUpperCase()) {
                          setExchangeRate('1.00000000');
                        }
                      }
                    }}
                    className={modalInputCls}
                    required
                  >
                    <option value="">{t(lang, 'اختر المورد...', 'Select vendor...')}</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={String(v.id)}>
                        {v.code} — {v.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'الفرع', 'Branch')}
                  </label>
                  <select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    disabled={!session?.isSuperAdmin && Boolean(session?.user.branchId)}
                    className={modalInputCls}
                  >
                    <option value="">{t(lang, 'بدون فرع محدد', 'No specific branch')}</option>
                    {branches.map((b) => (
                      <option key={b.id} value={String(b.id)}>
                        {lang === 'ar' ? b.nameAr : b.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'اليومية', 'Journal')} *
                  </label>
                  <select value={journalId} onChange={(e) => setJournalId(e.target.value)} className={modalInputCls} required>
                    <option value="">{t(lang, 'اختر اليومية...', 'Select journal...')}</option>
                    {purchaseJournals.map((j) => (
                      <option key={j.id} value={String(j.id)}>
                        {j.code} — {lang === 'ar' ? j.nameAr : j.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'حساب المدين (المشتريات / المخزون / التكلفة)', 'Debit Account')} *
                  </label>
                  <select value={debitAccountId} onChange={(e) => setDebitAccountId(e.target.value)} className={modalInputCls} required>
                    <option value="">{t(lang, 'اختر حساب المدين...', 'Select debit account...')}</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.code} — {lang === 'ar' ? a.nameAr : a.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'حساب الذمم الدائنة (قابل للتسوية)', 'Accounts Payable Account (Reconcilable)')} *
                  </label>
                  <select value={payableAccountId} onChange={(e) => setPayableAccountId(e.target.value)} className={modalInputCls} required>
                    <option value="">{t(lang, 'اختر حساب الذمم الدائنة...', 'Select payable account...')}</option>
                    {payableAccounts.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.code} — {lang === 'ar' ? a.nameAr : a.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'تاريخ الفاتورة', 'Bill Date')} *
                  </label>
                  <input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} className={`${modalInputCls} font-mono`} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'تاريخ الاستحقاق', 'Due Date')} *
                  </label>
                  <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={`${modalInputCls} font-mono`} required />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'المبلغ', 'Amount')} *
                  </label>
                  <input
                    value={amountCurrency}
                    onChange={(e) => setAmountCurrency(e.target.value)}
                    placeholder="0.00"
                    className={`${modalInputCls} font-mono tabular-nums`}
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                      {t(lang, 'العملة', 'Currency')} *
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => {
                        const c = e.target.value;
                        setCurrency(c);
                        if (c.toUpperCase() === baseCurrency.toUpperCase()) {
                          setExchangeRate('1.00000000');
                        }
                      }}
                      className={modalInputCls}
                    >
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                      {t(lang, 'سعر الصرف', 'FX Rate')} *
                    </label>
                    <input
                      value={exchangeRate}
                      onChange={(e) => setExchangeRate(e.target.value)}
                      disabled={currency.toUpperCase() === baseCurrency.toUpperCase()}
                      className={`${modalInputCls} font-mono tabular-nums disabled:bg-[#F3F1F6]`}
                      required
                    />
                  </div>
                </div>

                {previewBaseAmount && (
                  <div className="sm:col-span-2 rounded-lg border border-[#E5E1EC] bg-[#F8F7FA] px-3 py-2 text-xs text-[#534D66] flex items-center justify-between">
                    <span>{t(lang, 'المعادل بالعملة الأساسية:', 'Base currency equivalent:')}</span>
                    <span className="font-mono font-bold tabular-nums text-[#1E1B2E]">
                      {formatMoneyDisplay(previewBaseAmount, baseCurrency)} {baseCurrency}
                    </span>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'المرجع / B/L', 'Reference / B/L')}
                  </label>
                  <input value={reference} onChange={(e) => setReference(e.target.value)} className={`${modalInputCls} font-mono`} />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'البيان', 'Description')} *
                  </label>
                  <input value={description} onChange={(e) => setDescription(e.target.value)} className={modalInputCls} required />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-[#E5E1EC] pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-[#D4CEE0] px-4 py-2 text-xs font-semibold text-[#534D66]"
                >
                  {t(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#714B67] px-5 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {saving ? t(lang, 'جارٍ الحفظ...', 'Saving...') : t(lang, 'حفظ كمسودة', 'Save Draft')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
