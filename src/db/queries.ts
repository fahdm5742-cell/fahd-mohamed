import { and, count, desc, eq, gte, isNull, lte, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import {
  auditLogs,
  branches,
  companySettings,
  roles,
  userInvitations,
  users,
  vendors,
  vendorTransactions,
} from './schema.ts';
import { isValidIsoDate, normalizePositiveDecimal } from '../lib/decimal.ts';
import {
  ALL_MODULE_IDS,
  ALL_PERMISSION_ACTIONS,
  type AppLanguage,
  type BranchRecord,
  type CompanySettingsRecord,
  type CurrentSessionInfo,
  type InvitationRecord,
  type InvitationStatus,
  type ModuleId,
  type PermissionAction,
  type PermissionMap,
  type RoleRecord,
  type SetupOverview,
  type UserRecord,
  type UserStatus,
  type VendorAuditEntry,
  type VendorPaymentType,
  type VendorRecord,
  type VendorTransactionAuditEntry,
  type VendorTransactionRecord,
  type VendorTransactionType,
  type VendorType,
} from '../shared/types.ts';

export class AppError extends Error {
  status: number;
  constructor(message: string, status = 500, options?: ErrorOptions) {
    super(message, options);
    this.status = status;
  }
}

function getPgErrorCode(error: unknown): string | undefined {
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

function handleDbError(context: string, error: unknown, conflictMessage?: string): never {
  if (error instanceof AppError) throw error;
  const code = getPgErrorCode(error);
  if (code === '23505') {
    throw new AppError(conflictMessage ?? 'A record with this identifier already exists.', 409, {
      cause: error,
    });
  }
  if (code === '23503') {
    throw new AppError('Referenced record does not exist or is in use.', 400, {
      cause: error,
    });
  }
  console.error(`Database error (${context}):`, error);
  throw new AppError('Unable to complete the request right now. Please try again later.', 500, {
    cause: error,
  });
}

function buildFullPermissions(): PermissionMap {
  const map: PermissionMap = {};
  for (const mod of ALL_MODULE_IDS) {
    map[mod] = {};
    for (const action of ALL_PERMISSION_ACTIONS) {
      map[mod]![action] = true;
    }
  }
  return map;
}

const SYSTEM_ROLES_SEED: Array<{
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  isSystem: boolean;
  permissions: PermissionMap;
}> = [
  {
    code: 'super_admin',
    nameAr: 'مدير النظام العام',
    nameEn: 'Super Administrator',
    descriptionAr: 'صلاحيات كاملة لإدارة الشركة والفروع والمستخدمين والأدوار وكافة الوحدات.',
    descriptionEn: 'Full administrative control over company settings, branches, users, roles, and modules.',
    isSystem: true,
    permissions: buildFullPermissions(),
  },
  {
    code: 'finance_manager',
    nameAr: 'المدير المالي',
    nameEn: 'Finance Manager',
    descriptionAr: 'صلاحيات المحاسبة والتقارير المالية والمدفوعات والشيكات والموردين والعملاء.',
    descriptionEn: 'Access to accounting, financial reports, payments, cheques, vendors, and customers.',
    isSystem: true,
    permissions: {
      dashboard: { view: true },
      accounting: { view: true, create: true, edit: true, delete: false, approve: true, export: true },
      external_suppliers: { view: true, create: true, edit: true, delete: false, approve: true, export: true },
      external_freight: { view: true, create: false, edit: false, delete: false, approve: true, export: true },
      customers: { view: true, create: true, edit: true, delete: false, approve: true, export: true },
      vendors: { view: true, create: true, edit: true, delete: false, approve: true, export: true },
      payments: { view: true, create: true, edit: true, delete: false, approve: true, export: true },
      cheques: { view: true, create: true, edit: true, delete: false, approve: true, export: true },
      financial_reports: { view: true, export: true },
      settings: { view: true },
    },
  },
  {
    code: 'freight_coordinator',
    nameAr: 'منسق الشحن الخارجي',
    nameEn: 'Freight Coordinator',
    descriptionAr: 'إدارة ملفات الشحن الخارجي والموردين الدوليين ومتابعة عمليات الاستيراد.',
    descriptionEn: 'Coordinates international freight shipments and external supplier operations.',
    isSystem: true,
    permissions: {
      dashboard: { view: true },
      external_suppliers: { view: true, create: true, edit: true, delete: false, approve: false, export: true },
      external_freight: { view: true, create: true, edit: true, delete: false, approve: false, export: true },
      vendors: { view: true },
      settings: { view: false },
    },
  },
  {
    code: 'viewer',
    nameAr: 'مستخدم للعرض فقط',
    nameEn: 'Read-Only Viewer',
    descriptionAr: 'صلاحية الاطلاع على لوحة التحكم والمعلومات الأساسية دون تعديل.',
    descriptionEn: 'Read-only access to the workspace overview without modification permissions.',
    isSystem: true,
    permissions: {
      dashboard: { view: true },
      settings: { view: false },
    },
  },
];

export function hasPermission(
  session: CurrentSessionInfo,
  moduleId: ModuleId,
  action: PermissionAction,
): boolean {
  if (session.user.status !== 'active') return false;
  if (session.isSuperAdmin) return true;
  return Boolean(session.permissions[moduleId]?.[action]);
}

async function ensureSystemRoles(): Promise<void> {
  for (const roleSeed of SYSTEM_ROLES_SEED) {
    await db
      .insert(roles)
      .values(roleSeed)
      .onConflictDoNothing({ target: roles.code });
  }
}

function mapCompanyRow(row: typeof companySettings.$inferSelect): CompanySettingsRecord {
  return {
    id: row.id,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    legalName: row.legalName,
    taxNumber: row.taxNumber,
    commercialReg: row.commercialReg,
    baseCurrency: row.baseCurrency,
    fiscalYearStartMonth: row.fiscalYearStartMonth,
    email: row.email,
    phone: row.phone,
    website: row.website,
    addressAr: row.addressAr,
    addressEn: row.addressEn,
    city: row.city,
    country: row.country,
    defaultLanguage: row.defaultLanguage === 'en' ? 'en' : 'ar',
    timezone: row.timezone,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

function mapBranchRow(row: typeof branches.$inferSelect): BranchRecord {
  return {
    id: row.id,
    code: row.code,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    city: row.city,
    country: row.country,
    address: row.address,
    phone: row.phone,
    email: row.email,
    managerName: row.managerName,
    isHeadquarters: row.isHeadquarters,
    isActive: row.isActive,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export async function logAuditEvent(
  actorUserId: number | null,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUserId,
      action,
      entityType,
      entityId,
      summary,
    });
  } catch (error) {
    console.error('Audit log insert failed:', error);
  }
}

export async function getOrCreateSessionForFirebaseUser(
  uid: string,
  email: string,
  displayName?: string,
): Promise<CurrentSessionInfo> {
  try {
    await ensureSystemRoles();

    const normalizedEmail = email.trim().toLowerCase();
    const initialName = (displayName ?? '').trim() || normalizedEmail.split('@')[0] || '';

    const syncedUser = await db.transaction(async (tx) => {
      const existingByUid = await tx
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);

      if (existingByUid.length > 0) {
        const current = existingByUid[0]!;
        const updated = await tx
          .insert(users)
          .values({
            uid,
            email: normalizedEmail,
            fullName: current.fullName || initialName,
            lastLoginAt: new Date(),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: {
              email: normalizedEmail,
              fullName: current.fullName || initialName,
              lastLoginAt: new Date(),
              updatedAt: new Date(),
            },
          })
          .returning();
        return updated[0]!;
      }

      const [existingCountRow] = await tx.select({ total: count() }).from(users);
      const isFirstUser = Number(existingCountRow?.total ?? 0) === 0;

      const pendingInviteRows = await tx
        .select()
        .from(userInvitations)
        .where(eq(userInvitations.email, normalizedEmail))
        .limit(1);

      const invite =
        pendingInviteRows[0] && pendingInviteRows[0].status === 'pending'
          ? pendingInviteRows[0]
          : null;

      let assignedRoleId: number | null = null;
      let assignedBranchId: number | null = null;
      let assignedJobTitle = '';
      let assignedName = initialName;

      if (isFirstUser) {
        const [superAdminRole] = await tx
          .select()
          .from(roles)
          .where(eq(roles.code, 'super_admin'))
          .limit(1);
        assignedRoleId = superAdminRole?.id ?? null;
      } else if (invite) {
        assignedRoleId = invite.roleId;
        assignedBranchId = invite.branchId;
        assignedJobTitle = invite.jobTitle;
        assignedName = invite.fullName || initialName;
      } else {
        const [viewerRole] = await tx
          .select()
          .from(roles)
          .where(eq(roles.code, 'viewer'))
          .limit(1);
        assignedRoleId = viewerRole?.id ?? null;
      }

      const inserted = await tx
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          fullName: assignedName,
          jobTitle: assignedJobTitle,
          status: 'active',
          roleId: assignedRoleId,
          branchId: assignedBranchId,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: normalizedEmail,
            lastLoginAt: new Date(),
            updatedAt: new Date(),
          },
        })
        .returning();

      if (invite) {
        await tx
          .update(userInvitations)
          .set({ status: 'accepted', updatedAt: new Date() })
          .where(eq(userInvitations.id, invite.id));
      }

      return inserted[0]!;
    });

    const userRecord = await getUserRecordById(syncedUser.id);
    if (!userRecord) {
      throw new AppError('Unable to load user profile.', 500);
    }

    let rolePermissions: PermissionMap = {};
    let isSuperAdmin = false;
    if (userRecord.roleId) {
      const [roleRow] = await db
        .select()
        .from(roles)
        .where(eq(roles.id, userRecord.roleId))
        .limit(1);
      if (roleRow) {
        rolePermissions = roleRow.permissions ?? {};
        isSuperAdmin = roleRow.code === 'super_admin';
      }
    }

    const canManageSettings =
      userRecord.status === 'active' &&
      (isSuperAdmin ||
        Boolean(rolePermissions.settings?.edit) ||
        Boolean(rolePermissions.settings?.create));

    return {
      user: userRecord,
      permissions: rolePermissions,
      isSuperAdmin,
      canManageSettings,
    };
  } catch (error) {
    handleDbError('getOrCreateSessionForFirebaseUser', error);
  }
}

async function getUserRecordById(userId: number): Promise<UserRecord | null> {
  const rows = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      jobTitle: users.jobTitle,
      status: users.status,
      roleId: users.roleId,
      roleCode: roles.code,
      roleNameAr: roles.nameAr,
      roleNameEn: roles.nameEn,
      branchId: users.branchId,
      branchCode: branches.code,
      branchNameAr: branches.nameAr,
      branchNameEn: branches.nameEn,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .leftJoin(branches, eq(users.branchId, branches.id))
    .where(eq(users.id, userId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    jobTitle: row.jobTitle,
    status: (row.status === 'inactive' || row.status === 'pending' ? row.status : 'active') as UserStatus,
    roleId: row.roleId,
    roleCode: row.roleCode ?? null,
    roleNameAr: row.roleNameAr ?? null,
    roleNameEn: row.roleNameEn ?? null,
    branchId: row.branchId,
    branchCode: row.branchCode ?? null,
    branchNameAr: row.branchNameAr ?? null,
    branchNameEn: row.branchNameEn ?? null,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

export async function getSetupOverview(): Promise<SetupOverview> {
  try {
    const [companyRows, branchCounts, activeBranchCounts, userCounts, roleCounts, inviteCounts] =
      await Promise.all([
        db.select().from(companySettings).orderBy(companySettings.id).limit(1),
        db.select({ total: count() }).from(branches),
        db.select({ total: count() }).from(branches).where(eq(branches.isActive, true)),
        db.select({ total: count() }).from(users),
        db.select({ total: count() }).from(roles),
        db
          .select({ total: count() })
          .from(userInvitations)
          .where(eq(userInvitations.status, 'pending')),
      ]);

    const company = companyRows[0];
    const configured = Boolean(company && (company.nameAr.trim() || company.nameEn.trim()));

    return {
      companyConfigured: configured,
      companyNameAr: company?.nameAr ?? '',
      companyNameEn: company?.nameEn ?? '',
      baseCurrency: company?.baseCurrency ?? 'SAR',
      branchCount: Number(branchCounts[0]?.total ?? 0),
      activeBranchCount: Number(activeBranchCounts[0]?.total ?? 0),
      userCount: Number(userCounts[0]?.total ?? 0),
      roleCount: Number(roleCounts[0]?.total ?? 0),
      pendingInvitationCount: Number(inviteCounts[0]?.total ?? 0),
    };
  } catch (error) {
    handleDbError('getSetupOverview', error);
  }
}

export async function getCompanySettings(): Promise<CompanySettingsRecord | null> {
  try {
    const rows = await db.select().from(companySettings).orderBy(companySettings.id).limit(1);
    return rows[0] ? mapCompanyRow(rows[0]) : null;
  } catch (error) {
    handleDbError('getCompanySettings', error);
  }
}

export interface UpsertCompanyInput {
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
}

export async function upsertCompanySettings(
  input: UpsertCompanyInput,
  actorUserId: number,
): Promise<CompanySettingsRecord> {
  try {
    const existing = await db.select().from(companySettings).orderBy(companySettings.id).limit(1);
    let saved: typeof companySettings.$inferSelect;

    if (existing[0]) {
      const [updated] = await db
        .update(companySettings)
        .set({
          ...input,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(companySettings.id, existing[0].id))
        .returning();
      saved = updated!;
    } else {
      const [inserted] = await db
        .insert(companySettings)
        .values({
          ...input,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .returning();
      saved = inserted!;
    }

    await logAuditEvent(
      actorUserId,
      'update',
      'company_settings',
      String(saved.id),
      `Updated company settings (${input.nameEn || input.nameAr})`,
    );

    return mapCompanyRow(saved);
  } catch (error) {
    handleDbError('upsertCompanySettings', error);
  }
}

export async function listBranches(): Promise<BranchRecord[]> {
  try {
    const rows = await db
      .select()
      .from(branches)
      .orderBy(desc(branches.isHeadquarters), branches.code);
    return rows.map(mapBranchRow);
  } catch (error) {
    handleDbError('listBranches', error);
  }
}

export interface BranchInput {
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
}

export async function createBranch(input: BranchInput, actorUserId: number): Promise<BranchRecord> {
  try {
    const saved = await db.transaction(async (tx) => {
      if (input.isHeadquarters) {
        await tx
          .update(branches)
          .set({ isHeadquarters: false, updatedAt: new Date() })
          .where(eq(branches.isHeadquarters, true));
      }
      const [inserted] = await tx
        .insert(branches)
        .values({
          ...input,
          code: input.code.trim().toUpperCase(),
          updatedAt: new Date(),
        })
        .returning();
      return inserted!;
    });

    await logAuditEvent(
      actorUserId,
      'create',
      'branch',
      String(saved.id),
      `Created branch ${saved.code} (${saved.nameEn || saved.nameAr})`,
    );

    return mapBranchRow(saved);
  } catch (error) {
    handleDbError('createBranch', error, 'A branch with this code already exists.');
  }
}

export async function updateBranch(
  branchId: number,
  input: Partial<BranchInput>,
  actorUserId: number,
): Promise<BranchRecord> {
  try {
    const saved = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(branches)
        .where(eq(branches.id, branchId))
        .limit(1);
      if (!existing) {
        throw new AppError('Branch not found.', 404);
      }

      if (input.isHeadquarters) {
        await tx
          .update(branches)
          .set({ isHeadquarters: false, updatedAt: new Date() })
          .where(ne(branches.id, branchId));
      }

      const [updated] = await tx
        .update(branches)
        .set({
          ...input,
          ...(input.code !== undefined ? { code: input.code.trim().toUpperCase() } : {}),
          updatedAt: new Date(),
        })
        .where(eq(branches.id, branchId))
        .returning();
      return updated!;
    });

    await logAuditEvent(
      actorUserId,
      'update',
      'branch',
      String(saved.id),
      `Updated branch ${saved.code}`,
    );

    return mapBranchRow(saved);
  } catch (error) {
    handleDbError('updateBranch', error, 'A branch with this code already exists.');
  }
}

export async function deleteBranch(branchId: number, actorUserId: number): Promise<void> {
  try {
    const [existing] = await db
      .select()
      .from(branches)
      .where(eq(branches.id, branchId))
      .limit(1);
    if (!existing) {
      throw new AppError('Branch not found.', 404);
    }

    const [assignedUsers] = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.branchId, branchId));
    if (Number(assignedUsers?.total ?? 0) > 0) {
      throw new AppError(
        'Cannot delete a branch that currently has assigned users. Reassign them first.',
        409,
      );
    }

    await db.delete(branches).where(eq(branches.id, branchId));
    await logAuditEvent(
      actorUserId,
      'delete',
      'branch',
      String(branchId),
      `Deleted branch ${existing.code}`,
    );
  } catch (error) {
    handleDbError('deleteBranch', error);
  }
}

export async function listRoles(): Promise<RoleRecord[]> {
  try {
    await ensureSystemRoles();
    const rows = await db
      .select({
        id: roles.id,
        code: roles.code,
        nameAr: roles.nameAr,
        nameEn: roles.nameEn,
        descriptionAr: roles.descriptionAr,
        descriptionEn: roles.descriptionEn,
        isSystem: roles.isSystem,
        permissions: roles.permissions,
        createdAt: roles.createdAt,
        updatedAt: roles.updatedAt,
        userCount: sql<number>`cast(count(${users.id}) as int)`,
      })
      .from(roles)
      .leftJoin(users, eq(users.roleId, roles.id))
      .groupBy(roles.id)
      .orderBy(desc(roles.isSystem), roles.id);

    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      nameAr: row.nameAr,
      nameEn: row.nameEn,
      descriptionAr: row.descriptionAr,
      descriptionEn: row.descriptionEn,
      isSystem: row.isSystem,
      permissions: row.permissions ?? {},
      userCount: Number(row.userCount ?? 0),
      createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
    }));
  } catch (error) {
    handleDbError('listRoles', error);
  }
}

export interface RoleInput {
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  permissions: PermissionMap;
}

export async function createRole(input: RoleInput, actorUserId: number): Promise<RoleRecord> {
  try {
    const cleanCode = input.code
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (!cleanCode) {
      throw new AppError('Role code must contain letters or numbers.', 400);
    }

    const [inserted] = await db
      .insert(roles)
      .values({
        code: cleanCode,
        nameAr: input.nameAr,
        nameEn: input.nameEn,
        descriptionAr: input.descriptionAr,
        descriptionEn: input.descriptionEn,
        isSystem: false,
        permissions: input.permissions,
        updatedAt: new Date(),
      })
      .returning();

    await logAuditEvent(
      actorUserId,
      'create',
      'role',
      String(inserted!.id),
      `Created role ${inserted!.code}`,
    );

    return {
      id: inserted!.id,
      code: inserted!.code,
      nameAr: inserted!.nameAr,
      nameEn: inserted!.nameEn,
      descriptionAr: inserted!.descriptionAr,
      descriptionEn: inserted!.descriptionEn,
      isSystem: inserted!.isSystem,
      permissions: inserted!.permissions ?? {},
      userCount: 0,
      createdAt: inserted!.createdAt ? inserted!.createdAt.toISOString() : null,
      updatedAt: inserted!.updatedAt ? inserted!.updatedAt.toISOString() : null,
    };
  } catch (error) {
    handleDbError('createRole', error, 'A role with this code already exists.');
  }
}

export async function updateRole(
  roleId: number,
  input: Partial<Omit<RoleInput, 'code'>>,
  actorUserId: number,
): Promise<RoleRecord> {
  try {
    const [existing] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!existing) {
      throw new AppError('Role not found.', 404);
    }

    const permissionsToSave =
      existing.code === 'super_admin' ? buildFullPermissions() : (input.permissions ?? existing.permissions);

    const [updated] = await db
      .update(roles)
      .set({
        ...(input.nameAr !== undefined ? { nameAr: input.nameAr } : {}),
        ...(input.nameEn !== undefined ? { nameEn: input.nameEn } : {}),
        ...(input.descriptionAr !== undefined ? { descriptionAr: input.descriptionAr } : {}),
        ...(input.descriptionEn !== undefined ? { descriptionEn: input.descriptionEn } : {}),
        permissions: permissionsToSave,
        updatedAt: new Date(),
      })
      .where(eq(roles.id, roleId))
      .returning();

    const [userCountRow] = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.roleId, roleId));

    await logAuditEvent(
      actorUserId,
      'update',
      'role',
      String(roleId),
      `Updated role ${existing.code}`,
    );

    return {
      id: updated!.id,
      code: updated!.code,
      nameAr: updated!.nameAr,
      nameEn: updated!.nameEn,
      descriptionAr: updated!.descriptionAr,
      descriptionEn: updated!.descriptionEn,
      isSystem: updated!.isSystem,
      permissions: updated!.permissions ?? {},
      userCount: Number(userCountRow?.total ?? 0),
      createdAt: updated!.createdAt ? updated!.createdAt.toISOString() : null,
      updatedAt: updated!.updatedAt ? updated!.updatedAt.toISOString() : null,
    };
  } catch (error) {
    handleDbError('updateRole', error);
  }
}

export async function deleteRole(roleId: number, actorUserId: number): Promise<void> {
  try {
    const [existing] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!existing) {
      throw new AppError('Role not found.', 404);
    }
    if (existing.isSystem) {
      throw new AppError('Built-in system roles cannot be deleted.', 400);
    }
    const [assignedUsers] = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.roleId, roleId));
    if (Number(assignedUsers?.total ?? 0) > 0) {
      throw new AppError('Cannot delete a role currently assigned to users.', 409);
    }

    await db.delete(roles).where(eq(roles.id, roleId));
    await logAuditEvent(
      actorUserId,
      'delete',
      'role',
      String(roleId),
      `Deleted role ${existing.code}`,
    );
  } catch (error) {
    handleDbError('deleteRole', error);
  }
}

export async function listUsers(): Promise<UserRecord[]> {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        jobTitle: users.jobTitle,
        status: users.status,
        roleId: users.roleId,
        roleCode: roles.code,
        roleNameAr: roles.nameAr,
        roleNameEn: roles.nameEn,
        branchId: users.branchId,
        branchCode: branches.code,
        branchNameAr: branches.nameAr,
        branchNameEn: branches.nameEn,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .leftJoin(branches, eq(users.branchId, branches.id))
      .orderBy(desc(users.createdAt));

    return rows.map((row) => ({
      id: row.id,
      uid: row.uid,
      email: row.email,
      fullName: row.fullName,
      jobTitle: row.jobTitle,
      status: (row.status === 'inactive' || row.status === 'pending' ? row.status : 'active') as UserStatus,
      roleId: row.roleId,
      roleCode: row.roleCode ?? null,
      roleNameAr: row.roleNameAr ?? null,
      roleNameEn: row.roleNameEn ?? null,
      branchId: row.branchId,
      branchCode: row.branchCode ?? null,
      branchNameAr: row.branchNameAr ?? null,
      branchNameEn: row.branchNameEn ?? null,
      lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
      createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    }));
  } catch (error) {
    handleDbError('listUsers', error);
  }
}

export interface UpdateUserInput {
  fullName?: string;
  jobTitle?: string;
  status?: UserStatus;
  roleId?: number | null;
  branchId?: number | null;
}

export async function updateUser(
  targetUserId: number,
  input: UpdateUserInput,
  actorUserId: number,
): Promise<UserRecord> {
  try {
    const [existing] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!existing) {
      throw new AppError('User not found.', 404);
    }

    const [superAdminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'super_admin'))
      .limit(1);

    if (
      superAdminRole &&
      existing.roleId === superAdminRole.id &&
      (input.roleId !== undefined && input.roleId !== superAdminRole.id ||
        input.status !== undefined && input.status !== 'active')
    ) {
      const [activeAdmins] = await db
        .select({ total: count() })
        .from(users)
        .where(
          sql`${users.roleId} = ${superAdminRole.id} AND ${users.status} = 'active'`,
        );
      if (Number(activeAdmins?.total ?? 0) <= 1) {
        throw new AppError(
          'At least one active Super Administrator account is required.',
          409,
        );
      }
    }

    await db
      .update(users)
      .set({
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.jobTitle !== undefined ? { jobTitle: input.jobTitle } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.roleId !== undefined ? { roleId: input.roleId } : {}),
        ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, targetUserId));

    await logAuditEvent(
      actorUserId,
      'update',
      'user',
      String(targetUserId),
      `Updated user ${existing.email}`,
    );

    const record = await getUserRecordById(targetUserId);
    if (!record) throw new AppError('User not found after update.', 404);
    return record;
  } catch (error) {
    handleDbError('updateUser', error);
  }
}

export async function listInvitations(): Promise<InvitationRecord[]> {
  try {
    const rows = await db
      .select({
        id: userInvitations.id,
        email: userInvitations.email,
        fullName: userInvitations.fullName,
        jobTitle: userInvitations.jobTitle,
        roleId: userInvitations.roleId,
        roleNameAr: roles.nameAr,
        roleNameEn: roles.nameEn,
        branchId: userInvitations.branchId,
        branchNameAr: branches.nameAr,
        branchNameEn: branches.nameEn,
        status: userInvitations.status,
        createdAt: userInvitations.createdAt,
      })
      .from(userInvitations)
      .leftJoin(roles, eq(userInvitations.roleId, roles.id))
      .leftJoin(branches, eq(userInvitations.branchId, branches.id))
      .orderBy(desc(userInvitations.createdAt));

    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      jobTitle: row.jobTitle,
      roleId: row.roleId,
      roleNameAr: row.roleNameAr ?? null,
      roleNameEn: row.roleNameEn ?? null,
      branchId: row.branchId,
      branchNameAr: row.branchNameAr ?? null,
      branchNameEn: row.branchNameEn ?? null,
      status: (row.status === 'accepted' || row.status === 'revoked' ? row.status : 'pending') as InvitationStatus,
      createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    }));
  } catch (error) {
    handleDbError('listInvitations', error);
  }
}

export interface CreateInvitationInput {
  email: string;
  fullName: string;
  jobTitle: string;
  roleId: number | null;
  branchId: number | null;
}

export async function createInvitation(
  input: CreateInvitationInput,
  actorUserId: number,
): Promise<InvitationRecord> {
  try {
    const normalizedEmail = input.email.trim().toLowerCase();
    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existingUser) {
      throw new AppError('A user account with this email already exists.', 409);
    }

    const [inserted] = await db
      .insert(userInvitations)
      .values({
        email: normalizedEmail,
        fullName: input.fullName.trim(),
        jobTitle: input.jobTitle.trim(),
        roleId: input.roleId,
        branchId: input.branchId,
        invitedBy: actorUserId,
        status: 'pending',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userInvitations.email,
        set: {
          fullName: input.fullName.trim(),
          jobTitle: input.jobTitle.trim(),
          roleId: input.roleId,
          branchId: input.branchId,
          invitedBy: actorUserId,
          status: 'pending',
          updatedAt: new Date(),
        },
      })
      .returning();

    await logAuditEvent(
      actorUserId,
      'create',
      'invitation',
      String(inserted!.id),
      `Pre-authorized user ${normalizedEmail}`,
    );

    const all = await listInvitations();
    return all.find((item) => item.id === inserted!.id)!;
  } catch (error) {
    handleDbError('createInvitation', error);
  }
}

export async function revokeInvitation(invitationId: number, actorUserId: number): Promise<void> {
  try {
    const [updated] = await db
      .update(userInvitations)
      .set({ status: 'revoked', updatedAt: new Date() })
      .where(eq(userInvitations.id, invitationId))
      .returning();
    if (!updated) {
      throw new AppError('Invitation not found.', 404);
    }
    await logAuditEvent(
      actorUserId,
      'revoke',
      'invitation',
      String(invitationId),
      `Revoked invitation for ${updated.email}`,
    );
  } catch (error) {
    handleDbError('revokeInvitation', error);
  }
}

// ---------- Vendors Master-Data Layer ----------

export function canAccessVendorType(
  session: CurrentSessionInfo,
  vendorType: VendorType,
  action: PermissionAction,
): boolean {
  if (session.user.status !== 'active') return false;
  if (session.isSuperAdmin) return true;
  if (vendorType === 'local') {
    return hasPermission(session, 'vendors', action);
  }
  return (
    hasPermission(session, 'external_suppliers', action) ||
    hasPermission(session, 'vendors', action)
  );
}

function assertBranchScopeForVendor(
  session: CurrentSessionInfo,
  targetBranchId: number | null,
): void {
  if (session.isSuperAdmin) return;
  if (session.user.branchId !== null) {
    if (targetBranchId !== session.user.branchId) {
      throw new AppError(
        'Branch permission denied: you can only manage vendors assigned to your branch.',
        403,
      );
    }
    return;
  }
  if (targetBranchId !== null) {
    throw new AppError(
      'Branch permission denied: your account is not assigned to that branch.',
      403,
    );
  }
}

export interface VendorInput {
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
}

export interface VendorListFilters {
  type?: VendorType | 'all';
  status?: 'active' | 'archived' | 'all';
  branchId?: number | null;
  currency?: string;
  search?: string;
}

async function getVendorRecordByIdRaw(vendorId: number): Promise<VendorRecord | null> {
  const rows = await db
    .select({
      id: vendors.id,
      code: vendors.code,
      name: vendors.name,
      vendorType: vendors.vendorType,
      branchId: vendors.branchId,
      branchCode: branches.code,
      branchNameAr: branches.nameAr,
      branchNameEn: branches.nameEn,
      country: vendors.country,
      currency: vendors.currency,
      paymentType: vendors.paymentType,
      paymentTermsDays: vendors.paymentTermsDays,
      contactPerson: vendors.contactPerson,
      phone: vendors.phone,
      email: vendors.email,
      address: vendors.address,
      taxNumber: vendors.taxNumber,
      bankName: vendors.bankName,
      bankAccountIban: vendors.bankAccountIban,
      swiftCode: vendors.swiftCode,
      isActive: vendors.isActive,
      archivedAt: vendors.archivedAt,
      createdAt: vendors.createdAt,
      updatedAt: vendors.updatedAt,
    })
    .from(vendors)
    .leftJoin(branches, eq(vendors.branchId, branches.id))
    .where(eq(vendors.id, vendorId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    code: row.code,
    name: row.name,
    vendorType: row.vendorType === 'external' ? 'external' : 'local',
    branchId: row.branchId,
    branchCode: row.branchCode ?? null,
    branchNameAr: row.branchNameAr ?? null,
    branchNameEn: row.branchNameEn ?? null,
    country: row.country,
    currency: row.currency,
    paymentType: row.paymentType === 'cad' ? 'cad' : 'credit',
    paymentTermsDays: Number(row.paymentTermsDays ?? 0),
    contactPerson: row.contactPerson,
    phone: row.phone,
    email: row.email,
    address: row.address,
    taxNumber: row.taxNumber,
    bankName: row.bankName,
    bankAccountIban: row.bankAccountIban,
    swiftCode: row.swiftCode,
    isActive: row.isActive,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

async function assertNoDuplicateVendor(
  input: { code: string; name: string; vendorType: VendorType; taxNumber: string },
  excludeId?: number,
): Promise<void> {
  const normalizedCode = input.code.trim().toUpperCase();
  const normalizedName = input.name.trim().toLowerCase();
  const normalizedTax = input.taxNumber.trim().toLowerCase();

  const codeRows = await db
    .select({ id: vendors.id })
    .from(vendors)
    .where(
      excludeId
        ? and(sql`upper(${vendors.code}) = ${normalizedCode}`, ne(vendors.id, excludeId))
        : sql`upper(${vendors.code}) = ${normalizedCode}`,
    )
    .limit(1);

  if (codeRows.length > 0) {
    throw new AppError('A vendor with this vendor code already exists.', 409);
  }

  const nameRows = await db
    .select({ id: vendors.id })
    .from(vendors)
    .where(
      excludeId
        ? and(
            sql`lower(trim(${vendors.name})) = ${normalizedName}`,
            eq(vendors.vendorType, input.vendorType),
            ne(vendors.id, excludeId),
          )
        : and(
            sql`lower(trim(${vendors.name})) = ${normalizedName}`,
            eq(vendors.vendorType, input.vendorType),
          ),
    )
    .limit(1);

  if (nameRows.length > 0) {
    throw new AppError('A vendor with this name and type already exists.', 409);
  }

  if (normalizedTax) {
    const taxRows = await db
      .select({ id: vendors.id })
      .from(vendors)
      .where(
        excludeId
          ? and(sql`lower(trim(${vendors.taxNumber})) = ${normalizedTax}`, ne(vendors.id, excludeId))
          : sql`lower(trim(${vendors.taxNumber})) = ${normalizedTax}`,
      )
      .limit(1);

    if (taxRows.length > 0) {
      throw new AppError('A vendor with this tax number already exists.', 409);
    }
  }
}

export async function listVendorsForSession(
  session: CurrentSessionInfo,
  filters: VendorListFilters = {},
): Promise<VendorRecord[]> {
  try {
    const canViewLocal = canAccessVendorType(session, 'local', 'view');
    const canViewExternal = canAccessVendorType(session, 'external', 'view');
    if (!canViewLocal && !canViewExternal) {
      throw new AppError('You do not have permission to view vendors.', 403);
    }

    const conditions = [];

    if (!session.isSuperAdmin) {
      if (session.user.branchId !== null) {
        conditions.push(eq(vendors.branchId, session.user.branchId));
      } else {
        conditions.push(isNull(vendors.branchId));
      }
    } else if (filters.branchId !== undefined && filters.branchId !== null) {
      conditions.push(eq(vendors.branchId, filters.branchId));
    }

    if (filters.type === 'local') {
      if (!canViewLocal) throw new AppError('You do not have permission to view local vendors.', 403);
      conditions.push(eq(vendors.vendorType, 'local'));
    } else if (filters.type === 'external') {
      if (!canViewExternal) {
        throw new AppError('You do not have permission to view external vendors.', 403);
      }
      conditions.push(eq(vendors.vendorType, 'external'));
    } else {
      if (canViewLocal && !canViewExternal) {
        conditions.push(eq(vendors.vendorType, 'local'));
      } else if (!canViewLocal && canViewExternal) {
        conditions.push(eq(vendors.vendorType, 'external'));
      }
    }

    if (filters.status === 'active') {
      conditions.push(eq(vendors.isActive, true));
    } else if (filters.status === 'archived') {
      conditions.push(eq(vendors.isActive, false));
    }

    if (filters.currency && filters.currency.trim()) {
      conditions.push(eq(vendors.currency, filters.currency.trim().toUpperCase()));
    }

    const query = db
      .select({
        id: vendors.id,
        code: vendors.code,
        name: vendors.name,
        vendorType: vendors.vendorType,
        branchId: vendors.branchId,
        branchCode: branches.code,
        branchNameAr: branches.nameAr,
        branchNameEn: branches.nameEn,
        country: vendors.country,
        currency: vendors.currency,
        paymentType: vendors.paymentType,
        paymentTermsDays: vendors.paymentTermsDays,
        contactPerson: vendors.contactPerson,
        phone: vendors.phone,
        email: vendors.email,
        address: vendors.address,
        taxNumber: vendors.taxNumber,
        bankName: vendors.bankName,
        bankAccountIban: vendors.bankAccountIban,
        swiftCode: vendors.swiftCode,
        isActive: vendors.isActive,
        archivedAt: vendors.archivedAt,
        createdAt: vendors.createdAt,
        updatedAt: vendors.updatedAt,
      })
      .from(vendors)
      .leftJoin(branches, eq(vendors.branchId, branches.id));

    const rows =
      conditions.length > 0
        ? await query.where(and(...conditions)).orderBy(desc(vendors.isActive), vendors.code)
        : await query.orderBy(desc(vendors.isActive), vendors.code);

    const mapped: VendorRecord[] = rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      vendorType: row.vendorType === 'external' ? 'external' : 'local',
      branchId: row.branchId,
      branchCode: row.branchCode ?? null,
      branchNameAr: row.branchNameAr ?? null,
      branchNameEn: row.branchNameEn ?? null,
      country: row.country,
      currency: row.currency,
      paymentType: row.paymentType === 'cad' ? 'cad' : 'credit',
      paymentTermsDays: Number(row.paymentTermsDays ?? 0),
      contactPerson: row.contactPerson,
      phone: row.phone,
      email: row.email,
      address: row.address,
      taxNumber: row.taxNumber,
      bankName: row.bankName,
      bankAccountIban: row.bankAccountIban,
      swiftCode: row.swiftCode,
      isActive: row.isActive,
      archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
      createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
    }));

    const search = (filters.search ?? '').trim().toLowerCase();
    if (!search) return mapped;
    return mapped.filter(
      (v) =>
        v.code.toLowerCase().includes(search) ||
        v.name.toLowerCase().includes(search) ||
        v.country.toLowerCase().includes(search) ||
        v.contactPerson.toLowerCase().includes(search) ||
        v.taxNumber.toLowerCase().includes(search) ||
        v.email.toLowerCase().includes(search),
    );
  } catch (error) {
    handleDbError('listVendorsForSession', error);
  }
}

export async function getVendorForSession(
  session: CurrentSessionInfo,
  vendorId: number,
): Promise<{ vendor: VendorRecord; audit: VendorAuditEntry[] }> {
  try {
    const vendor = await getVendorRecordByIdRaw(vendorId);
    if (!vendor) {
      throw new AppError('Vendor not found.', 404);
    }
    if (!canAccessVendorType(session, vendor.vendorType, 'view')) {
      throw new AppError('You do not have permission to view this vendor.', 403);
    }
    assertBranchScopeForVendor(session, vendor.branchId);

    const auditRows = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        summary: auditLogs.summary,
        actorName: users.fullName,
        actorEmail: users.email,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .where(and(eq(auditLogs.entityType, 'vendor'), eq(auditLogs.entityId, String(vendorId))))
      .orderBy(desc(auditLogs.createdAt))
      .limit(50);

    return {
      vendor,
      audit: auditRows.map((row) => ({
        id: row.id,
        action: row.action,
        summary: row.summary,
        actorName: row.actorName ?? '',
        actorEmail: row.actorEmail ?? '',
        createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      })),
    };
  } catch (error) {
    handleDbError('getVendorForSession', error);
  }
}

export async function createVendorForSession(
  session: CurrentSessionInfo,
  input: VendorInput,
): Promise<VendorRecord> {
  try {
    if (!canAccessVendorType(session, input.vendorType, 'create')) {
      throw new AppError('You do not have permission to create this type of vendor.', 403);
    }

    const effectiveBranchId =
      session.isSuperAdmin ? input.branchId : (session.user.branchId ?? null);

    assertBranchScopeForVendor(session, effectiveBranchId);

    if (effectiveBranchId !== null) {
      const [branchExists] = await db
        .select({ id: branches.id })
        .from(branches)
        .where(eq(branches.id, effectiveBranchId))
        .limit(1);
      if (!branchExists) {
        throw new AppError('Selected branch does not exist.', 400);
      }
    }

    await assertNoDuplicateVendor({
      code: input.code,
      name: input.name,
      vendorType: input.vendorType,
      taxNumber: input.taxNumber,
    });

    const normalizedTerms = input.paymentType === 'cad' ? 0 : Math.max(0, input.paymentTermsDays);

    const [inserted] = await db
      .insert(vendors)
      .values({
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        vendorType: input.vendorType,
        branchId: effectiveBranchId,
        country: input.country.trim(),
        currency: input.currency.trim().toUpperCase(),
        paymentType: input.paymentType,
        paymentTermsDays: normalizedTerms,
        contactPerson: input.contactPerson.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        address: input.address.trim(),
        taxNumber: input.taxNumber.trim(),
        bankName: input.bankName.trim(),
        bankAccountIban: input.bankAccountIban.trim().toUpperCase(),
        swiftCode: input.swiftCode.trim().toUpperCase(),
        isActive: true,
        createdBy: session.user.id,
        updatedBy: session.user.id,
        updatedAt: new Date(),
      })
      .returning();

    await logAuditEvent(
      session.user.id,
      'create',
      'vendor',
      String(inserted!.id),
      `Created ${inserted!.vendorType} vendor ${inserted!.code} — ${inserted!.name}`,
    );

    const record = await getVendorRecordByIdRaw(inserted!.id);
    if (!record) throw new AppError('Vendor not found after creation.', 500);
    return record;
  } catch (error) {
    handleDbError('createVendorForSession', error, 'A vendor with this code already exists.');
  }
}

export async function updateVendorForSession(
  session: CurrentSessionInfo,
  vendorId: number,
  input: VendorInput,
): Promise<VendorRecord> {
  try {
    const existing = await getVendorRecordByIdRaw(vendorId);
    if (!existing) {
      throw new AppError('Vendor not found.', 404);
    }

    if (
      !canAccessVendorType(session, existing.vendorType, 'edit') ||
      !canAccessVendorType(session, input.vendorType, 'edit')
    ) {
      throw new AppError('You do not have permission to edit this vendor.', 403);
    }

    assertBranchScopeForVendor(session, existing.branchId);
    assertBranchScopeForVendor(session, session.isSuperAdmin ? input.branchId : existing.branchId);

    const nextBranchId = session.isSuperAdmin ? input.branchId : existing.branchId;
    if (nextBranchId !== null) {
      const [branchExists] = await db
        .select({ id: branches.id })
        .from(branches)
        .where(eq(branches.id, nextBranchId))
        .limit(1);
      if (!branchExists) {
        throw new AppError('Selected branch does not exist.', 400);
      }
    }

    await assertNoDuplicateVendor(
      {
        code: input.code,
        name: input.name,
        vendorType: input.vendorType,
        taxNumber: input.taxNumber,
      },
      vendorId,
    );

    const normalizedTerms = input.paymentType === 'cad' ? 0 : Math.max(0, input.paymentTermsDays);

    await db
      .update(vendors)
      .set({
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        vendorType: input.vendorType,
        branchId: nextBranchId,
        country: input.country.trim(),
        currency: input.currency.trim().toUpperCase(),
        paymentType: input.paymentType,
        paymentTermsDays: normalizedTerms,
        contactPerson: input.contactPerson.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        address: input.address.trim(),
        taxNumber: input.taxNumber.trim(),
        bankName: input.bankName.trim(),
        bankAccountIban: input.bankAccountIban.trim().toUpperCase(),
        swiftCode: input.swiftCode.trim().toUpperCase(),
        updatedBy: session.user.id,
        updatedAt: new Date(),
      })
      .where(eq(vendors.id, vendorId));

    await logAuditEvent(
      session.user.id,
      'update',
      'vendor',
      String(vendorId),
      `Updated vendor ${input.code.trim().toUpperCase()} — ${input.name.trim()}`,
    );

    const record = await getVendorRecordByIdRaw(vendorId);
    if (!record) throw new AppError('Vendor not found after update.', 404);
    return record;
  } catch (error) {
    handleDbError('updateVendorForSession', error, 'A vendor with this code already exists.');
  }
}

export async function setVendorArchiveStateForSession(
  session: CurrentSessionInfo,
  vendorId: number,
  isActive: boolean,
): Promise<VendorRecord> {
  try {
    const existing = await getVendorRecordByIdRaw(vendorId);
    if (!existing) {
      throw new AppError('Vendor not found.', 404);
    }

    if (!canAccessVendorType(session, existing.vendorType, 'edit')) {
      throw new AppError('You do not have permission to archive or restore this vendor.', 403);
    }
    assertBranchScopeForVendor(session, existing.branchId);

    await db
      .update(vendors)
      .set({
        isActive,
        archivedAt: isActive ? null : new Date(),
        archivedBy: isActive ? null : session.user.id,
        updatedBy: session.user.id,
        updatedAt: new Date(),
      })
      .where(eq(vendors.id, vendorId));

    await logAuditEvent(
      session.user.id,
      isActive ? 'restore' : 'archive',
      'vendor',
      String(vendorId),
      `${isActive ? 'Restored' : 'Archived'} vendor ${existing.code} — ${existing.name}`,
    );

    const record = await getVendorRecordByIdRaw(vendorId);
    if (!record) throw new AppError('Vendor not found after update.', 404);
    return record;
  } catch (error) {
    handleDbError('setVendorArchiveStateForSession', error);
  }
}

// ---------- Vendor Transactions Register Layer (Draft Only) ----------

export interface VendorTransactionInput {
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
  idempotencyKey?: string | null;
}

export interface VendorTransactionListFilters {
  vendorId?: number | null;
  type?: VendorTransactionType | 'all';
  status?: 'draft' | 'all';
  branchId?: number | null;
  currency?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
}

const VALID_TX_TYPES = new Set<VendorTransactionType>([
  'opening_balance',
  'credit',
  'debit',
  'deposit',
]);

function normalizeTxType(raw: string): VendorTransactionType {
  if (raw === 'opening_balance' || raw === 'credit' || raw === 'debit' || raw === 'deposit') {
    return raw;
  }
  return 'credit';
}

function validateTransactionAmountsAndDates(input: {
  amount: string;
  transactionDate: string;
  dueDate: string;
  paymentTermsType: VendorPaymentType;
  paymentTermsDays: number;
  transactionType: VendorTransactionType;
}): { normalizedAmount: string; normalizedTermsDays: number } {
  if (!VALID_TX_TYPES.has(input.transactionType)) {
    throw new AppError('Invalid transaction type.', 400);
  }

  const normalizedAmount = normalizePositiveDecimal(input.amount);
  if (!normalizedAmount) {
    throw new AppError(
      'Amount must be a positive decimal number with up to 14 integer digits and 4 decimal places.',
      400,
    );
  }

  if (!isValidIsoDate(input.transactionDate)) {
    throw new AppError('Transaction date must be a valid YYYY-MM-DD date.', 400);
  }
  if (!isValidIsoDate(input.dueDate)) {
    throw new AppError('Due date must be a valid YYYY-MM-DD date.', 400);
  }
  if (input.dueDate < input.transactionDate) {
    throw new AppError('Due date cannot be earlier than the transaction date.', 400);
  }

  const normalizedTermsDays =
    input.paymentTermsType === 'cad' ? 0 : Math.min(365, Math.max(0, input.paymentTermsDays));

  return { normalizedAmount, normalizedTermsDays };
}

async function getVendorTransactionRecordByIdRaw(
  txId: number,
): Promise<VendorTransactionRecord | null> {
  const creator = alias(users, 'tx_creator');
  const updater = alias(users, 'tx_updater');

  const rows = await db
    .select({
      id: vendorTransactions.id,
      transactionNumber: vendorTransactions.transactionNumber,
      vendorId: vendorTransactions.vendorId,
      vendorCode: vendors.code,
      vendorName: vendors.name,
      vendorType: vendors.vendorType,
      branchId: vendorTransactions.branchId,
      branchCode: branches.code,
      branchNameAr: branches.nameAr,
      branchNameEn: branches.nameEn,
      transactionDate: vendorTransactions.transactionDate,
      description: vendorTransactions.description,
      referenceBl: vendorTransactions.referenceBl,
      amount: vendorTransactions.amount,
      currency: vendorTransactions.currency,
      transactionType: vendorTransactions.transactionType,
      paymentTermsType: vendorTransactions.paymentTermsType,
      paymentTermsDays: vendorTransactions.paymentTermsDays,
      dueDate: vendorTransactions.dueDate,
      status: vendorTransactions.status,
      createdByName: creator.fullName,
      updatedByName: updater.fullName,
      createdAt: vendorTransactions.createdAt,
      updatedAt: vendorTransactions.updatedAt,
    })
    .from(vendorTransactions)
    .innerJoin(vendors, eq(vendorTransactions.vendorId, vendors.id))
    .leftJoin(branches, eq(vendorTransactions.branchId, branches.id))
    .leftJoin(creator, eq(vendorTransactions.createdBy, creator.id))
    .leftJoin(updater, eq(vendorTransactions.updatedBy, updater.id))
    .where(eq(vendorTransactions.id, txId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    transactionNumber: row.transactionNumber,
    vendorId: row.vendorId,
    vendorCode: row.vendorCode,
    vendorName: row.vendorName,
    vendorType: row.vendorType === 'external' ? 'external' : 'local',
    branchId: row.branchId,
    branchCode: row.branchCode ?? null,
    branchNameAr: row.branchNameAr ?? null,
    branchNameEn: row.branchNameEn ?? null,
    transactionDate: row.transactionDate,
    description: row.description,
    referenceBl: row.referenceBl,
    amount: String(row.amount),
    currency: row.currency,
    transactionType: normalizeTxType(row.transactionType),
    paymentTermsType: row.paymentTermsType === 'cad' ? 'cad' : 'credit',
    paymentTermsDays: Number(row.paymentTermsDays ?? 0),
    dueDate: row.dueDate,
    status: 'draft',
    createdByName: row.createdByName ?? null,
    updatedByName: row.updatedByName ?? null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

async function assertNoDuplicateVendorTransaction(
  txClient: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0],
  input: {
    vendorId: number;
    transactionDate: string;
    transactionType: VendorTransactionType;
    normalizedAmount: string;
    currency: string;
    referenceBl: string;
    description: string;
    idempotencyKey?: string | null;
  },
  excludeId?: number,
): Promise<void> {
  if (input.idempotencyKey && !excludeId) {
    const existingKey = await txClient
      .select({ id: vendorTransactions.id })
      .from(vendorTransactions)
      .where(eq(vendorTransactions.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existingKey.length > 0) {
      throw new AppError(
        'This transaction submission has already been recorded. Please refresh the register.',
        409,
      );
    }
  }

  const normalizedRef = input.referenceBl.trim().toLowerCase();
  const normalizedDesc = input.description.trim().toLowerCase();
  const baseConds = [
    eq(vendorTransactions.vendorId, input.vendorId),
    eq(vendorTransactions.transactionDate, input.transactionDate),
    eq(vendorTransactions.transactionType, input.transactionType),
    eq(vendorTransactions.amount, input.normalizedAmount),
    eq(vendorTransactions.currency, input.currency.trim().toUpperCase()),
  ];

  if (normalizedRef) {
    baseConds.push(sql`lower(trim(${vendorTransactions.referenceBl})) = ${normalizedRef}`);
  } else {
    baseConds.push(sql`lower(trim(${vendorTransactions.referenceBl})) = ''`);
    baseConds.push(sql`lower(trim(${vendorTransactions.description})) = ${normalizedDesc}`);
  }

  if (excludeId) {
    baseConds.push(ne(vendorTransactions.id, excludeId));
  }

  const dupRows = await txClient
    .select({ transactionNumber: vendorTransactions.transactionNumber })
    .from(vendorTransactions)
    .where(and(...baseConds))
    .limit(1);

  if (dupRows.length > 0) {
    throw new AppError(
      `Duplicate transaction detected (matches ${dupRows[0]!.transactionNumber} with same vendor, date, type, amount, currency, and reference/description).`,
      409,
    );
  }
}

export async function listVendorTransactionsForSession(
  session: CurrentSessionInfo,
  filters: VendorTransactionListFilters = {},
): Promise<VendorTransactionRecord[]> {
  try {
    const canViewLocal = canAccessVendorType(session, 'local', 'view');
    const canViewExternal = canAccessVendorType(session, 'external', 'view');
    if (!canViewLocal && !canViewExternal) {
      throw new AppError('You do not have permission to view vendor transactions.', 403);
    }

    const conditions = [];

    if (!session.isSuperAdmin) {
      if (session.user.branchId !== null) {
        if (
          filters.branchId !== undefined &&
          filters.branchId !== null &&
          filters.branchId !== session.user.branchId
        ) {
          throw new AppError(
            'Branch permission denied: you can only view transactions assigned to your branch.',
            403,
          );
        }
        conditions.push(eq(vendorTransactions.branchId, session.user.branchId));
      } else {
        if (filters.branchId !== undefined && filters.branchId !== null) {
          throw new AppError(
            'Branch permission denied: your account is not assigned to that branch.',
            403,
          );
        }
        conditions.push(isNull(vendorTransactions.branchId));
      }
    } else if (filters.branchId !== undefined && filters.branchId !== null) {
      conditions.push(eq(vendorTransactions.branchId, filters.branchId));
    }

    if (canViewLocal && !canViewExternal) {
      conditions.push(eq(vendors.vendorType, 'local'));
    } else if (!canViewLocal && canViewExternal) {
      conditions.push(eq(vendors.vendorType, 'external'));
    }

    if (filters.vendorId !== undefined && filters.vendorId !== null) {
      conditions.push(eq(vendorTransactions.vendorId, filters.vendorId));
    }

    if (filters.type && filters.type !== 'all') {
      conditions.push(eq(vendorTransactions.transactionType, filters.type));
    }

    if (filters.status && filters.status !== 'all') {
      conditions.push(eq(vendorTransactions.status, filters.status));
    }

    if (filters.currency && filters.currency.trim()) {
      conditions.push(eq(vendorTransactions.currency, filters.currency.trim().toUpperCase()));
    }

    if (filters.dateFrom && isValidIsoDate(filters.dateFrom)) {
      conditions.push(gte(vendorTransactions.transactionDate, filters.dateFrom));
    }
    if (filters.dateTo && isValidIsoDate(filters.dateTo)) {
      conditions.push(lte(vendorTransactions.transactionDate, filters.dateTo));
    }

    const creator = alias(users, 'tx_creator');
    const updater = alias(users, 'tx_updater');

    const baseQuery = db
      .select({
        id: vendorTransactions.id,
        transactionNumber: vendorTransactions.transactionNumber,
        vendorId: vendorTransactions.vendorId,
        vendorCode: vendors.code,
        vendorName: vendors.name,
        vendorType: vendors.vendorType,
        branchId: vendorTransactions.branchId,
        branchCode: branches.code,
        branchNameAr: branches.nameAr,
        branchNameEn: branches.nameEn,
        transactionDate: vendorTransactions.transactionDate,
        description: vendorTransactions.description,
        referenceBl: vendorTransactions.referenceBl,
        amount: vendorTransactions.amount,
        currency: vendorTransactions.currency,
        transactionType: vendorTransactions.transactionType,
        paymentTermsType: vendorTransactions.paymentTermsType,
        paymentTermsDays: vendorTransactions.paymentTermsDays,
        dueDate: vendorTransactions.dueDate,
        status: vendorTransactions.status,
        createdByName: creator.fullName,
        updatedByName: updater.fullName,
        createdAt: vendorTransactions.createdAt,
        updatedAt: vendorTransactions.updatedAt,
      })
      .from(vendorTransactions)
      .innerJoin(vendors, eq(vendorTransactions.vendorId, vendors.id))
      .leftJoin(branches, eq(vendorTransactions.branchId, branches.id))
      .leftJoin(creator, eq(vendorTransactions.createdBy, creator.id))
      .leftJoin(updater, eq(vendorTransactions.updatedBy, updater.id));

    const rows =
      conditions.length > 0
        ? await baseQuery
            .where(and(...conditions))
            .orderBy(desc(vendorTransactions.transactionDate), desc(vendorTransactions.id))
        : await baseQuery.orderBy(
            desc(vendorTransactions.transactionDate),
            desc(vendorTransactions.id),
          );

    const mapped: VendorTransactionRecord[] = rows.map((row) => ({
      id: row.id,
      transactionNumber: row.transactionNumber,
      vendorId: row.vendorId,
      vendorCode: row.vendorCode,
      vendorName: row.vendorName,
      vendorType: row.vendorType === 'external' ? 'external' : 'local',
      branchId: row.branchId,
      branchCode: row.branchCode ?? null,
      branchNameAr: row.branchNameAr ?? null,
      branchNameEn: row.branchNameEn ?? null,
      transactionDate: row.transactionDate,
      description: row.description,
      referenceBl: row.referenceBl,
      amount: String(row.amount),
      currency: row.currency,
      transactionType: normalizeTxType(row.transactionType),
      paymentTermsType: row.paymentTermsType === 'cad' ? 'cad' : 'credit',
      paymentTermsDays: Number(row.paymentTermsDays ?? 0),
      dueDate: row.dueDate,
      status: 'draft',
      createdByName: row.createdByName ?? null,
      updatedByName: row.updatedByName ?? null,
      createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
    }));

    const search = (filters.search ?? '').trim().toLowerCase();
    if (!search) return mapped;

    return mapped.filter(
      (tx) =>
        tx.transactionNumber.toLowerCase().includes(search) ||
        tx.referenceBl.toLowerCase().includes(search) ||
        tx.description.toLowerCase().includes(search) ||
        tx.vendorCode.toLowerCase().includes(search) ||
        tx.vendorName.toLowerCase().includes(search),
    );
  } catch (error) {
    handleDbError('listVendorTransactionsForSession', error);
  }
}

export async function getVendorTransactionForSession(
  session: CurrentSessionInfo,
  txId: number,
): Promise<{ transaction: VendorTransactionRecord; audit: VendorTransactionAuditEntry[] }> {
  try {
    const transaction = await getVendorTransactionRecordByIdRaw(txId);
    if (!transaction) {
      throw new AppError('Vendor transaction not found.', 404);
    }
    if (!canAccessVendorType(session, transaction.vendorType, 'view')) {
      throw new AppError('You do not have permission to view this vendor transaction.', 403);
    }
    assertBranchScopeForVendor(session, transaction.branchId);

    const auditRows = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        summary: auditLogs.summary,
        actorName: users.fullName,
        actorEmail: users.email,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .where(
        and(eq(auditLogs.entityType, 'vendor_transaction'), eq(auditLogs.entityId, String(txId))),
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(50);

    return {
      transaction,
      audit: auditRows.map((row) => ({
        id: row.id,
        action: row.action,
        summary: row.summary,
        actorName: row.actorName ?? '',
        actorEmail: row.actorEmail ?? '',
        createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      })),
    };
  } catch (error) {
    handleDbError('getVendorTransactionForSession', error);
  }
}

export async function createVendorTransactionForSession(
  session: CurrentSessionInfo,
  input: VendorTransactionInput,
): Promise<VendorTransactionRecord> {
  try {
    const { normalizedAmount, normalizedTermsDays } = validateTransactionAmountsAndDates({
      amount: input.amount,
      transactionDate: input.transactionDate,
      dueDate: input.dueDate,
      paymentTermsType: input.paymentTermsType,
      paymentTermsDays: input.paymentTermsDays,
      transactionType: input.transactionType,
    });

    const vendor = await getVendorRecordByIdRaw(input.vendorId);
    if (!vendor) {
      throw new AppError('Selected vendor does not exist.', 404);
    }
    if (!vendor.isActive) {
      throw new AppError('Cannot record a new transaction for an archived vendor.', 400);
    }
    if (!canAccessVendorType(session, vendor.vendorType, 'create')) {
      throw new AppError('You do not have permission to create transactions for this vendor.', 403);
    }

    assertBranchScopeForVendor(session, vendor.branchId);
    if (!session.isSuperAdmin && input.branchId !== null && input.branchId !== session.user.branchId) {
      throw new AppError(
        'Branch permission denied: you cannot record transactions for another branch.',
        403,
      );
    }

    const effectiveBranchId = session.isSuperAdmin
      ? (input.branchId ?? vendor.branchId)
      : (session.user.branchId ?? null);

    if (effectiveBranchId !== null) {
      const [branchRow] = await db
        .select({ id: branches.id })
        .from(branches)
        .where(eq(branches.id, effectiveBranchId))
        .limit(1);
      if (!branchRow) {
        throw new AppError('Selected branch does not exist.', 400);
      }
    }

    const cleanCurrency = input.currency.trim().toUpperCase();
    const cleanRef = input.referenceBl.trim();
    const cleanDesc = input.description.trim();
    const cleanIdempotencyKey =
      input.idempotencyKey && input.idempotencyKey.trim()
        ? input.idempotencyKey.trim()
        : null;

    const insertedId = await db.transaction(async (tx) => {
      await assertNoDuplicateVendorTransaction(tx, {
        vendorId: input.vendorId,
        transactionDate: input.transactionDate,
        transactionType: input.transactionType,
        normalizedAmount,
        currency: cleanCurrency,
        referenceBl: cleanRef,
        description: cleanDesc,
        idempotencyKey: cleanIdempotencyKey,
      });

      const year = input.transactionDate.slice(0, 4);
      const tempNumber = `VTX-TMP-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

      const [inserted] = await tx
        .insert(vendorTransactions)
        .values({
          transactionNumber: tempNumber,
          vendorId: input.vendorId,
          branchId: effectiveBranchId,
          transactionDate: input.transactionDate,
          description: cleanDesc,
          referenceBl: cleanRef,
          amount: normalizedAmount,
          currency: cleanCurrency,
          transactionType: input.transactionType,
          paymentTermsType: input.paymentTermsType,
          paymentTermsDays: normalizedTermsDays,
          dueDate: input.dueDate,
          status: 'draft',
          idempotencyKey: cleanIdempotencyKey,
          createdBy: session.user.id,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .returning({ id: vendorTransactions.id });

      const finalNumber = `VTX-${year}-${String(inserted!.id).padStart(5, '0')}`;
      await tx
        .update(vendorTransactions)
        .set({ transactionNumber: finalNumber })
        .where(eq(vendorTransactions.id, inserted!.id));

      return { id: inserted!.id, number: finalNumber };
    });

    await logAuditEvent(
      session.user.id,
      'create',
      'vendor_transaction',
      String(insertedId.id),
      `Created draft ${input.transactionType} ${insertedId.number} for vendor ${vendor.code} (${normalizedAmount} ${cleanCurrency}${cleanRef ? `, Ref: ${cleanRef}` : ''})`,
    );

    const record = await getVendorTransactionRecordByIdRaw(insertedId.id);
    if (!record) throw new AppError('Vendor transaction not found after creation.', 500);
    return record;
  } catch (error) {
    handleDbError(
      'createVendorTransactionForSession',
      error,
      'A matching transaction or submission already exists.',
    );
  }
}

export async function updateVendorTransactionForSession(
  session: CurrentSessionInfo,
  txId: number,
  input: Omit<VendorTransactionInput, 'idempotencyKey'>,
): Promise<VendorTransactionRecord> {
  try {
    const existing = await getVendorTransactionRecordByIdRaw(txId);
    if (!existing) {
      throw new AppError('Vendor transaction not found.', 404);
    }

    // Strict accounting lock: only Draft transactions may be edited.
    if (existing.status !== 'draft') {
      throw new AppError('Only Draft transactions can be edited.', 409);
    }

    const { normalizedAmount, normalizedTermsDays } = validateTransactionAmountsAndDates({
      amount: input.amount,
      transactionDate: input.transactionDate,
      dueDate: input.dueDate,
      paymentTermsType: input.paymentTermsType,
      paymentTermsDays: input.paymentTermsDays,
      transactionType: input.transactionType,
    });

    const targetVendor = await getVendorRecordByIdRaw(input.vendorId);
    if (!targetVendor) {
      throw new AppError('Selected vendor does not exist.', 404);
    }
    if (targetVendor.id !== existing.vendorId && !targetVendor.isActive) {
      throw new AppError('Cannot reassign a transaction to an archived vendor.', 400);
    }

    if (
      !canAccessVendorType(session, existing.vendorType, 'edit') ||
      !canAccessVendorType(session, targetVendor.vendorType, 'edit')
    ) {
      throw new AppError('You do not have permission to edit this vendor transaction.', 403);
    }

    assertBranchScopeForVendor(session, existing.branchId);
    assertBranchScopeForVendor(session, targetVendor.branchId);
    if (!session.isSuperAdmin && input.branchId !== null && input.branchId !== session.user.branchId) {
      throw new AppError(
        'Branch permission denied: you cannot move transactions to another branch.',
        403,
      );
    }

    const nextBranchId = session.isSuperAdmin
      ? (input.branchId ?? targetVendor.branchId)
      : existing.branchId;

    if (nextBranchId !== null) {
      const [branchRow] = await db
        .select({ id: branches.id })
        .from(branches)
        .where(eq(branches.id, nextBranchId))
        .limit(1);
      if (!branchRow) {
        throw new AppError('Selected branch does not exist.', 400);
      }
    }

    const cleanCurrency = input.currency.trim().toUpperCase();
    const cleanRef = input.referenceBl.trim();
    const cleanDesc = input.description.trim();

    await db.transaction(async (tx) => {
      await assertNoDuplicateVendorTransaction(
        tx,
        {
          vendorId: input.vendorId,
          transactionDate: input.transactionDate,
          transactionType: input.transactionType,
          normalizedAmount,
          currency: cleanCurrency,
          referenceBl: cleanRef,
          description: cleanDesc,
        },
        txId,
      );

      await tx
        .update(vendorTransactions)
        .set({
          vendorId: input.vendorId,
          branchId: nextBranchId,
          transactionDate: input.transactionDate,
          description: cleanDesc,
          referenceBl: cleanRef,
          amount: normalizedAmount,
          currency: cleanCurrency,
          transactionType: input.transactionType,
          paymentTermsType: input.paymentTermsType,
          paymentTermsDays: normalizedTermsDays,
          dueDate: input.dueDate,
          status: 'draft',
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .where(and(eq(vendorTransactions.id, txId), eq(vendorTransactions.status, 'draft')));
    });

    const changes: string[] = [];
    if (existing.vendorId !== input.vendorId) changes.push('vendor');
    if (existing.branchId !== nextBranchId) changes.push('branch');
    if (existing.transactionType !== input.transactionType) changes.push('type');
    if (existing.amount !== normalizedAmount || existing.currency !== cleanCurrency) {
      changes.push(`amount (${existing.amount} ${existing.currency} -> ${normalizedAmount} ${cleanCurrency})`);
    }
    if (existing.transactionDate !== input.transactionDate) changes.push('date');
    if (existing.dueDate !== input.dueDate) changes.push('due_date');
    if (existing.referenceBl !== cleanRef) changes.push('reference');
    if (existing.description !== cleanDesc) changes.push('description');
    if (
      existing.paymentTermsType !== input.paymentTermsType ||
      existing.paymentTermsDays !== normalizedTermsDays
    ) {
      changes.push('payment_terms');
    }

    await logAuditEvent(
      session.user.id,
      'update',
      'vendor_transaction',
      String(txId),
      `Updated draft ${existing.transactionNumber}${changes.length ? `: ${changes.join(', ')}` : ''}`,
    );

    const record = await getVendorTransactionRecordByIdRaw(txId);
    if (!record) throw new AppError('Vendor transaction not found after update.', 404);
    return record;
  } catch (error) {
    handleDbError('updateVendorTransactionForSession', error);
  }
}
