import { authFetch } from './firebase.ts';
import type {
  AccountingAuditEntry,
  AccountRecord,
  AccountType,
  GeneralLedgerLine,
  JournalEntryRecord,
  JournalRecord,
  JournalType,
  OpenReconcilableLine,
  ReconciliationRecord,
  VendorBillRecord,
  VendorPaymentKind,
  VendorPaymentRecord,
  VendorStatementResult,
} from '../shared/accountingTypes.ts';

async function parseOrThrow<T>(response: Response): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const msg =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Request failed (${response.status})`;
    throw new Error(msg);
  }
  return payload as T;
}

export const accountingApi = {
  // Chart of Accounts
  async listAccounts(params: { accountType?: string; activeOnly?: boolean; search?: string } = {}): Promise<{ accounts: AccountRecord[] }> {
    const qs = new URLSearchParams();
    if (params.accountType) qs.set('accountType', params.accountType);
    if (params.activeOnly) qs.set('activeOnly', 'true');
    if (params.search) qs.set('search', params.search);
    const res = await authFetch(`/api/accounts${qs.toString() ? `?${qs}` : ''}`);
    return parseOrThrow(res);
  },

  async createAccount(data: {
    code: string;
    nameAr: string;
    nameEn: string;
    accountType: AccountType;
    parentId: number | null;
    allowReconciliation: boolean;
    isActive: boolean;
  }): Promise<{ account: AccountRecord }> {
    const res = await authFetch('/api/accounts', { method: 'POST', body: JSON.stringify(data) });
    return parseOrThrow(res);
  },

  async updateAccount(
    id: number,
    data: {
      code: string;
      nameAr: string;
      nameEn: string;
      accountType: AccountType;
      parentId: number | null;
      allowReconciliation: boolean;
      isActive: boolean;
    },
  ): Promise<{ account: AccountRecord }> {
    const res = await authFetch(`/api/accounts/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    return parseOrThrow(res);
  },

  // Journals
  async listJournals(params: { journalType?: string; activeOnly?: boolean } = {}): Promise<{ journals: JournalRecord[] }> {
    const qs = new URLSearchParams();
    if (params.journalType) qs.set('journalType', params.journalType);
    if (params.activeOnly) qs.set('activeOnly', 'true');
    const res = await authFetch(`/api/journals${qs.toString() ? `?${qs}` : ''}`);
    return parseOrThrow(res);
  },

  async createJournal(data: {
    code: string;
    nameAr: string;
    nameEn: string;
    journalType: JournalType;
    defaultDebitAccountId: number | null;
    defaultCreditAccountId: number | null;
    allowedBranchIds: number[];
    sequencePrefix: string;
    isActive: boolean;
  }): Promise<{ journal: JournalRecord }> {
    const res = await authFetch('/api/journals', { method: 'POST', body: JSON.stringify(data) });
    return parseOrThrow(res);
  },

  async updateJournal(
    id: number,
    data: {
      code: string;
      nameAr: string;
      nameEn: string;
      journalType: JournalType;
      defaultDebitAccountId: number | null;
      defaultCreditAccountId: number | null;
      allowedBranchIds: number[];
      sequencePrefix: string;
      isActive: boolean;
    },
  ): Promise<{ journal: JournalRecord }> {
    const res = await authFetch(`/api/journals/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    return parseOrThrow(res);
  },

  // Journal Entries
  async listJournalEntries(params: {
    journalId?: number | null;
    partnerId?: number | null;
    branchId?: number | null;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
  } = {}): Promise<{ entries: JournalEntryRecord[] }> {
    const qs = new URLSearchParams();
    if (params.journalId) qs.set('journalId', String(params.journalId));
    if (params.partnerId) qs.set('partnerId', String(params.partnerId));
    if (params.branchId) qs.set('branchId', String(params.branchId));
    if (params.status) qs.set('status', params.status);
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    if (params.search) qs.set('search', params.search);
    const res = await authFetch(`/api/journal-entries${qs.toString() ? `?${qs}` : ''}`);
    return parseOrThrow(res);
  },

  async getJournalEntry(id: number): Promise<{ entry: JournalEntryRecord; audit: AccountingAuditEntry[] }> {
    const res = await authFetch(`/api/journal-entries/${id}`);
    return parseOrThrow(res);
  },

  async createJournalEntry(data: {
    accountingDate: string;
    journalId: number;
    reference: string;
    partnerId: number | null;
    branchId: number | null;
    currency: string;
    exchangeRate: string;
    description: string;
    dueDate?: string | null;
    idempotencyKey?: string;
    lines: Array<{
      accountId: number;
      partnerId?: number | null;
      branchId?: number | null;
      label: string;
      debitCurrency: string;
      creditCurrency: string;
      dueDate?: string | null;
    }>;
  }): Promise<{ entry: JournalEntryRecord }> {
    const res = await authFetch('/api/journal-entries', { method: 'POST', body: JSON.stringify(data) });
    return parseOrThrow(res);
  },

  async updateJournalEntry(
    id: number,
    data: {
      accountingDate: string;
      journalId: number;
      reference: string;
      partnerId: number | null;
      branchId: number | null;
      currency: string;
      exchangeRate: string;
      description: string;
      dueDate?: string | null;
      lines: Array<{
        accountId: number;
        partnerId?: number | null;
        branchId?: number | null;
        label: string;
        debitCurrency: string;
        creditCurrency: string;
        dueDate?: string | null;
      }>;
    },
  ): Promise<{ entry: JournalEntryRecord }> {
    const res = await authFetch(`/api/journal-entries/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    return parseOrThrow(res);
  },

  async postJournalEntry(id: number): Promise<{ entry: JournalEntryRecord }> {
    const res = await authFetch(`/api/journal-entries/${id}/post`, { method: 'POST' });
    return parseOrThrow(res);
  },

  async cancelJournalEntry(id: number, reason: string): Promise<{ entry: JournalEntryRecord }> {
    const res = await authFetch(`/api/journal-entries/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    return parseOrThrow(res);
  },

  async reverseJournalEntry(
    id: number,
    data: { reversalDate: string; reason: string },
  ): Promise<{ original: JournalEntryRecord; reversal: JournalEntryRecord }> {
    const res = await authFetch(`/api/journal-entries/${id}/reverse`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return parseOrThrow(res);
  },

  // Vendor Bills
  async listVendorBills(params: { vendorId?: number | null; branchId?: number | null; status?: string } = {}): Promise<{ bills: VendorBillRecord[] }> {
    const qs = new URLSearchParams();
    if (params.vendorId) qs.set('vendorId', String(params.vendorId));
    if (params.branchId) qs.set('branchId', String(params.branchId));
    if (params.status) qs.set('status', params.status);
    const res = await authFetch(`/api/vendor-bills${qs.toString() ? `?${qs}` : ''}`);
    return parseOrThrow(res);
  },

  async createVendorBill(data: {
    vendorId: number;
    branchId: number | null;
    journalId: number;
    debitAccountId: number;
    payableAccountId: number;
    billDate: string;
    dueDate: string;
    reference: string;
    description: string;
    amountCurrency: string;
    currency: string;
    exchangeRate: string;
    idempotencyKey?: string;
  }): Promise<{ bill: VendorBillRecord }> {
    const res = await authFetch('/api/vendor-bills', { method: 'POST', body: JSON.stringify(data) });
    return parseOrThrow(res);
  },

  async postVendorBill(id: number): Promise<{ bill: VendorBillRecord }> {
    const res = await authFetch(`/api/vendor-bills/${id}/post`, { method: 'POST' });
    return parseOrThrow(res);
  },

  // Vendor Payments
  async listVendorPayments(params: { vendorId?: number | null; branchId?: number | null; status?: string } = {}): Promise<{ payments: VendorPaymentRecord[] }> {
    const qs = new URLSearchParams();
    if (params.vendorId) qs.set('vendorId', String(params.vendorId));
    if (params.branchId) qs.set('branchId', String(params.branchId));
    if (params.status) qs.set('status', params.status);
    const res = await authFetch(`/api/vendor-payments${qs.toString() ? `?${qs}` : ''}`);
    return parseOrThrow(res);
  },

  async createVendorPayment(data: {
    vendorId: number;
    branchId: number | null;
    journalId: number;
    payableAccountId: number;
    liquidityAccountId: number;
    paymentKind: VendorPaymentKind;
    paymentDate: string;
    reference: string;
    description: string;
    amountCurrency: string;
    currency: string;
    exchangeRate: string;
    idempotencyKey?: string;
  }): Promise<{ payment: VendorPaymentRecord }> {
    const res = await authFetch('/api/vendor-payments', { method: 'POST', body: JSON.stringify(data) });
    return parseOrThrow(res);
  },

  async postVendorPayment(id: number): Promise<{ payment: VendorPaymentRecord }> {
    const res = await authFetch(`/api/vendor-payments/${id}/post`, { method: 'POST' });
    return parseOrThrow(res);
  },

  // Reconciliation
  async listOpenLines(params: { partnerId?: number | null; accountId?: number | null; branchId?: number | null } = {}): Promise<{ lines: OpenReconcilableLine[] }> {
    const qs = new URLSearchParams();
    if (params.partnerId) qs.set('partnerId', String(params.partnerId));
    if (params.accountId) qs.set('accountId', String(params.accountId));
    if (params.branchId) qs.set('branchId', String(params.branchId));
    const res = await authFetch(`/api/reconciliations/open-lines${qs.toString() ? `?${qs}` : ''}`);
    return parseOrThrow(res);
  },

  async listReconciliations(params: { partnerId?: number | null; includeReversed?: boolean } = {}): Promise<{ reconciliations: ReconciliationRecord[] }> {
    const qs = new URLSearchParams();
    if (params.partnerId) qs.set('partnerId', String(params.partnerId));
    if (params.includeReversed === false) qs.set('includeReversed', 'false');
    const res = await authFetch(`/api/reconciliations${qs.toString() ? `?${qs}` : ''}`);
    return parseOrThrow(res);
  },

  async createReconciliation(data: {
    debitLineId: number;
    creditLineId: number;
    amountBase: string;
    reconciliationDate: string;
    notes: string;
    idempotencyKey?: string;
  }): Promise<{ reconciliation: ReconciliationRecord }> {
    const res = await authFetch('/api/reconciliations', { method: 'POST', body: JSON.stringify(data) });
    return parseOrThrow(res);
  },

  async reverseReconciliation(id: number, reason: string): Promise<{ reconciliation: ReconciliationRecord }> {
    const res = await authFetch(`/api/reconciliations/${id}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    return parseOrThrow(res);
  },

  // General Ledger
  async getGeneralLedger(params: {
    accountId?: number | null;
    partnerId?: number | null;
    branchId?: number | null;
    dateFrom?: string;
    dateTo?: string;
  } = {}): Promise<{ baseCurrency: string; openingBalance: string; lines: GeneralLedgerLine[] }> {
    const qs = new URLSearchParams();
    if (params.accountId) qs.set('accountId', String(params.accountId));
    if (params.partnerId) qs.set('partnerId', String(params.partnerId));
    if (params.branchId) qs.set('branchId', String(params.branchId));
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    const res = await authFetch(`/api/general-ledger${qs.toString() ? `?${qs}` : ''}`);
    return parseOrThrow(res);
  },

  // Dynamic Vendor Statements
  async getVendorStatement(params: {
    vendorId: number;
    branchId?: number | null;
    dateFrom?: string;
    dateTo?: string;
    currency?: string;
    paymentStatus?: string;
  }): Promise<VendorStatementResult> {
    const qs = new URLSearchParams({ vendorId: String(params.vendorId) });
    if (params.branchId) qs.set('branchId', String(params.branchId));
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    if (params.currency) qs.set('currency', params.currency);
    if (params.paymentStatus) qs.set('paymentStatus', params.paymentStatus);
    const res = await authFetch(`/api/vendor-statements?${qs}`);
    return parseOrThrow(res);
  },
};
