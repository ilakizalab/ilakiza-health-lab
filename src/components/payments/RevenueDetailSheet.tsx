/**
 * RevenueDetailSheet
 *
 * A full-screen slide-over Sheet that shows all revenue transactions for a
 * given date range, split into the same four sources as the Daily Collection
 * tab.  Used by clicking any of the revenue KPI cards on the Dashboard.
 *
 * Query logic is identical to DailyCollectionTab / fetchPeriodFinancials:
 *   1. bills           — timestamptz with +03:00 boundaries
 *   2. treatment_payments — plain date column
 *   3. other_payments  — plain date column, deduplicated + classified via
 *                        classifyServiceType (same as financialEngine)
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { FlaskConical, TrendingUp, HandCoins, Pill, Banknote, Receipt } from 'lucide-react';
import {
  tzDayStart, tzDayEnd, classifyServiceType,
} from '@/lib/financialEngine';
import type { TreatmentPayment } from '@/types/types';

// ── Types ──────────────────────────────────────────────────────────────────

interface BillRow {
  id: string;
  total_amount: number;
  created_at: string;
}

interface OtherRow {
  id: string;
  payer_name: string | null;
  description?: string | null;
  service_type: string | null;
  amount: number;
  payment_date: string;
}

export interface RevenueDetailSheetProps {
  open: boolean;
  onClose: () => void;
  label: string;       // "Today's Revenue", "This Week Revenue" …
  dateFrom: string;    // YYYY-MM-DD
  dateTo: string;      // YYYY-MM-DD
  branchId: string | null;
  isRange?: boolean;   // true when dateFrom ≠ dateTo (adds Date column)
}

// ── Helpers ────────────────────────────────────────────────────────────────

const fmt    = (n: number) => 'TZS ' + Math.round(n).toLocaleString();
const fmtNum = (n: number) => Math.round(n).toLocaleString();

const statusLabel = (s: string) =>
  s === 'fully_paid' ? 'Fully Paid' : s === 'partial_payment' ? 'Partial' : 'Outstanding';

const statusClass = (s: string) =>
  s === 'fully_paid'
    ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
    : s === 'partial_payment'
    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
    : 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300';

const formatShortDate = (s: string) =>
  new Date(s + (s.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short',
  });

function SkeletonRows({ cols, count = 3 }: { cols: number; count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <tr key={i} className="border-b border-border">
          {Array.from({ length: cols }).map((__, j) => (
            <td key={j} className="px-3 py-2">
              <Skeleton className="h-3.5 w-14 bg-muted" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

// ── Section heading ─────────────────────────────────────────────────────────

function SectionTitle({
  icon: Icon, title, count, iconClass, loading,
}: { icon: React.ElementType; title: string; count: number; iconClass: string; loading: boolean }) {
  return (
    <div className="flex items-center gap-2 px-1 mt-4 mb-1">
      <Icon className={`h-4 w-4 ${iconClass}`} />
      <span className="text-sm font-semibold">{title}</span>
      {!loading && <Badge variant="secondary" className="text-xs">{count}</Badge>}
    </div>
  );
}

// ── Component ──────────────────────────────────────────────────────────────

export default function RevenueDetailSheet({
  open, onClose, label, dateFrom, dateTo, branchId, isRange = false,
}: RevenueDetailSheetProps) {
  const [bills, setBills]         = useState<BillRow[]>([]);
  const [treatments, setTreatments] = useState<TreatmentPayment[]>([]);
  const [debtRows, setDebtRows]   = useState<OtherRow[]>([]);
  const [otherRows, setOtherRows] = useState<OtherRow[]>([]);
  const [loading, setLoading]     = useState(false);

  const fetchData = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const br = (q: any) => branchId ? q.eq('branch_id', branchId) : q;

      const [
        { data: billData,  error: billErr },
        { data: treatData, error: treatErr },
        { data: otherData, error: otherErr },
      ] = await Promise.all([
        br(supabase
          .from('bills')
          .select('id, total_amount, created_at')
          .eq('payment_status', 'paid')
          .gte('created_at', tzDayStart(dateFrom))
          .lte('created_at', tzDayEnd(dateTo))
          .order('created_at', { ascending: false })),

        br(supabase
          .from('treatment_payments')
          .select('*')
          .gt('amount_paid', 0)
          .gte('payment_date', dateFrom)
          .lte('payment_date', dateTo)
          .order('payment_date', { ascending: false })),

        br(supabase
          .from('other_payments')
          .select('id, payer_name, service_type, amount, payment_date')
          .gte('payment_date', dateFrom)
          .lte('payment_date', dateTo)
          .order('payment_date', { ascending: false })),
      ]);

      if (billErr)  throw billErr;
      if (treatErr) throw treatErr;
      if (otherErr) throw otherErr;

      const tList = (Array.isArray(treatData) ? treatData : []) as TreatmentPayment[];

      const linkedOpIds = new Set(
        tList.map(t => t.other_payment_id).filter(Boolean) as string[],
      );
      const oList = ((Array.isArray(otherData) ? otherData : []) as OtherRow[])
        .filter(o => !linkedOpIds.has(o.id));

      const debt: OtherRow[]  = [];
      const other: OtherRow[] = [];
      for (const o of oList) {
        const label2 = classifyServiceType(o.service_type);
        if (label2 === 'Debt Recovery') debt.push(o);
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
  }, [open, dateFrom, dateTo, branchId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Totals
  const labTotal   = bills.reduce((s, b) => s + Number(b.total_amount ?? 0), 0);
  const treatTotal = treatments.reduce((s, t) => s + Number(t.amount_paid ?? 0), 0);
  const debtTotal  = debtRows.reduce((s, o) => s + Number(o.amount ?? 0), 0);
  const otherTotal = otherRows.reduce((s, o) => s + Number(o.amount ?? 0), 0);
  const grandTotal = labTotal + treatTotal + debtTotal + otherTotal;
  const outstandingTotal = treatments.reduce((s, t) => s + Number(t.balance ?? 0), 0);

  const hasAny = bills.length > 0 || treatments.length > 0 || debtRows.length > 0 || otherRows.length > 0;

  const periodLabel = isRange
    ? `${formatShortDate(dateFrom)} – ${formatShortDate(dateTo)}`
    : formatShortDate(dateFrom);

  return (
    <Sheet open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <SheetContent
        side="right"
        className="w-full max-w-[calc(100%-2rem)] sm:max-w-2xl md:max-w-3xl overflow-y-auto p-0"
      >
        {/* ── Header ──────────────────────────────────────────────── */}
        <SheetHeader className="px-5 pt-5 pb-3 border-b border-border sticky top-0 bg-background z-10">
          <SheetTitle className="text-base font-bold flex items-center gap-2 text-balance">
            <Banknote className="h-4 w-4 text-primary shrink-0" />
            {label}
          </SheetTitle>
          <p className="text-xs text-muted-foreground">{periodLabel}</p>
        </SheetHeader>

        <div className="px-5 pb-6 space-y-1">
          {/* ── Summary pills ──────────────────────────────────── */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2 pt-4 pb-2">
            {[
              { lbl: 'Total Collected', val: fmt(grandTotal),     cls: 'text-primary',     bold: true },
              { lbl: 'Lab Tests',       val: fmt(labTotal),       cls: 'text-foreground' },
              { lbl: 'Treatments',      val: fmt(treatTotal),     cls: 'text-green-600' },
              { lbl: 'Debt Recovered',  val: fmt(debtTotal),      cls: 'text-blue-600' },
              { lbl: 'Other Income',    val: fmt(otherTotal),     cls: 'text-purple-600' },
              { lbl: 'Outstanding',     val: fmt(outstandingTotal), cls: 'text-amber-600' },
            ].map(c => (
              <div key={c.lbl} className={`flex flex-col rounded-lg px-3 py-2 ${c.bold ? 'border-2 border-primary/30 bg-primary/5' : 'border border-border bg-muted/30'}`}>
                <span className="text-[10px] text-muted-foreground">{c.lbl}</span>
                <span className={`text-sm font-bold tabular-nums ${c.cls}`}>{loading ? '—' : c.val}</span>
              </div>
            ))}
          </div>

          {/* ── Lab Test Bills ────────────────────────────────── */}
          <SectionTitle icon={FlaskConical} title="Lab Test Bills" count={bills.length} iconClass="text-foreground" loading={loading} />
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm min-w-max">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {isRange && <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Date</th>}
                  <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Bill ID</th>
                  <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-right whitespace-nowrap">Amount (TZS)</th>
                </tr>
              </thead>
              <tbody>
                {loading ? <SkeletonRows cols={isRange ? 3 : 2} /> : bills.length === 0
                  ? <tr><td colSpan={isRange ? 3 : 2} className="px-3 py-6 text-center text-xs text-muted-foreground">No lab bills for this period.</td></tr>
                  : bills.map(b => (
                    <tr key={b.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                      {isRange && <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{formatShortDate(b.created_at.slice(0, 10))}</td>}
                      <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">#{b.id.slice(0, 8).toUpperCase()}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold whitespace-nowrap">{fmtNum(Number(b.total_amount))}</td>
                    </tr>
                  ))
                }
              </tbody>
              {!loading && bills.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/50">
                    <td colSpan={isRange ? 2 : 1} className="px-3 py-2 text-xs font-semibold">Subtotal</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums whitespace-nowrap text-primary">{fmtNum(labTotal)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* ── Treatment Payments ───────────────────────────── */}
          <SectionTitle icon={TrendingUp} title="Treatment & Payment Records" count={treatments.length} iconClass="text-green-600" loading={loading} />
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm min-w-max">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {isRange && <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Date</th>}
                  <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Patient</th>
                  <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Service</th>
                  <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-right whitespace-nowrap">Cost</th>
                  <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-right whitespace-nowrap">Paid</th>
                  <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-right whitespace-nowrap">Balance</th>
                  <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody>
                {loading ? <SkeletonRows cols={isRange ? 7 : 6} /> : treatments.length === 0
                  ? <tr><td colSpan={isRange ? 7 : 6} className="px-3 py-6 text-center text-xs text-muted-foreground">No treatment payments for this period.</td></tr>
                  : treatments.map(t => (
                    <tr key={t.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                      {isRange && <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{formatShortDate(t.payment_date)}</td>}
                      <td className="px-3 py-2 font-medium whitespace-nowrap">{t.patient_name}</td>
                      <td className="px-3 py-2 text-muted-foreground whitespace-nowrap text-xs">{t.service_type}</td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{fmtNum(Number(t.total_cost))}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold whitespace-nowrap text-green-600">{fmtNum(Number(t.amount_paid))}</td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-amber-600">{fmtNum(Number(t.balance))}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium ${statusClass(t.payment_status)}`}>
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
                    <td colSpan={isRange ? 4 : 3} className="px-3 py-2 text-xs font-semibold">Subtotal</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums whitespace-nowrap text-primary">{fmtNum(treatTotal)}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums whitespace-nowrap text-amber-600">{fmtNum(outstandingTotal)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* ── Debt Recovered ───────────────────────────────── */}
          {(loading || debtRows.length > 0) && (
            <>
              <SectionTitle icon={HandCoins} title="Debt Recovered" count={debtRows.length} iconClass="text-blue-600" loading={loading} />
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm min-w-max">
                  <thead>
                    <tr className="border-b border-border bg-muted/40">
                      {isRange && <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Date</th>}
                      <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Patient / Payer</th>
                      <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Note</th>
                      <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-right whitespace-nowrap">Amount (TZS)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? <SkeletonRows cols={isRange ? 4 : 3} count={2} /> : debtRows.map(o => (
                      <tr key={o.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                        {isRange && <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{formatShortDate(o.payment_date)}</td>}
                        <td className="px-3 py-2 font-medium whitespace-nowrap">{o.payer_name ?? '—'}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300">
                            {o.service_type ?? 'Debt Recovery'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold whitespace-nowrap text-blue-600">{fmtNum(Number(o.amount))}</td>
                      </tr>
                    ))}
                  </tbody>
                  {!loading && debtRows.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-border bg-muted/50">
                        <td colSpan={isRange ? 3 : 2} className="px-3 py-2 text-xs font-semibold">Subtotal</td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums text-blue-600 whitespace-nowrap">{fmtNum(debtTotal)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </>
          )}

          {/* ── Other Collections ────────────────────────────── */}
          {(loading || otherRows.length > 0) && (
            <>
              <SectionTitle icon={Pill} title="Other Collections (Drug Sales, Procedures & Misc)" count={otherRows.length} iconClass="text-purple-600" loading={loading} />
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm min-w-max">
                  <thead>
                    <tr className="border-b border-border bg-muted/40">
                      {isRange && <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Date</th>}
                      <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Payer</th>
                      <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-left whitespace-nowrap">Service</th>
                      <th className="px-3 py-2 text-xs font-medium text-muted-foreground text-right whitespace-nowrap">Amount (TZS)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? <SkeletonRows cols={isRange ? 4 : 3} count={2} /> : otherRows.map(o => (
                      <tr key={o.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                        {isRange && <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{formatShortDate(o.payment_date)}</td>}
                        <td className="px-3 py-2 font-medium whitespace-nowrap">{o.payer_name ?? '—'}</td>
                        <td className="px-3 py-2 text-muted-foreground whitespace-nowrap text-xs">{o.service_type ?? '—'}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold whitespace-nowrap">{fmtNum(Number(o.amount))}</td>
                      </tr>
                    ))}
                  </tbody>
                  {!loading && otherRows.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-border bg-muted/50">
                        <td colSpan={isRange ? 3 : 2} className="px-3 py-2 text-xs font-semibold">Subtotal</td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums text-primary whitespace-nowrap">{fmtNum(otherTotal)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </>
          )}

          {/* ── Grand total bar ─────────────────────────────── */}
          {!loading && hasAny && (
            <div className="flex justify-end pt-4">
              <div className="flex items-center gap-4 px-5 py-3 rounded-lg border-2 border-primary/30 bg-primary/5">
                <Receipt className="h-4 w-4 text-primary shrink-0" />
                <span className="text-sm font-semibold text-muted-foreground">Grand Total:</span>
                <span className="text-xl font-bold text-primary tabular-nums">{fmt(grandTotal)}</span>
              </div>
            </div>
          )}

          {!loading && !hasAny && (
            <div className="py-16 text-center text-sm text-muted-foreground">
              No revenue recorded for this period.
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
