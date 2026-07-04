/**
 * useAnalytics — fetches all data needed for the Analytics / Reports module.
 *
 * Performance: all independent Supabase queries run in parallel via Promise.all,
 * reducing total load time from ~6 sequential round-trips to 2 parallel batches.
 *
 * Returns a full AnalyticsReport including all 13 Laboratory Register columns:
 *   S/N · Patient Name · Sex · Age · Address · Patient ID · Date Tested ·
 *   Test Name · Result · Reference Range · Amount Charged · Payment Status · Technician
 */
import { useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { useBranch } from '@/contexts/BranchContext';
import type { AnalyticsReport, PatientRegisterRow, TopTest } from '@/types/types';

export type AnalyticsPeriod = 'daily' | 'weekly' | 'monthly' | 'range';

export interface DateRange {
  from: string;   // YYYY-MM-DD
  to:   string;   // YYYY-MM-DD
}

export function getRange(period: AnalyticsPeriod, custom?: DateRange): DateRange {
  const today = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  if (period === 'daily') {
    const s = fmt(today);
    return { from: s, to: s };
  }
  if (period === 'weekly') {
    const day = today.getDay();
    const mon = new Date(today); mon.setDate(today.getDate() - ((day + 6) % 7));
    const sun = new Date(mon);   sun.setDate(mon.getDate() + 6);
    return { from: fmt(mon), to: fmt(sun) };
  }
  if (period === 'monthly') {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    const last  = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    return { from: fmt(first), to: fmt(last) };
  }
  return custom ?? { from: fmt(today), to: fmt(today) };
}

export function useAnalytics() {
  const { selectedBranchId } = useBranch();
  const [report, setReport]   = useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [range, setRange]     = useState<DateRange | null>(null);

  const fetchReport = useCallback(async (period: AnalyticsPeriod, custom?: DateRange) => {
    setLoading(true);
    setError(null);
    const r = getRange(period, custom);
    setRange(r);
    const fromTs = `${r.from}T00:00:00`;
    const toTs   = `${r.to}T23:59:59`;
    // Branch filter helper — null = all branches (Super Admin), string = specific branch
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const br = (q: any) => selectedBranchId ? q.eq('branch_id', selectedBranchId) : q;

    try {
      // ── BATCH 1: fire all date-range queries in parallel ───────
      const [
        { data: patients },
        { data: ordersRaw },
        { data: bills },
        { data: otherPayments },
        { data: expenses },
        { data: treatmentPayments },
      ] = await Promise.all([
        // 1. Patients registered in period — branch filtered
        br(supabase
          .from('patients')
          .select('id, patient_id, full_name, age_value, age_unit, gender, phone, address, created_at')
          .gte('created_at', fromTs)
          .lte('created_at', toTs)
          .order('created_at', { ascending: false })),

        // 2. Test orders in period — branch filtered
        br(supabase
          .from('test_orders')
          .select(`
            id, status, ordered_price, ordered_at, bill_id,
            result_value, result_notes, result_entered_at,
            result_entered_by,
            patient_id,
            test_type:test_types!test_orders_test_type_id_fkey(
              name, reference_range, unit
            ),
            patient:patients!test_orders_patient_id_fkey(
              full_name, patient_id, age_value, age_unit, gender, phone, address
            )
          `)
          .gte('ordered_at', fromTs)
          .lte('ordered_at', toTs)
          .order('ordered_at', { ascending: true })),

        // 3. Bills for revenue — branch filtered
        br(supabase
          .from('bills')
          .select('id, total_amount, payment_status, created_at')
          .gte('created_at', fromTs)
          .lte('created_at', toTs)),

        // 4. Other payments — branch filtered
        br(supabase
          .from('other_payments')
          .select('amount, payment_date')
          .gte('payment_date', r.from)
          .lte('payment_date', r.to)),

        // 5. Expenses — branch filtered
        br(supabase
          .from('expenses')
          .select('amount, expense_date')
          .gte('expense_date', r.from)
          .lte('expense_date', r.to)),

        // 6. Treatment payments — branch filtered
        br(supabase
          .from('treatment_payments')
          .select('amount_paid')
          .gt('amount_paid', 0)
          .gte('payment_date', r.from)
          .lte('payment_date', r.to)),
      ]);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const orders = (ordersRaw ?? []) as any[];

      // ── BATCH 2: technician profiles (needs order data first) ──
      const techIds = [
        ...new Set(
          orders
            .map((o) => o.result_entered_by as string | null)
            .filter((id): id is string => !!id)
        ),
      ];

      let techMap: Record<string, string> = {};
      if (techIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name, username')
          .in('id', techIds);
        (profiles ?? []).forEach((p: { id: string; full_name: string | null; username: string }) => {
          techMap[p.id] = p.full_name || p.username;
        });
      }

      // ── Derived maps ───────────────────────────────────────────
      const billStatusMap: Record<string, string> = {};
      (bills ?? []).forEach((b: { id: string; payment_status: string }) => {
        billStatusMap[b.id] = b.payment_status;
      });

      // ── Revenue & expense summaries ────────────────────────────
      const billRevenue       = (bills ?? []).reduce((s: number, b: { total_amount: number; payment_status: string }) =>
        s + (b.payment_status === 'paid' ? b.total_amount : 0), 0);
      const otherRevenue      = (otherPayments ?? []).reduce((s: number, p: { amount: number }) => s + p.amount, 0);
      const treatmentRevenue  = (treatmentPayments ?? []).reduce((s: number, p: { amount_paid: number }) => s + Number(p.amount_paid ?? 0), 0);
      const totalRevenue      = billRevenue + otherRevenue + treatmentRevenue;
      const totalExpenses     = (expenses ?? []).reduce((s: number, e: { amount: number }) => s + e.amount, 0);

      // ── Top tests ──────────────────────────────────────────────
      const testCounts: Record<string, number> = {};
      orders.forEach((o) => {
        const name = o.test_type?.name ?? 'Unknown';
        testCounts[name] = (testCounts[name] ?? 0) + 1;
      });
      const topTests: TopTest[] = Object.entries(testCounts)
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);

      // ── Build 13-column register rows ──────────────────────────
      // Helper: parse ISO timestamp/date to local date string (avoids UTC timezone shift)
      const fmtLocalDate = (ts: string) => {
        const iso = ts.split('T')[0];
        const [y, m, d] = iso.split('-').map(Number);
        return new Date(y, m - 1, d).toLocaleDateString('en-GB');
      };

      const seenInOrders = new Set<string>(orders.map((o) => o.patient_id as string));

      const registerRows: PatientRegisterRow[] = orders.map((o) => {
        const p         = o.patient;
        const age       = p?.age_value != null ? `${p.age_value} ${p.age_unit ?? 'Yrs'}` : '—';
        const sex       = p?.gender
          ? (p.gender === 'male' ? 'M' : p.gender === 'female' ? 'F' : p.gender.charAt(0).toUpperCase())
          : '—';
        const payStatus = o.bill_id ? (billStatusMap[o.bill_id] ?? '—') : '—';
        const payLabel  =
          payStatus === 'paid'      ? 'Paid'
          : payStatus === 'pending'   ? 'Pending'
          : payStatus === 'cancelled' ? 'Cancelled'
          : '—';
        return {
          patientName:    p?.full_name     ?? '—',
          sex,
          age,
          address:        p?.address       ?? '—',
          patientId:      p?.patient_id    ?? '—',
          dateTested:     fmtLocalDate(o.ordered_at),
          testName:       o.test_type?.name           ?? '—',
          result:         o.result_value ?? (o.status === 'pending' ? 'Pending' : '—'),
          referenceRange: o.test_type?.reference_range ?? '—',
          amountCharged:  Number(o.ordered_price ?? 0),
          paymentStatus:  payLabel,
          technician:     o.result_entered_by ? (techMap[o.result_entered_by] ?? '—') : '—',
          phone:          p?.phone ?? '—',
          hasTest:        true,
        };
      });

      // Include patients registered in period who have no test orders
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (patients ?? []).forEach((p: any) => {
        if (!seenInOrders.has(p.id)) {
          const age = p.age_value != null ? `${p.age_value} ${p.age_unit ?? 'Yrs'}` : '—';
          const sex = p.gender
            ? (p.gender === 'male' ? 'M' : p.gender === 'female' ? 'F' : p.gender.charAt(0).toUpperCase())
            : '—';
          registerRows.push({
            patientName:    p.full_name    ?? '—',
            sex,
            age,
            address:        p.address      ?? '—',
            patientId:      p.patient_id   ?? '—',
            dateTested:     fmtLocalDate(p.created_at),
            testName:       '—',
            result:         '—',
            referenceRange: '—',
            amountCharged:  0,
            paymentStatus:  '—',
            technician:     '—',
            phone:          p.phone        ?? '—',
            hasTest:        false,
          });
        }
      });

      // ── Completed count ────────────────────────────────────────
      const completedCount = orders.filter((o) => o.status === 'completed').length;

      // ── Unique patients ────────────────────────────────────────
      const seen = new Set<string>();
      const uniquePatients = orders
        .filter((o) => { if (seen.has(o.patient_id)) return false; seen.add(o.patient_id); return true; })
        .map((o) => ({
          id:         o.patient_id,
          name:       o.patient?.full_name ?? '—',
          patient_id: o.patient?.patient_id ?? '—',
          date:       fmtLocalDate(o.ordered_at),
        }));

      // Include patients registered in period with no orders yet
      (patients ?? []).forEach((p: { id: string; full_name: string; patient_id: string; created_at: string }) => {
        if (!seen.has(p.id)) {
          seen.add(p.id);
          uniquePatients.push({
            id:         p.id,
            name:       p.full_name,
            patient_id: p.patient_id,
            date:       fmtLocalDate(p.created_at),
          });
        }
      });

      setReport({
        summary: {
          totalPatients:    uniquePatients.length,
          totalTests:       orders.length,
          completedResults: completedCount,
          totalRevenue,
          totalExpenses,
          netProfit: totalRevenue - totalExpenses,
        },
        patients: uniquePatients,
        topTests,
        registerRows,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report');
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId]);

  return { report, loading, error, range, fetchReport };
}
