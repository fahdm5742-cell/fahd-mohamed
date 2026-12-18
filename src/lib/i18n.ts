import type { AppLanguage, ModuleId, PermissionAction, SettingsTab } from '../shared/types.ts';

export interface ModuleMeta {
  id: ModuleId;
  nameAr: string;
  nameEn: string;
  shortDescAr: string;
  shortDescEn: string;
  implemented: boolean;
  group: 'overview' | 'operations' | 'admin';
  plannedFeaturesAr: string[];
  plannedFeaturesEn: string[];
}

export const MODULE_METADATA: Record<ModuleId, ModuleMeta> = {
  dashboard: {
    id: 'dashboard',
    nameAr: 'لوحة التحكم',
    nameEn: 'Dashboard',
    shortDescAr: 'نظرة عامة على جاهزية النظام وإعداد الشركة والوصول السريع للوحدات.',
    shortDescEn: 'System readiness overview, organization setup status, and quick module access.',
    implemented: true,
    group: 'overview',
    plannedFeaturesAr: [],
    plannedFeaturesEn: [],
  },
  accounting: {
    id: 'accounting',
    nameAr: 'المحاسبة',
    nameEn: 'Accounting',
    shortDescAr: 'دليل الحسابات، القيود اليومية، مراكز التكلفة، وإقفال الفترات المالية.',
    shortDescEn: 'Chart of accounts, journal entries, cost centers, and fiscal period closing.',
    implemented: false,
    group: 'operations',
    plannedFeaturesAr: [
      'دليل حسابات متعدد المستويات ومتعدد العملات',
      'إدارة القيود اليومية ومسارات الاعتماد والمراجعة',
      'مراكز التكلفة وربطها بالفروع وملفات الشحن',
      'إدارة الفترات المالية وإجراءات الإقفال السنوي',
    ],
    plannedFeaturesEn: [
      'Multi-level, multi-currency chart of accounts',
      'Journal entries with review and approval workflows',
      'Cost centers linked to branches and freight files',
      'Fiscal period management and year-end closing',
    ],
  },
  external_suppliers: {
    id: 'external_suppliers',
    nameAr: 'الموردون الخارجيون',
    nameEn: 'External Suppliers',
    shortDescAr: 'إدارة ملفات الموردين الدوليين والعقود والفواتير التجارية والعملات الأجنبية.',
    shortDescEn: 'International supplier profiles, contracts, commercial invoices, and foreign currencies.',
    implemented: false,
    group: 'operations',
    plannedFeaturesAr: [
      'سجل موحد للموردين الدوليين وبيانات البنوك والموانئ',
      'إدارة عقود التوريد وشروط التسليم الدولية (Incoterms)',
      'تتبع الفواتير التجارية وفروقات العملات الأجنبية',
      'ربط طلبات الشراء الخارجية بملفات الشحن والاعتمادات',
    ],
    plannedFeaturesEn: [
      'Unified directory for international suppliers and banking details',
      'Supply contracts and Incoterms management',
      'Commercial invoice tracking and FX exposure awareness',
      'Linking foreign purchase orders to freight files and LCs',
    ],
  },
  external_freight: {
    id: 'external_freight',
    nameAr: 'الشحن الخارجي',
    nameEn: 'External Freight',
    shortDescAr: 'متابعة الشحنات والحاويات وبوالص الشحن والتخليص الجمركي وتكاليف الوصول.',
    shortDescEn: 'Track shipments, containers, bills of lading, customs clearance, and landed costs.',
    implemented: false,
    group: 'operations',
    plannedFeaturesAr: [
      'ملفات شحن بحري وجوي وبري مع تتبع الحاويات',
      'أرشفة بوالص الشحن ومستندات التخليص الجمركي',
      'احتساب وتوزيع تكاليف الوصول (Landed Cost) على البضائع',
      'متابعة مراحل الشحنة من الميناء حتى الاستلام في الفرع',
    ],
    plannedFeaturesEn: [
      'Sea, air, and land freight files with container tracking',
      'Bill of lading and customs clearance document records',
      'Landed cost calculation and allocation across shipments',
      'Milestone tracking from port of loading to branch receipt',
    ],
  },
  customers: {
    id: 'customers',
    nameAr: 'العملاء',
    nameEn: 'Customers',
    shortDescAr: 'دليل العملاء التجاريين، حدود الائتمان، أوامر البيع، ومتابعة الذمم المدينة.',
    shortDescEn: 'Commercial customer directory, credit limits, sales orders, and receivables.',
    implemented: false,
    group: 'operations',
    plannedFeaturesAr: [
      'ملفات تعريف العملاء والبيانات الضريبية والتجارية',
      'سياسات الدفع وحدود الائتمان المعتمدة لكل عميل',
      'ربط فواتير المبيعات وأوامر التسليم بالفروع',
      'كشوف حسابات العملاء ومتابعة أعمار الديون',
    ],
    plannedFeaturesEn: [
      'Customer profiles with tax and commercial registrations',
      'Payment terms and approved credit limits per customer',
      'Sales invoicing and delivery linkage across branches',
      'Customer statements and aging follow-up',
    ],
  },
  vendors: {
    id: 'vendors',
    nameAr: 'الموردون المحليون',
    nameEn: 'Vendors',
    shortDescAr: 'إدارة الموردين المحليين، أوامر الشراء، الفواتير، والذمم الدائنة.',
    shortDescEn: 'Local vendor records, purchase orders, bills, and accounts payable.',
    implemented: false,
    group: 'operations',
    plannedFeaturesAr: [
      'سجل الموردين المحليين والبيانات الضريبية ومقدمي الخدمات',
      'أوامر الشراء المحلية واعتماد فواتير المشتريات',
      'متابعة مستحقات الموردين ومواعيد الاستحقاق',
      'ربط مصاريف التخليص والنقل الداخلي بالفواتير',
    ],
    plannedFeaturesEn: [
      'Directory of local suppliers and service providers',
      'Local purchase orders and vendor bill approvals',
      'Payables schedule and due-date tracking',
      'Linking local clearance and haulage expenses to bills',
    ],
  },
  payments: {
    id: 'payments',
    nameAr: 'المدفوعات',
    nameEn: 'Payments',
    shortDescAr: 'سندات القبض والصرف والتحويلات البنكية وتخصيص الدفعات متعدد العملات.',
    shortDescEn: 'Receipt and payment vouchers, bank transfers, and multi-currency allocations.',
    implemented: false,
    group: 'operations',
    plannedFeaturesAr: [
      'سندات قبض وصرف مرتبطة بالخزينة والحسابات البنكية',
      'تسجيل التحويلات البنكية الدولية والمحلية',
      'تخصيص الدفعات الجزئية والكاملة على الفواتير',
      'تسويات بنكية ومطابقة كشوف الحسابات',
    ],
    plannedFeaturesEn: [
      'Receipt and payment vouchers linked to cash and bank accounts',
      'International and domestic wire transfer tracking',
      'Partial and full invoice payment allocations',
      'Bank reconciliation workflows',
    ],
  },
  cheques: {
    id: 'cheques',
    nameAr: 'إدارة الشيكات',
    nameEn: 'Cheques Management',
    shortDescAr: 'متابعة الشيكات الصادرة والواردة وتواريخ الاستحقاق والتحصيل والمرتجعات.',
    shortDescEn: 'Track issued and received cheques, maturity dates, collection, and returns.',
    implemented: false,
    group: 'operations',
    plannedFeaturesAr: [
      'سجل الشيكات الواردة والصادرة وتواريخ الاستحقاق',
      'متابعة دورة الشيك: تحت التحصيل، محصّل، أو مرتجع',
      'إدارة التظهير والتعويضات والاستبدالات',
      'تنبيهات استحقاق الشيكات قبل موعد الصرف',
    ],
    plannedFeaturesEn: [
      'Register of incoming and outgoing post-dated cheques',
      'Lifecycle tracking: deposited, cleared, or returned',
      'Endorsement and replacement records',
      'Maturity reminders prior to due dates',
    ],
  },
  financial_reports: {
    id: 'financial_reports',
    nameAr: 'التقارير المالية',
    nameEn: 'Financial Reports',
    shortDescAr: 'ميزان المراجعة، قائمة الدخل، الميزانية العمومية، وتقارير التدفقات والأعمار.',
    shortDescEn: 'Trial balance, income statement, balance sheet, cash flow, and aging reports.',
    implemented: false,
    group: 'operations',
    plannedFeaturesAr: [
      'ميزان المراجعة التفصيلي والمجمع على مستوى الفروع',
      'قائمة الدخل والمركز المالي وفق الفترات المحاسبية',
      'تقارير التدفقات النقدية وأعمار ذمم العملاء والموردين',
      'تصدير التقارير المعتمدة بصيغ منظمة للطباعة والمراجعة',
    ],
    plannedFeaturesEn: [
      'Detailed and consolidated trial balance across branches',
      'Income statement and balance sheet by fiscal period',
      'Cash flow statements and AR/AP aging reports',
      'Structured export options for print and audit review',
    ],
  },
  settings: {
    id: 'settings',
    nameAr: 'الإعدادات',
    nameEn: 'Settings',
    shortDescAr: 'إعدادات الشركة، إدارة الفروع، المستخدمين، والأدوار والصلاحيات.',
    shortDescEn: 'Company profile, branches, users, and role-based permissions.',
    implemented: true,
    group: 'admin',
    plannedFeaturesAr: [],
    plannedFeaturesEn: [],
  },
};

export const SETTINGS_TABS: Array<{ id: SettingsTab; labelAr: string; labelEn: string }> = [
  { id: 'company', labelAr: 'إعدادات الشركة', labelEn: 'Company Settings' },
  { id: 'branches', labelAr: 'إدارة الفروع', labelEn: 'Branches' },
  { id: 'users', labelAr: 'إدارة المستخدمين', labelEn: 'Users' },
  { id: 'roles', labelAr: 'الأدوار والصلاحيات', labelEn: 'Roles & Permissions' },
];

export const ACTION_LABELS: Record<PermissionAction, { ar: string; en: string }> = {
  view: { ar: 'عرض', en: 'View' },
  create: { ar: 'إضافة', en: 'Create' },
  edit: { ar: 'تعديل', en: 'Edit' },
  delete: { ar: 'حذف', en: 'Delete' },
  approve: { ar: 'اعتماد', en: 'Approve' },
  export: { ar: 'تصدير', en: 'Export' },
};

export const MONTHS = [
  { value: 1, ar: 'يناير (1)', en: 'January (1)' },
  { value: 2, ar: 'فبراير (2)', en: 'February (2)' },
  { value: 3, ar: 'مارس (3)', en: 'March (3)' },
  { value: 4, ar: 'أبريل (4)', en: 'April (4)' },
  { value: 5, ar: 'مايو (5)', en: 'May (5)' },
  { value: 6, ar: 'يونيو (6)', en: 'June (6)' },
  { value: 7, ar: 'يوليو (7)', en: 'July (7)' },
  { value: 8, ar: 'أغسطس (8)', en: 'August (8)' },
  { value: 9, ar: 'سبتمبر (9)', en: 'September (9)' },
  { value: 10, ar: 'أكتوبر (10)', en: 'October (10)' },
  { value: 11, ar: 'نوفمبر (11)', en: 'November (11)' },
  { value: 12, ar: 'ديسمبر (12)', en: 'December (12)' },
];

export function t(lang: AppLanguage, ar: string, en: string): string {
  return lang === 'ar' ? ar : en;
}

export function getModuleName(lang: AppLanguage, id: ModuleId): string {
  const mod = MODULE_METADATA[id];
  return lang === 'ar' ? mod.nameAr : mod.nameEn;
}

export function getModuleDesc(lang: AppLanguage, id: ModuleId): string {
  const mod = MODULE_METADATA[id];
  return lang === 'ar' ? mod.shortDescAr : mod.shortDescEn;
}
