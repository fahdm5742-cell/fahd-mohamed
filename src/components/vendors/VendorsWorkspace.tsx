import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  Building2,
  Eye,
  Filter,
  Layers,
  LayoutGrid,
  LayoutList,
  LogIn,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
} from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type AppLanguage,
  type BranchRecord,
  type CurrentSessionInfo,
  type VendorAuditEntry,
  type VendorRecord,
  type VendorType,
} from '../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { ConfirmDialog } from '../ConfirmDialog.tsx';
import { VendorFormModal, type VendorFormPayload } from './VendorFormModal.tsx';
import { VendorDetailsView } from './VendorDetailsView.tsx';

interface VendorsWorkspaceProps {
  lang: AppLanguage;
  fixedType: 'all' | VendorType;
  session: CurrentSessionInfo | null;
  authLoading: boolean;
  branches: BranchRecord[];
  defaultCurrency: string;
  onSignIn: () => void;
  onGoDashboard: () => void;
  onOpenTransactions: (vendorId?: number) => void;
  onOpenStatement: (vendorId?: number) => void;
  onVendorsChanged: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

type GroupByOption = 'none' | 'type' | 'country' | 'currency' | 'branch';

function checkVendorPerm(
  session: CurrentSessionInfo | null,
  vendorType: VendorType | 'all',
  action: 'view' | 'create' | 'edit',
): boolean {
  if (!session || session.user.status !== 'active') return false;
  if (session.isSuperAdmin) return true;
  if (vendorType === 'local') return Boolean(session.permissions.vendors?.[action]);
  if (vendorType === 'external') {
    return (
      Boolean(session.permissions.external_suppliers?.[action]) ||
      Boolean(session.permissions.vendors?.[action])
    );
  }
  return (
    Boolean(session.permissions.vendors?.[action]) ||
    Boolean(session.permissions.external_suppliers?.[action])
  );
}

export function VendorsWorkspace({
  lang,
  fixedType,
  session,
  authLoading,
  branches,
  defaultCurrency,
  onSignIn,
  onGoDashboard,
  onOpenTransactions,
  onOpenStatement,
  onVendorsChanged,
  onToast,
}: VendorsWorkspaceProps) {
  const [vendors, setVendors] = useState<VendorRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('active');
  const [typeFilter, setTypeFilter] = useState<'all' | VendorType>('all');
  const [currencyFilter, setCurrencyFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [groupBy, setGroupBy] = useState<GroupByOption>('none');
  const [viewMode, setViewMode] = useState<'list' | 'cards'>('list');

  const [formOpen, setFormOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<VendorRecord | null>(null);

  const [selectedVendorId, setSelectedVendorId] = useState<number | null>(null);
  const [selectedVendorDetail, setSelectedVendorDetail] = useState<VendorRecord | null>(null);
  const [selectedVendorAudit, setSelectedVendorAudit] = useState<VendorAuditEntry[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<VendorRecord | null>(null);
  const [archiving, setArchiving] = useState(false);

  const canView = checkVendorPerm(session, fixedType, 'view');
  const canCreate = checkVendorPerm(session, fixedType, 'create');

  const loadVendors = useCallback(async () => {
    if (!session || !canView) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.listVendors({
        type: fixedType === 'all' ? 'all' : fixedType,
        status: 'all',
      });
      setVendors(res.vendors);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر تحميل قائمة الموردين.', 'Failed to load vendors.'),
      );
    } finally {
      setLoading(false);
    }
  }, [session, canView, fixedType, lang]);

  useEffect(() => {
    setSelectedVendorId(null);
    setSelectedVendorDetail(null);
    setSelectedVendorAudit([]);
    loadVendors();
  }, [fixedType, loadVendors]);

  const loadVendorDetail = useCallback(
    async (vendorId: number) => {
      setSelectedVendorId(vendorId);
      setDetailLoading(true);
      try {
        const res = await api.getVendor(vendorId);
        setSelectedVendorDetail(res.vendor);
        setSelectedVendorAudit(res.audit);
      } catch (err) {
        onToast(
          'error',
          err instanceof Error
            ? err.message
            : t(lang, 'تعذر تحميل تفاصيل المورد.', 'Failed to load vendor details.'),
        );
        setSelectedVendorId(null);
      } finally {
        setDetailLoading(false);
      }
    },
    [lang, onToast],
  );

  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vendors.filter((v) => {
      if (fixedType === 'all' && typeFilter !== 'all' && v.vendorType !== typeFilter) return false;
      if (statusFilter === 'active' && !v.isActive) return false;
      if (statusFilter === 'archived' && v.isActive) return false;
      if (currencyFilter && v.currency !== currencyFilter) return false;
      if (branchFilter && String(v.branchId ?? '') !== branchFilter) return false;
      if (!q) return true;
      return (
        v.code.toLowerCase().includes(q) ||
        v.name.toLowerCase().includes(q) ||
        v.country.toLowerCase().includes(q) ||
        v.contactPerson.toLowerCase().includes(q) ||
        v.taxNumber.toLowerCase().includes(q) ||
        v.email.toLowerCase().includes(q) ||
        v.phone.toLowerCase().includes(q)
      );
    });
  }, [vendors, fixedType, typeFilter, statusFilter, currencyFilter, branchFilter, search]);

  const groupedVendors = useMemo<Array<[string, VendorRecord[]]>>(() => {
    if (groupBy === 'none') return [['', filteredVendors]];
    const map = new Map<string, VendorRecord[]>();
    for (const v of filteredVendors) {
      let key = '';
      switch (groupBy) {
        case 'type':
          key =
            v.vendorType === 'external'
              ? t(lang, 'موردون خارجيون', 'External Vendors')
              : t(lang, 'موردون محليون', 'Local Vendors');
          break;
        case 'country':
          key = v.country || t(lang, 'غير محدد', 'Unspecified');
          break;
        case 'currency':
          key = v.currency;
          break;
        case 'branch':
          key = v.branchId
            ? lang === 'ar'
              ? v.branchNameAr || v.branchNameEn || ''
              : v.branchNameEn || v.branchNameAr || ''
            : t(lang, 'عام / غير مخصص لفرع', 'All / Unassigned');
          break;
      }
      const list = map.get(key) ?? [];
      list.push(v);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [filteredVendors, groupBy, lang]);

  const handleSaveVendor = async (payload: VendorFormPayload, editingId: number | null) => {
    if (editingId) {
      const res = await api.updateVendor(editingId, payload);
      setVendors((prev) => prev.map((v) => (v.id === editingId ? res.vendor : v)));
      if (selectedVendorId === editingId) {
        await loadVendorDetail(editingId);
      }
      onToast('success', t(lang, 'تم تحديث بيانات المورد بنجاح.', 'Vendor updated successfully.'));
    } else {
      await api.createVendor(payload);
      await loadVendors();
      onToast('success', t(lang, 'تمت إضافة المورد بنجاح.', 'Vendor created successfully.'));
    }
    onVendorsChanged();
  };

  const handleConfirmArchiveToggle = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      const nextActive = !archiveTarget.isActive;
      const res = await api.setVendorArchiveState(archiveTarget.id, nextActive);
      setVendors((prev) => prev.map((v) => (v.id === archiveTarget.id ? res.vendor : v)));
      if (selectedVendorId === archiveTarget.id) {
        await loadVendorDetail(archiveTarget.id);
      }
      onVendorsChanged();
      onToast(
        'success',
        nextActive
          ? t(lang, 'تمت استعادة المورد بنجاح.', 'Vendor restored.')
          : t(lang, 'تمت أرشفة المورد بنجاح.', 'Vendor archived.'),
      );
      setArchiveTarget(null);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر تحديث حالة المورد.', 'Failed to update vendor status.'),
      );
    } finally {
      setArchiving(false);
    }
  };

  const pageTitle =
    fixedType === 'local'
      ? t(lang, 'الموردون المحليون', 'Local Vendors')
      : fixedType === 'external'
        ? t(lang, 'الموردون الخارجيون', 'External Vendors')
        : t(lang, 'جميع الموردين', 'All Vendors');

  const pageDesc =
    fixedType === 'local'
      ? t(lang, 'إدارة بيانات الموردين المحليين وشروط الدفع والبيانات الضريبية.', 'Manage local vendor master records, payment terms, and tax details.')
      : fixedType === 'external'
        ? t(lang, 'إدارة بيانات الموردين الدوليين والعملات الأجنبية وبيانات التحويل البنكي.', 'Manage international vendors, foreign currencies, and SWIFT banking details.')
        : t(lang, 'سجل موحد للموردين المحليين والخارجيين ضمن تطبيق المحاسبة.', 'Unified vendor register covering both local and external suppliers.');

  if (authLoading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-xl border border-[#E5E1EC] bg-white" />
        <div className="h-64 animate-pulse rounded-xl border border-[#E5E1EC] bg-white" />
      </div>
    );
  }

  if (!session) {
    return (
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
            'لحماية سجلات الموردين وصلاحيات الفروع، يرجى تسجيل الدخول بحساب Google الموثق.',
            'Sign in with your verified Google account to access and manage vendor master records with branch permissions.',
          )}
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#714B67] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#5C3B54]"
        >
          <LogIn className="h-4 w-4" />
          <span>{t(lang, 'تسجيل الدخول باستخدام Google', 'Sign In with Google')}</span>
        </button>
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="rounded-xl border border-[#E5E1EC] bg-white px-6 py-12 text-center">
        <h2 className="text-base font-semibold text-[#1E1B2E]">
          {t(lang, 'صلاحية الوصول غير متوفرة', 'Access Restricted')}
        </h2>
        <p className="mt-1.5 text-sm text-[#534D66]">
          {t(
            lang,
            'لا يملك دورك الحالي صلاحية عرض هذا النوع من الموردين.',
            'Your current role does not have permission to view this vendor category.',
          )}
        </p>
      </div>
    );
  }

  if (selectedVendorId !== null && selectedVendorDetail) {
    const canEditSelected = checkVendorPerm(session, selectedVendorDetail.vendorType, 'edit');
    return (
      <>
        <VendorDetailsView
          lang={lang}
          vendor={selectedVendorDetail}
          audit={selectedVendorAudit}
          loading={detailLoading}
          canEdit={canEditSelected}
          onBack={() => {
            setSelectedVendorId(null);
            setSelectedVendorDetail(null);
          }}
          onEdit={() => {
            setEditingVendor(selectedVendorDetail);
            setFormOpen(true);
          }}
          onToggleArchive={() => setArchiveTarget(selectedVendorDetail)}
          onOpenTransactions={(id) => onOpenTransactions(id)}
          onOpenStatement={(id) => onOpenStatement(id)}
        />

        <VendorFormModal
          open={formOpen}
          lang={lang}
          session={session}
          branches={branches}
          defaultType={selectedVendorDetail.vendorType}
          defaultCurrency={defaultCurrency}
          editingVendor={editingVendor}
          onSave={handleSaveVendor}
          onClose={() => setFormOpen(false)}
        />

        <ConfirmDialog
          open={Boolean(archiveTarget)}
          lang={lang}
          busy={archiving}
          title={
            archiveTarget?.isActive
              ? t(lang, 'أرشفة المورد', 'Archive Vendor')
              : t(lang, 'استعادة المورد', 'Restore Vendor')
          }
          message={
            archiveTarget?.isActive
              ? t(
                  lang,
                  `سيتم أرشفة المورد "${archiveTarget.name}" (${archiveTarget.code}) مع الاحتفاظ بكامل سجل التدقيق دون حذف.`,
                  `Vendor "${archiveTarget.name}" (${archiveTarget.code}) will be archived while preserving all history.`,
                )
              : t(
                  lang,
                  `سيتم إعادة تفعيل المورد "${archiveTarget?.name ?? ''}" ليظهر ضمن الموردين النشطين.`,
                  `Vendor "${archiveTarget?.name ?? ''}" will be restored as an active vendor.`,
                )
          }
          confirmLabel={
            archiveTarget?.isActive ? t(lang, 'أرشفة', 'Archive') : t(lang, 'استعادة', 'Restore')
          }
          onConfirm={handleConfirmArchiveToggle}
          onCancel={() => !archiving && setArchiveTarget(null)}
        />
      </>
    );
  }

  return (
    <div className="space-y-5">
      {/* Control Panel */}
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[#766F89]" aria-label={t(lang, 'مسار التنقل', 'Breadcrumb')}>
              <button type="button" onClick={onGoDashboard} className="hover:text-[#714B67]">
                {t(lang, 'المحاسبة', 'Accounting')}
              </button>
              <span aria-hidden="true">/</span>
              <span>{t(lang, 'الموردون', 'Vendors')}</span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-[#714B67]">{pageTitle}</span>
            </nav>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#1E1B2E]">
              {pageTitle}
            </h1>
            <p className="mt-1 text-xs text-[#534D66]">{pageDesc}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 rounded-lg bg-[#F3F1F6] p-1">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                  viewMode === 'list' ? 'bg-white text-[#1E1B2E] shadow-sm' : 'text-[#534D66]'
                }`}
                aria-label={t(lang, 'عرض قائمة', 'List view')}
              >
                <LayoutList className="h-3.5 w-3.5" />
                <span>{t(lang, 'قائمة', 'List')}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                  viewMode === 'cards' ? 'bg-white text-[#1E1B2E] shadow-sm' : 'text-[#534D66]'
                }`}
                aria-label={t(lang, 'عرض بطاقات', 'Card view')}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>{t(lang, 'بطاقات', 'Cards')}</span>
              </button>
            </div>

            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setEditingVendor(null);
                  setFormOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-xs font-medium text-white hover:bg-[#5C3B54] whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{t(lang, 'إضافة مورد', 'Add Vendor')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col gap-2.5 border-t border-[#E5E1EC] pt-3.5 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#766F89]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                lang,
                'ابحث بالرمز، الاسم، الدولة، الرقم الضريبي، أو المسؤول...',
                'Search by code, name, country, tax no., or contact...',
              )}
              className="w-full rounded-lg border border-[#D4CEE0] bg-[#F8F7FA]/50 py-2 ps-9 pe-3 text-sm text-[#1E1B2E] placeholder:text-[#8E87A3] focus:border-[#714B67] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs text-[#534D66]">
              <Filter className="h-3.5 w-3.5 text-[#766F89]" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'archived')}
                className="bg-transparent font-medium text-[#1E1B2E] focus:outline-none"
                aria-label={t(lang, 'حالة المورد', 'Vendor status')}
              >
                <option value="active">{t(lang, 'نشط فقط', 'Active')}</option>
                <option value="archived">{t(lang, 'مؤرشف فقط', 'Archived')}</option>
                <option value="all">{t(lang, 'الكل (نشط ومؤرشف)', 'All Statuses')}</option>
              </select>
            </label>

            {fixedType === 'all' && (
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | VendorType)}
                className="rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E1B2E] focus:border-[#714B67] focus:outline-none"
                aria-label={t(lang, 'نوع المورد', 'Vendor type')}
              >
                <option value="all">{t(lang, 'كل الأنواع', 'All Types')}</option>
                <option value="local">{t(lang, 'محلي', 'Local')}</option>
                <option value="external">{t(lang, 'خارجي', 'External')}</option>
              </select>
            )}

            <select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value)}
              className="rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E1B2E] focus:border-[#714B67] focus:outline-none"
              aria-label={t(lang, 'العملة', 'Currency')}
            >
              <option value="">{t(lang, 'كل العملات', 'All Currencies')}</option>
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>

            {session.isSuperAdmin && branches.length > 0 && (
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E1B2E] focus:border-[#714B67] focus:outline-none"
                aria-label={t(lang, 'الفرع', 'Branch')}
              >
                <option value="">{t(lang, 'كل الفروع', 'All Branches')}</option>
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {lang === 'ar' ? b.nameAr : b.nameEn}
                  </option>
                ))}
              </select>
            )}

            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-2.5 py-1.5 text-xs text-[#534D66]">
              <Layers className="h-3.5 w-3.5 text-[#766F89]" />
              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as GroupByOption)}
                className="bg-transparent font-medium text-[#1E1B2E] focus:outline-none"
                aria-label={t(lang, 'تجميع حسب', 'Group by')}
              >
                <option value="none">{t(lang, 'بدون تجميع', 'No Group')}</option>
                <option value="type">{t(lang, 'حسب النوع', 'By Type')}</option>
                <option value="country">{t(lang, 'حسب الدولة', 'By Country')}</option>
                <option value="currency">{t(lang, 'حسب العملة', 'By Currency')}</option>
                <option value="branch">{t(lang, 'حسب الفرع', 'By Branch')}</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            <p className="text-xs font-medium text-[#991B1B]">{error}</p>
          </div>
          <button
            type="button"
            onClick={loadVendors}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-medium text-[#991B1B]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t(lang, 'إعادة المحاولة', 'Retry')}</span>
          </button>
        </div>
      )}

      {/* List / Cards Body */}
      {loading ? (
        <div className="space-y-3">
          <div className="h-12 animate-pulse rounded-xl border border-[#E5E1EC] bg-white" />
          <div className="h-44 animate-pulse rounded-xl border border-[#E5E1EC] bg-white" />
        </div>
      ) : vendors.length === 0 ? (
        <div className="rounded-xl border border-[#E5E1EC] bg-white px-6 py-16 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F1E9EF] text-[#714B67]">
            <Building2 className="h-6 w-6" />
          </span>
          <h3 className="mt-4 text-sm font-semibold text-[#1E1B2E]">
            {t(lang, 'لا يوجد موردون مسجلون بعد', 'No vendors registered yet')}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#766F89]">
            {t(
              lang,
              'أضف الموردين المحليين والخارجيين مع بيانات الدفع والضريبة والبنك. الأرصدة المالية ستُحسب مستقبلاً من القيود المرحّلة فقط.',
              'Add local or external vendors with payment, tax, and banking details. Financial balances will populate exclusively from posted journal entries.',
            )}
          </p>
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingVendor(null);
                setFormOpen(true);
              }}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-4 py-2 text-sm font-medium text-white hover:bg-[#5C3B54]"
            >
              <Plus className="h-4 w-4" />
              <span>{t(lang, 'إضافة أول مورد', 'Add First Vendor')}</span>
            </button>
          )}
        </div>
      ) : filteredVendors.length === 0 ? (
        <div className="rounded-xl border border-[#E5E1EC] bg-white px-6 py-12 text-center text-sm text-[#766F89]">
          {t(lang, 'لا توجد نتائج مطابقة لخيارات البحث أو التصفية.', 'No vendors match your current search or filters.')}
        </div>
      ) : viewMode === 'list' ? (
        <div className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-start">
              <thead>
                <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] text-xs font-semibold text-[#534D66]">
                  <th className="px-4 py-3 text-start">{t(lang, 'الرمز', 'Code')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'المورد', 'Vendor')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'النوع والدولة', 'Type & Country')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'العملة والدفع', 'Currency & Terms')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'الفرع', 'Branch')}</th>
                  <th className="px-4 py-3 text-start">{t(lang, 'الحالة', 'Status')}</th>
                  <th className="px-4 py-3 text-end">{t(lang, 'إجراءات', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E1EC] text-sm">
                {groupedVendors.map(([groupLabel, groupRows]) => (
                  <FragmentGroup
                    key={groupLabel || '__all'}
                    groupLabel={groupLabel}
                    rows={groupRows}
                    lang={lang}
                    session={session}
                    onView={loadVendorDetail}
                    onEdit={(vendor) => {
                      setEditingVendor(vendor);
                      setFormOpen(true);
                    }}
                    onToggleArchive={(vendor) => setArchiveTarget(vendor)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {groupedVendors.map(([groupLabel, groupRows]) => (
            <div key={groupLabel || '__all'} className="space-y-3">
              {groupLabel && (
                <h2 className="text-xs font-semibold text-[#714B67]">
                  {groupLabel} ({groupRows.length})
                </h2>
              )}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {groupRows.map((vendor) => {
                  const canEditRow = checkVendorPerm(session, vendor.vendorType, 'edit');
                  return (
                    <div
                      key={vendor.id}
                      onClick={() => loadVendorDetail(vendor.id)}
                      className="cursor-pointer rounded-xl border border-[#E5E1EC] bg-white p-4 transition-colors hover:border-[#CAAEC3] hover:bg-[#FCFBFD]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-medium text-[#5C3B54]">{vendor.code}</p>
                          <h3 className="mt-0.5 truncate text-sm font-semibold text-[#1E1B2E]">
                            {vendor.name}
                          </h3>
                        </div>
                        <span
                          className={`text-[11px] font-medium shrink-0 ${
                            vendor.isActive ? 'text-[#16A34A]' : 'text-[#766F89]'
                          }`}
                        >
                          {vendor.isActive ? t(lang, 'نشط', 'Active') : t(lang, 'مؤرشف', 'Archived')}
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs text-[#534D66]">
                        {vendor.vendorType === 'external'
                          ? t(lang, 'خارجي', 'External')
                          : t(lang, 'محلي', 'Local')}
                        {vendor.country ? ` · ${vendor.country}` : ''}
                        {' · '}
                        <span className="font-mono">{vendor.currency}</span>
                      </p>

                      <p className="mt-1 text-xs text-[#766F89]">
                        {vendor.paymentType === 'cad'
                          ? 'CAD'
                          : t(lang, `آجل ${vendor.paymentTermsDays} يوم`, `Credit ${vendor.paymentTermsDays}d`)}
                        {vendor.contactPerson ? ` · ${vendor.contactPerson}` : ''}
                      </p>

                      <div
                        className="mt-3 flex items-center justify-end gap-1.5 border-t border-[#F3F1F6] pt-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => loadVendorDetail(vendor.id)}
                          className="rounded-md px-2 py-1 text-xs text-[#534D66] hover:bg-[#F3F1F6]"
                        >
                          {t(lang, 'تفاصيل', 'Details')}
                        </button>
                        {canEditRow && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingVendor(vendor);
                              setFormOpen(true);
                            }}
                            className="rounded-md px-2 py-1 text-xs text-[#714B67] hover:bg-[#F1E9EF]"
                          >
                            {t(lang, 'تعديل', 'Edit')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <VendorFormModal
        open={formOpen}
        lang={lang}
        session={session}
        branches={branches}
        defaultType={fixedType === 'external' ? 'external' : 'local'}
        defaultCurrency={defaultCurrency}
        editingVendor={editingVendor}
        onSave={handleSaveVendor}
        onClose={() => setFormOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        lang={lang}
        busy={archiving}
        title={
          archiveTarget?.isActive
            ? t(lang, 'أرشفة المورد', 'Archive Vendor')
            : t(lang, 'استعادة المورد', 'Restore Vendor')
        }
        message={
          archiveTarget?.isActive
            ? t(
                lang,
                `سيتم أرشفة المورد "${archiveTarget.name}" (${archiveTarget.code}) مع الاحتفاظ بكامل سجل التدقيق دون حذف.`,
                `Vendor "${archiveTarget.name}" (${archiveTarget.code}) will be archived while preserving all history.`,
              )
            : t(
                lang,
                `سيتم إعادة تفعيل المورد "${archiveTarget?.name ?? ''}" ليظهر ضمن الموردين النشطين.`,
                `Vendor "${archiveTarget?.name ?? ''}" will be restored as an active vendor.`,
              )
        }
        confirmLabel={
          archiveTarget?.isActive ? t(lang, 'أرشفة', 'Archive') : t(lang, 'استعادة', 'Restore')
        }
        onConfirm={handleConfirmArchiveToggle}
        onCancel={() => !archiving && setArchiveTarget(null)}
      />
    </div>
  );
}

function FragmentGroup({
  groupLabel,
  rows,
  lang,
  session,
  onView,
  onEdit,
  onToggleArchive,
}: {
  groupLabel: string;
  rows: VendorRecord[];
  lang: AppLanguage;
  session: CurrentSessionInfo;
  onView: (id: number) => void;
  onEdit: (vendor: VendorRecord) => void;
  onToggleArchive: (vendor: VendorRecord) => void;
}) {
  return (
    <>
      {groupLabel && (
        <tr className="bg-[#F8F4F7]">
          <td colSpan={7} className="px-4 py-2 text-xs font-semibold text-[#5C3B54]">
            {groupLabel} · {rows.length}
          </td>
        </tr>
      )}
      {rows.map((vendor) => {
        const canEditRow = checkVendorPerm(session, vendor.vendorType, 'edit');
        return (
          <tr
            key={vendor.id}
            onClick={() => onView(vendor.id)}
            className="cursor-pointer transition-colors hover:bg-[#FCFBFD]"
          >
            <td className="px-4 py-3 font-mono text-xs font-medium text-[#5C3B54] tabular-nums whitespace-nowrap">
              {vendor.code}
            </td>
            <td className="px-4 py-3">
              <p className="font-medium text-[#1E1B2E]">{vendor.name}</p>
              <p className="text-xs text-[#766F89]">
                {[vendor.contactPerson, vendor.phone].filter(Boolean).join(' · ') || '—'}
              </p>
            </td>
            <td className="px-4 py-3 text-xs text-[#534D66] whitespace-nowrap">
              <span className="font-medium text-[#1E1B2E]">
                {vendor.vendorType === 'external'
                  ? t(lang, 'خارجي', 'External')
                  : t(lang, 'محلي', 'Local')}
              </span>
              {vendor.country ? ` · ${vendor.country}` : ''}
            </td>
            <td className="px-4 py-3 text-xs text-[#534D66] whitespace-nowrap">
              <span className="font-mono font-medium text-[#1E1B2E]">{vendor.currency}</span>
              {' · '}
              <span>
                {vendor.paymentType === 'cad'
                  ? 'CAD'
                  : t(lang, `آجل ${vendor.paymentTermsDays} يوم`, `Credit ${vendor.paymentTermsDays}d`)}
              </span>
            </td>
            <td className="px-4 py-3 text-xs text-[#534D66]">
              {vendor.branchId
                ? lang === 'ar'
                  ? vendor.branchNameAr || vendor.branchNameEn
                  : vendor.branchNameEn || vendor.branchNameAr
                : '—'}
            </td>
            <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
              <span className={vendor.isActive ? 'text-[#16A34A]' : 'text-[#766F89]'}>
                {vendor.isActive ? t(lang, 'نشط', 'Active') : t(lang, 'مؤرشف', 'Archived')}
              </span>
            </td>
            <td
              className="px-4 py-3 text-end whitespace-nowrap"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onView(vendor.id)}
                  className="rounded-md p-1.5 text-[#534D66] hover:bg-[#F3F1F6] hover:text-[#1E1B2E]"
                  title={t(lang, 'عرض التفاصيل', 'View details')}
                  aria-label={t(lang, 'عرض التفاصيل', 'View details')}
                >
                  <Eye className="h-4 w-4" />
                </button>
                {canEditRow && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEdit(vendor)}
                      className="rounded-md p-1.5 text-[#534D66] hover:bg-[#F1E9EF] hover:text-[#714B67]"
                      title={t(lang, 'تعديل', 'Edit')}
                      aria-label={t(lang, 'تعديل المورد', 'Edit vendor')}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleArchive(vendor)}
                      className="rounded-md p-1.5 text-[#534D66] hover:bg-[#F3F1F6] hover:text-[#1E1B2E]"
                      title={
                        vendor.isActive
                          ? t(lang, 'أرشفة', 'Archive')
                          : t(lang, 'استعادة', 'Restore')
                      }
                      aria-label={
                        vendor.isActive
                          ? t(lang, 'أرشفة المورد', 'Archive vendor')
                          : t(lang, 'استعادة المورد', 'Restore vendor')
                      }
                    >
                      {vendor.isActive ? (
                        <Archive className="h-4 w-4" />
                      ) : (
                        <ArchiveRestore className="h-4 w-4" />
                      )}
                    </button>
                  </>
                )}
              </div>
            </td>
          </tr>
        );
      })}
    </>
  );
}
