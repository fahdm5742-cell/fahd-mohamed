import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import {
  accounts,
  auditLogs,
  branches,
  companySettings,
  journalEntries,
  journalEntryLines,
  journals,
  reconciliations,
  users,
  vendorBills,
  vendorPayments,
  vendors,
} from './schema.ts';
import { AppError, hasPermission } from './queries.ts';
import {
  convertAmountToBase,
  parseExchangeRate,
  parseNonNegativeAmount,
  parsePositiveAmount,
  roundDiv,
  scaledToAmountString,
  scaledToRateString,
  sumAmountsScaled,
  AMOUNT_SCALE,
  RATE_SCALE,
  type RoundingMode,
} from '../lib/accountingMath.ts';
import { isValidIsoDate } from '../lib/decimal.ts';
import type {
  CurrentSessionInfo,
  PermissionAction,
} from '../shared/types.ts';
import type {
  AccountingAuditEntry,
  AccountRecord,
  AccountType,
  DerivedSettlementStatus,
  GeneralLedgerLine,
  JournalEntryLineRecord,
  JournalEntryRecord,
  JournalEntrySourceType,
  JournalEntryStatus,
  JournalRecord,
  JournalType,
  OpenReconcilableLine,
  ReconciliationRecord,
  VendorBillRecord,
  VendorPaymentKind,
  VendorPaymentRecord,
  VendorStatementLine,
  VendorStatementResult,
} from '../shared/accountingTypes.ts';

type DbTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

const VALID_ACCOUNT_TYPES = new Set<AccountType>([
  'asset',
  'liability',
  'equity',
  'revenue',
  'expense',
  'receivable',
  'payable',
  'bank',
  'cash',
]);

const VALID_JOURNAL_TYPES = new Set<JournalType>([
  'sales',
  'purchase',
  'bank',
  'cash',
  'general',
]);

function getPgCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const direct = (error as { code?: unknown }).code;
  if (typeof direct === 'string') return direct;
  const cause = (error as { cause?: unknown }).cause;
  if (cause && typeof cause === 'object') {
    const nested = (cause as { code?: unknown }).code;
    if (typeof nested === 'string') return nested;
  }
  return undefined;
}

function handleAccDbError(context: string, error: unknown, conflictMsg?: string): never {
  if (error instanceof AppError) throw error;
  const code = getPgCode(error);
  if (code === '23505') {
    throw new AppError(conflictMsg ?? 'A duplicate record already exists.', 409, { cause: error });
  }
  if (code === '23503') {
    throw new AppError('Referenced record does not exist or is in use.', 400, { cause: error });
  }
  if (code === '22P02') {
    throw new AppError('Invalid input format.', 400, { cause: error });
  }
  console.error(`Accounting DB error (${context}):`, error);
  throw new AppError('Unable to complete accounting operation right now.', 500, { cause: error });
}

async function logAccAudit(
  actorUserId: number,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  txClient: DbTx = db,
): Promise<void> {
  try {
    await txClient.insert(auditLogs).values({
      actorUserId,
      action,
      entityType,
      entityId,
      summary,
    });
  } catch (err) {
    console.error('Failed to write accounting audit log:', err);
  }
}

export async function getActiveCompanyContext(
  txClient: DbTx = db,
): Promise<{ companyId: number | null; baseCurrency: string }> {
  const rows = await txClient
    .select({ id: companySettings.id, baseCurrency: companySettings.baseCurrency })
    .from(companySettings)
    .orderBy(companySettings.id)
    .limit(1);
  if (!rows[0]) {
    return { companyId: null, baseCurrency: 'SAR' };
  }
  return {
    companyId: rows[0].id,
    baseCurrency: (rows[0].baseCurrency || 'SAR').trim().toUpperCase(),
  };
}

function assertAccPermission(
  session: CurrentSessionInfo,
  action: PermissionAction,
  message = 'You do not have permission for this accounting action.',
): void {
  if (session.user.status !== 'active') {
    throw new AppError('Your account is currently inactive.', 403);
  }
  if (session.isSuperAdmin) return;
  if (!hasPermission(session, 'accounting', action)) {
    throw new AppError(message, 403);
  }
}

function assertBillPermission(session: CurrentSessionInfo, action: PermissionAction): void {
  if (session.user.status !== 'active') {
    throw new AppError('Your account is currently inactive.', 403);
  }
  if (session.isSuperAdmin) return;
  if (
    hasPermission(session, 'accounting', action) ||
    hasPermission(session, 'vendors', action) ||
    hasPermission(session, 'external_suppliers', action)
  ) {
    return;
  }
  throw new AppError('You do not have permission for this vendor bill operation.', 403);
}

function assertPaymentPermission(session: CurrentSessionInfo, action: PermissionAction): void {
  if (session.user.status !== 'active') {
    throw new AppError('Your account is currently inactive.', 403);
  }
  if (session.isSuperAdmin) return;
  if (
    hasPermission(session, 'payments', action) ||
    hasPermission(session, 'accounting', action)
  ) {
    return;
  }
  throw new AppError('You do not have permission for this vendor payment operation.', 403);
}

function assertBranchScope(session: CurrentSessionInfo, branchId: number | null): void {
  if (session.isSuperAdmin) return;
  if (session.user.branchId !== null) {
    if (branchId !== session.user.branchId) {
      throw new AppError('Branch access denied for this accounting record.', 403);
    }
    return;
  }
  if (branchId !== null) {
    throw new AppError('Branch access denied: your account has no assigned branch.', 403);
  }
}

function assertCompanyScope(entityCompanyId: number | null, activeCompanyId: number | null): void {
  if (entityCompanyId !== null && activeCompanyId !== null && entityCompanyId !== activeCompanyId) {
    throw new AppError('Company access denied for this record.', 403);
  }
}

function assertJournalAllowsBranch(
  allowedBranchIds: number[] | null | undefined,
  branchId: number | null,
): void {
  if (!allowedBranchIds || allowedBranchIds.length === 0) return;
  if (branchId === null || !allowedBranchIds.includes(branchId)) {
    throw new AppError('Selected journal is not allowed for this branch.', 403);
  }
}

function toAccountType(raw: string): AccountType {
  if (VALID_ACCOUNT_TYPES.has(raw as AccountType)) return raw as AccountType;
  return 'asset';
}

function toJournalType(raw: string): JournalType {
  if (VALID_JOURNAL_TYPES.has(raw as JournalType)) return raw as JournalType;
  return 'general';
}

function toEntryStatus(raw: string): JournalEntryStatus {
  if (raw === 'posted' || raw === 'reversed' || raw === 'cancelled') return raw;
  return 'draft';
}

function toSourceType(raw: string): JournalEntrySourceType {
  if (
    raw === 'vendor_bill' ||
    raw === 'vendor_payment' ||
    raw === 'freight_bill' ||
    raw === 'freight_payment' ||
    raw === 'reversal'
  ) {
    return raw;
  }
  return 'manual';
}

function toPaymentKind(raw: string): VendorPaymentKind {
  if (
    raw === 'full' ||
    raw === 'partial' ||
    raw === 'advance' ||
    raw === 'overpayment' ||
    raw === 'unallocated'
  ) {
    return raw;
  }
  return 'unallocated';
}

// =========================================================
// 1. CHART OF ACCOUNTS
// =========================================================

export interface AccountInput {
  code: string;
  nameAr: string;
  nameEn: string;
  accountType: AccountType;
  parentId: number | null;
  companyId?: number | null;
  allowReconciliation: boolean;
  isActive: boolean;
}

export async function listAccountsForSession(
  session: CurrentSessionInfo,
  filters: { accountType?: string; activeOnly?: boolean; search?: string } = {},
): Promise<AccountRecord[]> {
  try {
    if (
      !session.isSuperAdmin &&
      !hasPermission(session, 'accounting', 'view') &&
      !hasPermission(session, 'vendors', 'view') &&
      !hasPermission(session, 'payments', 'view')
    ) {
      throw new AppError('You do not have permission to view the Chart of Accounts.', 403);
    }

    const parent = alias(accounts, 'parent_account');
    const conds = [];
    if (filters.accountType && VALID_ACCOUNT_TYPES.has(filters.accountType as AccountType)) {
      conds.push(eq(accounts.accountType, filters.accountType));
    }
    if (filters.activeOnly) {
      conds.push(eq(accounts.isActive, true));
    }

    const baseQuery = db
      .select({
        id: accounts.id,
        companyId: accounts.companyId,
        code: accounts.code,
        nameAr: accounts.nameAr,
        nameEn: accounts.nameEn,
        accountType: accounts.accountType,
        parentId: accounts.parentId,
        parentCode: parent.code,
        parentNameAr: parent.nameAr,
        parentNameEn: parent.nameEn,
        allowReconciliation: accounts.allowReconciliation,
        isActive: accounts.isActive,
        createdAt: accounts.createdAt,
        updatedAt: accounts.updatedAt,
      })
      .from(accounts)
      .leftJoin(parent, eq(accounts.parentId, parent.id));

    const rows =
      conds.length > 0
        ? await baseQuery.where(and(...conds)).orderBy(asc(accounts.code))
        : await baseQuery.orderBy(asc(accounts.code));

    const mapped: AccountRecord[] = rows.map((r) => ({
      id: r.id,
      companyId: r.companyId,
      code: r.code,
      nameAr: r.nameAr,
      nameEn: r.nameEn,
      accountType: toAccountType(r.accountType),
      parentId: r.parentId,
      parentCode: r.parentCode ?? null,
      parentNameAr: r.parentNameAr ?? null,
      parentNameEn: r.parentNameEn ?? null,
      allowReconciliation: r.allowReconciliation,
      isActive: r.isActive,
      createdAt: r.createdAt ? r.createdAt.toISOString() : null,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : null,
    }));

    const q = (filters.search ?? '').trim().toLowerCase();
    if (!q) return mapped;
    return mapped.filter(
      (a) =>
        a.code.toLowerCase().includes(q) ||
        a.nameAr.toLowerCase().includes(q) ||
        a.nameEn.toLowerCase().includes(q),
    );
  } catch (error) {
    handleAccDbError('listAccountsForSession', error);
  }
}

async function assertNoAccountCycle(accountId: number | null, parentId: number | null): Promise<void> {
  if (!parentId) return;
  if (accountId !== null && accountId === parentId) {
    throw new AppError('An account cannot be its own parent.', 400);
  }
  let currentId: number | null = parentId;
  const visited = new Set<number>(accountId !== null ? [accountId] : []);
  let depth = 0;
  while (currentId !== null && depth < 25) {
    if (visited.has(currentId)) {
      throw new AppError('Circular account hierarchy detected.', 400);
    }
    visited.add(currentId);
    const [row] = await db
      .select({ id: accounts.id, parentId: accounts.parentId })
      .from(accounts)
      .where(eq(accounts.id, currentId))
      .limit(1);
    if (!row) {
      throw new AppError('Selected parent account does not exist.', 400);
    }
    currentId = row.parentId;
    depth += 1;
  }
}

export async function createAccountForSession(
  session: CurrentSessionInfo,
  input: AccountInput,
): Promise<AccountRecord> {
  try {
    assertAccPermission(session, 'create', 'You do not have permission to create accounts.');
    if (!VALID_ACCOUNT_TYPES.has(input.accountType)) {
      throw new AppError('Invalid account type.', 400);
    }
    const ctx = await getActiveCompanyContext();
    const companyId = input.companyId !== undefined ? input.companyId : ctx.companyId;
    assertCompanyScope(companyId, ctx.companyId);

    const code = input.code.trim().toUpperCase();
    const dupConds = [sql`upper(trim(${accounts.code})) = ${code}`];
    if (companyId !== null) {
      dupConds.push(eq(accounts.companyId, companyId));
    } else {
      dupConds.push(isNull(accounts.companyId));
    }
    const dup = await db.select({ id: accounts.id }).from(accounts).where(and(...dupConds)).limit(1);
    if (dup.length > 0) {
      throw new AppError(`Account code ${code} already exists.`, 409);
    }

    await assertNoAccountCycle(null, input.parentId);

    const [inserted] = await db
      .insert(accounts)
      .values({
        companyId,
        code,
        nameAr: input.nameAr.trim(),
        nameEn: input.nameEn.trim(),
        accountType: input.accountType,
        parentId: input.parentId,
        allowReconciliation:
          input.accountType === 'receivable' || input.accountType === 'payable'
            ? true
            : Boolean(input.allowReconciliation),
        isActive: input.isActive,
        createdBy: session.user.id,
        updatedBy: session.user.id,
        updatedAt: new Date(),
      })
      .returning();

    await logAccAudit(
      session.user.id,
      'create',
      'account',
      String(inserted!.id),
      `Created account ${code} (${input.nameEn.trim()}) [${input.accountType}]`,
    );

    const all = await listAccountsForSession(session, {});
    return all.find((a) => a.id === inserted!.id)!;
  } catch (error) {
    handleAccDbError('createAccountForSession', error, 'Account code already exists.');
  }
}

export async function updateAccountForSession(
  session: CurrentSessionInfo,
  accountId: number,
  input: Omit<AccountInput, 'companyId'>,
): Promise<AccountRecord> {
  try {
    assertAccPermission(session, 'edit', 'You do not have permission to edit accounts.');
    const [existing] = await db.select().from(accounts).where(eq(accounts.id, accountId)).limit(1);
    if (!existing) throw new AppError('Account not found.', 404);

    const ctx = await getActiveCompanyContext();
    assertCompanyScope(existing.companyId, ctx.companyId);

    const code = input.code.trim().toUpperCase();
    const dupConds = [sql`upper(trim(${accounts.code})) = ${code}`, ne(accounts.id, accountId)];
    if (existing.companyId !== null) {
      dupConds.push(eq(accounts.companyId, existing.companyId));
    } else {
      dupConds.push(isNull(accounts.companyId));
    }
    const dup = await db.select({ id: accounts.id }).from(accounts).where(and(...dupConds)).limit(1);
    if (dup.length > 0) {
      throw new AppError(`Account code ${code} already exists.`, 409);
    }

    await assertNoAccountCycle(accountId, input.parentId);

    await db
      .update(accounts)
      .set({
        code,
        nameAr: input.nameAr.trim(),
        nameEn: input.nameEn.trim(),
        accountType: input.accountType,
        parentId: input.parentId,
        allowReconciliation:
          input.accountType === 'receivable' || input.accountType === 'payable'
            ? true
            : Boolean(input.allowReconciliation),
        isActive: input.isActive,
        updatedBy: session.user.id,
        updatedAt: new Date(),
      })
      .where(eq(accounts.id, accountId));

    await logAccAudit(
      session.user.id,
      'update',
      'account',
      String(accountId),
      `Updated account ${code} (${input.nameEn.trim()})`,
    );

    const all = await listAccountsForSession(session, {});
    return all.find((a) => a.id === accountId)!;
  } catch (error) {
    handleAccDbError('updateAccountForSession', error, 'Account code already exists.');
  }
}

// =========================================================
// 2. ACCOUNTING JOURNALS
// =========================================================

export interface JournalInput {
  code: string;
  nameAr: string;
  nameEn: string;
  journalType: JournalType;
  defaultDebitAccountId: number | null;
  defaultCreditAccountId: number | null;
  allowedBranchIds: number[];
  sequencePrefix: string;
  isActive: boolean;
  companyId?: number | null;
}

export async function listJournalsForSession(
  session: CurrentSessionInfo,
  filters: { journalType?: string; activeOnly?: boolean } = {},
): Promise<JournalRecord[]> {
  try {
    if (
      !session.isSuperAdmin &&
      !hasPermission(session, 'accounting', 'view') &&
      !hasPermission(session, 'vendors', 'view') &&
      !hasPermission(session, 'payments', 'view')
    ) {
      throw new AppError('You do not have permission to view journals.', 403);
    }

    const drAcc = alias(accounts, 'j_dr_acc');
    const crAcc = alias(accounts, 'j_cr_acc');
    const conds = [];
    if (filters.journalType && VALID_JOURNAL_TYPES.has(filters.journalType as JournalType)) {
      conds.push(eq(journals.journalType, filters.journalType));
    }
    if (filters.activeOnly) conds.push(eq(journals.isActive, true));

    const baseQuery = db
      .select({
        id: journals.id,
        companyId: journals.companyId,
        code: journals.code,
        nameAr: journals.nameAr,
        nameEn: journals.nameEn,
        journalType: journals.journalType,
        defaultDebitAccountId: journals.defaultDebitAccountId,
        defaultDebitAccountCode: drAcc.code,
        defaultDebitAccountNameAr: drAcc.nameAr,
        defaultDebitAccountNameEn: drAcc.nameEn,
        defaultCreditAccountId: journals.defaultCreditAccountId,
        defaultCreditAccountCode: crAcc.code,
        defaultCreditAccountNameAr: crAcc.nameAr,
        defaultCreditAccountNameEn: crAcc.nameEn,
        allowedBranchIds: journals.allowedBranchIds,
        sequencePrefix: journals.sequencePrefix,
        nextSequenceNumber: journals.nextSequenceNumber,
        isActive: journals.isActive,
        createdAt: journals.createdAt,
        updatedAt: journals.updatedAt,
      })
      .from(journals)
      .leftJoin(drAcc, eq(journals.defaultDebitAccountId, drAcc.id))
      .leftJoin(crAcc, eq(journals.defaultCreditAccountId, crAcc.id));

    const rows =
      conds.length > 0
        ? await baseQuery.where(and(...conds)).orderBy(asc(journals.code))
        : await baseQuery.orderBy(asc(journals.code));

    return rows.map((r) => ({
      id: r.id,
      companyId: r.companyId,
      code: r.code,
      nameAr: r.nameAr,
      nameEn: r.nameEn,
      journalType: toJournalType(r.journalType),
      defaultDebitAccountId: r.defaultDebitAccountId,
      defaultDebitAccountCode: r.defaultDebitAccountCode ?? null,
      defaultDebitAccountNameAr: r.defaultDebitAccountNameAr ?? null,
      defaultDebitAccountNameEn: r.defaultDebitAccountNameEn ?? null,
      defaultCreditAccountId: r.defaultCreditAccountId,
      defaultCreditAccountCode: r.defaultCreditAccountCode ?? null,
      defaultCreditAccountNameAr: r.defaultCreditAccountNameAr ?? null,
      defaultCreditAccountNameEn: r.defaultCreditAccountNameEn ?? null,
      allowedBranchIds: Array.isArray(r.allowedBranchIds) ? r.allowedBranchIds : [],
      sequencePrefix: r.sequencePrefix,
      nextSequenceNumber: Number(r.nextSequenceNumber ?? 1),
      isActive: r.isActive,
      createdAt: r.createdAt ? r.createdAt.toISOString() : null,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : null,
    }));
  } catch (error) {
    handleAccDbError('listJournalsForSession', error);
  }
}

export async function createJournalForSession(
  session: CurrentSessionInfo,
  input: JournalInput,
): Promise<JournalRecord> {
  try {
    assertAccPermission(session, 'create', 'You do not have permission to create journals.');
    if (!VALID_JOURNAL_TYPES.has(input.journalType)) {
      throw new AppError('Invalid journal type.', 400);
    }
    const ctx = await getActiveCompanyContext();
    const companyId = input.companyId !== undefined ? input.companyId : ctx.companyId;
    assertCompanyScope(companyId, ctx.companyId);

    const code = input.code.trim().toUpperCase();
    const dupConds = [sql`upper(trim(${journals.code})) = ${code}`];
    if (companyId !== null) dupConds.push(eq(journals.companyId, companyId));
    else dupConds.push(isNull(journals.companyId));
    const dup = await db.select({ id: journals.id }).from(journals).where(and(...dupConds)).limit(1);
    if (dup.length > 0) throw new AppError(`Journal code ${code} already exists.`, 409);

    const [inserted] = await db
      .insert(journals)
      .values({
        companyId,
        code,
        nameAr: input.nameAr.trim(),
        nameEn: input.nameEn.trim(),
        journalType: input.journalType,
        defaultDebitAccountId: input.defaultDebitAccountId,
        defaultCreditAccountId: input.defaultCreditAccountId,
        allowedBranchIds: input.allowedBranchIds,
        sequencePrefix: input.sequencePrefix.trim() || `${code}/`,
        nextSequenceNumber: 1,
        isActive: input.isActive,
        createdBy: session.user.id,
        updatedBy: session.user.id,
        updatedAt: new Date(),
      })
      .returning();

    await logAccAudit(
      session.user.id,
      'create',
      'journal',
      String(inserted!.id),
      `Created journal ${code} (${input.nameEn.trim()}) [${input.journalType}]`,
    );

    const all = await listJournalsForSession(session, {});
    return all.find((j) => j.id === inserted!.id)!;
  } catch (error) {
    handleAccDbError('createJournalForSession', error, 'Journal code already exists.');
  }
}

export async function updateJournalForSession(
  session: CurrentSessionInfo,
  journalId: number,
  input: Omit<JournalInput, 'companyId'>,
): Promise<JournalRecord> {
  try {
    assertAccPermission(session, 'edit', 'You do not have permission to edit journals.');
    const [existing] = await db.select().from(journals).where(eq(journals.id, journalId)).limit(1);
    if (!existing) throw new AppError('Journal not found.', 404);
    const ctx = await getActiveCompanyContext();
    assertCompanyScope(existing.companyId, ctx.companyId);

    const code = input.code.trim().toUpperCase();
    const dupConds = [sql`upper(trim(${journals.code})) = ${code}`, ne(journals.id, journalId)];
    if (existing.companyId !== null) dupConds.push(eq(journals.companyId, existing.companyId));
    else dupConds.push(isNull(journals.companyId));
    const dup = await db.select({ id: journals.id }).from(journals).where(and(...dupConds)).limit(1);
    if (dup.length > 0) throw new AppError(`Journal code ${code} already exists.`, 409);

    await db
      .update(journals)
      .set({
        code,
        nameAr: input.nameAr.trim(),
        nameEn: input.nameEn.trim(),
        journalType: input.journalType,
        defaultDebitAccountId: input.defaultDebitAccountId,
        defaultCreditAccountId: input.defaultCreditAccountId,
        allowedBranchIds: input.allowedBranchIds,
        sequencePrefix: input.sequencePrefix.trim() || `${code}/`,
        isActive: input.isActive,
        updatedBy: session.user.id,
        updatedAt: new Date(),
      })
      .where(eq(journals.id, journalId));

    await logAccAudit(
      session.user.id,
      'update',
      'journal',
      String(journalId),
      `Updated journal ${code} (${input.nameEn.trim()})`,
    );

    const all = await listJournalsForSession(session, {});
    return all.find((j) => j.id === journalId)!;
  } catch (error) {
    handleAccDbError('updateJournalForSession', error, 'Journal code already exists.');
  }
}

// =========================================================
// 3. DOUBLE-ENTRY JOURNAL ENGINE (Draft, Post, Reverse, Cancel)
// =========================================================

export interface JournalLineInput {
  accountId: number;
  partnerId?: number | null;
  branchId?: number | null;
  label?: string;
  debitCurrency: string;
  creditCurrency: string;
  dueDate?: string | null;
}

export interface JournalEntryInput {
  accountingDate: string;
  journalId: number;
  reference?: string;
  partnerId?: number | null;
  branchId?: number | null;
  currency: string;
  exchangeRate: string;
  description: string;
  dueDate?: string | null;
  sourceType?: JournalEntrySourceType;
  sourceId?: number | null;
  idempotencyKey?: string | null;
  roundingMode?: RoundingMode;
  lines: JournalLineInput[];
}

interface ValidatedLine {
  lineOrder: number;
  accountId: number;
  partnerId: number | null;
  branchId: number | null;
  label: string;
  currency: string;
  debitCurrency: string;
  creditCurrency: string;
  exchangeRate: string;
  debit: string;
  credit: string;
  dueDate: string | null;
}

async function validateAndPrepareJournalLines(
  tx: DbTx,
  entryMeta: {
    companyId: number | null;
    defaultPartnerId: number | null;
    defaultBranchId: number | null;
    currency: string;
    baseCurrency: string;
    exchangeRate: string;
    dueDate: string | null;
    roundingMode?: RoundingMode;
  },
  rawLines: JournalLineInput[],
  requireBalanced: boolean,
): Promise<{ lines: ValidatedLine[]; totalDebitBase: bigint; totalCreditBase: bigint }> {
  if (!Array.isArray(rawLines) || rawLines.length < 2) {
    throw new AppError('A journal entry must contain at least 2 valid lines.', 400);
  }

  const rateScaled = parseExchangeRate(entryMeta.exchangeRate);
  if (!rateScaled) {
    throw new AppError('Exchange rate must be a positive decimal (up to 8 decimals).', 400);
  }

  const txCurrency = entryMeta.currency.trim().toUpperCase();
  const baseCurrency = entryMeta.baseCurrency.trim().toUpperCase();
  if (txCurrency === baseCurrency && rateScaled !== RATE_SCALE) {
    throw new AppError(
      `Exchange rate must be 1.00000000 when transaction currency matches company base currency (${baseCurrency}).`,
      400,
    );
  }

  const accountIds = Array.from(new Set(rawLines.map((l) => l.accountId)));
  const accRows = await tx
    .select()
    .from(accounts)
    .where(inArray(accounts.id, accountIds));
  const accMap = new Map(accRows.map((a) => [a.id, a]));

  const roundingMode: RoundingMode = entryMeta.roundingMode ?? 'half_up';
  let totalDebitBase = 0n;
  let totalCreditBase = 0n;
  const validated: ValidatedLine[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i]!;
    const acc = accMap.get(line.accountId);
    if (!acc) throw new AppError(`Line ${i + 1}: Selected account does not exist.`, 400);
    if (!acc.isActive) throw new AppError(`Line ${i + 1}: Account ${acc.code} is inactive.`, 400);
    assertCompanyScope(acc.companyId, entryMeta.companyId);

    const drCurrScaled = parseNonNegativeAmount(line.debitCurrency || '0');
    const crCurrScaled = parseNonNegativeAmount(line.creditCurrency || '0');
    if (drCurrScaled === null || crCurrScaled === null) {
      throw new AppError(
        `Line ${i + 1}: Debit and credit amounts must be non-negative decimals (max 4 decimals).`,
        400,
      );
    }
    if (drCurrScaled > 0n && crCurrScaled > 0n) {
      throw new AppError(
        `Line ${i + 1}: A line cannot contain both debit and credit values.`,
        400,
      );
    }
    if (drCurrScaled === 0n && crCurrScaled === 0n) {
      throw new AppError(
        `Line ${i + 1}: Zero-amount journal lines are not allowed.`,
        400,
      );
    }

    const drBaseScaled =
      txCurrency === baseCurrency
        ? drCurrScaled
        : convertAmountToBase(drCurrScaled, rateScaled, baseCurrency, roundingMode);
    const crBaseScaled =
      txCurrency === baseCurrency
        ? crCurrScaled
        : convertAmountToBase(crCurrScaled, rateScaled, baseCurrency, roundingMode);

    if (drCurrScaled > 0n && drBaseScaled === 0n) {
      throw new AppError(`Line ${i + 1}: Converted debit amount rounds to zero.`, 400);
    }
    if (crCurrScaled > 0n && crBaseScaled === 0n) {
      throw new AppError(`Line ${i + 1}: Converted credit amount rounds to zero.`, 400);
    }

    totalDebitBase += drBaseScaled;
    totalCreditBase += crBaseScaled;

    const lineDue = line.dueDate ?? entryMeta.dueDate ?? null;
    if (lineDue && !isValidIsoDate(lineDue)) {
      throw new AppError(`Line ${i + 1}: Invalid due date.`, 400);
    }

    validated.push({
      lineOrder: i,
      accountId: line.accountId,
      partnerId: line.partnerId !== undefined ? line.partnerId : entryMeta.defaultPartnerId,
      branchId: line.branchId !== undefined ? line.branchId : entryMeta.defaultBranchId,
      label: (line.label ?? '').trim(),
      currency: txCurrency,
      debitCurrency: scaledToAmountString(drCurrScaled),
      creditCurrency: scaledToAmountString(crCurrScaled),
      exchangeRate: scaledToRateString(rateScaled),
      debit: scaledToAmountString(drBaseScaled),
      credit: scaledToAmountString(crBaseScaled),
      dueDate: lineDue,
    });
  }

  if (requireBalanced) {
    if (totalDebitBase <= 0n || totalCreditBase <= 0n) {
      throw new AppError('Journal entry totals must be strictly greater than zero.', 400);
    }
    if (totalDebitBase !== totalCreditBase) {
      throw new AppError(
        `Entry is unbalanced in ${baseCurrency}: Total Debit (${scaledToAmountString(totalDebitBase)}) != Total Credit (${scaledToAmountString(totalCreditBase)}).`,
        400,
      );
    }
  }

  return { lines: validated, totalDebitBase, totalCreditBase };
}

async function hydrateJournalEntries(entryIds: number[]): Promise<JournalEntryRecord[]> {
  if (entryIds.length === 0) return [];

  const poster = alias(users, 'je_poster');
  const creator = alias(users, 'je_creator');

  const headerRows = await db
    .select({
      id: journalEntries.id,
      entryNumber: journalEntries.entryNumber,
      accountingDate: journalEntries.accountingDate,
      journalId: journalEntries.journalId,
      journalCode: journals.code,
      journalNameAr: journals.nameAr,
      journalNameEn: journals.nameEn,
      journalType: journals.journalType,
      reference: journalEntries.reference,
      partnerId: journalEntries.partnerId,
      partnerCode: vendors.code,
      partnerName: vendors.name,
      companyId: journalEntries.companyId,
      branchId: journalEntries.branchId,
      branchCode: branches.code,
      branchNameAr: branches.nameAr,
      branchNameEn: branches.nameEn,
      currency: journalEntries.currency,
      baseCurrency: journalEntries.baseCurrency,
      exchangeRate: journalEntries.exchangeRate,
      description: journalEntries.description,
      status: journalEntries.status,
      sourceType: journalEntries.sourceType,
      sourceId: journalEntries.sourceId,
      reversalOfEntryId: journalEntries.reversalOfEntryId,
      reversedByEntryId: journalEntries.reversedByEntryId,
      reversalReason: journalEntries.reversalReason,
      dueDate: journalEntries.dueDate,
      postedAt: journalEntries.postedAt,
      postedByName: poster.fullName,
      createdByName: creator.fullName,
      createdAt: journalEntries.createdAt,
      updatedAt: journalEntries.updatedAt,
    })
    .from(journalEntries)
    .innerJoin(journals, eq(journalEntries.journalId, journals.id))
    .leftJoin(vendors, eq(journalEntries.partnerId, vendors.id))
    .leftJoin(branches, eq(journalEntries.branchId, branches.id))
    .leftJoin(poster, eq(journalEntries.postedBy, poster.id))
    .leftJoin(creator, eq(journalEntries.createdBy, creator.id))
    .where(inArray(journalEntries.id, entryIds))
    .orderBy(desc(journalEntries.accountingDate), desc(journalEntries.id));

  const lineRows = await db
    .select({
      id: journalEntryLines.id,
      entryId: journalEntryLines.entryId,
      lineOrder: journalEntryLines.lineOrder,
      accountId: journalEntryLines.accountId,
      accountCode: accounts.code,
      accountNameAr: accounts.nameAr,
      accountNameEn: accounts.nameEn,
      accountType: accounts.accountType,
      allowReconciliation: accounts.allowReconciliation,
      partnerId: journalEntryLines.partnerId,
      partnerCode: vendors.code,
      partnerName: vendors.name,
      branchId: journalEntryLines.branchId,
      branchCode: branches.code,
      branchNameAr: branches.nameAr,
      branchNameEn: branches.nameEn,
      label: journalEntryLines.label,
      currency: journalEntryLines.currency,
      debitCurrency: journalEntryLines.debitCurrency,
      creditCurrency: journalEntryLines.creditCurrency,
      exchangeRate: journalEntryLines.exchangeRate,
      debit: journalEntryLines.debit,
      credit: journalEntryLines.credit,
      dueDate: journalEntryLines.dueDate,
    })
    .from(journalEntryLines)
    .innerJoin(accounts, eq(journalEntryLines.accountId, accounts.id))
    .leftJoin(vendors, eq(journalEntryLines.partnerId, vendors.id))
    .leftJoin(branches, eq(journalEntryLines.branchId, branches.id))
    .where(inArray(journalEntryLines.entryId, entryIds))
    .orderBy(asc(journalEntryLines.lineOrder), asc(journalEntryLines.id));

  const linesByEntry = new Map<number, JournalEntryLineRecord[]>();
  for (const lr of lineRows) {
    const list = linesByEntry.get(lr.entryId) ?? [];
    list.push({
      id: lr.id,
      entryId: lr.entryId,
      lineOrder: lr.lineOrder,
      accountId: lr.accountId,
      accountCode: lr.accountCode,
      accountNameAr: lr.accountNameAr,
      accountNameEn: lr.accountNameEn,
      accountType: toAccountType(lr.accountType),
      allowReconciliation: lr.allowReconciliation,
      partnerId: lr.partnerId,
      partnerCode: lr.partnerCode ?? null,
      partnerName: lr.partnerName ?? null,
      branchId: lr.branchId,
      branchCode: lr.branchCode ?? null,
      branchNameAr: lr.branchNameAr ?? null,
      branchNameEn: lr.branchNameEn ?? null,
      label: lr.label,
      currency: lr.currency,
      debitCurrency: String(lr.debitCurrency),
      creditCurrency: String(lr.creditCurrency),
      exchangeRate: String(lr.exchangeRate),
      debit: String(lr.debit),
      credit: String(lr.credit),
      dueDate: lr.dueDate ?? null,
    });
    linesByEntry.set(lr.entryId, list);
  }

  return headerRows.map((h) => {
    const lines = linesByEntry.get(h.id) ?? [];
    const totalDebitBase = scaledToAmountString(sumAmountsScaled(lines.map((l) => l.debit)));
    const totalCreditBase = scaledToAmountString(sumAmountsScaled(lines.map((l) => l.credit)));
    return {
      id: h.id,
      entryNumber: h.entryNumber,
      accountingDate: h.accountingDate,
      journalId: h.journalId,
      journalCode: h.journalCode,
      journalNameAr: h.journalNameAr,
      journalNameEn: h.journalNameEn,
      journalType: toJournalType(h.journalType),
      reference: h.reference,
      partnerId: h.partnerId,
      partnerCode: h.partnerCode ?? null,
      partnerName: h.partnerName ?? null,
      companyId: h.companyId,
      branchId: h.branchId,
      branchCode: h.branchCode ?? null,
      branchNameAr: h.branchNameAr ?? null,
      branchNameEn: h.branchNameEn ?? null,
      currency: h.currency,
      baseCurrency: h.baseCurrency,
      exchangeRate: String(h.exchangeRate),
      description: h.description,
      status: toEntryStatus(h.status),
      sourceType: toSourceType(h.sourceType),
      sourceId: h.sourceId,
      reversalOfEntryId: h.reversalOfEntryId,
      reversedByEntryId: h.reversedByEntryId,
      reversalReason: h.reversalReason,
      dueDate: h.dueDate ?? null,
      totalDebitBase,
      totalCreditBase,
      postedAt: h.postedAt ? h.postedAt.toISOString() : null,
      postedByName: h.postedByName ?? null,
      createdByName: h.createdByName ?? null,
      createdAt: h.createdAt ? h.createdAt.toISOString() : null,
      updatedAt: h.updatedAt ? h.updatedAt.toISOString() : null,
      lines,
    };
  });
}

export async function listJournalEntriesForSession(
  session: CurrentSessionInfo,
  filters: {
    journalId?: number | null;
    partnerId?: number | null;
    branchId?: number | null;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
  } = {},
): Promise<JournalEntryRecord[]> {
  try {
    assertAccPermission(session, 'view', 'You do not have permission to view journal entries.');

    const conds = [];
    if (!session.isSuperAdmin) {
      if (session.user.branchId !== null) {
        if (filters.branchId && filters.branchId !== session.user.branchId) {
          throw new AppError('Branch access denied.', 403);
        }
        conds.push(eq(journalEntries.branchId, session.user.branchId));
      } else {
        if (filters.branchId) throw new AppError('Branch access denied.', 403);
        conds.push(isNull(journalEntries.branchId));
      }
    } else if (filters.branchId) {
      conds.push(eq(journalEntries.branchId, filters.branchId));
    }

    if (filters.journalId) conds.push(eq(journalEntries.journalId, filters.journalId));
    if (filters.partnerId) conds.push(eq(journalEntries.partnerId, filters.partnerId));
    if (
      filters.status === 'draft' ||
      filters.status === 'posted' ||
      filters.status === 'reversed' ||
      filters.status === 'cancelled'
    ) {
      conds.push(eq(journalEntries.status, filters.status));
    }
    if (filters.dateFrom && isValidIsoDate(filters.dateFrom)) {
      conds.push(gte(journalEntries.accountingDate, filters.dateFrom));
    }
    if (filters.dateTo && isValidIsoDate(filters.dateTo)) {
      conds.push(lte(journalEntries.accountingDate, filters.dateTo));
    }

    const q = db.select({ id: journalEntries.id }).from(journalEntries);
    const idRows =
      conds.length > 0
        ? await q.where(and(...conds)).orderBy(desc(journalEntries.accountingDate), desc(journalEntries.id)).limit(200)
        : await q.orderBy(desc(journalEntries.accountingDate), desc(journalEntries.id)).limit(200);

    const hydrated = await hydrateJournalEntries(idRows.map((r) => r.id));
    const search = (filters.search ?? '').trim().toLowerCase();
    if (!search) return hydrated;
    return hydrated.filter(
      (e) =>
        e.entryNumber.toLowerCase().includes(search) ||
        e.reference.toLowerCase().includes(search) ||
        e.description.toLowerCase().includes(search) ||
        (e.partnerName ?? '').toLowerCase().includes(search) ||
        (e.partnerCode ?? '').toLowerCase().includes(search),
    );
  } catch (error) {
    handleAccDbError('listJournalEntriesForSession', error);
  }
}

export async function getJournalEntryForSession(
  session: CurrentSessionInfo,
  entryId: number,
): Promise<{ entry: JournalEntryRecord; audit: AccountingAuditEntry[] }> {
  try {
    assertAccPermission(session, 'view', 'You do not have permission to view this journal entry.');
    const entries = await hydrateJournalEntries([entryId]);
    const entry = entries[0];
    if (!entry) throw new AppError('Journal entry not found.', 404);
    assertBranchScope(session, entry.branchId);

    const auditRows = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        summary: auditLogs.summary,
        actorName: users.fullName,
        actorEmail: users.email,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .where(
        and(eq(auditLogs.entityType, 'journal_entry'), eq(auditLogs.entityId, String(entryId))),
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(50);

    return {
      entry,
      audit: auditRows.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        summary: a.summary,
        actorName: a.actorName ?? '',
        actorEmail: a.actorEmail ?? '',
        createdAt: a.createdAt ? a.createdAt.toISOString() : null,
      })),
    };
  } catch (error) {
    handleAccDbError('getJournalEntryForSession', error);
  }
}

async function createJournalEntryDraftInternal(
  tx: DbTx,
  session: CurrentSessionInfo,
  input: JournalEntryInput,
  skipPermCheck = false,
): Promise<number> {
  if (!skipPermCheck) {
    assertAccPermission(session, 'create', 'You do not have permission to create journal entries.');
  }
  if (!isValidIsoDate(input.accountingDate)) {
    throw new AppError('Accounting date must be a valid YYYY-MM-DD date.', 400);
  }
  if (input.dueDate && !isValidIsoDate(input.dueDate)) {
    throw new AppError('Due date must be a valid YYYY-MM-DD date.', 400);
  }

  const ctx = await getActiveCompanyContext(tx);
  const effectiveBranchId = session.isSuperAdmin
    ? (input.branchId ?? null)
    : (session.user.branchId ?? null);

  if (!session.isSuperAdmin && input.branchId !== undefined && input.branchId !== null && input.branchId !== session.user.branchId) {
    throw new AppError('Branch access denied: cannot create entries for another branch.', 403);
  }

  const [journal] = await tx
    .select()
    .from(journals)
    .where(eq(journals.id, input.journalId))
    .limit(1);
  if (!journal) throw new AppError('Selected journal does not exist.', 400);
  if (!journal.isActive) throw new AppError(`Journal ${journal.code} is inactive.`, 400);
  assertCompanyScope(journal.companyId, ctx.companyId);
  assertJournalAllowsBranch(journal.allowedBranchIds, effectiveBranchId);

  if (input.partnerId) {
    const [partner] = await tx
      .select()
      .from(vendors)
      .where(eq(vendors.id, input.partnerId))
      .limit(1);
    if (!partner) throw new AppError('Selected partner/vendor does not exist.', 400);
    assertBranchScope(session, partner.branchId);
  }

  if (input.idempotencyKey && input.idempotencyKey.trim()) {
    const dupKey = await tx
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(eq(journalEntries.idempotencyKey, input.idempotencyKey.trim()))
      .limit(1);
    if (dupKey.length > 0) {
      throw new AppError('Duplicate journal entry submission prevented.', 409);
    }
  }

  const prepared = await validateAndPrepareJournalLines(
    tx,
    {
      companyId: ctx.companyId,
      defaultPartnerId: input.partnerId ?? null,
      defaultBranchId: effectiveBranchId,
      currency: input.currency,
      baseCurrency: ctx.baseCurrency,
      exchangeRate: input.exchangeRate,
      dueDate: input.dueDate ?? null,
      roundingMode: input.roundingMode,
    },
    input.lines,
    false, // allow saving draft before balancing; strictly enforced on post!
  );

  const tmpNumber = `DRAFT-TMP-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const [inserted] = await tx
    .insert(journalEntries)
    .values({
      entryNumber: tmpNumber,
      accountingDate: input.accountingDate,
      journalId: input.journalId,
      reference: (input.reference ?? '').trim(),
      partnerId: input.partnerId ?? null,
      companyId: ctx.companyId,
      branchId: effectiveBranchId,
      currency: input.currency.trim().toUpperCase(),
      baseCurrency: ctx.baseCurrency,
      exchangeRate: scaledToRateString(parseExchangeRate(input.exchangeRate)!),
      description: input.description.trim(),
      status: 'draft',
      sourceType: input.sourceType ?? 'manual',
      sourceId: input.sourceId ?? null,
      idempotencyKey: input.idempotencyKey?.trim() || null,
      dueDate: input.dueDate ?? null,
      createdBy: session.user.id,
      updatedBy: session.user.id,
      updatedAt: new Date(),
    })
    .returning({ id: journalEntries.id });

  const entryId = inserted!.id;
  await tx
    .update(journalEntries)
    .set({ entryNumber: `DRAFT-${String(entryId).padStart(5, '0')}` })
    .where(eq(journalEntries.id, entryId));

  await tx.insert(journalEntryLines).values(
    prepared.lines.map((l) => ({
      entryId,
      ...l,
    })),
  );

  await logAccAudit(
    session.user.id,
    'create',
    'journal_entry',
    String(entryId),
    `Created draft journal entry DRAFT-${String(entryId).padStart(5, '0')} in ${journal.code}`,
    tx,
  );

  return entryId;
}

export async function createJournalEntryDraftForSession(
  session: CurrentSessionInfo,
  input: JournalEntryInput,
): Promise<JournalEntryRecord> {
  try {
    const entryId = await db.transaction((tx) =>
      createJournalEntryDraftInternal(tx, session, input, false),
    );
    const hydrated = await hydrateJournalEntries([entryId]);
    return hydrated[0]!;
  } catch (error) {
    handleAccDbError('createJournalEntryDraftForSession', error, 'Duplicate journal entry submission.');
  }
}

export async function updateJournalEntryDraftForSession(
  session: CurrentSessionInfo,
  entryId: number,
  input: Omit<JournalEntryInput, 'idempotencyKey' | 'sourceType' | 'sourceId'>,
): Promise<JournalEntryRecord> {
  try {
    assertAccPermission(session, 'edit', 'You do not have permission to edit journal entries.');
    await db.transaction(async (tx) => {
      const lockRes = await tx.execute(
        sql`SELECT id, status, branch_id, company_id, source_type FROM journal_entries WHERE id = ${entryId} FOR UPDATE`,
      );
      const locked = lockRes.rows[0] as
        | { id: number; status: string; branch_id: number | null; company_id: number | null; source_type: string }
        | undefined;
      if (!locked) throw new AppError('Journal entry not found.', 404);
      if (locked.status !== 'draft') {
        throw new AppError(
          `Posted/locked journal entries are immutable (status: ${locked.status}). Use reversal instead.`,
          409,
        );
      }
      assertBranchScope(session, locked.branch_id);
      const ctx = await getActiveCompanyContext(tx);
      assertCompanyScope(locked.company_id, ctx.companyId);

      const nextBranchId = session.isSuperAdmin
        ? (input.branchId ?? locked.branch_id)
        : locked.branch_id;
      const [journal] = await tx.select().from(journals).where(eq(journals.id, input.journalId)).limit(1);
      if (!journal || !journal.isActive) throw new AppError('Selected journal is invalid or inactive.', 400);
      assertJournalAllowsBranch(journal.allowedBranchIds, nextBranchId);

      const prepared = await validateAndPrepareJournalLines(
        tx,
        {
          companyId: ctx.companyId,
          defaultPartnerId: input.partnerId ?? null,
          defaultBranchId: nextBranchId,
          currency: input.currency,
          baseCurrency: ctx.baseCurrency,
          exchangeRate: input.exchangeRate,
          dueDate: input.dueDate ?? null,
          roundingMode: input.roundingMode,
        },
        input.lines,
        false,
      );

      await tx
        .update(journalEntries)
        .set({
          accountingDate: input.accountingDate,
          journalId: input.journalId,
          reference: (input.reference ?? '').trim(),
          partnerId: input.partnerId ?? null,
          branchId: nextBranchId,
          currency: input.currency.trim().toUpperCase(),
          baseCurrency: ctx.baseCurrency,
          exchangeRate: scaledToRateString(parseExchangeRate(input.exchangeRate)!),
          description: input.description.trim(),
          dueDate: input.dueDate ?? null,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .where(eq(journalEntries.id, entryId));

      await tx.delete(journalEntryLines).where(eq(journalEntryLines.entryId, entryId));
      await tx.insert(journalEntryLines).values(
        prepared.lines.map((l) => ({
          entryId,
          ...l,
        })),
      );

      await logAccAudit(
        session.user.id,
        'update',
        'journal_entry',
        String(entryId),
        `Updated draft journal entry #${entryId}`,
        tx,
      );
    });

    const hydrated = await hydrateJournalEntries([entryId]);
    return hydrated[0]!;
  } catch (error) {
    handleAccDbError('updateJournalEntryDraftForSession', error);
  }
}

/**
 * Core atomic double-entry posting engine (callable inside an outer DB tx).
 * Uses row-level FOR UPDATE locks on both journal_entries and journals.
 */
async function postJournalEntryInternal(
  tx: DbTx,
  session: CurrentSessionInfo,
  entryId: number,
  skipPermCheck = false,
): Promise<string> {
  if (!skipPermCheck) {
    assertAccPermission(session, 'approve', 'You do not have permission to post journal entries.');
  }

  // 1. Lock entry row to prevent concurrent double-posting
  const lockEntryRes = await tx.execute(
    sql`SELECT id, status, journal_id, accounting_date, branch_id, company_id, currency, base_currency, exchange_rate FROM journal_entries WHERE id = ${entryId} FOR UPDATE`,
  );
  const entryRow = lockEntryRes.rows[0] as
    | {
        id: number;
        status: string;
        journal_id: number;
        accounting_date: string;
        branch_id: number | null;
        company_id: number | null;
        currency: string;
        base_currency: string;
        exchange_rate: string;
      }
    | undefined;

  if (!entryRow) throw new AppError('Journal entry not found.', 404);
  if (entryRow.status !== 'draft') {
    throw new AppError(
      `Journal entry cannot be posted because its status is '${entryRow.status}'.`,
      409,
    );
  }

  assertBranchScope(session, entryRow.branch_id);
  const ctx = await getActiveCompanyContext(tx);
  assertCompanyScope(entryRow.company_id, ctx.companyId);

  // 2. Lock journal row to allocate sequential entry number atomically
  const lockJournalRes = await tx.execute(
    sql`SELECT id, code, sequence_prefix, next_sequence_number, is_active, allowed_branch_ids FROM journals WHERE id = ${entryRow.journal_id} FOR UPDATE`,
  );
  const jRow = lockJournalRes.rows[0] as
    | {
        id: number;
        code: string;
        sequence_prefix: string;
        next_sequence_number: number;
        is_active: boolean;
        allowed_branch_ids: number[];
      }
    | undefined;
  if (!jRow || !jRow.is_active) {
    throw new AppError('Associated journal is missing or inactive.', 400);
  }
  assertJournalAllowsBranch(jRow.allowed_branch_ids, entryRow.branch_id);

  // 3. Re-validate all lines inside locked transaction
  const lineRows = await tx
    .select()
    .from(journalEntryLines)
    .where(eq(journalEntryLines.entryId, entryId))
    .orderBy(asc(journalEntryLines.lineOrder), asc(journalEntryLines.id));

  if (lineRows.length < 2) {
    throw new AppError('Cannot post: entry must contain at least 2 lines.', 400);
  }

  const accIds = Array.from(new Set(lineRows.map((l) => l.accountId)));
  const accRows = await tx.select().from(accounts).where(inArray(accounts.id, accIds));
  const accMap = new Map(accRows.map((a) => [a.id, a]));

  let totalDebitBase = 0n;
  let totalCreditBase = 0n;
  for (let i = 0; i < lineRows.length; i++) {
    const l = lineRows[i]!;
    const acc = accMap.get(l.accountId);
    if (!acc || !acc.isActive) {
      throw new AppError(`Cannot post: line ${i + 1} references an inactive/missing account.`, 400);
    }
    const drBase = parseNonNegativeAmount(String(l.debit));
    const crBase = parseNonNegativeAmount(String(l.credit));
    if (drBase === null || crBase === null) {
      throw new AppError(`Cannot post: line ${i + 1} contains negative or invalid values.`, 400);
    }
    if (drBase > 0n && crBase > 0n) {
      throw new AppError(`Cannot post: line ${i + 1} has both debit and credit.`, 400);
    }
    if (drBase === 0n && crBase === 0n) {
      throw new AppError(`Cannot post: line ${i + 1} has zero amount.`, 400);
    }
    totalDebitBase += drBase;
    totalCreditBase += crBase;
  }

  if (totalDebitBase <= 0n || totalCreditBase <= 0n) {
    throw new AppError('Cannot post: total debit and credit must be greater than zero.', 400);
  }
  if (totalDebitBase !== totalCreditBase) {
    throw new AppError(
      `Cannot post unbalanced entry in ${entryRow.base_currency}: Debit ${scaledToAmountString(totalDebitBase)} != Credit ${scaledToAmountString(totalCreditBase)}.`,
      400,
    );
  }

  // 4. Allocate final immutable entry number and post
  const seqNum = Number(jRow.next_sequence_number ?? 1);
  const year = String(entryRow.accounting_date).slice(0, 4);
  const prefix = jRow.sequence_prefix.endsWith('/') ? jRow.sequence_prefix : `${jRow.sequence_prefix}/`;
  const finalEntryNumber = `${prefix}${year}/${String(seqNum).padStart(5, '0')}`;

  await tx
    .update(journals)
    .set({ nextSequenceNumber: seqNum + 1, updatedAt: new Date() })
    .where(eq(journals.id, jRow.id));

  await tx
    .update(journalEntries)
    .set({
      entryNumber: finalEntryNumber,
      status: 'posted',
      postedAt: new Date(),
      postedBy: session.user.id,
      updatedBy: session.user.id,
      updatedAt: new Date(),
    })
    .where(eq(journalEntries.id, entryId));

  await logAccAudit(
    session.user.id,
    'post',
    'journal_entry',
    String(entryId),
    `Posted ${finalEntryNumber} (${scaledToAmountString(totalDebitBase)} ${entryRow.base_currency})`,
    tx,
  );

  return finalEntryNumber;
}

export async function postJournalEntryForSession(
  session: CurrentSessionInfo,
  entryId: number,
): Promise<JournalEntryRecord> {
  try {
    await db.transaction((tx) => postJournalEntryInternal(tx, session, entryId, false));
    const hydrated = await hydrateJournalEntries([entryId]);
    return hydrated[0]!;
  } catch (error) {
    handleAccDbError('postJournalEntryForSession', error, 'Entry already posted.');
  }
}

export async function cancelJournalEntryDraftForSession(
  session: CurrentSessionInfo,
  entryId: number,
  reason = '',
): Promise<JournalEntryRecord> {
  try {
    assertAccPermission(session, 'approve', 'You do not have permission to cancel entries.');
    await db.transaction(async (tx) => {
      const lockRes = await tx.execute(
        sql`SELECT id, status, branch_id, entry_number FROM journal_entries WHERE id = ${entryId} FOR UPDATE`,
      );
      const row = lockRes.rows[0] as
        | { id: number; status: string; branch_id: number | null; entry_number: string }
        | undefined;
      if (!row) throw new AppError('Journal entry not found.', 404);
      if (row.status !== 'draft') {
        throw new AppError(
          `Only Draft entries can be cancelled (current status: ${row.status}). Posted entries require reversal.`,
          409,
        );
      }
      assertBranchScope(session, row.branch_id);
      await tx
        .update(journalEntries)
        .set({
          status: 'cancelled',
          reversalReason: reason.trim(),
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .where(eq(journalEntries.id, entryId));
      await logAccAudit(
        session.user.id,
        'cancel',
        'journal_entry',
        String(entryId),
        `Cancelled draft ${row.entry_number}${reason.trim() ? `: ${reason.trim()}` : ''}`,
        tx,
      );
    });
    const hydrated = await hydrateJournalEntries([entryId]);
    return hydrated[0]!;
  } catch (error) {
    handleAccDbError('cancelJournalEntryDraftForSession', error);
  }
}

export async function reverseJournalEntryForSession(
  session: CurrentSessionInfo,
  entryId: number,
  input: { reversalDate: string; reason: string },
): Promise<{ original: JournalEntryRecord; reversal: JournalEntryRecord }> {
  try {
    assertAccPermission(session, 'approve', 'You do not have permission to reverse posted entries.');
    if (!isValidIsoDate(input.reversalDate)) {
      throw new AppError('Reversal date must be a valid YYYY-MM-DD date.', 400);
    }
    const reason = input.reason.trim();
    if (reason.length < 3) {
      throw new AppError('Please provide a clear reversal reason (at least 3 characters).', 400);
    }

    const reversalId = await db.transaction(async (tx) => {
      const lockRes = await tx.execute(
        sql`SELECT * FROM journal_entries WHERE id = ${entryId} FOR UPDATE`,
      );
      const orig = lockRes.rows[0] as
        | {
            id: number;
            entry_number: string;
            status: string;
            journal_id: number;
            reference: string;
            partner_id: number | null;
            company_id: number | null;
            branch_id: number | null;
            currency: string;
            base_currency: string;
            exchange_rate: string;
            description: string;
            due_date: string | null;
          }
        | undefined;
      if (!orig) throw new AppError('Journal entry not found.', 404);
      if (orig.status !== 'posted') {
        throw new AppError(`Only Posted entries can be reversed (current status: ${orig.status}).`, 409);
      }
      assertBranchScope(session, orig.branch_id);

      const origLines = await tx
        .select()
        .from(journalEntryLines)
        .where(eq(journalEntryLines.entryId, entryId))
        .orderBy(asc(journalEntryLines.lineOrder), asc(journalEntryLines.id));

      const lineIds = origLines.map((l) => l.id);
      if (lineIds.length > 0) {
        const activeRecs = await tx
          .select({ id: reconciliations.id })
          .from(reconciliations)
          .where(
            and(
              eq(reconciliations.isReversed, false),
              or(
                inArray(reconciliations.debitLineId, lineIds),
                inArray(reconciliations.creditLineId, lineIds),
              ),
            ),
          )
          .limit(1);
        if (activeRecs.length > 0) {
          throw new AppError(
            'Cannot reverse an entry that has active reconciliations. Reverse the reconciliations first.',
            409,
          );
        }
      }

      // Create balanced opposite entry swapping debit <-> credit on every line
      const revEntryId = await createJournalEntryDraftInternal(
        tx,
        session,
        {
          accountingDate: input.reversalDate,
          journalId: orig.journal_id,
          reference: `REV ${orig.entry_number}`,
          partnerId: orig.partner_id,
          branchId: orig.branch_id,
          currency: orig.currency,
          exchangeRate: String(orig.exchange_rate),
          description: `Reversal of ${orig.entry_number}: ${reason}`,
          dueDate: orig.due_date,
          sourceType: 'reversal',
          sourceId: orig.id,
          lines: origLines.map((l) => ({
            accountId: l.accountId,
            partnerId: l.partnerId,
            branchId: l.branchId,
            label: `Reversal: ${l.label}`,
            debitCurrency: String(l.creditCurrency),
            creditCurrency: String(l.debitCurrency),
            dueDate: l.dueDate,
          })),
        },
        true,
      );

      await tx
        .update(journalEntries)
        .set({ reversalOfEntryId: orig.id, reversalReason: reason })
        .where(eq(journalEntries.id, revEntryId));

      const revNumber = await postJournalEntryInternal(tx, session, revEntryId, true);

      await tx
        .update(journalEntries)
        .set({
          status: 'reversed',
          reversedByEntryId: revEntryId,
          reversalReason: reason,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .where(eq(journalEntries.id, entryId));

      // Keep linked vendor_bill / vendor_payment status consistent if this entry belonged to one
      await tx
        .update(vendorBills)
        .set({ status: 'reversed', updatedAt: new Date() })
        .where(eq(vendorBills.journalEntryId, entryId));
      await tx
        .update(vendorPayments)
        .set({ status: 'reversed', updatedAt: new Date() })
        .where(eq(vendorPayments.journalEntryId, entryId));

      await logAccAudit(
        session.user.id,
        'reverse',
        'journal_entry',
        String(entryId),
        `Reversed ${orig.entry_number} via ${revNumber}: ${reason}`,
        tx,
      );

      return revEntryId;
    });

    const hydrated = await hydrateJournalEntries([entryId, reversalId]);
    const original = hydrated.find((e) => e.id === entryId)!;
    const reversal = hydrated.find((e) => e.id === reversalId)!;
    return { original, reversal };
  } catch (error) {
    handleAccDbError('reverseJournalEntryForSession', error);
  }
}

// =========================================================
// 4. VENDOR BILLS (Connected to Double-Entry Engine)
// =========================================================

export interface VendorBillInput {
  vendorId: number;
  branchId: number | null;
  journalId: number;
  debitAccountId: number; // Explicitly configurable (Purchases / Inventory / Freight Cost)
  payableAccountId: number; // Must be payable & reconcilable
  billDate: string;
  dueDate: string;
  reference: string;
  description: string;
  amountCurrency: string;
  currency: string;
  exchangeRate: string;
  sourceTransactionId?: number | null;
  idempotencyKey?: string | null;
  roundingMode?: RoundingMode;
}

async function computeReconciledByLineIds(
  tx: DbTx,
  lineIds: number[],
): Promise<Map<number, bigint>> {
  const map = new Map<number, bigint>();
  if (lineIds.length === 0) return map;
  const rows = await tx
    .select({
      debitLineId: reconciliations.debitLineId,
      creditLineId: reconciliations.creditLineId,
      amountBase: reconciliations.amountBase,
    })
    .from(reconciliations)
    .where(
      and(
        eq(reconciliations.isReversed, false),
        or(
          inArray(reconciliations.debitLineId, lineIds),
          inArray(reconciliations.creditLineId, lineIds),
        ),
      ),
    );
  for (const r of rows) {
    const amt = parseNonNegativeAmount(String(r.amountBase)) ?? 0n;
    if (lineIds.includes(r.debitLineId)) {
      map.set(r.debitLineId, (map.get(r.debitLineId) ?? 0n) + amt);
    }
    if (lineIds.includes(r.creditLineId)) {
      map.set(r.creditLineId, (map.get(r.creditLineId) ?? 0n) + amt);
    }
  }
  return map;
}

function deriveSettlementStatus(
  originalScaled: bigint,
  reconciledScaled: bigint,
  side: 'credit_bill' | 'debit_payment',
): DerivedSettlementStatus {
  if (side === 'debit_payment') {
    if (reconciledScaled === 0n) return 'unallocated';
    if (reconciledScaled < originalScaled) return 'partial';
    return 'paid';
  }
  if (reconciledScaled === 0n) return 'unpaid';
  if (reconciledScaled < originalScaled) return 'partial';
  if (reconciledScaled === originalScaled) return 'paid';
  return 'overpaid';
}

export async function listVendorBillsForSession(
  session: CurrentSessionInfo,
  filters: { vendorId?: number | null; branchId?: number | null; status?: string } = {},
): Promise<VendorBillRecord[]> {
  try {
    assertBillPermission(session, 'view');
    const drAcc = alias(accounts, 'vb_dr_acc');
    const apAcc = alias(accounts, 'vb_ap_acc');

    const conds = [];
    if (!session.isSuperAdmin) {
      if (session.user.branchId !== null) {
        if (filters.branchId && filters.branchId !== session.user.branchId) {
          throw new AppError('Branch access denied.', 403);
        }
        conds.push(eq(vendorBills.branchId, session.user.branchId));
      } else {
        if (filters.branchId) throw new AppError('Branch access denied.', 403);
        conds.push(isNull(vendorBills.branchId));
      }
    } else if (filters.branchId) {
      conds.push(eq(vendorBills.branchId, filters.branchId));
    }

    if (filters.vendorId) conds.push(eq(vendorBills.vendorId, filters.vendorId));
    if (
      filters.status === 'draft' ||
      filters.status === 'posted' ||
      filters.status === 'reversed' ||
      filters.status === 'cancelled'
    ) {
      conds.push(eq(vendorBills.status, filters.status));
    }

    const baseQuery = db
      .select({
        id: vendorBills.id,
        billNumber: vendorBills.billNumber,
        vendorId: vendorBills.vendorId,
        vendorCode: vendors.code,
        vendorName: vendors.name,
        vendorType: vendors.vendorType,
        companyId: vendorBills.companyId,
        branchId: vendorBills.branchId,
        branchCode: branches.code,
        branchNameAr: branches.nameAr,
        branchNameEn: branches.nameEn,
        journalId: vendorBills.journalId,
        journalCode: journals.code,
        journalNameAr: journals.nameAr,
        journalNameEn: journals.nameEn,
        debitAccountId: vendorBills.debitAccountId,
        debitAccountCode: drAcc.code,
        debitAccountNameAr: drAcc.nameAr,
        debitAccountNameEn: drAcc.nameEn,
        payableAccountId: vendorBills.payableAccountId,
        payableAccountCode: apAcc.code,
        payableAccountNameAr: apAcc.nameAr,
        payableAccountNameEn: apAcc.nameEn,
        billDate: vendorBills.billDate,
        dueDate: vendorBills.dueDate,
        reference: vendorBills.reference,
        description: vendorBills.description,
        amountCurrency: vendorBills.amountCurrency,
        currency: vendorBills.currency,
        baseCurrency: vendorBills.baseCurrency,
        exchangeRate: vendorBills.exchangeRate,
        amountBase: vendorBills.amountBase,
        status: vendorBills.status,
        journalEntryId: vendorBills.journalEntryId,
        journalEntryNumber: journalEntries.entryNumber,
        postedAt: vendorBills.postedAt,
        createdAt: vendorBills.createdAt,
        updatedAt: vendorBills.updatedAt,
      })
      .from(vendorBills)
      .innerJoin(vendors, eq(vendorBills.vendorId, vendors.id))
      .innerJoin(journals, eq(vendorBills.journalId, journals.id))
      .innerJoin(drAcc, eq(vendorBills.debitAccountId, drAcc.id))
      .innerJoin(apAcc, eq(vendorBills.payableAccountId, apAcc.id))
      .leftJoin(branches, eq(vendorBills.branchId, branches.id))
      .leftJoin(journalEntries, eq(vendorBills.journalEntryId, journalEntries.id));

    const rows =
      conds.length > 0
        ? await baseQuery.where(and(...conds)).orderBy(desc(vendorBills.billDate), desc(vendorBills.id))
        : await baseQuery.orderBy(desc(vendorBills.billDate), desc(vendorBills.id));

    // Derive reconciled/remaining strictly from posted payable journal lines
    const jeIds = rows.map((r) => r.journalEntryId).filter((id): id is number => id !== null);
    const creditLineByEntry = new Map<number, { lineId: number; creditScaled: bigint }>();
    if (jeIds.length > 0) {
      const jeLines = await db
        .select({
          id: journalEntryLines.id,
          entryId: journalEntryLines.entryId,
          accountId: journalEntryLines.accountId,
          credit: journalEntryLines.credit,
        })
        .from(journalEntryLines)
        .where(inArray(journalEntryLines.entryId, jeIds));

      for (const l of jeLines) {
        const cr = parseNonNegativeAmount(String(l.credit)) ?? 0n;
        if (cr > 0n) {
          creditLineByEntry.set(l.entryId, { lineId: l.id, creditScaled: cr });
        }
      }
    }

    const reconciledMap = await computeReconciledByLineIds(
      db,
      Array.from(creditLineByEntry.values()).map((x) => x.lineId),
    );

    return rows.map((r) => {
      const origScaled = parseNonNegativeAmount(String(r.amountBase)) ?? 0n;
      let recScaled = 0n;
      if (r.status === 'posted' && r.journalEntryId) {
        const lineInfo = creditLineByEntry.get(r.journalEntryId);
        if (lineInfo) recScaled = reconciledMap.get(lineInfo.lineId) ?? 0n;
      }
      const remainingScaled = origScaled > recScaled ? origScaled - recScaled : 0n;
      const paymentStatus =
        r.status === 'posted'
          ? deriveSettlementStatus(origScaled, recScaled, 'credit_bill')
          : 'draft';

      return {
        id: r.id,
        billNumber: r.billNumber,
        vendorId: r.vendorId,
        vendorCode: r.vendorCode,
        vendorName: r.vendorName,
        vendorType: r.vendorType === 'external' ? 'external' : 'local',
        companyId: r.companyId,
        branchId: r.branchId,
        branchCode: r.branchCode ?? null,
        branchNameAr: r.branchNameAr ?? null,
        branchNameEn: r.branchNameEn ?? null,
        journalId: r.journalId,
        journalCode: r.journalCode,
        journalNameAr: r.journalNameAr,
        journalNameEn: r.journalNameEn,
        debitAccountId: r.debitAccountId,
        debitAccountCode: r.debitAccountCode,
        debitAccountNameAr: r.debitAccountNameAr,
        debitAccountNameEn: r.debitAccountNameEn,
        payableAccountId: r.payableAccountId,
        payableAccountCode: r.payableAccountCode,
        payableAccountNameAr: r.payableAccountNameAr,
        payableAccountNameEn: r.payableAccountNameEn,
        billDate: r.billDate,
        dueDate: r.dueDate,
        reference: r.reference,
        description: r.description,
        amountCurrency: String(r.amountCurrency),
        currency: r.currency,
        baseCurrency: r.baseCurrency,
        exchangeRate: String(r.exchangeRate),
        amountBase: String(r.amountBase),
        status: toEntryStatus(r.status),
        journalEntryId: r.journalEntryId,
        journalEntryNumber: r.journalEntryNumber ?? null,
        reconciledBase: scaledToAmountString(recScaled),
        remainingBase: scaledToAmountString(remainingScaled),
        paymentStatus,
        postedAt: r.postedAt ? r.postedAt.toISOString() : null,
        createdAt: r.createdAt ? r.createdAt.toISOString() : null,
        updatedAt: r.updatedAt ? r.updatedAt.toISOString() : null,
      };
    });
  } catch (error) {
    handleAccDbError('listVendorBillsForSession', error);
  }
}

export async function createVendorBillDraftForSession(
  session: CurrentSessionInfo,
  input: VendorBillInput,
): Promise<VendorBillRecord> {
  try {
    assertBillPermission(session, 'create');
    if (!isValidIsoDate(input.billDate) || !isValidIsoDate(input.dueDate)) {
      throw new AppError('Invalid bill or due date.', 400);
    }
    if (input.dueDate < input.billDate) {
      throw new AppError('Due date cannot be earlier than bill date.', 400);
    }
    const amtScaled = parsePositiveAmount(input.amountCurrency);
    if (!amtScaled) throw new AppError('Bill amount must be a positive decimal (max 4 decimals).', 400);
    const rateScaled = parseExchangeRate(input.exchangeRate);
    if (!rateScaled) throw new AppError('Exchange rate must be a positive decimal (max 8 decimals).', 400);

    const ctx = await getActiveCompanyContext();
    const txCurrency = input.currency.trim().toUpperCase();
    if (txCurrency === ctx.baseCurrency && rateScaled !== RATE_SCALE) {
      throw new AppError(`Exchange rate must be 1.00000000 for base currency (${ctx.baseCurrency}).`, 400);
    }
    const baseScaled =
      txCurrency === ctx.baseCurrency
        ? amtScaled
        : convertAmountToBase(amtScaled, rateScaled, ctx.baseCurrency, input.roundingMode ?? 'half_up');

    const billId = await db.transaction(async (tx) => {
      const [vendor] = await tx.select().from(vendors).where(eq(vendors.id, input.vendorId)).limit(1);
      if (!vendor) throw new AppError('Selected vendor does not exist.', 404);
      if (!vendor.isActive) throw new AppError('Cannot create a bill for an archived vendor.', 400);
      assertBranchScope(session, vendor.branchId);

      const effectiveBranchId = session.isSuperAdmin
        ? (input.branchId ?? vendor.branchId)
        : (session.user.branchId ?? null);
      if (!session.isSuperAdmin && input.branchId !== null && input.branchId !== session.user.branchId) {
        throw new AppError('Branch access denied.', 403);
      }

      const [journal] = await tx.select().from(journals).where(eq(journals.id, input.journalId)).limit(1);
      if (!journal || !journal.isActive) throw new AppError('Selected journal is invalid or inactive.', 400);
      assertJournalAllowsBranch(journal.allowedBranchIds, effectiveBranchId);

      const [debitAcc] = await tx.select().from(accounts).where(eq(accounts.id, input.debitAccountId)).limit(1);
      if (!debitAcc || !debitAcc.isActive) throw new AppError('Debit account is missing or inactive.', 400);

      const [payableAcc] = await tx.select().from(accounts).where(eq(accounts.id, input.payableAccountId)).limit(1);
      if (!payableAcc || !payableAcc.isActive) throw new AppError('Payable account is missing or inactive.', 400);
      if (payableAcc.accountType !== 'payable' || !payableAcc.allowReconciliation) {
        throw new AppError('Payable account must be of type "payable" and allow reconciliation.', 400);
      }

      const tmpNo = `BILL-TMP-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const [inserted] = await tx
        .insert(vendorBills)
        .values({
          billNumber: tmpNo,
          vendorId: input.vendorId,
          companyId: ctx.companyId,
          branchId: effectiveBranchId,
          journalId: input.journalId,
          debitAccountId: input.debitAccountId,
          payableAccountId: input.payableAccountId,
          billDate: input.billDate,
          dueDate: input.dueDate,
          reference: input.reference.trim(),
          description: input.description.trim(),
          amountCurrency: scaledToAmountString(amtScaled),
          currency: txCurrency,
          baseCurrency: ctx.baseCurrency,
          exchangeRate: scaledToRateString(rateScaled),
          amountBase: scaledToAmountString(baseScaled),
          status: 'draft', // NEVER auto-posted on create!
          sourceTransactionId: input.sourceTransactionId ?? null,
          idempotencyKey: input.idempotencyKey?.trim() || null,
          createdBy: session.user.id,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .returning({ id: vendorBills.id });

      const finalBillNo = `BILL-${input.billDate.slice(0, 4)}-${String(inserted!.id).padStart(5, '0')}`;
      await tx
        .update(vendorBills)
        .set({ billNumber: finalBillNo })
        .where(eq(vendorBills.id, inserted!.id));

      await logAccAudit(
        session.user.id,
        'create',
        'vendor_bill',
        String(inserted!.id),
        `Created draft vendor bill ${finalBillNo} for ${vendor.code} (${scaledToAmountString(amtScaled)} ${txCurrency})`,
        tx,
      );

      return inserted!.id;
    });

    const list = await listVendorBillsForSession(session, {});
    return list.find((b) => b.id === billId)!;
  } catch (error) {
    handleAccDbError('createVendorBillDraftForSession', error, 'Duplicate vendor bill submission.');
  }
}

export async function postVendorBillForSession(
  session: CurrentSessionInfo,
  billId: number,
): Promise<VendorBillRecord> {
  try {
    assertBillPermission(session, 'approve');
    await db.transaction(async (tx) => {
      const lockRes = await tx.execute(
        sql`SELECT * FROM vendor_bills WHERE id = ${billId} FOR UPDATE`,
      );
      const bill = lockRes.rows[0] as
        | {
            id: number;
            bill_number: string;
            vendor_id: number;
            branch_id: number | null;
            journal_id: number;
            debit_account_id: number;
            payable_account_id: number;
            bill_date: string;
            due_date: string;
            reference: string;
            description: string;
            amount_currency: string;
            currency: string;
            exchange_rate: string;
            status: string;
          }
        | undefined;
      if (!bill) throw new AppError('Vendor bill not found.', 404);
      if (bill.status !== 'draft') {
        throw new AppError(`Vendor bill is already '${bill.status}' and cannot be posted again.`, 409);
      }
      assertBranchScope(session, bill.branch_id);

      const entryId = await createJournalEntryDraftInternal(
        tx,
        session,
        {
          accountingDate: bill.bill_date,
          journalId: bill.journal_id,
          reference: bill.reference || bill.bill_number,
          partnerId: bill.vendor_id,
          branchId: bill.branch_id,
          currency: bill.currency,
          exchangeRate: String(bill.exchange_rate),
          description: `${bill.bill_number}: ${bill.description}`,
          dueDate: bill.due_date,
          sourceType: 'vendor_bill',
          sourceId: bill.id,
          lines: [
            {
              accountId: bill.debit_account_id,
              partnerId: bill.vendor_id,
              branchId: bill.branch_id,
              label: bill.description,
              debitCurrency: String(bill.amount_currency),
              creditCurrency: '0',
              dueDate: bill.due_date,
            },
            {
              accountId: bill.payable_account_id,
              partnerId: bill.vendor_id,
              branchId: bill.branch_id,
              label: `${bill.bill_number} — Accounts Payable`,
              debitCurrency: '0',
              creditCurrency: String(bill.amount_currency),
              dueDate: bill.due_date,
            },
          ],
        },
        true,
      );

      const entryNumber = await postJournalEntryInternal(tx, session, entryId, true);

      await tx
        .update(vendorBills)
        .set({
          status: 'posted',
          journalEntryId: entryId,
          postedAt: new Date(),
          postedBy: session.user.id,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .where(eq(vendorBills.id, billId));

      await logAccAudit(
        session.user.id,
        'post',
        'vendor_bill',
        String(billId),
        `Posted vendor bill ${bill.bill_number} -> ${entryNumber}`,
        tx,
      );
    });

    const list = await listVendorBillsForSession(session, {});
    return list.find((b) => b.id === billId)!;
  } catch (error) {
    handleAccDbError('postVendorBillForSession', error, 'Vendor bill already posted.');
  }
}

// =========================================================
// 5. VENDOR PAYMENTS (Separate from Reconciliation!)
// =========================================================

export interface VendorPaymentInput {
  vendorId: number;
  branchId: number | null;
  journalId: number;
  payableAccountId: number;
  liquidityAccountId: number; // Bank or Cash account
  paymentKind: VendorPaymentKind;
  paymentDate: string;
  reference: string;
  description: string;
  amountCurrency: string;
  currency: string;
  exchangeRate: string;
  idempotencyKey?: string | null;
  roundingMode?: RoundingMode;
}

export async function listVendorPaymentsForSession(
  session: CurrentSessionInfo,
  filters: { vendorId?: number | null; branchId?: number | null; status?: string } = {},
): Promise<VendorPaymentRecord[]> {
  try {
    assertPaymentPermission(session, 'view');
    const apAcc = alias(accounts, 'vp_ap_acc');
    const liqAcc = alias(accounts, 'vp_liq_acc');

    const conds = [];
    if (!session.isSuperAdmin) {
      if (session.user.branchId !== null) {
        if (filters.branchId && filters.branchId !== session.user.branchId) {
          throw new AppError('Branch access denied.', 403);
        }
        conds.push(eq(vendorPayments.branchId, session.user.branchId));
      } else {
        if (filters.branchId) throw new AppError('Branch access denied.', 403);
        conds.push(isNull(vendorPayments.branchId));
      }
    } else if (filters.branchId) {
      conds.push(eq(vendorPayments.branchId, filters.branchId));
    }

    if (filters.vendorId) conds.push(eq(vendorPayments.vendorId, filters.vendorId));
    if (
      filters.status === 'draft' ||
      filters.status === 'posted' ||
      filters.status === 'reversed' ||
      filters.status === 'cancelled'
    ) {
      conds.push(eq(vendorPayments.status, filters.status));
    }

    const baseQuery = db
      .select({
        id: vendorPayments.id,
        paymentNumber: vendorPayments.paymentNumber,
        vendorId: vendorPayments.vendorId,
        vendorCode: vendors.code,
        vendorName: vendors.name,
        vendorType: vendors.vendorType,
        companyId: vendorPayments.companyId,
        branchId: vendorPayments.branchId,
        branchCode: branches.code,
        branchNameAr: branches.nameAr,
        branchNameEn: branches.nameEn,
        journalId: vendorPayments.journalId,
        journalCode: journals.code,
        journalNameAr: journals.nameAr,
        journalNameEn: journals.nameEn,
        payableAccountId: vendorPayments.payableAccountId,
        payableAccountCode: apAcc.code,
        payableAccountNameAr: apAcc.nameAr,
        payableAccountNameEn: apAcc.nameEn,
        liquidityAccountId: vendorPayments.liquidityAccountId,
        liquidityAccountCode: liqAcc.code,
        liquidityAccountNameAr: liqAcc.nameAr,
        liquidityAccountNameEn: liqAcc.nameEn,
        paymentKind: vendorPayments.paymentKind,
        paymentDate: vendorPayments.paymentDate,
        reference: vendorPayments.reference,
        description: vendorPayments.description,
        amountCurrency: vendorPayments.amountCurrency,
        currency: vendorPayments.currency,
        baseCurrency: vendorPayments.baseCurrency,
        exchangeRate: vendorPayments.exchangeRate,
        amountBase: vendorPayments.amountBase,
        status: vendorPayments.status,
        journalEntryId: vendorPayments.journalEntryId,
        journalEntryNumber: journalEntries.entryNumber,
        postedAt: vendorPayments.postedAt,
        createdAt: vendorPayments.createdAt,
        updatedAt: vendorPayments.updatedAt,
      })
      .from(vendorPayments)
      .innerJoin(vendors, eq(vendorPayments.vendorId, vendors.id))
      .innerJoin(journals, eq(vendorPayments.journalId, journals.id))
      .innerJoin(apAcc, eq(vendorPayments.payableAccountId, apAcc.id))
      .innerJoin(liqAcc, eq(vendorPayments.liquidityAccountId, liqAcc.id))
      .leftJoin(branches, eq(vendorPayments.branchId, branches.id))
      .leftJoin(journalEntries, eq(vendorPayments.journalEntryId, journalEntries.id));

    const rows =
      conds.length > 0
        ? await baseQuery
            .where(and(...conds))
            .orderBy(desc(vendorPayments.paymentDate), desc(vendorPayments.id))
        : await baseQuery.orderBy(desc(vendorPayments.paymentDate), desc(vendorPayments.id));

    const jeIds = rows.map((r) => r.journalEntryId).filter((id): id is number => id !== null);
    const debitLineByEntry = new Map<number, number>();
    if (jeIds.length > 0) {
      const jeLines = await db
        .select({
          id: journalEntryLines.id,
          entryId: journalEntryLines.entryId,
          debit: journalEntryLines.debit,
        })
        .from(journalEntryLines)
        .where(inArray(journalEntryLines.entryId, jeIds));
      for (const l of jeLines) {
        if ((parseNonNegativeAmount(String(l.debit)) ?? 0n) > 0n) {
          debitLineByEntry.set(l.entryId, l.id);
        }
      }
    }

    const allocatedMap = await computeReconciledByLineIds(
      db,
      Array.from(debitLineByEntry.values()),
    );

    return rows.map((r) => {
      const origScaled = parseNonNegativeAmount(String(r.amountBase)) ?? 0n;
      let allocScaled = 0n;
      if (r.status === 'posted' && r.journalEntryId) {
        const lid = debitLineByEntry.get(r.journalEntryId);
        if (lid) allocScaled = allocatedMap.get(lid) ?? 0n;
      }
      const unallocScaled = origScaled > allocScaled ? origScaled - allocScaled : 0n;

      return {
        id: r.id,
        paymentNumber: r.paymentNumber,
        vendorId: r.vendorId,
        vendorCode: r.vendorCode,
        vendorName: r.vendorName,
        vendorType: r.vendorType === 'external' ? 'external' : 'local',
        companyId: r.companyId,
        branchId: r.branchId,
        branchCode: r.branchCode ?? null,
        branchNameAr: r.branchNameAr ?? null,
        branchNameEn: r.branchNameEn ?? null,
        journalId: r.journalId,
        journalCode: r.journalCode,
        journalNameAr: r.journalNameAr,
        journalNameEn: r.journalNameEn,
        payableAccountId: r.payableAccountId,
        payableAccountCode: r.payableAccountCode,
        payableAccountNameAr: r.payableAccountNameAr,
        payableAccountNameEn: r.payableAccountNameEn,
        liquidityAccountId: r.liquidityAccountId,
        liquidityAccountCode: r.liquidityAccountCode,
        liquidityAccountNameAr: r.liquidityAccountNameAr,
        liquidityAccountNameEn: r.liquidityAccountNameEn,
        paymentKind: toPaymentKind(r.paymentKind),
        paymentDate: r.paymentDate,
        reference: r.reference,
        description: r.description,
        amountCurrency: String(r.amountCurrency),
        currency: r.currency,
        baseCurrency: r.baseCurrency,
        exchangeRate: String(r.exchangeRate),
        amountBase: String(r.amountBase),
        status: toEntryStatus(r.status),
        journalEntryId: r.journalEntryId,
        journalEntryNumber: r.journalEntryNumber ?? null,
        allocatedBase: scaledToAmountString(allocScaled),
        unallocatedBase: scaledToAmountString(unallocScaled),
        postedAt: r.postedAt ? r.postedAt.toISOString() : null,
        createdAt: r.createdAt ? r.createdAt.toISOString() : null,
        updatedAt: r.updatedAt ? r.updatedAt.toISOString() : null,
      };
    });
  } catch (error) {
    handleAccDbError('listVendorPaymentsForSession', error);
  }
}

export async function createVendorPaymentDraftForSession(
  session: CurrentSessionInfo,
  input: VendorPaymentInput,
): Promise<VendorPaymentRecord> {
  try {
    assertPaymentPermission(session, 'create');
    if (!isValidIsoDate(input.paymentDate)) {
      throw new AppError('Invalid payment date.', 400);
    }
    const amtScaled = parsePositiveAmount(input.amountCurrency);
    if (!amtScaled) throw new AppError('Payment amount must be a positive decimal (max 4 decimals).', 400);
    const rateScaled = parseExchangeRate(input.exchangeRate);
    if (!rateScaled) throw new AppError('Exchange rate must be a positive decimal (max 8 decimals).', 400);

    const ctx = await getActiveCompanyContext();
    const txCurrency = input.currency.trim().toUpperCase();
    if (txCurrency === ctx.baseCurrency && rateScaled !== RATE_SCALE) {
      throw new AppError(`Exchange rate must be 1.00000000 for base currency (${ctx.baseCurrency}).`, 400);
    }
    const baseScaled =
      txCurrency === ctx.baseCurrency
        ? amtScaled
        : convertAmountToBase(amtScaled, rateScaled, ctx.baseCurrency, input.roundingMode ?? 'half_up');

    const paymentId = await db.transaction(async (tx) => {
      const [vendor] = await tx.select().from(vendors).where(eq(vendors.id, input.vendorId)).limit(1);
      if (!vendor) throw new AppError('Selected vendor does not exist.', 404);
      if (!vendor.isActive) throw new AppError('Cannot record a payment for an archived vendor.', 400);
      assertBranchScope(session, vendor.branchId);

      const effectiveBranchId = session.isSuperAdmin
        ? (input.branchId ?? vendor.branchId)
        : (session.user.branchId ?? null);
      if (!session.isSuperAdmin && input.branchId !== null && input.branchId !== session.user.branchId) {
        throw new AppError('Branch access denied.', 403);
      }

      const [journal] = await tx.select().from(journals).where(eq(journals.id, input.journalId)).limit(1);
      if (!journal || !journal.isActive) throw new AppError('Selected journal is invalid or inactive.', 400);
      if (journal.journalType !== 'bank' && journal.journalType !== 'cash') {
        throw new AppError('Vendor payments must use a Bank or Cash journal.', 400);
      }
      assertJournalAllowsBranch(journal.allowedBranchIds, effectiveBranchId);

      const [payableAcc] = await tx.select().from(accounts).where(eq(accounts.id, input.payableAccountId)).limit(1);
      if (!payableAcc || !payableAcc.isActive || payableAcc.accountType !== 'payable' || !payableAcc.allowReconciliation) {
        throw new AppError('Payable account must be active, type "payable", and allow reconciliation.', 400);
      }

      const [liqAcc] = await tx.select().from(accounts).where(eq(accounts.id, input.liquidityAccountId)).limit(1);
      if (!liqAcc || !liqAcc.isActive || (liqAcc.accountType !== 'bank' && liqAcc.accountType !== 'cash')) {
        throw new AppError('Liquidity account must be an active Bank or Cash account.', 400);
      }

      const tmpNo = `PAY-TMP-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const [inserted] = await tx
        .insert(vendorPayments)
        .values({
          paymentNumber: tmpNo,
          vendorId: input.vendorId,
          companyId: ctx.companyId,
          branchId: effectiveBranchId,
          journalId: input.journalId,
          payableAccountId: input.payableAccountId,
          liquidityAccountId: input.liquidityAccountId,
          paymentKind: input.paymentKind,
          paymentDate: input.paymentDate,
          reference: input.reference.trim(),
          description: input.description.trim(),
          amountCurrency: scaledToAmountString(amtScaled),
          currency: txCurrency,
          baseCurrency: ctx.baseCurrency,
          exchangeRate: scaledToRateString(rateScaled),
          amountBase: scaledToAmountString(baseScaled),
          status: 'draft',
          idempotencyKey: input.idempotencyKey?.trim() || null,
          createdBy: session.user.id,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .returning({ id: vendorPayments.id });

      const finalNo = `PAY-${input.paymentDate.slice(0, 4)}-${String(inserted!.id).padStart(5, '0')}`;
      await tx
        .update(vendorPayments)
        .set({ paymentNumber: finalNo })
        .where(eq(vendorPayments.id, inserted!.id));

      await logAccAudit(
        session.user.id,
        'create',
        'vendor_payment',
        String(inserted!.id),
        `Created draft vendor payment ${finalNo} (${input.paymentKind}) for ${vendor.code} (${scaledToAmountString(amtScaled)} ${txCurrency})`,
        tx,
      );

      return inserted!.id;
    });

    const list = await listVendorPaymentsForSession(session, {});
    return list.find((p) => p.id === paymentId)!;
  } catch (error) {
    handleAccDbError('createVendorPaymentDraftForSession', error, 'Duplicate vendor payment submission.');
  }
}

export async function postVendorPaymentForSession(
  session: CurrentSessionInfo,
  paymentId: number,
): Promise<VendorPaymentRecord> {
  try {
    assertPaymentPermission(session, 'approve');
    await db.transaction(async (tx) => {
      const lockRes = await tx.execute(
        sql`SELECT * FROM vendor_payments WHERE id = ${paymentId} FOR UPDATE`,
      );
      const pmt = lockRes.rows[0] as
        | {
            id: number;
            payment_number: string;
            vendor_id: number;
            branch_id: number | null;
            journal_id: number;
            payable_account_id: number;
            liquidity_account_id: number;
            payment_kind: string;
            payment_date: string;
            reference: string;
            description: string;
            amount_currency: string;
            currency: string;
            exchange_rate: string;
            status: string;
          }
        | undefined;
      if (!pmt) throw new AppError('Vendor payment not found.', 404);
      if (pmt.status !== 'draft') {
        throw new AppError(`Vendor payment is already '${pmt.status}'.`, 409);
      }
      assertBranchScope(session, pmt.branch_id);

      const entryId = await createJournalEntryDraftInternal(
        tx,
        session,
        {
          accountingDate: pmt.payment_date,
          journalId: pmt.journal_id,
          reference: pmt.reference || pmt.payment_number,
          partnerId: pmt.vendor_id,
          branchId: pmt.branch_id,
          currency: pmt.currency,
          exchangeRate: String(pmt.exchange_rate),
          description: `${pmt.payment_number} (${pmt.payment_kind}): ${pmt.description}`,
          sourceType: 'vendor_payment',
          sourceId: pmt.id,
          lines: [
            {
              accountId: pmt.payable_account_id,
              partnerId: pmt.vendor_id,
              branchId: pmt.branch_id,
              label: `${pmt.payment_number} — Vendor Payable Settlement`,
              debitCurrency: String(pmt.amount_currency),
              creditCurrency: '0',
            },
            {
              accountId: pmt.liquidity_account_id,
              partnerId: pmt.vendor_id,
              branchId: pmt.branch_id,
              label: pmt.description,
              debitCurrency: '0',
              creditCurrency: String(pmt.amount_currency),
            },
          ],
        },
        true,
      );

      const entryNumber = await postJournalEntryInternal(tx, session, entryId, true);

      await tx
        .update(vendorPayments)
        .set({
          status: 'posted',
          journalEntryId: entryId,
          postedAt: new Date(),
          postedBy: session.user.id,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .where(eq(vendorPayments.id, paymentId));

      await logAccAudit(
        session.user.id,
        'post',
        'vendor_payment',
        String(paymentId),
        `Posted vendor payment ${pmt.payment_number} -> ${entryNumber} (unreconciled until explicit allocation)`,
        tx,
      );
    });

    const list = await listVendorPaymentsForSession(session, {});
    return list.find((p) => p.id === paymentId)!;
  } catch (error) {
    handleAccDbError('postVendorPaymentForSession', error, 'Vendor payment already posted.');
  }
}

// =========================================================
// 6. RECONCILIATION ENGINE (Full, Partial, Reversal, History)
// =========================================================

export async function listOpenReconcilableLinesForSession(
  session: CurrentSessionInfo,
  filters: { partnerId?: number | null; accountId?: number | null; branchId?: number | null } = {},
): Promise<OpenReconcilableLine[]> {
  try {
    assertAccPermission(session, 'view', 'You do not have permission to view reconcilable lines.');

    const conds = [
      eq(journalEntries.status, 'posted'),
      eq(accounts.allowReconciliation, true),
    ];

    if (!session.isSuperAdmin) {
      if (session.user.branchId !== null) {
        if (filters.branchId && filters.branchId !== session.user.branchId) {
          throw new AppError('Branch access denied.', 403);
        }
        conds.push(eq(journalEntryLines.branchId, session.user.branchId));
      } else {
        if (filters.branchId) throw new AppError('Branch access denied.', 403);
        conds.push(isNull(journalEntryLines.branchId));
      }
    } else if (filters.branchId) {
      conds.push(eq(journalEntryLines.branchId, filters.branchId));
    }

    if (filters.partnerId) conds.push(eq(journalEntryLines.partnerId, filters.partnerId));
    if (filters.accountId) conds.push(eq(journalEntryLines.accountId, filters.accountId));

    const rows = await db
      .select({
        lineId: journalEntryLines.id,
        entryId: journalEntries.id,
        entryNumber: journalEntries.entryNumber,
        accountingDate: journalEntries.accountingDate,
        dueDate: journalEntryLines.dueDate,
        reference: journalEntries.reference,
        label: journalEntryLines.label,
        sourceType: journalEntries.sourceType,
        accountId: accounts.id,
        accountCode: accounts.code,
        accountNameAr: accounts.nameAr,
        accountNameEn: accounts.nameEn,
        accountType: accounts.accountType,
        partnerId: journalEntryLines.partnerId,
        partnerCode: vendors.code,
        partnerName: vendors.name,
        companyId: journalEntries.companyId,
        branchId: journalEntryLines.branchId,
        branchCode: branches.code,
        branchNameAr: branches.nameAr,
        branchNameEn: branches.nameEn,
        currency: journalEntryLines.currency,
        baseCurrency: journalEntries.baseCurrency,
        exchangeRate: journalEntryLines.exchangeRate,
        debit: journalEntryLines.debit,
        credit: journalEntryLines.credit,
        debitCurrency: journalEntryLines.debitCurrency,
        creditCurrency: journalEntryLines.creditCurrency,
      })
      .from(journalEntryLines)
      .innerJoin(journalEntries, eq(journalEntryLines.entryId, journalEntries.id))
      .innerJoin(accounts, eq(journalEntryLines.accountId, accounts.id))
      .innerJoin(vendors, eq(journalEntryLines.partnerId, vendors.id))
      .leftJoin(branches, eq(journalEntryLines.branchId, branches.id))
      .where(and(...conds))
      .orderBy(asc(journalEntries.accountingDate), asc(journalEntryLines.id));

    const reconciledMap = await computeReconciledByLineIds(
      db,
      rows.map((r) => r.lineId),
    );

    const open: OpenReconcilableLine[] = [];
    for (const r of rows) {
      if (!r.partnerId) continue;
      const drBase = parseNonNegativeAmount(String(r.debit)) ?? 0n;
      const crBase = parseNonNegativeAmount(String(r.credit)) ?? 0n;
      const side: 'debit' | 'credit' = drBase > 0n ? 'debit' : 'credit';
      const origBase = side === 'debit' ? drBase : crBase;
      const origCurr =
        side === 'debit'
          ? (parseNonNegativeAmount(String(r.debitCurrency)) ?? 0n)
          : (parseNonNegativeAmount(String(r.creditCurrency)) ?? 0n);
      const recBase = reconciledMap.get(r.lineId) ?? 0n;
      const remBase = origBase > recBase ? origBase - recBase : 0n;
      if (remBase <= 0n) continue;

      const rateScaled = parseExchangeRate(String(r.exchangeRate)) ?? RATE_SCALE;
      const remCurr =
        r.currency === r.baseCurrency
          ? remBase
          : roundDiv(remBase * RATE_SCALE, rateScaled, 'half_up');

      open.push({
        lineId: r.lineId,
        entryId: r.entryId,
        entryNumber: r.entryNumber,
        accountingDate: r.accountingDate,
        dueDate: r.dueDate ?? null,
        reference: r.reference,
        label: r.label,
        sourceType: toSourceType(r.sourceType),
        accountId: r.accountId,
        accountCode: r.accountCode,
        accountNameAr: r.accountNameAr,
        accountNameEn: r.accountNameEn,
        accountType: toAccountType(r.accountType),
        partnerId: r.partnerId,
        partnerCode: r.partnerCode,
        partnerName: r.partnerName,
        companyId: r.companyId,
        branchId: r.branchId,
        branchCode: r.branchCode ?? null,
        branchNameAr: r.branchNameAr ?? null,
        branchNameEn: r.branchNameEn ?? null,
        currency: r.currency,
        baseCurrency: r.baseCurrency,
        exchangeRate: String(r.exchangeRate),
        side,
        originalBase: scaledToAmountString(origBase),
        originalCurrency: scaledToAmountString(origCurr),
        reconciledBase: scaledToAmountString(recBase),
        remainingBase: scaledToAmountString(remBase),
        remainingCurrency: scaledToAmountString(remCurr),
      });
    }

    return open;
  } catch (error) {
    handleAccDbError('listOpenReconcilableLinesForSession', error);
  }
}

export async function listReconciliationsForSession(
  session: CurrentSessionInfo,
  filters: { partnerId?: number | null; includeReversed?: boolean } = {},
): Promise<ReconciliationRecord[]> {
  try {
    assertAccPermission(session, 'view', 'You do not have permission to view reconciliations.');
    const drLine = alias(journalEntryLines, 'rec_dr_line');
    const crLine = alias(journalEntryLines, 'rec_cr_line');
    const drEntry = alias(journalEntries, 'rec_dr_entry');
    const crEntry = alias(journalEntries, 'rec_cr_entry');

    const conds = [];
    if (filters.partnerId) conds.push(eq(reconciliations.partnerId, filters.partnerId));
    if (!filters.includeReversed) conds.push(eq(reconciliations.isReversed, false));
    if (!session.isSuperAdmin) {
      if (session.user.branchId !== null) {
        conds.push(eq(drEntry.branchId, session.user.branchId));
      } else {
        conds.push(isNull(drEntry.branchId));
      }
    }

    const baseQuery = db
      .select({
        id: reconciliations.id,
        reconciliationNumber: reconciliations.reconciliationNumber,
        companyId: reconciliations.companyId,
        partnerId: reconciliations.partnerId,
        partnerCode: vendors.code,
        partnerName: vendors.name,
        accountId: reconciliations.accountId,
        accountCode: accounts.code,
        accountNameAr: accounts.nameAr,
        accountNameEn: accounts.nameEn,
        debitLineId: reconciliations.debitLineId,
        debitEntryNumber: drEntry.entryNumber,
        debitEntryDate: drEntry.accountingDate,
        creditLineId: reconciliations.creditLineId,
        creditEntryNumber: crEntry.entryNumber,
        creditEntryDate: crEntry.accountingDate,
        currency: reconciliations.currency,
        amountBase: reconciliations.amountBase,
        amountCurrency: reconciliations.amountCurrency,
        reconciliationDate: reconciliations.reconciliationDate,
        notes: reconciliations.notes,
        isReversed: reconciliations.isReversed,
        reversedAt: reconciliations.reversedAt,
        reversalReason: reconciliations.reversalReason,
        createdByName: users.fullName,
        createdAt: reconciliations.createdAt,
      })
      .from(reconciliations)
      .innerJoin(vendors, eq(reconciliations.partnerId, vendors.id))
      .innerJoin(accounts, eq(reconciliations.accountId, accounts.id))
      .innerJoin(drLine, eq(reconciliations.debitLineId, drLine.id))
      .innerJoin(drEntry, eq(drLine.entryId, drEntry.id))
      .innerJoin(crLine, eq(reconciliations.creditLineId, crLine.id))
      .innerJoin(crEntry, eq(crLine.entryId, crEntry.id))
      .leftJoin(users, eq(reconciliations.createdBy, users.id));

    const rows =
      conds.length > 0
        ? await baseQuery
            .where(and(...conds))
            .orderBy(desc(reconciliations.reconciliationDate), desc(reconciliations.id))
        : await baseQuery.orderBy(
            desc(reconciliations.reconciliationDate),
            desc(reconciliations.id),
          );

    return rows.map((r) => ({
      id: r.id,
      reconciliationNumber: r.reconciliationNumber,
      companyId: r.companyId,
      partnerId: r.partnerId,
      partnerCode: r.partnerCode,
      partnerName: r.partnerName,
      accountId: r.accountId,
      accountCode: r.accountCode,
      accountNameAr: r.accountNameAr,
      accountNameEn: r.accountNameEn,
      debitLineId: r.debitLineId,
      debitEntryNumber: r.debitEntryNumber,
      debitEntryDate: r.debitEntryDate,
      creditLineId: r.creditLineId,
      creditEntryNumber: r.creditEntryNumber,
      creditEntryDate: r.creditEntryDate,
      currency: r.currency,
      amountBase: String(r.amountBase),
      amountCurrency: String(r.amountCurrency),
      reconciliationDate: r.reconciliationDate,
      notes: r.notes,
      isReversed: r.isReversed,
      reversedAt: r.reversedAt ? r.reversedAt.toISOString() : null,
      reversalReason: r.reversalReason,
      createdByName: r.createdByName ?? null,
      createdAt: r.createdAt ? r.createdAt.toISOString() : null,
    }));
  } catch (error) {
    handleAccDbError('listReconciliationsForSession', error);
  }
}

export interface CreateReconciliationInput {
  debitLineId: number;
  creditLineId: number;
  amountBase: string;
  reconciliationDate: string;
  notes?: string;
  idempotencyKey?: string | null;
}

export async function createReconciliationForSession(
  session: CurrentSessionInfo,
  input: CreateReconciliationInput,
): Promise<ReconciliationRecord> {
  try {
    assertAccPermission(session, 'approve', 'You do not have permission to reconcile journal lines.');
    if (!isValidIsoDate(input.reconciliationDate)) {
      throw new AppError('Invalid reconciliation date.', 400);
    }
    if (input.debitLineId === input.creditLineId) {
      throw new AppError('Debit and credit lines must be distinct.', 400);
    }
    const allocBaseScaled = parsePositiveAmount(input.amountBase);
    if (!allocBaseScaled) {
      throw new AppError('Allocation amount must be a positive decimal (max 4 decimals).', 400);
    }

    const recId = await db.transaction(async (tx) => {
      if (input.idempotencyKey?.trim()) {
        const dup = await tx
          .select({ id: reconciliations.id })
          .from(reconciliations)
          .where(eq(reconciliations.idempotencyKey, input.idempotencyKey.trim()))
          .limit(1);
        if (dup.length > 0) {
          throw new AppError('Duplicate reconciliation submission prevented.', 409);
        }
      }

      // Lock BOTH journal lines in ascending ID order to eliminate deadlocks and race conditions!
      const [firstId, secondId] =
        input.debitLineId < input.creditLineId
          ? [input.debitLineId, input.creditLineId]
          : [input.creditLineId, input.debitLineId];

      const lockedRes = await tx.execute(
        sql`SELECT l.id, l.entry_id, l.account_id, l.partner_id, l.branch_id, l.currency, l.exchange_rate, l.debit, l.credit,
                   e.status AS entry_status, e.company_id, e.base_currency,
                   a.allow_reconciliation, a.code AS account_code
            FROM journal_entry_lines l
            INNER JOIN journal_entries e ON e.id = l.entry_id
            INNER JOIN accounts a ON a.id = l.account_id
            WHERE l.id IN (${firstId}, ${secondId})
            ORDER BY l.id ASC
            FOR UPDATE OF l`,
      );

      type LockedLine = {
        id: number;
        entry_id: number;
        account_id: number;
        partner_id: number | null;
        branch_id: number | null;
        currency: string;
        exchange_rate: string;
        debit: string;
        credit: string;
        entry_status: string;
        company_id: number | null;
        base_currency: string;
        allow_reconciliation: boolean;
        account_code: string;
      };

      const rows = lockedRes.rows as LockedLine[];
      const dr = rows.find((r) => r.id === input.debitLineId);
      const cr = rows.find((r) => r.id === input.creditLineId);
      if (!dr || !cr) {
        throw new AppError('One or both journal lines do not exist.', 404);
      }

      // Strict eligibility & safety rules
      if (dr.entry_status !== 'posted' || cr.entry_status !== 'posted') {
        throw new AppError('Only lines from Posted journal entries can be reconciled.', 409);
      }
      if (!dr.allow_reconciliation || !cr.allow_reconciliation) {
        throw new AppError('Selected account does not allow reconciliation.', 400);
      }
      if (dr.account_id !== cr.account_id) {
        throw new AppError('Both lines must belong to the same account.', 400);
      }
      if (!dr.partner_id || !cr.partner_id || dr.partner_id !== cr.partner_id) {
        throw new AppError('Both lines must belong to the same partner/vendor.', 400);
      }
      if (dr.company_id !== cr.company_id) {
        throw new AppError('Cannot reconcile lines across different companies.', 403);
      }
      assertBranchScope(session, dr.branch_id);
      assertBranchScope(session, cr.branch_id);

      const drBaseOrig = parseNonNegativeAmount(String(dr.debit)) ?? 0n;
      const crBaseOrig = parseNonNegativeAmount(String(cr.credit)) ?? 0n;
      if (drBaseOrig <= 0n || crBaseOrig <= 0n) {
        throw new AppError('Reconciliation requires one debit line and one credit line.', 400);
      }

      // Compute remaining reconcilable balances strictly inside lock
      const activeRecs = await tx
        .select({
          debitLineId: reconciliations.debitLineId,
          creditLineId: reconciliations.creditLineId,
          amountBase: reconciliations.amountBase,
        })
        .from(reconciliations)
        .where(
          and(
            eq(reconciliations.isReversed, false),
            or(
              inArray(reconciliations.debitLineId, [dr.id, cr.id]),
              inArray(reconciliations.creditLineId, [dr.id, cr.id]),
            ),
          ),
        );

      let drAllocated = 0n;
      let crAllocated = 0n;
      for (const r of activeRecs) {
        const amt = parseNonNegativeAmount(String(r.amountBase)) ?? 0n;
        if (r.debitLineId === dr.id) drAllocated += amt;
        if (r.creditLineId === cr.id) crAllocated += amt;
      }

      const drRemaining = drBaseOrig - drAllocated;
      const crRemaining = crBaseOrig - crAllocated;

      if (allocBaseScaled > drRemaining) {
        throw new AppError(
          `Allocation (${scaledToAmountString(allocBaseScaled)}) exceeds debit line remaining balance (${scaledToAmountString(drRemaining)}).`,
          409,
        );
      }
      if (allocBaseScaled > crRemaining) {
        throw new AppError(
          `Allocation (${scaledToAmountString(allocBaseScaled)}) exceeds credit line remaining balance (${scaledToAmountString(crRemaining)}).`,
          409,
        );
      }

      const commonCurrency = dr.currency === cr.currency ? dr.currency : dr.base_currency;
      const rateScaled =
        commonCurrency === dr.base_currency
          ? RATE_SCALE
          : (parseExchangeRate(String(dr.exchange_rate)) ?? RATE_SCALE);
      const allocCurrScaled =
        commonCurrency === dr.base_currency
          ? allocBaseScaled
          : roundDiv(allocBaseScaled * RATE_SCALE, rateScaled, 'half_up');

      const tmpNo = `REC-TMP-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const [inserted] = await tx
        .insert(reconciliations)
        .values({
          reconciliationNumber: tmpNo,
          companyId: dr.company_id,
          partnerId: dr.partner_id,
          accountId: dr.account_id,
          debitLineId: dr.id,
          creditLineId: cr.id,
          currency: commonCurrency,
          amountBase: scaledToAmountString(allocBaseScaled),
          amountCurrency: scaledToAmountString(allocCurrScaled),
          reconciliationDate: input.reconciliationDate,
          notes: (input.notes ?? '').trim(),
          isReversed: false,
          idempotencyKey: input.idempotencyKey?.trim() || null,
          createdBy: session.user.id,
        })
        .returning({ id: reconciliations.id });

      const finalNo = `REC-${input.reconciliationDate.slice(0, 4)}-${String(inserted!.id).padStart(5, '0')}`;
      await tx
        .update(reconciliations)
        .set({ reconciliationNumber: finalNo })
        .where(eq(reconciliations.id, inserted!.id));

      await logAccAudit(
        session.user.id,
        'reconcile',
        'reconciliation',
        String(inserted!.id),
        `Reconciled ${finalNo}: Debit line #${dr.id} <-> Credit line #${cr.id} for ${scaledToAmountString(allocBaseScaled)} ${dr.base_currency}`,
        tx,
      );

      return inserted!.id;
    });

    const list = await listReconciliationsForSession(session, { includeReversed: true });
    return list.find((r) => r.id === recId)!;
  } catch (error) {
    handleAccDbError('createReconciliationForSession', error, 'Duplicate reconciliation submission.');
  }
}

export async function reverseReconciliationForSession(
  session: CurrentSessionInfo,
  reconciliationId: number,
  reason: string,
): Promise<ReconciliationRecord> {
  try {
    assertAccPermission(session, 'approve', 'You do not have permission to reverse reconciliations.');
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      throw new AppError('Please provide a reason for reversing this reconciliation.', 400);
    }

    await db.transaction(async (tx) => {
      const lockRes = await tx.execute(
        sql`SELECT r.id, r.reconciliation_number, r.is_reversed, r.debit_line_id, l.branch_id
            FROM reconciliations r
            INNER JOIN journal_entry_lines l ON l.id = r.debit_line_id
            WHERE r.id = ${reconciliationId}
            FOR UPDATE OF r`,
      );
      const row = lockRes.rows[0] as
        | { id: number; reconciliation_number: string; is_reversed: boolean; branch_id: number | null }
        | undefined;
      if (!row) throw new AppError('Reconciliation record not found.', 404);
      if (row.is_reversed) throw new AppError('Reconciliation is already reversed.', 409);
      assertBranchScope(session, row.branch_id);

      await tx
        .update(reconciliations)
        .set({
          isReversed: true,
          reversedAt: new Date(),
          reversedBy: session.user.id,
          reversalReason: cleanReason,
        })
        .where(eq(reconciliations.id, reconciliationId));

      await logAccAudit(
        session.user.id,
        'reverse',
        'reconciliation',
        String(reconciliationId),
        `Reversed reconciliation ${row.reconciliation_number}: ${cleanReason}`,
        tx,
      );
    });

    const list = await listReconciliationsForSession(session, { includeReversed: true });
    return list.find((r) => r.id === reconciliationId)!;
  } catch (error) {
    handleAccDbError('reverseReconciliationForSession', error);
  }
}

// =========================================================
// 7. GENERAL LEDGER & DYNAMIC VENDOR STATEMENTS
// =========================================================

export async function getGeneralLedgerForSession(
  session: CurrentSessionInfo,
  filters: {
    accountId?: number | null;
    partnerId?: number | null;
    branchId?: number | null;
    dateFrom?: string;
    dateTo?: string;
  } = {},
): Promise<{ baseCurrency: string; openingBalance: string; lines: GeneralLedgerLine[] }> {
  try {
    assertAccPermission(session, 'view', 'You do not have permission to view the General Ledger.');
    const ctx = await getActiveCompanyContext();

    const conds = [inArray(journalEntries.status, ['posted', 'reversed'])];
    if (!session.isSuperAdmin) {
      if (session.user.branchId !== null) {
        if (filters.branchId && filters.branchId !== session.user.branchId) {
          throw new AppError('Branch access denied.', 403);
        }
        conds.push(eq(journalEntryLines.branchId, session.user.branchId));
      } else {
        if (filters.branchId) throw new AppError('Branch access denied.', 403);
        conds.push(isNull(journalEntryLines.branchId));
      }
    } else if (filters.branchId) {
      conds.push(eq(journalEntryLines.branchId, filters.branchId));
    }

    if (filters.accountId) conds.push(eq(journalEntryLines.accountId, filters.accountId));
    if (filters.partnerId) conds.push(eq(journalEntryLines.partnerId, filters.partnerId));

    const rows = await db
      .select({
        lineId: journalEntryLines.id,
        entryId: journalEntries.id,
        entryNumber: journalEntries.entryNumber,
        accountingDate: journalEntries.accountingDate,
        journalCode: journals.code,
        accountId: accounts.id,
        accountCode: accounts.code,
        accountNameAr: accounts.nameAr,
        accountNameEn: accounts.nameEn,
        partnerId: journalEntryLines.partnerId,
        partnerCode: vendors.code,
        partnerName: vendors.name,
        branchId: journalEntryLines.branchId,
        branchCode: branches.code,
        label: journalEntryLines.label,
        reference: journalEntries.reference,
        currency: journalEntryLines.currency,
        debit: journalEntryLines.debit,
        credit: journalEntryLines.credit,
        debitCurrency: journalEntryLines.debitCurrency,
        creditCurrency: journalEntryLines.creditCurrency,
      })
      .from(journalEntryLines)
      .innerJoin(journalEntries, eq(journalEntryLines.entryId, journalEntries.id))
      .innerJoin(journals, eq(journalEntries.journalId, journals.id))
      .innerJoin(accounts, eq(journalEntryLines.accountId, accounts.id))
      .leftJoin(vendors, eq(journalEntryLines.partnerId, vendors.id))
      .leftJoin(branches, eq(journalEntryLines.branchId, branches.id))
      .where(and(...conds))
      .orderBy(asc(journalEntries.accountingDate), asc(journalEntries.id), asc(journalEntryLines.lineOrder));

    let openingScaled = 0n;
    const periodRows = [];
    for (const r of rows) {
      const dr = parseNonNegativeAmount(String(r.debit)) ?? 0n;
      const cr = parseNonNegativeAmount(String(r.credit)) ?? 0n;
      if (filters.dateFrom && isValidIsoDate(filters.dateFrom) && r.accountingDate < filters.dateFrom) {
        openingScaled += dr - cr;
        continue;
      }
      if (filters.dateTo && isValidIsoDate(filters.dateTo) && r.accountingDate > filters.dateTo) {
        continue;
      }
      periodRows.push({ r, dr, cr });
    }

    let running = openingScaled;
    const lines: GeneralLedgerLine[] = periodRows.map(({ r, dr, cr }) => {
      running += dr - cr;
      return {
        lineId: r.lineId,
        entryId: r.entryId,
        entryNumber: r.entryNumber,
        accountingDate: r.accountingDate,
        journalCode: r.journalCode,
        accountId: r.accountId,
        accountCode: r.accountCode,
        accountNameAr: r.accountNameAr,
        accountNameEn: r.accountNameEn,
        partnerId: r.partnerId,
        partnerCode: r.partnerCode ?? null,
        partnerName: r.partnerName ?? null,
        branchId: r.branchId,
        branchCode: r.branchCode ?? null,
        label: r.label,
        reference: r.reference,
        currency: r.currency,
        debit: String(r.debit),
        credit: String(r.credit),
        debitCurrency: String(r.debitCurrency),
        creditCurrency: String(r.creditCurrency),
        runningBalanceBase: scaledToAmountString(running),
      };
    });

    return {
      baseCurrency: ctx.baseCurrency,
      openingBalance: scaledToAmountString(openingScaled),
      lines,
    };
  } catch (error) {
    handleAccDbError('getGeneralLedgerForSession', error);
  }
}

export async function getVendorStatementForSession(
  session: CurrentSessionInfo,
  filters: {
    vendorId: number;
    branchId?: number | null;
    dateFrom?: string;
    dateTo?: string;
    currency?: string;
    paymentStatus?: string;
  },
): Promise<VendorStatementResult> {
  try {
    if (
      !session.isSuperAdmin &&
      !hasPermission(session, 'accounting', 'view') &&
      !hasPermission(session, 'vendors', 'view') &&
      !hasPermission(session, 'external_suppliers', 'view')
    ) {
      throw new AppError('You do not have permission to view vendor statements.', 403);
    }

    const [vendor] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.id, filters.vendorId))
      .limit(1);
    if (!vendor) throw new AppError('Vendor not found.', 404);
    assertBranchScope(session, vendor.branchId);

    const ctx = await getActiveCompanyContext();
    const conds = [
      inArray(journalEntries.status, ['posted', 'reversed']),
      eq(accounts.accountType, 'payable'),
      eq(journalEntryLines.partnerId, filters.vendorId),
    ];

    if (!session.isSuperAdmin) {
      if (session.user.branchId !== null) {
        if (filters.branchId && filters.branchId !== session.user.branchId) {
          throw new AppError('Branch access denied.', 403);
        }
        conds.push(eq(journalEntryLines.branchId, session.user.branchId));
      } else {
        conds.push(isNull(journalEntryLines.branchId));
      }
    } else if (filters.branchId) {
      conds.push(eq(journalEntryLines.branchId, filters.branchId));
    }

    if (filters.currency && filters.currency.trim()) {
      conds.push(eq(journalEntryLines.currency, filters.currency.trim().toUpperCase()));
    }

    const rows = await db
      .select({
        lineId: journalEntryLines.id,
        entryId: journalEntries.id,
        accountingDate: journalEntries.accountingDate,
        entryNumber: journalEntries.entryNumber,
        reference: journalEntries.reference,
        label: journalEntryLines.label,
        description: journalEntries.description,
        accountCode: accounts.code,
        accountNameAr: accounts.nameAr,
        accountNameEn: accounts.nameEn,
        currency: journalEntryLines.currency,
        debit: journalEntryLines.debit,
        credit: journalEntryLines.credit,
        dueDate: journalEntryLines.dueDate,
      })
      .from(journalEntryLines)
      .innerJoin(journalEntries, eq(journalEntryLines.entryId, journalEntries.id))
      .innerJoin(accounts, eq(journalEntryLines.accountId, accounts.id))
      .where(and(...conds))
      .orderBy(asc(journalEntries.accountingDate), asc(journalEntries.id), asc(journalEntryLines.id));

    const reconciledMap = await computeReconciledByLineIds(
      db,
      rows.map((r) => r.lineId),
    );

    // Payable normal balance = Credit - Debit (positive = owed to vendor)
    let openingScaled = 0n;
    const periodItems = [];

    for (const r of rows) {
      const dr = parseNonNegativeAmount(String(r.debit)) ?? 0n;
      const cr = parseNonNegativeAmount(String(r.credit)) ?? 0n;
      if (filters.dateFrom && isValidIsoDate(filters.dateFrom) && r.accountingDate < filters.dateFrom) {
        openingScaled += cr - dr;
        continue;
      }
      if (filters.dateTo && isValidIsoDate(filters.dateTo) && r.accountingDate > filters.dateTo) {
        continue;
      }
      periodItems.push({ r, dr, cr });
    }

    let runningScaled = openingScaled;
    let totalDebitScaled = 0n;
    let totalCreditScaled = 0n;
    let totalRemainingPayableScaled = 0n;
    const lines: VendorStatementLine[] = [];

    for (const { r, dr, cr } of periodItems) {
      runningScaled += cr - dr;
      totalDebitScaled += dr;
      totalCreditScaled += cr;

      const isBillCredit = cr > 0n;
      const origScaled = isBillCredit ? cr : dr;
      const recScaled = reconciledMap.get(r.lineId) ?? 0n;
      const remScaled = origScaled > recScaled ? origScaled - recScaled : 0n;
      const status = deriveSettlementStatus(
        origScaled,
        recScaled,
        isBillCredit ? 'credit_bill' : 'debit_payment',
      );

      if (isBillCredit) totalRemainingPayableScaled += remScaled;

      if (filters.paymentStatus && filters.paymentStatus !== 'all' && status !== filters.paymentStatus) {
        continue;
      }

      lines.push({
        lineId: r.lineId,
        entryId: r.entryId,
        transactionDate: r.accountingDate,
        documentNumber: r.entryNumber,
        reference: r.reference,
        description: r.label || r.description,
        accountCode: r.accountCode,
        accountNameAr: r.accountNameAr,
        accountNameEn: r.accountNameEn,
        currency: r.currency,
        debit: scaledToAmountString(dr),
        credit: scaledToAmountString(cr),
        runningBalance: scaledToAmountString(runningScaled),
        dueDate: r.dueDate ?? null,
        originalAmount: scaledToAmountString(origScaled),
        reconciledAmount: scaledToAmountString(recScaled),
        remainingBalance: scaledToAmountString(remScaled),
        paymentStatus: status,
      });
    }

    return {
      vendor: {
        id: vendor.id,
        code: vendor.code,
        name: vendor.name,
        currency: vendor.currency,
      },
      baseCurrency: ctx.baseCurrency,
      openingBalance: scaledToAmountString(openingScaled),
      closingBalance: scaledToAmountString(runningScaled),
      totalDebit: scaledToAmountString(totalDebitScaled),
      totalCredit: scaledToAmountString(totalCreditScaled),
      totalRemainingPayable: scaledToAmountString(totalRemainingPayableScaled),
      lines,
    };
  } catch (error) {
    handleAccDbError('getVendorStatementForSession', error);
  }
}

export { AMOUNT_SCALE };
