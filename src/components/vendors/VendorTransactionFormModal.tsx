import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, X } from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type AppLanguage,
  type BranchRecord,
  type CurrentSessionInfo,
  type VendorPaymentType,
  type VendorRecord,
  type VendorTransactionRecord,
  type VendorTransactionType,
} from '../../shared/types.ts';
import {
  addDaysToIsoDate,
  isValidIsoDate,
  normalizePositiveDecimal,
  todayIsoDate,
} from '../../lib/decimal.ts';
import { t } from '../../lib/i18n.ts';

export interface VendorTransactionFormPayload {
  vendorId: number;
  branchId: number | null;
  transactionDate: string;
  description: string;
  referenceBl: string;
  amount: string;
  currency: string;
  transactionType: VendorTransactionType;
  paymentTermsType: VendorPaymentType;
  paymentTermsDays: number;
  dueDate: string;
  idempotencyKey?: string;
}

interface VendorTransactionFormModalProps {
  open: boolean;
  lang: AppLanguage;
  mode: 'create' | 'edit';
  initialTransaction: VendorTransactionRecord | null;
  initialVendorId?: number | null;
  session: CurrentSessionInfo;
  vendors: VendorRecord[];
  branches: BranchRecord[];
  defaultCurrency: string;
  onClose: () => void;
  onSubmit: (payload: VendorTransactionFormPayload) => Promise<void>;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `vtx-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

const TX_TYPE_OPTIONS: Array<{
  id: VendorTransactionType;
  labelAr: string;
  labelEn: string;
  hintAr: string;
  hintEn: string;
}> = [
  {
    id: 'opening_balance',
    labelAr: 'رصيد افتتاحي',
    labelEn: 'Opening Balance',
    hintAr: 'رصيد بداية الفترة للمورد عند التأسيس',
    hintEn: 'Initial vendor balance carried at setup',
  },
  {
    id: 'credit',
    labelAr: 'دائن (فاتورة مورد)',
    labelEn: 'Credit (Supplier Invoice)',
    hintAr: 'فاتورة مشتريات أو إثبات التزام مستحق للمورد',
    hintEn: 'Supplier invoice or payable obligation',
  },
  {
    id: 'debit',
    labelAr: 'مدين (دفعة أو تسوية)',
    labelEn: 'Debit (Payment or Adjustment)',
    hintAr: 'تسوية مدينة أو خصم أو سند دفع — لا يُعامل كل مدين كدفعة نقدية',
    hintEn: 'Adjustment, debit note, or payment — not every debit is a cash payment',
  },
  {
    id: 'deposit',
    labelAr: 'دفعة مقدمة (عربون)',
    labelEn: 'Deposit (Advance Payment)',
    hintAr: 'مبلغ مدفوع مقدماً على حساب المورد — لا يُعد مصروفاً تلقائياً',
    hintEn: 'Advance payment on vendor account — not treated as an expense',
  },
];

export function VendorTransactionFormModal({
  open,
  lang,
  mode,
  initialTransaction,
  initialVendorId = null,
  session,
  vendors,
  branches,
  defaultCurrency,
  onClose,
  onSubmit,
}: VendorTransactionFormModalProps) {
  const [vendorId, setVendorId] = useState<string>('');
  const [branchId, setBranchId] = useState<string>('');
  const [transactionDate, setTransactionDate] = useState<string>(todayIsoDate());
  const [transactionType, setTransactionType] = useState<VendorTransactionType>('credit');
  const [referenceBl, setReferenceBl] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [currency, setCurrency] = useState<string>(defaultCurrency || 'USD');
  const [paymentTermsType, setPaymentTermsType] = useState<VendorPaymentType>('credit');
  const [paymentTermsDays, setPaymentTermsDays] = useState<string>('30');
  const [dueDate, setDueDate] = useState<string>(addDaysToIsoDate(todayIsoDate(), 30));
  const [description, setDescription] = useState<string>('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableVendors = useMemo(() => {
    return vendors.filter((v) => {
      if (v.isActive) return true;
      return mode === 'edit' && initialTransaction?.vendorId === v.id;
    });
  }, [vendors, mode, initialTransaction]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSubmitting(false);

    if (mode === 'edit' && initialTransaction) {
      setVendorId(String(initialTransaction.vendorId));
      setBranchId(initialTransaction.branchId ? String(initialTransaction.branchId) : '');
      setTransactionDate(initialTransaction.transactionDate);
      setTransactionType(initialTransaction.transactionType);
      setReferenceBl(initialTransaction.referenceBl);
      setAmount(initialTransaction.amount);
      setCurrency(initialTransaction.currency);
      setPaymentTermsType(initialTransaction.paymentTermsType);
      setPaymentTermsDays(String(initialTransaction.paymentTermsDays));
      setDueDate(initialTransaction.dueDate);
      setDescription(initialTransaction.description);
      setIdempotencyKey('');
      return;
    }

    const today = todayIsoDate();
    const preVendor =
      (initialVendorId
        ? availableVendors.find((v) => v.id === initialVendorId && v.isActive)
        : undefined) ?? null;

    setVendorId(preVendor ? String(preVendor.id) : '');
    setBranchId(
      !session.isSuperAdmin
        ? session.user.branchId
          ? String(session.user.branchId)
          : ''
        : preVendor?.branchId
          ? String(preVendor.branchId)
          : '',
    );
    setTransactionDate(today);
    setTransactionType('credit');
    setReferenceBl('');
    setAmount('');
    setCurrency(preVendor?.currency || defaultCurrency || 'USD');
    const termsType: VendorPaymentType = preVendor?.paymentType ?? 'credit';
    const termsDays = termsType === 'cad' ? 0 : (preVendor?.paymentTermsDays ?? 0);
    setPaymentTermsType(termsType);
    setPaymentTermsDays(String(termsDays));
    setDueDate(addDaysToIsoDate(today, termsDays));
    setDescription('');
    setIdempotencyKey(generateIdempotencyKey());
  }, [open, mode, initialTransaction, initialVendorId, session, defaultCurrency, availableVendors]);

  if (!open) return null;

  const handleVendorChange = (nextVendorIdStr: string) => {
    setVendorId(nextVendorIdStr);
    const chosen = availableVendors.find((v) => String(v.id) === nextVendorIdStr);
    if (!chosen) return;
    setCurrency(chosen.currency);
    setPaymentTermsType(chosen.paymentType);
    const nextDays = chosen.paymentType === 'cad' ? 0 : chosen.paymentTermsDays;
    setPaymentTermsDays(String(nextDays));
    if (isValidIsoDate(transactionDate)) {
      setDueDate(addDaysToIsoDate(transactionDate, nextDays));
    }
    if (session.isSuperAdmin && chosen.branchId) {
      setBranchId(String(chosen.branchId));
    }
  };

  const handleDateChange = (nextDate: string) => {
    setTransactionDate(nextDate);
    if (isValidIsoDate(nextDate)) {
      const days = paymentTermsType === 'cad' ? 0 : Math.max(0, Number(paymentTermsDays) || 0);
      setDueDate(addDaysToIsoDate(nextDate, days));
    }
  };

  const handleTermsTypeChange = (nextType: VendorPaymentType) => {
    setPaymentTermsType(nextType);
    if (nextType === 'cad') {
      setPaymentTermsDays('0');
      if (isValidIsoDate(transactionDate)) {
        setDueDate(transactionDate);
      }
    } else if (isValidIsoDate(transactionDate)) {
      const days = Math.max(0, Number(paymentTermsDays) || 0);
      setDueDate(addDaysToIsoDate(transactionDate, days));
    }
  };

  const handleTermsDaysChange = (val: string) => {
    setPaymentTermsDays(val);
    const parsed = Number(val);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 365 && isValidIsoDate(transactionDate)) {
      setDueDate(addDaysToIsoDate(transactionDate, parsed));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const parsedVendorId = Number(vendorId);
    if (!Number.isInteger(parsedVendorId) || parsedVendorId <= 0) {
      setError(t(lang, 'يرجى اختيار مورد صالح.', 'Please select a valid vendor.'));
      return;
    }

    if (!isValidIsoDate(transactionDate)) {
      setError(t(lang, 'يرجى إدخال تاريخ حركة صحيح.', 'Please enter a valid transaction date.'));
      return;
    }

    const normalizedAmount = normalizePositiveDecimal(amount);
    if (!normalizedAmount) {
      setError(
        t(
          lang,
          'يجب أن يكون المبلغ رقماً عشرياً موجباً أكبر من صفر (بحد أقصى 14 خانة صحيحة و4 خانات عشرية، دون فواصل أو رموز).',
          'Amount must be a positive decimal greater than zero (up to 14 integer digits and 4 decimal places, no commas or symbols).',
        ),
      );
      return;
    }

    const parsedTermsDays = paymentTermsType === 'cad' ? 0 : Number(paymentTermsDays);
    if (
      !Number.isInteger(parsedTermsDays) ||
      parsedTermsDays < 0 ||
      parsedTermsDays > 365
    ) {
      setError(
        t(
          lang,
          'مدة السداد بالأيام يجب أن تكون عدداً صحيحاً بين 0 و 365.',
          'Payment terms days must be a whole number between 0 and 365.',
        ),
      );
      return;
    }

    if (!isValidIsoDate(dueDate)) {
      setError(t(lang, 'يرجى إدخال تاريخ استحقاق صحيح.', 'Please enter a valid due date.'));
      return;
    }
    if (dueDate < transactionDate) {
      setError(
        t(
          lang,
          'تاريخ الاستحقاق لا يمكن أن يكون قبل تاريخ الحركة.',
          'Due date cannot be earlier than the transaction date.',
        ),
      );
      return;
    }

    const cleanDesc = description.trim();
    if (cleanDesc.length < 2) {
      setError(
        t(
          lang,
          'يرجى كتابة بيان واضح للحركة (حرفان على الأقل).',
          'Please enter a description (at least 2 characters).',
        ),
      );
      return;
    }

    const effectiveBranchId = session.isSuperAdmin
      ? branchId
        ? Number(branchId)
        : null
      : (session.user.branchId ?? null);

    setSubmitting(true);
    try {
      await onSubmit({
        vendorId: parsedVendorId,
        branchId: effectiveBranchId,
        transactionDate,
        description: cleanDesc,
        referenceBl: referenceBl.trim(),
        amount: normalizedAmount,
        currency: currency.trim().toUpperCase(),
        transactionType,
        paymentTermsType,
        paymentTermsDays: parsedTermsDays,
        dueDate,
        ...(mode === 'create' && idempotencyKey ? { idempotencyKey } : {}),
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر حفظ حركة المورد.', 'Unable to save vendor transaction.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeTypeMeta = TX_TYPE_OPTIONS.find((item) => item.id === transactionType);
  const inputCls =
    'w-full rounded-lg border border-[#D4CEE0] bg-white px-3 py-2 text-sm text-[#1E1B2E] focus:border-[#714B67] focus:outline-none disabled:bg-[#F3F1F6] disabled:text-[#766F89]';
  const labelCls = 'mb-1 block text-xs font-semibold text-[#534D66]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B2E]/45 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vendor-tx-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#E5E1EC] bg-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E1EC] bg-[#F8F7FA] px-5 py-3.5">
          <div>
            <h2 id="vendor-tx-modal-title" className="text-base font-bold text-[#1E1B2E]">
              {mode === 'create'
                ? t(lang, 'تسجيل حركة مورد جديدة (مسودة)', 'New Vendor Transaction (Draft)')
                : t(
                    lang,
                    `تعديل مسودة الحركة — ${initialTransaction?.transactionNumber ?? ''}`,
                    `Edit Draft Transaction — ${initialTransaction?.transactionNumber ?? ''}`,
                  )}
            </h2>
            <p className="mt-0.5 text-xs text-[#766F89]">
              {t(
                lang,
                'تُحفظ الحركة كمسودة فقط ولا تُرحّل محاسبياً حتى تفعيل محرك القيد المزدوج.',
                'Saved strictly as Draft. No ledger posting occurs until the double-entry engine is active.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#766F89] hover:bg-[#ECE8F2] hover:text-[#1E1B2E]"
            aria-label={t(lang, 'إغلاق', 'Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Vendor */}
            <div className="sm:col-span-2">
              <label htmlFor="tx-vendor" className={labelCls}>
                {t(lang, 'المورد', 'Vendor')} <span className="text-red-600">*</span>
              </label>
              <select
                id="tx-vendor"
                value={vendorId}
                onChange={(e) => handleVendorChange(e.target.value)}
                className={inputCls}
                required
              >
                <option value="">{t(lang, 'اختر المورد...', 'Select vendor...')}</option>
                {availableVendors.map((v) => (
                  <option key={v.id} value={String(v.id)}>
                    {v.code} — {v.name} ({v.vendorType === 'local' ? t(lang, 'محلي', 'Local') : t(lang, 'خارجي', 'External')})
                    {!v.isActive ? ` [${t(lang, 'مؤرشف', 'Archived')}]` : ''}
                  </option>
                ))}
              </select>
              {availableVendors.length === 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  {t(
                    lang,
                    'لا يوجد موردون نشطون متاحون لفرعك حالياً. أضف مورداً أولاً.',
                    'No active vendors are currently available for your branch. Add a vendor first.',
                  )}
                </p>
              )}
            </div>

            {/* Transaction Type */}
            <div className="sm:col-span-2">
              <label htmlFor="tx-type" className={labelCls}>
                {t(lang, 'نوع الحركة', 'Transaction Type')} <span className="text-red-600">*</span>
              </label>
              <select
                id="tx-type"
                value={transactionType}
                onChange={(e) => setTransactionType(e.target.value as VendorTransactionType)}
                className={inputCls}
                required
              >
                {TX_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {lang === 'ar' ? opt.labelAr : opt.labelEn}
                  </option>
                ))}
              </select>
              {activeTypeMeta && (
                <p className="mt-1 text-xs text-[#766F89]">
                  {lang === 'ar' ? activeTypeMeta.hintAr : activeTypeMeta.hintEn}
                </p>
              )}
            </div>

            {/* Amount */}
            <div>
              <label htmlFor="tx-amount" className={labelCls}>
                {t(lang, 'المبلغ (دقة عشرية)', 'Amount (Decimal-Safe)')} <span className="text-red-600">*</span>
              </label>
              <input
                id="tx-amount"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.0000"
                className={`${inputCls} font-mono tabular-nums`}
                required
              />
            </div>

            {/* Currency */}
            <div>
              <label htmlFor="tx-currency" className={labelCls}>
                {t(lang, 'العملة', 'Currency')} <span className="text-red-600">*</span>
              </label>
              <select
                id="tx-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className={inputCls}
                required
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {lang === 'ar' ? c.labelAr : c.labelEn}
                  </option>
                ))}
              </select>
            </div>

            {/* Transaction Date */}
            <div>
              <label htmlFor="tx-date" className={labelCls}>
                {t(lang, 'تاريخ الحركة', 'Transaction Date')} <span className="text-red-600">*</span>
              </label>
              <input
                id="tx-date"
                type="date"
                value={transactionDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
                required
              />
            </div>

            {/* Reference / B/L */}
            <div>
              <label htmlFor="tx-ref" className={labelCls}>
                {t(lang, 'المرجع / بوليصة الشحن (B/L)', 'Reference / B/L')}
              </label>
              <input
                id="tx-ref"
                type="text"
                maxLength={120}
                value={referenceBl}
                onChange={(e) => setReferenceBl(e.target.value)}
                placeholder={t(lang, 'مثال: INV-2026-014 أو BL-9981', 'e.g. INV-2026-014 or BL-9981')}
                className={`${inputCls} font-mono`}
              />
            </div>

            {/* Payment Terms Type */}
            <div>
              <label htmlFor="tx-terms-type" className={labelCls}>
                {t(lang, 'شروط الدفع', 'Payment Terms')} <span className="text-red-600">*</span>
              </label>
              <select
                id="tx-terms-type"
                value={paymentTermsType}
                onChange={(e) => handleTermsTypeChange(e.target.value as VendorPaymentType)}
                className={inputCls}
              >
                <option value="credit">{t(lang, 'آجل (Credit)', 'Credit (Net Days)')}</option>
                <option value="cad">{t(lang, 'الدفع مقابل المستندات (CAD)', 'Cash Against Documents (CAD)')}</option>
              </select>
            </div>

            {/* Payment Terms Days */}
            <div>
              <label htmlFor="tx-terms-days" className={labelCls}>
                {t(lang, 'عدد أيام السداد', 'Terms (Days)')}
              </label>
              <input
                id="tx-terms-days"
                type="number"
                min={0}
                max={365}
                step={1}
                disabled={paymentTermsType === 'cad'}
                value={paymentTermsType === 'cad' ? '0' : paymentTermsDays}
                onChange={(e) => handleTermsDaysChange(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>

            {/* Due Date */}
            <div>
              <label htmlFor="tx-due-date" className={labelCls}>
                {t(lang, 'تاريخ الاستحقاق', 'Due Date')} <span className="text-red-600">*</span>
              </label>
              <input
                id="tx-due-date"
                type="date"
                min={transactionDate}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
                required
              />
            </div>

            {/* Branch */}
            <div>
              <label htmlFor="tx-branch" className={labelCls}>
                {t(lang, 'الفرع', 'Branch')}
              </label>
              <select
                id="tx-branch"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                disabled={!session.isSuperAdmin}
                className={inputCls}
              >
                <option value="">{t(lang, 'غير مخصص لفرع محدد', 'Unassigned')}</option>
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.code} — {lang === 'ar' ? b.nameAr : b.nameEn}
                  </option>
                ))}
              </select>
            </div>

            {/* Status (Locked Draft) */}
            <div className="sm:col-span-2">
              <span className={labelCls}>{t(lang, 'حالة الحركة', 'Status')}</span>
              <div className="flex items-center justify-between rounded-lg border border-[#E5E1EC] bg-[#F8F7FA] px-3 py-2 text-xs text-[#534D66]">
                <span className="font-semibold text-[#714B67]">
                  {t(lang, 'مسودة (Draft)', 'Draft')}
                </span>
                <span>
                  {t(
                    lang,
                    'الترحيل وحساب حالة السداد متاحان بعد تفعيل محرك المحاسبة المزدوجة',
                    'Posting & reconciliation disabled until the double-entry engine is live',
                  )}
                </span>
              </div>
            </div>

            {/* Description */}
            <div className="sm:col-span-2">
              <label htmlFor="tx-desc" className={labelCls}>
                {t(lang, 'البيان / الوصف', 'Description')} <span className="text-red-600">*</span>
              </label>
              <textarea
                id="tx-desc"
                rows={3}
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t(
                  lang,
                  'تفاصيل الفاتورة أو التسوية أو الدفعة المقدمة...',
                  'Invoice, adjustment, opening balance, or advance deposit details...',
                )}
                className={inputCls}
                required
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E1EC] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-[#D4CEE0] bg-white px-4 py-2 text-xs font-semibold text-[#534D66] hover:bg-[#F8F7FA] disabled:opacity-60"
            >
              {t(lang, 'إلغاء', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || availableVendors.length === 0}
              className="rounded-lg bg-[#714B67] px-5 py-2 text-xs font-semibold text-white hover:bg-[#5E3C56] disabled:opacity-60"
            >
              {submitting
                ? t(lang, 'جارٍ الحفظ...', 'Saving...')
                : mode === 'create'
                  ? t(lang, 'حفظ كمسودة', 'Save Draft')
                  : t(lang, 'حفظ التعديلات', 'Save Changes')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
