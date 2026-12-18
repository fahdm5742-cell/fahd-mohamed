import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { PermissionMap } from '../shared/types.ts';

export const branches = pgTable('branches', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  city: text('city').notNull().default(''),
  country: text('country').notNull().default(''),
  address: text('address').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  managerName: text('manager_name').notNull().default(''),
  isHeadquarters: boolean('is_headquarters').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  descriptionAr: text('description_ar').notNull().default(''),
  descriptionEn: text('description_en').notNull().default(''),
  isSystem: boolean('is_system').notNull().default(false),
  permissions: jsonb('permissions').$type<PermissionMap>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull().default(''),
  jobTitle: text('job_title').notNull().default(''),
  status: text('status').notNull().default('active'),
  roleId: integer('role_id').references(() => roles.id, { onDelete: 'set null' }),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  lastLoginAt: timestamp('last_login_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userInvitations = pgTable('user_invitations', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull().default(''),
  jobTitle: text('job_title').notNull().default(''),
  roleId: integer('role_id').references(() => roles.id, { onDelete: 'set null' }),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  invitedBy: integer('invited_by').references(() => users.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('pending'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const companySettings = pgTable('company_settings', {
  id: serial('id').primaryKey(),
  nameAr: text('name_ar').notNull().default(''),
  nameEn: text('name_en').notNull().default(''),
  legalName: text('legal_name').notNull().default(''),
  taxNumber: text('tax_number').notNull().default(''),
  commercialReg: text('commercial_reg').notNull().default(''),
  baseCurrency: text('base_currency').notNull().default('SAR'),
  fiscalYearStartMonth: integer('fiscal_year_start_month').notNull().default(1),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  website: text('website').notNull().default(''),
  addressAr: text('address_ar').notNull().default(''),
  addressEn: text('address_en').notNull().default(''),
  city: text('city').notNull().default(''),
  country: text('country').notNull().default(''),
  defaultLanguage: text('default_language').notNull().default('ar'),
  timezone: text('timezone').notNull().default('Asia/Riyadh'),
  updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull().default(''),
  summary: text('summary').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vendors = pgTable('vendors', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  vendorType: text('vendor_type').notNull().default('local'),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  country: text('country').notNull().default(''),
  currency: text('currency').notNull().default('SAR'),
  paymentType: text('payment_type').notNull().default('credit'),
  paymentTermsDays: integer('payment_terms_days').notNull().default(0),
  contactPerson: text('contact_person').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  address: text('address').notNull().default(''),
  taxNumber: text('tax_number').notNull().default(''),
  bankName: text('bank_name').notNull().default(''),
  bankAccountIban: text('bank_account_iban').notNull().default(''),
  swiftCode: text('swift_code').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  archivedAt: timestamp('archived_at'),
  archivedBy: integer('archived_by').references(() => users.id, { onDelete: 'set null' }),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Draft vendor transaction register.
// No running_balance, paid_amount, or posting columns until the double-entry engine exists.
export const vendorTransactions = pgTable(
  'vendor_transactions',
  {
    id: serial('id').primaryKey(),
    transactionNumber: text('transaction_number').notNull().unique(),
    vendorId: integer('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'restrict' }),
    branchId: integer('branch_id').references(() => branches.id, { onDelete: 'restrict' }),
    transactionDate: date('transaction_date', { mode: 'string' }).notNull(),
    description: text('description').notNull(),
    referenceBl: text('reference_bl').notNull().default(''),
    amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
    currency: text('currency').notNull(),
    transactionType: text('transaction_type').notNull(),
    paymentTermsType: text('payment_terms_type').notNull().default('credit'),
    paymentTermsDays: integer('payment_terms_days').notNull().default(0),
    dueDate: date('due_date', { mode: 'string' }).notNull(),
    status: text('status').notNull().default('draft'),
    idempotencyKey: text('idempotency_key').unique(),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('vendor_transactions_vendor_idx').on(table.vendorId),
    index('vendor_transactions_branch_idx').on(table.branchId),
    index('vendor_transactions_date_idx').on(table.transactionDate),
    index('vendor_transactions_type_idx').on(table.transactionType),
  ],
);

// ---------- Double-Entry Accounting Engine & Reconciliation ----------

export const accounts = pgTable(
  'accounts',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').references(() => companySettings.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    nameAr: text('name_ar').notNull(),
    nameEn: text('name_en').notNull(),
    accountType: text('account_type').notNull(),
    parentId: integer('parent_id'),
    allowReconciliation: boolean('allow_reconciliation').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('accounts_company_idx').on(table.companyId),
    index('accounts_code_idx').on(table.code),
    index('accounts_type_idx').on(table.accountType),
    index('accounts_parent_idx').on(table.parentId),
  ],
);

export const journals = pgTable(
  'journals',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').references(() => companySettings.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    nameAr: text('name_ar').notNull(),
    nameEn: text('name_en').notNull(),
    journalType: text('journal_type').notNull(),
    defaultDebitAccountId: integer('default_debit_account_id').references(() => accounts.id, {
      onDelete: 'restrict',
    }),
    defaultCreditAccountId: integer('default_credit_account_id').references(() => accounts.id, {
      onDelete: 'restrict',
    }),
    allowedBranchIds: jsonb('allowed_branch_ids').$type<number[]>().notNull().default([]),
    sequencePrefix: text('sequence_prefix').notNull(),
    nextSequenceNumber: integer('next_sequence_number').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('journals_company_idx').on(table.companyId),
    index('journals_code_idx').on(table.code),
    index('journals_type_idx').on(table.journalType),
  ],
);

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: serial('id').primaryKey(),
    entryNumber: text('entry_number').notNull().unique(),
    accountingDate: date('accounting_date', { mode: 'string' }).notNull(),
    journalId: integer('journal_id')
      .notNull()
      .references(() => journals.id, { onDelete: 'restrict' }),
    reference: text('reference').notNull().default(''),
    partnerId: integer('partner_id').references(() => vendors.id, { onDelete: 'restrict' }),
    companyId: integer('company_id').references(() => companySettings.id, { onDelete: 'restrict' }),
    branchId: integer('branch_id').references(() => branches.id, { onDelete: 'restrict' }),
    currency: text('currency').notNull(),
    baseCurrency: text('base_currency').notNull(),
    exchangeRate: numeric('exchange_rate', { precision: 18, scale: 8 })
      .notNull()
      .default('1.00000000'),
    description: text('description').notNull(),
    status: text('status').notNull().default('draft'),
    sourceType: text('source_type').notNull().default('manual'),
    sourceId: integer('source_id'),
    reversalOfEntryId: integer('reversal_of_entry_id'),
    reversedByEntryId: integer('reversed_by_entry_id'),
    reversalReason: text('reversal_reason').notNull().default(''),
    idempotencyKey: text('idempotency_key').unique(),
    dueDate: date('due_date', { mode: 'string' }),
    postedAt: timestamp('posted_at'),
    postedBy: integer('posted_by').references(() => users.id, { onDelete: 'set null' }),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('journal_entries_journal_idx').on(table.journalId),
    index('journal_entries_partner_idx').on(table.partnerId),
    index('journal_entries_company_idx').on(table.companyId),
    index('journal_entries_branch_idx').on(table.branchId),
    index('journal_entries_date_idx').on(table.accountingDate),
    index('journal_entries_status_idx').on(table.status),
    index('journal_entries_source_idx').on(table.sourceType, table.sourceId),
  ],
);

export const journalEntryLines = pgTable(
  'journal_entry_lines',
  {
    id: serial('id').primaryKey(),
    entryId: integer('entry_id')
      .notNull()
      .references(() => journalEntries.id, { onDelete: 'cascade' }),
    lineOrder: integer('line_order').notNull().default(0),
    accountId: integer('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    partnerId: integer('partner_id').references(() => vendors.id, { onDelete: 'restrict' }),
    branchId: integer('branch_id').references(() => branches.id, { onDelete: 'restrict' }),
    label: text('label').notNull().default(''),
    currency: text('currency').notNull(),
    debitCurrency: numeric('debit_currency', { precision: 18, scale: 4 })
      .notNull()
      .default('0.0000'),
    creditCurrency: numeric('credit_currency', { precision: 18, scale: 4 })
      .notNull()
      .default('0.0000'),
    exchangeRate: numeric('exchange_rate', { precision: 18, scale: 8 })
      .notNull()
      .default('1.00000000'),
    debit: numeric('debit', { precision: 18, scale: 4 }).notNull().default('0.0000'),
    credit: numeric('credit', { precision: 18, scale: 4 }).notNull().default('0.0000'),
    dueDate: date('due_date', { mode: 'string' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('journal_lines_entry_idx').on(table.entryId),
    index('journal_lines_account_idx').on(table.accountId),
    index('journal_lines_partner_idx').on(table.partnerId),
    index('journal_lines_branch_idx').on(table.branchId),
  ],
);

export const vendorBills = pgTable(
  'vendor_bills',
  {
    id: serial('id').primaryKey(),
    billNumber: text('bill_number').notNull().unique(),
    vendorId: integer('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'restrict' }),
    companyId: integer('company_id').references(() => companySettings.id, { onDelete: 'restrict' }),
    branchId: integer('branch_id').references(() => branches.id, { onDelete: 'restrict' }),
    journalId: integer('journal_id')
      .notNull()
      .references(() => journals.id, { onDelete: 'restrict' }),
    debitAccountId: integer('debit_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    payableAccountId: integer('payable_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    billDate: date('bill_date', { mode: 'string' }).notNull(),
    dueDate: date('due_date', { mode: 'string' }).notNull(),
    reference: text('reference').notNull().default(''),
    description: text('description').notNull(),
    amountCurrency: numeric('amount_currency', { precision: 18, scale: 4 }).notNull(),
    currency: text('currency').notNull(),
    baseCurrency: text('base_currency').notNull(),
    exchangeRate: numeric('exchange_rate', { precision: 18, scale: 8 })
      .notNull()
      .default('1.00000000'),
    amountBase: numeric('amount_base', { precision: 18, scale: 4 }).notNull(),
    status: text('status').notNull().default('draft'),
    journalEntryId: integer('journal_entry_id')
      .unique()
      .references(() => journalEntries.id, { onDelete: 'restrict' }),
    sourceTransactionId: integer('source_transaction_id').references(() => vendorTransactions.id, {
      onDelete: 'set null',
    }),
    idempotencyKey: text('idempotency_key').unique(),
    postedAt: timestamp('posted_at'),
    postedBy: integer('posted_by').references(() => users.id, { onDelete: 'set null' }),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('vendor_bills_vendor_idx').on(table.vendorId),
    index('vendor_bills_branch_idx').on(table.branchId),
    index('vendor_bills_status_idx').on(table.status),
    index('vendor_bills_date_idx').on(table.billDate),
  ],
);

export const vendorPayments = pgTable(
  'vendor_payments',
  {
    id: serial('id').primaryKey(),
    paymentNumber: text('payment_number').notNull().unique(),
    vendorId: integer('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'restrict' }),
    companyId: integer('company_id').references(() => companySettings.id, { onDelete: 'restrict' }),
    branchId: integer('branch_id').references(() => branches.id, { onDelete: 'restrict' }),
    journalId: integer('journal_id')
      .notNull()
      .references(() => journals.id, { onDelete: 'restrict' }),
    payableAccountId: integer('payable_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    liquidityAccountId: integer('liquidity_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    paymentKind: text('payment_kind').notNull().default('full'),
    paymentDate: date('payment_date', { mode: 'string' }).notNull(),
    reference: text('reference').notNull().default(''),
    description: text('description').notNull(),
    amountCurrency: numeric('amount_currency', { precision: 18, scale: 4 }).notNull(),
    currency: text('currency').notNull(),
    baseCurrency: text('base_currency').notNull(),
    exchangeRate: numeric('exchange_rate', { precision: 18, scale: 8 })
      .notNull()
      .default('1.00000000'),
    amountBase: numeric('amount_base', { precision: 18, scale: 4 }).notNull(),
    status: text('status').notNull().default('draft'),
    journalEntryId: integer('journal_entry_id')
      .unique()
      .references(() => journalEntries.id, { onDelete: 'restrict' }),
    idempotencyKey: text('idempotency_key').unique(),
    postedAt: timestamp('posted_at'),
    postedBy: integer('posted_by').references(() => users.id, { onDelete: 'set null' }),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('vendor_payments_vendor_idx').on(table.vendorId),
    index('vendor_payments_branch_idx').on(table.branchId),
    index('vendor_payments_status_idx').on(table.status),
    index('vendor_payments_date_idx').on(table.paymentDate),
  ],
);

export const reconciliations = pgTable(
  'reconciliations',
  {
    id: serial('id').primaryKey(),
    reconciliationNumber: text('reconciliation_number').notNull().unique(),
    companyId: integer('company_id').references(() => companySettings.id, { onDelete: 'restrict' }),
    partnerId: integer('partner_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'restrict' }),
    accountId: integer('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    debitLineId: integer('debit_line_id')
      .notNull()
      .references(() => journalEntryLines.id, { onDelete: 'restrict' }),
    creditLineId: integer('credit_line_id')
      .notNull()
      .references(() => journalEntryLines.id, { onDelete: 'restrict' }),
    currency: text('currency').notNull(),
    amountBase: numeric('amount_base', { precision: 18, scale: 4 }).notNull(),
    amountCurrency: numeric('amount_currency', { precision: 18, scale: 4 }).notNull(),
    reconciliationDate: date('reconciliation_date', { mode: 'string' }).notNull(),
    notes: text('notes').notNull().default(''),
    isReversed: boolean('is_reversed').notNull().default(false),
    reversedAt: timestamp('reversed_at'),
    reversedBy: integer('reversed_by').references(() => users.id, { onDelete: 'set null' }),
    reversalReason: text('reversal_reason').notNull().default(''),
    idempotencyKey: text('idempotency_key').unique(),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('reconciliations_debit_line_idx').on(table.debitLineId),
    index('reconciliations_credit_line_idx').on(table.creditLineId),
    index('reconciliations_partner_idx').on(table.partnerId),
    index('reconciliations_account_idx').on(table.accountId),
    index('reconciliations_reversed_idx').on(table.isReversed),
  ],
);
