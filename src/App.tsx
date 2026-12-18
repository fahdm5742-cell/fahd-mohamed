import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import type {
  AppLanguage,
  BranchRecord,
  CompanySettingsRecord,
  CurrentSessionInfo,
  InvitationRecord,
  PermissionMap,
  RoleRecord,
  SettingsTab,
  SetupOverview,
  UserRecord,
  UserStatus,
  VendorRecord,
} from './shared/types.ts';
import {
  findAccountingItem,
  type AccountingNavItem,
  type AppId,
} from './lib/accountingNav.ts';
import { auth, logOut, signInWithGoogle } from './lib/firebase.ts';
import { api } from './lib/api.ts';
import { t } from './lib/i18n.ts';
import { TopNav } from './components/TopNav.tsx';
import { AccountingNavBar } from './components/AccountingNavBar.tsx';
import { AppLauncherModal } from './components/AppLauncherModal.tsx';
import { CommandSearchModal } from './components/CommandSearchModal.tsx';
import { AccountingDashboardView } from './components/AccountingDashboardView.tsx';
import { AccountingPlaceholderView } from './components/AccountingPlaceholderView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { VendorsWorkspace } from './components/vendors/VendorsWorkspace.tsx';
import { VendorTransactionsView } from './components/vendors/VendorTransactionsView.tsx';
import { VendorStatementsView } from './components/vendors/VendorStatementsView.tsx';
import { ChartOfAccountsView } from './components/accounting/ChartOfAccountsView.tsx';
import { JournalsView } from './components/accounting/JournalsView.tsx';
import { JournalEntriesView } from './components/accounting/JournalEntriesView.tsx';
import { GeneralLedgerView } from './components/accounting/GeneralLedgerView.tsx';
import { ReconciliationView } from './components/accounting/ReconciliationView.tsx';
import { VendorPaymentsView } from './components/accounting/VendorPaymentsView.tsx';
import { Toast, type ToastMessage } from './components/Toast.tsx';

function settingsTabToConfigItemId(tab: SettingsTab): string {
  switch (tab) {
    case 'company':
      return 'config_company';
    case 'branches':
      return 'config_branches';
    case 'users':
      return 'config_users';
    case 'roles':
      return 'config_roles';
  }
}

export default function App() {
  const [lang, setLang] = useState<AppLanguage>('ar');
  const [activeApp, setActiveApp] = useState<AppId>('accounting');
  const [activeAccountingItemId, setActiveAccountingItemId] = useState<string>('acc_dashboard');
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTab>('company');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const [authLoading, setAuthLoading] = useState(true);
  const [session, setSession] = useState<CurrentSessionInfo | null>(null);
  const [overview, setOverview] = useState<SetupOverview | null>(null);

  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [company, setCompany] = useState<CompanySettingsRecord | null>(null);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [vendors, setVendors] = useState<VendorRecord[]>([]);
  const [preselectedVendorId, setPreselectedVendorId] = useState<number | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), type, text });
  }, []);

  // Sync HTML lang and dir attributes whenever language changes
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = lang === 'ar' ? 'فهد ERP | المحاسبة' : 'Fahd ERP | Accounting';
  }, [lang]);

  // Global Ctrl+K / Cmd+K quick search shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadVendorsSummary = useCallback(async () => {
    try {
      const res = await api.listVendors({ status: 'all' });
      setVendors(res.vendors);
    } catch {
      // Restricted roles without vendor permissions should not block workspace loading.
      setVendors([]);
    }
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setDataLoading(true);
    setDataError(null);
    try {
      const [sessionRes, companyRes, branchesRes, rolesRes, usersRes] = await Promise.all([
        api.getSession(),
        api.getCompany(),
        api.listBranches(),
        api.listRoles(),
        api.listUsers(),
      ]);
      setSession(sessionRes.session);
      setOverview(sessionRes.overview);
      setCompany(companyRes.company);
      setBranches(branchesRes.branches);
      setRoles(rolesRes.roles);
      setUsers(usersRes.users);
      setInvitations(usersRes.invitations);
      await loadVendorsSummary();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t(lang, 'تعذر تحميل بيانات النظام.', 'Failed to load workspace data.');
      setDataError(message);
    } finally {
      setDataLoading(false);
    }
  }, [lang, loadVendorsSummary]);

  // Listen to real Firebase Authentication state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setSession(null);
        setOverview(null);
        setCompany(null);
        setBranches([]);
        setUsers([]);
        setInvitations([]);
        setRoles([]);
        setVendors([]);
        setPreselectedVendorId(null);
        setDataError(null);
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      try {
        await loadWorkspaceData();
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsubscribe();
  }, [loadWorkspaceData]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      showToast(
        'error',
        t(
          lang,
          'تعذر إتمام تسجيل الدخول. يرجى المحاولة مرة أخرى.',
          'Unable to complete sign-in. Please try again.',
        ),
      );
    }
  };

  const handleSignOut = async () => {
    try {
      await logOut();
      showToast('success', t(lang, 'تم تسجيل الخروج بنجاح.', 'Signed out successfully.'));
    } catch {
      showToast('error', t(lang, 'حدث خطأ أثناء تسجيل الخروج.', 'Error signing out.'));
    }
  };

  const handleSelectApp = (appId: AppId) => {
    setActiveApp(appId);
    setMobileMenuOpen(false);
    if (appId === 'accounting' && activeAccountingItemId.startsWith('config_')) {
      setActiveAccountingItemId('acc_dashboard');
    }
  };

  const handleSelectAccountingItem = (item: AccountingNavItem) => {
    setActiveApp('accounting');
    setActiveAccountingItemId(item.id);
    setPreselectedVendorId(null);
    if (item.settingsTab) {
      setActiveSettingsTab(item.settingsTab);
    }
    setMobileMenuOpen(false);
  };

  const handleOpenVendorTransactions = (vendorId?: number) => {
    setPreselectedVendorId(vendorId ?? null);
    setActiveApp('accounting');
    setActiveAccountingItemId('vendor_transactions');
    setMobileMenuOpen(false);
  };

  const handleOpenVendorStatement = (vendorId?: number) => {
    setPreselectedVendorId(vendorId ?? null);
    setActiveApp('accounting');
    setActiveAccountingItemId('vendor_statements');
    setMobileMenuOpen(false);
  };

  const handleSelectSettingsTabFromAccounting = (tab: SettingsTab) => {
    setActiveApp('accounting');
    setActiveSettingsTab(tab);
    setActiveAccountingItemId(settingsTabToConfigItemId(tab));
    setMobileMenuOpen(false);
  };

  const handleSelectSettingsTabStandalone = (tab: SettingsTab) => {
    setActiveApp('settings');
    setActiveSettingsTab(tab);
    setMobileMenuOpen(false);
  };

  // Mutation handlers backed by the single shared PostgreSQL database
  const handleSaveCompany = async (data: Omit<CompanySettingsRecord, 'id' | 'updatedAt'>) => {
    try {
      const res = await api.saveCompany(data);
      setCompany(res.company);
      setOverview(res.overview);
      showToast('success', t(lang, 'تم حفظ إعدادات الشركة بنجاح.', 'Company settings saved.'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر حفظ الإعدادات.', 'Failed to save settings.');
      showToast('error', msg);
      throw err;
    }
  };

  const handleCreateBranch = async (data: Omit<BranchRecord, 'id' | 'createdAt' | 'updatedAt'>) => {
    try {
      const res = await api.createBranch(data);
      const listRes = await api.listBranches();
      setBranches(listRes.branches);
      setOverview(res.overview);
      showToast('success', t(lang, 'تم إنشاء الفرع بنجاح.', 'Branch created successfully.'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر إنشاء الفرع.', 'Failed to create branch.');
      showToast('error', msg);
      throw err;
    }
  };

  const handleUpdateBranch = async (
    id: number,
    data: Partial<Omit<BranchRecord, 'id' | 'createdAt' | 'updatedAt'>>,
  ) => {
    try {
      const res = await api.updateBranch(id, data);
      const listRes = await api.listBranches();
      setBranches(listRes.branches);
      setOverview(res.overview);
      showToast('success', t(lang, 'تم تحديث بيانات الفرع.', 'Branch updated successfully.'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر تحديث الفرع.', 'Failed to update branch.');
      showToast('error', msg);
      throw err;
    }
  };

  const handleDeleteBranch = async (id: number) => {
    try {
      const res = await api.deleteBranch(id);
      setBranches((prev) => prev.filter((b) => b.id !== id));
      setOverview(res.overview);
      showToast('success', t(lang, 'تم حذف الفرع.', 'Branch deleted.'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر حذف الفرع.', 'Failed to delete branch.');
      showToast('error', msg);
    }
  };

  const handleUpdateUser = async (
    id: number,
    data: {
      fullName?: string;
      jobTitle?: string;
      status?: UserStatus;
      roleId?: number | null;
      branchId?: number | null;
    },
  ) => {
    try {
      const res = await api.updateUser(id, data);
      setUsers((prev) => prev.map((u) => (u.id === id ? res.user : u)));
      const rolesRes = await api.listRoles();
      setRoles(rolesRes.roles);
      if (session?.user.id === id) {
        const sessionRes = await api.getSession();
        setSession(sessionRes.session);
        setOverview(sessionRes.overview);
      }
      showToast('success', t(lang, 'تم تحديث بيانات المستخدم.', 'User updated successfully.'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر تحديث المستخدم.', 'Failed to update user.');
      showToast('error', msg);
      throw err;
    }
  };

  const handleCreateInvitation = async (data: {
    email: string;
    fullName: string;
    jobTitle: string;
    roleId: number | null;
    branchId: number | null;
  }) => {
    try {
      const res = await api.createInvitation(data);
      const usersRes = await api.listUsers();
      setInvitations(usersRes.invitations);
      setOverview(res.overview);
      showToast('success', t(lang, 'تم حفظ التفويض المسبق بنجاح.', 'Pre-authorization saved.'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر حفظ التفويض.', 'Failed to save invitation.');
      showToast('error', msg);
      throw err;
    }
  };

  const handleRevokeInvitation = async (id: number) => {
    try {
      const res = await api.revokeInvitation(id);
      const usersRes = await api.listUsers();
      setInvitations(usersRes.invitations);
      setOverview(res.overview);
      showToast('success', t(lang, 'تم إلغاء التفويض المسبق.', 'Pre-authorization revoked.'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر إلغاء التفويض.', 'Failed to revoke invitation.');
      showToast('error', msg);
    }
  };

  const handleCreateRole = async (data: {
    code: string;
    nameAr: string;
    nameEn: string;
    descriptionAr: string;
    descriptionEn: string;
    permissions: PermissionMap;
  }) => {
    try {
      const res = await api.createRole(data);
      setRoles((prev) => [...prev, res.role]);
      setOverview(res.overview);
      showToast('success', t(lang, 'تم إنشاء الدور بنجاح.', 'Role created successfully.'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر إنشاء الدور.', 'Failed to create role.');
      showToast('error', msg);
      throw err;
    }
  };

  const handleUpdateRole = async (
    id: number,
    data: {
      nameAr?: string;
      nameEn?: string;
      descriptionAr?: string;
      descriptionEn?: string;
      permissions?: PermissionMap;
    },
  ) => {
    try {
      const res = await api.updateRole(id, data);
      setRoles((prev) => prev.map((r) => (r.id === id ? res.role : r)));
      if (session?.user.roleId === id) {
        const sessionRes = await api.getSession();
        setSession(sessionRes.session);
      }
      showToast('success', t(lang, 'تم تحديث صلاحيات الدور.', 'Role updated successfully.'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر تحديث الدور.', 'Failed to update role.');
      showToast('error', msg);
      throw err;
    }
  };

  const handleDeleteRole = async (id: number) => {
    try {
      const res = await api.deleteRole(id);
      setRoles((prev) => prev.filter((r) => r.id !== id));
      setOverview(res.overview);
      showToast('success', t(lang, 'تم حذف الدور.', 'Role deleted.'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(lang, 'تعذر حذف الدور.', 'Failed to delete role.');
      showToast('error', msg);
    }
  };

  const currentAccountingItem = findAccountingItem(activeAccountingItemId);

  return (
    <div className="min-h-screen bg-[#F8F7FA] text-[#1E1B2E]">
      <TopNav
        lang={lang}
        activeApp={activeApp}
        session={session}
        authLoading={authLoading}
        onToggleLanguage={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
        onOpenLauncher={() => setLauncherOpen(true)}
        onOpenSearch={() => setSearchOpen(true)}
        onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
        onNavigateHome={() => {
          setActiveApp('accounting');
          setActiveAccountingItemId('acc_dashboard');
        }}
        onOpenSettings={() => handleSelectSettingsTabStandalone('company')}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      <AccountingNavBar
        lang={lang}
        activeApp={activeApp}
        activeAccountingItemId={activeAccountingItemId}
        activeSettingsTab={activeSettingsTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectAccountingItem={handleSelectAccountingItem}
        onSelectSettingsTab={handleSelectSettingsTabStandalone}
      />

      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:py-7">
        {activeApp === 'settings' ? (
          <SettingsView
            lang={lang}
            activeTab={activeSettingsTab}
            breadcrumbRoot="settings"
            session={session}
            authLoading={authLoading}
            dataLoading={dataLoading}
            dataError={dataError}
            company={company}
            branches={branches}
            users={users}
            invitations={invitations}
            roles={roles}
            onChangeTab={handleSelectSettingsTabStandalone}
            onBreadcrumbRootClick={() => handleSelectSettingsTabStandalone('company')}
            onSignIn={handleSignIn}
            onRetryLoad={loadWorkspaceData}
            onSaveCompany={handleSaveCompany}
            onCreateBranch={handleCreateBranch}
            onUpdateBranch={handleUpdateBranch}
            onDeleteBranch={handleDeleteBranch}
            onUpdateUser={handleUpdateUser}
            onCreateInvitation={handleCreateInvitation}
            onRevokeInvitation={handleRevokeInvitation}
            onCreateRole={handleCreateRole}
            onUpdateRole={handleUpdateRole}
            onDeleteRole={handleDeleteRole}
          />
        ) : currentAccountingItem.id === 'acc_dashboard' ? (
          <AccountingDashboardView
            lang={lang}
            session={session}
            overview={overview}
            onSelectAccountingItem={handleSelectAccountingItem}
            onSelectSettingsTab={handleSelectSettingsTabFromAccounting}
            onSignIn={handleSignIn}
          />
        ) : currentAccountingItem.settingsTab ? (
          <SettingsView
            lang={lang}
            activeTab={currentAccountingItem.settingsTab}
            breadcrumbRoot="accounting"
            session={session}
            authLoading={authLoading}
            dataLoading={dataLoading}
            dataError={dataError}
            company={company}
            branches={branches}
            users={users}
            invitations={invitations}
            roles={roles}
            onChangeTab={handleSelectSettingsTabFromAccounting}
            onBreadcrumbRootClick={() => setActiveAccountingItemId('acc_dashboard')}
            onSignIn={handleSignIn}
            onRetryLoad={loadWorkspaceData}
            onSaveCompany={handleSaveCompany}
            onCreateBranch={handleCreateBranch}
            onUpdateBranch={handleUpdateBranch}
            onDeleteBranch={handleDeleteBranch}
            onUpdateUser={handleUpdateUser}
            onCreateInvitation={handleCreateInvitation}
            onRevokeInvitation={handleRevokeInvitation}
            onCreateRole={handleCreateRole}
            onUpdateRole={handleUpdateRole}
            onDeleteRole={handleDeleteRole}
          />
        ) : currentAccountingItem.id === 'all_vendors' ||
          currentAccountingItem.id === 'local_vendors' ||
          currentAccountingItem.id === 'external_vendors' ? (
          <VendorsWorkspace
            key={currentAccountingItem.id}
            lang={lang}
            fixedType={
              currentAccountingItem.id === 'local_vendors'
                ? 'local'
                : currentAccountingItem.id === 'external_vendors'
                  ? 'external'
                  : 'all'
            }
            session={session}
            authLoading={authLoading}
            branches={branches}
            defaultCurrency={company?.baseCurrency ?? 'USD'}
            onSignIn={handleSignIn}
            onGoDashboard={() => setActiveAccountingItemId('acc_dashboard')}
            onOpenTransactions={handleOpenVendorTransactions}
            onOpenStatement={handleOpenVendorStatement}
            onVendorsChanged={loadVendorsSummary}
            onToast={showToast}
          />
        ) : currentAccountingItem.id === 'vendor_transactions' ? (
          <VendorTransactionsView
            key={preselectedVendorId ?? 'all'}
            lang={lang}
            session={session}
            authLoading={authLoading}
            vendors={vendors}
            branches={branches}
            defaultCurrency={company?.baseCurrency ?? 'SAR'}
            initialVendorId={preselectedVendorId}
            onSignIn={handleSignIn}
            onGoDashboard={() => setActiveAccountingItemId('acc_dashboard')}
            onGoVendors={() => {
              setPreselectedVendorId(null);
              setActiveAccountingItemId('all_vendors');
            }}
            onOpenReconciliation={() => setActiveAccountingItemId('accounting_reconciliation')}
            onToast={showToast}
          />
        ) : currentAccountingItem.id === 'vendor_statements' ? (
          <VendorStatementsView
            key={preselectedVendorId ?? 'all'}
            lang={lang}
            session={session}
            authLoading={authLoading}
            vendors={vendors}
            branches={branches}
            initialVendorId={preselectedVendorId}
            onSignIn={handleSignIn}
            onGoDashboard={() => setActiveAccountingItemId('acc_dashboard')}
            onGoVendors={() => {
              setPreselectedVendorId(null);
              setActiveAccountingItemId('all_vendors');
            }}
          />
        ) : currentAccountingItem.id === 'vendor_payments' ? (
          <VendorPaymentsView
            lang={lang}
            session={session}
            authLoading={authLoading}
            vendors={vendors}
            branches={branches}
            baseCurrency={company?.baseCurrency ?? 'SAR'}
            onSignIn={handleSignIn}
            onGoDashboard={() => setActiveAccountingItemId('acc_dashboard')}
            onOpenReconciliation={() => setActiveAccountingItemId('payment_reconciliation')}
            onToast={showToast}
          />
        ) : currentAccountingItem.id === 'chart_of_accounts' ? (
          <ChartOfAccountsView
            lang={lang}
            session={session}
            authLoading={authLoading}
            onSignIn={handleSignIn}
            onGoDashboard={() => setActiveAccountingItemId('acc_dashboard')}
            onToast={showToast}
          />
        ) : currentAccountingItem.id === 'journals' ? (
          <JournalsView
            lang={lang}
            session={session}
            authLoading={authLoading}
            branches={branches}
            onSignIn={handleSignIn}
            onGoDashboard={() => setActiveAccountingItemId('acc_dashboard')}
            onToast={showToast}
          />
        ) : currentAccountingItem.id === 'journal_entries' ? (
          <JournalEntriesView
            lang={lang}
            session={session}
            authLoading={authLoading}
            vendors={vendors}
            branches={branches}
            baseCurrency={company?.baseCurrency ?? 'SAR'}
            onSignIn={handleSignIn}
            onGoDashboard={() => setActiveAccountingItemId('acc_dashboard')}
            onToast={showToast}
          />
        ) : currentAccountingItem.id === 'general_ledger' ? (
          <GeneralLedgerView
            lang={lang}
            session={session}
            authLoading={authLoading}
            vendors={vendors}
            branches={branches}
            onSignIn={handleSignIn}
            onGoDashboard={() => setActiveAccountingItemId('acc_dashboard')}
          />
        ) : currentAccountingItem.id === 'accounting_reconciliation' ||
          currentAccountingItem.id === 'payment_reconciliation' ? (
          <ReconciliationView
            lang={lang}
            session={session}
            authLoading={authLoading}
            vendors={vendors}
            branches={branches}
            baseCurrency={company?.baseCurrency ?? 'SAR'}
            sectionLabelAr={
              currentAccountingItem.id === 'payment_reconciliation' ? 'المدفوعات' : 'الحسابات'
            }
            sectionLabelEn={
              currentAccountingItem.id === 'payment_reconciliation' ? 'Payments' : 'Accounts'
            }
            onSignIn={handleSignIn}
            onGoDashboard={() => setActiveAccountingItemId('acc_dashboard')}
            onToast={showToast}
          />
        ) : (
          <AccountingPlaceholderView
            lang={lang}
            item={currentAccountingItem}
            onGoDashboard={() => setActiveAccountingItemId('acc_dashboard')}
            onSelectSettingsTab={handleSelectSettingsTabFromAccounting}
          />
        )}
      </main>

      <AppLauncherModal
        open={launcherOpen}
        lang={lang}
        activeApp={activeApp}
        onSelectApp={handleSelectApp}
        onClose={() => setLauncherOpen(false)}
      />

      <CommandSearchModal
        open={searchOpen}
        lang={lang}
        branches={branches}
        users={users}
        onClose={() => setSearchOpen(false)}
        onSelectAccountingItem={handleSelectAccountingItem}
        onSelectSettingsTab={handleSelectSettingsTabFromAccounting}
      />

      <Toast toast={toast} lang={lang} onDismiss={() => setToast(null)} />
    </div>
  );
}
