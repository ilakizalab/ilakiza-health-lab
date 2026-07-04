/**
 * usePatientRegister — fetches ALL registered patients (from the `patients`
 * table) and LEFT-JOINs their test orders so every patient appears in the
 * register even when their test orders have been deleted or not yet placed.
 *
 * Each row contains: patientName, patientId, dateTested,
 * testName, result, amountCharged, paymentStatus.
 */
import { useState, useCallback, useEffect } from 'react';
import { supabase } from '@/db/supabase';
import { toast } from 'sonner';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PatientRegisterRecord {
  orderId: string;
  // Patient fields
  patientDbId: string;
  patientId: string;        // formatted e.g. ILZ-001
  patientName: string;
  phone: string | null;
  gender: string;
  age: string;
  // Test fields
  dateTested: string;       // ISO yyyy-mm-dd (order date, or patient registered date if no order)
  dateTestedDisplay: string;// e.g. 12 Jun 2026
  testName: string;
  testCategory: string | null;
  // Result
  result: string;           // 'Pending' if not yet entered, '—' if no order
  resultStatus: 'completed' | 'pending' | 'in_progress' | 'cancelled' | 'none';
  // Charge
  amountCharged: number;
  paymentStatus: string;    // 'Paid' | 'Pending' | 'Cancelled' | '—'
}

export interface PatientRegisterSummary {
  totalRecords: number;
  totalPatients: number;
  totalTests: number;
  completedTests: number;
  pendingTests: number;
  totalCharged: number;
  totalPaid: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDisplay(iso: string): string {
  const [y, m, d] = iso.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun',
                  'Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${d} ${months[Number(m)-1]} ${y}`;
}

function fmtAge(val: number | null, unit: string | null): string {
  if (val == null) return '—';
  return `${val} ${unit ?? 'Yrs'}`;
}

function fmtGender(g: string | null): string {
  if (!g) return '—';
  if (g === 'male')   return 'M';
  if (g === 'female') return 'F';
  return g.charAt(0).toUpperCase();
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function usePatientRegister() {
  const [records,  setRecords]  = useState<PatientRegisterRecord[]>([]);
  const [summary,  setSummary]  = useState<PatientRegisterSummary | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // ── Step 1: Fetch ALL patients (no limit guard needed — 263 rows max) ──
      const { data: patientsRaw, error: pErr } = await supabase
        .from('patients')
        .select('id, patient_id, full_name, phone, age_value, age_unit, gender, created_at')
        .order('created_at', { ascending: true })
        .limit(5000);
      if (pErr) throw pErr;

      const patients = (patientsRaw ?? []) as {
        id: string; patient_id: string; full_name: string;
        phone: string | null; age_value: number | null;
        age_unit: string | null; gender: string | null;
        created_at: string;
      }[];

      // ── Step 2: Fetch ALL test orders ──────────────────────────────────────
      const { data: ordersRaw, error: ordErr } = await supabase
        .from('test_orders')
        .select(`
          id, status, ordered_price, ordered_at, bill_id,
          result_value,
          patient_id,
          test_type:test_types(name, category)
        `)
        .order('ordered_at', { ascending: true })
        .limit(10000);
      if (ordErr) throw ordErr;

      // ── Step 3: Fetch bill payment statuses ────────────────────────────────
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const orders = (ordersRaw ?? []) as any[];
      const billIds = [
        ...new Set(orders.map(o => o.bill_id as string | null).filter((id): id is string => !!id)),
      ];
      const billMap: Record<string, string> = {};
      if (billIds.length > 0) {
        const { data: bills } = await supabase
          .from('bills')
          .select('id, payment_status')
          .in('id', billIds);
        (bills ?? []).forEach((b: { id: string; payment_status: string }) => {
          billMap[b.id] = b.payment_status;
        });
      }

      // ── Step 4: Build order map keyed by patient_id ────────────────────────
      const ordersByPatient = new Map<string, typeof orders>();
      for (const o of orders) {
        const pid = o.patient_id as string;
        if (!ordersByPatient.has(pid)) ordersByPatient.set(pid, []);
        ordersByPatient.get(pid)!.push(o);
      }

      // ── Step 5: Build rows — every patient gets ≥1 row ────────────────────
      const mapped: PatientRegisterRecord[] = [];

      for (const p of patients) {
        const patientOrders = ordersByPatient.get(p.id) ?? [];

        if (patientOrders.length === 0) {
          // Patient has no test orders — still show in register
          const regDate = (p.created_at as string).split('T')[0];
          mapped.push({
            orderId:           `no-order-${p.id}`,
            patientDbId:       p.id,
            patientId:         p.patient_id ?? '—',
            patientName:       p.full_name ?? 'Unknown',
            phone:             p.phone ?? null,
            gender:            fmtGender(p.gender ?? null),
            age:               fmtAge(p.age_value ?? null, p.age_unit ?? null),
            dateTested:        regDate,
            dateTestedDisplay: fmtDisplay(regDate),
            testName:          '—',
            testCategory:      null,
            result:            '—',
            resultStatus:      'none',
            amountCharged:     0,
            paymentStatus:     '—',
          });
        } else {
          for (const o of patientOrders) {
            const testType = o.test_type as { name: string; category: string | null } | null;
            const dateISO  = (o.ordered_at as string).split('T')[0];
            const payRaw   = o.bill_id ? (billMap[o.bill_id] ?? '—') : '—';
            const payLabel =
              payRaw === 'paid'      ? 'Paid'
              : payRaw === 'pending'   ? 'Pending'
              : payRaw === 'cancelled' ? 'Cancelled'
              : '—';
            const st = o.status as string;
            const result =
              st === 'completed' && o.result_value
                ? (o.result_value as string)
                : st === 'pending'     ? 'Pending'
                : st === 'in_progress' ? 'In Progress'
                : st === 'cancelled'   ? 'Cancelled'
                : '—';

            mapped.push({
              orderId:           o.id as string,
              patientDbId:       p.id,
              patientId:         p.patient_id ?? '—',
              patientName:       p.full_name ?? 'Unknown',
              phone:             p.phone ?? null,
              gender:            fmtGender(p.gender ?? null),
              age:               fmtAge(p.age_value ?? null, p.age_unit ?? null),
              dateTested:        dateISO,
              dateTestedDisplay: fmtDisplay(dateISO),
              testName:          testType?.name ?? '—',
              testCategory:      testType?.category ?? null,
              result,
              resultStatus:      st as PatientRegisterRecord['resultStatus'],
              amountCharged:     Number(o.ordered_price ?? 0),
              paymentStatus:     payLabel,
            });
          }
        }
      }

      // ── Step 6: Compute summary ────────────────────────────────────────────
      const uniquePatients = new Set(mapped.map(r => r.patientDbId)).size;
      const completed      = mapped.filter(r => r.resultStatus === 'completed').length;
      const pending        = mapped.filter(r => r.resultStatus === 'pending' || r.resultStatus === 'in_progress').length;
      const totalCharged   = mapped.reduce((s, r) => s + r.amountCharged, 0);
      const totalPaid      = mapped.filter(r => r.paymentStatus === 'Paid').reduce((s, r) => s + r.amountCharged, 0);

      setSummary({
        totalRecords:   mapped.length,
        totalPatients:  uniquePatients,
        totalTests:     mapped.filter(r => r.resultStatus !== 'none').length,
        completedTests: completed,
        pendingTests:   pending,
        totalCharged,
        totalPaid,
      });

      setRecords(mapped);
    } catch (err) {
      console.error('[usePatientRegister]', err);
      const msg = err instanceof Error ? err.message : 'Failed to load patient register';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return { records, summary, loading, error, refetch: load };
}
