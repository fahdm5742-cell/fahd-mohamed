export type AccountType =
  | 'asset'
  | 'liability'
  | 'equity'
  | 'revenue'
  | 'expense'
  | 'receivable'
  | 'payable'
  | 'bank'
  | 'cash';

export const ACCOUNT_TYPES: Array<{ id: AccountType; ar: string; en: string }> = [
  { id: 'asset', ar: 'أصول', en: 'Assets' },
  { id: 'liability', ar: 'التزامات', en: 'Liabilities' },
  { id: 'equity', ar: 'حقوق الملكية', en: 'Equity' },
  { id: 'revenue', ar: 'إيرادات', en: 'Revenue' },
  { id: 'expense', ar: 'مصروفات', en: 'Expenses' },
  { id: 'receivable', ar: 'ذمم مدينة', en: 'Receivables' },
  { id: 'payable', ar: 'ذمم دائنة', en: 'Payables' },
  { id: 'bank', ar: 'بنك', en: 'Bank' },
  { id: 'cash', ar: 'صندوق / نقدية', en: 'Cash' },
];

export type JournalType = 'sales' | 'purchase' | 'bank' | 'cash' | 'general';

export const JOURNAL_TYPES: Array<{ id: JournalType; ar: string; en: string }> = [
  { id: 'sales', ar: 'يومية المبيعات', en: 'Sales Journal' },
  { id: 'purchase', ar: 'يومية المشتريات', en: 'Purchase Journal' },
  { id: 'bank', ar: 'يومية البنك', en: 'Bank Journal' },
  { id: 'cash', ar: 'يومية الصندوق', en: 'Cash Journal' },
  { id: 'general', ar: 'اليومية العامة', en: 'General Journal' },
];

export type JournalEntryStatus = 'draft' | 'posted' | 'reversed' | 'cancelled';

export type JournalEntrySourceType =
  | 'manual'
  | 'vendor_bill'
  | 'vendor_payment'
  | 'freight_bill'
  | 'freight_payment'
  | 'reversal';

export type VendorPaymentKind =
  | 'full'
  | 'partial'
  | 'advance'
  | 'overpayment'
  | 'unallocated';

export type DerivedSettlementStatus =
  | 'unpaid'
  | 'partial'
  | 'paid'
  | 'overpaid'
  | 'unallocated';

export interface AccountRecord {
  id: number;
  companyId: number | null;
  code: string;
  nameAr: string;
  nameEn: string;
  accountType: AccountType;
  parentId: number | null;
  parentCode: string | null;
  parentNameAr: string | null;
  parentNameEn: string | null;
  allowReconciliation: boolean;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface JournalRecord {
  id: number;
  companyId: number | null;
  code: string;
  nameAr: string;
  nameEn: string;
  journalType: JournalType;
  defaultDebitAccountId: number | null;
  defaultDebitAccountCode: string | null;
  defaultDebitAccountNameAr: string | null;
  defaultDebitAccountNameEn: string | null;
  defaultCreditAccountId: number | null;
  defaultCreditAccountCode: string | null;
  defaultCreditAccountNameAr: string | null;
  defaultCreditAccountNameEn: string | null;
  allowedBranchIds: number[];
  sequencePrefix: string;
  nextSequenceNumber: number;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface JournalEntryLineRecord {
  id: number;
  entryId: number;
  lineOrder: number;
  accountId: number;
  accountCode: string;
  accountNameAr: string;
  accountNameEn: string;
  accountType: AccountType;
  allowReconciliation: boolean;
  partnerId: number | null;
  partnerCode: string | null;
  partnerName: string | null;
  branchId: number | null;
  branchCode: string | null;
  branchNameAr: string | null;
  branchNameEn: string | null;
  label: string;
  currency: string;
  debitCurrency: string;
  creditCurrency: string;
  exchangeRate: string;
  debit: string;
  credit: string;
  dueDate: string | null;
}

export interface JournalEntryRecord {
  id: number;
  entryNumber: string;
  accountingDate: string;
  journalId: number;
  journalCode: string;
  journalNameAr: string;
  journalNameEn: string;
  journalType: JournalType;
  reference: string;
  partnerId: number | null;
  partnerCode: string | null;
  partnerName: string | null;
  companyId: number | null;
  branchId: number | null;
  branchCode: string | null;
  branchNameAr: string | null;
  branchNameEn: string | null;
  currency: string;
  baseCurrency: string;
  exchangeRate: string;
  description: string;
  status: JournalEntryStatus;
  sourceType: JournalEntrySourceType;
  sourceId: number | null;
  reversalOfEntryId: number | null;
  reversedByEntryId: number | null;
  reversalReason: string;
  dueDate: string | null;
  totalDebitBase: string;
  totalCreditBase: string;
  postedAt: string | null;
  postedByName: string | null;
  createdByName: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  lines: JournalEntryLineRecord[];
}

export interface VendorBillRecord {
  id: number;
  billNumber: string;
  vendorId: number;
  vendorCode: string;
  vendorName: string;
  vendorType: 'local' | 'external';
  companyId: number | null;
  branchId: number | null;
  branchCode: string | null;
  branchNameAr: string | null;
  branchNameEn: string | null;
  journalId: number;
  journalCode: string;
  journalNameAr: string;
  journalNameEn: string;
  debitAccountId: number;
  debitAccountCode: string;
  debitAccountNameAr: string;
  debitAccountNameEn: string;
  payableAccountId: number;
  payableAccountCode: string;
  payableAccountNameAr: string;
  payableAccountNameEn: string;
  billDate: string;
  dueDate: string;
  reference: string;
  description: string;
  amountCurrency: string;
  currency: string;
  baseCurrency: string;
  exchangeRate: string;
  amountBase: string;
  status: JournalEntryStatus;
  journalEntryId: number | null;
  journalEntryNumber: string | null;
  reconciledBase: string;
  remainingBase: string;
  paymentStatus: DerivedSettlementStatus | 'draft';
  postedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface VendorPaymentRecord {
  id: number;
  paymentNumber: string;
  vendorId: number;
  vendorCode: string;
  vendorName: string;
  vendorType: 'local' | 'external';
  companyId: number | null;
  branchId: number | null;
  branchCode: string | null;
  branchNameAr: string | null;
  branchNameEn: string | null;
  journalId: number;
  journalCode: string;
  journalNameAr: string;
  journalNameEn: string;
  payableAccountId: number;
  payableAccountCode: string;
  payableAccountNameAr: string;
  payableAccountNameEn: string;
  liquidityAccountId: number;
  liquidityAccountCode: string;
  liquidityAccountNameAr: string;
  liquidityAccountNameEn: string;
  paymentKind: VendorPaymentKind;
  paymentDate: string;
  reference: string;
  description: string;
  amountCurrency: string;
  currency: string;
  baseCurrency: string;
  exchangeRate: string;
  amountBase: string;
  status: JournalEntryStatus;
  journalEntryId: number | null;
  journalEntryNumber: string | null;
  allocatedBase: string;
  unallocatedBase: string;
  postedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface OpenReconcilableLine {
  lineId: number;
  entryId: number;
  entryNumber: string;
  accountingDate: string;
  dueDate: string | null;
  reference: string;
  label: string;
  sourceType: JournalEntrySourceType;
  accountId: number;
  accountCode: string;
  accountNameAr: string;
  accountNameEn: string;
  accountType: AccountType;
  partnerId: number;
  partnerCode: string;
  partnerName: string;
  companyId: number | null;
  branchId: number | null;
  branchCode: string | null;
  branchNameAr: string | null;
  branchNameEn: string | null;
  currency: string;
  baseCurrency: string;
  exchangeRate: string;
  side: 'debit' | 'credit';
  originalBase: string;
  originalCurrency: string;
  reconciledBase: string;
  remainingBase: string;
  remainingCurrency: string;
}

export interface ReconciliationRecord {
  id: number;
  reconciliationNumber: string;
  companyId: number | null;
  partnerId: number;
  partnerCode: string;
  partnerName: string;
  accountId: number;
  accountCode: string;
  accountNameAr: string;
  accountNameEn: string;
  debitLineId: number;
  debitEntryNumber: string;
  debitEntryDate: string;
  creditLineId: number;
  creditEntryNumber: string;
  creditEntryDate: string;
  currency: string;
  amountBase: string;
  amountCurrency: string;
  reconciliationDate: string;
  notes: string;
  isReversed: boolean;
  reversedAt: string | null;
  reversalReason: string;
  createdByName: string | null;
  createdAt: string | null;
}

export interface GeneralLedgerLine {
  lineId: number;
  entryId: number;
  entryNumber: string;
  accountingDate: string;
  journalCode: string;
  accountId: number;
  accountCode: string;
  accountNameAr: string;
  accountNameEn: string;
  partnerId: number | null;
  partnerCode: string | null;
  partnerName: string | null;
  branchId: number | null;
  branchCode: string | null;
  label: string;
  reference: string;
  currency: string;
  debit: string;
  credit: string;
  debitCurrency: string;
  creditCurrency: string;
  runningBalanceBase: string;
}

export interface VendorStatementLine {
  lineId: number;
  entryId: number;
  transactionDate: string;
  documentNumber: string;
  reference: string;
  description: string;
  accountCode: string;
  accountNameAr: string;
  accountNameEn: string;
  currency: string;
  debit: string;
  credit: string;
  runningBalance: string;
  dueDate: string | null;
  originalAmount: string;
  reconciledAmount: string;
  remainingBalance: string;
  paymentStatus: DerivedSettlementStatus;
}

export interface VendorStatementResult {
  vendor: {
    id: number;
    code: string;
    name: string;
    currency: string;
  } | null;
  baseCurrency: string;
  openingBalance: string;
  closingBalance: string;
  totalDebit: string;
  totalCredit: string;
  totalRemainingPayable: string;
  lines: VendorStatementLine[];
}

export interface AccountingAuditEntry {
  id: number;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actorName: string;
  actorEmail: string;
  createdAt: string | null;
}
