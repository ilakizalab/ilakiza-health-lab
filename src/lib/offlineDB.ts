import Dexie, { type Table } from 'dexie';

/** Queued write operation awaiting sync to Supabase */
export interface SyncQueueItem {
  id?: number;
  table: string;
  operation: 'insert' | 'update' | 'delete';
  payload: Record<string, unknown>;
  rowId: string;
  createdAt: number;
  retries: number;
}

/** Local sync activity log entry */
export interface LocalSyncLog {
  id?: number;                   // auto-increment local id
  syncedAt: number;              // unix ms
  tableName: string;
  operation: 'insert' | 'update' | 'delete';
  rowId: string;
  status: 'success' | 'failed' | 'dropped';
  errorMessage?: string;
  retries: number;
  username?: string;
}

export interface LocalPatient {
  id: string;
  patient_id: string;
  full_name: string;
  phone: string | null;
  date_of_birth: string | null;
  age_value: number | null;
  age_unit: string;
  gender: string | null;
  address: string | null;
  created_by: string | null;
  created_at: string;
  _synced: boolean;
}

export interface LocalTestType {
  id: string;
  name: string;
  category: string | null;
  price: number;
  unit: string | null;
  reference_range: string | null;
  is_active: boolean;
}

export interface LocalTestOrder {
  id: string;
  patient_id: string;
  bill_id: string | null;
  test_type_id: string;
  status: string;
  ordered_price: number;
  ordered_by: string | null;
  ordered_at: string;
  result_value: string | null;
  result_notes: string | null;
  result_entered_by: string | null;
  result_entered_at: string | null;
  branch_id: string | null;
  _synced: boolean;
}

export interface LocalBill {
  id: string;
  bill_number: string;
  patient_id: string;
  total_amount: number;
  payment_status: string;
  created_by: string | null;
  created_at: string;
  branch_id: string | null;
  _synced: boolean;
}

/** Local cached copy of other_payments */
export interface LocalOtherPayment {
  id: string;
  payer_name: string;
  service_type: string;
  amount: number;
  payment_date: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  _synced: boolean;
}

/** Local cached copy of expenses */
export interface LocalExpense {
  id: string;
  category: string;
  description: string;
  amount: number;
  expense_date: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  _synced: boolean;
}

class IlakizaDB extends Dexie {
  syncQueue!: Table<SyncQueueItem>;
  syncLogs!: Table<LocalSyncLog>;
  patients!: Table<LocalPatient>;
  testTypes!: Table<LocalTestType>;
  testOrders!: Table<LocalTestOrder>;
  bills!: Table<LocalBill>;
  otherPayments!: Table<LocalOtherPayment>;
  expenses!: Table<LocalExpense>;

  constructor() {
    super('IlakizaLabDB');
    this.version(1).stores({
      syncQueue: '++id, table, operation, rowId, createdAt',
      patients: 'id, patient_id, full_name, phone, created_at',
      testTypes: 'id, name, category, is_active',
      testOrders: 'id, patient_id, bill_id, status, ordered_at',
      bills: 'id, patient_id, bill_number, created_at',
    });
    this.version(2).stores({
      syncQueue: '++id, table, operation, rowId, createdAt',
      patients: 'id, patient_id, full_name, phone, created_at',
      testTypes: 'id, name, category, is_active',
      testOrders: 'id, patient_id, bill_id, status, ordered_at',
      bills: 'id, patient_id, bill_number, created_at',
      otherPayments: 'id, payer_name, payment_date, created_at',
      expenses: 'id, category, expense_date, created_at',
    });
    // v3: sync activity log + compound index on queue for dedup
    this.version(3).stores({
      syncQueue: '++id, [table+rowId+operation], table, operation, rowId, createdAt',
      syncLogs:  '++id, tableName, operation, status, syncedAt',
      patients: 'id, patient_id, full_name, phone, created_at',
      testTypes: 'id, name, category, is_active',
      testOrders: 'id, patient_id, bill_id, status, ordered_at',
      bills: 'id, patient_id, bill_number, created_at',
      otherPayments: 'id, payer_name, payment_date, created_at',
      expenses: 'id, category, expense_date, created_at',
    });
  }
}

export const offlineDB = new IlakizaDB();

/**
 * Enqueue a write — prevents duplicates by updating existing entry
 * for the same table + rowId + operation instead of adding a new one.
 */
export async function enqueueSync(
  table: string,
  operation: 'insert' | 'update' | 'delete',
  payload: Record<string, unknown>,
  rowId: string,
): Promise<void> {
  // Check for an existing pending item with the same key
  const existing = await offlineDB.syncQueue
    .where('[table+rowId+operation]')
    .equals([table, rowId, operation])
    .first();

  if (existing?.id !== undefined) {
    // Merge payload — later write wins, retries reset
    await offlineDB.syncQueue.update(existing.id, { payload, createdAt: Date.now(), retries: 0 });
  } else {
    await offlineDB.syncQueue.add({ table, operation, payload, rowId, createdAt: Date.now(), retries: 0 });
  }
}
