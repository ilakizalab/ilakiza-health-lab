/**
 * RevenueAuditPage — Admin only
 *
 * All revenue sources with granular labels:
 *   Lab Test | Treatment | Drug Sale | Debt Recovery | Injection | Consultation/Procedure | Other Payment
 *
 * Uses fetchAuditReport from financialEngine — same engine as Dashboard & Financial Analysis.
 * Double-counting prevented via other_payment_id FK dedup in the engine.
 */
import { useState, useCallback, useEffect } from 'react';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import AccessDenied from '@/components/common/AccessDenied';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  Receipt, Download, RefreshCw, TrendingUp,
  Stethoscope, FlaskConical, Pill, CreditCard, Syringe, BadgeDollarSign, ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import { isAdmin, canViewFinancials } from '@/lib/permissions';
import {
  fetchAuditReport, monthStart, monthEnd,
  type AuditSourceLabel, type AuditRow,
} from '@/lib/financialEngine';
import type { Branch } from '@/types/types';

interface RevenueRow extends AuditRow {
  branchId: string | null;
}

/** Source badge config — covers all 7 canonical labels */
const SOURCE_STYLE: Record<AuditSourceLabel, { cls: string; label: string }> = {
  'Lab Test':                 { cls: 'bg-primary/10 text-primary',                                               label: 'Lab Test' },
  'Treatment':                { cls: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',         label: 'Treatment' },
  'Drug Sale':                { cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300', label: 'Drug Sale' },
  'Debt Recovery':            { cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',     label: 'Debt Rec.' },
  'Injection':                { cls: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',         label: 'Injection' },
  'Consultation / Procedure': { cls: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300', label: 'Consult/Proc' },
  'Other Payment':            { cls: 'bg-muted text-muted-foreground',                                           label: 'Other' },
};


function fmt(n: number) {
  return 'TZS ' + Math.round(n).toLocaleString('en-TZ');
}
function fmtDate(s: string) {
  return new Date(s.includes('T') ? s : s + 'T00:00:00').toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

export default function RevenueAuditPage() {
  const { profile } = useAuth();
  const { branches } = useBranch();
  const { settings: lab } = useLabSettings();
  const { paymentVersion } = useFinancialRefresh();

  const now = new Date();
  const [dateFrom,     setDateFrom]     = useState(monthStart(now.getFullYear(), now.getMonth() + 1));
  const [dateTo,       setDateTo]       = useState(monthEnd(now.getFullYear(), now.getMonth() + 1));
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [rows,         setRows]         = useState<RevenueRow[]>([]);
  const [subtotals,    setSubtotals]    = useState<Record<string, number>>({});
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [loading,      setLoading]      = useState(false);

  if (!isAdmin(profile?.role) || !canViewFinancials(profile?.role)) return <AccessDenied />;

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const bid = branchFilter === 'all' ? null : branchFilter;
      const report = await fetchAuditReport(dateFrom, dateTo, bid);

      // Map AuditRow → RevenueRow (add branchId alias)
      const mapped: RevenueRow[] = report.rows.map(r => ({ ...r, branchId: r.branch_id }));
      setRows(mapped);
      setTotalRevenue(report.totalRevenue);

      // Build subtotals map from report
      setSubtotals({
        'Lab Test':                 report.labTests,
        'Treatment':                report.treatments,
        'Drug Sale':                report.drugSales,
        'Debt Recovery':            report.debtRecovered,
        'Injection':                report.rows.filter(r => r.source === 'Injection').reduce((s, r) => s + r.amount, 0),
        'Consultation / Procedure': report.rows.filter(r => r.source === 'Consultation / Procedure').reduce((s, r) => s + r.amount, 0),
        'Other Payment':            report.rows.filter(r => r.source === 'Other Payment').reduce((s, r) => s + r.amount, 0),
      });
    } catch (e) {
      toast.error('Failed to load revenue data.');
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, branchFilter]);

  useEffect(() => { fetchData(); }, [fetchData, paymentVersion]);

  // ── Derived totals ────────────────────────────────────────────
  const filtered   = sourceFilter === 'all' ? rows : rows.filter(r => r.source === sourceFilter);
  const grandTotal = sourceFilter === 'all' ? totalRevenue : filtered.reduce((s, r) => s + r.amount, 0);

  const branchName = (bid: string | null) => {
    if (!bid) return '—';
    return (branches as Branch[]).find(b => b.id === bid)?.name ?? bid.slice(0, 8);
  };

  const exportCSV = () => {
    try {
      const header = ['Date', 'Transaction ID', 'Source', 'Description', 'Branch', 'Amount (TZS)'];
      const body = filtered.map(r => [
        r.date, r.id, r.source, `"${r.description}"`, branchName(r.branchId), r.amount,
      ]);
      const csv = [header, ...body].map(row => row.join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href = url;
      a.download = `${lab.lab_name ?? 'revenue'}_audit_${dateFrom}_${dateTo}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('CSV exported');
    } catch { toast.error('Export failed'); }
  };

  // ── Render ────────────────────────────────────────────────────
  return (
    <MainLayout>
      <div className="space-y-4 p-4 md:p-6 max-w-5xl mx-auto">
        <PageHeader
          icon={Receipt}
          title="Revenue Report"
          subtitle="All payment records — treatment, lab tests, medicines & other payments"
          className="mb-0"
        />

        {/* ── Filters ─────────────────────────────────────────── */}
        <Card>
          <CardContent className="pt-4 pb-3">
            <div className="flex flex-wrap gap-3 items-end">
              <div className="space-y-1">
                <Label className="text-xs">From</Label>
                <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="h-8 text-xs w-36" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">To</Label>
                <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="h-8 text-xs w-36" />
              </div>
              {branches.length > 1 && (
                <div className="space-y-1">
                  <Label className="text-xs">Branch</Label>
                  <Select value={branchFilter} onValueChange={setBranchFilter}>
                    <SelectTrigger className="h-8 text-xs w-36"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Branches</SelectItem>
                      {(branches as Branch[]).map(b => (
                        <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1">
                <Label className="text-xs">Source</Label>
                <Select value={sourceFilter} onValueChange={setSourceFilter}>
                  <SelectTrigger className="h-8 text-xs w-36"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Sources</SelectItem>
                    <SelectItem value="Lab Test">Lab Tests</SelectItem>
                    <SelectItem value="Treatment">Treatment</SelectItem>
                    <SelectItem value="Drug Sale">Drug Sales</SelectItem>
                    <SelectItem value="Debt Recovery">Debt Recovery</SelectItem>
                    <SelectItem value="Injection">Injection</SelectItem>
                    <SelectItem value="Consultation / Procedure">Consult / Procedure</SelectItem>
                    <SelectItem value="Other Payment">Other Payments</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2 ml-auto">
                <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={fetchData} disabled={loading}>
                  <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </Button>
                <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={exportCSV} disabled={loading || filtered.length === 0}>
                  <Download className="w-3 h-3" />
                  Export CSV
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── Summary cards ──────────────────────────────────── */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
          {([
            { key: 'Lab Test',                 label: 'Lab Tests',       Icon: FlaskConical },
            { key: 'Treatment',                label: 'Treatments',      Icon: Stethoscope },
            { key: 'Drug Sale',                label: 'Drug Sales',      Icon: Pill },
            { key: 'Debt Recovery',            label: 'Debt Recovered',  Icon: ShieldCheck },
            { key: 'Injection',                label: 'Injections',      Icon: Syringe },
            { key: 'Consultation / Procedure', label: 'Consult/Proc',    Icon: BadgeDollarSign },
            { key: 'Other Payment',            label: 'Other',           Icon: CreditCard },
            { key: '__total__',                label: 'Total Revenue',   Icon: TrendingUp, bold: true },
          ] as { key: string; label: string; Icon: React.ElementType; bold?: boolean }[]).map(c => {
            const value = c.key === '__total__' ? grandTotal : (subtotals[c.key] ?? 0);
            return (
              <Card key={c.label} className={`h-full ${c.bold ? 'border-primary/30 bg-primary/5' : ''}`}>
                <CardContent className="py-3 px-3">
                  <div className="flex items-center gap-1.5 mb-1">
                    <c.Icon className={`h-3.5 w-3.5 shrink-0 ${c.bold ? 'text-primary' : 'text-muted-foreground'}`} />
                    <p className="text-xs text-muted-foreground truncate">{c.label}</p>
                  </div>
                  <p className={`text-sm font-bold tabular-nums whitespace-nowrap ${c.bold ? 'text-primary' : 'text-foreground'}`}>
                    {loading ? '…' : fmt(value)}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* ── Transaction table ──────────────────────────────── */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary" />
              Revenue Transactions
              {!loading && (
                <span className="ml-auto text-xs font-normal text-muted-foreground">
                  {filtered.length} record(s)
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="space-y-2 p-4">
                {[1,2,3,4,5].map(i => <Skeleton key={i} className="h-9 bg-muted" />)}
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-12 space-y-1">
                <p className="text-sm text-muted-foreground">No revenue records for this period.</p>
                <p className="text-xs text-muted-foreground">Try changing the date range or source filter.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/40">
                      <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground whitespace-nowrap">Date</th>
                      <th className="text-left px-3 py-2.5 font-semibold text-muted-foreground whitespace-nowrap">Transaction ID</th>
                      <th className="text-left px-3 py-2.5 font-semibold text-muted-foreground whitespace-nowrap">Source</th>
                      <th className="text-left px-3 py-2.5 font-semibold text-muted-foreground whitespace-nowrap">Description</th>
                      {branches.length > 1 && (
                        <th className="text-left px-3 py-2.5 font-semibold text-muted-foreground whitespace-nowrap">Branch</th>
                      )}
                      <th className="text-right px-4 py-2.5 font-semibold text-muted-foreground whitespace-nowrap">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r, i) => (
                      <tr key={`${r.source}-${r.id}`}
                        className={`border-b border-border/50 last:border-0 ${i % 2 === 0 ? '' : 'bg-muted/20'} hover:bg-muted/40 transition-colors`}>
                        <td className="px-4 py-2 whitespace-nowrap tabular-nums">{fmtDate(r.date)}</td>
                        <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                          {r.id.slice(0, 12).toUpperCase()}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${SOURCE_STYLE[r.source].cls}`}>
                            {SOURCE_STYLE[r.source].label}
                          </span>
                        </td>
                        <td className="px-3 py-2 max-w-[200px] truncate">{r.description}</td>
                        {branches.length > 1 && (
                          <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{branchName(r.branchId)}</td>
                        )}
                        <td className="px-4 py-2 text-right tabular-nums font-semibold text-primary whitespace-nowrap">
                          {fmt(r.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted/40 font-bold">
                      <td className="px-4 py-2.5 text-xs" colSpan={branches.length > 1 ? 5 : 4}>
                        Total Revenue ({filtered.length} transactions)
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-primary whitespace-nowrap text-xs">
                        {fmt(grandTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
