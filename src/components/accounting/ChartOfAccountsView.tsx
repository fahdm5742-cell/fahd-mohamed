import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, LogIn, Pencil, Plus, RefreshCw, Search, Shield, X } from 'lucide-react';
import type { AppLanguage, CurrentSessionInfo } from '../../shared/types.ts';
import {
  ACCOUNT_TYPES,
  type AccountRecord,
  type AccountType,
} from '../../shared/accountingTypes.ts';
import { accountingApi } from '../../lib/accountingApi.ts';
import { t } from '../../lib/i18n.ts';

interface ChartOfAccountsViewProps {
  lang: AppLanguage;
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  onSignIn: () => void;
  onGoDashboard: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

function getTypeLabel(lang: AppLanguage, type: AccountType): string {
  const found = ACCOUNT_TYPES.find((item) => item.id === type);
  return found ? (lang === 'ar' ? found.ar : found.en) : type;
}

export function ChartOfAccountsView({
  lang,
  session,
  authLoading,
  onSignIn,
  onGoDashboard,
  onToast,
}: ChartOfAccountsViewProps) {
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AccountRecord | null>(null);
  const [code, setCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('expense');
  const [parentId, setParentId] = useState('');
  const [allowReconciliation, setAllowReconciliation] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canView = Boolean(
    session &&
      session.user.status === 'active' &&
      (session.isSuperAdmin || session.permissions.accounting?.view),
  );
  const canCreate = Boolean(
    session &&
      session.user.status === 'active' &&
      (session.isSuperAdmin || session.permissions.accounting?.create),
  );
  const canEdit = Boolean(
    session &&
      session.user.status === 'active' &&
      (session.isSuperAdmin || session.permissions.accounting?.edit),
  );

  const loadAccounts = useCallback(async () => {
    if (!session || !canView) return;
    setLoading(true);
    setError(null);
    try {
      const res = await accountingApi.listAccounts({
        accountType: typeFilter || undefined,
        search: search || undefined,
      });
      setAccounts(res.accounts);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, 'تعذر تحميل دليل الحسابات.', 'Failed to load accounts.'));
    } finally {
      setLoading(false);
    }
  }, [session, canView, typeFilter, search, lang]);

  useEffect(() => {
    if (authLoading || !session || !canView) return;
    const h = window.setTimeout(() => void loadAccounts(), 120);
    return () => window.clearTimeout(h);
  }, [authLoading, session, canView, loadAccounts]);

  // Compute hierarchy depth for visual indentation
  const depthMap = useMemo(() => {
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const depths = new Map<number, number>();
    for (const acc of accounts) {
      let depth = 0;
      let curr = acc.parentId;
      while (curr && depth < 10) {
        const parent = byId.get(curr);
        if (!parent) break;
        depth += 1;
        curr = parent.parentId;
      }
      depths.set(acc.id, depth);
    }
    return depths;
  }, [accounts]);

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setNameAr('');
    setNameEn('');
    setAccountType('expense');
    setParentId('');
    setAllowReconciliation(false);
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (acc: AccountRecord) => {
    setEditing(acc);
    setCode(acc.code);
    setNameAr(acc.nameAr);
    setNameEn(acc.nameEn);
    setAccountType(acc.accountType);
    setParentId(acc.parentId ? String(acc.parentId) : '');
    setAllowReconciliation(acc.allowReconciliation);
    setIsActive(acc.isActive);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim(),
        accountType,
        parentId: parentId ? Number(parentId) : null,
        allowReconciliation:
          accountType === 'receivable' || accountType === 'payable' ? true : allowReconciliation,
        isActive,
      };
      if (editing) {
        await accountingApi.updateAccount(editing.id, payload);
        onToast('success', t(lang, 'تم تحديث الحساب بنجاح.', 'Account updated.'));
      } else {
        await accountingApi.createAccount(payload);
        onToast('success', t(lang, 'تم إنشاء الحساب بنجاح.', 'Account created.'));
      }
      setModalOpen(false);
      await loadAccounts();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t(lang, 'تعذر حفظ الحساب.', 'Failed to save account.'));
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-sm text-[#1E1B2E] focus:border-[#714B67] focus:outline-none';

  if (!authLoading && !session) {
    return (
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-10 text-center">
        <LogIn className="mx-auto h-6 w-6 text-[#714B67]" />
        <h2 className="mt-3 text-base font-bold text-[#1E1B2E]">
          {t(lang, 'سجّل الدخول لعرض دليل الحسابات', 'Sign in to view Chart of Accounts')}
        </h2>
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
        <h2 className="mt-3 text-base font-bold text-[#1E1B2E]">
          {t(lang, 'ليس لديك صلاحية عرض دليل الحسابات', 'Access Denied')}
        </h2>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[#766F89]">
              <button type="button" onClick={onGoDashboard} className="hover:text-[#714B67]">
                {t(lang, 'المحاسبة', 'Accounting')}
              </button>
              <span>/</span>
              <span>{t(lang, 'الحسابات', 'Accounts')}</span>
              <span>/</span>
              <span className="font-medium text-[#714B67]">
                {t(lang, 'دليل الحسابات', 'Chart of Accounts')}
              </span>
            </nav>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#1E1B2E]">
              {t(lang, 'دليل الحسابات', 'Chart of Accounts')}
            </h1>
            <p className="mt-1 text-xs text-[#534D66]">
              {t(
                lang,
                'هيكل شجري موحد لأنواع الحسابات التسعة دون أرصدة ثابتة أو وهمية.',
                'Unified hierarchical structure across all 9 account types with zero hardcoded balances.',
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAccounts()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-xs font-medium text-[#534D66] hover:bg-[#F8F7FA]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t(lang, 'تحديث', 'Refresh')}</span>
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5E3C56]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t(lang, 'حساب جديد', 'New Account')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 border-t border-[#E5E1EC] pt-3.5 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#766F89]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'بحث برمز الحساب أو الاسم...', 'Search account code or name...')}
              className="w-full rounded-lg border border-[#D4CEE0] bg-[#F8F7FA]/50 py-1.5 ps-9 pe-3 text-xs focus:border-[#714B67] focus:bg-white focus:outline-none"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs focus:border-[#714B67] focus:outline-none"
          >
            <option value="">{t(lang, 'كل أنواع الحسابات', 'All Account Types')}</option>
            {ACCOUNT_TYPES.map((at) => (
              <option key={at.id} value={at.id}>
                {lang === 'ar' ? at.ar : at.en}
              </option>
            ))}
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
          <table className="w-full min-w-[760px] border-collapse text-start">
            <thead>
              <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                <th className="px-4 py-3 text-start">{t(lang, 'الرمز', 'Code')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الاسم بالعربية', 'Arabic Name')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الاسم بالإنجليزية', 'English Name')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'النوع', 'Account Type')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الحساب الأب', 'Parent Account')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'التسوية', 'Reconcilable')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الحالة', 'Status')}</th>
                <th className="px-4 py-3 text-end">{t(lang, 'إجراء', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8F2] text-xs">
              {accounts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-16 text-center">
                    <p className="text-sm font-semibold text-[#1E1B2E]">
                      {loading
                        ? t(lang, 'جارٍ التحميل...', 'Loading accounts...')
                        : t(lang, 'لا توجد حسابات مضافة بعد', 'No accounts configured yet')}
                    </p>
                    <p className="mt-1 text-xs text-[#766F89]">
                      {t(
                        lang,
                        'ابدأ بإضافة حسابات الأصول، الالتزامات، الذمم الدائنة، البنك، الصندوق، والمصروفات.',
                        'Start by adding Assets, Liabilities, Payables, Bank, Cash, and Expense accounts.',
                      )}
                    </p>
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => {
                  const depth = depthMap.get(acc.id) ?? 0;
                  return (
                    <tr key={acc.id} className="hover:bg-[#F8F7FA]/70">
                      <td className="px-4 py-3 font-mono tabular-nums font-semibold text-[#714B67] whitespace-nowrap">
                        <span style={{ paddingInlineStart: `${depth * 14}px` }}>{acc.code}</span>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#1E1B2E]">{acc.nameAr}</td>
                      <td className="px-4 py-3 text-[#534D66]">{acc.nameEn}</td>
                      <td className="px-4 py-3 text-[#534D66] whitespace-nowrap">
                        {getTypeLabel(lang, acc.accountType)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#766F89] whitespace-nowrap">
                        {acc.parentCode ? `${acc.parentCode} — ${lang === 'ar' ? acc.parentNameAr : acc.parentNameEn}` : '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {acc.allowReconciliation ? t(lang, 'نعم', 'Yes') : t(lang, 'لا', 'No')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={acc.isActive ? 'text-emerald-700 font-medium' : 'text-[#766F89]'}>
                          {acc.isActive ? t(lang, 'نشط', 'Active') : t(lang, 'موقوف', 'Inactive')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEdit(acc)}
                            className="rounded-md p-1.5 text-[#534D66] hover:bg-[#ECE8F2] hover:text-[#714B67]"
                            aria-label={t(lang, 'تعديل', 'Edit')}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B2E]/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E1EC] bg-[#F8F7FA] px-5 py-3.5">
              <h2 className="text-base font-bold text-[#1E1B2E]">
                {editing ? t(lang, 'تعديل الحساب', 'Edit Account') : t(lang, 'حساب جديد', 'New Account')}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg p-1 text-[#766F89] hover:bg-[#ECE8F2]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'رمز الحساب', 'Account Code')} *
                  </label>
                  <input value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'نوع الحساب', 'Account Type')} *
                  </label>
                  <select
                    value={accountType}
                    onChange={(e) => {
                      const next = e.target.value as AccountType;
                      setAccountType(next);
                      if (next === 'payable' || next === 'receivable') setAllowReconciliation(true);
                    }}
                    className={inputCls}
                  >
                    {ACCOUNT_TYPES.map((at) => (
                      <option key={at.id} value={at.id}>
                        {lang === 'ar' ? at.ar : at.en}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'الاسم بالعربية', 'Arabic Name')} *
                  </label>
                  <input value={nameAr} onChange={(e) => setNameAr(e.target.value)} className={inputCls} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'الاسم بالإنجليزية', 'English Name')} *
                  </label>
                  <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} className={inputCls} required />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">
                    {t(lang, 'الحساب الأب (اختياري)', 'Parent Account (optional)')}
                  </label>
                  <select value={parentId} onChange={(e) => setParentId(e.target.value)} className={inputCls}>
                    <option value="">{t(lang, 'حساب رئيسي (بدون أب)', 'Root account (no parent)')}</option>
                    {accounts
                      .filter((a) => !editing || a.id !== editing.id)
                      .map((a) => (
                        <option key={a.id} value={String(a.id)}>
                          {a.code} — {lang === 'ar' ? a.nameAr : a.nameEn}
                        </option>
                      ))}
                  </select>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-[#1E1B2E]">
                  <input
                    type="checkbox"
                    checked={accountType === 'payable' || accountType === 'receivable' ? true : allowReconciliation}
                    disabled={accountType === 'payable' || accountType === 'receivable'}
                    onChange={(e) => setAllowReconciliation(e.target.checked)}
                    className="accent-[#714B67]"
                  />
                  <span>{t(lang, 'السماح بالتسوية', 'Allow Reconciliation')}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#1E1B2E]">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="accent-[#714B67]"
                  />
                  <span>{t(lang, 'حساب نشط', 'Active')}</span>
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E5E1EC] pt-3">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-[#D4CEE0] px-4 py-2 text-xs font-semibold text-[#534D66]">
                  {t(lang, 'إلغاء', 'Cancel')}
                </button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#714B67] px-5 py-2 text-xs font-semibold text-white disabled:opacity-60">
                  {saving ? t(lang, 'جارٍ الحفظ...', 'Saving...') : t(lang, 'حفظ', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
