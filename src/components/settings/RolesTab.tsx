import { useMemo, useState, type FormEvent } from 'react';
import { Lock, Pencil, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import {
  ALL_MODULE_IDS,
  ALL_PERMISSION_ACTIONS,
  type AppLanguage,
  type ModuleId,
  type PermissionAction,
  type PermissionMap,
  type RoleRecord,
} from '../../shared/types.ts';
import { ACTION_LABELS, getModuleName, t } from '../../lib/i18n.ts';
import { ConfirmDialog } from '../ConfirmDialog.tsx';

interface RolesTabProps {
  lang: AppLanguage;
  roles: RoleRecord[];
  canEdit: boolean;
  onCreate: (data: {
    code: string;
    nameAr: string;
    nameEn: string;
    descriptionAr: string;
    descriptionEn: string;
    permissions: PermissionMap;
  }) => Promise<void>;
  onUpdate: (
    id: number,
    data: {
      nameAr?: string;
      nameEn?: string;
      descriptionAr?: string;
      descriptionEn?: string;
      permissions?: PermissionMap;
    },
  ) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

interface RoleFormState {
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  permissions: PermissionMap;
}

function clonePermissions(src: PermissionMap): PermissionMap {
  const out: PermissionMap = {};
  for (const mod of ALL_MODULE_IDS) {
    if (src[mod]) {
      out[mod] = { ...src[mod] };
    }
  }
  return out;
}

function countGrantedPermissions(perms: PermissionMap): number {
  let total = 0;
  for (const mod of ALL_MODULE_IDS) {
    for (const action of ALL_PERMISSION_ACTIONS) {
      if (perms[mod]?.[action]) total += 1;
    }
  }
  return total;
}

export function RolesTab({
  lang,
  roles,
  canEdit,
  onCreate,
  onUpdate,
  onDelete,
}: RolesTabProps) {
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(roles[0]?.id ?? null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RoleRecord | null>(null);
  const [form, setForm] = useState<RoleFormState>({
    code: '',
    nameAr: '',
    nameEn: '',
    descriptionAr: '',
    descriptionEn: '',
    permissions: {},
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RoleRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const selectedRole = useMemo(() => {
    if (selectedRoleId !== null) {
      const match = roles.find((r) => r.id === selectedRoleId);
      if (match) return match;
    }
    return roles[0] ?? null;
  }, [roles, selectedRoleId]);

  const openCreateModal = () => {
    setEditing(null);
    setForm({
      code: '',
      nameAr: '',
      nameEn: '',
      descriptionAr: '',
      descriptionEn: '',
      permissions: { dashboard: { view: true } },
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (role: RoleRecord) => {
    setEditing(role);
    setForm({
      code: role.code,
      nameAr: role.nameAr,
      nameEn: role.nameEn,
      descriptionAr: role.descriptionAr,
      descriptionEn: role.descriptionEn,
      permissions: clonePermissions(role.permissions),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const togglePerm = (mod: ModuleId, action: PermissionAction) => {
    setForm((prev) => {
      const next = clonePermissions(prev.permissions);
      const current = Boolean(next[mod]?.[action]);
      next[mod] = { ...(next[mod] ?? {}), [action]: !current };
      return { ...prev, permissions: next };
    });
  };

  const toggleModuleAll = (mod: ModuleId) => {
    setForm((prev) => {
      const next = clonePermissions(prev.permissions);
      const allOn = ALL_PERMISSION_ACTIONS.every((a) => Boolean(next[mod]?.[a]));
      next[mod] = {};
      for (const a of ALL_PERMISSION_ACTIONS) {
        next[mod]![a] = !allOn;
      }
      return { ...prev, permissions: next };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.nameAr.trim() || !form.nameEn.trim() || (!editing && !form.code.trim())) {
      setFormError(
        t(
          lang,
          'رمز الدور والاسم بالعربية والإنجليزية مطلوبة.',
          'Role code, Arabic name, and English name are required.',
        ),
      );
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await onUpdate(editing.id, {
          nameAr: form.nameAr.trim(),
          nameEn: form.nameEn.trim(),
          descriptionAr: form.descriptionAr.trim(),
          descriptionEn: form.descriptionEn.trim(),
          permissions: form.permissions,
        });
      } else {
        await onCreate({
          code: form.code.trim(),
          nameAr: form.nameAr.trim(),
          nameEn: form.nameEn.trim(),
          descriptionAr: form.descriptionAr.trim(),
          descriptionEn: form.descriptionEn.trim(),
          permissions: form.permissions,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t(lang, 'تعذر حفظ الدور.', 'Failed to save role.'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget.id);
      if (selectedRoleId === deleteTarget.id) {
        setSelectedRoleId(null);
      }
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
      {/* Header action bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-[#534D66]">
          {t(
            lang,
            'حدّد صلاحيات الوصول لكل وحدة قبل ربط المستخدمين بها.',
            'Define module-level access rights before assigning them to users.',
          )}
        </p>
        {canEdit && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#5C3B54] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>{t(lang, 'إنشاء دور جديد', 'New Role')}</span>
          </button>
        )}
      </div>

      {/* Split Layout: Role List + Permission Matrix */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Roles List */}
        <div className="lg:col-span-4 rounded-xl border border-[#E5E1EC] bg-white overflow-hidden divide-y divide-[#E5E1EC]">
          {roles.map((role) => {
            const isSelected = selectedRole?.id === role.id;
            return (
              <button
                key={role.id}
                type="button"
                onClick={() => setSelectedRoleId(role.id)}
                className={`flex w-full items-start justify-between gap-3 px-4 py-3.5 text-start transition-colors ${
                  isSelected ? 'bg-[#F8F4F7]' : 'hover:bg-[#FCFBFD]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`truncate text-sm font-semibold ${
                        isSelected ? 'text-[#5C3B54]' : 'text-[#1E1B2E]'
                      }`}
                    >
                      {lang === 'ar' ? role.nameAr : role.nameEn}
                    </span>
                    {role.isSystem && (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-[#8E87A3]" aria-label={t(lang, 'دور أساسي', 'System role')} />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#766F89] font-mono" dir="ltr">
                    {role.code}
                  </p>
                  <p className="mt-1.5 text-[11px] text-[#534D66] tabular-nums">
                    {t(lang, `${role.userCount} مستخدم`, `${role.userCount} users`)}
                    {' · '}
                    {t(
                      lang,
                      `${countGrantedPermissions(role.permissions)} صلاحية`,
                      `${countGrantedPermissions(role.permissions)} permissions`,
                    )}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Role Matrix */}
        <div className="lg:col-span-8 rounded-xl border border-[#E5E1EC] bg-white overflow-hidden">
          {selectedRole ? (
            <>
              <div className="flex flex-col gap-3 border-b border-[#E5E1EC] px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-[#714B67]" />
                    <h3 className="text-base font-semibold text-[#1E1B2E]">
                      {lang === 'ar' ? selectedRole.nameAr : selectedRole.nameEn}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#534D66]">
                    {lang === 'ar'
                      ? selectedRole.descriptionAr || selectedRole.descriptionEn
                      : selectedRole.descriptionEn || selectedRole.descriptionAr}
                  </p>
                </div>

                {canEdit && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedRole)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-1.5 text-xs font-medium text-[#1E1B2E] hover:bg-[#F3F1F6]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>{t(lang, 'تعديل', 'Edit')}</span>
                    </button>
                    {!selectedRole.isSystem && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(selectedRole)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t(lang, 'حذف', 'Delete')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[580px] border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                      <th className="px-4 py-2.5 text-start">{t(lang, 'الوحدة', 'Module')}</th>
                      {ALL_PERMISSION_ACTIONS.map((action) => (
                        <th key={action} className="px-3 py-2.5 text-center">
                          {lang === 'ar' ? ACTION_LABELS[action].ar : ACTION_LABELS[action].en}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E1EC] text-xs">
                    {ALL_MODULE_IDS.map((mod) => (
                      <tr key={mod} className="hover:bg-[#FCFBFD]">
                        <td className="px-4 py-2.5 font-medium text-[#1E1B2E]">
                          {getModuleName(lang, mod)}
                        </td>
                        {ALL_PERMISSION_ACTIONS.map((action) => {
                          const allowed = Boolean(selectedRole.permissions[mod]?.[action]);
                          return (
                            <td key={action} className="px-3 py-2.5 text-center">
                              <span
                                className={
                                  allowed
                                    ? 'font-semibold text-[#16A34A]'
                                    : 'text-[#C8C2D4]'
                                }
                              >
                                {allowed ? '✓' : '—'}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="px-6 py-12 text-center text-sm text-[#766F89]">
              {t(lang, 'اختر دوراً لعرض مصفوفة الصلاحيات.', 'Select a role to view its permissions.')}
            </div>
          )}
        </div>
      </div>

      {/* Create/Edit Role Modal */}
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
            className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#E5E1EC] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E1EC] px-6 py-4">
              <h3 className="text-base font-semibold text-[#1E1B2E]">
                {editing
                  ? t(lang, 'تعديل الدور والصلاحيات', 'Edit Role & Permissions')
                  : t(lang, 'إنشاء دور مخصص', 'Create Custom Role')}
              </h3>
              <button
                type="button"
                onClick={() => !saving && setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#766F89] hover:bg-[#F3F1F6]"
                aria-label={t(lang, 'إغلاق', 'Close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto px-6 py-5 space-y-5">
              {formError && (
                <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#B91C1C]">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="role-code" className={labelCls}>
                    {t(lang, 'رمز الدور *', 'Role Code *')}
                  </label>
                  <input
                    id="role-code"
                    type="text"
                    dir="ltr"
                    required
                    disabled={Boolean(editing)}
                    value={form.code}
                    onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="customs_officer"
                    className={`${inputCls} font-mono disabled:bg-[#F3F1F6]`}
                  />
                </div>
                <div>
                  <label htmlFor="role-name-ar" className={labelCls}>
                    {t(lang, 'الاسم بالعربية *', 'Arabic Name *')}
                  </label>
                  <input
                    id="role-name-ar"
                    type="text"
                    dir="rtl"
                    required
                    value={form.nameAr}
                    onChange={(e) => setForm((p) => ({ ...p, nameAr: e.target.value }))}
                    placeholder="مخلص جمركي"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="role-name-en" className={labelCls}>
                    {t(lang, 'الاسم بالإنجليزية *', 'English Name *')}
                  </label>
                  <input
                    id="role-name-en"
                    type="text"
                    dir="ltr"
                    required
                    value={form.nameEn}
                    onChange={(e) => setForm((p) => ({ ...p, nameEn: e.target.value }))}
                    placeholder="Customs Officer"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="role-desc-ar" className={labelCls}>
                    {t(lang, 'الوصف (بالعربية)', 'Description (Arabic)')}
                  </label>
                  <input
                    id="role-desc-ar"
                    type="text"
                    dir="rtl"
                    value={form.descriptionAr}
                    onChange={(e) => setForm((p) => ({ ...p, descriptionAr: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="role-desc-en" className={labelCls}>
                    {t(lang, 'الوصف (بالإنجليزية)', 'Description (English)')}
                  </label>
                  <input
                    id="role-desc-en"
                    type="text"
                    dir="ltr"
                    value={form.descriptionEn}
                    onChange={(e) => setForm((p) => ({ ...p, descriptionEn: e.target.value }))}
                    className={inputCls}
                  />
                </div>
              </div>

              {/* Matrix Editor */}
              <div>
                <p className="mb-2 text-xs font-semibold text-[#1E1B2E]">
                  {t(lang, 'مصفوفة الصلاحيات', 'Permission Matrix')}
                </p>
                {editing?.code === 'super_admin' && (
                  <p className="mb-2 text-xs text-[#766F89]">
                    {t(
                      lang,
                      'يحتفظ مدير النظام العام بكافة الصلاحيات لحماية الوصول إلى الإعدادات.',
                      'Super Administrator always retains full access to protect system administration.',
                    )}
                  </p>
                )}
                <div className="overflow-x-auto rounded-lg border border-[#E5E1EC]">
                  <table className="w-full min-w-[560px] border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                        <th className="px-4 py-2.5 text-start">{t(lang, 'الوحدة', 'Module')}</th>
                        {ALL_PERMISSION_ACTIONS.map((action) => (
                          <th key={action} className="px-2.5 py-2.5 text-center">
                            {lang === 'ar' ? ACTION_LABELS[action].ar : ACTION_LABELS[action].en}
                          </th>
                        ))}
                        <th className="px-3 py-2.5 text-center">{t(lang, 'الكل', 'All')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E1EC] text-xs">
                      {ALL_MODULE_IDS.map((mod) => {
                        const isSuper = editing?.code === 'super_admin';
                        const allOn = ALL_PERMISSION_ACTIONS.every((a) =>
                          isSuper ? true : Boolean(form.permissions[mod]?.[a]),
                        );
                        return (
                          <tr key={mod} className="hover:bg-[#FCFBFD]">
                            <td className="px-4 py-2.5 font-medium text-[#1E1B2E]">
                              {getModuleName(lang, mod)}
                            </td>
                            {ALL_PERMISSION_ACTIONS.map((action) => (
                              <td key={action} className="px-2.5 py-2.5 text-center">
                                <input
                                  type="checkbox"
                                  disabled={isSuper}
                                  checked={isSuper ? true : Boolean(form.permissions[mod]?.[action])}
                                  onChange={() => togglePerm(mod, action)}
                                  className="h-4 w-4 rounded border-[#D4CEE0] accent-[#714B67]"
                                />
                              </td>
                            ))}
                            <td className="px-3 py-2.5 text-center">
                              <button
                                type="button"
                                disabled={isSuper}
                                onClick={() => toggleModuleAll(mod)}
                                className="text-[11px] font-medium text-[#714B67] hover:underline disabled:opacity-40"
                              >
                                {allOn ? t(lang, 'إلغاء', 'Clear') : t(lang, 'تحديد', 'All')}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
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
                    : t(lang, 'إنشاء الدور', 'Create Role')}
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
        title={t(lang, 'حذف الدور', 'Delete Role')}
        message={
          deleteTarget
            ? t(
                lang,
                `هل أنت متأكد من حذف الدور "${deleteTarget.nameAr}"؟`,
                `Are you sure you want to delete role "${deleteTarget.nameEn}"?`,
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
