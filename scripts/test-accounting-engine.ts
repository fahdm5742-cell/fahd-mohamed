import assert from 'node:assert/strict';
import { and, eq, inArray } from 'drizzle-orm';
import { createPool, db } from '../src/db/index.ts';
import {
  accounts,
  auditLogs,
  branches,
  journalEntries,
  journalEntryLines,
  journals,
  reconciliations,
  users,
  vendorBills,
  vendorPayments,
  vendors,
} from '../src/db/schema.ts';
import {
  createAccountForSession,
  createJournalEntryDraftForSession,
  createJournalForSession,
  createReconciliationForSession,
  createVendorBillDraftForSession,
  createVendorPaymentDraftForSession,
  getGeneralLedgerForSession,
  getVendorStatementForSession,
  listOpenReconcilableLinesForSession,
  listVendorBillsForSession,
  listVendorPaymentsForSession,
  postJournalEntryForSession,
  postVendorBillForSession,
  postVendorPaymentForSession,
  reverseJournalEntryForSession,
  reverseReconciliationForSession,
  updateJournalEntryDraftForSession,
} from '../src/db/accountingQueries.ts';
import {
  convertAmountToBase,
  formatMoneyDisplay,
  parseExchangeRate,
  parsePositiveAmount,
  scaledToAmountString,
  sumAmountsScaled,
} from '../src/lib/accountingMath.ts';
import {
  ALL_MODULE_IDS,
  ALL_PERMISSION_ACTIONS,
  type CurrentSessionInfo,
  type PermissionAction,
  type PermissionMap,
} from '../src/shared/types.ts';

function buildEmptyPermissions(): PermissionMap {
  const map = {} as PermissionMap;
  for (const mod of ALL_MODULE_IDS) {
    const perms = {} as Record<PermissionAction, boolean>;
    for (const act of ALL_PERMISSION_ACTIONS) {
      perms[act] = false;
    }
    map[mod] = perms;
  }
  return map;
}

const EMPTY_PERMISSIONS = buildEmptyPermissions();

function makePermMap(overrides: Partial<Record<keyof PermissionMap, Partial<PermissionMap['accounting']>>>): PermissionMap {
  const base = buildEmptyPermissions();
  for (const [k, v] of Object.entries(overrides)) {
    const key = k as keyof PermissionMap;
    base[key] = { ...base[key], ...v };
  }
  return base;
}

async function expectReject(fn: () => Promise<unknown>, expectedStatus: number | undefined, label: string) {
  let failed = false;
  try {
    await fn();
  } catch (err) {
    failed = true;
    const status = (err as { statusCode?: number; status?: number })?.statusCode ?? (err as { status?: number })?.status;
    if (expectedStatus !== undefined && status !== undefined) {
      assert.equal(status, expectedStatus, `${label}: expected HTTP ${expectedStatus}, got ${status} (${(err as Error).message})`);
    }
  }
  assert.equal(failed, true, `${label}: expected operation to reject, but it succeeded`);
}

async function run() {
  const tag = `TST${Date.now().toString(36).toUpperCase()}`;
  const results: Array<{ num: number; name: string; status: 'PASS' | 'FAIL'; detail: string }> = [];

  const createdAccountIds: number[] = [];
  const createdJournalIds: number[] = [];
  const createdEntryIds: number[] = [];
  const createdBillIds: number[] = [];
  const createdPaymentIds: number[] = [];
  const createdRecIds: number[] = [];
  const createdVendorIds: number[] = [];
  const createdBranchIds: number[] = [];

  const pool = createPool();

  try {
    // Locate existing active super_admin user (never modified or deleted)
    const [existingUser] = await db.select().from(users).limit(1);
    assert.ok(existingUser, 'Need at least 1 real user in users table to run service tests');

    const superSession: CurrentSessionInfo = {
      user: {
        id: existingUser.id,
        uid: existingUser.uid,
        email: existingUser.email,
        fullName: existingUser.fullName,
        jobTitle: existingUser.jobTitle,
        status: 'active',
        roleId: existingUser.roleId,
        roleCode: 'super_admin',
        roleNameAr: 'مدير النظام',
        roleNameEn: 'Super Admin',
        branchId: null,
        branchCode: null,
        branchNameAr: null,
        branchNameEn: null,
        lastLoginAt: null,
        createdAt: null,
      },
      isSuperAdmin: true,
      canManageSettings: true,
      permissions: EMPTY_PERMISSIONS,
    };

    // Create synthetic branches for branch-restriction testing
    const [b1] = await db
      .insert(branches)
      .values({ code: `${tag}-B1`, nameAr: `فرع اختبار 1 ${tag}`, nameEn: `Test Branch 1 ${tag}`, isHeadquarters: false, isActive: true })
      .returning();
    const [b2] = await db
      .insert(branches)
      .values({ code: `${tag}-B2`, nameAr: `فرع اختبار 2 ${tag}`, nameEn: `Test Branch 2 ${tag}`, isHeadquarters: false, isActive: true })
      .returning();
    createdBranchIds.push(b1!.id, b2!.id);

    // Non-admin viewer session (can view & create drafts, CANNOT approve/post/reverse/reconcile)
    const viewerSession: CurrentSessionInfo = {
      ...superSession,
      user: { ...superSession.user, roleCode: 'accountant_draft', branchId: b1!.id },
      isSuperAdmin: false,
      permissions: makePermMap({
        accounting: { view: true, create: true, edit: true, approve: false },
        vendors: { view: true, create: true, edit: true, approve: false },
        payments: { view: true, create: true, edit: true, approve: false },
      }),
    };

    // Branch-restricted approver session (can only act on branch b1)
    const branch1ApproverSession: CurrentSessionInfo = {
      ...superSession,
      user: { ...superSession.user, roleCode: 'branch_mgr', branchId: b1!.id },
      isSuperAdmin: false,
      permissions: makePermMap({
        accounting: { view: true, create: true, edit: true, approve: true },
        vendors: { view: true, create: true, edit: true, approve: true },
        payments: { view: true, create: true, edit: true, approve: true },
      }),
    };

    // Synthetic test vendor
    const [vendor] = await db
      .insert(vendors)
      .values({
        code: `${tag}-V1`,
        name: `Test Vendor ${tag}`,
        vendorType: 'external',
        country: 'SA',
        currency: 'SAR',
        paymentType: 'credit',
        paymentTermsDays: 30,
        branchId: b1!.id,
        isActive: true,
        createdBy: existingUser.id,
        updatedBy: existingUser.id,
      })
      .returning();
    createdVendorIds.push(vendor!.id);

    // Synthetic accounts
    const accPayable = await createAccountForSession(superSession, {
      code: `${tag}-2101`,
      nameAr: 'ذمم موردين اختبار',
      nameEn: 'Test Accounts Payable',
      accountType: 'payable',
      parentId: null,
      allowReconciliation: true,
      isActive: true,
    });
    const accPurchases = await createAccountForSession(superSession, {
      code: `${tag}-5101`,
      nameAr: 'مشتريات اختبار',
      nameEn: 'Test Purchases',
      accountType: 'expense',
      parentId: null,
      allowReconciliation: false,
      isActive: true,
    });
    const accBank = await createAccountForSession(superSession, {
      code: `${tag}-1101`,
      nameAr: 'بنك اختبار',
      nameEn: 'Test Bank',
      accountType: 'bank',
      parentId: null,
      allowReconciliation: false,
      isActive: true,
    });
    createdAccountIds.push(accPayable.id, accPurchases.id, accBank.id);

    // Synthetic journals
    const jGeneral = await createJournalForSession(superSession, {
      code: `${tag}-GJ`,
      nameAr: 'يومية عامة اختبار',
      nameEn: 'Test General Journal',
      journalType: 'general',
      defaultDebitAccountId: null,
      defaultCreditAccountId: null,
      allowedBranchIds: [],
      sequencePrefix: `${tag}-GJ/`,
      isActive: true,
    });
    const jPurchase = await createJournalForSession(superSession, {
      code: `${tag}-PJ`,
      nameAr: 'يومية مشتريات اختبار',
      nameEn: 'Test Purchase Journal',
      journalType: 'purchase',
      defaultDebitAccountId: accPurchases.id,
      defaultCreditAccountId: accPayable.id,
      allowedBranchIds: [],
      sequencePrefix: `${tag}-PJ/`,
      isActive: true,
    });
    const jBank = await createJournalForSession(superSession, {
      code: `${tag}-BJ`,
      nameAr: 'يومية بنك اختبار',
      nameEn: 'Test Bank Journal',
      journalType: 'bank',
      defaultDebitAccountId: accPayable.id,
      defaultCreditAccountId: accBank.id,
      allowedBranchIds: [],
      sequencePrefix: `${tag}-BJ/`,
      isActive: true,
    });
    createdJournalIds.push(jGeneral.id, jPurchase.id, jBank.id);

    const record = async (num: number, name: string, fn: () => Promise<string>) => {
      try {
        const detail = await fn();
        results.push({ num, name, status: 'PASS', detail });
        console.log(`PASS #${num}: ${name} — ${detail}`);
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        results.push({ num, name, status: 'FAIL', detail });
        console.error(`FAIL #${num}: ${name} — ${detail}`);
      }
    };

    // TEST 1: Balanced journal entry posting
    let postedEntryId = 0;
    await record(1, 'Balanced journal entry posting', async () => {
      const draft = await createJournalEntryDraftForSession(superSession, {
        accountingDate: '2026-12-01',
        journalId: jGeneral.id,
        reference: `${tag}-REF1`,
        partnerId: vendor!.id,
        branchId: b1!.id,
        currency: 'SAR',
        exchangeRate: '1.00000000',
        description: `Balanced test ${tag}`,
        lines: [
          { accountId: accPurchases.id, label: 'DR Purchases', debitCurrency: '1000.50', creditCurrency: '0' },
          { accountId: accBank.id, label: 'CR Bank', debitCurrency: '0', creditCurrency: '1000.50' },
        ],
      });
      createdEntryIds.push(draft.id);
      assert.equal(draft.status, 'draft');
      const posted = await postJournalEntryForSession(superSession, draft.id);
      postedEntryId = posted.id;
      assert.equal(posted.status, 'posted');
      assert.equal(posted.totalDebitBase, '1000.5000');
      assert.equal(posted.totalCreditBase, '1000.5000');
      assert.ok(posted.entryNumber.startsWith(`${tag}-GJ/`));
      return `Posted ${posted.entryNumber} (1000.5000 = 1000.5000)`;
    });

    // TEST 2: Unbalanced journal entry rejection
    await record(2, 'Unbalanced journal entry rejection', async () => {
      const unbalanced = await createJournalEntryDraftForSession(superSession, {
        accountingDate: '2026-12-01',
        journalId: jGeneral.id,
        reference: `${tag}-UNBAL`,
        branchId: b1!.id,
        currency: 'SAR',
        exchangeRate: '1.00000000',
        description: `Unbalanced draft ${tag}`,
        lines: [
          { accountId: accPurchases.id, label: 'DR', debitCurrency: '500.00', creditCurrency: '0' },
          { accountId: accBank.id, label: 'CR', debitCurrency: '0', creditCurrency: '499.99' },
        ],
      });
      createdEntryIds.push(unbalanced.id);
      await expectReject(() => postJournalEntryForSession(superSession, unbalanced.id), 400, 'Post unbalanced');
      return 'Rejected unbalanced draft (500.00 vs 499.99) with HTTP 400';
    });

    // TEST 3: Duplicate posting prevention
    await record(3, 'Duplicate posting prevention', async () => {
      assert.ok(postedEntryId > 0);
      await expectReject(() => postJournalEntryForSession(superSession, postedEntryId), 409, 'Double post');
      return 'Second post rejected with HTTP 409';
    });

    // TEST 4: Posted entry immutability
    await record(4, 'Posted entry immutability', async () => {
      assert.ok(postedEntryId > 0);
      await expectReject(
        () =>
          updateJournalEntryDraftForSession(superSession, postedEntryId, {
            accountingDate: '2026-12-02',
            journalId: jGeneral.id,
            reference: 'TAMPER',
            branchId: b1!.id,
            currency: 'SAR',
            exchangeRate: '1.00000000',
            description: 'Attempted mutation',
            lines: [
              { accountId: accPurchases.id, label: 'DR', debitCurrency: '10', creditCurrency: '0' },
              { accountId: accBank.id, label: 'CR', debitCurrency: '0', creditCurrency: '10' },
            ],
          }),
        409,
        'Edit posted entry',
      );
      return 'Edit on posted entry blocked with HTTP 409';
    });

    // TEST 5: Journal entry reversal
    await record(5, 'Journal entry reversal', async () => {
      assert.ok(postedEntryId > 0);
      const rev = await reverseJournalEntryForSession(superSession, postedEntryId, {
        reversalDate: '2026-12-02',
        reason: `Test reversal ${tag}`,
      });
      createdEntryIds.push(rev.reversal.id);
      assert.equal(rev.original.status, 'reversed');
      assert.equal(rev.reversal.status, 'posted');
      assert.equal(rev.reversal.reversalOfEntryId, postedEntryId);
      assert.equal(rev.reversal.totalDebitBase, rev.original.totalDebitBase);
      assert.equal(rev.reversal.totalCreditBase, rev.original.totalCreditBase);
      const gl = await getGeneralLedgerForSession(superSession, { accountId: accPurchases.id });
      assert.equal(gl.lines.length, 2);
      assert.equal(gl.lines[1]!.runningBalanceBase, '0.0000');
      return `Reversed ${rev.original.entryNumber} -> ${rev.reversal.entryNumber}, net balance 0.0000`;
    });

    // TEST 6: Vendor bill posting (never auto-posted)
    let bill1Id = 0;
    await record(6, 'Vendor bill posting', async () => {
      const billDraft = await createVendorBillDraftForSession(superSession, {
        vendorId: vendor!.id,
        branchId: b1!.id,
        journalId: jPurchase.id,
        debitAccountId: accPurchases.id,
        payableAccountId: accPayable.id,
        billDate: '2026-12-03',
        dueDate: '2027-01-02',
        reference: `${tag}-INV1`,
        description: `Bill 1 ${tag}`,
        amountCurrency: '1000.00',
        currency: 'SAR',
        exchangeRate: '1.00000000',
      });
      bill1Id = billDraft.id;
      createdBillIds.push(bill1Id);
      assert.equal(billDraft.status, 'draft');
      assert.equal(billDraft.journalEntryId, null);

      const postedBill = await postVendorBillForSession(superSession, bill1Id);
      assert.equal(postedBill.status, 'posted');
      assert.ok(postedBill.journalEntryId);
      createdEntryIds.push(postedBill.journalEntryId!);
      assert.equal(postedBill.paymentStatus, 'unpaid');
      assert.equal(postedBill.remainingBase, '1000.0000');
      return `Draft stayed unposted; manual post created ${postedBill.journalEntryNumber}`;
    });

    // TEST 7: Vendor payment posting (separate from reconciliation)
    let pay1Id = 0;
    await record(7, 'Vendor payment posting', async () => {
      const payDraft = await createVendorPaymentDraftForSession(superSession, {
        vendorId: vendor!.id,
        branchId: b1!.id,
        journalId: jBank.id,
        payableAccountId: accPayable.id,
        liquidityAccountId: accBank.id,
        paymentKind: 'partial',
        paymentDate: '2026-12-04',
        reference: `${tag}-PAY1`,
        description: `Partial payment ${tag}`,
        amountCurrency: '400.00',
        currency: 'SAR',
        exchangeRate: '1.00000000',
      });
      pay1Id = payDraft.id;
      createdPaymentIds.push(pay1Id);
      assert.equal(payDraft.status, 'draft');

      const postedPay = await postVendorPaymentForSession(superSession, pay1Id);
      assert.equal(postedPay.status, 'posted');
      assert.ok(postedPay.journalEntryId);
      createdEntryIds.push(postedPay.journalEntryId!);
      assert.equal(postedPay.allocatedBase, '0.0000');
      assert.equal(postedPay.unallocatedBase, '400.0000');
      return `Posted ${postedPay.journalEntryNumber}; remained unallocated (400.0000) until reconciled`;
    });

    // Fetch open lines for bill1 and pay1
    const getOpenLines = () =>
      listOpenReconcilableLinesForSession(superSession, { partnerId: vendor!.id, accountId: accPayable.id });

    // TEST 8: Partial payment reconciliation
    let recPartialId = 0;
    await record(8, 'Partial payment reconciliation', async () => {
      const open = await getOpenLines();
      const billList = await listVendorBillsForSession(superSession, { vendorId: vendor!.id });
      const b1Row = billList.find((b) => b.id === bill1Id)!;
      const payList = await listVendorPaymentsForSession(superSession, { vendorId: vendor!.id });
      const p1Row = payList.find((p) => p.id === pay1Id)!;

      const creditLine = open.find((l) => l.side === 'credit' && l.entryId === b1Row.journalEntryId)!;
      const debitLine = open.find((l) => l.side === 'debit' && l.entryId === p1Row.journalEntryId)!;

      const rec = await createReconciliationForSession(superSession, {
        debitLineId: debitLine.lineId,
        creditLineId: creditLine.lineId,
        amountBase: '400.00',
        reconciliationDate: '2026-12-04',
        notes: `Partial match ${tag}`,
      });
      recPartialId = rec.id;
      createdRecIds.push(recPartialId);

      const [updatedBill] = (await listVendorBillsForSession(superSession, { vendorId: vendor!.id })).filter((b) => b.id === bill1Id);
      assert.equal(updatedBill!.paymentStatus, 'partial');
      assert.equal(updatedBill!.reconciledBase, '400.0000');
      assert.equal(updatedBill!.remainingBase, '600.0000');
      return `Bill 1000.00 reconciled 400.00 -> partial, remaining 600.0000`;
    });

    // TEST 9: Full settlement
    let pay2Id = 0;
    await record(9, 'Full settlement', async () => {
      const payDraft = await createVendorPaymentDraftForSession(superSession, {
        vendorId: vendor!.id,
        branchId: b1!.id,
        journalId: jBank.id,
        payableAccountId: accPayable.id,
        liquidityAccountId: accBank.id,
        paymentKind: 'full',
        paymentDate: '2026-12-05',
        reference: `${tag}-PAY2`,
        description: `Final settlement ${tag}`,
        amountCurrency: '600.00',
        currency: 'SAR',
        exchangeRate: '1.00000000',
      });
      pay2Id = payDraft.id;
      createdPaymentIds.push(pay2Id);
      const postedPay = await postVendorPaymentForSession(superSession, pay2Id);
      createdEntryIds.push(postedPay.journalEntryId!);

      const open = await getOpenLines();
      const billRow = (await listVendorBillsForSession(superSession, { vendorId: vendor!.id })).find((b) => b.id === bill1Id)!;
      const creditLine = open.find((l) => l.side === 'credit' && l.entryId === billRow.journalEntryId)!;
      const debitLine = open.find((l) => l.side === 'debit' && l.entryId === postedPay.journalEntryId)!;

      const rec = await createReconciliationForSession(superSession, {
        debitLineId: debitLine.lineId,
        creditLineId: creditLine.lineId,
        amountBase: '600.00',
        reconciliationDate: '2026-12-05',
        notes: `Full settlement ${tag}`,
      });
      createdRecIds.push(rec.id);

      const updatedBill = (await listVendorBillsForSession(superSession, { vendorId: vendor!.id })).find((b) => b.id === bill1Id)!;
      assert.equal(updatedBill.paymentStatus, 'paid');
      assert.equal(updatedBill.reconciledBase, '1000.0000');
      assert.equal(updatedBill.remainingBase, '0.0000');
      return `Bill 1000.00 settled in full (400 + 600) -> paid, remaining 0.0000`;
    });

    // TEST 10: Overpayment / unallocated credit
    await record(10, 'Overpayment handling', async () => {
      const overPay = await createVendorPaymentDraftForSession(superSession, {
        vendorId: vendor!.id,
        branchId: b1!.id,
        journalId: jBank.id,
        payableAccountId: accPayable.id,
        liquidityAccountId: accBank.id,
        paymentKind: 'overpayment',
        paymentDate: '2026-12-06',
        reference: `${tag}-OVER`,
        description: `Overpayment ${tag}`,
        amountCurrency: '250.00',
        currency: 'SAR',
        exchangeRate: '1.00000000',
      });
      createdPaymentIds.push(overPay.id);
      const postedOver = await postVendorPaymentForSession(superSession, overPay.id);
      createdEntryIds.push(postedOver.journalEntryId!);

      assert.equal(postedOver.unallocatedBase, '250.0000');
      const stmt = await getVendorStatementForSession(superSession, { vendorId: vendor!.id });
      const overLine = stmt.lines.find((l) => l.entryId === postedOver.journalEntryId);
      assert.ok(overLine);
      assert.equal(overLine.paymentStatus, 'unallocated');
      assert.equal(overLine.remainingBalance, '250.0000');
      return `Overpayment kept as unallocated credit (250.0000), closing balance ${stmt.closingBalance}`;
    });

    // TEST 11: Dynamic residual balance calculation & opening balance
    await record(11, 'Dynamic residual balance & statement opening balance', async () => {
      const stmtFull = await getVendorStatementForSession(superSession, { vendorId: vendor!.id });
      assert.equal(stmtFull.openingBalance, '0.0000');
      // 1000 bill (credit) - 400 pay1 (debit) - 600 pay2 (debit) - 250 over (debit) = -250.0000
      assert.equal(stmtFull.closingBalance, '-250.0000');

      const stmtFrom = await getVendorStatementForSession(superSession, {
        vendorId: vendor!.id,
        dateFrom: '2026-12-05',
      });
      // Prior to 2026-12-05: 1000 credit - 400 debit = +600.0000 opening
      assert.equal(stmtFrom.openingBalance, '600.0000');
      assert.equal(stmtFrom.closingBalance, '-250.0000');
      return `Opening (before 2026-12-05) = 600.0000, Closing = -250.0000`;
    });

    // TEST 12: Multiple invoice reconciliation (one payment matched against 2 bills)
    let multiBillA = 0;
    let multiBillB = 0;
    let multiPayId = 0;
    await record(12, 'Multiple invoice reconciliation (1 payment -> 2 bills)', async () => {
      const ba = await createVendorBillDraftForSession(superSession, {
        vendorId: vendor!.id,
        branchId: b1!.id,
        journalId: jPurchase.id,
        debitAccountId: accPurchases.id,
        payableAccountId: accPayable.id,
        billDate: '2026-12-07',
        dueDate: '2027-01-06',
        reference: `${tag}-MA`,
        description: `Multi Bill A ${tag}`,
        amountCurrency: '300.00',
        currency: 'SAR',
        exchangeRate: '1.00000000',
      });
      const bb = await createVendorBillDraftForSession(superSession, {
        vendorId: vendor!.id,
        branchId: b1!.id,
        journalId: jPurchase.id,
        debitAccountId: accPurchases.id,
        payableAccountId: accPayable.id,
        billDate: '2026-12-07',
        dueDate: '2027-01-06',
        reference: `${tag}-MB`,
        description: `Multi Bill B ${tag}`,
        amountCurrency: '200.00',
        currency: 'SAR',
        exchangeRate: '1.00000000',
      });
      multiBillA = ba.id;
      multiBillB = bb.id;
      createdBillIds.push(ba.id, bb.id);

      const pba = await postVendorBillForSession(superSession, ba.id);
      const pbb = await postVendorBillForSession(superSession, bb.id);
      createdEntryIds.push(pba.journalEntryId!, pbb.journalEntryId!);

      const mp = await createVendorPaymentDraftForSession(superSession, {
        vendorId: vendor!.id,
        branchId: b1!.id,
        journalId: jBank.id,
        payableAccountId: accPayable.id,
        liquidityAccountId: accBank.id,
        paymentKind: 'full',
        paymentDate: '2026-12-08',
        reference: `${tag}-MP`,
        description: `Multi Payment ${tag}`,
        amountCurrency: '500.00',
        currency: 'SAR',
        exchangeRate: '1.00000000',
      });
      multiPayId = mp.id;
      createdPaymentIds.push(mp.id);
      const pmp = await postVendorPaymentForSession(superSession, mp.id);
      createdEntryIds.push(pmp.journalEntryId!);

      const open = await getOpenLines();
      const lPay = open.find((l) => l.side === 'debit' && l.entryId === pmp.journalEntryId)!;
      const lA = open.find((l) => l.side === 'credit' && l.entryId === pba.journalEntryId)!;
      const lB = open.find((l) => l.side === 'credit' && l.entryId === pbb.journalEntryId)!;

      const rA = await createReconciliationForSession(superSession, {
        debitLineId: lPay.lineId,
        creditLineId: lA.lineId,
        amountBase: '300.00',
        reconciliationDate: '2026-12-08',
      });
      const rB = await createReconciliationForSession(superSession, {
        debitLineId: lPay.lineId,
        creditLineId: lB.lineId,
        amountBase: '200.00',
        reconciliationDate: '2026-12-08',
      });
      createdRecIds.push(rA.id, rB.id);

      const billsNow = await listVendorBillsForSession(superSession, { vendorId: vendor!.id });
      assert.equal(billsNow.find((b) => b.id === multiBillA)!.paymentStatus, 'paid');
      assert.equal(billsNow.find((b) => b.id === multiBillB)!.paymentStatus, 'paid');
      const payNow = (await listVendorPaymentsForSession(superSession, { vendorId: vendor!.id })).find((p) => p.id === multiPayId)!;
      assert.equal(payNow.unallocatedBase, '0.0000');
      return `500.00 payment matched across 300.00 + 200.00 bills; unallocated 0.0000`;
    });

    // TEST 13: Reconciliation reversal (preserves history & restores residual balance)
    await record(13, 'Reconciliation reversal', async () => {
      assert.ok(recPartialId > 0);
      const rev = await reverseReconciliationForSession(superSession, recPartialId, `Undo partial ${tag}`);
      assert.equal(rev.isReversed, true);

      const bill1Now = (await listVendorBillsForSession(superSession, { vendorId: vendor!.id })).find((b) => b.id === bill1Id)!;
      assert.equal(bill1Now.reconciledBase, '600.0000');
      assert.equal(bill1Now.remainingBase, '400.0000');
      assert.equal(bill1Now.paymentStatus, 'partial');
      return `Reversed partial match; bill restored to partial (remaining 400.0000), history preserved`;
    });

    // TEST 14: Branch restrictions
    await record(14, 'Branch restrictions', async () => {
      const b2Entry = await createJournalEntryDraftForSession(superSession, {
        accountingDate: '2026-12-09',
        journalId: jGeneral.id,
        reference: `${tag}-B2`,
        branchId: b2!.id,
        currency: 'SAR',
        exchangeRate: '1.00000000',
        description: `Branch 2 entry ${tag}`,
        lines: [
          { accountId: accPurchases.id, label: 'DR', debitCurrency: '100', creditCurrency: '0' },
          { accountId: accBank.id, label: 'CR', debitCurrency: '0', creditCurrency: '100' },
        ],
      });
      createdEntryIds.push(b2Entry.id);

      await expectReject(
        () => postJournalEntryForSession(branch1ApproverSession, b2Entry.id),
        403,
        'Cross-branch post',
      );
      return 'Branch 1 approver blocked from posting Branch 2 entry with HTTP 403';
    });

    // TEST 15: Unauthorized posting prevention
    await record(15, 'Unauthorized posting prevention', async () => {
      const draft = await createJournalEntryDraftForSession(viewerSession, {
        accountingDate: '2026-12-09',
        journalId: jGeneral.id,
        reference: `${tag}-UNAUTH`,
        branchId: b1!.id,
        currency: 'SAR',
        exchangeRate: '1.00000000',
        description: `Unauthorized post test ${tag}`,
        lines: [
          { accountId: accPurchases.id, label: 'DR', debitCurrency: '50', creditCurrency: '0' },
          { accountId: accBank.id, label: 'CR', debitCurrency: '0', creditCurrency: '50' },
        ],
      });
      createdEntryIds.push(draft.id);

      await expectReject(() => postJournalEntryForSession(viewerSession, draft.id), 403, 'Viewer post');
      return 'User without accounting.approve blocked from posting with HTTP 403';
    });

    // TEST 16: Decimal precision (BigInt exact math, no float drift)
    await record(16, 'Decimal precision (BigInt exact math)', async () => {
      const sum = sumAmountsScaled(['0.1', '0.2', '0.0003']);
      assert.equal(scaledToAmountString(sum), '0.3003');
      const usd = parsePositiveAmount('123.45')!;
      const rate = parseExchangeRate('3.75012500')!;
      const baseHalfUp = convertAmountToBase(usd, rate, 'SAR', 'half_up');
      // 123.45 * 3.750125 = 462.95293125 -> SAR 2 dec half_up = 462.9500
      assert.equal(scaledToAmountString(baseHalfUp), '462.9500');
      assert.equal(formatMoneyDisplay('462.9500', 'SAR'), '462.95');
      // KWD 3-decimal precision check
      const kwd = convertAmountToBase(parsePositiveAmount('100.00')!, parseExchangeRate('0.30655000')!, 'KWD', 'half_up');
      assert.equal(scaledToAmountString(kwd), '30.6550');
      return '0.1 + 0.2 + 0.0003 = 0.3003; USD→SAR=462.9500; KWD 3-dec=30.6550';
    });

    // TEST 17: Concurrent posting & concurrent reconciliation safety
    await record(17, 'Concurrent posting & reconciliation race safety', async () => {
      // 17a. Concurrent posting of same draft entry
      const raceEntry = await createJournalEntryDraftForSession(superSession, {
        accountingDate: '2026-12-10',
        journalId: jGeneral.id,
        reference: `${tag}-RACE`,
        branchId: b1!.id,
        currency: 'SAR',
        exchangeRate: '1.00000000',
        description: `Concurrent post race ${tag}`,
        lines: [
          { accountId: accPurchases.id, label: 'DR', debitCurrency: '75', creditCurrency: '0' },
          { accountId: accBank.id, label: 'CR', debitCurrency: '0', creditCurrency: '75' },
        ],
      });
      createdEntryIds.push(raceEntry.id);

      const postResults = await Promise.allSettled([
        postJournalEntryForSession(superSession, raceEntry.id),
        postJournalEntryForSession(superSession, raceEntry.id),
      ]);
      const postOk = postResults.filter((r) => r.status === 'fulfilled').length;
      const postFail = postResults.filter((r) => r.status === 'rejected').length;
      assert.equal(postOk, 1, `Expected 1 post success, got ${postOk}`);
      assert.equal(postFail, 1, `Expected 1 post conflict, got ${postFail}`);

      // 17b. Concurrent full reconciliation of same bill1 remaining (400.00) with pay1 remaining (400.00)
      const open = await getOpenLines();
      const b1Row = (await listVendorBillsForSession(superSession, { vendorId: vendor!.id })).find((b) => b.id === bill1Id)!;
      const p1Row = (await listVendorPaymentsForSession(superSession, { vendorId: vendor!.id })).find((p) => p.id === pay1Id)!;
      const cLine = open.find((l) => l.side === 'credit' && l.entryId === b1Row.journalEntryId)!;
      const dLine = open.find((l) => l.side === 'debit' && l.entryId === p1Row.journalEntryId)!;

      const recResults = await Promise.allSettled([
        createReconciliationForSession(superSession, {
          debitLineId: dLine.lineId,
          creditLineId: cLine.lineId,
          amountBase: '400.00',
          reconciliationDate: '2026-12-10',
          notes: `Race A ${tag}`,
        }),
        createReconciliationForSession(superSession, {
          debitLineId: dLine.lineId,
          creditLineId: cLine.lineId,
          amountBase: '400.00',
          reconciliationDate: '2026-12-10',
          notes: `Race B ${tag}`,
        }),
      ]);
      for (const r of recResults) {
        if (r.status === 'fulfilled') createdRecIds.push(r.value.id);
      }
      const recOk = recResults.filter((r) => r.status === 'fulfilled').length;
      const recFail = recResults.filter((r) => r.status === 'rejected').length;
      assert.equal(recOk, 1, `Expected 1 reconcile success, got ${recOk}`);
      assert.equal(recFail, 1, `Expected 1 reconcile conflict, got ${recFail}`);
      return 'Concurrent post: 1 OK / 1 rejected; Concurrent reconcile: 1 OK / 1 rejected (zero over-allocation)';
    });

    const passed = results.filter((r) => r.status === 'PASS').length;
    console.log(`\nSUMMARY: ${passed}/17 PASSED`);
    if (passed !== 17) {
      process.exitCode = 1;
    }
  } finally {
    // Guaranteed cleanup of ONLY synthetic test records created in this run
    if (createdRecIds.length > 0) {
      await db.delete(reconciliations).where(inArray(reconciliations.id, createdRecIds));
    }
    if (createdBillIds.length > 0) {
      await db.delete(vendorBills).where(inArray(vendorBills.id, createdBillIds));
    }
    if (createdPaymentIds.length > 0) {
      await db.delete(vendorPayments).where(inArray(vendorPayments.id, createdPaymentIds));
    }
    if (createdEntryIds.length > 0) {
      // Clear reversal self-references before deleting entries
      await db
        .update(journalEntries)
        .set({ reversedByEntryId: null, reversalOfEntryId: null })
        .where(inArray(journalEntries.id, createdEntryIds));
      await db.delete(journalEntryLines).where(inArray(journalEntryLines.entryId, createdEntryIds));
      await db.delete(journalEntries).where(inArray(journalEntries.id, createdEntryIds));
    }
    if (createdJournalIds.length > 0) {
      await db.delete(journals).where(inArray(journals.id, createdJournalIds));
    }
    if (createdAccountIds.length > 0) {
      await db.delete(accounts).where(inArray(accounts.id, createdAccountIds));
    }
    if (createdVendorIds.length > 0) {
      await db.delete(vendors).where(inArray(vendors.id, createdVendorIds));
    }
    if (createdBranchIds.length > 0) {
      await db.delete(branches).where(inArray(branches.id, createdBranchIds));
    }
    // Remove synthetic audit logs referencing the exact synthetic test IDs
    const syntheticAuditEntities: Array<{ entityType: string; ids: string[] }> = [
      { entityType: 'account', ids: createdAccountIds.map(String) },
      { entityType: 'journal', ids: createdJournalIds.map(String) },
      { entityType: 'journal_entry', ids: createdEntryIds.map(String) },
      { entityType: 'vendor_bill', ids: createdBillIds.map(String) },
      { entityType: 'vendor_payment', ids: createdPaymentIds.map(String) },
      { entityType: 'reconciliation', ids: createdRecIds.map(String) },
    ];
    for (const grp of syntheticAuditEntities) {
      if (grp.ids.length > 0) {
        await db
          .delete(auditLogs)
          .where(and(eq(auditLogs.entityType, grp.entityType), inArray(auditLogs.entityId, grp.ids)));
      }
    }
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Fatal test harness error:', err);
  process.exit(1);
});
