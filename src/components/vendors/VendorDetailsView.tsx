import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  FileSpreadsheet,
  Pencil,
  ReceiptText,
} from 'lucide-react';
import type {
  AppLanguage,
  VendorAuditEntry,
  VendorRecord,
} from '../../shared/types.ts';
import { t } from '../../lib/i18n.ts';

interface VendorDetailsViewProps {
  lang: AppLanguage;
  vendor: VendorRecord;
  audit: VendorAuditEntry[];
  loading: boolean;
  canEdit: boolean;
  onBack: () => void;
  onEdit: () => void;
  onToggleArchive: () => void;
  onOpenTransactions: (vendorId: number) => void;
  onOpenStatement: (vendorId: number) => void;
}

function DetailRow({
  label,
  value,
  mono = false,
  dir,
}: {
  label: string;
  value: string;
  mono?: boolean;
  dir?: 'ltr' | 'rtl';
}) {
  return (
    <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-3 border-b border-[#F3F1F6] last:border-b-0">
      <dt className="text-xs font-medium text-[#766F89]">{label}</dt>
      <dd
        dir={dir}
        className={`sm:col-span-2 text-sm text-[#1E1B2E] ${
          mono ? 'font-mono tabular-nums text-[13px]' : ''
        }`}
      >
        {value || '—'}
      </dd>
    </div>
  );
}

export function VendorDetailsView({
  lang,
  vendor,
  audit,
  loading,
  canEdit,
  onBack,
  onEdit,
  onToggleArchive,
  onOpenTransactions,
  onOpenStatement,
}: VendorDetailsViewProps) {
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const branchLabel = vendor.branchId
    ? `${lang === 'ar' ? vendor.branchNameAr || vendor.branchNameEn : vendor.branchNameEn || vendor.branchNameAr} (${vendor.branchCode ?? ''})`
    : t(lang, 'عام / غير مخصص لفرع', 'Unassigned / All Branches');

  return (
    <div className="space-y-5">
      {/* Header / Control Bar */}
      <div className="rounded-xl border border-[#E5E1EC] bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[#766F89]" aria-label={t(lang, 'مسار التنقل', 'Breadcrumb')}>
              <span>{t(lang, 'المحاسبة', 'Accounting')}</span>
              <span aria-hidden="true">/</span>
              <button type="button" onClick={onBack} className="hover:text-[#714B67]">
                {t(lang, 'الموردون', 'Vendors')}
              </button>
              <span aria-hidden="true">/</span>
              <span className="font-mono text-[#714B67]">{vendor.code}</span>
            </nav>

            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#1E1B2E]">
              {vendor.name}
            </h1>
            <p className="mt-1 text-xs text-[#534D66]">
              <span className="font-mono font-medium text-[#5C3B54]">{vendor.code}</span>
              {' · '}
              <span>
                {vendor.vendorType === 'external'
                  ? t(lang, 'مورد خارجي', 'External Vendor')
                  : t(lang, 'مورد محلي', 'Local Vendor')}
              </span>
              {' · '}
              <span className={vendor.isActive ? 'text-[#16A34A] font-medium' : 'text-[#766F89] font-medium'}>
                {vendor.isActive ? t(lang, 'نشط', 'Active') : t(lang, 'مؤرشف', 'Archived')}
              </span>
              {' · '}
              <span className="font-mono">{vendor.currency}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-xs font-medium text-[#1E1B2E] hover:bg-[#F3F1F6] whitespace-nowrap"
            >
              <BackIcon className="h-3.5 w-3.5" />
              <span>{t(lang, 'رجوع', 'Back')}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenTransactions(vendor.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-xs font-medium text-[#1E1B2E] hover:bg-[#F3F1F6] whitespace-nowrap"
            >
              <ReceiptText className="h-3.5 w-3.5 text-[#714B67]" />
              <span>{t(lang, 'الحركات', 'Transactions')}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenStatement(vendor.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-xs font-medium text-[#1E1B2E] hover:bg-[#F3F1F6] whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#714B67]" />
              <span>{t(lang, 'كشف الحساب', 'Statement')}</span>
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={onEdit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#5C3B54] whitespace-nowrap"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>{t(lang, 'تعديل', 'Edit')}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleArchive}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-xs font-medium text-[#534D66] hover:bg-[#F3F1F6] whitespace-nowrap"
                >
                  {vendor.isActive ? (
                    <>
                      <Archive className="h-3.5 w-3.5" />
                      <span>{t(lang, 'أرشفة', 'Archive')}</span>
                    </>
                  ) : (
                    <>
                      <ArchiveRestore className="h-3.5 w-3.5" />
                      <span>{t(lang, 'استعادة', 'Restore')}</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Master Data Sheet */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-[#E5E1EC] bg-white p-5">
          <h2 className="border-b border-[#E5E1EC] pb-2.5 text-sm font-semibold text-[#1E1B2E]">
            {t(lang, 'التصنيف وشروط الدفع', 'Classification & Payment Terms')}
          </h2>
          <dl className="mt-1">
            <DetailRow label={t(lang, 'رمز المورد', 'Vendor Code')} value={vendor.code} mono dir="ltr" />
            <DetailRow label={t(lang, 'اسم المورد', 'Vendor Name')} value={vendor.name} />
            <DetailRow
              label={t(lang, 'النوع', 'Vendor Type')}
              value={
                vendor.vendorType === 'external'
                  ? t(lang, 'مورد خارجي', 'External')
                  : t(lang, 'مورد محلي', 'Local')
              }
            />
            <DetailRow label={t(lang, 'الفرع', 'Branch')} value={branchLabel} />
            <DetailRow label={t(lang, 'الدولة', 'Country')} value={vendor.country} />
            <DetailRow label={t(lang, 'العملة', 'Currency')} value={vendor.currency} mono dir="ltr" />
            <DetailRow
              label={t(lang, 'طريقة الدفع', 'Payment Type')}
              value={
                vendor.paymentType === 'cad'
                  ? t(lang, 'دفع مقابل المستندات (CAD)', 'Cash Against Documents')
                  : t(lang, 'آجل (Credit)', 'Credit')
              }
            />
            <DetailRow
              label={t(lang, 'مدة السداد', 'Payment Terms')}
              value={
                vendor.paymentType === 'cad'
                  ? t(lang, 'عند استلام المستندات', 'On documents presentation')
                  : t(lang, `${vendor.paymentTermsDays} يوم`, `${vendor.paymentTermsDays} days`)
              }
              mono={vendor.paymentType !== 'cad'}
            />
          </dl>
        </section>

        <section className="rounded-xl border border-[#E5E1EC] bg-white p-5">
          <h2 className="border-b border-[#E5E1EC] pb-2.5 text-sm font-semibold text-[#1E1B2E]">
            {t(lang, 'التواصل والبيانات الضريبية والمصرفية', 'Contact, Tax & Banking')}
          </h2>
          <dl className="mt-1">
            <DetailRow label={t(lang, 'الشخص المسؤول', 'Contact Person')} value={vendor.contactPerson} />
            <DetailRow label={t(lang, 'الهاتف', 'Phone')} value={vendor.phone} mono dir="ltr" />
            <DetailRow label={t(lang, 'البريد الإلكتروني', 'Email')} value={vendor.email} dir="ltr" />
            <DetailRow label={t(lang, 'العنوان', 'Address')} value={vendor.address} />
            <DetailRow label={t(lang, 'الرقم الضريبي', 'Tax Number')} value={vendor.taxNumber} mono dir="ltr" />
            <DetailRow label={t(lang, 'اسم البنك', 'Bank Name')} value={vendor.bankName} />
            <DetailRow
              label={t(lang, 'رقم الحساب / IBAN', 'Bank Account / IBAN')}
              value={vendor.bankAccountIban}
              mono
              dir="ltr"
            />
            <DetailRow label={t(lang, 'رمز SWIFT', 'SWIFT Code')} value={vendor.swiftCode} mono dir="ltr" />
          </dl>
        </section>
      </div>

      {/* Audit History (real PostgreSQL audit_logs) */}
      <section className="overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
        <div className="border-b border-[#E5E1EC] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#1E1B2E]">
            {t(lang, 'سجل التدقيق والتعديلات', 'Audit History')}
          </h2>
        </div>

        {loading ? (
          <div className="p-5">
            <div className="h-16 animate-pulse rounded-lg bg-[#F8F7FA]" />
          </div>
        ) : audit.length === 0 ? (
          <p className="px-5 py-8 text-center text-xs text-[#766F89]">
            {t(lang, 'لا توجد حركات تدقيق مسجلة بعد.', 'No audit entries recorded yet.')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-[#E5E1EC] bg-[#F8F7FA] font-semibold text-[#534D66]">
                  <th className="px-4 py-2.5 text-start">{t(lang, 'التاريخ', 'Timestamp')}</th>
                  <th className="px-4 py-2.5 text-start">{t(lang, 'الإجراء', 'Action')}</th>
                  <th className="px-4 py-2.5 text-start">{t(lang, 'المستخدم', 'User')}</th>
                  <th className="px-4 py-2.5 text-start">{t(lang, 'التفاصيل', 'Summary')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E1EC]">
                {audit.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#FCFBFD]">
                    <td className="px-4 py-2.5 font-mono text-[#534D66] tabular-nums whitespace-nowrap" dir="ltr">
                      {entry.createdAt
                        ? new Date(entry.createdAt).toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-US')
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#5C3B54] capitalize">
                      {entry.action === 'create'
                        ? t(lang, 'إنشاء', 'Created')
                        : entry.action === 'update'
                          ? t(lang, 'تعديل', 'Updated')
                          : entry.action === 'archive'
                            ? t(lang, 'أرشفة', 'Archived')
                            : entry.action === 'restore'
                              ? t(lang, 'استعادة', 'Restored')
                              : entry.action}
                    </td>
                    <td className="px-4 py-2.5 text-[#1E1B2E]">
                      {entry.actorName || entry.actorEmail || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-[#534D66]">{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
