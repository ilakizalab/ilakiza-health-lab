/**
 * FinancialDebugPanel — Admin-only revenue & expense audit tool.
 *
 * Shows:
 *  • Revenue Audit: every paid bill + other payment for the period
 *  • Expense Audit: every expense record for the period
 *  • Formula used: Net Profit = Total Revenue − Total Expenses
 *  • Side-by-side comparison of Dashboard MTD vs Full-Month figures
 *    to explain why they legitimately differ (date range, not a bug)
 */

import { useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Bug, ChevronDown, ChevronUp, RefreshCw, Receipt, TrendingDown, DollarSign, Info,
} from 'lucide-react';
import {
  fetchAuditReport,
  currentMonthStart, monthEnd,
  today as engineToday,
  type AuditReport,
} from '@/lib/financialEngine';

interface Props {
  branchId: string | null;
}

function fmt(n: number) {
  return 'TZS ' + Math.round(n).toLocaleString('en-TZ');
}

function fmtDate(s: string) {
  return new Date(s.includes('T') ? s : s + 'T00:00:00').toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

export default function FinancialDebugPanel({ branchId }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const todayStr   = engineToday();
  const monthFrom  = currentMonthStart();
  const now        = new Date();
  const fullMonthTo = monthEnd(now.getFullYear(), now.getMonth() + 1);

  const [mtdReport,  setMtdReport]  = useState<AuditReport | null>(null);
  const [fullReport, setFullReport] = useState<AuditReport | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mtd, full] = await Promise.all([
        fetchAuditReport(monthFrom, todayStr, branchId),
        fetchAuditReport(monthFrom, fullMonthTo, branchId),
      ]);
      setMtdReport(mtd);
      setFullReport(full);
    } finally {
      setLoading(false);
    }
  }, [branchId, monthFrom, todayStr, fullMonthTo]);

  const handleOpen = () => {
    setOpen(o => {
      if (!o) load();
      return !o;
    });
  };

  // Gap rows: bills/payments that fall AFTER today but within the full month
  const gapRows     = fullReport?.rows.filter(r => r.date > todayStr) ?? [];
  const gapExpenses = fullReport?.expenses.filter(e => e.expense_date > todayStr) ?? [];
  const gapRevenue  = gapRows.reduce((s, r) => s + Number(r.amount), 0);
  const gapExpTotal = gapExpenses.reduce((s, r) => s + Number(r.amount), 0);
  const gapProfit   = gapRevenue - gapExpTotal;

  return (
    <Card className="border-2 border-dashed border-yellow-400 dark:border-yellow-600 bg-yellow-50/40 dark:bg-yellow-950/20">
      <CardHeader className="pb-2 cursor-pointer select-none" onClick={handleOpen}>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm font-bold flex items-center gap-2 text-yellow-700 dark:text-yellow-400">
            <Bug className="w-4 h-4" />
            Financial Debug Panel
            <span className="text-[10px] font-normal bg-yellow-200 dark:bg-yellow-800 text-yellow-800 dark:text-yellow-200 px-1.5 py-0.5 rounded">Admin Only</span>
          </CardTitle>
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 shrink-0" onClick={handleOpen}>
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </Button>
        </div>
        {!open && (
          <p className="text-xs text-muted-foreground mt-1">
            Audit every revenue & expense transaction. Explains why Dashboard MTD ≠ Financial Analysis full-month.
          </p>
        )}
      </CardHeader>

      {open && (
        <CardContent className="space-y-5">
          {/* Reload */}
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Showing data for <strong>{fmtDate(monthFrom)}</strong> — <strong>{fmtDate(fullMonthTo)}</strong>
            </p>
            <Button variant="outline" size="sm" className="gap-1.5 h-7 text-xs" onClick={load} disabled={loading}>
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>

          {loading && (
            <div className="space-y-2">
              {[1,2,3].map(i => <Skeleton key={i} className="h-8 bg-muted" />)}
            </div>
          )}

          {!loading && mtdReport && fullReport && (
            <>
              {/* ── Formula explanation ─────────────────────────────── */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-1.5">
                <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" /> Profit Formula (used everywhere)
                </p>
                <p className="text-xs font-mono bg-muted rounded px-3 py-2 text-foreground">
                  Net Profit = (Lab Tests + Treatments + Drug Sales + Debt Recovered + Other Payments) − Expenses
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Revenue tables: <code className="text-xs">bills</code> (paid) + <code className="text-xs">treatment_payments</code> + <code className="text-xs">other_payments</code> (deduped via other_payment_id FK)
                  <br />Expense table: <code className="text-xs">expenses</code>
                </p>
              </div>

              {/* ── Side-by-side comparison ─────────────────────────── */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                <p className="text-xs font-bold text-foreground">
                  Why Dashboard ≠ Financial Analysis
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs whitespace-nowrap">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left py-1.5 pr-4 text-muted-foreground font-medium">Metric</th>
                        <th className="text-right py-1.5 px-3 text-muted-foreground font-medium">
                          Dashboard MTD<br />
                          <span className="font-normal text-[10px]">{fmtDate(monthFrom)} → {fmtDate(todayStr)}</span>
                        </th>
                        <th className="text-right py-1.5 px-3 text-muted-foreground font-medium">
                          Financial Analysis<br />
                          <span className="font-normal text-[10px]">Full month</span>
                        </th>
                        <th className="text-right py-1.5 pl-3 text-muted-foreground font-medium">Δ Gap</th>
                      </tr>
                    </thead>
                    <tbody>
                      {([
                        ['Lab Tests',          mtdReport.labTests,      fullReport.labTests],
                        ['Treatments',         mtdReport.treatments,    fullReport.treatments],
                        ['Drug Sales',         mtdReport.drugSales,     fullReport.drugSales],
                        ['Debt Recovered',     mtdReport.debtRecovered, fullReport.debtRecovered],
                        ['Other Payments',     mtdReport.otherPayments, fullReport.otherPayments],
                        ['Total Revenue',      mtdReport.totalRevenue,  fullReport.totalRevenue],
                        ['Total Expenses',     mtdReport.totalExpenses, fullReport.totalExpenses],
                        ['Net Profit',         mtdReport.profit,        fullReport.profit],
                      ] as [string, number, number][]).map(([label, mtd, full]) => {
                        const delta = full - mtd;
                        return (
                          <tr key={label} className="border-b border-border/50 last:border-0 last:font-bold">
                            <td className="py-1.5 pr-4 text-foreground">{label}</td>
                            <td className="text-right py-1.5 px-3 tabular-nums text-foreground">{fmt(mtd)}</td>
                            <td className="text-right py-1.5 px-3 tabular-nums text-foreground">{fmt(full)}</td>
                            <td className={`text-right py-1.5 pl-3 tabular-nums font-semibold ${delta !== 0 ? 'text-yellow-600 dark:text-yellow-400' : 'text-muted-foreground'}`}>
                              {delta !== 0 ? (delta > 0 ? '+' : '') + fmt(delta) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {(gapRows.length > 0 || gapExpenses.length > 0) ? (
                  <div className="rounded bg-yellow-100 dark:bg-yellow-900/40 border border-yellow-300 dark:border-yellow-700 px-3 py-2 text-[11px] text-yellow-800 dark:text-yellow-300 space-y-0.5">
                    <p className="font-semibold">Gap explanation — transactions dated after today ({fmtDate(todayStr)}):</p>
                    {gapRows.length > 0    && <p>• {gapRows.length} revenue transaction(s) totalling {fmt(gapRevenue)}</p>}
                    {gapExpenses.length > 0 && <p>• {gapExpenses.length} expense(s) totalling {fmt(gapExpTotal)}</p>}
                    <p className="font-semibold mt-1">Net gap on profit: {fmt(gapProfit)} — this is the exact TZS difference you see.</p>
                    <p className="text-[10px] opacity-80 mt-0.5">This is expected behaviour: Dashboard shows MTD (up to today), Financial Analysis shows the complete calendar month including future-dated records.</p>
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    No future-dated transactions found this month — Dashboard and Financial Analysis should match exactly.
                  </p>
                )}
              </div>

              {/* ── Revenue Audit ───────────────────────────────────── */}
              <div className="rounded-lg border border-border bg-card overflow-hidden">
                <div className="px-4 py-2.5 bg-muted/50 border-b border-border flex items-center gap-2">
                  <Receipt className="w-3.5 h-3.5 text-primary" />
                  <span className="text-xs font-bold">Revenue Audit — Full Month</span>
                  <span className="ml-auto text-xs font-bold text-primary">{fmt(fullReport.totalRevenue)}</span>
                </div>
                <div className="px-4 py-2 text-[11px] text-muted-foreground font-medium border-b border-border grid grid-cols-[1fr_auto_auto] gap-2">
                  <span>Source / Date</span><span>Type</span><span className="text-right">Amount</span>
                </div>
                <div className="max-h-56 overflow-y-auto">
                  {fullReport.rows.length === 0 && (
                    <p className="text-xs text-muted-foreground px-4 py-3">No revenue records this month.</p>
                  )}
                  {fullReport.rows.map(r => (
                    <div key={r.id} className={`grid grid-cols-[1fr_auto_auto] gap-2 px-4 py-1.5 text-xs border-b border-border/40 last:border-0 ${r.date > todayStr ? 'bg-yellow-50/60 dark:bg-yellow-950/20' : ''}`}>
                      <span className="text-foreground truncate">{fmtDate(r.date)}{r.date > todayStr ? ' ⚠' : ''} — {r.description}</span>
                      <span className="text-muted-foreground whitespace-nowrap">{r.source}</span>
                      <span className="text-right tabular-nums font-medium text-primary whitespace-nowrap">{fmt(r.amount)}</span>
                    </div>
                  ))}
                </div>
                <div className="px-4 py-2 border-t border-border bg-muted/30 grid grid-cols-3 gap-2 text-[11px] font-bold">
                  <span>Lab: {fmt(fullReport.labTests)}</span>
                  <span>Treat: {fmt(fullReport.treatments)}</span>
                  <span className="text-right text-primary">Total: {fmt(fullReport.totalRevenue)}</span>
                </div>
                <div className="px-4 py-1.5 bg-muted/20 border-t border-border/40 grid grid-cols-3 gap-2 text-[11px] text-muted-foreground">
                  <span>Drugs: {fmt(fullReport.drugSales)}</span>
                  <span>Debt: {fmt(fullReport.debtRecovered)}</span>
                  <span className="text-right">Other: {fmt(fullReport.otherPayments)}</span>
                </div>
              </div>

              {/* ── Expense Audit ────────────────────────────────────── */}
              <div className="rounded-lg border border-border bg-card overflow-hidden">
                <div className="px-4 py-2.5 bg-muted/50 border-b border-border flex items-center gap-2">
                  <TrendingDown className="w-3.5 h-3.5 text-destructive" />
                  <span className="text-xs font-bold">Expense Audit — Full Month</span>
                  <span className="ml-auto text-xs font-bold text-destructive">{fmt(fullReport.totalExpenses)}</span>
                </div>
                <div className="px-4 py-2 text-[11px] text-muted-foreground font-medium border-b border-border grid grid-cols-[1fr_auto_auto] gap-2">
                  <span>Date / Category</span><span></span><span className="text-right">Amount</span>
                </div>
                <div className="max-h-56 overflow-y-auto">
                  {fullReport.expenses.length === 0 && (
                    <p className="text-xs text-muted-foreground px-4 py-3">No expenses recorded this month.</p>
                  )}
                  {fullReport.expenses.map(e => (
                    <div key={e.id} className={`grid grid-cols-[1fr_auto_auto] gap-2 px-4 py-1.5 text-xs border-b border-border/40 last:border-0 ${e.expense_date > todayStr ? 'bg-yellow-50/60 dark:bg-yellow-950/20' : ''}`}>
                      <span className="text-foreground">{fmtDate(e.expense_date)}{e.expense_date > todayStr ? ' ⚠' : ''} {e.description ? `— ${e.description}` : ''}</span>
                      <span className="text-muted-foreground capitalize">{e.category}</span>
                      <span className="text-right tabular-nums font-medium text-destructive">{fmt(Number(e.amount))}</span>
                    </div>
                  ))}
                </div>
                <div className="px-4 py-2 border-t border-border bg-muted/30 flex items-center justify-between text-xs font-bold">
                  <span>{fullReport.expenses.length} record(s)</span>
                  <span className="text-destructive">{fmt(fullReport.totalExpenses)}</span>
                </div>
              </div>

              {/* ── Profit Summary ───────────────────────────────────── */}
              <div className="rounded-lg border border-border bg-card p-4">
                <p className="text-xs font-bold flex items-center gap-1.5 mb-3">
                  <DollarSign className="w-3.5 h-3.5" /> Profit Calculation Summary
                </p>
                <div className="space-y-1.5 text-xs">
                  {[
                    { label: 'Lab Tests',              value: fullReport.labTests,       color: 'text-primary' },
                    { label: 'Treatments',             value: fullReport.treatments,     color: 'text-primary' },
                    { label: 'Drug Sales',             value: fullReport.drugSales,      color: 'text-primary' },
                    { label: 'Debt Recovered',         value: fullReport.debtRecovered,  color: 'text-primary' },
                    { label: 'Other Payments',         value: fullReport.otherPayments,  color: 'text-primary' },
                    { label: 'Total Revenue',          value: fullReport.totalRevenue,   color: 'text-primary', bold: true },
                    { label: 'Total Expenses',         value: -fullReport.totalExpenses, color: 'text-destructive', bold: true },
                    { label: 'Net Profit',             value: fullReport.profit,         color: fullReport.profit >= 0 ? 'text-primary' : 'text-destructive', bold: true, separator: true },
                  ].map(row => (
                    <div key={row.label}>
                      {row.separator && <div className="border-t border-border my-1" />}
                      <div className="flex justify-between items-center">
                        <span className={`${row.bold ? 'font-bold text-foreground' : 'text-muted-foreground'}`}>{row.label}</span>
                        <span className={`tabular-nums font-semibold ${row.color}`}>
                          {row.value < 0 ? '−' : ''}{fmt(Math.abs(row.value))}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <p className="text-[10px] text-muted-foreground">
                ⚠ = future-dated record (after today). These appear in Financial Analysis (full month) but NOT in Dashboard MTD, creating a visible difference. This is expected — not a bug.
              </p>
            </>
          )}
        </CardContent>
      )}
    </Card>
  );
}
