import { useEffect, useState } from 'react';
import { History, Pencil, X } from 'lucide-react';
import type {
  AppLanguage,
  VendorTransactionAuditEntry,
  VendorTransactionRecord,
  VendorTransactionType,
} from '../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { formatDecimalForDisplay } from '../../lib/decimal.ts';
import { t } from '../../lib/i18n.ts';

interface VendorTransactionDetailsModalProps {
  lang: AppLanguage;
  transactionId: number | null;
  canEdit: boolean;
  onClose: () => void;
  onEdit: (tx: VendorTransactionRecord) => void;
}

function getTypeLabel(lang: AppLanguage, type: VendorTransactionType): string {
  switch (type) {
    case 'opening_balance':
      return t(lang, 'رصيد افتتاحي', 'Opening Balance');
    case 'credit':
      return t(lang, 'دائن (فاتورة مورد)', 'Credit (Supplier Invoice)');
    case 'debit':
      return t(lang, 'مدين (دفعة أو تسوية)', 'Debit (Payment or Adjustment)');
    case 'deposit':
      return t(lang, 'دفعة مقدمة (عربون)', 'Deposit (Advance Payment)');
  }
}

export function VendorTransactionDetailsModal({
  lang,
  transactionId,
  canEdit,
  onClose,
  onEdit,
}: VendorTransactionDetailsModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transaction, setTransaction] = useState<VendorTransactionRecord | null>(null);
  const [audit, setAudit] = useState<VendorTransactionAuditEntry[]>([]);

  useEffect(() => {
    if (!transactionId) {
      setTransaction(null);
      setAudit([]);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getVendorTransaction(transactionId)
      .then((res) => {
        if (cancelled) return;
        setTransaction(res.transaction);
        setAudit(res.audit);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : t(lang, 'تعذر تحميل تفاصيل الحركة.', 'Unable to load transaction details.'),
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [transactionId, lang]);

  if (!transactionId) return null;

  const branchLabel = transaction
    ? transaction.branchId
      ? `${transaction.branchCode ?? ''} — ${lang === 'ar' ? (transaction.branchNameAr ?? '') : (transaction.branchNameEn ?? '')}`
      : t(lang, 'غير مخصص', 'Unassigned')
    : '—';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B2E]/45 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E1EC] bg-[#F8F7FA] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-[#1E1B2E] font-mono tabular-nums">
              {transaction ? transaction.transactionNumber : t(lang, 'تفاصيل الحركة', 'Transaction Details')}
            </h2>
            {transaction && (
              <p className="mt-0.5 text-xs text-[#766F89]">
                {getTypeLabel(lang, transaction.transactionType)} · {t(lang, 'مسودة غير مرحّلة', 'Unposted Draft')}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {transaction && canEdit && transaction.status === 'draft' && (
              <button
                type="button"
                onClick={() => onEdit(transaction)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-3 py-1.5 text-xs font-semibold text-[#714B67] hover:bg-[#F8F4F7]"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>{t(lang, 'تعديل المسودة', 'Edit Draft')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#766F89] hover:bg-[#ECE8F2] hover:text-[#1E1B2E]"
              aria-label={t(lang, 'إغلاق', 'Close')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <p className="py-12 text-center text-xs text-[#766F89]">
              {t(lang, 'جارٍ تحميل التفاصيل...', 'Loading details...')}
            </p>
          ) : error ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {error}
            </p>
          ) : transaction ? (
            <>
              {/* Key amount summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E5E1EC] bg-[#F8F7FA] px-4 py-3">
                <div>
                  <span className="block text-[11px] font-medium text-[#766F89]">
                    {t(lang, 'المبلغ المسجل (مسودة)', 'Recorded Amount (Draft)')}
                  </span>
                  <span className="text-xl font-bold font-mono tabular-nums text-[#1E1B2E]">
                    {formatDecimalForDisplay(transaction.amount)} {transaction.currency}
                  </span>
                </div>
                <div className="text-end">
                  <span className="block text-[11px] font-medium text-[#766F89]">
                    {t(lang, 'الحالة المحاسبية', 'Accounting Status')}
                  </span>
                  <span className="text-xs font-semibold text-[#714B67]">
                    {t(lang, 'مسودة — بانتظار الترحيل', 'Draft — Not Posted')}
                  </span>
                </div>
              </div>

              {/* Fields grid */}
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-[#766F89]">{t(lang, 'المورد', 'Vendor')}</dt>
                  <dd className="mt-0.5 font-semibold text-[#1E1B2E]">
                    {transaction.vendorCode} — {transaction.vendorName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#766F89]">{t(lang, 'الفرع', 'Branch')}</dt>
                  <dd className="mt-0.5 font-medium text-[#1E1B2E]">{branchLabel}</dd>
                </div>
                <div>
                  <dt className="text-[#766F89]">{t(lang, 'تاريخ الحركة', 'Transaction Date')}</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-[#1E1B2E]">
                    {transaction.transactionDate}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#766F89]">{t(lang, 'تاريخ الاستحقاق', 'Due Date')}</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-[#1E1B2E]">
                    {transaction.dueDate}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#766F89]">{t(lang, 'شروط الدفع', 'Payment Terms')}</dt>
                  <dd className="mt-0.5 text-[#1E1B2E]">
                    {transaction.paymentTermsType === 'cad'
                      ? t(lang, 'الدفع مقابل المستندات (CAD)', 'Cash Against Documents (CAD)')
                      : t(
                          lang,
                          `آجل (${transaction.paymentTermsDays} يوماً)`,
                          `Credit (${transaction.paymentTermsDays} days)`,
                        )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#766F89]">{t(lang, 'المرجع / B/L', 'Reference / B/L')}</dt>
                  <dd className="mt-0.5 font-mono text-[#1E1B2E]">
                    {transaction.referenceBl || '—'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[#766F89]">{t(lang, 'البيان', 'Description')}</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap leading-relaxed text-[#1E1B2E]">
                    {transaction.description}
                  </dd>
                </div>
              </dl>

              {/* Audit history */}
              <div className="border-t border-[#E5E1EC] pt-4">
                <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-[#1E1B2E]">
                  <History className="h-3.5 w-3.5 text-[#714B67]" />
                  <span>{t(lang, 'سجل التدقيق', 'Audit History')}</span>
                </h3>
                {audit.length === 0 ? (
                  <p className="text-xs text-[#766F89]">
                    {t(lang, 'لا توجد سجلات تدقيق إضافية.', 'No audit entries found.')}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {audit.map((entry) => (
                      <li
                        key={entry.id}
                        className="rounded-lg border border-[#E5E1EC] bg-[#F8F7FA]/60 px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#1E1B2E]">
                            {entry.actorName || entry.actorEmail || t(lang, 'مستخدم النظام', 'System User')}
                            {' · '}
                            <span className="font-normal uppercase text-[#714B67]">
                              {entry.action}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-[#766F89]">
                            {entry.createdAt ? new Date(entry.createdAt).toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-US') : ''}
                          </span>
                        </div>
                        <p className="mt-1 text-[#534D66]">{entry.summary}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
