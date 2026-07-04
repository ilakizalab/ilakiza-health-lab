/**
 * useBulkReport — fetch all patients tested during a period for bulk reporting.
 *
 * Returns:
 *  - patients: array of BulkPatientRecord (patient + orders + bill)
 *  - loading
 *  - error
 *  - refetch
 */

import { useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';

export type BulkPeriod = 'today' | 'week' | 'month' | 'custom';

export interface BulkDateRange {
  from: string; // ISO date YYYY-MM-DD
  to:   string; // ISO date YYYY-MM-DD
}

export interface BulkTestOrder {
  id: string;
  test_type_id: string;
  status: string;
  ordered_price: number;
  ordered_at: string;
  result_value: string | null;
  result_notes: string | null;
  result_entered_at: string | null;
  result_entered_by: string | null;
  test_type: {
    name: string;
    unit: string | null;
    reference_range: string | null;
    category: string | null;
  } | null;
}

export interface BulkPatientRecord {
  patient: {
    id: string;
    patient_id: string;
    full_name: string;
    phone: string | null;
    age_value: number | null;
    age_unit: string | null;
    gender: string | null;
    address: string | null;
    created_at: string;
  };
  orders: BulkTestOrder[];
  bill: {
    id: string;
    bill_number: string;
    total_amount: number;
    payment_status: string;
    notes: string | null;
  } | null;
  /** First order date within the period */
  firstOrderedAt: string;
  /** Total amount charged across all test orders in period */
  amountCharged: number;
  /** Amount paid (total_amount from bill when paid) */
  amountPaid: number;
  /** balance = amountCharged - amountPaid */
  balance: number;
}

export interface BulkRegisterRow {
  patientName: string;
  testsDone: number;
  resultStatus: string;
  amountCharged: string;
  amountPaid: string;
  balance: string;
  date: string;
}

export interface BulkFinancialSummary {
  totalPatients:        number;
  totalTestsPerformed:  number;
  totalAmountCharged:   number;
  totalAmountPaid:      number;
  totalAmountPending:   number;
  totalRevenueCollected: number;
}

export function computeFinancialSummary(records: BulkPatientRecord[]): BulkFinancialSummary {
  const totalPatients       = records.length;
  const totalTestsPerformed = records.reduce((s, r) => s + r.orders.length, 0);
  const totalAmountCharged  = records.reduce((s, r) => s + r.amountCharged, 0);
  const totalAmountPaid     = records.reduce((s, r) => s + r.amountPaid, 0);
  const totalAmountPending  = totalAmountCharged - totalAmountPaid;
  const totalRevenueCollected = totalAmountPaid;
  return { totalPatients, totalTestsPerformed, totalAmountCharged, totalAmountPaid, totalAmountPending, totalRevenueCollected };
}

/** Get ISO date strings for a period */
export function getBulkRange(period: BulkPeriod, custom?: BulkDateRange): BulkDateRange {
  const today = new Date();
  const isoDate = (d: Date) => d.toISOString().slice(0, 10);

  if (period === 'today') {
    const d = isoDate(today);
    return { from: d, to: d };
  }
  if (period === 'week') {
    const day = today.getDay();
    const diffMon = (day === 0 ? -6 : 1 - day);
    const mon = new Date(today);
    mon.setDate(today.getDate() + diffMon);
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);
    return { from: isoDate(mon), to: isoDate(sun) };
  }
  if (period === 'month') {
    const from = new Date(today.getFullYear(), today.getMonth(), 1);
    const to   = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    return { from: isoDate(from), to: isoDate(to) };
  }
  return custom ?? { from: isoDate(today), to: isoDate(today) };
}

export function useBulkReport() {
  const [records, setRecords]     = useState<BulkPatientRecord[]>([]);
  const [registerRows, setRegisterRows] = useState<BulkRegisterRow[]>([]);
  const [summary, setSummary]     = useState<BulkFinancialSummary | null>(null);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const [lastRange, setLastRange] = useState<BulkDateRange | null>(null);

  const fetch = useCallback(async (range: BulkDateRange) => {
    setLoading(true);
    setError(null);
    try {
      // Timestamp boundaries (full day coverage)
      const fromTs = `${range.from}T00:00:00.000Z`;
      const toTs   = `${range.to}T23:59:59.999Z`;

      // 1. All test orders in period (with patient + test_type + bill)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: ordersRaw, error: ordErr } = await (supabase as any)
        .from('test_orders')
        .select(`
          id, test_type_id, status, ordered_price, ordered_at,
          result_value, result_notes, result_entered_at, result_entered_by,
          patient_id, bill_id,
          test_type:test_types!test_orders_test_type_id_fkey(
            name, unit, reference_range, category
          ),
          patient:patients!test_orders_patient_id_fkey(
            id, patient_id, full_name, phone, age_value, age_unit, gender, address, created_at
          ),
          bill:bills!test_orders_bill_id_fkey(
            id, bill_number, total_amount, payment_status, notes
          )
        `)
        .gte('ordered_at', fromTs)
        .lte('ordered_at', toTs)
        .order('ordered_at', { ascending: true });

      if (ordErr) throw new Error(ordErr.message);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const orders: any[] = Array.isArray(ordersRaw) ? ordersRaw : [];

      // 2. Group orders by patient_id
      const patientMap = new Map<string, BulkPatientRecord>();

      for (const o of orders) {
        // Supabase join returns arrays — take first element
        const patient = Array.isArray(o.patient) ? o.patient[0] : o.patient;
        const testType = Array.isArray(o.test_type) ? o.test_type[0] : o.test_type;
        const bill     = Array.isArray(o.bill) ? o.bill[0] : o.bill;

        if (!patient) continue;

        const pid = patient.id as string;
        if (!patientMap.has(pid)) {
          patientMap.set(pid, {
            patient,
            orders: [],
            bill:   bill ?? null,
            firstOrderedAt: o.ordered_at as string,
            amountCharged: 0,
            amountPaid:    0,
            balance:       0,
          });
        }

        const rec = patientMap.get(pid)!;
        rec.orders.push({
          id: o.id,
          test_type_id: o.test_type_id,
          status:       o.status,
          ordered_price: o.ordered_price ?? 0,
          ordered_at:   o.ordered_at,
          result_value:      o.result_value,
          result_notes:      o.result_notes,
          result_entered_at: o.result_entered_at,
          result_entered_by: o.result_entered_by,
          test_type: testType ?? null,
        });

        // Update bill to latest non-null
        if (bill && !rec.bill) rec.bill = bill;
        // Track earliest order date
        if (o.ordered_at < rec.firstOrderedAt) rec.firstOrderedAt = o.ordered_at;
      }

      // 3. Compute financials per patient
      const result: BulkPatientRecord[] = [];
      for (const rec of patientMap.values()) {
        rec.amountCharged = rec.orders.reduce((s, o) => s + (o.ordered_price ?? 0), 0);
        rec.amountPaid    = rec.bill?.payment_status === 'paid' ? rec.bill.total_amount : 0;
        rec.balance       = rec.amountCharged - rec.amountPaid;
        result.push(rec);
      }

      // Sort by firstOrderedAt ascending
      result.sort((a, b) => a.firstOrderedAt.localeCompare(b.firstOrderedAt));
      setRecords(result);
      setLastRange(range);
      setSummary(computeFinancialSummary(result));

      // 4. Build register rows
      const rows: BulkRegisterRow[] = result.map(rec => {
        const completedCount = rec.orders.filter(o => o.status === 'completed').length;
        const totalCount     = rec.orders.length;
        const allDone        = completedCount === totalCount;
        const noneDone       = completedCount === 0;
        const statusLabel    = allDone ? 'All Complete' : noneDone ? 'Pending' : `${completedCount}/${totalCount} Done`;
        return {
          patientName:   rec.patient.full_name,
          testsDone:     totalCount,
          resultStatus:  statusLabel,
          amountCharged: `TZS ${rec.amountCharged.toLocaleString()}`,
          amountPaid:    `TZS ${rec.amountPaid.toLocaleString()}`,
          balance:       `TZS ${rec.balance.toLocaleString()}`,
          date:          new Date(rec.firstOrderedAt).toLocaleDateString('en-GB'),
        };
      });
      setRegisterRows(rows);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to fetch bulk report data');
    } finally {
      setLoading(false);
    }
  }, []);

  return { records, registerRows, summary, loading, error, lastRange, fetch };
}
