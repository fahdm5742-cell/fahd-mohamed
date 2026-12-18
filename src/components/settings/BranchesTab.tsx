import { useMemo, useState, type FormEvent } from 'react';
import { GitBranch, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { AppLanguage, BranchRecord } from '../../shared/types.ts';
import { t } from '../../lib/i18n.ts';
import { ConfirmDialog } from '../ConfirmDialog.tsx';

interface BranchesTabProps {
  lang: AppLanguage;
  branches: BranchRecord[];
  canEdit: boolean;
  onCreate: (data: Omit<BranchRecord, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdate: (
    id: number,
    data: Partial<Omit<BranchRecord, 'id' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

interface BranchFormState {
  code: string;
  nameAr: string;
  nameEn: string;
  city: string;
  country: string;
  address: string;
  phone: string;
  email: string;
  managerName: string;
  isHeadquarters: boolean;
  isActive: boolean;
}

const EMPTY_BRANCH: BranchFormState = {
  code: '',
  nameAr: '',
  nameEn: '',
  city: '',
  country: '',
  address: '',
  phone: '',
  email: '',
  managerName: '',
  isHeadquarters: false,
  isActive: true,
};

export function BranchesTab({
  lang,
  branches,
  canEdit,
  onCreate,
  onUpdate,
  onDelete,
}: BranchesTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BranchRecord | null>(null);
  const [form, setForm] = useState<BranchFormState>(EMPTY_BRANCH);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BranchRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branches.filter((b) => {
      if (statusFilter === 'active' && !b.isActive) return false;
      if (statusFilter === 'inactive' && b.isActive) return false;
      if (!q) return true;
      return (
        b.code.toLowerCase().includes(q) ||
        b.nameAr.toLowerCase().includes(q) ||
        b.nameEn.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.managerName.toLowerCase().includes(q)
      );
    });
  }, [branches, search, statusFilter]);

  const openCreateModal = () => {
    setEditing(null);
    setForm({
      ...EMPTY_BRANCH,
      isHeadquarters: branches.length === 0,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (branch: BranchRecord) => {
    setEditing(branch);
    setForm({
      code: branch.code,
      nameAr: branch.nameAr,
      nameEn: branch.nameEn,
      city: branch.city,
      country: branch.country,
      address: branch.address,
      phone: branch.phone,
      email: branch.email,
      managerName: branch.managerName,
      isHeadquarters: branch.isHeadquarters,
      isActive: branch.isActive,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.code.trim() || !form.nameAr.trim() || !form.nameEn.trim()) {
      setFormError(
        t(
          lang,
          'رمز الفرع والاسم بالعربية والإنجليزية حقول مطلوبة.',
          'Branch code, Arabic name, and English name are required.',
        ),
      );
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        ...form,
        code: form.code.trim().toUpperCase(),
        nameAr: form.nameAr.trim(),
        nameEn: form.nameEn.trim(),
        city: form.city.trim(),
        country: form.country.trim(),
        address: form.address.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        managerName: form.managerName.trim(),
      };
      if (editing) {
        await onUpdate(editing.id, payload);
      } else {
        await onCreate(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t(lang, 'تعذر حفظ الفرع.', 'Failed to save branch.'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#D4CEE0] bg-white px-3.5 py-2 text-sm text-[#1E1B2E] placeholder:text-[#8E87A3] focus:border-[#714B67] focus:outline-none';
  const labelCls = 'mb-1.5 block text-xs font-medium text-[#534D66]';

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#766F89]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'ابحث بالرمز أو الاسم أو المدينة...', 'Search by code, name, or city...')}
              className="w-full rounded-lg border border-[#D4CEE0] bg-white py-2 ps-9 pe-3 text-sm text-[#1E1B2E] placeholder:text-[#8E87A3] focus:border-[#714B67] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-[#F3F1F6] p-1">
            {(['all', 'active', 'inactive'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-white text-[#1E1B2E] shadow-sm'
                    : 'text-[#534D66] hover:text-[#1E1B2E]'
                }`}
              >
                {status === 'all'
                  ? t(lang, 'الكل', 'All')
                  : status === 'active'
                    ? t(lang, 'نشط', 'Active')
                    : t(lang, 'غير نشط', 'Inactive')}
              </button>
            ))}
          </div>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#5C3B54] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>{t(lang, 'إضافة فرع', 'New Branch')}</span>
          </button>
        )}
      </div>

      {/* Table / Empty State */}
      <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
        {branches.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F1E9EF] text-[#714B67]">
              <GitBranch className="h-6 w-6" />
            </span>
            <h3 className="mt-4 text-sm font-semibold text-[#1E1B2E]">
              {t(lang, 'لا توجد فروع مسجلة بعد', 'No branches registered yet')}
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[#766F89]">
              {t(
                lang,
                'أضف المقر الرئيسي أو الفروع التشغيلية لربط المستخدمين والعمليات المالية المستقبلية بها.',
                'Add your headquarters or operating branches to assign users and link future financial operations.',
              )}
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#5C3B54]"
              >
                <Plus className="h-4 w-4" />
                <span>{t(lang, 'إضافة أول فرع', 'Add First Branch')}</span>
              </button>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#766F89]">
            {t(lang, 'لا توجد فروع مطابقة لخيارات البحث.', 'No branches match your current filters.')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-start">
              <thead>
                <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                  <th className="px-4 py-3 text-start">{t(lang, 'الرمز', 'Code')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'اسم الفرع', 'Branch Name')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'الموقع', 'Location')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'المدير المسؤول', 'Manager')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'النوع والحالة', 'Type & Status')}</th>
                  {canEdit && (
                    <th className="px-4 py-3 text-end">{t(lang, 'إجراءات', 'Actions')}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E1EC] text-sm">
                {filtered.map((branch) => (
                  <tr key={branch.id} className="transition-colors hover:bg-[#FCFBFD]">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-[#5C3B54] tabular-nums whitespace-nowrap">
                      {branch.code}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#1E1B2E]">
                        {lang === 'ar' ? branch.nameAr : branch.nameEn}
                      </p>
                      <p className="text-xs text-[#766F89]">
                        {lang === 'ar' ? branch.nameEn : branch.nameAr}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[#534D66]">
                      {[branch.city, branch.country].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-[#534D66]">
                      {branch.managerName || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      <span className="font-medium text-[#1E1B2E]">
                        {branch.isHeadquarters
                          ? t(lang, 'مقر رئيسي', 'HQ')
                          : t(lang, 'فرع', 'Branch')}
                      </span>
                      <span className="mx-1.5 text-[#CAAEC3]" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={
                          branch.isActive ? 'text-[#16A34A] font-medium' : 'text-[#766F89]'
                        }
                      >
                        {branch.isActive
                          ? t(lang, 'نشط', 'Active')
                          : t(lang, 'غير نشط', 'Inactive')}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(branch)}
                            className="rounded-md p-1.5 text-[#534D66] transition-colors hover:bg-[#F1E9EF] hover:text-[#714B67]"
                            title={t(lang, 'تعديل', 'Edit')}
                            aria-label={t(lang, 'تعديل الفرع', 'Edit branch')}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(branch)}
                            className="rounded-md p-1.5 text-[#534D66] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                            title={t(lang, 'حذف', 'Delete')}
                            aria-label={t(lang, 'حذف الفرع', 'Delete branch')}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E5E1EC] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E1EC] px-6 py-4">
              <h3 className="text-base font-semibold text-[#1E1B2E]">
                {editing
                  ? t(lang, 'تعديل بيانات الفرع', 'Edit Branch')
                  : t(lang, 'إضافة فرع جديد', 'New Branch')}
              </h3>
              <button
                type="button"
                onClick={() => !saving && setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#766F89] hover:bg-[#F3F1F6] hover:text-[#1E1B2E]"
                aria-label={t(lang, 'إغلاق', 'Close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto px-6 py-5 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#B91C1C]"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="branch-code" className={labelCls}>
                    {t(lang, 'رمز الفرع *', 'Branch Code *')}
                  </label>
                  <input
                    id="branch-code"
                    type="text"
                    dir="ltr"
                    required
                    value={form.code}
                    onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="HQ-01"
                    className={`${inputCls} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label htmlFor="branch-name-ar" className={labelCls}>
                    {t(lang, 'الاسم بالعربية *', 'Arabic Name *')}
                  </label>
                  <input
                    id="branch-name-ar"
                    type="text"
                    dir="rtl"
                    required
                    value={form.nameAr}
                    onChange={(e) => setForm((p) => ({ ...p, nameAr: e.target.value }))}
                    placeholder="الفرع الرئيسي"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="branch-name-en" className={labelCls}>
                    {t(lang, 'الاسم بالإنجليزية *', 'English Name *')}
                  </label>
                  <input
                    id="branch-name-en"
                    type="text"
                    dir="ltr"
                    required
                    value={form.nameEn}
                    onChange={(e) => setForm((p) => ({ ...p, nameEn: e.target.value }))}
                    placeholder="Main Branch"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="branch-city" className={labelCls}>
                    {t(lang, 'المدينة', 'City')}
                  </label>
                  <input
                    id="branch-city"
                    type="text"
                    value={form.city}
                    onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="branch-country" className={labelCls}>
                    {t(lang, 'الدولة', 'Country')}
                  </label>
                  <input
                    id="branch-country"
                    type="text"
                    value={form.country}
                    onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="branch-manager" className={labelCls}>
                    {t(lang, 'مدير الفرع', 'Branch Manager')}
                  </label>
                  <input
                    id="branch-manager"
                    type="text"
                    value={form.managerName}
                    onChange={(e) => setForm((p) => ({ ...p, managerName: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="branch-phone" className={labelCls}>
                    {t(lang, 'الهاتف', 'Phone')}
                  </label>
                  <input
                    id="branch-phone"
                    type="tel"
                    dir="ltr"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="branch-email" className={labelCls}>
                    {t(lang, 'البريد الإلكتروني', 'Email')}
                  </label>
                  <input
                    id="branch-email"
                    type="email"
                    dir="ltr"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="branch-address" className={labelCls}>
                    {t(lang, 'العنوان', 'Address')}
                  </label>
                  <input
                    id="branch-address"
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 border-t border-[#E5E1EC] pt-4">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#1E1B2E]">
                  <input
                    type="checkbox"
                    checked={form.isHeadquarters}
                    onChange={(e) => setForm((p) => ({ ...p, isHeadquarters: e.target.checked }))}
                    className="h-4 w-4 rounded border-[#D4CEE0] accent-[#714B67]"
                  />
                  <span>{t(lang, 'تعيين كمقر رئيسي', 'Set as Headquarters')}</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#1E1B2E]">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="h-4 w-4 rounded border-[#D4CEE0] accent-[#714B67]"
                  />
                  <span>{t(lang, 'فرع نشط', 'Active Branch')}</span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E1EC] bg-[#F8F7FA] px-6 py-3.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-[#D4CEE0] bg-white px-4 py-2 text-sm font-medium text-[#1E1B2E] hover:bg-[#F3F1F6]"
              >
                {t(lang, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#714B67] px-5 py-2 text-sm font-medium text-white hover:bg-[#5C3B54] disabled:opacity-60"
              >
                {saving
                  ? t(lang, 'جارٍ الحفظ...', 'Saving...')
                  : editing
                    ? t(lang, 'حفظ التغييرات', 'Save Changes')
                    : t(lang, 'إنشاء الفرع', 'Create Branch')}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        lang={lang}
        danger
        busy={deleting}
        title={t(lang, 'حذف الفرع', 'Delete Branch')}
        message={
          deleteTarget
            ? t(
                lang,
                `هل أنت متأكد من حذف الفرع "${deleteTarget.nameAr}" (${deleteTarget.code})؟`,
                `Are you sure you want to delete branch "${deleteTarget.nameEn}" (${deleteTarget.code})?`,
              )
            : ''
        }
        confirmLabel={t(lang, 'حذف', 'Delete')}
        onConfirm={handleConfirmDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
