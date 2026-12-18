import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Eye,
  LogIn,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
} from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type AppLanguage,
  type BranchRecord,
  type CurrentSessionInfo,
  type VendorRecord,
  type VendorTransactionRecord,
  type VendorTransactionType,
} from '../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { formatDecimalForDisplay } from '../../lib/decimal.ts';
import { t } from '../../lib/i18n.ts';
import {
  VendorTransactionFormModal,
  type VendorTransactionFormPayload,
} from './VendorTransactionFormModal.tsx';
import { VendorTransactionDetailsModal } from './VendorTransactionDetailsModal.tsx';
import { VendorBillsView } from '../accounting/VendorBillsView.tsx';
import { VendorPaymentsView } from '../accounting/VendorPaymentsView.tsx';

interface VendorTransactionsViewProps {
  lang: AppLanguage;
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  vendors: VendorRecord[];
  branches: BranchRecord[];
  defaultCurrency: string;
  initialVendorId?: number | null;
  onSignIn: () => void;
  onGoDashboard: () => void;
  onGoVendors: () => void;
  onOpenReconciliation?: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const TRANSACTION_TYPES: Array<{
  id: VendorTransactionType;
  ar: string;
  en: string;
  dotCls: string;
}> = [
  { id: 'opening_balance', ar: 'رصيد افتتاحي', en: 'Opening Balance', dotCls: 'bg-[#714B67]' },
  { id: 'credit', ar: 'دائن (فاتورة)', en: 'Credit (Invoice)', dotCls: 'bg-amber-600' },
  { id: 'debit', ar: 'مدين (دفعة / تسوية)', en: 'Debit (Pmt/Adj)', dotCls: 'bg-sky-600' },
  { id: 'deposit', ar: 'دفعة مقدمة', en: 'Deposit', dotCls: 'bg-teal-600' },
];

function checkTxPerm(
  session: CurrentSessionInfo | null,
  action: 'view' | 'create' | 'edit',
): boolean {
  if (!session || session.user.status !== 'active') return false;
  if (session.isSuperAdmin) return true;
  return Boolean(
    session.permissions.vendors?.[action] ||
      session.permissions.external_suppliers?.[action],
  );
}

function getTypeMeta(type: VendorTransactionType) {
  return (
    TRANSACTION_TYPES.find((item) => item.id === type) ?? TRANSACTION_TYPES[1]!
  );
}

export function VendorTransactionsView({
  lang,
  session,
  authLoading,
  vendors,
  branches,
  defaultCurrency,
  initialVendorId = null,
  onSignIn,
  onGoDashboard,
  onGoVendors,
  onOpenReconciliation,
  onToast,
}: VendorTransactionsViewProps) {
  const [activeTab, setActiveTab] = useState<'drafts' | 'bills' | 'payments'>('drafts');
  const [vendorFilter, setVendorFilter] = useState(initialVendorId ? String(initialVendorId) : '');
  const [typeFilter, setTypeFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');

  const [transactions, setTransactions] = useState<VendorTransactionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editingTx, setEditingTx] = useState<VendorTransactionRecord | null>(null);
  const [detailsTxId, setDetailsTxId] = useState<number | null>(null);

  const canView = checkTxPerm(session, 'view');
  const canCreate = checkTxPerm(session, 'create');
  const canEdit = checkTxPerm(session, 'edit');

  const loadTransactions = useCallback(async () => {
    if (!session || !canView) {
      setTransactions([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.listVendorTransactions({
        vendorId: vendorFilter ? Number(vendorFilter) : null,
        type: (typeFilter || 'all') as VendorTransactionType | 'all',
        status: 'all',
        branchId: branchFilter ? Number(branchFilter) : null,
        currency: currencyFilter || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        search: search || undefined,
      });
      setTransactions(res.transactions);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر تحميل حركات الموردين.', 'Unable to load vendor transactions.'),
      );
    } finally {
      setLoading(false);
    }
  }, [session, canView, vendorFilter, typeFilter, branchFilter, currencyFilter, dateFrom, dateTo, search, lang]);

  useEffect(() => {
    if (authLoading || !session || !canView) return;
    const handle = window.setTimeout(() => {
      void loadTransactions();
    }, 150);
    return () => window.clearTimeout(handle);
  }, [authLoading, session, canView, loadTransactions]);

  // Pure count breakdown by transaction type — never computes running balances or nets.
  const draftCountsByType = useMemo(() => {
    const counts: Record<VendorTransactionType, number> = {
      opening_balance: 0,
      credit: 0,
      debit: 0,
      deposit: 0,
    };
    for (const tx of transactions) {
      counts[tx.transactionType] += 1;
    }
    return counts;
  }, [transactions]);

  const hasFilters = Boolean(
    vendorFilter || typeFilter || branchFilter || currencyFilter || dateFrom || dateTo || search,
  );

  const handleResetFilters = () => {
    setVendorFilter('');
    setTypeFilter('');
    setBranchFilter('');
    setCurrencyFilter('');
    setDateFrom('');
    setDateTo('');
    setSearch('');
  };

  const handleOpenCreate = () => {
    setFormMode('create');
    setEditingTx(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (tx: VendorTransactionRecord) => {
    setDetailsTxId(null);
    setFormMode('edit');
    setEditingTx(tx);
    setFormOpen(true);
  };

  const handleFormSubmit = async (payload: VendorTransactionFormPayload) => {
    if (formMode === 'create') {
      const res = await api.createVendorTransaction(payload);
      onToast(
        'success',
        t(
          lang,
          `تم حفظ المسودة ${res.transaction.transactionNumber} بنجاح.`,
          `Draft transaction ${res.transaction.transactionNumber} saved.`,
        ),
      );
    } else if (editingTx) {
      const res = await api.updateVendorTransaction(editingTx.id, {
        vendorId: payload.vendorId,
        branchId: payload.branchId,
        transactionDate: payload.transactionDate,
        description: payload.description,
        referenceBl: payload.referenceBl,
        amount: payload.amount,
        currency: payload.currency,
        transactionType: payload.transactionType,
        paymentTermsType: payload.paymentTermsType,
        paymentTermsDays: payload.paymentTermsDays,
        dueDate: payload.dueDate,
      });
      onToast(
        'success',
        t(
          lang,
          `تم تحديث المسودة ${res.transaction.transactionNumber}.`,
          `Draft transaction ${res.transaction.transactionNumber} updated.`,
        ),
      );
    }
    setFormOpen(false);
    setEditingTx(null);
    await loadTransactions();
  };

  const inputCls =
    'rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs text-[#1E1B2E] focus:border-[#714B67] focus:outline-none disabled:bg-[#F3F1F6] disabled:text-[#766F89]';

  // Unauthenticated state
  if (!authLoading && !session) {
    return (
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F8F4F7] text-[#714B67]">
          <LogIn className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-base font-bold text-[#1E1B2E]">
          {t(lang, 'يرجى تسجيل الدخول للوصول إلى سجل حركات الموردين', 'Sign in to access Vendor Transactions')}
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs text-[#766F89]">
          {t(
            lang,
            'يتم فرض صلاحيات المستخدم ونطاق الفروع على الخادم قبل عرض أو تسجيل أي حركة.',
            'Role and branch permissions are enforced on the server before viewing or creating any transaction.',
          )}
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#714B67] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#5E3C56]"
        >
          <LogIn className="h-4 w-4" />
          <span>{t(lang, 'تسجيل الدخول', 'Sign In')}</span>
        </button>
      </div>
    );
  }

  // Permission denied state
  if (!authLoading && session && !canView) {
    return (
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <Shield className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-base font-bold text-[#1E1B2E]">
          {t(lang, 'ليس لديك صلاحية عرض حركات الموردين', 'Access Denied')}
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs text-[#766F89]">
          {t(
            lang,
            'يرجى مراجعة مدير النظام لتفعيل صلاحية الموردين لحسابك.',
            'Contact your administrator to enable vendor permissions for your account.',
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Unified Vendor Transactions Mode Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E5E1EC] bg-white p-2">
        <button
          type="button"
          onClick={() => setActiveTab('drafts')}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'drafts'
              ? 'bg-[#714B67] text-white'
              : 'text-[#534D66] hover:bg-[#F8F7FA]'
          }`}
        >
          {t(lang, 'سجل المسودات', 'Draft Register')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('bills')}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'bills'
              ? 'bg-[#714B67] text-white'
              : 'text-[#534D66] hover:bg-[#F8F7FA]'
          }`}
        >
          {t(lang, 'فواتير الموردين (قابلة للترحيل)', 'Vendor Bills (Postable)')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('payments')}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'payments'
              ? 'bg-[#714B67] text-white'
              : 'text-[#534D66] hover:bg-[#F8F7FA]'
          }`}
        >
          {t(lang, 'مدفوعات الموردين (قابلة للترحيل)', 'Vendor Payments (Postable)')}
        </button>
      </div>

      {activeTab === 'bills' ? (
        <VendorBillsView
          lang={lang}
          session={session}
          authLoading={authLoading}
          vendors={vendors}
          branches={branches}
          baseCurrency={defaultCurrency}
          initialVendorId={initialVendorId}
          embedded
          onSignIn={onSignIn}
          onGoDashboard={onGoDashboard}
          onToast={onToast}
        />
      ) : activeTab === 'payments' ? (
        <VendorPaymentsView
          lang={lang}
          session={session}
          authLoading={authLoading}
          vendors={vendors}
          branches={branches}
          baseCurrency={defaultCurrency}
          initialVendorId={initialVendorId}
          embedded
          onSignIn={onSignIn}
          onGoDashboard={onGoDashboard}
          onOpenReconciliation={onOpenReconciliation}
          onToast={onToast}
        />
      ) : (
      <>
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
                {t(lang, 'حركات الموردين', 'Vendor Transactions')}
              </span>
            </nav>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#1E1B2E]">
              {t(lang, 'سجل حركات الموردين', 'Vendor Transactions Register')}
            </h1>
            <p className="mt-1 text-xs text-[#534D66]">
              {t(
                lang,
                'تسجيل المسودات لأربعة أنواع مستقلة: رصيد افتتاحي، دائن (فاتورة مورد)، مدين (دفعة أو تسوية)، ودفعة مقدمة.',
                'Draft register for four separate types: Opening Balance, Credit (Supplier Invoice), Debit (Payment/Adjustment), and Deposit.',
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadTransactions()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-xs font-medium text-[#534D66] hover:bg-[#F8F7FA] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t(lang, 'تحديث', 'Refresh')}</span>
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5E3C56]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t(lang, 'حركة جديدة', 'New Transaction')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 gap-2.5 border-t border-[#E5E1EC] pt-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#766F89]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                lang,
                'بحث برقم الحركة، المرجع / B/L، البيان، أو المورد...',
                'Search number, reference / B/L, description, or vendor...',
              )}
              className="w-full rounded-lg border border-[#D4CEE0] bg-[#F8F7FA]/50 py-1.5 ps-9 pe-3 text-xs text-[#1E1B2E] focus:border-[#714B67] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className={inputCls}
            aria-label={t(lang, 'تصفية حسب المورد', 'Filter by vendor')}
          >
            <option value="">{t(lang, 'كل الموردين', 'All Vendors')}</option>
            {vendors.map((v) => (
              <option key={v.id} value={String(v.id)}>
                {v.code} — {v.name}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className={inputCls}
            aria-label={t(lang, 'تصفية حسب نوع الحركة', 'Filter by transaction type')}
          >
            <option value="">{t(lang, 'كل أنواع الحركات', 'All Transaction Types')}</option>
            {TRANSACTION_TYPES.map((tt) => (
              <option key={tt.id} value={tt.id}>
                {lang === 'ar' ? tt.ar : tt.en}
              </option>
            ))}
          </select>

          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            disabled={!session?.isSuperAdmin}
            className={inputCls}
            aria-label={t(lang, 'تصفية حسب الفرع', 'Filter by branch')}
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

          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className={inputCls}
            aria-label={t(lang, 'تصفية حسب العملة', 'Filter by currency')}
          >
            <option value="">{t(lang, 'كل العملات', 'All Currencies')}</option>
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={`${inputCls} font-mono tabular-nums`}
              aria-label={t(lang, 'من تاريخ', 'Date from')}
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className={`${inputCls} font-mono tabular-nums`}
              aria-label={t(lang, 'إلى تاريخ', 'Date to')}
            />
          </div>

          <div className="flex items-center justify-end">
            {hasFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-medium text-[#714B67] hover:underline"
              >
                {t(lang, 'مسح عوامل التصفية', 'Clear filters')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Accounting Safeguard Notice */}
      <div className="rounded-xl border border-[#E5E1EC] bg-[#F8F4F7] px-5 py-3 text-xs leading-relaxed text-[#5C3B54]">
        <span className="font-semibold">
          {t(lang, 'سجل مسودات (غير مرحّل):', 'Draft Register (Unposted):')}
        </span>{' '}
        {t(
          lang,
          'جميع الحركات المحفوظة هنا مسودات بدقة عشرية كاملة دون رصيد تراكمي يدوي. لا يتم ترحيل القيود أو احتساب الأرصدة المالية أو حالات السداد حتى تفعيل محرك القيد المزدوج.',
          'Records saved here are exact-decimal drafts with no manual running balances. Posting, payment statuses, and financial balances remain disabled until the double-entry accounting engine is implemented.',
        )}
      </div>

      {/* Error banner */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Lightweight count strip (strictly counts, never summed financial balances) */}
      {transactions.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {TRANSACTION_TYPES.map((tt) => (
            <div
              key={tt.id}
              className="rounded-xl border border-[#E5E1EC] bg-white px-4 py-3"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#766F89]">
                <span className={`h-2 w-2 rounded-full ${tt.dotCls}`} aria-hidden="true" />
                <span className="truncate">{lang === 'ar' ? tt.ar : tt.en}</span>
              </div>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#1E1B2E]">
                {draftCountsByType[tt.id]}
                <span className="ms-1.5 text-[11px] font-normal font-sans text-[#766F89]">
                  {t(lang, 'مسودة', 'drafts')}
                </span>
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Register Table */}
      <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] border-collapse text-start">
            <thead>
              <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                <th className="px-3.5 py-3 text-start whitespace-nowrap">{t(lang, 'رقم السجل', 'No.')}</th>
                <th className="px-3.5 py-3 text-start whitespace-nowrap">{t(lang, 'المورد', 'Vendor')}</th>
                <th className="px-3.5 py-3 text-start whitespace-nowrap">{t(lang, 'التاريخ', 'Date')}</th>
                <th className="px-3.5 py-3 text-start">{t(lang, 'البيان', 'Description')}</th>
                <th className="px-3.5 py-3 text-start whitespace-nowrap">{t(lang, 'المرجع / B/L', 'Ref / B/L')}</th>
                <th className="px-3.5 py-3 text-start whitespace-nowrap">{t(lang, 'النوع', 'Type')}</th>
                <th className="px-3.5 py-3 text-end whitespace-nowrap">{t(lang, 'المبلغ', 'Amount')}</th>
                <th className="px-3.5 py-3 text-start whitespace-nowrap">{t(lang, 'الشروط', 'Terms')}</th>
                <th className="px-3.5 py-3 text-start whitespace-nowrap">{t(lang, 'الاستحقاق', 'Due Date')}</th>
                <th className="px-3.5 py-3 text-start whitespace-nowrap">{t(lang, 'الفرع', 'Branch')}</th>
                <th className="px-3.5 py-3 text-start whitespace-nowrap">{t(lang, 'الحالة', 'Status')}</th>
                <th className="px-3.5 py-3 text-end whitespace-nowrap">{t(lang, 'إجراءات', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8F2] text-xs">
              {loading && transactions.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-6 py-14 text-center text-[#766F89]">
                    {t(lang, 'جارٍ تحميل حركات الموردين...', 'Loading vendor transactions...')}
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-6 py-16 text-center">
                    <p className="text-sm font-semibold text-[#1E1B2E]">
                      {hasFilters
                        ? t(lang, 'لا توجد حركات مطابقة لعوامل التصفية', 'No transactions match your filters')
                        : t(lang, 'لا توجد حركات موردين مسجلة بعد', 'No vendor transactions recorded yet')}
                    </p>
                    <p className="mx-auto mt-1 max-w-md text-xs text-[#766F89]">
                      {hasFilters
                        ? t(lang, 'جرّب تعديل البحث أو مسح عوامل التصفية.', 'Try adjusting your search or clearing filters.')
                        : t(
                            lang,
                            'استخدم زر «حركة جديدة» لتسجيل مسودة رصيد افتتاحي أو فاتورة مورد أو مدين أو دفعة مقدمة.',
                            'Use "New Transaction" to record a draft opening balance, supplier invoice (credit), debit, or deposit.',
                          )}
                    </p>
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const typeMeta = getTypeMeta(tx.transactionType);
                  const branchText = tx.branchId
                    ? lang === 'ar'
                      ? tx.branchNameAr || tx.branchCode || '—'
                      : tx.branchNameEn || tx.branchCode || '—'
                    : '—';
                  return (
                    <tr key={tx.id} className="hover:bg-[#F8F7FA]/70 transition-colors">
                      <td className="px-3.5 py-3 font-mono tabular-nums font-medium text-[#714B67] whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetailsTxId(tx.id)}
                          className="hover:underline"
                        >
                          {tx.transactionNumber}
                        </button>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <div className="font-semibold text-[#1E1B2E]">{tx.vendorName}</div>
                        <div className="font-mono text-[11px] text-[#766F89]">{tx.vendorCode}</div>
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums text-[#534D66] whitespace-nowrap">
                        {tx.transactionDate}
                      </td>
                      <td className="px-3.5 py-3 max-w-[220px] truncate text-[#1E1B2E]" title={tx.description}>
                        {tx.description}
                      </td>
                      <td className="px-3.5 py-3 font-mono text-[#534D66] whitespace-nowrap">
                        {tx.referenceBl || '—'}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[#1E1B2E]">
                          <span className={`h-2 w-2 rounded-full ${typeMeta.dotCls}`} aria-hidden="true" />
                          <span>{lang === 'ar' ? typeMeta.ar : typeMeta.en}</span>
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-[#1E1B2E]">
                          {formatDecimalForDisplay(tx.amount)}
                        </span>{' '}
                        <span className="text-[11px] text-[#766F89]">{tx.currency}</span>
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums text-[#534D66] whitespace-nowrap">
                        {tx.paymentTermsType === 'cad' ? 'CAD' : `Net ${tx.paymentTermsDays}d`}
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums text-[#534D66] whitespace-nowrap">
                        {tx.dueDate}
                      </td>
                      <td className="px-3.5 py-3 text-[#534D66] whitespace-nowrap">{branchText}</td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span className="font-medium text-[#714B67]">
                          {t(lang, 'مسودة', 'Draft')}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailsTxId(tx.id)}
                            className="rounded-md p-1.5 text-[#534D66] hover:bg-[#ECE8F2] hover:text-[#1E1B2E]"
                            title={t(lang, 'عرض التفاصيل وسجل التدقيق', 'View details & audit history')}
                            aria-label={t(lang, 'عرض التفاصيل', 'View details')}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {canEdit && tx.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(tx)}
                              className="rounded-md p-1.5 text-[#534D66] hover:bg-[#ECE8F2] hover:text-[#714B67]"
                              title={t(lang, 'تعديل المسودة', 'Edit draft')}
                              aria-label={t(lang, 'تعديل المسودة', 'Edit draft')}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {session && (
        <VendorTransactionFormModal
          open={formOpen}
          lang={lang}
          mode={formMode}
          initialTransaction={editingTx}
          initialVendorId={initialVendorId}
          session={session}
          vendors={vendors}
          branches={branches}
          defaultCurrency={defaultCurrency}
          onClose={() => {
            setFormOpen(false);
            setEditingTx(null);
          }}
          onSubmit={handleFormSubmit}
        />
      )}

      {/* Details & Audit Modal */}
      <VendorTransactionDetailsModal
        lang={lang}
        transactionId={detailsTxId}
        canEdit={canEdit}
        onClose={() => setDetailsTxId(null)}
        onEdit={handleOpenEdit}
      />
      </>
      )}
    </div>
  );
}
