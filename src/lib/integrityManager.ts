/**
 * System Integrity Manager
 *
 * Provides three capabilities:
 *   1. Restore Points — encrypted AES-256 snapshots auto-created before
 *      destructive operations; stored in localStorage (max 5, LRU eviction).
 *   2. Integrity Check — verifies all seven core tables are reachable and
 *      returns per-module health status.
 *   3. Module Lock Map — declarative list of which modules are protected by
 *      which permission tier (Admin / Admin+Tech / All).
 */

import { supabase } from '@/db/supabase';

// ── Crypto constants (shared with BackupPage / SettingsPage) ────────────
const BACKUP_PASSPHRASE = 'ILAKIZA-HEALTH-LAB-SECURE-BACKUP-KEY-v1';
const ILZ_MAGIC         = new Uint8Array([0x49, 0x4c, 0x4b, 0x5a]);
const RESTORE_POINTS_KEY = 'ilakiza_restore_points';
const MAX_RESTORE_POINTS = 5;

// ── Types ───────────────────────────────────────────────────────────────

export interface RestorePoint {
  id: string;
  name: string;
  trigger: string;           // e.g. 'pre-restore', 'pre-update', 'manual'
  created_at: string;        // ISO string
  size_bytes: number;
  row_count: number;
  encrypted: true;
  /** base64-encoded .ilz payload — set to null after serialisation */
  payload: string | null;
}

export interface RestorePointMeta extends Omit<RestorePoint, 'payload'> {
  payload: null;             // metadata-only view (no payload)
}

export type IntegrityStatus = 'ok' | 'warn' | 'error' | 'checking';

export interface ModuleHealth {
  module: string;
  table: string;
  status: IntegrityStatus;
  rowCount: number | null;
  latencyMs: number | null;
  message: string;
}

export interface IntegrityReport {
  checkedAt: string;
  overall: IntegrityStatus;
  modules: ModuleHealth[];
  durationMs: number;
}

export interface LockedModule {
  module: string;
  path: string;
  accessTier: 'admin' | 'admin+technician' | 'all';
  protected: boolean;
  description: string;
}

// ── Crypto helpers ──────────────────────────────────────────────────────

async function deriveKey(salt: Uint8Array): Promise<CryptoKey> {
  const raw = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(BACKUP_PASSPHRASE) as unknown as ArrayBuffer,
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as unknown as ArrayBuffer, iterations: 100_000, hash: 'SHA-256' },
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function encryptBytes(plainBytes: Uint8Array): Promise<Uint8Array> {
  const salt   = crypto.getRandomValues(new Uint8Array(16));
  const iv     = crypto.getRandomValues(new Uint8Array(12));
  const key    = await deriveKey(salt);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as unknown as ArrayBuffer },
      key,
      plainBytes.buffer as ArrayBuffer,
    ),
  );
  const out = new Uint8Array(4 + 16 + 12 + cipher.byteLength);
  out.set(ILZ_MAGIC, 0); out.set(salt, 4); out.set(iv, 20); out.set(cipher, 32);
  return out;
}

async function decryptBytes(data: Uint8Array): Promise<Uint8Array> {
  for (let i = 0; i < 4; i++) {
    if (data[i] !== ILZ_MAGIC[i]) throw new Error('Not a valid ILAKIZA encrypted backup (.ilz)');
  }
  const salt   = data.slice(4,  20);
  const iv     = data.slice(20, 32);
  const cipher = data.slice(32);
  const key    = await deriveKey(salt);
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as ArrayBuffer },
      key,
      cipher.buffer as ArrayBuffer,
    ),
  );
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk)
    s += String.fromCharCode(...bytes.slice(i, i + chunk));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ── localStorage helpers ────────────────────────────────────────────────

function loadAllPoints(): RestorePoint[] {
  try {
    return JSON.parse(localStorage.getItem(RESTORE_POINTS_KEY) ?? '[]') as RestorePoint[];
  } catch {
    return [];
  }
}

function saveAllPoints(points: RestorePoint[]) {
  localStorage.setItem(RESTORE_POINTS_KEY, JSON.stringify(points));
}

// ── Data fetchers ────────────────────────────────────────────────────────

async function fetchAllData(): Promise<{ tables: Record<string, unknown[]>; rowCount: number }> {
  const [patients, orders, bills, payments, expenses, testTypes, profiles] = await Promise.all([
    supabase.from('patients').select('*').order('created_at', { ascending: false }),
    supabase.from('test_orders').select('*').order('ordered_at', { ascending: false }),
    supabase.from('bills').select('*').order('created_at', { ascending: false }),
    supabase.from('other_payments').select('*').order('payment_date', { ascending: false }),
    supabase.from('expenses').select('*').order('expense_date', { ascending: false }),
    supabase.from('test_types').select('*').order('created_at', { ascending: false }),
    supabase.from('profiles').select('username, full_name, role, email, created_at').order('created_at', { ascending: false }),
  ]);

  const tables: Record<string, unknown[]> = {
    patients:      Array.isArray(patients.data)  ? patients.data  : [],
    test_orders:   Array.isArray(orders.data)    ? orders.data    : [],
    bills:         Array.isArray(bills.data)     ? bills.data     : [],
    other_payments: Array.isArray(payments.data) ? payments.data  : [],
    expenses:      Array.isArray(expenses.data)  ? expenses.data  : [],
    test_types:    Array.isArray(testTypes.data) ? testTypes.data : [],
    profiles:      Array.isArray(profiles.data)  ? profiles.data  : [],
  };

  const rowCount = Object.values(tables).reduce((s, a) => s + a.length, 0);
  return { tables, rowCount };
}

// ── Restore Point API ────────────────────────────────────────────────────

/**
 * Creates an encrypted restore point and stores it in localStorage.
 * Oldest points are evicted when the limit is exceeded.
 * Returns the new RestorePoint (without payload for memory safety).
 */
export async function createRestorePoint(trigger: string): Promise<RestorePoint> {
  const { tables, rowCount } = await fetchAllData();

  const wrapper = {
    app: 'ILAKIZA HEALTH DIAGNOSTIC LABORATORY',
    version: '3.0',
    exported_at: new Date().toISOString(),
    trigger,
    tables,
  };

  const plainBytes = new TextEncoder().encode(JSON.stringify(wrapper));
  const encBytes   = await encryptBytes(plainBytes);
  const payload    = toBase64(encBytes);
  const dateStr    = new Date().toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });

  const point: RestorePoint = {
    id:          crypto.randomUUID(),
    name:        `Restore Point — ${dateStr}`,
    trigger,
    created_at:  new Date().toISOString(),
    size_bytes:  encBytes.byteLength,
    row_count:   rowCount,
    encrypted:   true,
    payload,
  };

  const existing = loadAllPoints();
  // LRU eviction — keep newest MAX_RESTORE_POINTS
  const updated = [point, ...existing].slice(0, MAX_RESTORE_POINTS);
  saveAllPoints(updated);

  // Return without payload (caller doesn't need it)
  return { ...point, payload: null };
}

/** Returns metadata list (no payloads). */
export function listRestorePoints(): RestorePointMeta[] {
  return loadAllPoints().map(p => ({ ...p, payload: null }));
}

/** Deletes a restore point by id. */
export function deleteRestorePoint(id: string): void {
  const updated = loadAllPoints().filter(p => p.id !== id);
  saveAllPoints(updated);
}

/**
 * Restores data from a stored restore point.
 * Returns per-table insert counts.
 */
export async function restoreFromPoint(
  id: string,
): Promise<{ table: string; inserted: number; errors: string[] }[]> {
  const points = loadAllPoints();
  const point  = points.find(p => p.id === id);
  if (!point || !point.payload) throw new Error('Restore point not found or payload missing');

  const encBytes  = fromBase64(point.payload);
  const plainBytes = await decryptBytes(encBytes);
  const parsed    = JSON.parse(new TextDecoder().decode(plainBytes));
  const tables    = parsed.tables ?? parsed;

  const out: { table: string; inserted: number; errors: string[] }[] = [];

  // Patients
  if (Array.isArray(tables.patients) && tables.patients.length > 0) {
    const mapped = (tables.patients as Record<string, unknown>[]).map(r => ({
      patient_id: r.patient_id ?? `IMP-${Date.now()}`,
      full_name:  r.full_name  ?? 'Unknown',
      gender:     r.gender     ?? null,
      age_value:  r.age_value  != null ? Number(r.age_value) : null,
      age_unit:   r.age_unit   ?? 'Years',
      phone:      r.phone      ?? null,
      address:    r.address    ?? null,
    }));
    const { error } = await supabase.from('patients')
      .upsert(mapped, { onConflict: 'patient_id', ignoreDuplicates: true });
    out.push({ table: 'Patients', inserted: error ? 0 : mapped.length, errors: error ? [error.message] : [] });
  }

  // Expenses
  if (Array.isArray(tables.expenses) && tables.expenses.length > 0) {
    const mapped = (tables.expenses as Record<string, unknown>[]).map(r => ({
      category:     r.category    ?? 'Other',
      description:  r.description ?? '',
      amount:       Number(r.amount ?? 0),
      expense_date: r.expense_date ?? new Date().toISOString().slice(0, 10),
      notes:        r.notes       ?? null,
    }));
    const { error } = await supabase.from('expenses').insert(mapped);
    out.push({ table: 'Expenses', inserted: error ? 0 : mapped.length, errors: error ? [error.message] : [] });
  }

  // Other payments
  const payRows = tables.other_payments ?? tables.payments;
  if (Array.isArray(payRows) && payRows.length > 0) {
    const mapped = (payRows as Record<string, unknown>[]).map(r => ({
      payer_name:   r.payer_name   ?? 'Unknown',
      service_type: r.service_type ?? 'General',
      amount:       Number(r.amount ?? 0),
      payment_date: r.payment_date ?? new Date().toISOString().slice(0, 10),
      notes:        r.notes        ?? null,
    }));
    const { error } = await supabase.from('other_payments').insert(mapped);
    out.push({ table: 'Payments', inserted: error ? 0 : mapped.length, errors: error ? [error.message] : [] });
  }

  return out;
}

/** Exports a restore point as a downloadable .ilz file. */
export function downloadRestorePoint(id: string): void {
  const points = loadAllPoints();
  const point  = points.find(p => p.id === id);
  if (!point?.payload) throw new Error('Restore point not found');

  const encBytes = fromBase64(point.payload);
  const blob     = new Blob([encBytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
  const filename = `ILAKIZA_RestorePoint_${new Date(point.created_at).toISOString().slice(0, 10)}_${id.slice(0, 8)}.ilz`;
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ── Integrity Check ──────────────────────────────────────────────────────

const MODULE_CHECKS: { module: string; table: string }[] = [
  { module: 'Patient Registry',    table: 'patients'       },
  { module: 'Test Orders',         table: 'test_orders'    },
  { module: 'Test Catalog',        table: 'test_types'     },
  { module: 'Billing',             table: 'bills'          },
  { module: 'Other Payments',      table: 'other_payments' },
  { module: 'Expenses',            table: 'expenses'       },
  { module: 'User Accounts',       table: 'profiles'       },
];

/** Runs a lightweight count query per module table and returns a health report. */
export async function runIntegrityCheck(): Promise<IntegrityReport> {
  const start = Date.now();

  const results = await Promise.all(
    MODULE_CHECKS.map(async ({ module, table }) => {
      const t0 = Date.now();
      try {
        const { count, error } = await supabase
          .from(table)
          .select('*', { count: 'exact', head: true });
        const latencyMs = Date.now() - t0;

        if (error) {
          return { module, table, status: 'error' as IntegrityStatus, rowCount: null, latencyMs, message: error.message };
        }
        return {
          module, table,
          status: 'ok' as IntegrityStatus,
          rowCount: count ?? 0,
          latencyMs,
          message: `${(count ?? 0).toLocaleString()} records — ${latencyMs}ms`,
        };
      } catch (err) {
        return {
          module, table, status: 'error' as IntegrityStatus, rowCount: null, latencyMs: Date.now() - t0,
          message: err instanceof Error ? err.message : 'Unknown error',
        };
      }
    }),
  );

  const hasError = results.some(r => r.status === 'error');
  const overall: IntegrityStatus = hasError ? 'error' : 'ok';

  return {
    checkedAt:  new Date().toISOString(),
    overall,
    modules:    results,
    durationMs: Date.now() - start,
  };
}

// ── Module Lock Map ──────────────────────────────────────────────────────

/** Declarative list of all system modules and their protection tier. */
export const MODULE_LOCK_MAP: LockedModule[] = [
  {
    module: 'Dashboard',        path: '/',               accessTier: 'admin+technician',
    protected: true,  description: 'System overview — requires Technician or Admin role.',
  },
  {
    module: 'Patient Registry', path: '/patients',       accessTier: 'all',
    protected: false, description: 'All authenticated users can register and view patients.',
  },
  {
    module: 'Order Tests',      path: '/orders',         accessTier: 'admin+technician',
    protected: true,  description: 'Test ordering restricted to Technician and Admin.',
  },
  {
    module: 'Test Results',     path: '/results',        accessTier: 'admin+technician',
    protected: true,  description: 'Results entry and review restricted to Technician and Admin.',
  },
  {
    module: 'New Results',      path: '/new-results',    accessTier: 'admin+technician',
    protected: true,  description: 'Pending results queue — Technician and Admin only.',
  },
  {
    module: 'Reports',          path: '/reports',        accessTier: 'admin+technician',
    protected: true,  description: 'Patient reports — Technician and Admin only.',
  },
  {
    module: 'Bulk Reports',     path: '/bulk-reports',   accessTier: 'admin',
    protected: true,  description: 'Batch report generation — Admin only.',
  },
  {
    module: 'Analytics',        path: '/analytics',      accessTier: 'admin+technician',
    protected: true,  description: 'Lab analytics — Technician and Admin only.',
  },
  {
    module: 'Billing',          path: '/billing',        accessTier: 'all',
    protected: false, description: 'Billing accessible to Receptionist and Admin.',
  },
  {
    module: 'Other Payments',   path: '/payments',       accessTier: 'all',
    protected: false, description: 'Payment records accessible to Receptionist and Admin.',
  },
  {
    module: 'Expenses',         path: '/expenses',       accessTier: 'admin',
    protected: true,  description: 'Expense management — Admin only.',
  },
  {
    module: 'Test Catalog',     path: '/test-types',     accessTier: 'admin',
    protected: true,  description: 'Test type configuration — Admin only.',
  },
  {
    module: 'User Management',  path: '/users',          accessTier: 'admin',
    protected: true,  description: 'User account management — Admin only.',
  },
  {
    module: 'Backup Center',    path: '/backup',         accessTier: 'admin',
    protected: true,  description: 'Data backup and restore — Admin only.',
  },
  {
    module: 'System Integrity', path: '/system-integrity', accessTier: 'admin',
    protected: true,  description: 'Integrity checks and restore points — Admin only.',
  },
  {
    module: 'Settings',         path: '/settings',       accessTier: 'all',
    protected: false, description: 'Personal settings for all users; system config Admin only.',
  },
];
