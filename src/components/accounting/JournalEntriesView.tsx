import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  LogIn,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Trash2,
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
  AccountingAuditEntry,
  AccountRecord,
  JournalEntryRecord,
  JournalRecord,
} from '../../shared/accountingTypes.ts';
import { accountingApi } from '../../lib/accountingApi.ts';
import { formatMoneyDisplay, parseNonNegativeAmount, scaledToAmountString } from '../../lib/accountingMath.ts';
import { todayIsoDate } from '../../lib/decimal.ts';
import { t } from '../../lib/i18n.ts';

interface JournalEntriesViewProps {
  lang: AppLanguage;
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  vendors: VendorRecord[];
  branches: BranchRecord[];
  baseCurrency: string;
  onSignIn: () => void;
  onGoDashboard: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

interface DraftLine {
  accountId: string;
  partnerId: string;
  label: string;
  debitCurrency: string;
  creditCurrency: string;
}

export function JournalEntriesView({
  lang,
  session,
  authLoading,
  vendors,
  branches,
  baseCurrency,
  onSignIn,
  onGoDashboard,
  onToast,
}: JournalEntriesViewProps) {
  const [entries, setEntries] = useState<JournalEntryRecord[]>([]);
  const [journals, setJournals] = useState<JournalRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [journalFilter, setJournalFilter] = useState('');

  // Create draft modal
  const [createOpen, setCreateOpen] = useState(false);
  const [accountingDate, setAccountingDate] = useState(todayIsoDate());
  const [journalId, setJournalId] = useState('');
  const [partnerId, setPartnerId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [currency, setCurrency] = useState(baseCurrency || 'SAR');
  const [exchangeRate, setExchangeRate] = useState('1');
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([
    { accountId: '', partnerId: '', label: '', debitCurrency: '0', creditCurrency: '0' },
    { accountId: '', partnerId: '', label: '', debitCurrency: '0', creditCurrency: '0' },
  ]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Details & Reversal
  const [selectedEntry, setSelectedEntry] = useState<JournalEntryRecord | null>(null);
  const [audit, setAudit] = useState<AccountingAuditEntry[]>([]);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseDate, setReverseDate] = useState(todayIsoDate());
  const [actionBusy, setActionBusy] = useState(false);

  const canView = Boolean(session && session.user.status === 'active' && (session.isSuperAdmin || session.permissions.accounting?.view));
  const canCreate = Boolean(session && session.user.status === 'active' && (session.isSuperAdmin || session.permissions.accounting?.create));
  const canApprove = Boolean(session && session.user.status === 'active' && (session.isSuperAdmin || session.permissions.accounting?.approve));

  const loadAll = useCallback(async () => {
    if (!session || !canView) return;
    setLoading(true);
    setError(null);
    try {
      const [eRes, jRes, aRes] = await Promise.all([
        accountingApi.listJournalEntries({
          journalId: journalFilter ? Number(journalFilter) : null,
          status: statusFilter || undefined,
          search: search || undefined,
        }),
        accountingApi.listJournals({ activeOnly: true }),
        accountingApi.listAccounts({ activeOnly: true }),
      ]);
      setEntries(eRes.entries);
      setJournals(jRes.journals);
      setAccounts(aRes.accounts);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, 'تعذر تحميل القيود اليومية.', 'Failed to load journal entries.'));
    } finally {
      setLoading(false);
    }
  }, [session, canView, journalFilter, statusFilter, search, lang]);

  useEffect(() => {
    if (authLoading || !session || !canView) return;
    const h = window.setTimeout(() => void loadAll(), 120);
    return () => window.clearTimeout(h);
  }, [authLoading, session, canView, loadAll]);

  const openDetails = async (entryId: number) => {
    try {
      const res = await accountingApi.getJournalEntry(entryId);
      setSelectedEntry(res.entry);
      setAudit(res.audit);
      setReverseReason('');
      setReverseDate(todayIsoDate());
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : t(lang, 'تعذر تحميل القيد.', 'Failed to load entry.'));
    }
  };

  const handleOpenCreate = () => {
    setAccountingDate(todayIsoDate());
    setJournalId(journals[0] ? String(journals[0].id) : '');
    setPartnerId('');
    setBranchId(!session?.isSuperAdmin && session?.user.branchId ? String(session.user.branchId) : '');
    setCurrency(baseCurrency || 'SAR');
    setExchangeRate('1');
    setReference('');
    setDescription('');
    setLines([
      { accountId: '', partnerId: '', label: '', debitCurrency: '', creditCurrency: '0' },
      { accountId: '', partnerId: '', label: '', debitCurrency: '0', creditCurrency: '' },
    ]);
    setFormError(null);
    setCreateOpen(true);
  };

  const liveDr = lines.reduce((acc, l) => acc + (parseNonNegativeAmount(l.debitCurrency || '0') ?? 0n), 0n);
  const liveCr = lines.reduce((acc, l) => acc + (parseNonNegativeAmount(l.creditCurrency || '0') ?? 0n), 0n);
  const balanced = liveDr > 0n && liveDr === liveCr;

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);
    setSaving(true);
    try {
      const res = await accountingApi.createJournalEntry({
        accountingDate,
        journalId: Number(journalId),
        reference: reference.trim(),
        partnerId: partnerId ? Number(partnerId) : null,
        branchId: branchId ? Number(branchId) : null,
        currency,
        exchangeRate: currency === baseCurrency ? '1' : exchangeRate,
        description: description.trim(),
        lines: lines.map((l) => ({
          accountId: Number(l.accountId),
          partnerId: l.partnerId ? Number(l.partnerId) : (partnerId ? Number(partnerId) : null),
          branchId: branchId ? Number(branchId) : null,
          label: l.label.trim(),
          debitCurrency: l.debitCurrency.trim() || '0',
          creditCurrency: l.creditCurrency.trim() || '0',
        })),
      });
      onToast('success', t(lang, `تم حفظ المسودة ${res.entry.entryNumber}.`, `Saved draft ${res.entry.entryNumber}.`));
      setCreateOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t(lang, 'تعذر حفظ القيد.', 'Failed to create draft entry.'));
    } finally {
      setSaving(false);
    }
  };

  const handlePost = async (entryId: number) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      const res = await accountingApi.postJournalEntry(entryId);
      onToast('success', t(lang, `تم ترحيل القيد ${res.entry.entryNumber}.`, `Posted ${res.entry.entryNumber}.`));
      setSelectedEntry(res.entry);
      await loadAll();
      await openDetails(entryId);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : t(lang, 'فشل ترحيل القيد.', 'Failed to post entry.'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleReverse = async () => {
    if (!selectedEntry || actionBusy) return;
    setActionBusy(true);
    try {
      const res = await accountingApi.reverseJournalEntry(selectedEntry.id, {
        reversalDate: reverseDate,
        reason: reverseReason,
      });
      onToast('success', t(lang, `تم عكس القيد عبر ${res.reversal.entryNumber}.`, `Reversed via ${res.reversal.entryNumber}.`));
      setSelectedEntry(res.original);
      setReverseReason('');
      await loadAll();
      await openDetails(selectedEntry.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : t(lang, 'فشل عكس القيد.', 'Failed to reverse entry.'));
    } finally {
      setActionBusy(false);
    }
  };

  const statusLabel = (st: string) => {
    switch (st) {
      case 'posted': return t(lang, 'مرحّل', 'Posted');
      case 'reversed': return t(lang, 'معكوس', 'Reversed');
      case 'cancelled': return t(lang, 'ملغى', 'Cancelled');
      default: return t(lang, 'مسودة', 'Draft');
    }
  };

  const statusCls = (st: string) => {
    switch (st) {
      case 'posted': return 'text-emerald-700 font-semibold';
      case 'reversed': return 'text-amber-700 font-semibold';
      case 'cancelled': return 'text-[#766F89]';
      default: return 'text-[#714B67] font-semibold';
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs text-[#1E1B2E] focus:border-[#714B67] focus:outline-none';

  if (!authLoading && !session) {
    return (
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-10 text-center">
        <LogIn className="mx-auto h-6 w-6 text-[#714B67]" />
        <button type="button" onClick={onSignIn} className="mt-4 rounded-lg bg-[#714B67] px-5 py-2 text-xs font-semibold text-white">
          {t(lang, 'تسجيل الدخول', 'Sign In')}
        </button>
      </div>
    );
  }

  if (!authLoading && session && !canView) {
    return (
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-10 text-center">
        <Shield className="mx-auto h-6 w-6 text-amber-600" />
        <h2 className="mt-3 text-base font-bold text-[#1E1B2E]">{t(lang, 'غير مصرح', 'Access Denied')}</h2>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <nav className="flex items-center gap-1.5 text-xs text-[#766F89]">
              <button type="button" onClick={onGoDashboard} className="hover:text-[#714B67]">{t(lang, 'المحاسبة', 'Accounting')}</button>
              <span>/</span>
              <span>{t(lang, 'الحسابات', 'Accounts')}</span>
              <span>/</span>
              <span className="font-medium text-[#714B67]">{t(lang, 'القيود اليومية', 'Journal Entries')}</span>
            </nav>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#1E1B2E]">
              {t(lang, 'القيود اليومية (القيد المزدوج)', 'Journal Entries (Double-Entry)')}
            </h1>
            <p className="mt-1 text-xs text-[#534D66]">
              {t(lang, 'القيود المرحّلة غير قابلة للتعديل؛ أي تصحيح يتم عبر قيد عكسي متوازن.', 'Posted entries are immutable; corrections require balanced reversal entries.')}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => void loadAll()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] px-3 py-2 text-xs font-medium text-[#534D66] hover:bg-[#F8F7FA]">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t(lang, 'تحديث', 'Refresh')}</span>
            </button>
            {canCreate && (
              <button type="button" onClick={handleOpenCreate} className="inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5E3C56]">
                <Plus className="h-3.5 w-3.5" />
                <span>{t(lang, 'قيد جديد', 'New Entry')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 border-t border-[#E5E1EC] pt-3.5 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#766F89]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'بحث برقم القيد أو المرجع أو الشريك...', 'Search entry number, reference, or partner...')}
              className="w-full rounded-lg border border-[#D4CEE0] bg-[#F8F7FA]/50 py-1.5 ps-9 pe-3 text-xs focus:border-[#714B67] focus:bg-white focus:outline-none"
            />
          </div>
          <select value={journalFilter} onChange={(e) => setJournalFilter(e.target.value)} className={inputCls}>
            <option value="">{t(lang, 'كل اليوميات', 'All Journals')}</option>
            {journals.map((j) => (
              <option key={j.id} value={String(j.id)}>{j.code} — {lang === 'ar' ? j.nameAr : j.nameEn}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls}>
            <option value="">{t(lang, 'كل الحالات', 'All Statuses')}</option>
            <option value="draft">{t(lang, 'مسودة', 'Draft')}</option>
            <option value="posted">{t(lang, 'مرحّل', 'Posted')}</option>
            <option value="reversed">{t(lang, 'معكوس', 'Reversed')}</option>
            <option value="cancelled">{t(lang, 'ملغى', 'Cancelled')}</option>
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
          <table className="w-full min-w-[920px] border-collapse text-start">
            <thead>
              <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                <th className="px-4 py-3 text-start">{t(lang, 'رقم القيد', 'Entry No.')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'التاريخ', 'Date')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'اليومية', 'Journal')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'المرجع / البيان', 'Reference / Description')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الطرف', 'Partner')}</th>
                <th className="px-4 py-3 text-end">{t(lang, 'مدين (أساسي)', 'Debit (Base)')}</th>
                <th className="px-4 py-3 text-end">{t(lang, 'دائن (أساسي)', 'Credit (Base)')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الحالة', 'Status')}</th>
                <th className="px-4 py-3 text-end">{t(lang, 'إجراءات', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8F2] text-xs">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-16 text-center text-[#766F89]">
                    {t(lang, 'لا توجد قيود يومية مسجلة بعد.', 'No journal entries yet.')}
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#F8F7FA]/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#714B67] whitespace-nowrap">
                      <button type="button" onClick={() => void openDetails(entry.id)} className="hover:underline">
                        {entry.entryNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-[#534D66] whitespace-nowrap">{entry.accountingDate}</td>
                    <td className="px-4 py-3 font-mono text-[#534D66] whitespace-nowrap">{entry.journalCode}</td>
                    <td className="px-4 py-3 max-w-[240px] truncate text-[#1E1B2E]" title={entry.description}>
                      {entry.reference ? `[${entry.reference}] ` : ''}{entry.description}
                    </td>
                    <td className="px-4 py-3 text-[#534D66] whitespace-nowrap">{entry.partnerName || '—'}</td>
                    <td className="px-4 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                      {formatMoneyDisplay(entry.totalDebitBase, entry.baseCurrency)} <span className="text-[10px] text-[#766F89]">{entry.baseCurrency}</span>
                    </td>
                    <td className="px-4 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                      {formatMoneyDisplay(entry.totalCreditBase, entry.baseCurrency)} <span className="text-[10px] text-[#766F89]">{entry.baseCurrency}</span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={statusCls(entry.status)}>{statusLabel(entry.status)}</span>
                    </td>
                    <td className="px-4 py-3 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => void openDetails(entry.id)} className="rounded-md p-1.5 text-[#534D66] hover:bg-[#ECE8F2]" title={t(lang, 'عرض التفاصيل', 'View Details')}>
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {canApprove && entry.status === 'draft' && (
                          <button type="button" onClick={() => void handlePost(entry.id)} disabled={actionBusy} className="rounded-md p-1.5 text-emerald-700 hover:bg-emerald-50" title={t(lang, 'ترحيل القيد', 'Post Entry')}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Draft Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B2E]/45 p-3 sm:p-5" role="dialog" aria-modal="true">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E1EC] bg-[#F8F7FA] px-5 py-3.5">
              <h2 className="text-base font-bold text-[#1E1B2E]">{t(lang, 'قيد يومية جديد (مسودة)', 'New Journal Entry (Draft)')}</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg p-1 text-[#766F89] hover:bg-[#ECE8F2]"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleCreateSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
              {formError && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'اليومية', 'Journal')} *</label>
                  <select value={journalId} onChange={(e) => setJournalId(e.target.value)} className={inputCls} required>
                    <option value="">{t(lang, 'اختر...', 'Select...')}</option>
                    {journals.map((j) => (
                      <option key={j.id} value={String(j.id)}>{j.code} — {lang === 'ar' ? j.nameAr : j.nameEn}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'تاريخ القيد', 'Accounting Date')} *</label>
                  <input type="date" value={accountingDate} onChange={(e) => setAccountingDate(e.target.value)} className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'المرجع', 'Reference')}</label>
                  <input value={reference} onChange={(e) => setReference(e.target.value)} className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'الطرف / المورد', 'Partner / Vendor')}</label>
                  <select value={partnerId} onChange={(e) => setPartnerId(e.target.value)} className={inputCls}>
                    <option value="">{t(lang, 'بدون', 'None')}</option>
                    {vendors.map((v) => <option key={v.id} value={String(v.id)}>{v.code} — {v.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'الفرع', 'Branch')}</label>
                  <select value={branchId} onChange={(e) => setBranchId(e.target.value)} disabled={!session?.isSuperAdmin} className={inputCls}>
                    <option value="">{t(lang, 'غير مخصص', 'Unassigned')}</option>
                    {branches.map((b) => <option key={b.id} value={String(b.id)}>{lang === 'ar' ? b.nameAr : b.nameEn}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'العملة', 'Currency')}</label>
                    <select value={currency} onChange={(e) => { setCurrency(e.target.value); if (e.target.value === baseCurrency) setExchangeRate('1'); }} className={inputCls}>
                      {SUPPORTED_CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'سعر الصرف', 'FX Rate')}</label>
                    <input value={currency === baseCurrency ? '1' : exchangeRate} disabled={currency === baseCurrency} onChange={(e) => setExchangeRate(e.target.value)} className={`${inputCls} font-mono`} />
                  </div>
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'البيان', 'Description')} *</label>
                  <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} required />
                </div>
              </div>

              {/* Entry lines */}
              <div className="border-t border-[#E5E1EC] pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1E1B2E]">{t(lang, 'بنود القيد', 'Journal Lines')}</span>
                  <button
                    type="button"
                    onClick={() => setLines((prev) => [...prev, { accountId: '', partnerId: '', label: '', debitCurrency: '0', creditCurrency: '0' }])}
                    className="text-xs font-semibold text-[#714B67] hover:underline"
                  >
                    + {t(lang, 'إضافة سطر', 'Add Line')}
                  </button>
                </div>
                <div className="overflow-x-auto rounded-lg border border-[#E5E1EC]">
                  <table className="w-full min-w-[680px] border-collapse text-xs">
                    <thead className="bg-[#F8F7FA] text-[#534D66]">
                      <tr>
                        <th className="px-2 py-2 text-start">{t(lang, 'الحساب', 'Account')}</th>
                        <th className="px-2 py-2 text-start">{t(lang, 'البيان', 'Label')}</th>
                        <th className="px-2 py-2 text-end">{t(lang, 'مدين', 'Debit')} ({currency})</th>
                        <th className="px-2 py-2 text-end">{t(lang, 'دائن', 'Credit')} ({currency})</th>
                        <th className="px-2 py-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE8F2]">
                      {lines.map((line, idx) => (
                        <tr key={idx}>
                          <td className="p-2">
                            <select
                              value={line.accountId}
                              onChange={(e) => setLines((prev) => prev.map((it, i) => i === idx ? { ...it, accountId: e.target.value } : it))}
                              className={inputCls}
                              required
                            >
                              <option value="">{t(lang, 'اختر حساب...', 'Select account...')}</option>
                              {accounts.map((a) => <option key={a.id} value={String(a.id)}>{a.code} — {lang === 'ar' ? a.nameAr : a.nameEn}</option>)}
                            </select>
                          </td>
                          <td className="p-2">
                            <input
                              value={line.label}
                              onChange={(e) => setLines((prev) => prev.map((it, i) => i === idx ? { ...it, label: e.target.value } : it))}
                              className={inputCls}
                            />
                          </td>
                          <td className="p-2 w-32">
                            <input
                              value={line.debitCurrency}
                              onChange={(e) => setLines((prev) => prev.map((it, i) => i === idx ? { ...it, debitCurrency: e.target.value } : it))}
                              className={`${inputCls} text-end font-mono tabular-nums`}
                            />
                          </td>
                          <td className="p-2 w-32">
                            <input
                              value={line.creditCurrency}
                              onChange={(e) => setLines((prev) => prev.map((it, i) => i === idx ? { ...it, creditCurrency: e.target.value } : it))}
                              className={`${inputCls} text-end font-mono tabular-nums`}
                            />
                          </td>
                          <td className="p-2 text-center">
                            {lines.length > 2 && (
                              <button type="button" onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))} className="text-[#766F89] hover:text-red-600">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-[#F8F7FA] font-mono tabular-nums font-semibold">
                      <tr>
                        <td colSpan={2} className="px-3 py-2 text-xs">
                          <span className={balanced ? 'text-emerald-700' : 'text-amber-700'}>
                            {balanced ? t(lang, 'متوازن وجاهز للترحيل', 'Balanced & ready to post') : t(lang, 'غير متوازن (يمكن الحفظ كمسودة فقط)', 'Unbalanced (Draft only)')}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-end">{scaledToAmountString(liveDr)}</td>
                        <td className="px-3 py-2 text-end">{scaledToAmountString(liveCr)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-[#E5E1EC] pt-3">
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-[#D4CEE0] px-4 py-2 text-xs font-semibold text-[#534D66]">{t(lang, 'إلغاء', 'Cancel')}</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#714B67] px-5 py-2 text-xs font-semibold text-white disabled:opacity-60">
                  {saving ? t(lang, 'جارٍ الحفظ...', 'Saving...') : t(lang, 'حفظ كمسودة', 'Save Draft')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Entry Details & Reversal Modal */}
      {selectedEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B2E]/45 p-3 sm:p-5" role="dialog" aria-modal="true">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E1EC] bg-[#F8F7FA] px-5 py-3.5">
              <div>
                <h2 className="text-base font-bold font-mono text-[#1E1B2E]">{selectedEntry.entryNumber}</h2>
                <p className="text-xs text-[#766F89]">{selectedEntry.accountingDate} · <span className={statusCls(selectedEntry.status)}>{statusLabel(selectedEntry.status)}</span></p>
              </div>
              <div className="flex items-center gap-2">
                {canApprove && selectedEntry.status === 'draft' && (
                  <button type="button" onClick={() => void handlePost(selectedEntry.id)} disabled={actionBusy} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{t(lang, 'ترحيل القيد', 'Post Entry')}</span>
                  </button>
                )}
                <button type="button" onClick={() => setSelectedEntry(null)} className="rounded-lg p-1 text-[#766F89] hover:bg-[#ECE8F2]"><X className="h-4 w-4" /></button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <p className="text-xs text-[#1E1B2E]">{selectedEntry.description}</p>
              <div className="overflow-x-auto rounded-lg border border-[#E5E1EC]">
                <table className="w-full min-w-[600px] border-collapse text-xs">
                  <thead className="bg-[#F8F7FA] text-[#534D66]">
                    <tr>
                      <th className="px-3 py-2 text-start">{t(lang, 'الحساب', 'Account')}</th>
                      <th className="px-3 py-2 text-start">{t(lang, 'البيان', 'Label')}</th>
                      <th className="px-3 py-2 text-end">{t(lang, 'مدين', 'Debit')} ({selectedEntry.baseCurrency})</th>
                      <th className="px-3 py-2 text-end">{t(lang, 'دائن', 'Credit')} ({selectedEntry.baseCurrency})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE8F2]">
                    {selectedEntry.lines.map((l) => (
                      <tr key={l.id}>
                        <td className="px-3 py-2 font-mono">{l.accountCode} — {lang === 'ar' ? l.accountNameAr : l.accountNameEn}</td>
                        <td className="px-3 py-2">{l.label || '—'}</td>
                        <td className="px-3 py-2 text-end font-mono tabular-nums">{formatMoneyDisplay(l.debit, selectedEntry.baseCurrency)}</td>
                        <td className="px-3 py-2 text-end font-mono tabular-nums">{formatMoneyDisplay(l.credit, selectedEntry.baseCurrency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {canApprove && selectedEntry.status === 'posted' && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{t(lang, 'عكس القيد المرحّل (غير قابل للتعديل)', 'Reverse Posted Entry (Immutable)')}</span>
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input type="date" value={reverseDate} onChange={(e) => setReverseDate(e.target.value)} className={inputCls} />
                    <input value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder={t(lang, 'سبب العكس...', 'Reason for reversal...')} className={`${inputCls} sm:col-span-2`} />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleReverse()}
                    disabled={actionBusy || reverseReason.trim().length < 3}
                    className="rounded-lg bg-amber-700 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {t(lang, 'إنشاء وترحيل قيد عكسي', 'Create & Post Reversal')}
                  </button>
                </div>
              )}

              {audit.length > 0 && (
                <div className="border-t border-[#E5E1EC] pt-3 space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#1E1B2E]">{t(lang, 'سجل التدقيق', 'Audit Trail')}</h3>
                  {audit.map((a) => (
                    <div key={a.id} className="rounded-md bg-[#F8F7FA] px-3 py-1.5 text-[11px] text-[#534D66]">
                      <span className="font-semibold text-[#1E1B2E]">{a.actorName || a.actorEmail}</span> ({a.action}): {a.summary}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
