import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, LogIn, Pencil, Plus, RefreshCw, Shield, X } from 'lucide-react';
import type { AppLanguage, BranchRecord, CurrentSessionInfo } from '../../shared/types.ts';
import {
  JOURNAL_TYPES,
  type AccountRecord,
  type JournalRecord,
  type JournalType,
} from '../../shared/accountingTypes.ts';
import { accountingApi } from '../../lib/accountingApi.ts';
import { t } from '../../lib/i18n.ts';

interface JournalsViewProps {
  lang: AppLanguage;
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  branches: BranchRecord[];
  onSignIn: () => void;
  onGoDashboard: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

function getJournalTypeLabel(lang: AppLanguage, type: JournalType): string {
  const f = JOURNAL_TYPES.find((i) => i.id === type);
  return f ? (lang === 'ar' ? f.ar : f.en) : type;
}

export function JournalsView({
  lang,
  session,
  authLoading,
  branches,
  onSignIn,
  onGoDashboard,
  onToast,
}: JournalsViewProps) {
  const [journals, setJournals] = useState<JournalRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<JournalRecord | null>(null);
  const [code, setCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [journalType, setJournalType] = useState<JournalType>('purchase');
  const [defaultDebitAccountId, setDefaultDebitAccountId] = useState('');
  const [defaultCreditAccountId, setDefaultCreditAccountId] = useState('');
  const [allowedBranchIds, setAllowedBranchIds] = useState<number[]>([]);
  const [sequencePrefix, setSequencePrefix] = useState('PUR/');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canView = Boolean(session && session.user.status === 'active' && (session.isSuperAdmin || session.permissions.accounting?.view));
  const canCreate = Boolean(session && session.user.status === 'active' && (session.isSuperAdmin || session.permissions.accounting?.create));
  const canEdit = Boolean(session && session.user.status === 'active' && (session.isSuperAdmin || session.permissions.accounting?.edit));

  const loadData = useCallback(async () => {
    if (!session || !canView) return;
    setLoading(true);
    setError(null);
    try {
      const [jRes, aRes] = await Promise.all([
        accountingApi.listJournals(),
        accountingApi.listAccounts({ activeOnly: true }),
      ]);
      setJournals(jRes.journals);
      setAccounts(aRes.accounts);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, 'تعذر تحميل اليوميات.', 'Failed to load journals.'));
    } finally {
      setLoading(false);
    }
  }, [session, canView, lang]);

  useEffect(() => {
    if (!authLoading && session && canView) void loadData();
  }, [authLoading, session, canView, loadData]);

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setNameAr('');
    setNameEn('');
    setJournalType('purchase');
    setDefaultDebitAccountId('');
    setDefaultCreditAccountId('');
    setAllowedBranchIds([]);
    setSequencePrefix('PUR/');
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (j: JournalRecord) => {
    setEditing(j);
    setCode(j.code);
    setNameAr(j.nameAr);
    setNameEn(j.nameEn);
    setJournalType(j.journalType);
    setDefaultDebitAccountId(j.defaultDebitAccountId ? String(j.defaultDebitAccountId) : '');
    setDefaultCreditAccountId(j.defaultCreditAccountId ? String(j.defaultCreditAccountId) : '');
    setAllowedBranchIds(j.allowedBranchIds);
    setSequencePrefix(j.sequencePrefix);
    setIsActive(j.isActive);
    setFormError(null);
    setModalOpen(true);
  };

  const toggleBranch = (bid: number) => {
    setAllowedBranchIds((prev) =>
      prev.includes(bid) ? prev.filter((id) => id !== bid) : [...prev, bid],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim(),
        journalType,
        defaultDebitAccountId: defaultDebitAccountId ? Number(defaultDebitAccountId) : null,
        defaultCreditAccountId: defaultCreditAccountId ? Number(defaultCreditAccountId) : null,
        allowedBranchIds,
        sequencePrefix: sequencePrefix.trim() || `${code.trim().toUpperCase()}/`,
        isActive,
      };
      if (editing) {
        await accountingApi.updateJournal(editing.id, payload);
        onToast('success', t(lang, 'تم تحديث اليومية بنجاح.', 'Journal updated.'));
      } else {
        await accountingApi.createJournal(payload);
        onToast('success', t(lang, 'تم إنشاء اليومية بنجاح.', 'Journal created.'));
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t(lang, 'تعذر حفظ اليومية.', 'Failed to save journal.'));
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
          {t(lang, 'سجّل الدخول لعرض اليوميات المحاسبية', 'Sign in to view Journals')}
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
        <h2 className="mt-3 text-base font-bold text-[#1E1B2E]">{t(lang, 'غير مصرح', 'Access Denied')}</h2>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-[#766F89]">
            <button type="button" onClick={onGoDashboard} className="hover:text-[#714B67]">
              {t(lang, 'المحاسبة', 'Accounting')}
            </button>
            <span>/</span>
            <span>{t(lang, 'الحسابات', 'Accounts')}</span>
            <span>/</span>
            <span className="font-medium text-[#714B67]">{t(lang, 'اليوميات', 'Journals')}</span>
          </nav>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#1E1B2E]">
            {t(lang, 'اليوميات المحاسبية', 'Accounting Journals')}
          </h1>
          <p className="mt-1 text-xs text-[#534D66]">
            {t(lang, 'تهيئة يوميات المبيعات والمشتريات والبنك والصندوق واليومية العامة مع التسلسل الآلي.', 'Configure Sales, Purchase, Bank, Cash, and General journals with atomic sequences.')}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={() => void loadData()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] px-3 py-2 text-xs font-medium text-[#534D66] hover:bg-[#F8F7FA]">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t(lang, 'تحديث', 'Refresh')}</span>
          </button>
          {canCreate && (
            <button type="button" onClick={openCreate} className="inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5E3C56]">
              <Plus className="h-3.5 w-3.5" />
              <span>{t(lang, 'يومية جديدة', 'New Journal')}</span>
            </button>
          )}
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
          <table className="w-full min-w-[780px] border-collapse text-start">
            <thead>
              <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                <th className="px-4 py-3 text-start">{t(lang, 'الرمز', 'Code')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'اسم اليومية', 'Journal Name')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'النوع', 'Type')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الحسابات الافتراضية', 'Default Accounts')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'التسلسل', 'Sequence')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الفروع المسموحة', 'Allowed Branches')}</th>
                <th className="px-4 py-3 text-start">{t(lang, 'الحالة', 'Status')}</th>
                <th className="px-4 py-3 text-end">{t(lang, 'إجراء', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8F2] text-xs">
              {journals.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-16 text-center text-[#766F89]">
                    {t(lang, 'لا توجد يوميات مضافة بعد.', 'No journals configured yet.')}
                  </td>
                </tr>
              ) : (
                journals.map((j) => (
                  <tr key={j.id} className="hover:bg-[#F8F7FA]/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#714B67]">{j.code}</td>
                    <td className="px-4 py-3 font-medium text-[#1E1B2E]">
                      {lang === 'ar' ? j.nameAr : j.nameEn}
                    </td>
                    <td className="px-4 py-3 text-[#534D66]">{getJournalTypeLabel(lang, j.journalType)}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#534D66]">
                      <div>Dr: {j.defaultDebitAccountCode || '—'}</div>
                      <div>Cr: {j.defaultCreditAccountCode || '—'}</div>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-[#534D66]">
                      {j.sequencePrefix}#{String(j.nextSequenceNumber).padStart(5, '0')}
                    </td>
                    <td className="px-4 py-3 text-[#534D66]">
                      {j.allowedBranchIds.length === 0
                        ? t(lang, 'كل الفروع', 'All branches')
                        : `${j.allowedBranchIds.length} ${t(lang, 'فروع', 'branch(es)')}`}
                    </td>
                    <td className="px-4 py-3">
                      <span className={j.isActive ? 'text-emerald-700 font-medium' : 'text-[#766F89]'}>
                        {j.isActive ? t(lang, 'نشط', 'Active') : t(lang, 'موقوف', 'Inactive')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-end">
                      {canEdit && (
                        <button type="button" onClick={() => openEdit(j)} className="rounded-md p-1.5 text-[#534D66] hover:bg-[#ECE8F2]">
                          <Pencil className="h-3.5 w-3.5" />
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B2E]/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-xl overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E1EC] bg-[#F8F7FA] px-5 py-3.5">
              <h2 className="text-base font-bold text-[#1E1B2E]">
                {editing ? t(lang, 'تعديل اليومية', 'Edit Journal') : t(lang, 'يومية جديدة', 'New Journal')}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg p-1 text-[#766F89] hover:bg-[#ECE8F2]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[85vh] overflow-y-auto">
              {formError && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'رمز اليومية', 'Code')} *</label>
                  <input value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'نوع اليومية', 'Journal Type')} *</label>
                  <select value={journalType} onChange={(e) => setJournalType(e.target.value as JournalType)} className={inputCls}>
                    {JOURNAL_TYPES.map((jt) => (
                      <option key={jt.id} value={jt.id}>{lang === 'ar' ? jt.ar : jt.en}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'الاسم بالعربية', 'Arabic Name')} *</label>
                  <input value={nameAr} onChange={(e) => setNameAr(e.target.value)} className={inputCls} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'الاسم بالإنجليزية', 'English Name')} *</label>
                  <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} className={inputCls} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'حساب مدين افتراضي', 'Default Debit Account')}</label>
                  <select value={defaultDebitAccountId} onChange={(e) => setDefaultDebitAccountId(e.target.value)} className={inputCls}>
                    <option value="">{t(lang, 'بدون', 'None')}</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={String(a.id)}>{a.code} — {lang === 'ar' ? a.nameAr : a.nameEn}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'حساب دائن افتراضي', 'Default Credit Account')}</label>
                  <select value={defaultCreditAccountId} onChange={(e) => setDefaultCreditAccountId(e.target.value)} className={inputCls}>
                    <option value="">{t(lang, 'بدون', 'None')}</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={String(a.id)}>{a.code} — {lang === 'ar' ? a.nameAr : a.nameEn}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#534D66]">{t(lang, 'بادئة التسلسل', 'Sequence Prefix')} *</label>
                  <input value={sequencePrefix} onChange={(e) => setSequencePrefix(e.target.value)} className={`${inputCls} font-mono`} required />
                </div>
                <label className="inline-flex items-center gap-2 self-end pb-2 text-xs text-[#1E1B2E]">
                  <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="accent-[#714B67]" />
                  <span>{t(lang, 'يومية نشطة', 'Active')}</span>
                </label>
                {branches.length > 0 && (
                  <div className="sm:col-span-2">
                    <span className="mb-1.5 block text-xs font-semibold text-[#534D66]">
                      {t(lang, 'الفروع المسموحة (اتركها فارغة لكل الفروع)', 'Allowed Branches (leave unchecked for all)')}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {branches.map((b) => (
                        <label key={b.id} className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] px-2.5 py-1 text-xs">
                          <input
                            type="checkbox"
                            checked={allowedBranchIds.includes(b.id)}
                            onChange={() => toggleBranch(b.id)}
                            className="accent-[#714B67]"
                          />
                          <span>{lang === 'ar' ? b.nameAr : b.nameEn}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E5E1EC] pt-3">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-[#D4CEE0] px-4 py-2 text-xs font-semibold text-[#534D66]">{t(lang, 'إلغاء', 'Cancel')}</button>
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
