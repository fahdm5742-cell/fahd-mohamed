import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  AppError,
  createBranch,
  createInvitation,
  createRole,
  createVendorForSession,
  createVendorTransactionForSession,
  deleteBranch,
  deleteRole,
  getCompanySettings,
  getOrCreateSessionForFirebaseUser,
  getSetupOverview,
  getVendorForSession,
  getVendorTransactionForSession,
  hasPermission,
  listBranches,
  listInvitations,
  listRoles,
  listUsers,
  listVendorsForSession,
  listVendorTransactionsForSession,
  revokeInvitation,
  setVendorArchiveStateForSession,
  updateBranch,
  updateRole,
  updateUser,
  updateVendorForSession,
  updateVendorTransactionForSession,
  upsertCompanySettings,
} from './src/db/queries.ts';
import { isValidIsoDate, normalizePositiveDecimal } from './src/lib/decimal.ts';
import {
  listAccountsForSession,
  createAccountForSession,
  updateAccountForSession,
  listJournalsForSession,
  createJournalForSession,
  updateJournalForSession,
  listJournalEntriesForSession,
  getJournalEntryForSession,
  createJournalEntryDraftForSession,
  updateJournalEntryDraftForSession,
  postJournalEntryForSession,
  cancelJournalEntryDraftForSession,
  reverseJournalEntryForSession,
  listVendorBillsForSession,
  createVendorBillDraftForSession,
  postVendorBillForSession,
  listVendorPaymentsForSession,
  createVendorPaymentDraftForSession,
  postVendorPaymentForSession,
  listOpenReconcilableLinesForSession,
  listReconciliationsForSession,
  createReconciliationForSession,
  reverseReconciliationForSession,
  getGeneralLedgerForSession,
  getVendorStatementForSession,
} from './src/db/accountingQueries.ts';
import {
  parseExchangeRate,
  parseNonNegativeAmount,
  parsePositiveAmount,
} from './src/lib/accountingMath.ts';
import {
  ALL_MODULE_IDS,
  ALL_PERMISSION_ACTIONS,
  type PermissionMap,
} from './src/shared/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

// Validation Schemas
const companySchema = z.object({
  nameAr: z.string().trim().min(1).max(200),
  nameEn: z.string().trim().min(1).max(200),
  legalName: z.string().trim().max(250).default(''),
  taxNumber: z.string().trim().max(80).default(''),
  commercialReg: z.string().trim().max(80).default(''),
  baseCurrency: z.string().trim().min(3).max(3).toUpperCase(),
  fiscalYearStartMonth: z.number().int().min(1).max(12),
  email: z.string().trim().email().or(z.literal('')).default(''),
  phone: z.string().trim().max(40).default(''),
  website: z
    .string()
    .trim()
    .max(250)
    .refine(
      (val) =>
        val === '' ||
        val.startsWith('https://') ||
        val.startsWith('http://'),
      'Website must start with http:// or https://',
    )
    .default(''),
  addressAr: z.string().trim().max(400).default(''),
  addressEn: z.string().trim().max(400).default(''),
  city: z.string().trim().max(120).default(''),
  country: z.string().trim().max(120).default(''),
  defaultLanguage: z.enum(['ar', 'en']).default('ar'),
  timezone: z.string().trim().min(1).max(80).default('Asia/Riyadh'),
});

const branchCreateSchema = z.object({
  code: z.string().trim().min(2).max(24),
  nameAr: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  city: z.string().trim().max(120).default(''),
  country: z.string().trim().max(120).default(''),
  address: z.string().trim().max(300).default(''),
  phone: z.string().trim().max(40).default(''),
  email: z.string().trim().email().or(z.literal('')).default(''),
  managerName: z.string().trim().max(120).default(''),
  isHeadquarters: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

const branchUpdateSchema = branchCreateSchema.partial();

const permissionMapSchema = z.record(z.string(), z.record(z.string(), z.boolean())).transform((raw) => {
  const clean: PermissionMap = {};
  for (const mod of ALL_MODULE_IDS) {
    const modRaw = raw[mod];
    if (modRaw && typeof modRaw === 'object') {
      clean[mod] = {};
      for (const action of ALL_PERMISSION_ACTIONS) {
        if (typeof modRaw[action] === 'boolean') {
          clean[mod]![action] = modRaw[action];
        }
      }
    }
  }
  return clean;
});

const roleCreateSchema = z.object({
  code: z.string().trim().min(2).max(40),
  nameAr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  descriptionAr: z.string().trim().max(400).default(''),
  descriptionEn: z.string().trim().max(400).default(''),
  permissions: permissionMapSchema.default({}),
});

const roleUpdateSchema = z.object({
  nameAr: z.string().trim().min(1).max(120).optional(),
  nameEn: z.string().trim().min(1).max(120).optional(),
  descriptionAr: z.string().trim().max(400).optional(),
  descriptionEn: z.string().trim().max(400).optional(),
  permissions: permissionMapSchema.optional(),
});

const userUpdateSchema = z.object({
  fullName: z.string().trim().min(1).max(160).optional(),
  jobTitle: z.string().trim().max(120).optional(),
  status: z.enum(['active', 'inactive', 'pending']).optional(),
  roleId: z.number().int().positive().nullable().optional(),
  branchId: z.number().int().positive().nullable().optional(),
});

const invitationCreateSchema = z.object({
  email: z.string().trim().email().max(180),
  fullName: z.string().trim().max(160).default(''),
  jobTitle: z.string().trim().max(120).default(''),
  roleId: z.number().int().positive().nullable().default(null),
  branchId: z.number().int().positive().nullable().default(null),
});

function parseIdParam(raw: string): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError('Invalid identifier.', 400);
  }
  return num;
}

function sendError(res: express.Response, error: unknown): void {
  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: 'Validation failed.',
      details: error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    });
    return;
  }
  if (error instanceof AppError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error('Unhandled API error:', error);
  res.status(500).json({ error: 'An unexpected error occurred. Please try again later.' });
}

async function resolveSession(req: AuthRequest) {
  const uid = req.user?.uid;
  const email = req.user?.email;
  if (!uid || !email) {
    throw new AppError('Verified user account with email is required.', 401);
  }
  return getOrCreateSessionForFirebaseUser(uid, email, req.user?.name);
}

// Health endpoint (does not expose DB internals)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Authenticated session & bootstrap endpoint
app.get('/api/session', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const overview = await getSetupOverview();
    res.json({ session, overview });
  } catch (error) {
    sendError(res, error);
  }
});

// Company Settings
app.get('/api/company', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (session.user.status !== 'active') {
      throw new AppError('Your account is currently inactive.', 403);
    }
    const company = await getCompanySettings();
    res.json({ company });
  } catch (error) {
    sendError(res, error);
  }
});

app.put('/api/company', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (!hasPermission(session, 'settings', 'edit')) {
      throw new AppError('You do not have permission to update company settings.', 403);
    }
    const parsed = companySchema.parse(req.body);
    const company = await upsertCompanySettings(parsed, session.user.id);
    const overview = await getSetupOverview();
    res.json({ company, overview });
  } catch (error) {
    sendError(res, error);
  }
});

// Branches
app.get('/api/branches', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (session.user.status !== 'active') {
      throw new AppError('Your account is currently inactive.', 403);
    }
    const rows = await listBranches();
    res.json({ branches: rows });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/branches', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (!hasPermission(session, 'settings', 'create')) {
      throw new AppError('You do not have permission to create branches.', 403);
    }
    const parsed = branchCreateSchema.parse(req.body);
    const branch = await createBranch(parsed, session.user.id);
    const overview = await getSetupOverview();
    res.status(201).json({ branch, overview });
  } catch (error) {
    sendError(res, error);
  }
});

app.put('/api/branches/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (!hasPermission(session, 'settings', 'edit')) {
      throw new AppError('You do not have permission to edit branches.', 403);
    }
    const branchId = parseIdParam(String(req.params['id']));
    const parsed = branchUpdateSchema.parse(req.body);
    const branch = await updateBranch(branchId, parsed, session.user.id);
    const overview = await getSetupOverview();
    res.json({ branch, overview });
  } catch (error) {
    sendError(res, error);
  }
});

app.delete('/api/branches/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (!hasPermission(session, 'settings', 'delete')) {
      throw new AppError('You do not have permission to delete branches.', 403);
    }
    const branchId = parseIdParam(String(req.params['id']));
    await deleteBranch(branchId, session.user.id);
    const overview = await getSetupOverview();
    res.json({ deleted: true, overview });
  } catch (error) {
    sendError(res, error);
  }
});

// Roles & Permissions
app.get('/api/roles', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (session.user.status !== 'active') {
      throw new AppError('Your account is currently inactive.', 403);
    }
    const rows = await listRoles();
    res.json({ roles: rows });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/roles', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (!hasPermission(session, 'settings', 'create')) {
      throw new AppError('You do not have permission to create roles.', 403);
    }
    const parsed = roleCreateSchema.parse(req.body);
    const role = await createRole(parsed, session.user.id);
    const overview = await getSetupOverview();
    res.status(201).json({ role, overview });
  } catch (error) {
    sendError(res, error);
  }
});

app.put('/api/roles/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (!hasPermission(session, 'settings', 'edit')) {
      throw new AppError('You do not have permission to edit roles.', 403);
    }
    const roleId = parseIdParam(String(req.params['id']));
    const parsed = roleUpdateSchema.parse(req.body);
    const role = await updateRole(roleId, parsed, session.user.id);
    res.json({ role });
  } catch (error) {
    sendError(res, error);
  }
});

app.delete('/api/roles/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (!hasPermission(session, 'settings', 'delete')) {
      throw new AppError('You do not have permission to delete roles.', 403);
    }
    const roleId = parseIdParam(String(req.params['id']));
    await deleteRole(roleId, session.user.id);
    const overview = await getSetupOverview();
    res.json({ deleted: true, overview });
  } catch (error) {
    sendError(res, error);
  }
});

// Users & Invitations
app.get('/api/users', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (session.user.status !== 'active') {
      throw new AppError('Your account is currently inactive.', 403);
    }
    const [userRows, invitationRows] = await Promise.all([listUsers(), listInvitations()]);
    res.json({ users: userRows, invitations: invitationRows });
  } catch (error) {
    sendError(res, error);
  }
});

app.put('/api/users/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (!hasPermission(session, 'settings', 'edit')) {
      throw new AppError('You do not have permission to manage users.', 403);
    }
    const userId = parseIdParam(String(req.params['id']));
    const parsed = userUpdateSchema.parse(req.body);
    const updatedUser = await updateUser(userId, parsed, session.user.id);
    res.json({ user: updatedUser });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/invitations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (!hasPermission(session, 'settings', 'create')) {
      throw new AppError('You do not have permission to invite users.', 403);
    }
    const parsed = invitationCreateSchema.parse(req.body);
    const invitation = await createInvitation(parsed, session.user.id);
    const overview = await getSetupOverview();
    res.status(201).json({ invitation, overview });
  } catch (error) {
    sendError(res, error);
  }
});

app.delete('/api/invitations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    if (!hasPermission(session, 'settings', 'delete')) {
      throw new AppError('You do not have permission to revoke invitations.', 403);
    }
    const invitationId = parseIdParam(String(req.params['id']));
    await revokeInvitation(invitationId, session.user.id);
    const overview = await getSetupOverview();
    res.json({ revoked: true, overview });
  } catch (error) {
    sendError(res, error);
  }
});

// Vendors Master-Data (Accounting > Vendors)
const vendorSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(200),
  vendorType: z.enum(['local', 'external']),
  branchId: z.number().int().positive().nullable().default(null),
  country: z.string().trim().max(120).default(''),
  currency: z.string().trim().min(3).max(3).toUpperCase(),
  paymentType: z.enum(['cad', 'credit']),
  paymentTermsDays: z.number().int().min(0).max(365).default(0),
  contactPerson: z.string().trim().max(160).default(''),
  phone: z.string().trim().max(60).default(''),
  email: z.string().trim().email().or(z.literal('')).default(''),
  address: z.string().trim().max(400).default(''),
  taxNumber: z.string().trim().max(80).default(''),
  bankName: z.string().trim().max(160).default(''),
  bankAccountIban: z.string().trim().max(80).default(''),
  swiftCode: z
    .string()
    .trim()
    .max(20)
    .refine(
      (val) => val === '' || /^[A-Za-z0-9]{8}([A-Za-z0-9]{3})?$/.test(val),
      'SWIFT code must be 8 or 11 alphanumeric characters.',
    )
    .default(''),
});

const vendorArchiveSchema = z.object({
  isActive: z.boolean(),
});

app.get('/api/vendors', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const rawType = typeof req.query['type'] === 'string' ? req.query['type'] : 'all';
    const type = rawType === 'local' || rawType === 'external' ? rawType : 'all';

    const rawStatus = typeof req.query['status'] === 'string' ? req.query['status'] : 'all';
    const status = rawStatus === 'active' || rawStatus === 'archived' ? rawStatus : 'all';

    const rawBranchId = typeof req.query['branchId'] === 'string' ? req.query['branchId'] : '';
    const branchId = rawBranchId && Number.isInteger(Number(rawBranchId)) ? Number(rawBranchId) : null;

    const currency = typeof req.query['currency'] === 'string' ? req.query['currency'] : '';
    const search = typeof req.query['search'] === 'string' ? req.query['search'] : '';

    const rows = await listVendorsForSession(session, { type, status, branchId, currency, search });
    res.json({ vendors: rows });
  } catch (error) {
    sendError(res, error);
  }
});

app.get('/api/vendors/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const vendorId = parseIdParam(String(req.params['id']));
    const result = await getVendorForSession(session, vendorId);
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/vendors', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const parsed = vendorSchema.parse(req.body);
    const vendor = await createVendorForSession(session, parsed);
    res.status(201).json({ vendor });
  } catch (error) {
    sendError(res, error);
  }
});

app.put('/api/vendors/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const vendorId = parseIdParam(String(req.params['id']));
    const parsed = vendorSchema.parse(req.body);
    const vendor = await updateVendorForSession(session, vendorId, parsed);
    res.json({ vendor });
  } catch (error) {
    sendError(res, error);
  }
});

app.patch('/api/vendors/:id/archive', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const vendorId = parseIdParam(String(req.params['id']));
    const parsed = vendorArchiveSchema.parse(req.body);
    const vendor = await setVendorArchiveStateForSession(session, vendorId, parsed.isActive);
    res.json({ vendor });
  } catch (error) {
    sendError(res, error);
  }
});

// Vendor Transactions Register (Accounting > Vendors > Vendor Transactions — Draft Only)
const vendorTransactionSchema = z
  .object({
    vendorId: z.number().int().positive(),
    branchId: z.number().int().positive().nullable().default(null),
    transactionDate: z
      .string()
      .trim()
      .refine((v) => isValidIsoDate(v), 'Transaction date must be a valid YYYY-MM-DD date.'),
    description: z.string().trim().min(2).max(500),
    referenceBl: z.string().trim().max(120).default(''),
    amount: z
      .union([z.string(), z.number()])
      .transform((val) => (typeof val === 'number' ? String(val) : val.trim()))
      .refine(
        (v) => normalizePositiveDecimal(v) !== null,
        'Amount must be a positive decimal number with up to 14 integer digits and 4 decimal places.',
      ),
    currency: z.string().trim().min(3).max(3).toUpperCase(),
    transactionType: z.enum(['opening_balance', 'credit', 'debit', 'deposit']),
    paymentTermsType: z.enum(['cad', 'credit']).default('credit'),
    paymentTermsDays: z.number().int().min(0).max(365).default(0),
    dueDate: z
      .string()
      .trim()
      .refine((v) => isValidIsoDate(v), 'Due date must be a valid YYYY-MM-DD date.'),
    idempotencyKey: z.string().trim().min(8).max(80).optional().nullable(),
  })
  .refine((data) => data.dueDate >= data.transactionDate, {
    message: 'Due date cannot be earlier than the transaction date.',
    path: ['dueDate'],
  });

app.get('/api/vendor-transactions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const rawVendorId = typeof req.query['vendorId'] === 'string' ? req.query['vendorId'] : '';
    const vendorId =
      rawVendorId && Number.isInteger(Number(rawVendorId)) && Number(rawVendorId) > 0
        ? Number(rawVendorId)
        : null;

    const rawType = typeof req.query['type'] === 'string' ? req.query['type'] : 'all';
    const type =
      rawType === 'opening_balance' ||
      rawType === 'credit' ||
      rawType === 'debit' ||
      rawType === 'deposit'
        ? rawType
        : 'all';

    const rawStatus = typeof req.query['status'] === 'string' ? req.query['status'] : 'all';
    const status = rawStatus === 'draft' ? 'draft' : 'all';

    const rawBranchId = typeof req.query['branchId'] === 'string' ? req.query['branchId'] : '';
    const branchId =
      rawBranchId && Number.isInteger(Number(rawBranchId)) && Number(rawBranchId) > 0
        ? Number(rawBranchId)
        : null;

    const currency = typeof req.query['currency'] === 'string' ? req.query['currency'] : '';
    const dateFrom = typeof req.query['dateFrom'] === 'string' ? req.query['dateFrom'] : '';
    const dateTo = typeof req.query['dateTo'] === 'string' ? req.query['dateTo'] : '';
    const search = typeof req.query['search'] === 'string' ? req.query['search'] : '';

    const transactions = await listVendorTransactionsForSession(session, {
      vendorId,
      type,
      status,
      branchId,
      currency,
      dateFrom,
      dateTo,
      search,
    });
    res.json({ transactions });
  } catch (error) {
    sendError(res, error);
  }
});

app.get('/api/vendor-transactions/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const txId = parseIdParam(String(req.params['id']));
    const result = await getVendorTransactionForSession(session, txId);
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/vendor-transactions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const parsed = vendorTransactionSchema.parse(req.body);
    const transaction = await createVendorTransactionForSession(session, parsed);
    res.status(201).json({ transaction });
  } catch (error) {
    sendError(res, error);
  }
});

app.put('/api/vendor-transactions/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const txId = parseIdParam(String(req.params['id']));
    const parsed = vendorTransactionSchema.parse(req.body);
    const transaction = await updateVendorTransactionForSession(session, txId, parsed);
    res.json({ transaction });
  } catch (error) {
    sendError(res, error);
  }
});

// =========================================================
// DOUBLE-ENTRY ACCOUNTING ENGINE & RECONCILIATION ROUTES
// =========================================================

const accountSchema = z.object({
  code: z.string().trim().min(1).max(32),
  nameAr: z.string().trim().min(1).max(200),
  nameEn: z.string().trim().min(1).max(200),
  accountType: z.enum([
    'asset',
    'liability',
    'equity',
    'revenue',
    'expense',
    'receivable',
    'payable',
    'bank',
    'cash',
  ]),
  parentId: z.number().int().positive().nullable().default(null),
  allowReconciliation: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

const journalSchema = z.object({
  code: z.string().trim().min(1).max(16),
  nameAr: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  journalType: z.enum(['sales', 'purchase', 'bank', 'cash', 'general']),
  defaultDebitAccountId: z.number().int().positive().nullable().default(null),
  defaultCreditAccountId: z.number().int().positive().nullable().default(null),
  allowedBranchIds: z.array(z.number().int().positive()).default([]),
  sequencePrefix: z.string().trim().min(1).max(24),
  isActive: z.boolean().default(true),
});

const decimalAmountSchema = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === 'number' ? String(v) : v.trim()));

const journalLineSchema = z.object({
  accountId: z.number().int().positive(),
  partnerId: z.number().int().positive().nullable().optional(),
  branchId: z.number().int().positive().nullable().optional(),
  label: z.string().trim().max(300).default(''),
  debitCurrency: decimalAmountSchema.refine(
    (v) => parseNonNegativeAmount(v) !== null,
    'Debit must be a non-negative decimal (max 4 decimals).',
  ),
  creditCurrency: decimalAmountSchema.refine(
    (v) => parseNonNegativeAmount(v) !== null,
    'Credit must be a non-negative decimal (max 4 decimals).',
  ),
  dueDate: z.string().trim().nullable().optional(),
});

const journalEntrySchema = z.object({
  accountingDate: z
    .string()
    .trim()
    .refine((v) => isValidIsoDate(v), 'Invalid accounting date.'),
  journalId: z.number().int().positive(),
  reference: z.string().trim().max(120).default(''),
  partnerId: z.number().int().positive().nullable().default(null),
  branchId: z.number().int().positive().nullable().default(null),
  currency: z.string().trim().min(3).max(3).toUpperCase(),
  exchangeRate: decimalAmountSchema
    .default('1')
    .refine((v) => parseExchangeRate(v) !== null, 'Invalid exchange rate.'),
  description: z.string().trim().min(2).max(500),
  dueDate: z.string().trim().nullable().optional(),
  idempotencyKey: z.string().trim().min(6).max(80).optional().nullable(),
  roundingMode: z.enum(['half_up', 'half_even', 'down']).optional(),
  lines: z.array(journalLineSchema).min(2),
});

const reversalSchema = z.object({
  reversalDate: z.string().trim().refine((v) => isValidIsoDate(v), 'Invalid reversal date.'),
  reason: z.string().trim().min(3).max(400),
});

const vendorBillSchema = z
  .object({
    vendorId: z.number().int().positive(),
    branchId: z.number().int().positive().nullable().default(null),
    journalId: z.number().int().positive(),
    debitAccountId: z.number().int().positive(),
    payableAccountId: z.number().int().positive(),
    billDate: z.string().trim().refine((v) => isValidIsoDate(v), 'Invalid bill date.'),
    dueDate: z.string().trim().refine((v) => isValidIsoDate(v), 'Invalid due date.'),
    reference: z.string().trim().max(120).default(''),
    description: z.string().trim().min(2).max(500),
    amountCurrency: decimalAmountSchema.refine(
      (v) => parsePositiveAmount(v) !== null,
      'Bill amount must be strictly positive.',
    ),
    currency: z.string().trim().min(3).max(3).toUpperCase(),
    exchangeRate: decimalAmountSchema
      .default('1')
      .refine((v) => parseExchangeRate(v) !== null, 'Invalid exchange rate.'),
    sourceTransactionId: z.number().int().positive().nullable().optional(),
    idempotencyKey: z.string().trim().min(6).max(80).optional().nullable(),
  })
  .refine((d) => d.dueDate >= d.billDate, {
    message: 'Due date cannot be earlier than bill date.',
    path: ['dueDate'],
  });

const vendorPaymentSchema = z.object({
  vendorId: z.number().int().positive(),
  branchId: z.number().int().positive().nullable().default(null),
  journalId: z.number().int().positive(),
  payableAccountId: z.number().int().positive(),
  liquidityAccountId: z.number().int().positive(),
  paymentKind: z.enum(['full', 'partial', 'advance', 'overpayment', 'unallocated']).default('full'),
  paymentDate: z.string().trim().refine((v) => isValidIsoDate(v), 'Invalid payment date.'),
  reference: z.string().trim().max(120).default(''),
  description: z.string().trim().min(2).max(500),
  amountCurrency: decimalAmountSchema.refine(
    (v) => parsePositiveAmount(v) !== null,
    'Payment amount must be strictly positive.',
  ),
  currency: z.string().trim().min(3).max(3).toUpperCase(),
  exchangeRate: decimalAmountSchema
    .default('1')
    .refine((v) => parseExchangeRate(v) !== null, 'Invalid exchange rate.'),
  idempotencyKey: z.string().trim().min(6).max(80).optional().nullable(),
});

const reconciliationSchema = z.object({
  debitLineId: z.number().int().positive(),
  creditLineId: z.number().int().positive(),
  amountBase: decimalAmountSchema.refine(
    (v) => parsePositiveAmount(v) !== null,
    'Allocation amount must be strictly positive.',
  ),
  reconciliationDate: z
    .string()
    .trim()
    .refine((v) => isValidIsoDate(v), 'Invalid reconciliation date.'),
  notes: z.string().trim().max(400).default(''),
  idempotencyKey: z.string().trim().min(6).max(80).optional().nullable(),
});

const parseOptionalPosInt = (val: unknown): number | null => {
  if (typeof val !== 'string' || !val.trim()) return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Chart of Accounts
app.get('/api/accounts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const accounts = await listAccountsForSession(session, {
      accountType: typeof req.query['accountType'] === 'string' ? req.query['accountType'] : undefined,
      activeOnly: req.query['activeOnly'] === 'true',
      search: typeof req.query['search'] === 'string' ? req.query['search'] : undefined,
    });
    res.json({ accounts });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/accounts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const parsed = accountSchema.parse(req.body);
    const account = await createAccountForSession(session, parsed);
    res.status(201).json({ account });
  } catch (error) {
    sendError(res, error);
  }
});

app.put('/api/accounts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const id = parseIdParam(String(req.params['id']));
    const parsed = accountSchema.parse(req.body);
    const account = await updateAccountForSession(session, id, parsed);
    res.json({ account });
  } catch (error) {
    sendError(res, error);
  }
});

// Accounting Journals
app.get('/api/journals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const rows = await listJournalsForSession(session, {
      journalType: typeof req.query['journalType'] === 'string' ? req.query['journalType'] : undefined,
      activeOnly: req.query['activeOnly'] === 'true',
    });
    res.json({ journals: rows });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/journals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const parsed = journalSchema.parse(req.body);
    const journal = await createJournalForSession(session, parsed);
    res.status(201).json({ journal });
  } catch (error) {
    sendError(res, error);
  }
});

app.put('/api/journals/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const id = parseIdParam(String(req.params['id']));
    const parsed = journalSchema.parse(req.body);
    const journal = await updateJournalForSession(session, id, parsed);
    res.json({ journal });
  } catch (error) {
    sendError(res, error);
  }
});

// Journal Entries
app.get('/api/journal-entries', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const entries = await listJournalEntriesForSession(session, {
      journalId: parseOptionalPosInt(req.query['journalId']),
      partnerId: parseOptionalPosInt(req.query['partnerId']),
      branchId: parseOptionalPosInt(req.query['branchId']),
      status: typeof req.query['status'] === 'string' ? req.query['status'] : undefined,
      dateFrom: typeof req.query['dateFrom'] === 'string' ? req.query['dateFrom'] : undefined,
      dateTo: typeof req.query['dateTo'] === 'string' ? req.query['dateTo'] : undefined,
      search: typeof req.query['search'] === 'string' ? req.query['search'] : undefined,
    });
    res.json({ entries });
  } catch (error) {
    sendError(res, error);
  }
});

app.get('/api/journal-entries/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const id = parseIdParam(String(req.params['id']));
    const result = await getJournalEntryForSession(session, id);
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/journal-entries', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const parsed = journalEntrySchema.parse(req.body);
    const entry = await createJournalEntryDraftForSession(session, parsed);
    res.status(201).json({ entry });
  } catch (error) {
    sendError(res, error);
  }
});

app.put('/api/journal-entries/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const id = parseIdParam(String(req.params['id']));
    const parsed = journalEntrySchema.parse(req.body);
    const entry = await updateJournalEntryDraftForSession(session, id, parsed);
    res.json({ entry });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/journal-entries/:id/post', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const id = parseIdParam(String(req.params['id']));
    const entry = await postJournalEntryForSession(session, id);
    res.json({ entry });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/journal-entries/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const id = parseIdParam(String(req.params['id']));
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    const entry = await cancelJournalEntryDraftForSession(session, id, reason);
    res.json({ entry });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/journal-entries/:id/reverse', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const id = parseIdParam(String(req.params['id']));
    const parsed = reversalSchema.parse(req.body);
    const result = await reverseJournalEntryForSession(session, id, parsed);
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
});

// Vendor Bills (connected to double-entry engine)
app.get('/api/vendor-bills', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const bills = await listVendorBillsForSession(session, {
      vendorId: parseOptionalPosInt(req.query['vendorId']),
      branchId: parseOptionalPosInt(req.query['branchId']),
      status: typeof req.query['status'] === 'string' ? req.query['status'] : undefined,
    });
    res.json({ bills });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/vendor-bills', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const parsed = vendorBillSchema.parse(req.body);
    const bill = await createVendorBillDraftForSession(session, parsed);
    res.status(201).json({ bill });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/vendor-bills/:id/post', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const id = parseIdParam(String(req.params['id']));
    const bill = await postVendorBillForSession(session, id);
    res.json({ bill });
  } catch (error) {
    sendError(res, error);
  }
});

// Vendor Payments (posting separate from reconciliation)
app.get('/api/vendor-payments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const payments = await listVendorPaymentsForSession(session, {
      vendorId: parseOptionalPosInt(req.query['vendorId']),
      branchId: parseOptionalPosInt(req.query['branchId']),
      status: typeof req.query['status'] === 'string' ? req.query['status'] : undefined,
    });
    res.json({ payments });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/vendor-payments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const parsed = vendorPaymentSchema.parse(req.body);
    const payment = await createVendorPaymentDraftForSession(session, parsed);
    res.status(201).json({ payment });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/vendor-payments/:id/post', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const id = parseIdParam(String(req.params['id']));
    const payment = await postVendorPaymentForSession(session, id);
    res.json({ payment });
  } catch (error) {
    sendError(res, error);
  }
});

// Reconciliation Engine
app.get('/api/reconciliations/open-lines', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const lines = await listOpenReconcilableLinesForSession(session, {
      partnerId: parseOptionalPosInt(req.query['partnerId']),
      accountId: parseOptionalPosInt(req.query['accountId']),
      branchId: parseOptionalPosInt(req.query['branchId']),
    });
    res.json({ lines });
  } catch (error) {
    sendError(res, error);
  }
});

app.get('/api/reconciliations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const recs = await listReconciliationsForSession(session, {
      partnerId: parseOptionalPosInt(req.query['partnerId']),
      includeReversed: req.query['includeReversed'] !== 'false',
    });
    res.json({ reconciliations: recs });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/reconciliations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const parsed = reconciliationSchema.parse(req.body);
    const reconciliation = await createReconciliationForSession(session, parsed);
    res.status(201).json({ reconciliation });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/reconciliations/:id/reverse', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const id = parseIdParam(String(req.params['id']));
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    const reconciliation = await reverseReconciliationForSession(session, id, reason);
    res.json({ reconciliation });
  } catch (error) {
    sendError(res, error);
  }
});

// General Ledger & Dynamic Vendor Statements
app.get('/api/general-ledger', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const result = await getGeneralLedgerForSession(session, {
      accountId: parseOptionalPosInt(req.query['accountId']),
      partnerId: parseOptionalPosInt(req.query['partnerId']),
      branchId: parseOptionalPosInt(req.query['branchId']),
      dateFrom: typeof req.query['dateFrom'] === 'string' ? req.query['dateFrom'] : undefined,
      dateTo: typeof req.query['dateTo'] === 'string' ? req.query['dateTo'] : undefined,
    });
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
});

app.get('/api/vendor-statements', requireAuth, async (req: AuthRequest, res) => {
  try {
    const session = await resolveSession(req);
    const vendorId = parseOptionalPosInt(req.query['vendorId']);
    if (!vendorId) {
      throw new AppError('Please select a vendor to generate a statement.', 400);
    }
    const result = await getVendorStatementForSession(session, {
      vendorId,
      branchId: parseOptionalPosInt(req.query['branchId']),
      dateFrom: typeof req.query['dateFrom'] === 'string' ? req.query['dateFrom'] : undefined,
      dateTo: typeof req.query['dateTo'] === 'string' ? req.query['dateTo'] : undefined,
      currency: typeof req.query['currency'] === 'string' ? req.query['currency'] : undefined,
      paymentStatus:
        typeof req.query['paymentStatus'] === 'string' ? req.query['paymentStatus'] : undefined,
    });
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
});

// Unknown API routes return clean JSON 404
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function startServer() {
  const port = Number(process.env['PORT'] ?? 3000);
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Fahd ERP server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
