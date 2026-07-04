/**
 * DailyCollectionTab — Daily cash collection report.
 *
 * All four revenue sources from financialEngine (identical logic to Dashboard):
 *   1. Lab Tests    — bills (payment_status='paid', created_at on date)
 *   2. Treatments   — treatment_payments (payment_date = date, amount_paid > 0)
 *   3. Debt Rec.    — other_payments classified as 'Debt Recovery' (not linked to treatment_payments)
 *   4. Other        — drug sales, procedures, injections, misc other_payments (not linked)
 *
 * Dedup: treatment_payments with other_payment_id → those other_payment rows are excluded.
 * Classification: uses classifyServiceType from financialEngine (same as Dashboard/Financial Analysis).
 * Summary totals are derived from the same row data — guaranteed to match Dashboard for the same date.
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import {
  Calendar, RefreshCw, TrendingUp, Receipt,
  Banknote, HandCoins, FlaskConical, Pill,
} from 'lucide-react';
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import { useBranch } from '@/contexts/BranchContext';
import {
  today as tzToday,
  tzDayStart,
  tzDayEnd,
  classifyServiceType,
} from '@/lib/financialEngine';
import type { TreatmentPayment } from '@/types/types';

// ── Types ──────────────────────────────────────────────────────────────────

interface BillRow {
  id: string;
  total_amount: number;
  created_at: string;
  patient_id: string | null;
}

interface OtherPaymentRow {
  id: string;
  payer_name: string | null;
  notes: string | null;
  service_type: string | null;
  amount: number;
  payment_date: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────

const fmt    = (n: number) => 'TZS ' + Math.round(n).toLocaleString();
const fmtNum = (n: number) => Math.round(n).toLocaleString();

const statusLabel = (s: string) =>
  s === 'fully_paid' ? 'Fully Paid' : s === 'partial_payment' ? 'Partial' : 'No Debt';

const statusClass = (s: string) =>
  s === 'fully_paid'
    ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
    : s === 'partial_payment'
    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
    : 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300';

// ── Component ──────────────────────────────────────────────────────────────

export default function DailyCollectionTab() {
  const { selectedBranchId } = useBranch();
  const { paymentVersion }   = useFinancialRefresh();

  const [date, setDate]             = useState(tzToday());
  const [bills, setBills]           = useState<BillRow[]>([]);
  const [treatments, setTreatments] = useState<TreatmentPayment[]>([]);
  const [debtRows, setDebtRows]     = useState<OtherPaymentRow[]>([]);
  const [otherRows, setOtherRows]   = useState<OtherPaymentRow[]>([]);
  const [loading, setLoading]       = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const br = (q: any) => selectedBranchId ? q.eq('branch_id', selectedBranchId) : q;

      const [
        { data: billData,   error: billErr },
        { data: treatData,  error: treatErr },
        { data: otherData,  error: otherErr },
      ] = await Promise.all([
        // 1. Lab Test bills — bills.created_at is timestamptz, use +03:00 boundaries
        br(supabase
          .from('bills')
          .select('id, total_amount, created_at, patient_id')
          .eq('payment_status', 'paid')
          .gte('created_at', tzDayStart(date))
          .lte('created_at', tzDayEnd(date))
          .order('created_at', { ascending: false })),

        // 2. Treatment payments — payment_date is a plain date column
        br(supabase
          .from('treatment_payments')
          .select('*')
          .gt('amount_paid', 0)
          .eq('payment_date', date)
          .order('created_at', { ascending: false })),

        // 3. All other_payments for the date (will be classified + deduped below)
        br(supabase
          .from('other_payments')
          .select('id, payer_name, notes, service_type, amount, payment_date')
          .eq('payment_date', date)
          .order('created_at', { ascending: false })),
      ]);

      if (billErr)   throw billErr;
      if (treatErr)  throw treatErr;
      if (otherErr)  throw otherErr;

      const tList = (Array.isArray(treatData) ? treatData : []) as TreatmentPayment[];

      // Dedup: remove other_payment rows already captured via treatment_payments FK
      const linkedOpIds = new Set(
        tList.map(t => t.other_payment_id).filter(Boolean) as string[],
      );
      const oList = ((Array.isArray(otherData) ? otherData : []) as OtherPaymentRow[])
        .filter(o => !linkedOpIds.has(o.id));

      // Classify using the same function as financialEngine so categories always match
      const debt:  OtherPaymentRow[] = [];
      const other: OtherPaymentRow[] = [];
      for (const o of oList) {
        const label = classifyServiceType(o.service_type);
        if (label === 'Debt Recovery') debt.push(o);
        else other.push(o);
      }

      setBills((Array.isArray(billData) ? billData : []) as BillRow[]);
      setTreatments(tList);
      setDebtRows(debt);
      setOtherRows(other);
    } catch (err: unknown) {
      toast.error('Failed to load: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setLoading(false);
    }
  }, [date, selectedBranchId]);

  useEffect(() => { fetchData(); }, [fetchData, paymentVersion]);

  // ── Totals — same arithmetic as fetchPeriodFinancials ─────────────────────
  const labTotal       = bills.reduce((s, b) => s + Number(b.total_amount ?? 0), 0);
  const treatTotal     = treatments.reduce((s, t) => s + Number(t.amount_paid ?? 0), 0);
  const debtTotal      = debtRows.reduce((s, o) => s + Number(o.amount ?? 0), 0);
  const otherTotal     = otherRows.reduce((s, o) => s + Number(o.amount ?? 0), 0);
  const grandTotal     = labTotal + treatTotal + debtTotal + otherTotal;
  const outstandingTotal = treatments.reduce((s, t) => s + Number(t.balance ?? 0), 0);

  const hasAny = bills.length > 0 || treatments.length > 0 || debtRows.length > 0 || otherRows.length > 0;

  // ── Skeleton helper ───────────────────────────────────────────────────────
  const skeletonRows = (cols: number, count = 3) =>
    Array.from({ length: count }).map((_, i) => (
      <tr key={i} className="border-b border-border">
        {Array.from({ length: cols }).map((__, j) => (
          <td key={j} className="px-4 py-2"><Skeleton className="h-4 w-16 bg-muted" /></td>
        ))}
      </tr>
    ));

  return (
    <div className="space-y-5">

      {/* ── Date picker & refresh ─────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-end gap-3">
        <div className="space-y-1">
          <Label className="text-sm font-normal flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5" /> Collection Date
          </Label>
          <Input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="h-9 w-44"
          />
        </div>
        <Button variant="outline" size="sm" className="h-9 gap-1" onClick={fetchData} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
        <div className="md:ml-auto text-sm text-muted-foreground">
          {new Date(date + 'T00:00:00').toLocaleDateString('en-GB', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
          })}
        </div>
      </div>

      {/* ── Summary Cards ─────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Collected', value: fmt(grandTotal),     icon: Banknote,     color: 'text-primary',      bold: true },
          { label: 'Lab Tests',       value: fmt(labTotal),       icon: FlaskConical, color: 'text-foreground' },
          { label: 'Treatments',      value: fmt(treatTotal),     icon: TrendingUp,   color: 'text-green-600' },
          { label: 'Debt Recovered',  value: fmt(debtTotal),      icon: HandCoins,    color: 'text-blue-600' },
          { label: 'Other Income',    value: fmt(otherTotal),     icon: Pill,         color: 'text-purple-600' },
          { label: 'Outstanding',     value: fmt(outstandingTotal),icon: Receipt,     color: 'text-amber-600' },
        ].map(c => (
          <Card key={c.label} className={`h-full ${c.bold ? 'border-primary/30 bg-primary/5' : ''}`}>
            <CardContent className="pt-4 pb-3 px-4">
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-md bg-muted ${c.color}`}>
                  <c.icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground text-pretty">{c.label}</p>
                  <p className={`text-sm font-bold tabular-nums mt-0.5 ${c.color}`}>{c.value}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* ── Lab Test Bills ────────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-foreground" />
            Lab Test Bills
            {!loading && <Badge variant="secondary" className="text-xs">{bills.length}</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {['Bill ID', 'Date & Time', 'Amount (TZS)'].map(h => (
                    <th key={h} className={`px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap ${h === 'Amount (TZS)' ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading
                  ? skeletonRows(3)
                  : bills.length === 0
                  ? <tr><td colSpan={3} className="px-4 py-8 text-center text-sm text-muted-foreground">No lab test bills paid on this date.</td></tr>
                  : bills.map(b => (
                    <tr key={b.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-2 font-mono text-xs whitespace-nowrap">#{b.id.slice(0, 8).toUpperCase()}</td>
                      <td className="px-4 py-2 text-muted-foreground whitespace-nowrap text-xs">
                        {new Date(b.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums font-semibold whitespace-nowrap">
                        {fmtNum(Number(b.total_amount))}
                      </td>
                    </tr>
                  ))
                }
              </tbody>
              {!loading && bills.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/50">
                    <td colSpan={2} className="px-4 py-2 text-sm font-semibold">Subtotal</td>
                    <td className="px-4 py-2 text-right font-bold tabular-nums whitespace-nowrap text-primary">
                      {fmtNum(labTotal)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ── Treatment & Payment Records ───────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-green-600" />
            Treatment &amp; Payment Records
            {!loading && <Badge variant="secondary" className="text-xs">{treatments.length}</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {['Patient', 'Service', 'Total Cost', 'Paid', 'Balance', 'Status'].map(h => (
                    <th key={h} className={`px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap ${['Total Cost','Paid','Balance'].includes(h) ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading
                  ? skeletonRows(6)
                  : treatments.length === 0
                  ? <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">No treatment payments on this date.</td></tr>
                  : treatments.map(t => (
                    <tr key={t.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-2 whitespace-nowrap font-medium">{t.patient_name}</td>
                      <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{t.service_type}</td>
                      <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">{fmtNum(Number(t.total_cost))}</td>
                      <td className="px-4 py-2 text-right tabular-nums font-semibold whitespace-nowrap text-green-600">{fmtNum(Number(t.amount_paid))}</td>
                      <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap text-amber-600">{fmtNum(Number(t.balance))}</td>
                      <td className="px-4 py-2 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusClass(t.payment_status)}`}>
                          {statusLabel(t.payment_status)}
                        </span>
                      </td>
                    </tr>
                  ))
                }
              </tbody>
              {!loading && treatments.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/50">
                    <td colSpan={2} className="px-4 py-2 text-sm font-semibold">Totals</td>
                    <td className="px-4 py-2 text-right font-bold tabular-nums whitespace-nowrap">
                      {fmtNum(treatments.reduce((s, t) => s + Number(t.total_cost ?? 0), 0))}
                    </td>
                    <td className="px-4 py-2 text-right font-bold tabular-nums whitespace-nowrap text-primary">
                      {fmtNum(treatTotal)}
                    </td>
                    <td className="px-4 py-2 text-right font-bold tabular-nums whitespace-nowrap text-amber-600">
                      {fmtNum(outstandingTotal)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ── Outstanding Debt Collected ────────────────────────────────────── */}
      {(loading || debtRows.length > 0) && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <HandCoins className="h-4 w-4 text-blue-600" />
              Outstanding Debt Collected Today
              {!loading && <Badge variant="secondary" className="text-xs">{debtRows.length}</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    {['Patient / Payer', 'Note', 'Amount (TZS)'].map(h => (
                      <th key={h} className={`px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap ${h === 'Amount (TZS)' ? 'text-right' : 'text-left'}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading
                    ? skeletonRows(3, 2)
                    : debtRows.map(o => (
                      <tr key={o.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2 whitespace-nowrap font-medium">{o.payer_name ?? '—'}</td>
                        <td className="px-4 py-2 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300">
                            {o.service_type ?? 'Debt Recovery'}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums font-semibold whitespace-nowrap text-blue-600">
                          {fmtNum(Number(o.amount))}
                        </td>
                      </tr>
                    ))
                  }
                </tbody>
                {!loading && debtRows.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted/50">
                      <td colSpan={2} className="px-4 py-2 text-sm font-semibold">Subtotal</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-blue-600 whitespace-nowrap">
                        {fmtNum(debtTotal)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Other Collections (Drug Sales, Procedures, Misc) ─────────────── */}
      {(loading || otherRows.length > 0) && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Pill className="h-4 w-4 text-purple-600" />
              Other Collections (Drug Sales, Procedures &amp; Misc)
              {!loading && <Badge variant="secondary" className="text-xs">{otherRows.length}</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    {['Payer', 'Service / Description', 'Amount (TZS)'].map(h => (
                      <th key={h} className={`px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap ${h === 'Amount (TZS)' ? 'text-right' : 'text-left'}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading
                    ? skeletonRows(3, 2)
                    : otherRows.map(o => (
                      <tr key={o.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2 whitespace-nowrap font-medium">{o.payer_name ?? '—'}</td>
                        <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">
                          {o.service_type ?? o.notes ?? '—'}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums font-semibold whitespace-nowrap">
                          {fmtNum(Number(o.amount))}
                        </td>
                      </tr>
                    ))
                  }
                </tbody>
                {!loading && otherRows.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted/50">
                      <td colSpan={2} className="px-4 py-2 text-sm font-semibold">Subtotal</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-primary whitespace-nowrap">
                        {fmtNum(otherTotal)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Grand total footer ────────────────────────────────────────────── */}
      {!loading && hasAny && (
        <div className="flex justify-end">
          <div className="flex items-center gap-4 px-5 py-3 rounded-lg border-2 border-primary/30 bg-primary/5">
            <span className="text-sm font-semibold text-muted-foreground">
              Grand Total Collected on {date}:
            </span>
            <span className="text-xl font-bold text-primary tabular-nums">{fmt(grandTotal)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
