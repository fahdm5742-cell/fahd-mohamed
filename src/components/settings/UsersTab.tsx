import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Search, Trash2, UserPlus, UsersRound, X } from 'lucide-react';
import type {
  AppLanguage,
  BranchRecord,
  InvitationRecord,
  RoleRecord,
  UserRecord,
  UserStatus,
} from '../../shared/types.ts';
import { t } from '../../lib/i18n.ts';
import { ConfirmDialog } from '../ConfirmDialog.tsx';

interface UsersTabProps {
  lang: AppLanguage;
  users: UserRecord[];
  invitations: InvitationRecord[];
  roles: RoleRecord[];
  branches: BranchRecord[];
  canEdit: boolean;
  onUpdateUser: (
    id: number,
    data: {
      fullName?: string;
      jobTitle?: string;
      status?: UserStatus;
      roleId?: number | null;
      branchId?: number | null;
    },
  ) => Promise<void>;
  onCreateInvitation: (data: {
    email: string;
    fullName: string;
    jobTitle: string;
    roleId: number | null;
    branchId: number | null;
  }) => Promise<void>;
  onRevokeInvitation: (id: number) => Promise<void>;
}

export function UsersTab({
  lang,
  users,
  invitations,
  roles,
  branches,
  canEdit,
  onUpdateUser,
  onCreateInvitation,
  onRevokeInvitation,
}: UsersTabProps) {
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'users' | 'invitations'>('users');
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [userForm, setUserForm] = useState({
    fullName: '',
    jobTitle: '',
    status: 'active' as UserStatus,
    roleId: '' as string,
    branchId: '' as string,
  });
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    email: '',
    fullName: '',
    jobTitle: '',
    roleId: '' as string,
    branchId: '' as string,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<InvitationRecord | null>(null);
  const [revoking, setRevoking] = useState(false);

  const pendingInvitations = useMemo(
    () => invitations.filter((inv) => inv.status === 'pending'),
    [invitations],
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.jobTitle.toLowerCase().includes(q) ||
        (u.roleNameAr ?? '').toLowerCase().includes(q) ||
        (u.roleNameEn ?? '').toLowerCase().includes(q),
    );
  }, [users, search]);

  const filteredInvites = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return invitations;
    return invitations.filter(
      (inv) =>
        inv.email.toLowerCase().includes(q) ||
        inv.fullName.toLowerCase().includes(q) ||
        inv.jobTitle.toLowerCase().includes(q),
    );
  }, [invitations, search]);

  const openEditUser = (user: UserRecord) => {
    setEditingUser(user);
    setUserForm({
      fullName: user.fullName,
      jobTitle: user.jobTitle,
      status: user.status,
      roleId: user.roleId ? String(user.roleId) : '',
      branchId: user.branchId ? String(user.branchId) : '',
    });
    setFormError(null);
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    setFormError(null);
    try {
      await onUpdateUser(editingUser.id, {
        fullName: userForm.fullName.trim(),
        jobTitle: userForm.jobTitle.trim(),
        status: userForm.status,
        roleId: userForm.roleId ? Number(userForm.roleId) : null,
        branchId: userForm.branchId ? Number(userForm.branchId) : null,
      });
      setEditingUser(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t(lang, 'تعذر تحديث المستخدم.', 'Failed to update user.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteForm.email.trim()) {
      setFormError(t(lang, 'يرجى إدخال البريد الإلكتروني.', 'Please enter an email address.'));
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await onCreateInvitation({
        email: inviteForm.email.trim(),
        fullName: inviteForm.fullName.trim(),
        jobTitle: inviteForm.jobTitle.trim(),
        roleId: inviteForm.roleId ? Number(inviteForm.roleId) : null,
        branchId: inviteForm.branchId ? Number(inviteForm.branchId) : null,
      });
      setInviteOpen(false);
      setInviteForm({ email: '', fullName: '', jobTitle: '', roleId: '', branchId: '' });
      setViewMode('invitations');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t(lang, 'تعذر إضافة الدعوة.', 'Failed to create invitation.'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await onRevokeInvitation(revokeTarget.id);
      setRevokeTarget(null);
    } finally {
      setRevoking(false);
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
              placeholder={t(lang, 'ابحث بالاسم أو البريد أو الدور...', 'Search by name, email, or role...')}
              className="w-full rounded-lg border border-[#D4CEE0] bg-white py-2 ps-9 pe-3 text-sm text-[#1E1B2E] placeholder:text-[#8E87A3] focus:border-[#714B67] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-[#F3F1F6] p-1">
            <button
              type="button"
              onClick={() => setViewMode('users')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'users'
                  ? 'bg-white text-[#1E1B2E] shadow-sm'
                  : 'text-[#534D66] hover:text-[#1E1B2E]'
              }`}
            >
              {t(lang, `المستخدمون (${users.length})`, `Users (${users.length})`)}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('invitations')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'invitations'
                  ? 'bg-white text-[#1E1B2E] shadow-sm'
                  : 'text-[#534D66] hover:text-[#1E1B2E]'
              }`}
            >
              {t(
                lang,
                `الدعوات المسبقة (${pendingInvitations.length})`,
                `Pre-Authorized (${pendingInvitations.length})`,
              )}
            </button>
          </div>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setInviteOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#5C3B54] whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-4 w-4" />
            <span>{t(lang, 'تفويض مستخدم', 'Pre-Authorize User')}</span>
          </button>
        )}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
        {viewMode === 'users' ? (
          filteredUsers.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F1E9EF] text-[#714B67]">
                <UsersRound className="h-6 w-6" />
              </span>
              <p className="mt-3 text-sm font-medium text-[#1E1B2E]">
                {t(lang, 'لا يوجد مستخدمون مطابقون للبحث.', 'No matching users found.')}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-start">
                <thead>
                  <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                    <th className="px-4 py-3 text-start">{t(lang, 'المستخدم', 'User')}</th>
                    <th className="px-4 py-3 text-start">{t(lang, 'المسمى الوظيفي', 'Job Title')}</th>
                    <th className="px-4 py-3 text-start">{t(lang, 'الدور', 'Role')}</th>
                    <th className="px-4 py-3 text-start">{t(lang, 'الفرع', 'Branch')}</th>
                    <th className="px-4 py-3 text-start">{t(lang, 'الحالة', 'Status')}</th>
                    {canEdit && (
                      <th className="px-4 py-3 text-end">{t(lang, 'تعديل', 'Edit')}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E1EC] text-sm">
                  {filteredUsers.map((user) => (
                    <tr key={user.id} className="transition-colors hover:bg-[#FCFBFD]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1E1B2E]">{user.fullName || user.email}</p>
                        <p className="font-mono text-xs text-[#766F89]" dir="ltr">
                          {user.email}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[#534D66]">{user.jobTitle || '—'}</td>
                      <td className="px-4 py-3 font-medium text-[#5C3B54]">
                        {lang === 'ar'
                          ? user.roleNameAr || user.roleNameEn || '—'
                          : user.roleNameEn || user.roleNameAr || '—'}
                      </td>
                      <td className="px-4 py-3 text-[#534D66]">
                        {user.branchId
                          ? lang === 'ar'
                            ? user.branchNameAr || user.branchNameEn
                            : user.branchNameEn || user.branchNameAr
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            user.status === 'active'
                              ? 'text-[#16A34A]'
                              : user.status === 'inactive'
                                ? 'text-[#DC2626]'
                                : 'text-[#D97706]'
                          }
                        >
                          {user.status === 'active'
                            ? t(lang, 'نشط', 'Active')
                            : user.status === 'inactive'
                              ? t(lang, 'موقوف', 'Inactive')
                              : t(lang, 'معلق', 'Pending')}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-end whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditUser(user)}
                            className="rounded-md p-1.5 text-[#534D66] transition-colors hover:bg-[#F1E9EF] hover:text-[#714B67]"
                            title={t(lang, 'تعديل المستخدم', 'Edit user')}
                            aria-label={t(lang, 'تعديل المستخدم', 'Edit user')}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredInvites.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#1E1B2E]">
              {t(lang, 'لا توجد دعوات مسبقة حالياً', 'No pre-authorized invitations')}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#766F89]">
              {t(
                lang,
                'أضف البريد الإلكتروني للموظف وحدد دوره وفرعه مسبقاً. عند تسجيل دخوله بحساب Google سيُربط الحساب تلقائياً بتلك الصلاحيات.',
                'Add an employee email with a role and branch in advance. When they sign in with Google, their account automatically receives those assignments.',
              )}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-start">
              <thead>
                <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                  <th className="px-4 py-3 text-start">{t(lang, 'البريد الإلكتروني', 'Email')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'الاسم', 'Name')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'الدور المحدد', 'Assigned Role')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'الفرع', 'Branch')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'الحالة', 'Status')}</th>
                  {canEdit && (
                    <th className="px-4 py-3 text-end">{t(lang, 'إلغاء', 'Revoke')}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E1EC] text-sm">
                {filteredInvites.map((inv) => (
                  <tr key={inv.id} className="transition-colors hover:bg-[#FCFBFD]">
                    <td className="px-4 py-3 font-mono text-xs text-[#1E1B2E]" dir="ltr">
                      {inv.email}
                    </td>
                    <td className="px-4 py-3 text-[#534D66]">{inv.fullName || '—'}</td>
                    <td className="px-4 py-3 text-[#5C3B54]">
                      {lang === 'ar'
                        ? inv.roleNameAr || inv.roleNameEn || '—'
                        : inv.roleNameEn || inv.roleNameAr || '—'}
                    </td>
                    <td className="px-4 py-3 text-[#534D66]">
                      {inv.branchId
                        ? lang === 'ar'
                          ? inv.branchNameAr || inv.branchNameEn
                          : inv.branchNameEn || inv.branchNameAr
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          inv.status === 'pending'
                            ? 'text-[#D97706]'
                            : inv.status === 'accepted'
                              ? 'text-[#16A34A]'
                              : 'text-[#766F89]'
                        }
                      >
                        {inv.status === 'pending'
                          ? t(lang, 'بانتظار الدخول', 'Pending sign-in')
                          : inv.status === 'accepted'
                            ? t(lang, 'تم الربط', 'Accepted')
                            : t(lang, 'ملغاة', 'Revoked')}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        {inv.status === 'pending' ? (
                          <button
                            type="button"
                            onClick={() => setRevokeTarget(inv)}
                            className="rounded-md p-1.5 text-[#534D66] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                            title={t(lang, 'إلغاء الدعوة', 'Revoke invitation')}
                            aria-label={t(lang, 'إلغاء الدعوة', 'Revoke invitation')}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : (
                          <span className="text-xs text-[#8E87A3]">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setEditingUser(null)}
        >
          <form
            onSubmit={handleSaveUser}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-[#E5E1EC] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E1EC] px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-[#1E1B2E]">
                  {t(lang, 'تعديل صلاحيات المستخدم', 'Edit User Assignment')}
                </h3>
                <p className="font-mono text-xs text-[#766F89]" dir="ltr">
                  {editingUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !saving && setEditingUser(null)}
                className="rounded-lg p-1.5 text-[#766F89] hover:bg-[#F3F1F6]"
                aria-label={t(lang, 'إغلاق', 'Close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              {formError && (
                <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#B91C1C]">
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="edit-user-name" className={labelCls}>
                  {t(lang, 'الاسم الكامل', 'Full Name')}
                </label>
                <input
                  id="edit-user-name"
                  type="text"
                  required
                  value={userForm.fullName}
                  onChange={(e) => setUserForm((p) => ({ ...p, fullName: e.target.value }))}
                  className={inputCls}
                />
              </div>

              <div>
                <label htmlFor="edit-user-job" className={labelCls}>
                  {t(lang, 'المسمى الوظيفي', 'Job Title')}
                </label>
                <input
                  id="edit-user-job"
                  type="text"
                  value={userForm.jobTitle}
                  onChange={(e) => setUserForm((p) => ({ ...p, jobTitle: e.target.value }))}
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-user-role" className={labelCls}>
                    {t(lang, 'الدور', 'Role')}
                  </label>
                  <select
                    id="edit-user-role"
                    value={userForm.roleId}
                    onChange={(e) => setUserForm((p) => ({ ...p, roleId: e.target.value }))}
                    className={inputCls}
                  >
                    <option value="">{t(lang, '— بدون دور —', '— No role —')}</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {lang === 'ar' ? r.nameAr : r.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="edit-user-branch" className={labelCls}>
                    {t(lang, 'الفرع', 'Branch')}
                  </label>
                  <select
                    id="edit-user-branch"
                    value={userForm.branchId}
                    onChange={(e) => setUserForm((p) => ({ ...p, branchId: e.target.value }))}
                    className={inputCls}
                  >
                    <option value="">{t(lang, '— بدون فرع —', '— No branch —')}</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {lang === 'ar' ? b.nameAr : b.nameEn} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="edit-user-status" className={labelCls}>
                  {t(lang, 'حالة الحساب', 'Account Status')}
                </label>
                <select
                  id="edit-user-status"
                  value={userForm.status}
                  onChange={(e) =>
                    setUserForm((p) => ({ ...p, status: e.target.value as UserStatus }))
                  }
                  className={inputCls}
                >
                  <option value="active">{t(lang, 'نشط', 'Active')}</option>
                  <option value="inactive">{t(lang, 'موقوف', 'Inactive')}</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E1EC] bg-[#F8F7FA] px-6 py-3.5 rounded-b-xl">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditingUser(null)}
                className="rounded-lg border border-[#D4CEE0] bg-white px-4 py-2 text-sm font-medium text-[#1E1B2E] hover:bg-[#F3F1F6]"
              >
                {t(lang, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#714B67] px-5 py-2 text-sm font-medium text-white hover:bg-[#5C3B54] disabled:opacity-60"
              >
                {saving ? t(lang, 'جارٍ الحفظ...', 'Saving...') : t(lang, 'حفظ', 'Save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Invite / Pre-authorize Modal */}
      {inviteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setInviteOpen(false)}
        >
          <form
            onSubmit={handleCreateInvite}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-[#E5E1EC] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E1EC] px-6 py-4">
              <h3 className="text-base font-semibold text-[#1E1B2E]">
                {t(lang, 'تفويض مستخدم جديد مسبقاً', 'Pre-Authorize User')}
              </h3>
              <button
                type="button"
                onClick={() => !saving && setInviteOpen(false)}
                className="rounded-lg p-1.5 text-[#766F89] hover:bg-[#F3F1F6]"
                aria-label={t(lang, 'إغلاق', 'Close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              {formError && (
                <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#B91C1C]">
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="invite-email" className={labelCls}>
                  {t(lang, 'البريد الإلكتروني (حساب Google) *', 'Email Address (Google Account) *')}
                </label>
                <input
                  id="invite-email"
                  type="email"
                  dir="ltr"
                  required
                  value={inviteForm.email}
                  onChange={(e) => setInviteForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="employee@company.com"
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="invite-name" className={labelCls}>
                    {t(lang, 'الاسم الكامل', 'Full Name')}
                  </label>
                  <input
                    id="invite-name"
                    type="text"
                    value={inviteForm.fullName}
                    onChange={(e) => setInviteForm((p) => ({ ...p, fullName: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="invite-job" className={labelCls}>
                    {t(lang, 'المسمى الوظيفي', 'Job Title')}
                  </label>
                  <input
                    id="invite-job"
                    type="text"
                    value={inviteForm.jobTitle}
                    onChange={(e) => setInviteForm((p) => ({ ...p, jobTitle: e.target.value }))}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="invite-role" className={labelCls}>
                    {t(lang, 'الدور', 'Role')}
                  </label>
                  <select
                    id="invite-role"
                    value={inviteForm.roleId}
                    onChange={(e) => setInviteForm((p) => ({ ...p, roleId: e.target.value }))}
                    className={inputCls}
                  >
                    <option value="">{t(lang, '— اختر الدور —', '— Select role —')}</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {lang === 'ar' ? r.nameAr : r.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="invite-branch" className={labelCls}>
                    {t(lang, 'الفرع', 'Branch')}
                  </label>
                  <select
                    id="invite-branch"
                    value={inviteForm.branchId}
                    onChange={(e) => setInviteForm((p) => ({ ...p, branchId: e.target.value }))}
                    className={inputCls}
                  >
                    <option value="">{t(lang, '— اختر الفرع —', '— Select branch —')}</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {lang === 'ar' ? b.nameAr : b.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E1EC] bg-[#F8F7FA] px-6 py-3.5 rounded-b-xl">
              <button
                type="button"
                disabled={saving}
                onClick={() => setInviteOpen(false)}
                className="rounded-lg border border-[#D4CEE0] bg-white px-4 py-2 text-sm font-medium text-[#1E1B2E] hover:bg-[#F3F1F6]"
              >
                {t(lang, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#714B67] px-5 py-2 text-sm font-medium text-white hover:bg-[#5C3B54] disabled:opacity-60"
              >
                {saving ? t(lang, 'جارٍ الحفظ...', 'Saving...') : t(lang, 'حفظ التفويض', 'Save Pre-Authorization')}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        lang={lang}
        danger
        busy={revoking}
        title={t(lang, 'إلغاء الدعوة المسبقة', 'Revoke Pre-Authorization')}
        message={
          revokeTarget
            ? t(
                lang,
                `هل تريد إلغاء التفويض المسبق للبريد "${revokeTarget.email}"؟`,
                `Do you want to revoke pre-authorization for "${revokeTarget.email}"?`,
              )
            : ''
        }
        confirmLabel={t(lang, 'إلغاء التفويض', 'Revoke')}
        onConfirm={handleConfirmRevoke}
        onCancel={() => !revoking && setRevokeTarget(null)}
      />
    </div>
  );
}
