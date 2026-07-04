/**
 * usePatientFinancials
 * Queries all 4 payment sources for a given branch + optional patient filter.
 * Returns per-patient summaries and period-based revenue rows.
 */
import { useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';

export interface PatientFinancialRow {
  patientId:     string;       // patients.id (uuid)
  patientRef:    string;       // patients.patient_id (display ID)
  patientName:   string;
  phone:         string | null;
  totalCost:     number;
  amountPaid:    number;
  balance:       number;
  paymentStatus: 'Paid' | 'Partial' | 'Unpaid';
}

export interface RevenueRow {
  id:          string;
  date:        string;         // ISO date string
  source:      'Lab Test' | 'Treatment' | 'Medicine Sale' | 'Other Payment';
  description: string;
  patientName: string;
  totalCost:   number;
  amountPaid:  number;
  balance:     number;
  paymentStatus: 'Paid' | 'Partial' | 'Unpaid';
  branchId:    string | null;
}

export interface RevenueStats {
  totalTransactions:  number;
  totalRevenue:       number;
  totalOutstanding:   number;
  totalCost:          number;
}

function deriveStatus(totalCost: number, amountPaid: number): 'Paid' | 'Partial' | 'Unpaid' {
  const balance = Math.max(0, totalCost - amountPaid);
  if (balance <= 0)                     return 'Paid';
  if (amountPaid > 0 && balance < totalCost) return 'Partial';
  return 'Unpaid';
}

function toRevenueStats(rows: RevenueRow[]): RevenueStats {
  const totalCost        = rows.reduce((s, r) => s + r.totalCost,   0);
  const totalRevenue     = rows.reduce((s, r) => s + r.amountPaid,  0);
  const totalOutstanding = rows.reduce((s, r) => s + r.balance,     0);
  return { totalTransactions: rows.length, totalRevenue, totalOutstanding, totalCost };
}

export interface UsePatientFinancialsReturn {
  loading:         boolean;
  error:           string | null;
  patientRows:     PatientFinancialRow[];
  revenueRows:     RevenueRow[];
  revenueStats:    RevenueStats;
  fetchPatients:   (branchId: string | null, patientIds?: string[]) => Promise<void>;
  fetchRevenue:    (branchId: string | null, from: string, to: string) => Promise<void>;
}

export function usePatientFinancials(): UsePatientFinancialsReturn {
  const [loading,      setLoading]      = useState(false);
  const [error,        setError]        = useState<string | null>(null);
  const [patientRows,  setPatientRows]  = useState<PatientFinancialRow[]>([]);
  const [revenueRows,  setRevenueRows]  = useState<RevenueRow[]>([]);
  const [revenueStats, setRevenueStats] = useState<RevenueStats>({
    totalTransactions: 0, totalRevenue: 0, totalOutstanding: 0, totalCost: 0,
  });

  /** Fetch per-patient financial summary (bills + treatment_payments + other_payments) */
  const fetchPatients = useCallback(async (
    branchId:   string | null,
    patientIds?: string[],
  ) => {
    setLoading(true);
    setError(null);
    try {
      // 1. patient list
      let pQ = supabase.from('patients').select('id, patient_id, full_name, phone');
      if (branchId)    pQ = pQ.eq('branch_id', branchId);
      if (patientIds?.length) pQ = pQ.in('id', patientIds);
      const { data: patients, error: pErr } = await pQ.order('full_name');
      if (pErr) throw pErr;
      const pts = (patients ?? []) as { id: string; patient_id: string; full_name: string; phone: string | null }[];

      // accumulator keyed by patient uuid
      const acc: Record<string, { totalCost: number; amountPaid: number }> = {};
      pts.forEach(p => { acc[p.id] = { totalCost: 0, amountPaid: 0 }; });

      // 2. bills (total_amount = cost, paid bills = amountPaid)
      let bQ = supabase.from('bills').select('patient_id, total_amount, payment_status');
      if (branchId) bQ = bQ.eq('branch_id', branchId);
      if (patientIds?.length) bQ = bQ.in('patient_id', patientIds);
      const { data: bills } = await bQ;
      (bills ?? []).forEach((b: { patient_id: string | null; total_amount: number; payment_status: string }) => {
        if (!b.patient_id || !acc[b.patient_id]) return;
        acc[b.patient_id].totalCost  += Number(b.total_amount ?? 0);
        acc[b.patient_id].amountPaid += b.payment_status === 'paid' ? Number(b.total_amount ?? 0) : 0;
      });

      // 3. treatment_payments
      let tQ = supabase.from('treatment_payments').select('patient_id, total_cost, amount_paid');
      if (branchId) tQ = tQ.eq('branch_id', branchId);
      if (patientIds?.length) tQ = tQ.in('patient_id', patientIds);
      const { data: treats } = await tQ;
      (treats ?? []).forEach((t: { patient_id: string | null; total_cost: number; amount_paid: number }) => {
        if (!t.patient_id || !acc[t.patient_id]) return;
        acc[t.patient_id].totalCost  += Number(t.total_cost  ?? 0);
        acc[t.patient_id].amountPaid += Number(t.amount_paid ?? 0);
      });

      // 4. other_payments (amount = amountPaid; no "cost" concept)
      let oQ = supabase.from('other_payments').select('patient_id, amount');
      if (branchId) oQ = oQ.eq('branch_id', branchId);
      if (patientIds?.length) oQ = oQ.in('patient_id', patientIds);
      const { data: others } = await oQ;
      (others ?? []).forEach((o: { patient_id: string | null; amount: number }) => {
        if (!o.patient_id || !acc[o.patient_id]) return;
        acc[o.patient_id].totalCost  += Number(o.amount ?? 0);
        acc[o.patient_id].amountPaid += Number(o.amount ?? 0);
      });

      const rows: PatientFinancialRow[] = pts.map(p => {
        const { totalCost, amountPaid } = acc[p.id];
        const balance = Math.max(0, totalCost - amountPaid);
        return {
          patientId:     p.id,
          patientRef:    p.patient_id,
          patientName:   p.full_name,
          phone:         p.phone,
          totalCost,
          amountPaid,
          balance,
          paymentStatus: deriveStatus(totalCost, amountPaid),
        };
      });
      setPatientRows(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load patient financials');
    } finally {
      setLoading(false);
    }
  }, []);

  /** Fetch revenue rows for a date range (Daily/Weekly/Monthly/Branch) */
  const fetchRevenue = useCallback(async (
    branchId: string | null,
    from:     string,   // 'YYYY-MM-DD'
    to:       string,
  ) => {
    setLoading(true);
    setError(null);
    try {
      // Use Tanzania +03:00 offset so PostgreSQL interprets timestamptz boundaries correctly
      const fromTs = `${from}T00:00:00+03:00`;
      const toTs   = `${to}T23:59:59+03:00`;
      const br = <T>(q: T) => branchId ? (q as unknown as { eq: (k: string, v: string) => T }).eq('branch_id', branchId) : q;

      const [
        { data: bills },
        { data: treats },
        { data: others },
      ] = await Promise.all([
        br(supabase.from('bills')
          .select('id, total_amount, payment_status, created_at, branch_id, patient:patients(full_name, patient_id)')
          .gte('created_at', fromTs).lte('created_at', toTs)),
        br(supabase.from('treatment_payments')
          .select('id, patient_name, service_type, total_cost, amount_paid, payment_date, branch_id, diagnosis')
          .gte('payment_date', from).lte('payment_date', to)),
        br(supabase.from('other_payments')
          .select('id, payer_name, description, service_type, amount, payment_date, branch_id, patient_id')
          .gte('payment_date', from).lte('payment_date', to)),
      ]);

      const rows: RevenueRow[] = [];

      // Bills → Lab Test — patient is a single-row embed (Supabase one-to-one via FK)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (bills ?? []).forEach((b: any) => {
        const cost  = Number(b.total_amount ?? 0);
        const paid  = b.payment_status === 'paid' ? cost : 0;
        const bal   = Math.max(0, cost - paid);
        rows.push({
          id:            b.id,
          date:          (b.created_at as string).slice(0, 10),
          source:        'Lab Test',
          description:   'Lab Tests Bill',
          patientName:   b.patient?.full_name ?? '—',
          totalCost:     cost,
          amountPaid:    paid,
          balance:       bal,
          paymentStatus: deriveStatus(cost, paid),
          branchId:      b.branch_id,
        });
      });

      // Treatment payments
      (treats ?? []).forEach((t: {
        id: string; patient_name: string | null; service_type: string | null;
        total_cost: number; amount_paid: number; payment_date: string;
        branch_id: string | null; diagnosis: string | null;
      }) => {
        const cost = Number(t.total_cost  ?? 0);
        const paid = Number(t.amount_paid ?? 0);
        const bal  = Math.max(0, cost - paid);
        rows.push({
          id:            t.id,
          date:          t.payment_date,
          source:        'Treatment',
          description:   t.service_type ?? t.diagnosis ?? 'Treatment',
          patientName:   t.patient_name ?? '—',
          totalCost:     cost,
          amountPaid:    paid,
          balance:       bal,
          paymentStatus: deriveStatus(cost, paid),
          branchId:      t.branch_id,
        });
      });

      // Other payments
      (others ?? []).forEach((o: {
        id: string; payer_name: string | null; description: string | null;
        service_type: string | null; amount: number; payment_date: string;
        branch_id: string | null;
      }) => {
        const amt = Number(o.amount ?? 0);
        const src = o.service_type === 'Drug Sale' ? 'Medicine Sale' : 'Other Payment';
        rows.push({
          id:            o.id,
          date:          o.payment_date,
          source:        src as RevenueRow['source'],
          description:   o.description ?? o.service_type ?? src,
          patientName:   o.payer_name ?? '—',
          totalCost:     amt,
          amountPaid:    amt,
          balance:       0,
          paymentStatus: 'Paid',
          branchId:      o.branch_id,
        });
      });

      rows.sort((a, b) => a.date < b.date ? 1 : -1);
      setRevenueRows(rows);
      setRevenueStats(toRevenueStats(rows));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load revenue data');
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, error, patientRows, revenueRows, revenueStats, fetchPatients, fetchRevenue };
}
