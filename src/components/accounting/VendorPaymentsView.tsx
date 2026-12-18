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
  VendorPaymentKind,
  VendorPaymentRecord,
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

interface VendorPaymentsViewProps {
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
  onOpenReconciliation?: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const PAYMENT_KINDS: Array<{ id: VendorPaymentKind; ar: string; en: string }> = [
  { id: 'full', ar: 'سداد كامل', en: 'Full Payment' },
  { id: 'partial', ar: 'سداد جزئي', en: 'Partial Payment' },
  { id: 'advance', ar: 'دفعة مقدمة', en: 'Advance Payment' },
  { id: 'overpayment', ar: 'دفع بالزيادة', en: 'Overpayment' },
  { id: 'unallocated', ar: 'غير مخصص', en: 'Unallocated' },
];

function hasPayPerm(
  session: CurrentSessionInfo | null,
  action: 'view' | 'create' | 'approve',
): boolean {
  if (!session || session.user.status !== 'active') return false;
  if (session.isSuperAdmin) return true;
  if (action === 'approve') {
    return Boolean(session.permissions.payments?.approve || session.permissions.accounting?.approve);
  }
  return Boolean(
    session.permissions.payments?.[action] ||
      session.permissions.accounting?.[action] ||
      session.permissions.vendors?.[action],
  );
}

function getKindLabel(lang: AppLanguage, kind: VendorPaymentKind): string {
  const found = PAYMENT_KINDS.find((k) => k.id === kind);
  return found ? (lang === 'ar' ? found.ar : found.en) : kind;
}

export function VendorPaymentsView({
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
  onOpenReconciliation,
  onToast,
}: VendorPaymentsViewProps) {
  const [payments, setPayments] = useState<VendorPaymentRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [journals, setJournals] = useState<JournalRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [postingId, setPostingId] = useState<number | null>(null);

  const [vendorFilter, setVendorFilter] = useState(initialVendorId ? String(initialVendorId) : '');
  const [branchFilter, setBranchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [vendorId, setVendorId] = useState(initialVendorId ? String(initialVendorId) : '');
  const [branchId, setBranchId] = useState('');
  const [journalId, setJournalId] = useState('');
  const [payableAccountId, setPayableAccountId] = useState('');
  const [liquidityAccountId, setLiquidityAccountId] = useState('');
  const [paymentKind, setPaymentKind] = useState<VendorPaymentKind>('partial');
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');
  const [amountCurrency, setAmountCurrency] = useState('');
  const [currency, setCurrency] = useState(baseCurrency);
  const [exchangeRate, setExchangeRate] = useState('1.00000000');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canView = hasPayPerm(session, 'view');
  const canCreate = hasPayPerm(session, 'create');
  const canApprove = hasPayPerm(session, 'approve');

  const loadData = useCallback(async () => {
    if (!session || !canView) return;
    setLoading(true);
    setError(null);
    try {
      const [payRes, accRes, jRes] = await Promise.all([
        accountingApi.listVendorPayments({
          vendorId: vendorFilter ? Number(vendorFilter) : null,
          branchId: branchFilter ? Number(branchFilter) : null,
          status: statusFilter || undefined,
        }),
        accountingApi.listAccounts({ activeOnly: true }),
        accountingApi.listJournals({ activeOnly: true }),
      ]);
      setPayments(payRes.payments);
      setAccounts(accRes.accounts);
      setJournals(jRes.journals);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر تحميل مدفوعات الموردين.', 'Failed to load vendor payments.'),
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

  const liquidityJournals = useMemo(
    () => journals.filter((j) => j.journalType === 'bank' || j.journalType === 'cash'),
    [journals],
  );
  const payableAccounts = useMemo(
    () => accounts.filter((a) => a.accountType === 'payable' && a.allowReconciliation),
    [accounts],
  );
  const liquidityAccounts = useMemo(
    () => accounts.filter((a) => a.accountType === 'bank' || a.accountType === 'cash'),
    [accounts],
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
    const defJournal = liquidityJournals[0];
    const defPayable =
      defJournal?.defaultDebitAccountId &&
      payableAccounts.some((a) => a.id === defJournal.defaultDebitAccountId)
        ? String(defJournal.defaultDebitAccountId)
        : payableAccounts[0]
          ? String(payableAccounts[0].id)
          : '';
    const defLiquidity =
      defJournal?.defaultCreditAccountId &&
      liquidityAccounts.some((a) => a.id === defJournal.defaultCreditAccountId)
        ? String(defJournal.defaultCreditAccountId)
        : liquidityAccounts[0]
          ? String(liquidityAccounts[0].id)
          : '';
    const preVendor = initialVendorId ? vendors.find((v) => v.id === initialVendorId) : undefined;
    const cur = preVendor?.currency ?? baseCurrency;

    setVendorId(initialVendorId ? String(initialVendorId) : '');
    setBranchId(session?.user.branchId ? String(session.user.branchId) : '');
    setJournalId(defJournal ? String(defJournal.id) : '');
    setPayableAccountId(defPayable);
    setLiquidityAccountId(defLiquidity);
    setPaymentKind('partial');
    setPaymentDate(todayIsoDate());
    setReference('');
    setDescription('');
    setAmountCurrency('');
    setCurrency(cur);
    setExchangeRate(cur.toUpperCase() === baseCurrency.toUpperCase() ? '1.00000000' : '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    if (!vendorId || !journalId || !payableAccountId || !liquidityAccountId) {
      setFormError(
        t(
          lang,
          'يرجى اختيار المورد ويومية البنك/الصندوق وحساب الذمم الدائنة وحساب النقدية.',
          'Please select Vendor, Bank/Cash Journal, Payable Account, and Liquidity Account.',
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
      const res = await accountingApi.createVendorPayment({
        vendorId: Number(vendorId),
        branchId: branchId ? Number(branchId) : null,
        journalId: Number(journalId),
        payableAccountId: Number(payableAccountId),
        liquidityAccountId: Number(liquidityAccountId),
        paymentKind,
        paymentDate,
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
          `تم حفظ مسودة سند الصرف ${res.payment.paymentNumber}. الترحيل والتسوية إجراءان منفصلان.`,
          `Draft payment ${res.payment.paymentNumber} saved. Posting and reconciliation are separate actions.`,
        ),
      );
      await loadData();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر حفظ سند الصرف.', 'Failed to save vendor payment.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePost = async (payment: VendorPaymentRecord) => {
    if (!canApprove || postingId !== null) return;
    setPostingId(payment.id);
    setError(null);
    try {
      const res = await accountingApi.postVendorPayment(payment.id);
      onToast(
        'success',
        t(
          lang,
          `تم ترحيل الدفعة ${res.payment.paymentNumber} (${res.payment.journalEntryNumber ?? ''}). يمكنك الآن تسويتها مع الفواتير.`,
          `Payment ${res.payment.paymentNumber} posted (${res.payment.journalEntryNumber ?? ''}). You may now reconcile it against bills.`,
        ),
      );
      await loadData();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر ترحيل الدفعة.', 'Failed to post payment.');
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
          {t(lang, 'ليس لديك صلاحية عرض مدفوعات الموردين', 'Access Denied')}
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
                <span>{t(lang, 'المدفوعات', 'Payments')}</span>
                <span>/</span>
                <span className="font-medium text-[#714B67]">
                  {t(lang, 'مدفوعات الموردين', 'Vendor Payments')}
                </span>
              </nav>
            )}
            <h2 className={`${embedded ? 'text-lg' : 'mt-1.5 text-xl'} font-bold tracking-tight text-[#1E1B2E]`}>
              {t(lang, 'مدفوعات الموردين (سندات الصرف)', 'Vendor Payments')}
            </h2>
            <p className="mt-1 text-xs text-[#534D66]">
              {t(
                lang,
                'يُولّد ترحيل السند قيداً مزدوجاً: مدين (الذمم الدائنة) / دائن (البنك أو الصندوق). تخصيص الدفعة على الفواتير يتم من شاشة التسوية.',
                'Posting generates a balanced entry: Debit (Accounts Payable) / Credit (Bank or Cash). Matching payments against bills is a separate reconciliation action.',
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenReconciliation && (
              <button
                type="button"
                onClick={onOpenReconciliation}
                className="rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-xs font-medium text-[#714B67] hover:bg-[#F8F4F7]"
              >
                {t(lang, 'شاشة التسوية', 'Open Reconciliation')}
              </button>
            )}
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
                <span>{t(lang, 'سند صرف جديد', 'New Payment')}</span>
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
            <option value="posted">{t(lang, 'مرحّل', 'Posted')}</option>
            <option value="reversed">{t(lang, 'معكوس', 'Reversed')}</option>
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
          <table className="w-full min-w-[1080px] border-collapse text-start">
            <thead>
              <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                <th className="px-3.5 py-3 text-start">{t(lang, 'رقم السند', 'Payment No.')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'المورد', 'Vendor')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'التاريخ', 'Date')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'التصنيف', 'Kind')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'حساب الصرف', 'Bank/Cash')}</th>
                <th className="px-3.5 py-3 text-end">{t(lang, 'المبلغ', 'Amount')}</th>
                <th className="px-3.5 py-3 text-end">{t(lang, 'المعادل بالأساسية', 'Base Amount')}</th>
                <th className="px-3.5 py-3 text-end">{t(lang, 'المخصص', 'Allocated')}</th>
                <th className="px-3.5 py-3 text-end">{t(lang, 'غير المخصص', 'Unallocated')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'القيد', 'Entry')}</th>
                <th className="px-3.5 py-3 text-end">{t(lang, 'إجراء', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8F2] text-xs">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-6 py-14 text-center text-[#766F89]">
                    {loading
                      ? t(lang, 'جارٍ تحميل المدفوعات...', 'Loading vendor payments...')
                      : t(lang, 'لا توجد سندات صرف بعد.', 'No vendor payments recorded yet.')}
                  </td>
                </tr>
              ) : (
                payments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-[#F8F7FA]/70">
                    <td className="px-3.5 py-3 font-mono font-semibold text-[#714B67] whitespace-nowrap">
                      {pay.paymentNumber}
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <div className="font-semibold text-[#1E1B2E]">{pay.vendorName}</div>
                      <div className="font-mono text-[11px] text-[#766F89]">{pay.vendorCode}</div>
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums whitespace-nowrap">{pay.paymentDate}</td>
                    <td className="px-3.5 py-3 whitespace-nowrap">{getKindLabel(lang, pay.paymentKind)}</td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <span className="font-mono text-[#766F89]">{pay.liquidityAccountCode}</span>{' '}
                      <span>{lang === 'ar' ? pay.liquidityAccountNameAr : pay.liquidityAccountNameEn}</span>
                    </td>
                    <td className="px-3.5 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                      {formatMoneyDisplay(pay.amountCurrency, pay.currency)} {pay.currency}
                    </td>
                    <td className="px-3.5 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                      {formatMoneyDisplay(pay.amountBase, pay.baseCurrency)} {pay.baseCurrency}
                    </td>
                    <td className="px-3.5 py-3 text-end font-mono tabular-nums whitespace-nowrap text-emerald-700">
                      {formatMoneyDisplay(pay.allocatedBase, pay.baseCurrency)}
                    </td>
                    <td className="px-3.5 py-3 text-end font-mono tabular-nums font-semibold whitespace-nowrap">
                      {formatMoneyDisplay(pay.unallocatedBase, pay.baseCurrency)}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-[#534D66] whitespace-nowrap">
                      {pay.journalEntryNumber || '—'}
                    </td>
                    <td className="px-3.5 py-3 text-end whitespace-nowrap">
                      {pay.status === 'draft' && canApprove ? (
                        <button
                          type="button"
                          onClick={() => void handlePost(pay)}
                          disabled={postingId === pay.id}
                          className="inline-flex items-center gap-1 rounded-md bg-[#714B67] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#5E3C56] disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{postingId === pay.id ? '...' : t(lang, 'ترحيل', 'Post')}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#766F89]">
                          {pay.status === 'posted'
                            ? t(lang, 'مرحّل', 'Posted')
                            : pay.status === 'reversed'
                              ? t(lang, 'معكوس', 'Reversed')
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
                {t(lang, 'سند صرف مورد جديد (مسودة)', 'New Vendor Payment (Draft)')}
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
                  'تصنيف الدفعة (كاملة / جزئية / مقدمة / زيادة / غير مخصصة) هو وسم تعريفي فقط؛ ويُحسب المتبقي فعلياً من التسويات المرحّلة.',
                  'Payment kind is strictly a descriptive tag; actual settled and unallocated amounts are derived from posted reconciliations.',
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
                    {t(lang, 'تصنيف الدفعة', 'Payment Kind')} *
                  </label>
                  <select
                    value={paymentKind}
                    onChange={(e) => setPaymentKind(e.target.value as VendorPaymentKind)}
                    className={modalInputCls}
                  >
                    {PAYMENT_KINDS.map((k) => (
                      <option key={k.id} value={k.id}>
                        {lang === 'ar' ? k.ar : k.en}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'يومية البنك / الصندوق', 'Bank / Cash Journal')} *
                  </label>
                  <select value={journalId} onChange={(e) => setJournalId(e.target.value)} className={modalInputCls} required>
                    <option value="">{t(lang, 'اختر اليومية...', 'Select journal...')}</option>
                    {liquidityJournals.map((j) => (
                      <option key={j.id} value={String(j.id)}>
                        {j.code} — {lang === 'ar' ? j.nameAr : j.nameEn}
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
                    {t(lang, 'حساب الذمم الدائنة (مدين)', 'Payable Account (Debit)')} *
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
                    {t(lang, 'حساب البنك / الصندوق (دائن)', 'Bank / Cash Account (Credit)')} *
                  </label>
                  <select value={liquidityAccountId} onChange={(e) => setLiquidityAccountId(e.target.value)} className={modalInputCls} required>
                    <option value="">{t(lang, 'اختر حساب الصرف...', 'Select bank/cash account...')}</option>
                    {liquidityAccounts.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.code} — {lang === 'ar' ? a.nameAr : a.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'تاريخ الدفعة', 'Payment Date')} *
                  </label>
                  <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className={`${modalInputCls} font-mono`} required />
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
                    {t(lang, 'المرجع البنكي / الشيك', 'Reference')}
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
