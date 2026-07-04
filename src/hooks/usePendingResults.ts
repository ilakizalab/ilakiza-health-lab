/**
 * usePendingResults — fetches all pending/in-progress test orders grouped by patient.
 * Each PatientPendingGroup contains the patient's details and all their pending tests.
 * Subscribes to Supabase Realtime so the list refreshes automatically when
 * orders are created, updated, or completed.
 *
 * Overdue threshold: 24 hours (not calendar days).
 */
import { useState, useCallback, useEffect, useRef } from 'react';
import { supabase } from '@/db/supabase';
import { useBranch } from '@/contexts/BranchContext';
import { toast } from 'sonner';

/** Tests are considered overdue after this many hours with no result. */
export const OVERDUE_HOURS = 24;

// kept for backward compat with any export references
export const OVERDUE_DAYS = 1;

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PendingTest {
  orderId: string;
  testName: string;
  testCategory: string | null;
  /** Reference range text, e.g. "3.5–5.0 mmol/L" */
  referenceRange: string | null;
  /** Result unit, e.g. "mg/dL" */
  unit: string | null;
  status: 'pending' | 'in_progress';
  orderedAt: string;          // ISO timestamp
  orderedDate: string;        // YYYY-MM-DD
  /** Fractional hours waiting — useful for < 24 h display */
  hoursWaiting: number;
  daysWaiting: number;
  overdue: boolean;
  /** Full name of the technician who ordered this test */
  technicianName: string | null;
}

export interface PatientPendingGroup {
  patientDbId: string;        // patients.id
  patientId: string;          // patients.patient_id (display)
  patientName: string;
  phone: string | null;
  registeredAt: string;       // patients.created_at ISO
  registeredDate: string;     // YYYY-MM-DD
  pendingTests: PendingTest[];
  totalTests: number;
  overdueCount: number;
  /** ISO timestamp of the oldest pending test — used for "oldest first" sort */
  oldestOrderedAt: string;
  /** Date of the oldest pending test (YYYY-MM-DD) */
  oldestOrderedDate: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function hoursAgo(isoTimestamp: string): number {
  const diff = Date.now() - new Date(isoTimestamp).getTime();
  return diff / (1000 * 60 * 60);
}

function isoToDate(iso: string): string {
  return iso.split('T')[0];
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function usePendingResults() {
  const [groups,  setGroups]  = useState<PatientPendingGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const { selectedBranchId } = useBranch();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Fetch pending/in-progress orders with patient, test type, and technician name
      let ordersQuery = supabase
        .from('test_orders')
        .select(`
          id,
          status,
          ordered_at,
          ordered_by,
          patient:patients(id, patient_id, full_name, phone, created_at),
          test_type:test_types(name, category, unit, reference_range)
        `)
        .in('status', ['pending', 'in_progress'])
        .order('ordered_at', { ascending: true });
      if (selectedBranchId) {
        // Include orders for this branch AND orders with no branch set (branch_id IS NULL)
        ordersQuery = ordersQuery.or(`branch_id.eq.${selectedBranchId},branch_id.is.null`);
      }
      const { data: orders, error: ordersErr } = await ordersQuery;

      if (ordersErr) {
        console.error('[usePendingResults] query error:', ordersErr);
        throw ordersErr;
      }

      // Collect unique ordered_by IDs so we can batch-load technician names
      const techIds = [
        ...new Set(
          (orders ?? [])
            .map(r => r.ordered_by as string | null)
            .filter((id): id is string => !!id)
        ),
      ];

      // Batch-fetch profiles for all technicians referenced in this batch
      const techMap = new Map<string, string>();
      if (techIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', techIds);
        (profiles ?? []).forEach(p => {
          if (p.id && p.full_name) techMap.set(p.id as string, p.full_name as string);
        });
      }

      // Group flat rows by patient
      const map = new Map<string, PatientPendingGroup>();

      for (const r of orders ?? []) {
        const patient = r.patient as unknown as {
          id: string; patient_id: string; full_name: string;
          phone: string | null; created_at: string;
        } | null;
        const testType = r.test_type as unknown as {
          name: string; category: string | null;
          unit: string | null; reference_range: string | null;
        } | null;

        if (!patient) continue;

        const hrs  = hoursAgo(r.ordered_at as string);
        const days = Math.floor(hrs / 24);
        const isOverdue = hrs >= OVERDUE_HOURS;

        const test: PendingTest = {
          orderId:        r.id as string,
          testName:       testType?.name ?? 'Unknown Test',
          testCategory:   testType?.category ?? null,
          referenceRange: testType?.reference_range ?? null,
          unit:           testType?.unit ?? null,
          status:         r.status as 'pending' | 'in_progress',
          orderedAt:      r.ordered_at as string,
          orderedDate:    isoToDate(r.ordered_at as string),
          hoursWaiting:   hrs,
          daysWaiting:    days,
          overdue:        isOverdue,
          technicianName: (r.ordered_by ? techMap.get(r.ordered_by as string) : null) ?? null,
        };

        const existing = map.get(patient.id);
        if (existing) {
          existing.pendingTests.push(test);
          existing.totalTests   += 1;
          existing.overdueCount += isOverdue ? 1 : 0;
          if (test.orderedAt < existing.oldestOrderedAt) {
            existing.oldestOrderedAt   = test.orderedAt;
            existing.oldestOrderedDate = test.orderedDate;
          }
        } else {
          map.set(patient.id, {
            patientDbId:      patient.id,
            patientId:        patient.patient_id,
            patientName:      patient.full_name,
            phone:            patient.phone ?? null,
            registeredAt:     patient.created_at,
            registeredDate:   isoToDate(patient.created_at),
            pendingTests:     [test],
            totalTests:       1,
            overdueCount:     isOverdue ? 1 : 0,
            oldestOrderedAt:  test.orderedAt,
            oldestOrderedDate: test.orderedDate,
          });
        }
      }

      // Sort: oldest pending test first
      const sorted = Array.from(map.values()).sort(
        (a, b) => new Date(a.oldestOrderedAt).getTime() - new Date(b.oldestOrderedAt).getTime()
      );

      setGroups(sorted);
    } catch (err) {
      console.error('[usePendingResults] error:', err);
      toast.error('Failed to load pending results');
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId]);

  // Initial fetch
  useEffect(() => { load(); }, [load]);

  // Realtime subscription — re-fetch on any test_orders change
  useEffect(() => {
    const channel = supabase
      .channel('pending-results-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'test_orders' }, () => {
        load();
      })
      .subscribe();

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [load]);

  // Derived totals
  const totalPendingTests    = groups.reduce((s, g) => s + g.totalTests, 0);
  const totalPendingPatients = groups.length;
  const totalOverdueTests    = groups.reduce((s, g) => s + g.overdueCount, 0);

  return {
    groups,
    loading,
    refetch: load,
    totalPendingTests,
    totalPendingPatients,
    totalOverdueTests,
  };
}
