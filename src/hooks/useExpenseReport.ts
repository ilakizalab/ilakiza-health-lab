/**
 * useExpenseReport — fetches expense rows with recorder name and
 * computes daily / weekly / monthly / custom aggregates.
 */
import { useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { useBranch } from '@/contexts/BranchContext';
import { toast } from 'sonner';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ExpenseReportRow {
  id: string;
  expense_date: string;   // YYYY-MM-DD
  category: string;
  description: string;
  amount: number;
  notes: string | null;
  recorded_by: string;    // full_name from profiles, or 'System'
  created_at: string;
}

export interface ExpenseSummary {
  totalExpenses: number;
  totalRecords: number;
  byCategory: { category: string; total: number; count: number }[];
}

export type ReportPeriod = 'daily' | 'weekly' | 'monthly' | 'custom';

// ── Date helpers ──────────────────────────────────────────────────────────────

export function todayISO(): string {
  return new Date().toISOString().split('T')[0];
}

export function weekRangeISO(): { from: string; to: string } {
  const now = new Date();
  const day = now.getDay(); // 0=Sun
  const diffToMon = (day === 0 ? -6 : 1 - day);
  const mon = new Date(now);
  mon.setDate(now.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return {
    from: mon.toISOString().split('T')[0],
    to:   sun.toISOString().split('T')[0],
  };
}

export function monthRangeISO(): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth() + 1;
  const mm = String(m).padStart(2, '0');
  const lastDay = new Date(y, m, 0).getDate();
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${lastDay}` };
}

export function periodLabel(period: ReportPeriod, from: string, to: string): string {
  const fmt = (d: string) => {
    const [y, mo, day] = d.split('-');
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `${day} ${months[Number(mo)-1]} ${y}`;
  };
  if (period === 'daily')   return `Daily Report — ${fmt(from)}`;
  if (period === 'weekly')  return `Weekly Report — ${fmt(from)} to ${fmt(to)}`;
  if (period === 'monthly') return `Monthly Report — ${fmt(from)} to ${fmt(to)}`;
  return `Custom Report — ${fmt(from)} to ${fmt(to)}`;
}

// ── Summary computation ───────────────────────────────────────────────────────

export function computeExpenseSummary(rows: ExpenseReportRow[]): ExpenseSummary {
  const totalExpenses = rows.reduce((s, r) => s + Number(r.amount), 0);
  const totalRecords  = rows.length;
  const catMap = new Map<string, { total: number; count: number }>();
  rows.forEach(r => {
    const prev = catMap.get(r.category) ?? { total: 0, count: 0 };
    catMap.set(r.category, { total: prev.total + Number(r.amount), count: prev.count + 1 });
  });
  const byCategory = Array.from(catMap.entries())
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.total - a.total);
  return { totalExpenses, totalRecords, byCategory };
}

// ── Money formatter ───────────────────────────────────────────────────────────

export function fmtExpenseMoney(n: number): string {
  return `TZS ${Number(n).toLocaleString()}`;
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useExpenseReport() {
  const { selectedBranchId } = useBranch();
  const [rows, setRows]       = useState<ExpenseReportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [period, setPeriod]   = useState<ReportPeriod>('daily');

  const today = todayISO();
  const weekRange  = weekRangeISO();
  const monthRange = monthRangeISO();

  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo,   setDateTo]   = useState(today);

  const fetch = useCallback(async (from: string, to: string) => {
    setLoading(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const br = (q: any) => selectedBranchId ? q.eq('branch_id', selectedBranchId) : q;
      const { data, error } = await br(supabase
        .from('expenses')
        .select('id, category, description, amount, expense_date, notes, created_by, created_at, profiles!expenses_created_by_fkey(full_name)')
        .gte('expense_date', from)
        .lte('expense_date', to)
        .order('expense_date', { ascending: false })
        .order('created_at',   { ascending: false }));

      if (error) throw error;

      const mapped: ExpenseReportRow[] = (data ?? []).map((r: Record<string, unknown>) => {
        // Supabase returns the joined relation as an array; handle both shapes defensively
        const prof = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
        return {
          id:           r.id as string,
          expense_date: r.expense_date as string,
          category:     r.category as string,
          description:  r.description as string,
          amount:       Number(r.amount),
          notes:        (r.notes as string | null),
          recorded_by:  (prof as { full_name: string | null } | null)?.full_name ?? 'System',
          created_at:   r.created_at as string,
        };
      });

      setRows(mapped);
    } catch {
      toast.error('Failed to load expense report');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId]);

  const loadPeriod = useCallback((p: ReportPeriod, customFrom?: string, customTo?: string) => {
    setPeriod(p);
    let from = today, to = today;
    if (p === 'daily')        { from = today;               to = today; }
    else if (p === 'weekly')  { from = weekRange.from;      to = weekRange.to; }
    else if (p === 'monthly') { from = monthRange.from;     to = monthRange.to; }
    else if (p === 'custom')  { from = customFrom ?? today; to = customTo ?? today; }
    setDateFrom(from);
    setDateTo(to);
    fetch(from, to);
  }, [today, weekRange.from, weekRange.to, monthRange.from, monthRange.to, fetch]);

  return {
    rows, loading, period, dateFrom, dateTo,
    setDateFrom, setDateTo,
    loadPeriod, refetch: () => fetch(dateFrom, dateTo),
  };
}
