import { AlertCircle, LogIn, RefreshCw, Shield } from 'lucide-react';
import type {
  AppLanguage,
  BranchRecord,
  CompanySettingsRecord,
  CurrentSessionInfo,
  InvitationRecord,
  PermissionMap,
  RoleRecord,
  SettingsTab,
  UserRecord,
  UserStatus,
} from '../shared/types.ts';
import { SETTINGS_TABS, t } from '../lib/i18n.ts';
import { CompanySettingsTab } from './settings/CompanySettingsTab.tsx';
import { BranchesTab } from './settings/BranchesTab.tsx';
import { UsersTab } from './settings/UsersTab.tsx';
import { RolesTab } from './settings/RolesTab.tsx';

interface SettingsViewProps {
  lang: AppLanguage;
  activeTab: SettingsTab;
  breadcrumbRoot: 'accounting' | 'settings';
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  dataLoading: boolean;
  dataError: string | null;
  company: CompanySettingsRecord | null;
  branches: BranchRecord[];
  users: UserRecord[];
  invitations: InvitationRecord[];
  roles: RoleRecord[];
  onChangeTab: (tab: SettingsTab) => void;
  onBreadcrumbRootClick: () => void;
  onSignIn: () => void;
  onRetryLoad: () => void;
  onSaveCompany: (data: Omit<CompanySettingsRecord, 'id' | 'updatedAt'>) => Promise<void>;
  onCreateBranch: (data: Omit<BranchRecord, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateBranch: (
    id: number,
    data: Partial<Omit<BranchRecord, 'id' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  onDeleteBranch: (id: number) => Promise<void>;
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
  onCreateRole: (data: {
    code: string;
    nameAr: string;
    nameEn: string;
    descriptionAr: string;
    descriptionEn: string;
    permissions: PermissionMap;
  }) => Promise<void>;
  onUpdateRole: (
    id: number,
    data: {
      nameAr?: string;
      nameEn?: string;
      descriptionAr?: string;
      descriptionEn?: string;
      permissions?: PermissionMap;
    },
  ) => Promise<void>;
  onDeleteRole: (id: number) => Promise<void>;
}

export function SettingsView({
  lang,
  activeTab,
  breadcrumbRoot,
  session,
  authLoading,
  dataLoading,
  dataError,
  company,
  branches,
  users,
  invitations,
  roles,
  onChangeTab,
  onBreadcrumbRootClick,
  onSignIn,
  onRetryLoad,
  onSaveCompany,
  onCreateBranch,
  onUpdateBranch,
  onDeleteBranch,
  onUpdateUser,
  onCreateInvitation,
  onRevokeInvitation,
  onCreateRole,
  onUpdateRole,
  onDeleteRole,
}: SettingsViewProps) {
  const canEdit = Boolean(session?.canManageSettings);
  const currentTabMeta = SETTINGS_TABS.find((tab) => tab.id === activeTab) ?? SETTINGS_TABS[0]!;

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Section Header */}
      <div className="border-b border-[#E5E1EC] pb-4">
        <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[#766F89]" aria-label={t(lang, 'مسار التنقل', 'Breadcrumb')}>
          <button
            type="button"
            onClick={onBreadcrumbRootClick}
            className="hover:text-[#714B67] transition-colors"
          >
            {breadcrumbRoot === 'accounting'
              ? t(lang, 'المحاسبة', 'Accounting')
              : t(lang, 'الإعدادات', 'Settings')}
          </button>
          {breadcrumbRoot === 'accounting' && (
            <>
              <span aria-hidden="true">/</span>
              <span>{t(lang, 'الإعدادات', 'Configuration')}</span>
            </>
          )}
          <span aria-hidden="true">/</span>
          <span className="font-medium text-[#714B67]">
            {lang === 'ar' ? currentTabMeta.labelAr : currentTabMeta.labelEn}
          </span>
        </nav>

        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#1E1B2E]">
          {lang === 'ar' ? currentTabMeta.labelAr : currentTabMeta.labelEn}
        </h1>
        <p className="mt-1 text-sm text-[#534D66]">
          {t(
            lang,
            'بيانات مشتركة وموحدة على مستوى النظام وتطبيق المحاسبة بالكامل.',
            'Shared configuration across the entire Fahd ERP system and Accounting application.',
          )}
        </p>

        {/* Quick tabs visible on mobile (desktop uses top dropdown/ribbon) */}
        <nav
          className="mt-4 -mb-4 flex items-center gap-5 overflow-x-auto md:hidden"
          aria-label={t(lang, 'أقسام الإعدادات', 'Settings sections')}
        >
          {SETTINGS_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`border-b-2 pb-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-[#714B67] text-[#714B67]'
                    : 'border-transparent text-[#534D66]'
                }`}
              >
                {lang === 'ar' ? tab.labelAr : tab.labelEn}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Auth / Loading / Error States */}
      {authLoading ? (
        <div className="space-y-3">
          <div className="h-12 w-full animate-pulse rounded-xl border border-[#E5E1EC] bg-white" />
          <div className="h-56 w-full animate-pulse rounded-xl border border-[#E5E1EC] bg-white" />
        </div>
      ) : !session ? (
        <div className="rounded-xl border border-[#E5E1EC] bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F1E9EF] text-[#714B67]">
            <Shield className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-base font-semibold text-[#1E1B2E]">
            {t(lang, 'تسجيل الدخول مطلوب', 'Sign In Required')}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#534D66]">
            {t(
              lang,
              'لحماية بيانات الشركة والفروع والصلاحيات، يرجى تسجيل الدخول بحساب Google الموثق للوصول إلى الإعدادات المحفوظة.',
              'To protect company records, branches, and permissions, please sign in with your verified Google account to view and manage saved settings.',
            )}
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#714B67] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#5C3B54]"
          >
            <LogIn className="h-4 w-4" />
            <span>{t(lang, 'تسجيل الدخول باستخدام Google', 'Sign In with Google')}</span>
          </button>
        </div>
      ) : dataError ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
            <div>
              <h3 className="text-sm font-semibold text-[#991B1B]">
                {t(lang, 'تعذر تحميل البيانات', 'Unable to Load Records')}
              </h3>
              <p className="mt-0.5 text-xs text-[#B91C1C]">{dataError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetryLoad}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-3.5 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEE2E2] whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t(lang, 'إعادة المحاولة', 'Retry')}</span>
          </button>
        </div>
      ) : dataLoading ? (
        <div className="space-y-4">
          <div className="h-14 w-full animate-pulse rounded-xl border border-[#E5E1EC] bg-white" />
          <div className="h-64 w-full animate-pulse rounded-xl border border-[#E5E1EC] bg-white" />
        </div>
      ) : (
        <>
          {activeTab === 'company' && (
            <CompanySettingsTab
              lang={lang}
              company={company}
              canEdit={canEdit}
              onSave={onSaveCompany}
            />
          )}
          {activeTab === 'branches' && (
            <BranchesTab
              lang={lang}
              branches={branches}
              canEdit={canEdit}
              onCreate={onCreateBranch}
              onUpdate={onUpdateBranch}
              onDelete={onDeleteBranch}
            />
          )}
          {activeTab === 'users' && (
            <UsersTab
              lang={lang}
              users={users}
              invitations={invitations}
              roles={roles}
              branches={branches}
              canEdit={canEdit}
              onUpdateUser={onUpdateUser}
              onCreateInvitation={onCreateInvitation}
              onRevokeInvitation={onRevokeInvitation}
            />
          )}
          {activeTab === 'roles' && (
            <RolesTab
              lang={lang}
              roles={roles}
              canEdit={canEdit}
              onCreate={onCreateRole}
              onUpdate={onUpdateRole}
              onDelete={onDeleteRole}
            />
          )}
        </>
      )}
    </div>
  );
}
