/**
 * Role-Based Access Control (RBAC) permission helpers.
 *
 * Role hierarchy:
 *   admin        → Super Admin  — all branches, all system config, full financials
 *   branch_admin → Branch Admin — own branch only, full ops + financials, no system config
 *   technician   → Lab Staff    — own branch, patients + results only
 *   receptionist → Receptionist — own branch, patients + billing/payments
 *   viewer       → Viewer       — own branch, read-only
 *
 * ┌──────────────────────┬───────┬──────────────┬────────────┬─────────────┬────────┐
 * │ Feature              │ admin │ branch_admin │ technician │ receptionist│ viewer │
 * ├──────────────────────┼───────┼──────────────┼────────────┼─────────────┼────────┤
 * │ Dashboard            │   ✅  │      ✅      │     ✅     │      ❌     │   ❌   │
 * │ Patients             │   ✅  │      ✅      │     ✅     │      ✅     │   ✅   │
 * │ Order Tests          │   ✅  │      ✅      │     ✅     │      ❌     │   ❌   │
 * │ Results              │   ✅  │      ✅      │     ✅     │      ❌     │   ❌   │
 * │ Reports              │   ✅  │      ✅      │     ✅     │      ❌     │   ❌   │
 * │ Analytics            │   ✅  │      ✅      │     ✅     │      ❌     │   ❌   │
 * │ Billing              │   ✅  │      ✅      │     ❌     │      ✅     │   ❌   │
 * │ Payments             │   ✅  │      ✅      │     ❌     │      ✅     │   ❌   │
 * │ Expenses             │   ✅  │      ✅      │     ❌     │      ❌     │   ❌   │
 * │ Financials (view)    │   ✅  │      ✅      │     ❌     │      ❌     │   ❌   │
 * │ Monthly Financial    │   ✅  │      ✅      │     ❌     │      ❌     │   ❌   │
 * │ Drug Dispensing      │   ✅  │      ✅      │     ❌     │      ✅     │   ❌   │
 * │ Bulk Reports         │   ✅  │      ❌      │     ❌     │      ❌     │   ❌   │
 * │ Notification Settings│   ✅  │      ❌      │     ❌     │      ❌     │   ❌   │
 * │ Test Catalog         │   ✅  │      ❌      │     ❌     │      ❌     │   ❌   │
 * │ Branch Management    │   ✅  │      ❌      │     ❌     │      ❌     │   ❌   │
 * │ User Management      │   ✅  │      ❌      │     ❌     │      ❌     │   ❌   │
 * │ Backup / System      │   ✅  │      ❌      │     ❌     │      ❌     │   ❌   │
 * │ Settings             │   ✅  │      ✅      │     ✅     │      ✅     │   ✅   │
 * └──────────────────────┴───────┴──────────────┴────────────┴─────────────┴────────┘
 *
 * All helpers accept `UserRole | null | undefined` — safe before profile loads.
 */

import type { UserRole } from '@/types/types';

type MaybeRole = UserRole | null | undefined;

// ── Core role checks ─────────────────────────────────────────────────────────

/** Super Admin only — system-level config, all branches, user management. */
export function isAdmin(role: MaybeRole): boolean {
  return role === 'admin';
}

/** Super Admin or Branch Admin. */
export function isAdminOrBranchAdmin(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin';
}

/** Admin or Technician. */
export function isAdminOrTechnician(role: MaybeRole): boolean {
  return role === 'admin' || role === 'technician';
}

/** Admin or Receptionist. */
export function isAdminOrReceptionist(role: MaybeRole): boolean {
  return role === 'admin' || role === 'receptionist';
}

// ── Feature permission helpers ────────────────────────────────────────────────

/** Dashboard — Admin, Branch Admin, Technician (receptionist/viewer start on Patients). */
export function canViewDashboard(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'technician';
}

/** Patient registration and list — all roles except viewer (viewer: read-only, but can view). */
export function canRegisterPatients(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'technician' || role === 'receptionist' || role === 'viewer';
}

/** Order Tests — Admin, Branch Admin, Technician. */
export function canAccessOrders(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'technician';
}

/** Results entry/view — Admin, Branch Admin, Technician. */
export function canAccessResults(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'technician';
}

/** Patient reports — Admin, Branch Admin, Technician. */
export function canViewReports(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'technician';
}

/** Analytics / register module — Admin, Branch Admin, Technician. */
export function canViewAnalytics(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'technician';
}

/** Billing module — Admin, Branch Admin, Receptionist. */
export function canAccessBilling(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'receptionist';
}

/** Payments module — Admin, Branch Admin, Receptionist, Technician. */
export function canAccessPayments(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'receptionist' || role === 'technician';
}

/** Treatment payment form — Admin, Branch Admin, Receptionist, Technician. */
export function canCreateTreatmentPayment(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'receptionist' || role === 'technician';
}

/** Manage (edit/delete) treatment payments — Admin, Branch Admin only. */
export function canManageTreatmentPayments(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin';
}

/** View Debtors tab — Admin, Branch Admin, Technician (read-only for technician). */
export function canViewDebtors(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'technician';
}

/** Receive (record) a debt payment — Admin, Branch Admin, Technician. */
export function canReceiveDebtPayment(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'technician';
}

/** Drug Sales dispensing — Admin, Branch Admin, Technician. */
export function canAccessDrugSales(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'technician';
}

/** Payments menu: visible to anyone who can access Payments OR Drug Sales. */
export function canAccessPaymentsMenu(role: MaybeRole): boolean {
  return canAccessPayments(role) || canAccessDrugSales(role);
}

/** Expenses — Admin and Branch Admin (branch-level expense tracking). */
export function canAccessExpenses(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin';
}

/** Financial summaries (revenue, profit) — Admin and Branch Admin. */
export function canViewFinancials(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin';
}

/** Patient financial reports — Admin, Branch Admin, Receptionist. */
export function canViewPatientFinancials(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'receptionist';
}

/** Financial export — Admin and Branch Admin. */
export function canExportFinancials(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin';
}

/** Inventory management — add/edit/delete items, stock operations (Admin and Branch Admin). */
export function canManageInventory(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin';
}

/** Inventory stock operations (add/receive/use stock) — Admin, Branch Admin, Technician. */
export function canDoStockOperations(role: MaybeRole): boolean {
  return role === 'admin' || role === 'branch_admin' || role === 'technician';
}

/** Inventory edit prices/discounts — Admin only. */
export function canEditInventoryPrices(role: MaybeRole): boolean {
  return role === 'admin';
}

/** Inventory delete items/transactions — Admin only. */
export function canDeleteInventory(role: MaybeRole): boolean {
  return role === 'admin';
}

/** Inventory view and print reports — all authenticated roles. */
export function canViewInventory(_role: MaybeRole): boolean {
  return true;
}

/** Settings page — available to all authenticated roles. */
export function canAccessSettings(_role: MaybeRole): boolean {
  return true;
}

/**
 * System configuration — Super Admin only.
 * Controls: Lab config, Backup, Test Catalog, User Management, Protection Mode toggle.
 */
export function canModifySystemConfig(role: MaybeRole): boolean {
  return role === 'admin';
}

/** System Integrity page — Super Admin only. */
export function canAccessSystemIntegrity(role: MaybeRole): boolean {
  return role === 'admin';
}

// ── Default home page per role ────────────────────────────────────────────────

/** Returns the best home path for a given role after login. */
export function defaultHomePath(role: MaybeRole): string {
  if (role === 'receptionist') return '/patients';
  return '/';
}

// ── Display helpers ───────────────────────────────────────────────────────────

/** Human-readable label for each role. */
export const ROLE_LABELS: Record<UserRole, string> = {
  admin:        'Super Admin',
  branch_admin: 'Branch Admin',
  technician:   'Lab Staff',
  receptionist: 'Receptionist',
  viewer:       'Viewer',
};

/** Short description of each role's access scope. */
export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin:        'Full access — all branches, all modules, system config and user management.',
  branch_admin: 'Branch-level access — full operations and financial reports for assigned branch only.',
  technician:   'Lab access — patient registration, test orders, results and reports for assigned branch.',
  receptionist: 'Front-desk access — patient registration, billing and payments for assigned branch.',
  viewer:       'Read-only access — view patient records for assigned branch only.',
};

/** Colour classes for role badge rendering (Tailwind semantic tokens). */
export const ROLE_BADGE_CLASSES: Record<UserRole, string> = {
  admin:        'bg-primary/10 text-primary border border-primary/20',
  branch_admin: 'bg-violet-500/10 text-violet-700 dark:text-violet-400 border border-violet-500/20',
  technician:   'bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-500/20',
  receptionist: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20',
  viewer:       'bg-muted text-muted-foreground border border-border',
};

/** Icon name hint for each role (for UI display). */
export const ROLE_ICONS: Record<UserRole, string> = {
  admin:        'ShieldCheck',
  branch_admin: 'Building2',
  technician:   'FlaskConical',
  receptionist: 'ClipboardList',
  viewer:       'Eye',
};
