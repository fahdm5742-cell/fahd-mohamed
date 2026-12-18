export type AppLanguage = 'ar' | 'en';

export type ModuleId =
  | 'dashboard'
  | 'accounting'
  | 'external_suppliers'
  | 'external_freight'
  | 'customers'
  | 'vendors'
  | 'payments'
  | 'cheques'
  | 'financial_reports'
  | 'settings';

export type SettingsTab = 'company' | 'branches' | 'users' | 'roles';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';

export type PermissionMap = Partial<Record<ModuleId, Partial<Record<PermissionAction, boolean>>>>;

export interface CompanySettingsRecord {
  id: number;
  nameAr: string;
  nameEn: string;
  legalName: string;
  taxNumber: string;
  commercialReg: string;
  baseCurrency: string;
  fiscalYearStartMonth: number;
  email: string;
  phone: string;
  website: string;
  addressAr: string;
  addressEn: string;
  city: string;
  country: string;
  defaultLanguage: AppLanguage;
  timezone: string;
  updatedAt: string | null;
}

export interface BranchRecord {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  city: string;
  country: string;
  address: string;
  phone: string;
  email: string;
  managerName: string;
  isHeadquarters: boolean;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface RoleRecord {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  isSystem: boolean;
  permissions: PermissionMap;
  userCount: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export type UserStatus = 'active' | 'inactive' | 'pending';

export interface UserRecord {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  jobTitle: string;
  status: UserStatus;
  roleId: number | null;
  roleCode: string | null;
  roleNameAr: string | null;
  roleNameEn: string | null;
  branchId: number | null;
  branchCode: string | null;
  branchNameAr: string | null;
  branchNameEn: string | null;
  lastLoginAt: string | null;
  createdAt: string | null;
}

export type InvitationStatus = 'pending' | 'accepted' | 'revoked';

export interface InvitationRecord {
  id: number;
  email: string;
  fullName: string;
  jobTitle: string;
  roleId: number | null;
  roleNameAr: string | null;
  roleNameEn: string | null;
  branchId: number | null;
  branchNameAr: string | null;
  branchNameEn: string | null;
  status: InvitationStatus;
  createdAt: string | null;
}

export interface CurrentSessionInfo {
  user: UserRecord;
  permissions: PermissionMap;
  isSuperAdmin: boolean;
  canManageSettings: boolean;
}

export interface SetupOverview {
  companyConfigured: boolean;
  companyNameAr: string;
  companyNameEn: string;
  baseCurrency: string;
  branchCount: number;
  activeBranchCount: number;
  userCount: number;
  roleCount: number;
  pendingInvitationCount: number;
}

export const ALL_MODULE_IDS: ModuleId[] = [
  'dashboard',
  'accounting',
  'external_suppliers',
  'external_freight',
  'customers',
  'vendors',
  'payments',
  'cheques',
  'financial_reports',
  'settings',
];

export const ALL_PERMISSION_ACTIONS: PermissionAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'export',
];

export const SUPPORTED_CURRENCIES = [
  { code: 'SAR', labelAr: 'ريال سعودي', labelEn: 'Saudi Riyal' },
  { code: 'AED', labelAr: 'درهم إماراتي', labelEn: 'UAE Dirham' },
  { code: 'USD', labelAr: 'دولار أمريكي', labelEn: 'US Dollar' },
  { code: 'EUR', labelAr: 'يورو', labelEn: 'Euro' },
  { code: 'GBP', labelAr: 'جنيه إسترليني', labelEn: 'British Pound' },
  { code: 'EGP', labelAr: 'جنيه مصري', labelEn: 'Egyptian Pound' },
  { code: 'KWD', labelAr: 'دينار كويتي', labelEn: 'Kuwaiti Dinar' },
  { code: 'QAR', labelAr: 'ريال قطري', labelEn: 'Qatari Riyal' },
  { code: 'BHD', labelAr: 'دينار بحريني', labelEn: 'Bahraini Dinar' },
  { code: 'OMR', labelAr: 'ريال عماني', labelEn: 'Omani Rial' },
  { code: 'JOD', labelAr: 'دينار أردني', labelEn: 'Jordanian Dinar' },
] as const;

export const TIMEZONE_OPTIONS = [
  'Asia/Riyadh',
  'Asia/Dubai',
  'Asia/Kuwait',
  'Asia/Qatar',
  'Asia/Bahrain',
  'Asia/Muscat',
  'Asia/Amman',
  'Africa/Cairo',
  'Europe/London',
  'UTC',
] as const;

export type VendorType = 'local' | 'external';
export type VendorPaymentType = 'cad' | 'credit';

export interface VendorRecord {
  id: number;
  code: string;
  name: string;
  vendorType: VendorType;
  branchId: number | null;
  branchCode: string | null;
  branchNameAr: string | null;
  branchNameEn: string | null;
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
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface VendorAuditEntry {
  id: number;
  action: string;
  summary: string;
  actorName: string;
  actorEmail: string;
  createdAt: string | null;
}

export type VendorTransactionType =
  | 'opening_balance'
  | 'credit'
  | 'debit'
  | 'deposit';

export type VendorTransactionStatus = 'draft';

export interface VendorTransactionRecord {
  id: number;
  transactionNumber: string;
  vendorId: number;
  vendorCode: string;
  vendorName: string;
  vendorType: VendorType;
  branchId: number | null;
  branchCode: string | null;
  branchNameAr: string | null;
  branchNameEn: string | null;
  transactionDate: string;
  description: string;
  referenceBl: string;
  amount: string; // exact decimal string from PostgreSQL numeric(18, 4)
  currency: string;
  transactionType: VendorTransactionType;
  paymentTermsType: VendorPaymentType;
  paymentTermsDays: number;
  dueDate: string;
  status: VendorTransactionStatus;
  createdByName: string | null;
  updatedByName: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface VendorTransactionAuditEntry {
  id: number;
  action: string;
  summary: string;
  actorName: string;
  actorEmail: string;
  createdAt: string | null;
}
