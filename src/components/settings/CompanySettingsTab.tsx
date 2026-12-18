import { useEffect, useState, type FormEvent } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  TIMEZONE_OPTIONS,
  type AppLanguage,
  type CompanySettingsRecord,
} from '../../shared/types.ts';
import { MONTHS, t } from '../../lib/i18n.ts';

interface CompanySettingsTabProps {
  lang: AppLanguage;
  company: CompanySettingsRecord | null;
  canEdit: boolean;
  onSave: (data: Omit<CompanySettingsRecord, 'id' | 'updatedAt'>) => Promise<void>;
}

const EMPTY_FORM: Omit<CompanySettingsRecord, 'id' | 'updatedAt'> = {
  nameAr: '',
  nameEn: '',
  legalName: '',
  taxNumber: '',
  commercialReg: '',
  baseCurrency: 'SAR',
  fiscalYearStartMonth: 1,
  email: '',
  phone: '',
  website: '',
  addressAr: '',
  addressEn: '',
  city: '',
  country: '',
  defaultLanguage: 'ar',
  timezone: 'Asia/Riyadh',
};

function toFormValues(company: CompanySettingsRecord | null): Omit<CompanySettingsRecord, 'id' | 'updatedAt'> {
  if (!company) return { ...EMPTY_FORM };
  return {
    nameAr: company.nameAr,
    nameEn: company.nameEn,
    legalName: company.legalName,
    taxNumber: company.taxNumber,
    commercialReg: company.commercialReg,
    baseCurrency: company.baseCurrency,
    fiscalYearStartMonth: company.fiscalYearStartMonth,
    email: company.email,
    phone: company.phone,
    website: company.website,
    addressAr: company.addressAr,
    addressEn: company.addressEn,
    city: company.city,
    country: company.country,
    defaultLanguage: company.defaultLanguage,
    timezone: company.timezone,
  };
}

export function CompanySettingsTab({
  lang,
  company,
  canEdit,
  onSave,
}: CompanySettingsTabProps) {
  const [form, setForm] = useState(() => toFormValues(company));
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setForm(toFormValues(company));
    setValidationError(null);
  }, [company]);

  const isDirty = JSON.stringify(form) !== JSON.stringify(toFormValues(company));

  const updateField = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (validationError) setValidationError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

    if (!form.nameAr.trim() || !form.nameEn.trim()) {
      setValidationError(
        t(
          lang,
          'يرجى إدخال اسم الشركة باللغتين العربية والإنجليزية.',
          'Please enter the company name in both Arabic and English.',
        ),
      );
      return;
    }

    if (
      form.website.trim() &&
      !form.website.trim().startsWith('https://') &&
      !form.website.trim().startsWith('http://')
    ) {
      setValidationError(
        t(
          lang,
          'يجب أن يبدأ رابط الموقع بـ https:// أو http://',
          'Website URL must start with https:// or http://',
        ),
      );
      return;
    }

    setSaving(true);
    try {
      await onSave({
        ...form,
        nameAr: form.nameAr.trim(),
        nameEn: form.nameEn.trim(),
        legalName: form.legalName.trim(),
        taxNumber: form.taxNumber.trim(),
        commercialReg: form.commercialReg.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        website: form.website.trim(),
        addressAr: form.addressAr.trim(),
        addressEn: form.addressEn.trim(),
        city: form.city.trim(),
        country: form.country.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#D4CEE0] bg-white px-3.5 py-2.5 text-sm text-[#1E1B2E] placeholder:text-[#8E87A3] transition-colors focus:border-[#714B67] focus:outline-none disabled:bg-[#F3F1F6] disabled:text-[#766F89]';
  const labelCls = 'mb-1.5 block text-xs font-medium text-[#534D66]';

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {!canEdit && (
        <div className="rounded-lg border border-[#E5E1EC] bg-[#F8F4F7] px-4 py-3 text-sm text-[#5C3B54]">
          {t(
            lang,
            'لديك صلاحية العرض فقط لإعدادات الشركة. تواصل مع مدير النظام لإجراء التعديلات.',
            'You have read-only access to company settings. Contact an administrator to make changes.',
          )}
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          {validationError}
        </div>
      )}

      {/* Identity & Legal */}
      <section className="rounded-xl border border-[#E5E1EC] bg-white p-5 sm:p-6">
        <div className="border-b border-[#E5E1EC] pb-4">
          <h2 className="text-base font-semibold text-[#1E1B2E]">
            {t(lang, 'الهوية القانونية للشركة', 'Company Identity & Legal Info')}
          </h2>
          <p className="mt-1 text-xs text-[#766F89]">
            {t(
              lang,
              'البيانات الأساسية المستخدمة في الترويسات الرسمية والتقارير المالية المستقبلية.',
              'Primary legal details used across documents and future financial reports.',
            )}
          </p>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="company-name-ar" className={labelCls}>
              {t(lang, 'اسم الشركة (بالعربية) *', 'Company Name (Arabic) *')}
            </label>
            <input
              id="company-name-ar"
              type="text"
              dir="rtl"
              required
              disabled={!canEdit}
              value={form.nameAr}
              onChange={(e) => updateField('nameAr', e.target.value)}
              placeholder={t(lang, 'مثال: شركة فهد للتجارة والشحن', 'e.g. شركة فهد للتجارة والشحن')}
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="company-name-en" className={labelCls}>
              {t(lang, 'اسم الشركة (بالإنجليزية) *', 'Company Name (English) *')}
            </label>
            <input
              id="company-name-en"
              type="text"
              dir="ltr"
              required
              disabled={!canEdit}
              value={form.nameEn}
              onChange={(e) => updateField('nameEn', e.target.value)}
              placeholder="e.g. Fahd Trading & Freight Co."
              className={inputCls}
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="company-legal" className={labelCls}>
              {t(lang, 'الاسم القانوني المسجل', 'Registered Legal Name')}
            </label>
            <input
              id="company-legal"
              type="text"
              disabled={!canEdit}
              value={form.legalName}
              onChange={(e) => updateField('legalName', e.target.value)}
              placeholder={t(lang, 'الاسم الرسمي وفق السجل التجاري', 'Official name per commercial registration')}
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="company-cr" className={labelCls}>
              {t(lang, 'رقم السجل التجاري', 'Commercial Registration No.')}
            </label>
            <input
              id="company-cr"
              type="text"
              dir="ltr"
              disabled={!canEdit}
              value={form.commercialReg}
              onChange={(e) => updateField('commercialReg', e.target.value)}
              placeholder="1010000000"
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>

          <div>
            <label htmlFor="company-tax" className={labelCls}>
              {t(lang, 'الرقم الضريبي (VAT)', 'Tax / VAT Registration No.')}
            </label>
            <input
              id="company-tax"
              type="text"
              dir="ltr"
              disabled={!canEdit}
              value={form.taxNumber}
              onChange={(e) => updateField('taxNumber', e.target.value)}
              placeholder="300000000000003"
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
        </div>
      </section>

      {/* Accounting & Regional Preferences */}
      <section className="rounded-xl border border-[#E5E1EC] bg-white p-5 sm:p-6">
        <div className="border-b border-[#E5E1EC] pb-4">
          <h2 className="text-base font-semibold text-[#1E1B2E]">
            {t(lang, 'العملة الأساسية والإعدادات الإقليمية', 'Currency & Regional Settings')}
          </h2>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="company-currency" className={labelCls}>
              {t(lang, 'العملة الأساسية', 'Base Currency')}
            </label>
            <select
              id="company-currency"
              disabled={!canEdit}
              value={form.baseCurrency}
              onChange={(e) => updateField('baseCurrency', e.target.value)}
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
            <label htmlFor="company-fiscal" className={labelCls}>
              {t(lang, 'بداية السنة المالية', 'Fiscal Year Start')}
            </label>
            <select
              id="company-fiscal"
              disabled={!canEdit}
              value={form.fiscalYearStartMonth}
              onChange={(e) => updateField('fiscalYearStartMonth', Number(e.target.value))}
              className={inputCls}
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {lang === 'ar' ? m.ar : m.en}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="company-lang" className={labelCls}>
              {t(lang, 'اللغة الافتراضية', 'Default Language')}
            </label>
            <select
              id="company-lang"
              disabled={!canEdit}
              value={form.defaultLanguage}
              onChange={(e) => updateField('defaultLanguage', e.target.value === 'en' ? 'en' : 'ar')}
              className={inputCls}
            >
              <option value="ar">العربية (RTL)</option>
              <option value="en">English (LTR)</option>
            </select>
          </div>

          <div>
            <label htmlFor="company-tz" className={labelCls}>
              {t(lang, 'المنطقة الزمنية', 'Timezone')}
            </label>
            <select
              id="company-tz"
              dir="ltr"
              disabled={!canEdit}
              value={form.timezone}
              onChange={(e) => updateField('timezone', e.target.value)}
              className={`${inputCls} font-mono`}
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Contact & Address */}
      <section className="rounded-xl border border-[#E5E1EC] bg-white p-5 sm:p-6">
        <div className="border-b border-[#E5E1EC] pb-4">
          <h2 className="text-base font-semibold text-[#1E1B2E]">
            {t(lang, 'بيانات التواصل والعنوان', 'Contact & Address')}
          </h2>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="company-email" className={labelCls}>
              {t(lang, 'البريد الإلكتروني الرسمي', 'Official Email')}
            </label>
            <input
              id="company-email"
              type="email"
              dir="ltr"
              disabled={!canEdit}
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              placeholder="info@company.com"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="company-phone" className={labelCls}>
              {t(lang, 'رقم الهاتف', 'Phone Number')}
            </label>
            <input
              id="company-phone"
              type="tel"
              dir="ltr"
              disabled={!canEdit}
              value={form.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              placeholder="+966 11 000 0000"
              className={`${inputCls} tabular-nums`}
            />
          </div>

          <div>
            <label htmlFor="company-website" className={labelCls}>
              {t(lang, 'الموقع الإلكتروني', 'Website')}
            </label>
            <input
              id="company-website"
              type="url"
              dir="ltr"
              disabled={!canEdit}
              value={form.website}
              onChange={(e) => updateField('website', e.target.value)}
              placeholder="https://company.com"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="company-country" className={labelCls}>
              {t(lang, 'الدولة', 'Country')}
            </label>
            <input
              id="company-country"
              type="text"
              disabled={!canEdit}
              value={form.country}
              onChange={(e) => updateField('country', e.target.value)}
              placeholder={t(lang, 'المملكة العربية السعودية', 'Saudi Arabia')}
              className={inputCls}
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="company-city" className={labelCls}>
              {t(lang, 'المدينة', 'City')}
            </label>
            <input
              id="company-city"
              type="text"
              disabled={!canEdit}
              value={form.city}
              onChange={(e) => updateField('city', e.target.value)}
              placeholder={t(lang, 'الرياض', 'Riyadh')}
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="company-addr-ar" className={labelCls}>
              {t(lang, 'العنوان (بالعربية)', 'Address (Arabic)')}
            </label>
            <input
              id="company-addr-ar"
              type="text"
              dir="rtl"
              disabled={!canEdit}
              value={form.addressAr}
              onChange={(e) => updateField('addressAr', e.target.value)}
              placeholder={t(lang, 'الشارع، الحي، الرمز البريدي', 'الشارع، الحي، الرمز البريدي')}
              className={inputCls}
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="company-addr-en" className={labelCls}>
              {t(lang, 'العنوان (بالإنجليزية)', 'Address (English)')}
            </label>
            <input
              id="company-addr-en"
              type="text"
              dir="ltr"
              disabled={!canEdit}
              value={form.addressEn}
              onChange={(e) => updateField('addressEn', e.target.value)}
              placeholder="Street, District, Postal Code"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* Action Bar */}
      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E1EC] bg-white px-5 py-3.5">
          <p className="text-xs text-[#766F89]">
            {isDirty
              ? t(lang, 'لديك تغييرات غير محفوظة.', 'You have unsaved changes.')
              : company?.updatedAt
                ? t(
                    lang,
                    `آخر تحديث: ${new Date(company.updatedAt).toLocaleDateString('ar-SA')}`,
                    `Last updated: ${new Date(company.updatedAt).toLocaleDateString('en-US')}`,
                  )
                : t(lang, 'لم يتم حفظ ملف الشركة بعد.', 'Company profile has not been saved yet.')}
          </p>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={!isDirty || saving}
              onClick={() => {
                setForm(toFormValues(company));
                setValidationError(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEE0] bg-white px-4 py-2 text-sm font-medium text-[#1E1B2E] transition-colors hover:bg-[#F3F1F6] disabled:opacity-50 whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t(lang, 'تراجع', 'Reset')}</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#714B67] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#5C3B54] disabled:opacity-60 whitespace-nowrap"
            >
              <Save className="h-4 w-4" />
              <span>
                {saving
                  ? t(lang, 'جارٍ الحفظ...', 'Saving...')
                  : t(lang, 'حفظ الإعدادات', 'Save Settings')}
              </span>
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
