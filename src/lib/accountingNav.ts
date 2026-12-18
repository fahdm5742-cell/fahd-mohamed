import type { AppLanguage, SettingsTab } from '../shared/types.ts';

export type AppId = 'accounting' | 'settings';

export type AccountingSectionId =
  | 'dashboard'
  | 'vendors'
  | 'external_freight'
  | 'payments'
  | 'cheques'
  | 'accounting'
  | 'reporting'
  | 'configuration';

export interface PlannedFieldDef {
  key: string;
  labelAr: string;
  labelEn: string;
  groupAr: string;
  groupEn: string;
  typeLabelAr: string;
  typeLabelEn: string;
}

export interface AccountingNavItem {
  id: string;
  sectionId: AccountingSectionId;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  descriptionEn: string;
  implemented?: boolean;
  settingsTab?: SettingsTab;
  linkedEntityAr?: string;
  linkedEntityEn?: string;
  columns?: Array<{ key: string; labelAr: string; labelEn: string }>;
  filters?: Array<{ key: string; labelAr: string; labelEn: string }>;
  groupByOptions?: Array<{ key: string; labelAr: string; labelEn: string }>;
  formFields?: PlannedFieldDef[];
}

export interface AccountingSection {
  id: AccountingSectionId;
  labelAr: string;
  labelEn: string;
  items: AccountingNavItem[];
}

export const ACCOUNTING_SECTIONS: AccountingSection[] = [
  {
    id: 'dashboard',
    labelAr: 'لوحة التحكم',
    labelEn: 'Dashboard',
    items: [
      {
        id: 'acc_dashboard',
        sectionId: 'dashboard',
        labelAr: 'لوحة التحكم المالية',
        labelEn: 'Accounting Dashboard',
        descriptionAr:
          'نظرة مالية موحدة على أرصدة الموردين والشحن الخارجي والمدفوعات القادمة والمتأخرة.',
        descriptionEn:
          'Unified financial overview covering supplier balances, freight balances, upcoming payments, and overdue payments.',
        implemented: true,
      },
    ],
  },
  {
    id: 'vendors',
    labelAr: 'الموردون',
    labelEn: 'Vendors',
    items: [
      {
        id: 'all_vendors',
        sectionId: 'vendors',
        labelAr: 'جميع الموردين',
        labelEn: 'All Vendors',
        descriptionAr: 'سجل موحد يضم الموردين المحليين والخارجيين ضمن قاعدة بيانات المحاسبة الواحدة.',
        descriptionEn: 'Unified partner register covering both local and external vendors in one shared database.',
        implemented: true,
        linkedEntityAr: 'شركاء الأعمال وحسابات الذمم الدائنة',
        linkedEntityEn: 'Shared partners & Accounts Payable ledger',
        columns: [
          { key: 'code', labelAr: 'الرمز', labelEn: 'Code' },
          { key: 'name', labelAr: 'اسم المورد', labelEn: 'Vendor Name' },
          { key: 'type', labelAr: 'التصنيف', labelEn: 'Vendor Type' },
          { key: 'currency', labelAr: 'العملة', labelEn: 'Currency' },
          { key: 'country', labelAr: 'الدولة', labelEn: 'Country' },
          { key: 'balance', labelAr: 'الرصيد القائم', labelEn: 'Outstanding Balance' },
        ],
        filters: [
          { key: 'all', labelAr: 'الكل', labelEn: 'All' },
          { key: 'local', labelAr: 'مورد محلي', labelEn: 'Local' },
          { key: 'external', labelAr: 'مورد خارجي', labelEn: 'External' },
          { key: 'active', labelAr: 'نشط', labelEn: 'Active' },
        ],
        groupByOptions: [
          { key: 'type', labelAr: 'التصنيف', labelEn: 'Vendor Type' },
          { key: 'currency', labelAr: 'العملة', labelEn: 'Currency' },
          { key: 'country', labelAr: 'الدولة', labelEn: 'Country' },
        ],
        formFields: [
          { key: 'vendor_code', labelAr: 'رمز المورد', labelEn: 'Vendor Code', groupAr: 'الهوية', groupEn: 'Identity', typeLabelAr: 'نص فريد', typeLabelEn: 'Unique Code' },
          { key: 'vendor_name_ar', labelAr: 'الاسم بالعربية', labelEn: 'Arabic Name', groupAr: 'الهوية', groupEn: 'Identity', typeLabelAr: 'نص', typeLabelEn: 'Text' },
          { key: 'vendor_name_en', labelAr: 'الاسم بالإنجليزية', labelEn: 'English Name', groupAr: 'الهوية', groupEn: 'Identity', typeLabelAr: 'نص', typeLabelEn: 'Text' },
          { key: 'vendor_type', labelAr: 'نوع المورد', labelEn: 'Vendor Classification', groupAr: 'الهوية', groupEn: 'Identity', typeLabelAr: 'محلي / خارجي', typeLabelEn: 'Local / External' },
          { key: 'payable_account', labelAr: 'حساب المورد في الدليل', labelEn: 'Payable Account', groupAr: 'المحاسبة', groupEn: 'Accounting', typeLabelAr: 'ربط بالدليل المحاسبي', typeLabelEn: 'Chart of Accounts Link' },
          { key: 'currency', labelAr: 'العملة الافتراضية', labelEn: 'Default Currency', groupAr: 'المحاسبة', groupEn: 'Accounting', typeLabelAr: 'عملة', typeLabelEn: 'Currency' },
          { key: 'payment_term', labelAr: 'شروط الدفع', labelEn: 'Payment Terms', groupAr: 'المحاسبة', groupEn: 'Accounting', typeLabelAr: 'ربط بشروط الدفع', typeLabelEn: 'Payment Term Link' },
          { key: 'tax_number', labelAr: 'الرقم الضريبي', labelEn: 'Tax Registration No.', groupAr: 'البيانات الضريبية', groupEn: 'Tax Info', typeLabelAr: 'نص', typeLabelEn: 'Text' },
        ],
      },
      {
        id: 'local_vendors',
        sectionId: 'vendors',
        labelAr: 'الموردون المحليون',
        labelEn: 'Local Vendors',
        descriptionAr: 'تصفية سجل الموردين الموحد لعرض الموردين المحليين ومقدمي الخدمات الداخلية.',
        descriptionEn: 'Filtered view of the shared vendor register showing local suppliers and domestic service providers.',
        implemented: true,
        linkedEntityAr: 'نفس سجل الموردين الموحد (محلي)',
        linkedEntityEn: 'Shared vendor register (Local filter)',
        columns: [
          { key: 'code', labelAr: 'الرمز', labelEn: 'Code' },
          { key: 'name', labelAr: 'اسم المورد', labelEn: 'Vendor Name' },
          { key: 'tax', labelAr: 'الرقم الضريبي', labelEn: 'Tax No.' },
          { key: 'city', labelAr: 'المدينة', labelEn: 'City' },
          { key: 'terms', labelAr: 'شروط الدفع', labelEn: 'Payment Terms' },
          { key: 'balance', labelAr: 'الرصيد', labelEn: 'Balance' },
        ],
      },
      {
        id: 'external_vendors',
        sectionId: 'vendors',
        labelAr: 'الموردون الخارجيون',
        labelEn: 'External Vendors',
        descriptionAr: 'الموردون الدوليون والمصانع الخارجية المرتبطون بالعملات الأجنبية والشحن الخارجي.',
        descriptionEn: 'International vendors and overseas factories linked to foreign currencies and external freight.',
        implemented: true,
        linkedEntityAr: 'نفس سجل الموردين الموحد (خارجي)',
        linkedEntityEn: 'Shared vendor register (External filter)',
        columns: [
          { key: 'code', labelAr: 'الرمز', labelEn: 'Code' },
          { key: 'name', labelAr: 'اسم المورد', labelEn: 'Vendor Name' },
          { key: 'country', labelAr: 'الدولة', labelEn: 'Country' },
          { key: 'currency', labelAr: 'العملة', labelEn: 'Currency' },
          { key: 'incoterm', labelAr: 'شروط التسليم', labelEn: 'Incoterms' },
          { key: 'balance', labelAr: 'الرصيد القائم', labelEn: 'Outstanding' },
        ],
      },
      {
        id: 'vendor_transactions',
        sectionId: 'vendors',
        labelAr: 'حركات الموردين',
        labelEn: 'Vendor Transactions',
        descriptionAr: 'سجل حركات الموردين (مسودات) للأرصدة الافتتاحية والفواتير الدائنة والإشعارات المدينة والدفعات المقدمة.',
        descriptionEn: 'Draft vendor transaction register for opening balances, supplier invoices (credit), debits, and deposits.',
        implemented: true,
        linkedEntityAr: 'سجل مسودات بانتظار محرك القيود المزدوجة',
        linkedEntityEn: 'Draft register awaiting double-entry journal engine',
        columns: [
          { key: 'ref', labelAr: 'المرجع', labelEn: 'Reference' },
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date' },
          { key: 'vendor', labelAr: 'المورد', labelEn: 'Vendor' },
          { key: 'type', labelAr: 'نوع الحركة', labelEn: 'Type' },
          { key: 'due_date', labelAr: 'الاستحقاق', labelEn: 'Due Date' },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        ],
      },
      {
        id: 'vendor_statements',
        sectionId: 'vendors',
        labelAr: 'كشوف حسابات الموردين',
        labelEn: 'Vendor Statements',
        descriptionAr: 'كشف حساب تفصيلي مستخرج مباشرة من القيود المرحّلة والتسويات المعتمدة.',
        descriptionEn: 'Detailed account statements generated directly from posted journal entries and reconciliations.',
        implemented: true,
        linkedEntityAr: 'مستخرج من دفتر الأستاذ العام',
        linkedEntityEn: 'Derived from unified General Ledger',
        columns: [
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date' },
          { key: 'entry', labelAr: 'رقم القيد', labelEn: 'Journal Entry' },
          { key: 'description', labelAr: 'البيان', labelEn: 'Description' },
          { key: 'debit', labelAr: 'مدين', labelEn: 'Debit' },
          { key: 'credit', labelAr: 'دائن', labelEn: 'Credit' },
          { key: 'balance', labelAr: 'الرصيد التراكمي', labelEn: 'Running Balance' },
        ],
      },
      {
        id: 'vendor_aging',
        sectionId: 'vendors',
        labelAr: 'أعمار ذمم الموردين',
        labelEn: 'Vendor Aging',
        descriptionAr: 'تحليل أعمار المستحقات حسب فترات الاستحقاق (جاري، 30، 60، 90، +90 يوماً).',
        descriptionEn: 'Payables aging breakdown by due buckets (Current, 1–30, 31–60, 61–90, 90+ days).',
        columns: [
          { key: 'vendor', labelAr: 'المورد', labelEn: 'Vendor' },
          { key: 'current', labelAr: 'جاري', labelEn: 'Current' },
          { key: 'd30', labelAr: '1–30 يوماً', labelEn: '1–30 Days' },
          { key: 'd60', labelAr: '31–60 يوماً', labelEn: '31–60 Days' },
          { key: 'd90', labelAr: '61–90 يوماً', labelEn: '61–90 Days' },
          { key: 'over90', labelAr: 'أكثر من 90', labelEn: '90+ Days' },
          { key: 'total', labelAr: 'الإجمالي', labelEn: 'Total' },
        ],
      },
      {
        id: 'vendor_outstanding_balances',
        sectionId: 'vendors',
        labelAr: 'الأرصدة القائمة',
        labelEn: 'Outstanding Balances',
        descriptionAr: 'ملخص الأرصدة المفتوحة المستحقة للموردين حسب العملة والفرع.',
        descriptionEn: 'Summary of open balances owed to vendors by currency and branch.',
        columns: [
          { key: 'vendor', labelAr: 'المورد', labelEn: 'Vendor' },
          { key: 'branch', labelAr: 'الفرع', labelEn: 'Branch' },
          { key: 'currency', labelAr: 'العملة', labelEn: 'Currency' },
          { key: 'open_bills', labelAr: 'الفواتير المفتوحة', labelEn: 'Open Bills' },
          { key: 'due_amount', labelAr: 'المبلغ المستحق', labelEn: 'Outstanding' },
        ],
      },
    ],
  },
  {
    id: 'external_freight',
    labelAr: 'الشحن الخارجي',
    labelEn: 'External Freight',
    items: [
      {
        id: 'freight_transactions',
        sectionId: 'external_freight',
        labelAr: 'حركات الشحن الخارجي',
        labelEn: 'Freight Transactions',
        descriptionAr: 'ملفات الشحن المرتبطة مباشرة بالقيود المحاسبية والمصانع ووكلاء الشحن.',
        descriptionEn: 'Freight shipment transactions linked directly to accounting entries, factories, and shipping agents.',
        linkedEntityAr: 'مربوطة بالمحاسبة الموحدة والمدفوعات',
        linkedEntityEn: 'Linked to unified Accounting & Payments',
        columns: [
          { key: 'file_no', labelAr: 'رقم الملف', labelEn: 'File No.' },
          { key: 'bl', labelAr: 'رقم البوليصة', labelEn: 'Bill of Lading' },
          { key: 'factory', labelAr: 'المصنع / المورد', labelEn: 'Factory / Vendor' },
          { key: 'agent', labelAr: 'وكيل الشحن', labelEn: 'Shipping Agent' },
          { key: 'eta', labelAr: 'تاريخ الوصول', labelEn: 'ETA' },
          { key: 'amount', labelAr: 'التكلفة', labelEn: 'Freight Cost' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        ],
        formFields: [
          { key: 'file_no', labelAr: 'رقم ملف الشحنة', labelEn: 'Shipment File No.', groupAr: 'بيانات الشحنة', groupEn: 'Shipment Info', typeLabelAr: 'تسلسل تلقائي', typeLabelEn: 'Sequence' },
          { key: 'bl_number', labelAr: 'رقم بوليصة الشحن', labelEn: 'Bill of Lading No.', groupAr: 'بيانات الشحنة', groupEn: 'Shipment Info', typeLabelAr: 'نص', typeLabelEn: 'Text' },
          { key: 'shipping_agent', labelAr: 'وكيل الشحن', labelEn: 'Shipping Agent', groupAr: 'الأطراف', groupEn: 'Partners', typeLabelAr: 'ربط بسجل الشركاء', typeLabelEn: 'Shared Partner Link' },
          { key: 'factory', labelAr: 'المصنع', labelEn: 'Factory', groupAr: 'الأطراف', groupEn: 'Partners', typeLabelAr: 'ربط بسجل الشركاء', typeLabelEn: 'Shared Partner Link' },
          { key: 'currency', labelAr: 'العملة', labelEn: 'Currency', groupAr: 'المحاسبة', groupEn: 'Accounting', typeLabelAr: 'عملة', typeLabelEn: 'Currency' },
          { key: 'journal_entry', labelAr: 'القيد المحاسبي المرتبط', labelEn: 'Linked Journal Entry', groupAr: 'المحاسبة', groupEn: 'Accounting', typeLabelAr: 'ربط تلقائي بالمحاسبة', typeLabelEn: 'Auto Accounting Link' },
          { key: 'due_date', labelAr: 'تاريخ الاستحقاق', labelEn: 'Due Date', groupAr: 'المحاسبة', groupEn: 'Accounting', typeLabelAr: 'تاريخ', typeLabelEn: 'Date' },
          { key: 'branch', labelAr: 'الفرع المستلم', labelEn: 'Receiving Branch', groupAr: 'المحاسبة', groupEn: 'Accounting', typeLabelAr: 'ربط بالفروع', typeLabelEn: 'Branch Link' },
        ],
      },
      {
        id: 'shipping_agents',
        sectionId: 'external_freight',
        labelAr: 'وكلاء الشحن',
        labelEn: 'Shipping Agents',
        descriptionAr: 'دليل وكلاء الشحن البحري والجوي المرتبطين بسجل الشركاء الموحد.',
        descriptionEn: 'Directory of sea and air shipping agents linked to the shared partner register.',
        columns: [
          { key: 'code', labelAr: 'الرمز', labelEn: 'Code' },
          { key: 'agent', labelAr: 'وكيل الشحن', labelEn: 'Shipping Agent' },
          { key: 'country', labelAr: 'الدولة', labelEn: 'Country' },
          { key: 'currency', labelAr: 'العملة', labelEn: 'Currency' },
          { key: 'balance', labelAr: 'الرصيد القائم', labelEn: 'Balance' },
        ],
      },
      {
        id: 'factories',
        sectionId: 'external_freight',
        labelAr: 'المصانع',
        labelEn: 'Factories',
        descriptionAr: 'سجل المصانع الخارجية المرتبطة بالموردين وبوالص الشحن.',
        descriptionEn: 'Overseas factories linked to external vendor accounts and bills of lading.',
        columns: [
          { key: 'code', labelAr: 'الرمز', labelEn: 'Code' },
          { key: 'factory', labelAr: 'اسم المصنع', labelEn: 'Factory Name' },
          { key: 'country', labelAr: 'البلد / الميناء', labelEn: 'Country / Port' },
          { key: 'vendor', labelAr: 'المورد المرتبط', labelEn: 'Linked Vendor' },
        ],
      },
      {
        id: 'bills_of_lading',
        sectionId: 'external_freight',
        labelAr: 'بوالص الشحن',
        labelEn: 'Bills of Lading',
        descriptionAr: 'سجل بوالص الشحن (B/L) ومستندات الشحن ومطابقتها مع الفواتير.',
        descriptionEn: 'Bills of lading (B/L) register matched against freight bills and customs records.',
        columns: [
          { key: 'bl_no', labelAr: 'رقم البوليصة', labelEn: 'B/L Number' },
          { key: 'vessel', labelAr: 'السفينة / الرحلة', labelEn: 'Vessel / Voyage' },
          { key: 'pol', labelAr: 'ميناء الشحن', labelEn: 'Port of Loading' },
          { key: 'pod', labelAr: 'ميناء الوصول', labelEn: 'Port of Discharge' },
          { key: 'date', labelAr: 'تاريخ البوليصة', labelEn: 'Issue Date' },
        ],
      },
      {
        id: 'container_details',
        sectionId: 'external_freight',
        labelAr: 'تفاصيل الحاويات',
        labelEn: 'Container Details',
        descriptionAr: 'أرقام الحاويات ومقاساتها وأوزانها وحالة الإفراج الجمركي.',
        descriptionEn: 'Container numbers, sizes, weights, and customs release status.',
        columns: [
          { key: 'container_no', labelAr: 'رقم الحاوية', labelEn: 'Container No.' },
          { key: 'size', labelAr: 'المقاس / النوع', labelEn: 'Size / Type' },
          { key: 'bl', labelAr: 'البوليصة', labelEn: 'B/L Ref' },
          { key: 'weight', labelAr: 'الوزن', labelEn: 'Weight' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        ],
      },
      {
        id: 'freight_payments',
        sectionId: 'external_freight',
        labelAr: 'مدفوعات الشحن',
        labelEn: 'Freight Payments',
        descriptionAr: 'عرض المدفوعات المخصصة لملفات الشحن ضمن نفس محرك المدفوعات الموحد.',
        descriptionEn: 'Payments allocated to freight transactions within the unified payments engine.',
        linkedEntityAr: 'متكاملة مع قسم المدفوعات الموحد',
        linkedEntityEn: 'Integrated with unified Payments engine',
        columns: [
          { key: 'ref', labelAr: 'رقم السند', labelEn: 'Payment Ref' },
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date' },
          { key: 'agent', labelAr: 'وكيل الشحن', labelEn: 'Shipping Agent' },
          { key: 'bl', labelAr: 'البوليصة', labelEn: 'B/L Ref' },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount' },
        ],
      },
      {
        id: 'freight_statements',
        sectionId: 'external_freight',
        labelAr: 'كشوف حسابات الشحن',
        labelEn: 'Freight Statements',
        descriptionAr: 'كشوف حسابات وكلاء الشحن وملفات الشحن مستخرجة من دفتر الأستاذ العام.',
        descriptionEn: 'Freight agent and shipment statements derived directly from the general ledger.',
        columns: [
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date' },
          { key: 'ref', labelAr: 'المرجع', labelEn: 'Reference' },
          { key: 'agent', labelAr: 'الوكيل', labelEn: 'Agent' },
          { key: 'debit', labelAr: 'مدين', labelEn: 'Debit' },
          { key: 'credit', labelAr: 'دائن', labelEn: 'Credit' },
          { key: 'balance', labelAr: 'الرصيد', labelEn: 'Balance' },
        ],
      },
      {
        id: 'freight_due_dates',
        sectionId: 'external_freight',
        labelAr: 'تواريخ الاستحقاق',
        labelEn: 'Due Dates',
        descriptionAr: 'متابعة مواعيد استحقاق مصاريف الشحن والفواتير المرتبطة لتفادي غرامات التأخير.',
        descriptionEn: 'Track upcoming and overdue freight payment due dates to prevent demurrage.',
        columns: [
          { key: 'file_no', labelAr: 'ملف الشحنة', labelEn: 'File No.' },
          { key: 'agent', labelAr: 'الوكيل', labelEn: 'Agent' },
          { key: 'due_date', labelAr: 'تاريخ الاستحقاق', labelEn: 'Due Date' },
          { key: 'days', labelAr: 'المتبقي / المتأخر', labelEn: 'Days Remaining' },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount' },
        ],
      },
    ],
  },
  {
    id: 'payments',
    labelAr: 'المدفوعات',
    labelEn: 'Payments',
    items: [
      {
        id: 'vendor_payments',
        sectionId: 'payments',
        labelAr: 'مدفوعات الموردين',
        labelEn: 'Vendor Payments',
        descriptionAr: 'سندات صرف الموردين المحليين والخارجيين ضمن محرك مدفوعات موحد.',
        descriptionEn: 'Outgoing payment vouchers for local and external vendors inside one payments engine.',
        implemented: true,
        columns: [
          { key: 'voucher', labelAr: 'رقم السند', labelEn: 'Voucher No.' },
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date' },
          { key: 'vendor', labelAr: 'المورد', labelEn: 'Vendor' },
          { key: 'method', labelAr: 'طريقة الدفع', labelEn: 'Method' },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        ],
      },
      {
        id: 'payment_freight_payments',
        sectionId: 'payments',
        labelAr: 'مدفوعات الشحن',
        labelEn: 'Freight Payments',
        descriptionAr: 'مدفوعات وكلاء الشحن والتخليص الجمركي المربوطة بملفات الشحن والقيود.',
        descriptionEn: 'Payments to shipping agents and customs brokers linked to freight files and ledger entries.',
        columns: [
          { key: 'voucher', labelAr: 'رقم السند', labelEn: 'Voucher No.' },
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date' },
          { key: 'agent', labelAr: 'وكيل الشحن', labelEn: 'Shipping Agent' },
          { key: 'bl', labelAr: 'مرجع الشحنة', labelEn: 'Shipment Ref' },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount' },
        ],
      },
      {
        id: 'advance_payments',
        sectionId: 'payments',
        labelAr: 'الدفعات المقدمة',
        labelEn: 'Advance Payments',
        descriptionAr: 'إدارة الدفعات المقدمة للمصانع والموردين قبل إصدار الفواتير النهائية.',
        descriptionEn: 'Manage advance payments issued to factories and vendors prior to final billing.',
        columns: [
          { key: 'ref', labelAr: 'المرجع', labelEn: 'Reference' },
          { key: 'partner', labelAr: 'الطرف', labelEn: 'Partner' },
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date' },
          { key: 'original', labelAr: 'المبلغ المدفوع', labelEn: 'Paid Amount' },
          { key: 'remaining', labelAr: 'المتبقي للتخصيص', labelEn: 'Unallocated' },
        ],
      },
      {
        id: 'payment_allocations',
        sectionId: 'payments',
        labelAr: 'تخصيص الدفعات',
        labelEn: 'Payment Allocations',
        descriptionAr: 'تخصيص المدفوعات الكلية والجزئية على فواتير الموردين والشحن الخارجي.',
        descriptionEn: 'Allocate full or partial payments against vendor bills and freight invoices.',
        columns: [
          { key: 'payment', labelAr: 'السند', labelEn: 'Payment' },
          { key: 'invoice', labelAr: 'الفاتورة', labelEn: 'Bill / Invoice' },
          { key: 'currency', labelAr: 'العملة', labelEn: 'Currency' },
          { key: 'allocated', labelAr: 'المبلغ المخصص', labelEn: 'Allocated Amount' },
          { key: 'date', labelAr: 'تاريخ التخصيص', labelEn: 'Allocation Date' },
        ],
      },
      {
        id: 'payment_reconciliation',
        sectionId: 'payments',
        labelAr: 'التسوية والمطابقة',
        labelEn: 'Reconciliation',
        descriptionAr: 'مطابقة السندات والدفعات مع كشوف البنوك وقيود دفتر الأستاذ.',
        descriptionEn: 'Match payments and vouchers against bank statements and general ledger entries.',
        implemented: true,
        columns: [
          { key: 'ref', labelAr: 'المرجع', labelEn: 'Reference' },
          { key: 'journal', labelAr: 'اليومية', labelEn: 'Journal' },
          { key: 'statement_line', labelAr: 'سطر الكشف', labelEn: 'Statement Line' },
          { key: 'matched_amount', labelAr: 'المبلغ المطابق', labelEn: 'Matched Amount' },
          { key: 'status', labelAr: 'حالة المطابقة', labelEn: 'Status' },
        ],
      },
    ],
  },
  {
    id: 'cheques',
    labelAr: 'الشيكات',
    labelEn: 'Cheques',
    items: [
      {
        id: 'received_cheques',
        sectionId: 'cheques',
        labelAr: 'الشيكات الواردة',
        labelEn: 'Received Cheques',
        descriptionAr: 'تسجيل ومتابعة الشيكات المستلمة ومراحل إيداعها وتحصيلها.',
        descriptionEn: 'Register and track incoming cheques across deposit and collection stages.',
        columns: [
          { key: 'cheque_no', labelAr: 'رقم الشيك', labelEn: 'Cheque No.' },
          { key: 'bank', labelAr: 'البنك', labelEn: 'Bank' },
          { key: 'drawer', labelAr: 'الساحب', labelEn: 'Drawer' },
          { key: 'maturity', labelAr: 'تاريخ الاستحقاق', labelEn: 'Maturity Date' },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        ],
      },
      {
        id: 'issued_cheques',
        sectionId: 'cheques',
        labelAr: 'الشيكات الصادرة',
        labelEn: 'Issued Cheques',
        descriptionAr: 'إدارة الشيكات الصادرة للموردين ووكلاء الشحن وتواريخ صرفها.',
        descriptionEn: 'Track cheques issued to vendors and shipping agents until clearance.',
        columns: [
          { key: 'cheque_no', labelAr: 'رقم الشيك', labelEn: 'Cheque No.' },
          { key: 'bank', labelAr: 'البنك المسحوب عليه', labelEn: 'Issuing Bank' },
          { key: 'beneficiary', labelAr: 'المستفيد', labelEn: 'Beneficiary' },
          { key: 'maturity', labelAr: 'تاريخ الاستحقاق', labelEn: 'Maturity Date' },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        ],
      },
      {
        id: 'cheque_register',
        sectionId: 'cheques',
        labelAr: 'سجل الشيكات الموحد',
        labelEn: 'Cheque Register',
        descriptionAr: 'سجل شامل لكافة الشيكات الواردة والصادرة وحالتها المحاسبية.',
        descriptionEn: 'Unified register of all received and issued cheques with accounting status.',
        columns: [
          { key: 'cheque_no', labelAr: 'رقم الشيك', labelEn: 'Cheque No.' },
          { key: 'direction', labelAr: 'النوع', labelEn: 'Direction' },
          { key: 'partner', labelAr: 'الطرف', labelEn: 'Partner' },
          { key: 'bank', labelAr: 'البنك', labelEn: 'Bank' },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        ],
      },
      {
        id: 'cheque_maturity',
        sectionId: 'cheques',
        labelAr: 'استحقاق الشيكات',
        labelEn: 'Cheque Maturity',
        descriptionAr: 'جدول زمني لمواعيد استحقاق الشيكات القادمة والمتأخرة.',
        descriptionEn: 'Schedule of upcoming and overdue cheque maturity dates.',
        columns: [
          { key: 'maturity', labelAr: 'تاريخ الاستحقاق', labelEn: 'Maturity Date' },
          { key: 'cheque_no', labelAr: 'رقم الشيك', labelEn: 'Cheque No.' },
          { key: 'direction', labelAr: 'وارد / صادر', labelEn: 'Type' },
          { key: 'partner', labelAr: 'الطرف', labelEn: 'Partner' },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount' },
        ],
      },
    ],
  },
  {
    id: 'accounting',
    labelAr: 'الحسابات',
    labelEn: 'Accounting',
    items: [
      {
        id: 'chart_of_accounts',
        sectionId: 'accounting',
        labelAr: 'دليل الحسابات',
        labelEn: 'Chart of Accounts',
        descriptionAr: 'الهيكل الشجري الموحد للأصول والالتزامات وحقوق الملكية والإيرادات والمصروفات.',
        descriptionEn: 'Unified hierarchical structure for assets, liabilities, equity, income, and expenses.',
        implemented: true,
        columns: [
          { key: 'code', labelAr: 'رمز الحساب', labelEn: 'Account Code' },
          { key: 'name', labelAr: 'اسم الحساب', labelEn: 'Account Name' },
          { key: 'type', labelAr: 'النوع', labelEn: 'Type' },
          { key: 'currency', labelAr: 'العملة', labelEn: 'Currency' },
          { key: 'reconcile', labelAr: 'قابل للتسوية', labelEn: 'Allow Reconciliation' },
        ],
      },
      {
        id: 'journal_entries',
        sectionId: 'accounting',
        labelAr: 'القيود اليومية',
        labelEn: 'Journal Entries',
        descriptionAr: 'جميع القيود المحاسبية اليدوية والتلقائية الناتجة عن الموردين والشحن والمدفوعات.',
        descriptionEn: 'All manual and automated journal entries generated from vendors, freight, and payments.',
        implemented: true,
        columns: [
          { key: 'entry_no', labelAr: 'رقم القيد', labelEn: 'Entry No.' },
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date' },
          { key: 'journal', labelAr: 'اليومية', labelEn: 'Journal' },
          { key: 'partner', labelAr: 'الطرف', labelEn: 'Partner' },
          { key: 'total', labelAr: 'الإجمالي', labelEn: 'Total' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        ],
      },
      {
        id: 'journals',
        sectionId: 'accounting',
        labelAr: 'اليوميات',
        labelEn: 'Journals',
        descriptionAr: 'تهيئة دفاتر اليومية (مشتريات، شحن خارجي، بنوك، نقدية، عمليات متنوعة).',
        descriptionEn: 'Configure accounting journals (purchases, external freight, bank, cash, miscellaneous).',
        implemented: true,
        columns: [
          { key: 'code', labelAr: 'الرمز', labelEn: 'Code' },
          { key: 'name', labelAr: 'اسم اليومية', labelEn: 'Journal Name' },
          { key: 'type', labelAr: 'النوع', labelEn: 'Type' },
          { key: 'default_account', labelAr: 'الحساب الافتراضي', labelEn: 'Default Account' },
        ],
      },
      {
        id: 'general_ledger',
        sectionId: 'accounting',
        labelAr: 'دفتر الأستاذ العام',
        labelEn: 'General Ledger',
        descriptionAr: 'عرض كامل الحركات المرحلة على كل حساب ضمن محرك المحاسبة الموحد.',
        descriptionEn: 'Complete view of all posted lines per account inside the unified accounting engine.',
        implemented: true,
        columns: [
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date' },
          { key: 'account', labelAr: 'الحساب', labelEn: 'Account' },
          { key: 'entry', labelAr: 'القيد', labelEn: 'Journal Entry' },
          { key: 'partner', labelAr: 'الطرف', labelEn: 'Partner' },
          { key: 'debit', labelAr: 'مدين', labelEn: 'Debit' },
          { key: 'credit', labelAr: 'دائن', labelEn: 'Credit' },
          { key: 'balance', labelAr: 'الرصيد', labelEn: 'Balance' },
        ],
      },
      {
        id: 'accounting_reconciliation',
        sectionId: 'accounting',
        labelAr: 'التسوية المحاسبية',
        labelEn: 'Reconciliation',
        descriptionAr: 'تسوية الحسابات الوسيطة وحسابات الموردين والشحن والبنوك.',
        descriptionEn: 'Reconcile clearing accounts, vendor payables, freight payables, and bank accounts.',
        implemented: true,
        columns: [
          { key: 'account', labelAr: 'الحساب', labelEn: 'Account' },
          { key: 'partner', labelAr: 'الطرف', labelEn: 'Partner' },
          { key: 'unreconciled', labelAr: 'بنود غير مسوّاة', labelEn: 'Unreconciled Lines' },
          { key: 'difference', labelAr: 'الفرق', labelEn: 'Difference' },
        ],
      },
    ],
  },
  {
    id: 'reporting',
    labelAr: 'التقارير',
    labelEn: 'Reporting',
    items: [
      {
        id: 'report_vendor_statements',
        sectionId: 'reporting',
        labelAr: 'كشوف حسابات الموردين',
        labelEn: 'Vendor Statements',
        descriptionAr: 'تقارير كشوف الحسابات المجمّعة والتفصيلية للموردين المحليين والخارجيين.',
        descriptionEn: 'Detailed and summary account statements for local and external vendors.',
      },
      {
        id: 'report_freight_statements',
        sectionId: 'reporting',
        labelAr: 'كشوف حسابات الشحن',
        labelEn: 'Freight Statements',
        descriptionAr: 'تقارير تكاليف وأرصدة وكلاء الشحن وملفات الشحن الخارجي.',
        descriptionEn: 'Cost and balance statements for shipping agents and external freight files.',
      },
      {
        id: 'trial_balance',
        sectionId: 'reporting',
        labelAr: 'ميزان المراجعة',
        labelEn: 'Trial Balance',
        descriptionAr: 'أرصدة افتتاحية وحركات الفترة وأرصدة ختامية لكافة الحسابات.',
        descriptionEn: 'Opening balances, period movements, and closing balances across all accounts.',
      },
      {
        id: 'balance_sheet',
        sectionId: 'reporting',
        labelAr: 'الميزانية العمومية',
        labelEn: 'Balance Sheet',
        descriptionAr: 'بيان المركز المالي (الأصول والالتزامات وحقوق الملكية).',
        descriptionEn: 'Statement of financial position covering assets, liabilities, and equity.',
      },
      {
        id: 'profit_and_loss',
        sectionId: 'reporting',
        labelAr: 'الأرباح والخسائر',
        labelEn: 'Profit and Loss',
        descriptionAr: 'قائمة الدخل والإيرادات والمصروفات وصافي الربح للفترة المحددة.',
        descriptionEn: 'Income statement summarizing revenues, expenses, and net profit by period.',
      },
      {
        id: 'payment_reports',
        sectionId: 'reporting',
        labelAr: 'تقارير المدفوعات',
        labelEn: 'Payment Reports',
        descriptionAr: 'تحليل المدفوعات الصادرة والواردة حسب الطريقة والعملة والفرع.',
        descriptionEn: 'Analysis of outgoing and incoming payments by method, currency, and branch.',
      },
      {
        id: 'due_date_reports',
        sectionId: 'reporting',
        labelAr: 'تقارير تواريخ الاستحقاق',
        labelEn: 'Due Date Reports',
        descriptionAr: 'تقرير موحد للدفعات المستحقة والمتأخرة للموردين والشحن والشيكات.',
        descriptionEn: 'Unified report of upcoming and overdue obligations across vendors, freight, and cheques.',
      },
    ],
  },
  {
    id: 'configuration',
    labelAr: 'الإعدادات',
    labelEn: 'Configuration',
    items: [
      {
        id: 'config_company',
        sectionId: 'configuration',
        labelAr: 'الشركة',
        labelEn: 'Company',
        descriptionAr: 'البيانات القانونية، العملة الأساسية، وبداية السنة المالية.',
        descriptionEn: 'Legal details, base currency, and fiscal year configuration.',
        implemented: true,
        settingsTab: 'company',
      },
      {
        id: 'config_branches',
        sectionId: 'configuration',
        labelAr: 'الفروع',
        labelEn: 'Branches',
        descriptionAr: 'إدارة المقر الرئيسي والفروع التشغيلية.',
        descriptionEn: 'Manage headquarters and operating branches.',
        implemented: true,
        settingsTab: 'branches',
      },
      {
        id: 'config_users',
        sectionId: 'configuration',
        labelAr: 'المستخدمون',
        labelEn: 'Users',
        descriptionAr: 'إدارة حسابات المستخدمين والدعوات المسبقة.',
        descriptionEn: 'Manage user accounts and pre-authorized invitations.',
        implemented: true,
        settingsTab: 'users',
      },
      {
        id: 'config_roles',
        sectionId: 'configuration',
        labelAr: 'الأدوار والصلاحيات',
        labelEn: 'Roles',
        descriptionAr: 'إدارة الأدوار ومصفوفة الصلاحيات.',
        descriptionEn: 'Manage roles and module-level permissions.',
        implemented: true,
        settingsTab: 'roles',
      },
      {
        id: 'config_currencies',
        sectionId: 'configuration',
        labelAr: 'العملات وأسعار الصرف',
        labelEn: 'Currencies',
        descriptionAr: 'تعريف العملات الأجنبية وسجل أسعار الصرف التاريخية.',
        descriptionEn: 'Configure foreign currencies and historical exchange rates.',
        columns: [
          { key: 'code', labelAr: 'الرمز', labelEn: 'Code' },
          { key: 'name', labelAr: 'العملة', labelEn: 'Currency' },
          { key: 'symbol', labelAr: 'الرمز المختصر', labelEn: 'Symbol' },
          { key: 'rate', labelAr: 'سعر الصرف', labelEn: 'Exchange Rate' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        ],
      },
      {
        id: 'config_payment_terms',
        sectionId: 'configuration',
        labelAr: 'شروط الدفع',
        labelEn: 'Payment Terms',
        descriptionAr: 'جداول استحقاق الدفع للموردين المحليين والخارجيين ووكلاء الشحن.',
        descriptionEn: 'Payment due schedules for local vendors, external vendors, and freight agents.',
        columns: [
          { key: 'name', labelAr: 'الاسم', labelEn: 'Term Name' },
          { key: 'days', labelAr: 'عدد الأيام', labelEn: 'Due Days' },
          { key: 'lines', labelAr: 'الدفعات', labelEn: 'Installments' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        ],
      },
      {
        id: 'config_accounting_settings',
        sectionId: 'configuration',
        labelAr: 'إعدادات المحاسبة',
        labelEn: 'Accounting Settings',
        descriptionAr: 'ربط الحسابات الافتراضية للموردين والشحن وفروقات العملة والضرائب.',
        descriptionEn: 'Configure default accounts for vendors, freight, FX differences, and taxes.',
        formFields: [
          { key: 'default_payable', labelAr: 'حساب الموردين الافتراضي', labelEn: 'Default Payable Account', groupAr: 'الحسابات الافتراضية', groupEn: 'Default Accounts', typeLabelAr: 'دليل الحسابات', typeLabelEn: 'Account Link' },
          { key: 'default_freight', labelAr: 'حساب الشحن الخارجي', labelEn: 'Default Freight Account', groupAr: 'الحسابات الافتراضية', groupEn: 'Default Accounts', typeLabelAr: 'دليل الحسابات', typeLabelEn: 'Account Link' },
          { key: 'fx_gain_loss', labelAr: 'حساب فروقات العملة', labelEn: 'FX Gain/Loss Account', groupAr: 'العملات', groupEn: 'Currencies', typeLabelAr: 'دليل الحسابات', typeLabelEn: 'Account Link' },
          { key: 'fiscal_lock_date', labelAr: 'تاريخ إقفال الفترة', labelEn: 'Fiscal Lock Date', groupAr: 'الرقابة', groupEn: 'Controls', typeLabelAr: 'تاريخ', typeLabelEn: 'Date' },
        ],
      },
    ],
  },
];

export const ALL_ACCOUNTING_ITEMS: AccountingNavItem[] = ACCOUNTING_SECTIONS.flatMap(
  (s) => s.items,
);

export function findAccountingItem(itemId: string): AccountingNavItem {
  return (
    ALL_ACCOUNTING_ITEMS.find((item) => item.id === itemId) ??
    ACCOUNTING_SECTIONS[0]!.items[0]!
  );
}

export function findAccountingSection(sectionId: AccountingSectionId): AccountingSection {
  return (
    ACCOUNTING_SECTIONS.find((s) => s.id === sectionId) ?? ACCOUNTING_SECTIONS[0]!
  );
}

export function getAppLabel(lang: AppLanguage, appId: AppId): string {
  if (appId === 'accounting') return lang === 'ar' ? 'المحاسبة' : 'Accounting';
  return lang === 'ar' ? 'الإعدادات' : 'Settings';
}
