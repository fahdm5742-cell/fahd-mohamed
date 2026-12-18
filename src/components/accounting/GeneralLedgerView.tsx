import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, LogIn, RefreshCw, Shield } from 'lucide-react';
import type { AppLanguage, BranchRecord, CurrentSessionInfo, VendorRecord } from '../../shared/types.ts';
import type { AccountRecord, GeneralLedgerLine } from '../../shared/accountingTypes.ts';
import { accountingApi } from '../../lib/accountingApi.ts';
import { formatMoneyDisplay } from '../../lib/accountingMath.ts';
import { t } from '../../lib/i18n.ts';

interface GeneralLedgerViewProps {
  lang: AppLanguage;
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  vendors: VendorRecord[];
  branches: BranchRecord[];
  onSignIn: () => void;
  onGoDashboard: () => void;
}

export function GeneralLedgerView({
  lang,
  session,
  authLoading,
  vendors,
  branches,
  onSignIn,
  onGoDashboard,
}: GeneralLedgerViewProps) {
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [lines, setLines] = useState<GeneralLedgerLine[]>([]);
  const [baseCurrency, setBaseCurrency] = useState('SAR');
  const [openingBalance, setOpeningBalance] = useState('0.0000');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [accountId, setAccountId] = useState('');
  const [partnerId, setPartnerId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const canView = Boolean(session && session.user.status === 'active' && (session.isSuperAdmin || session.permissions.accounting?.view));

  const loadLedger = useCallback(async () => {
    if (!session || !canView) return;
    setLoading(true);
    setError(null);
    try {
      const [aRes, glRes] = await Promise.all([
        accountingApi.listAccounts(),
        accountingApi.getGeneralLedger({
          accountId: accountId ? Number(accountId) : null,
          partnerId: partnerId ? Number(partnerId) : null,
          branchId: branchId ? Number(branchId) : null,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        }),
      ]);
      setAccounts(aRes.accounts);
      setLines(glRes.lines);
      setBaseCurrency(glRes.baseCurrency);
      setOpeningBalance(glRes.openingBalance);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, 'تعذر تحميل دفتر الأستاذ العام.', 'Failed to load General Ledger.'));
    } finally {
      setLoading(false);
    }
  }, [session, canView, accountId, partnerId, branchId, dateFrom, dateTo, lang]);

  useEffect(() => {
    if (!authLoading && session && canView) void loadLedger();
  }, [authLoading, session, canView, loadLedger]);

  const inputCls = 'rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs focus:border-[#714B67] focus:outline-none';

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
              <span className="font-medium text-[#714B67]">{t(lang, 'دفتر الأستاذ العام', 'General Ledger')}</span>
            </nav>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#1E1B2E]">
              {t(lang, 'دفتر الأستاذ العام', 'General Ledger')}
            </h1>
            <p className="mt-1 text-xs text-[#534D66]">
              {t(lang, 'مستخرج ديناميكياً من القيود اليومية المرحّلة فقط مع احتساب الرصيد التراكمي بدقة عشرية.', 'Dynamically generated from posted journal entries only with exact decimal running balances.')}
            </p>
          </div>
          <button type="button" onClick={() => void loadLedger()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] px-3 py-2 text-xs font-medium text-[#534D66] hover:bg-[#F8F7FA]">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t(lang, 'تحديث', 'Refresh')}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 border-t border-[#E5E1EC] pt-3.5 sm:grid-cols-2 lg:grid-cols-5">
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={inputCls}>
            <option value="">{t(lang, 'كل الحسابات', 'All Accounts')}</option>
            {accounts.map((a) => <option key={a.id} value={String(a.id)}>{a.code} — {lang === 'ar' ? a.nameAr : a.nameEn}</option>)}
          </select>
          <select value={partnerId} onChange={(e) => setPartnerId(e.target.value)} className={inputCls}>
            <option value="">{t(lang, 'كل الشركاء', 'All Partners')}</option>
            {vendors.map((v) => <option key={v.id} value={String(v.id)}>{v.code} — {v.name}</option>)}
          </select>
          <select value={branchId} onChange={(e) => setBranchId(e.target.value)} disabled={!session?.isSuperAdmin} className={inputCls}>
            <option value="">{t(lang, 'كل الفروع', 'All Branches')}</option>
            {branches.map((b) => <option key={b.id} value={String(b.id)}>{lang === 'ar' ? b.nameAr : b.nameEn}</option>)}
          </select>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={`${inputCls} font-mono`} />
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={`${inputCls} font-mono`} />
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
        <div className="flex items-center justify-between border-b border-[#E5E1EC] bg-[#F8F7FA] px-5 py-2.5 text-xs">
          <span className="font-semibold text-[#1E1B2E]">{t(lang, 'حركات دفتر الأستاذ (القيود المرحّلة)', 'Posted Ledger Movements')}</span>
          <span className="font-mono tabular-nums text-[#534D66]">
            {t(lang, 'الرصيد الافتتاحي:', 'Opening Balance:')} {formatMoneyDisplay(openingBalance, baseCurrency)} {baseCurrency}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-start">
            <thead>
              <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA]/60 text-xs font-semibold text-[#534D66]">
                <th className="px-4 py-3 text-start">{t(lang, 'التاريخ', 'Date')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'القيد', 'Entry')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الحساب', 'Account')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الطرف', 'Partner')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'البيان', 'Label')}</th>
                <th className="px-4 py-3 text-end">{t(lang, 'مدين', 'Debit')}</th>
                <th className="px-4 py-3 text-end">{t(lang, 'دائن', 'Credit')}</th>
                <th className="px-4 py-3 text-end">{t(lang, 'الرصيد', 'Running Balance')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8F2] text-xs">
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-16 text-center text-[#766F89]">
                    {t(lang, 'لا توجد قيود مرحّلة مطابقة.', 'No posted ledger lines match.')}
                  </td>
                </tr>
              ) : (
                lines.map((l) => (
                  <tr key={l.lineId} className="hover:bg-[#F8F7FA]/70">
                    <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">{l.accountingDate}</td>
                    <td className="px-4 py-2.5 font-mono text-[#714B67] whitespace-nowrap">{l.entryNumber}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{l.accountCode} — {lang === 'ar' ? l.accountNameAr : l.accountNameEn}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{l.partnerName || '—'}</td>
                    <td className="px-4 py-2.5 max-w-[200px] truncate">{l.label || l.reference || '—'}</td>
                    <td className="px-4 py-2.5 text-end font-mono tabular-nums">{formatMoneyDisplay(l.debit, baseCurrency)}</td>
                    <td className="px-4 py-2.5 text-end font-mono tabular-nums">{formatMoneyDisplay(l.credit, baseCurrency)}</td>
                    <td className="px-4 py-2.5 text-end font-mono tabular-nums font-semibold">{formatMoneyDisplay(l.runningBalanceBase, baseCurrency)}</td>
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
