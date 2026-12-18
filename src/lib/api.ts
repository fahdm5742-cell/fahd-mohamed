import { authFetch } from './firebase.ts';
import type {
  BranchRecord,
  CompanySettingsRecord,
  CurrentSessionInfo,
  InvitationRecord,
  PermissionMap,
  RoleRecord,
  SetupOverview,
  UserRecord,
  UserStatus,
  VendorAuditEntry,
  VendorPaymentType,
  VendorRecord,
  VendorTransactionAuditEntry,
  VendorTransactionRecord,
  VendorTransactionType,
  VendorType,
} from '../shared/types.ts';

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Request failed (${response.status})`;
    throw new Error(message);
  }

  return payload as T;
}

export const api = {
  async getSession(): Promise<{ session: CurrentSessionInfo; overview: SetupOverview }> {
    const res = await authFetch('/api/session');
    return parseJsonOrThrow(res);
  },

  async getCompany(): Promise<{ company: CompanySettingsRecord | null }> {
    const res = await authFetch('/api/company');
    return parseJsonOrThrow(res);
  },

  async saveCompany(
    data: Omit<CompanySettingsRecord, 'id' | 'updatedAt'>,
  ): Promise<{ company: CompanySettingsRecord; overview: SetupOverview }> {
    const res = await authFetch('/api/company', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },

  async listBranches(): Promise<{ branches: BranchRecord[] }> {
    const res = await authFetch('/api/branches');
    return parseJsonOrThrow(res);
  },

  async createBranch(
    data: Omit<BranchRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<{ branch: BranchRecord; overview: SetupOverview }> {
    const res = await authFetch('/api/branches', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },

  async updateBranch(
    id: number,
    data: Partial<Omit<BranchRecord, 'id' | 'createdAt' | 'updatedAt'>>,
  ): Promise<{ branch: BranchRecord; overview: SetupOverview }> {
    const res = await authFetch(`/api/branches/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },

  async deleteBranch(id: number): Promise<{ deleted: boolean; overview: SetupOverview }> {
    const res = await authFetch(`/api/branches/${id}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async listRoles(): Promise<{ roles: RoleRecord[] }> {
    const res = await authFetch('/api/roles');
    return parseJsonOrThrow(res);
  },

  async createRole(data: {
    code: string;
    nameAr: string;
    nameEn: string;
    descriptionAr: string;
    descriptionEn: string;
    permissions: PermissionMap;
  }): Promise<{ role: RoleRecord; overview: SetupOverview }> {
    const res = await authFetch('/api/roles', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },

  async updateRole(
    id: number,
    data: {
      nameAr?: string;
      nameEn?: string;
      descriptionAr?: string;
      descriptionEn?: string;
      permissions?: PermissionMap;
    },
  ): Promise<{ role: RoleRecord }> {
    const res = await authFetch(`/api/roles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },

  async deleteRole(id: number): Promise<{ deleted: boolean; overview: SetupOverview }> {
    const res = await authFetch(`/api/roles/${id}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async listUsers(): Promise<{ users: UserRecord[]; invitations: InvitationRecord[] }> {
    const res = await authFetch('/api/users');
    return parseJsonOrThrow(res);
  },

  async updateUser(
    id: number,
    data: {
      fullName?: string;
      jobTitle?: string;
      status?: UserStatus;
      roleId?: number | null;
      branchId?: number | null;
    },
  ): Promise<{ user: UserRecord }> {
    const res = await authFetch(`/api/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },

  async createInvitation(data: {
    email: string;
    fullName: string;
    jobTitle: string;
    roleId: number | null;
    branchId: number | null;
  }): Promise<{ invitation: InvitationRecord; overview: SetupOverview }> {
    const res = await authFetch('/api/invitations', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },

  async revokeInvitation(id: number): Promise<{ revoked: boolean; overview: SetupOverview }> {
    const res = await authFetch(`/api/invitations/${id}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async listVendors(params: {
    type?: VendorType | 'all';
    status?: 'active' | 'archived' | 'all';
    branchId?: number | null;
    currency?: string;
    search?: string;
  } = {}): Promise<{ vendors: VendorRecord[] }> {
    const qs = new URLSearchParams();
    if (params.type && params.type !== 'all') qs.set('type', params.type);
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.branchId) qs.set('branchId', String(params.branchId));
    if (params.currency) qs.set('currency', params.currency);
    if (params.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await authFetch(`/api/vendors${suffix}`);
    return parseJsonOrThrow(res);
  },

  async getVendor(id: number): Promise<{ vendor: VendorRecord; audit: VendorAuditEntry[] }> {
    const res = await authFetch(`/api/vendors/${id}`);
    return parseJsonOrThrow(res);
  },

  async createVendor(data: {
    code: string;
    name: string;
    vendorType: VendorType;
    branchId: number | null;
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
  }): Promise<{ vendor: VendorRecord }> {
    const res = await authFetch('/api/vendors', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },

  async updateVendor(
    id: number,
    data: {
      code: string;
      name: string;
      vendorType: VendorType;
      branchId: number | null;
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
    },
  ): Promise<{ vendor: VendorRecord }> {
    const res = await authFetch(`/api/vendors/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },

  async setVendorArchiveState(id: number, isActive: boolean): Promise<{ vendor: VendorRecord }> {
    const res = await authFetch(`/api/vendors/${id}/archive`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
    return parseJsonOrThrow(res);
  },

  async listVendorTransactions(params: {
    vendorId?: number | null;
    type?: VendorTransactionType | 'all';
    status?: 'draft' | 'all';
    branchId?: number | null;
    currency?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
  } = {}): Promise<{ transactions: VendorTransactionRecord[] }> {
    const qs = new URLSearchParams();
    if (params.vendorId) qs.set('vendorId', String(params.vendorId));
    if (params.type && params.type !== 'all') qs.set('type', params.type);
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.branchId) qs.set('branchId', String(params.branchId));
    if (params.currency) qs.set('currency', params.currency);
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    if (params.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await authFetch(`/api/vendor-transactions${suffix}`);
    return parseJsonOrThrow(res);
  },

  async getVendorTransaction(
    id: number,
  ): Promise<{ transaction: VendorTransactionRecord; audit: VendorTransactionAuditEntry[] }> {
    const res = await authFetch(`/api/vendor-transactions/${id}`);
    return parseJsonOrThrow(res);
  },

  async createVendorTransaction(data: {
    vendorId: number;
    branchId: number | null;
    transactionDate: string;
    description: string;
    referenceBl: string;
    amount: string;
    currency: string;
    transactionType: VendorTransactionType;
    paymentTermsType: VendorPaymentType;
    paymentTermsDays: number;
    dueDate: string;
    idempotencyKey?: string;
  }): Promise<{ transaction: VendorTransactionRecord }> {
    const res = await authFetch('/api/vendor-transactions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },

  async updateVendorTransaction(
    id: number,
    data: {
      vendorId: number;
      branchId: number | null;
      transactionDate: string;
      description: string;
      referenceBl: string;
      amount: string;
      currency: string;
      transactionType: VendorTransactionType;
      paymentTermsType: VendorPaymentType;
      paymentTermsDays: number;
      dueDate: string;
    },
  ): Promise<{ transaction: VendorTransactionRecord }> {
    const res = await authFetch(`/api/vendor-transactions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return parseJsonOrThrow(res);
  },
};
