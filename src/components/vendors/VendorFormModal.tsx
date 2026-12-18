import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type AppLanguage,
  type BranchRecord,
  type CurrentSessionInfo,
  type VendorPaymentType,
  type VendorRecord,
  type VendorType,
} from '../../shared/types.ts';
import { t } from '../../lib/i18n.ts';

export interface VendorFormPayload {
  code: string;
  name: string;
  vendorType: VendorType;
  branchId: number | null;
  country: string;
  currency: string;
  paymentType: VendorPaymentType;
  paymentTermsDays: number;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  taxNumber: string;
  bankName: string;
  bankAccountIban: string;
  swiftCode: string;
}

interface VendorFormModalProps {
  open: boolean;
  lang: AppLanguage;
  session: CurrentSessionInfo;
  branches: BranchRecord[];
  defaultType: VendorType;
  defaultCurrency?: string;
  editingVendor: VendorRecord | null;
  onSave: (payload: VendorFormPayload, editingId: number | null) => Promise<void>;
  onClose: () => void;
}

function buildInitialState(
  editing: VendorRecord | null,
  defaultType: VendorType,
  defaultCurrency: string,
  session: CurrentSessionInfo,
): VendorFormPayload {
  if (editing) {
    return {
      code: editing.code,
      name: editing.name,
      vendorType: editing.vendorType,
      branchId: editing.branchId,
      country: editing.country,
      currency: editing.currency,
      paymentType: editing.paymentType,
      paymentTermsDays: editing.paymentTermsDays,
      contactPerson: editing.contactPerson,
      phone: editing.phone,
      email: editing.email,
      address: editing.address,
      taxNumber: editing.taxNumber,
      bankName: editing.bankName,
      bankAccountIban: editing.bankAccountIban,
      swiftCode: editing.swiftCode,
    };
  }
  return {
    code: '',
    name: '',
    vendorType: defaultType,
    branchId: session.isSuperAdmin ? (session.user.branchId ?? null) : (session.user.branchId ?? null),
    country: '',
    currency: defaultCurrency || 'SAR',
    paymentType: 'credit',
    paymentTermsDays: 30,
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    taxNumber: '',
    bankName: '',
    bankAccountIban: '',
    swiftCode: '',
  };
}

export function VendorFormModal({
  open,
  lang,
  session,
  branches,
  defaultType,
  defaultCurrency = 'SAR',
  editingVendor,
  onSave,
  onClose,
}: VendorFormModalProps) {
  const [form, setForm] = useState<VendorFormPayload>(() =>
    buildInitialState(editingVendor, defaultType, defaultCurrency, session),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(buildInitialState(editingVendor, defaultType, defaultCurrency, session));
    setError(null);
  }, [open, editingVendor, defaultType, defaultCurrency, session]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const branchLocked = !session.isSuperAdmin;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.code.trim() || !form.name.trim()) {
      setError(
        t(
          lang,
          'رمز المورد واسم المورد حقول مطلوبة.',
          'Vendor Code and Vendor Name are required.',
        ),
      );
      return;
    }

    if (form.code.trim().length < 2) {
      setError(
        t(lang, 'رمز المورد يجب أن لا يقل عن حرفين.', 'Vendor Code must be at least 2 characters.'),
      );
      return;
    }

    const swift = form.swiftCode.trim();
    if (swift && !/^[A-Za-z0-9]{8}([A-Za-z0-9]{3})?$/.test(swift)) {
      setError(
        t(
          lang,
          'رمز SWIFT يجب أن يتكون من 8 أو 11 خانة (حروف وأرقام إنجليزية).',
          'SWIFT code must be 8 or 11 alphanumeric characters.',
        ),
      );
      return;
    }

    if (form.paymentType === 'credit' && (Number.isNaN(form.paymentTermsDays) || form.paymentTermsDays < 0 || form.paymentTermsDays > 365)) {
      setError(
        t(
          lang,
          'مدة السداد (بالأيام) يجب أن تكون بين 0 و 365.',
          'Payment Terms (Days) must be between 0 and 365.',
        ),
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          ...form,
          code: form.code.trim().toUpperCase(),
          name: form.name.trim(),
          country: form.country.trim(),
          currency: form.currency.trim().toUpperCase(),
          paymentTermsDays: form.paymentType === 'cad' ? 0 : Math.floor(form.paymentTermsDays),
          contactPerson: form.contactPerson.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          address: form.address.trim(),
          taxNumber: form.taxNumber.trim(),
          bankName: form.bankName.trim(),
          bankAccountIban: form.bankAccountIban.trim().toUpperCase(),
          swiftCode: swift.toUpperCase(),
        },
        editingVendor?.id ?? null,
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(lang, 'تعذر حفظ بيانات المورد.', 'Failed to save vendor.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#D4CEE0] bg-white px-3.5 py-2 text-sm text-[#1E1B2E] placeholder:text-[#8E87A3] focus:border-[#714B67] focus:outline-none disabled:bg-[#F3F1F6] disabled:text-[#766F89]';
  const labelCls = 'mb-1.5 block text-xs font-medium text-[#534D66]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      onClick={() => !saving && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#E5E1EC] bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E1EC] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#1E1B2E]">
              {editingVendor
                ? t(lang, 'تعديل بيانات المورد', 'Edit Vendor')
                : t(lang, 'إضافة مورد جديد', 'Add Vendor')}
            </h2>
            <p className="mt-0.5 text-xs text-[#766F89]">
              {t(
                lang,
                'يتم حفظ بيانات المورد في قاعدة البيانات الموحدة وربطها بسجل المراجعة.',
                'Vendor master record is saved to the shared database with audit logging.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => !saving && onClose()}
            className="rounded-lg p-1.5 text-[#766F89] hover:bg-[#F3F1F6] hover:text-[#1E1B2E]"
            aria-label={t(lang, 'إغلاق', 'Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-6 py-5 space-y-6">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          {/* Group 1: Identity & Classification */}
          <section className="space-y-3.5">
            <h3 className="border-b border-[#F3F1F6] pb-1.5 text-xs font-semibold text-[#714B67]">
              {t(lang, 'البيانات الأساسية والتصنيف', 'Identity & Classification')}
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="vendor-code" className={labelCls}>
                  {t(lang, 'رمز المورد *', 'Vendor Code *')}
                </label>
                <input
                  id="vendor-code"
                  type="text"
                  dir="ltr"
                  required
                  value={form.code}
                  onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="VND-001"
                  className={`${inputCls} font-mono uppercase`}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="vendor-name" className={labelCls}>
                  {t(lang, 'اسم المورد *', 'Vendor Name *')}
                </label>
                <input
                  id="vendor-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder={t(lang, 'الاسم الرسمي للمورد أو المصنع', 'Legal vendor or factory name')}
                  className={inputCls}
                />
              </div>

              <div>
                <label htmlFor="vendor-type" className={labelCls}>
                  {t(lang, 'نوع المورد *', 'Vendor Type *')}
                </label>
                <select
                  id="vendor-type"
                  value={form.vendorType}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      vendorType: e.target.value === 'external' ? 'external' : 'local',
                    }))
                  }
                  className={inputCls}
                >
                  <option value="local">{t(lang, 'مورد محلي', 'Local')}</option>
                  <option value="external">{t(lang, 'مورد خارجي', 'External')}</option>
                </select>
              </div>

              <div>
                <label htmlFor="vendor-country" className={labelCls}>
                  {t(lang, 'الدولة', 'Country')}
                </label>
                <input
                  id="vendor-country"
                  type="text"
                  value={form.country}
                  onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
                  placeholder={
                    form.vendorType === 'external'
                      ? t(lang, 'مثال: الصين / تركيا', 'e.g. China / Turkey')
                      : t(lang, 'المملكة العربية السعودية', 'Saudi Arabia')
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label htmlFor="vendor-branch" className={labelCls}>
                  {t(lang, 'الفرع المسؤول', 'Branch')}
                </label>
                <select
                  id="vendor-branch"
                  disabled={branchLocked}
                  value={form.branchId ? String(form.branchId) : ''}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      branchId: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className={inputCls}
                >
                  <option value="">
                    {branchLocked
                      ? t(lang, '— غير مخصص لفرع —', '— Unassigned —')
                      : t(lang, '— عام / جميع الفروع —', '— All / Unassigned —')}
                  </option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'ar' ? b.nameAr : b.nameEn} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Group 2: Currency & Payment Terms */}
          <section className="space-y-3.5">
            <h3 className="border-b border-[#F3F1F6] pb-1.5 text-xs font-semibold text-[#714B67]">
              {t(lang, 'العملة وشروط الدفع', 'Currency & Payment Terms')}
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="vendor-currency" className={labelCls}>
                  {t(lang, 'العملة *', 'Currency *')}
                </label>
                <select
                  id="vendor-currency"
                  value={form.currency}
                  onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
                  className={inputCls}
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {lang === 'ar' ? c.labelAr : c.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="vendor-payment-type" className={labelCls}>
                  {t(lang, 'طريقة الدفع *', 'Payment Type *')}
                </label>
                <select
                  id="vendor-payment-type"
                  value={form.paymentType}
                  onChange={(e) => {
                    const nextType: VendorPaymentType = e.target.value === 'cad' ? 'cad' : 'credit';
                    setForm((p) => ({
                      ...p,
                      paymentType: nextType,
                      paymentTermsDays: nextType === 'cad' ? 0 : p.paymentTermsDays || 30,
                    }));
                  }}
                  className={inputCls}
                >
                  <option value="credit">{t(lang, 'آجل (Credit)', 'Credit')}</option>
                  <option value="cad">
                    {t(lang, 'دفع مقابل المستندات (CAD)', 'Cash Against Documents')}
                  </option>
                </select>
              </div>

              <div>
                <label htmlFor="vendor-terms" className={labelCls}>
                  {t(lang, 'مدة السداد (أيام)', 'Payment Terms (Days)')}
                </label>
                <input
                  id="vendor-terms"
                  type="number"
                  min={0}
                  max={365}
                  dir="ltr"
                  disabled={form.paymentType === 'cad'}
                  value={form.paymentType === 'cad' ? 0 : form.paymentTermsDays}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      paymentTermsDays: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
            </div>
          </section>

          {/* Group 3: Contact & Address */}
          <section className="space-y-3.5">
            <h3 className="border-b border-[#F3F1F6] pb-1.5 text-xs font-semibold text-[#714B67]">
              {t(lang, 'بيانات التواصل والعنوان', 'Contact & Address')}
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="vendor-contact" className={labelCls}>
                  {t(lang, 'الشخص المسؤول', 'Contact Person')}
                </label>
                <input
                  id="vendor-contact"
                  type="text"
                  value={form.contactPerson}
                  onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))}
                  className={inputCls}
                />
              </div>

              <div>
                <label htmlFor="vendor-phone" className={labelCls}>
                  {t(lang, 'رقم الهاتف', 'Phone')}
                </label>
                <input
                  id="vendor-phone"
                  type="tel"
                  dir="ltr"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+966 5X XXX XXXX"
                  className={`${inputCls} tabular-nums`}
                />
              </div>

              <div>
                <label htmlFor="vendor-email" className={labelCls}>
                  {t(lang, 'البريد الإلكتروني', 'Email')}
                </label>
                <input
                  id="vendor-email"
                  type="email"
                  dir="ltr"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="accounts@vendor.com"
                  className={inputCls}
                />
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="vendor-address" className={labelCls}>
                  {t(lang, 'العنوان', 'Address')}
                </label>
                <input
                  id="vendor-address"
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                  className={inputCls}
                />
              </div>
            </div>
          </section>

          {/* Group 4: Tax & Banking */}
          <section className="space-y-3.5">
            <h3 className="border-b border-[#F3F1F6] pb-1.5 text-xs font-semibold text-[#714B67]">
              {t(lang, 'البيانات الضريبية والمصرفية', 'Tax & Banking Details')}
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="vendor-tax" className={labelCls}>
                  {t(lang, 'الرقم الضريبي', 'Tax Number')}
                </label>
                <input
                  id="vendor-tax"
                  type="text"
                  dir="ltr"
                  value={form.taxNumber}
                  onChange={(e) => setForm((p) => ({ ...p, taxNumber: e.target.value }))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label htmlFor="vendor-bank" className={labelCls}>
                  {t(lang, 'اسم البنك', 'Bank Name')}
                </label>
                <input
                  id="vendor-bank"
                  type="text"
                  value={form.bankName}
                  onChange={(e) => setForm((p) => ({ ...p, bankName: e.target.value }))}
                  className={inputCls}
                />
              </div>

              <div>
                <label htmlFor="vendor-iban" className={labelCls}>
                  {t(lang, 'رقم الحساب / الآيبان (IBAN)', 'Bank Account / IBAN')}
                </label>
                <input
                  id="vendor-iban"
                  type="text"
                  dir="ltr"
                  value={form.bankAccountIban}
                  onChange={(e) => setForm((p) => ({ ...p, bankAccountIban: e.target.value }))}
                  className={`${inputCls} font-mono uppercase`}
                />
              </div>

              <div>
                <label htmlFor="vendor-swift" className={labelCls}>
                  {t(lang, 'رمز السويفت (SWIFT)', 'SWIFT Code')}
                </label>
                <input
                  id="vendor-swift"
                  type="text"
                  dir="ltr"
                  maxLength={11}
                  value={form.swiftCode}
                  onChange={(e) => setForm((p) => ({ ...p, swiftCode: e.target.value }))}
                  placeholder="8 or 11 chars"
                  className={`${inputCls} font-mono uppercase`}
                />
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E1EC] bg-[#F8F7FA] px-6 py-3.5">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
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
              : editingVendor
                ? t(lang, 'حفظ التغييرات', 'Save Changes')
                : t(lang, 'إضافة المورد', 'Create Vendor')}
          </button>
        </div>
      </form>
    </div>
  );
}
