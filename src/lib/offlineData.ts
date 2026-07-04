/**
 * Offline-aware data helpers.
 * When online  → write directly to Supabase (and mirror to local DB).
 * When offline → write to local IndexedDB + queue for sync.
 */
import { supabase } from '@/db/supabase';
import { offlineDB, enqueueSync, type LocalPatient, type LocalTestOrder, type LocalBill } from '@/lib/offlineDB';

// ─── Patients ────────────────────────────────────────────────────────────────

export async function savePatient(
  patient: Omit<LocalPatient, '_synced'>,
): Promise<{ error: string | null }> {
  const record = { ...patient, _synced: navigator.onLine };

  if (navigator.onLine) {
    const { error } = await supabase.from('patients').upsert(patient);
    if (error) return { error: error.message };
    await offlineDB.patients.put(record);
  } else {
    await offlineDB.patients.put(record);
    await enqueueSync('patients', 'insert', patient, patient.id);
  }
  return { error: null };
}

export async function getLocalPatients(): Promise<LocalPatient[]> {
  return offlineDB.patients.orderBy('created_at').reverse().toArray();
}

// ─── Bills ────────────────────────────────────────────────────────────────────

export async function saveBill(
  bill: Omit<LocalBill, '_synced'>,
): Promise<{ error: string | null }> {
  const record = { ...bill, _synced: navigator.onLine };

  if (navigator.onLine) {
    const { error } = await supabase.from('bills').upsert(bill);
    if (error) return { error: error.message };
    await offlineDB.bills.put(record);
  } else {
    await offlineDB.bills.put(record);
    await enqueueSync('bills', 'insert', bill, bill.id);
  }
  return { error: null };
}

export async function getLocalBills(): Promise<LocalBill[]> {
  return offlineDB.bills.orderBy('created_at').reverse().toArray();
}

// ─── Test Orders ──────────────────────────────────────────────────────────────

export async function saveTestOrder(
  order: Omit<LocalTestOrder, '_synced'>,
): Promise<{ error: string | null }> {
  const record = { ...order, _synced: navigator.onLine };

  if (navigator.onLine) {
    const { error } = await supabase.from('test_orders').upsert(order);
    if (error) return { error: error.message };
    await offlineDB.testOrders.put(record);
  } else {
    await offlineDB.testOrders.put(record);
    await enqueueSync('test_orders', 'insert', order, order.id);
  }
  return { error: null };
}

export async function updateTestOrderResult(
  orderId: string,
  updates: Partial<LocalTestOrder>,
): Promise<{ error: string | null }> {
  if (navigator.onLine) {
    const { error } = await supabase.from('test_orders').update(updates).eq('id', orderId);
    if (error) return { error: error.message };
    const existing = await offlineDB.testOrders.get(orderId);
    if (existing) {
      await offlineDB.testOrders.put({ ...existing, ...updates, _synced: true });
    }
  } else {
    const existing = await offlineDB.testOrders.get(orderId);
    if (!existing) {
      await offlineDB.testOrders.put({
        id: orderId,
        patient_id: '',
        bill_id: null,
        test_type_id: '',
        status: 'pending',
        ordered_price: 0,
        ordered_by: null,
        ordered_at: new Date().toISOString(),
        result_value: null,
        result_notes: null,
        result_entered_by: null,
        result_entered_at: null,
        branch_id: null,
        _synced: false,
        ...updates,
      });
    } else {
      await offlineDB.testOrders.put({ ...existing, ...updates, _synced: false });
    }
    await enqueueSync('test_orders', 'update', { id: orderId, ...updates }, orderId);
  }
  return { error: null };
}

export async function getLocalTestOrders(patientId?: string): Promise<LocalTestOrder[]> {
  const query = patientId
    ? offlineDB.testOrders.where('patient_id').equals(patientId)
    : offlineDB.testOrders.orderBy('ordered_at');
  return query.reverse().toArray();
}

// ─── Test Types ───────────────────────────────────────────────────────────────

export async function getLocalTestTypes() {
  return offlineDB.testTypes.where('is_active').equals(1).toArray();
}

