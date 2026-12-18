import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  LogIn,
  RefreshCw,
  RotateCcw,
  Shield,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  BranchRecord,
  CurrentSessionInfo,
  VendorRecord,
} from '../../shared/types.ts';
import type {
  AccountRecord,
  OpenReconcilableLine,
  ReconciliationRecord,
} from '../../shared/accountingTypes.ts';
import { accountingApi } from '../../lib/accountingApi.ts';
import {
  formatMoneyDisplay,
  parsePositiveAmount,
  scaledToAmountString,
} from '../../lib/accountingMath.ts';
import { todayIsoDate } from '../../lib/decimal.ts';
import { t } from '../../lib/i18n.ts';

interface ReconciliationViewProps {
  lang: AppLanguage;
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  vendors: VendorRecord[];
  branches: BranchRecord[];
  baseCurrency: string;
  sectionLabelAr?: string;
  sectionLabelEn?: string;
  onSignIn: () => void;
  onGoDashboard: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function ReconciliationView({
  lang,
  session,
  authLoading,
  vendors,
  branches,
  baseCurrency,
  sectionLabelAr = 'الحسابات',
  sectionLabelEn = 'Accounts',
  onSignIn,
  onGoDashboard,
  onToast,
}: ReconciliationViewProps) {
  const [activeTab, setActiveTab] = useState<'open' | 'history'>('open');
  const [openLines, setOpenLines] = useState<OpenReconcilableLine[]>([]);
  const [history, setHistory] = useState<ReconciliationRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [partnerFilter, setPartnerFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [includeReversed, setIncludeReversed] = useState(true);

  const [selectedDebitId, setSelectedDebitId] = useState<number | null>(null);
  const [selectedCreditId, setSelectedCreditId] = useState<number | null>(null);
  const [amountBase, setAmountBase] = useState('');
  const [reconciliationDate, setReconciliationDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reverse modal state
  const [reverseTarget, setReverseTarget] = useState<ReconciliationRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const canView = Boolean(
    session &&
      session.user.status === 'active' &&
      (session.isSuperAdmin ||
        session.permissions.accounting?.view ||
        session.permissions.payments?.view),
  );
  const canReconcile = Boolean(
    session &&
      session.user.status === 'active' &&
      (session.isSuperAdmin || session.permissions.accounting?.approve),
  );

  const loadData = useCallback(async () => {
    if (!session || !canView) return;
    setLoading(true);
    setError(null);
    try {
      const [linesRes, histRes, accRes] = await Promise.all([
        accountingApi.listOpenLines({
          partnerId: partnerFilter ? Number(partnerFilter) : null,
          accountId: accountFilter ? Number(accountFilter) : null,
          branchId: branchFilter ? Number(branchFilter) : null,
        }),
        accountingApi.listReconciliations({
          partnerId: partnerFilter ? Number(partnerFilter) : null,
          includeReversed,
        }),
        accountingApi.listAccounts({ activeOnly: true }),
      ]);
      setOpenLines(linesRes.lines);
      setHistory(histRes.reconciliations);
      setAccounts(accRes.accounts.filter((a) => a.allowReconciliation));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر تحميل بيانات التسوية.', 'Failed to load reconciliation data.'),
      );
    } finally {
      setLoading(false);
    }
  }, [session, canView, partnerFilter, accountFilter, branchFilter, includeReversed, lang]);

  useEffect(() => {
    if (!authLoading && session && canView) {
      void loadData();
    }
  }, [authLoading, session, canView, loadData]);

  const debitLines = useMemo(() => openLines.filter((l) => l.side === 'debit'), [openLines]);
  const creditLines = useMemo(() => openLines.filter((l) => l.side === 'credit'), [openLines]);

  const selectedDebit = useMemo(
    () => debitLines.find((l) => l.lineId === selectedDebitId) ?? null,
    [debitLines, selectedDebitId],
  );
  const selectedCredit = useMemo(
    () => creditLines.find((l) => l.lineId === selectedCreditId) ?? null,
    [creditLines, selectedCreditId],
  );

  const maxAllocatable = useMemo(() => {
    if (!selectedDebit || !selectedCredit) return null;
    if (
      selectedDebit.partnerId !== selectedCredit.partnerId ||
      selectedDebit.accountId !== selectedCredit.accountId
    ) {
      return null;
    }
    const d = parsePositiveAmount(selectedDebit.remainingBase);
    const c = parsePositiveAmount(selectedCredit.remainingBase);
    if (d === null || c === null) return null;
    return scaledToAmountString(d < c ? d : c);
  }, [selectedDebit, selectedCredit]);

  // Suggest exact min remaining amount automatically when both compatible lines are chosen
  useEffect(() => {
    if (maxAllocatable) {
      setAmountBase(maxAllocatable);
    }
  }, [maxAllocatable]);

  const handleReconcile = async (e: FormEvent) => {
    e.preventDefault();
    if (!canReconcile || submitting) return;
    setError(null);

    if (!selectedDebit || !selectedCredit) {
      setError(
        t(
          lang,
          'اختر سطراً مديناً (مثل دفعة أو إشعار) وسطراً دائناً (مثل فاتورة مورد) لإجراء التسوية.',
          'Select both a debit line (e.g., payment) and a credit line (e.g., vendor bill) to reconcile.',
        ),
      );
      return;
    }

    if (
      selectedDebit.partnerId !== selectedCredit.partnerId ||
      selectedDebit.accountId !== selectedCredit.accountId
    ) {
      setError(
        t(
          lang,
          'يجب أن يتطابق المورد والحساب المحاسبي بين السطرين.',
          'Both selected lines must belong to the same partner and reconcilable account.',
        ),
      );
      return;
    }

    const amt = parsePositiveAmount(amountBase);
    const maxAmt = maxAllocatable ? parsePositiveAmount(maxAllocatable) : null;
    if (amt === null || (maxAmt !== null && amt > maxAmt)) {
      setError(
        t(
          lang,
          'المبلغ المخصص غير صالح أو يتجاوز الرصيد المتبقي للسطرين.',
          'Allocation amount must be positive and cannot exceed the remaining balance of either line.',
        ),
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await accountingApi.createReconciliation({
        debitLineId: selectedDebit.lineId,
        creditLineId: selectedCredit.lineId,
        amountBase: amountBase.trim(),
        reconciliationDate,
        notes: notes.trim(),
      });
      onToast(
        'success',
        t(
          lang,
          `تم تنفيذ التسوية ${res.reconciliation.reconciliationNumber} بنجاح.`,
          `Reconciliation ${res.reconciliation.reconciliationNumber} completed.`,
        ),
      );
      setSelectedDebitId(null);
      setSelectedCreditId(null);
      setAmountBase('');
      setNotes('');
      await loadData();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر تنفيذ التسوية.', 'Failed to create reconciliation.');
      setError(msg);
      onToast('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReverse = async (e: FormEvent) => {
    e.preventDefault();
    if (!reverseTarget || reversing) return;
    setReversing(true);
    setError(null);
    try {
      const res = await accountingApi.reverseReconciliation(reverseTarget.id, reverseReason.trim());
      onToast(
        'success',
        t(
          lang,
          `تم عكس التسوية ${res.reconciliation.reconciliationNumber} مع الاحتفاظ بالسجل التاريخي.`,
          `Reconciliation ${res.reconciliation.reconciliationNumber} reversed. History preserved.`,
        ),
      );
      setReverseTarget(null);
      setReverseReason('');
      await loadData();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر عكس التسوية.', 'Failed to reverse reconciliation.');
      setError(msg);
      onToast('error', msg);
    } finally {
      setReversing(false);
    }
  };

  const inputCls =
    'rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs text-[#1E1B2E] focus:border-[#714B67] focus:outline-none disabled:bg-[#F3F1F6] disabled:text-[#766F89]';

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
          {t(lang, 'ليس لديك صلاحية عرض التسويات', 'Access Denied')}
        </h2>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <nav className="flex items-center gap-1.5 text-xs text-[#766F89]">
              <button type="button" onClick={onGoDashboard} className="hover:text-[#714B67]">
                {t(lang, 'المحاسبة', 'Accounting')}
              </button>
              <span>/</span>
              <span>{t(lang, sectionLabelAr, sectionLabelEn)}</span>
              <span>/</span>
              <span className="font-medium text-[#714B67]">
                {t(lang, 'التسوية والمطابقة', 'Reconciliation')}
              </span>
            </nav>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#1E1B2E]">
              {t(lang, 'التسوية والمطابقة المحاسبية', 'Accounting Reconciliation')}
            </h1>
            <p className="mt-1 text-xs text-[#534D66]">
              {t(
                lang,
                'تسوية جزئية أو كلية أو متعددة بين سطور القيود المرحّلة. تُحسب الأرصدة المتبقية ديناميكياً دون حذف أي سجل تسوية.',
                'Partial, full, one-to-many, and many-to-one matching between posted lines. Residual balances are calculated dynamically and reversals never delete history.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-xs font-medium text-[#534D66] hover:bg-[#F8F7FA]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t(lang, 'تحديث', 'Refresh')}</span>
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E1EC] pt-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('open')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'open'
                  ? 'bg-[#714B67] text-white'
                  : 'bg-[#F8F7FA] text-[#534D66] hover:bg-[#ECE8F2]'
              }`}
            >
              {t(lang, 'السطور المفتوحة القابلة للتسوية', 'Open Reconcilable Lines')}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'history'
                  ? 'bg-[#714B67] text-white'
                  : 'bg-[#F8F7FA] text-[#534D66] hover:bg-[#ECE8F2]'
              }`}
            >
              {t(lang, 'سجل التسويات', 'Reconciliation History')} ({history.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select value={partnerFilter} onChange={(e) => setPartnerFilter(e.target.value)} className={inputCls}>
              <option value="">{t(lang, 'كل الموردين', 'All Partners')}</option>
              {vendors.map((v) => (
                <option key={v.id} value={String(v.id)}>
                  {v.code} — {v.name}
                </option>
              ))}
            </select>
            {activeTab === 'open' && (
              <>
                <select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className={inputCls}>
                  <option value="">{t(lang, 'كل الحسابات القابلة للتسوية', 'All Reconcilable Accounts')}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.code} — {lang === 'ar' ? a.nameAr : a.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  disabled={!session?.isSuperAdmin}
                  className={inputCls}
                >
                  <option value="">{t(lang, 'كل الفروع', 'All Branches')}</option>
                  {branches.map((b) => (
                    <option key={b.id} value={String(b.id)}>
                      {lang === 'ar' ? b.nameAr : b.nameEn}
                    </option>
                  ))}
                </select>
              </>
            )}
            {activeTab === 'history' && (
              <label className="inline-flex items-center gap-1.5 text-xs text-[#534D66]">
                <input
                  type="checkbox"
                  checked={includeReversed}
                  onChange={(e) => setIncludeReversed(e.target.checked)}
                  className="accent-[#714B67]"
                />
                <span>{t(lang, 'إظهار المعكوسة', 'Include reversed')}</span>
              </label>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {activeTab === 'open' ? (
        <div className="space-y-4">
          {/* Action bar to reconcile selected lines */}
          <form
            onSubmit={handleReconcile}
            className="rounded-xl border border-[#E5E1EC] bg-[#F8F4F7] p-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 flex-1">
              <div>
                <div className="mb-1 text-[11px] font-semibold text-[#5C3B54]">
                  {t(lang, 'السطر المدين (الدفعة / التسوية)', 'Selected Debit Line')}
                </div>
                <div className="rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs font-mono text-[#1E1B2E]">
                  {selectedDebit
                    ? `${selectedDebit.entryNumber} (${formatMoneyDisplay(selectedDebit.remainingBase, baseCurrency)} ${baseCurrency})`
                    : t(lang, 'غير محدد', 'None selected')}
                </div>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold text-[#5C3B54]">
                  {t(lang, 'السطر الدائن (الفاتورة / الرصيد)', 'Selected Credit Line')}
                </div>
                <div className="rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs font-mono text-[#1E1B2E]">
                  {selectedCredit
                    ? `${selectedCredit.entryNumber} (${formatMoneyDisplay(selectedCredit.remainingBase, baseCurrency)} ${baseCurrency})`
                    : t(lang, 'غير محدد', 'None selected')}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#5C3B54]">
                    {t(lang, `مبلغ التسوية (${baseCurrency})`, `Amount (${baseCurrency})`)}
                  </label>
                  <input
                    value={amountBase}
                    onChange={(e) => setAmountBase(e.target.value)}
                    placeholder="0.00"
                    className={`${inputCls} w-full font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#5C3B54]">
                    {t(lang, 'التاريخ', 'Date')}
                  </label>
                  <input
                    type="date"
                    value={reconciliationDate}
                    onChange={(e) => setReconciliationDate(e.target.value)}
                    className={`${inputCls} w-full font-mono`}
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t(lang, 'ملاحظة (اختياري)', 'Notes (optional)')}
                className={`${inputCls} w-44`}
              />
              <button
                type="submit"
                disabled={!canReconcile || !maxAllocatable || submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5E3C56] disabled:opacity-50"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>{submitting ? '...' : t(lang, 'تسوية', 'Reconcile')}</span>
              </button>
            </div>
          </form>

          {/* Two side-by-side line tables */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {/* Debit Lines */}
            <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
              <div className="border-b border-[#E5E1EC] bg-[#F8F7FA] px-4 py-2.5 text-xs font-semibold text-[#1E1B2E]">
                {t(lang, 'سطور مدينة مفتوحة (دفعات / إشعارات مدينة)', 'Open Debit Lines (Payments / Debits)')} ({debitLines.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E1EC] text-[#534D66]">
                      <th className="px-3 py-2 text-start"></th>
                      <th className="px-3 py-2 text-start">{t(lang, 'القيد / التاريخ', 'Entry / Date')}</th>
                      <th className="px-3 py-2 text-start">{t(lang, 'المورد / الحساب', 'Partner / Account')}</th>
                      <th className="px-3 py-2 text-end">{t(lang, 'الأصلي', 'Original')}</th>
                      <th className="px-3 py-2 text-end">{t(lang, 'المتبقي', 'Remaining')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE8F2]">
                    {debitLines.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-[#766F89]">
                          {t(lang, 'لا توجد سطور مدينة مفتوحة.', 'No open debit lines.')}
                        </td>
                      </tr>
                    ) : (
                      debitLines.map((line) => {
                        const selected = line.lineId === selectedDebitId;
                        return (
                          <tr
                            key={line.lineId}
                            onClick={() => setSelectedDebitId(selected ? null : line.lineId)}
                            className={`cursor-pointer ${selected ? 'bg-[#F3EBF1]' : 'hover:bg-[#F8F7FA]/70'}`}
                          >
                            <td className="px-3 py-2.5">
                              <input
                                type="radio"
                                name="debitLine"
                                checked={selected}
                                onChange={() => setSelectedDebitId(line.lineId)}
                                className="accent-[#714B67]"
                              />
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="font-mono font-semibold text-[#714B67]">{line.entryNumber}</div>
                              <div className="font-mono text-[11px] text-[#766F89]">{line.accountingDate}</div>
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-medium text-[#1E1B2E]">{line.partnerName}</div>
                              <div className="font-mono text-[11px] text-[#766F89]">
                                {line.accountCode} · {line.label || line.reference || '—'}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-end font-mono tabular-nums whitespace-nowrap">
                              {formatMoneyDisplay(line.originalBase, line.baseCurrency)}
                            </td>
                            <td className="px-3 py-2.5 text-end font-mono tabular-nums font-bold text-[#1E1B2E] whitespace-nowrap">
                              {formatMoneyDisplay(line.remainingBase, line.baseCurrency)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Credit Lines */}
            <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
              <div className="border-b border-[#E5E1EC] bg-[#F8F7FA] px-4 py-2.5 text-xs font-semibold text-[#1E1B2E]">
                {t(lang, 'سطور دائنة مفتوحة (فواتير / أرصدة دائنة)', 'Open Credit Lines (Bills / Credits)')} ({creditLines.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E1EC] text-[#534D66]">
                      <th className="px-3 py-2 text-start"></th>
                      <th className="px-3 py-2 text-start">{t(lang, 'القيد / التاريخ', 'Entry / Date')}</th>
                      <th className="px-3 py-2 text-start">{t(lang, 'المورد / الحساب', 'Partner / Account')}</th>
                      <th className="px-3 py-2 text-end">{t(lang, 'الأصلي', 'Original')}</th>
                      <th className="px-3 py-2 text-end">{t(lang, 'المتبقي', 'Remaining')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE8F2]">
                    {creditLines.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-[#766F89]">
                          {t(lang, 'لا توجد سطور دائنة مفتوحة.', 'No open credit lines.')}
                        </td>
                      </tr>
                    ) : (
                      creditLines.map((line) => {
                        const selected = line.lineId === selectedCreditId;
                        return (
                          <tr
                            key={line.lineId}
                            onClick={() => setSelectedCreditId(selected ? null : line.lineId)}
                            className={`cursor-pointer ${selected ? 'bg-[#F3EBF1]' : 'hover:bg-[#F8F7FA]/70'}`}
                          >
                            <td className="px-3 py-2.5">
                              <input
                                type="radio"
                                name="creditLine"
                                checked={selected}
                                onChange={() => setSelectedCreditId(line.lineId)}
                                className="accent-[#714B67]"
                              />
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="font-mono font-semibold text-[#714B67]">{line.entryNumber}</div>
                              <div className="font-mono text-[11px] text-[#766F89]">{line.accountingDate}</div>
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-medium text-[#1E1B2E]">{line.partnerName}</div>
                              <div className="font-mono text-[11px] text-[#766F89]">
                                {line.accountCode} · {line.label || line.reference || '—'}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-end font-mono tabular-nums whitespace-nowrap">
                              {formatMoneyDisplay(line.originalBase, line.baseCurrency)}
                            </td>
                            <td className="px-3 py-2.5 text-end font-mono tabular-nums font-bold text-[#1E1B2E] whitespace-nowrap">
                              {formatMoneyDisplay(line.remainingBase, line.baseCurrency)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] font-semibold text-[#534D66]">
                  <th className="px-3.5 py-3 text-start">{t(lang, 'رقم التسوية', 'Ref.')}</th>
                  <th className="px-3.5 py-3 text-start">{t(lang, 'التاريخ', 'Date')}</th>
                  <th className="px-3.5 py-3 text-start">{t(lang, 'المورد', 'Partner')}</th>
                  <th className="px-3.5 py-3 text-start">{t(lang, 'الحساب', 'Account')}</th>
                  <th className="px-3.5 py-3 text-start">{t(lang, 'القيد المدين', 'Debit Entry')}</th>
                  <th className="px-3.5 py-3 text-start">{t(lang, 'القيد الدائن', 'Credit Entry')}</th>
                  <th className="px-3.5 py-3 text-end">{t(lang, 'المبلغ', 'Amount')}</th>
                  <th className="px-3.5 py-3 text-start">{t(lang, 'الحالة', 'Status')}</th>
                  <th className="px-3.5 py-3 text-end">{t(lang, 'إجراء', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8F2]">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-6 py-14 text-center text-[#766F89]">
                      {t(lang, 'لا توجد تسويات مسجلة بعد.', 'No reconciliations recorded yet.')}
                    </td>
                  </tr>
                ) : (
                  history.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[#F8F7FA]/70">
                      <td className="px-3.5 py-3 font-mono font-semibold text-[#714B67] whitespace-nowrap">
                        {rec.reconciliationNumber}
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums whitespace-nowrap">
                        {rec.reconciliationDate}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">{rec.partnerName}</td>
                      <td className="px-3.5 py-3 font-mono whitespace-nowrap">
                        {rec.accountCode} — {lang === 'ar' ? rec.accountNameAr : rec.accountNameEn}
                      </td>
                      <td className="px-3.5 py-3 font-mono whitespace-nowrap">{rec.debitEntryNumber}</td>
                      <td className="px-3.5 py-3 font-mono whitespace-nowrap">{rec.creditEntryNumber}</td>
                      <td className="px-3.5 py-3 text-end font-mono tabular-nums font-semibold whitespace-nowrap">
                        {formatMoneyDisplay(rec.amountBase, baseCurrency)} {baseCurrency}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        {rec.isReversed ? (
                          <span className="text-rose-700 font-medium">
                            {t(lang, 'معكوسة', 'Reversed')}
                            {rec.reversalReason ? ` (${rec.reversalReason})` : ''}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="h-3 w-3" />
                            {t(lang, 'سارية', 'Active')}
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-end whitespace-nowrap">
                        {!rec.isReversed && canReconcile && (
                          <button
                            type="button"
                            onClick={() => {
                              setReverseTarget(rec);
                              setReverseReason('');
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>{t(lang, 'عكس', 'Reverse')}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reverseTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B2E]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E5E1EC] bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E5E1EC] bg-[#F8F7FA] px-5 py-3.5">
              <h3 className="text-base font-bold text-[#1E1B2E]">
                {t(lang, 'عكس التسوية', 'Reverse Reconciliation')}
              </h3>
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="rounded-lg p-1 text-[#766F89] hover:bg-[#ECE8F2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmReverse} className="p-5 space-y-4">
              <p className="text-xs text-[#534D66]">
                {t(
                  lang,
                  `سيتم عكس التسوية ${reverseTarget.reconciliationNumber} دون حذف السجل من التاريخ المحاسبي.`,
                  `Reconciliation ${reverseTarget.reconciliationNumber} will be marked reversed without deleting its audit record.`,
                )}
              </p>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                  {t(lang, 'سبب العكس', 'Reversal Reason')} *
                </label>
                <input
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  className="w-full rounded-lg border border-[#D4CEE0] px-3 py-2 text-sm focus:border-[#714B67] focus:outline-none"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E5E1EC] pt-3">
                <button
                  type="button"
                  onClick={() => setReverseTarget(null)}
                  className="rounded-lg border border-[#D4CEE0] px-4 py-2 text-xs font-semibold text-[#534D66]"
                >
                  {t(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={reversing}
                  className="rounded-lg bg-rose-700 px-5 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {reversing ? '...' : t(lang, 'تأكيد العكس', 'Confirm Reversal')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
