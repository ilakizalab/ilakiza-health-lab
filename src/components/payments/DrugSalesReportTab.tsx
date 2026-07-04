/**
 * DrugSalesReportTab — Drug sales report with daily / weekly / monthly filters.
 * Reads from drug_sales + drug_sale_items, branch-scoped.
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { FileText, TrendingUp, Package, Users, RefreshCw, Search } from 'lucide-react';
import { useBranch } from '@/contexts/BranchContext';
import type { DrugSale, DrugSaleItem } from '@/types/types';

type Period = 'daily' | 'weekly' | 'monthly' | 'custom';

interface SaleRow extends DrugSale { items: DrugSaleItem[] }

const fmt = (n: number) => 'TZS ' + Math.round(n).toLocaleString();

function todayStr()     { return new Date().toISOString().split('T')[0]; }
function weekStart()    {
  const d = new Date(); d.setDate(d.getDate() - d.getDay() + 1);
  return d.toISOString().split('T')[0];
}
function monthStart()   {
  const d = new Date(); d.setDate(1);
  return d.toISOString().split('T')[0];
}

interface Summary { totalRevenue: number; totalSales: number; totalDrugs: number; uniquePatients: number }

function computeSummary(sales: SaleRow[]): Summary {
  return {
    totalRevenue:   sales.reduce((s, r) => s + Number(r.total_amount), 0),
    totalSales:     sales.length,
    totalDrugs:     sales.reduce((s, r) => s + (r.items ?? []).reduce((ss, it) => ss + it.quantity, 0), 0),
    uniquePatients: new Set(sales.map(r => r.patient_name)).size,
  };
}

export default function DrugSalesReportTab() {
  const { selectedBranchId } = useBranch();

  const [period, setPeriod]           = useState<Period>('monthly');
  const [customFrom, setCustomFrom]   = useState(() => monthStart());
  const [customTo,   setCustomTo]     = useState(() => todayStr());
  const [sales,      setSales]        = useState<SaleRow[]>([]);
  const [loading,    setLoading]      = useState(false);
  const [search,     setSearch]       = useState('');

  // Derive date range from period
  const dateRange = useCallback((): { from: string; to: string } => {
    const to = todayStr();
    if (period === 'daily')   return { from: to, to };
    if (period === 'weekly')  return { from: weekStart(), to };
    if (period === 'monthly') return { from: monthStart(), to };
    return { from: customFrom, to: customTo };
  }, [period, customFrom, customTo]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const { from, to } = dateRange();
      let q = supabase
        .from('drug_sales')
        .select('*, items:drug_sale_items(*)')
        .gte('sale_date', from)
        .lte('sale_date', to)
        .order('sale_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
      const { data, error } = await q;
      if (error) throw error;
      setSales(Array.isArray(data) ? (data as SaleRow[]) : []);
    } catch (err: unknown) {
      toast.error('Failed to load report: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setLoading(false);
    }
  }, [dateRange, selectedBranchId]);

  useEffect(() => { fetchReport(); }, [fetchReport]);

  const summary  = computeSummary(sales);
  const visible  = sales.filter(s =>
    !search.trim() ||
    s.patient_name.toLowerCase().includes(search.toLowerCase()) ||
    (s.items ?? []).some(it => it.drug_name.toLowerCase().includes(search.toLowerCase()))
  );

  // Drug frequency breakdown
  const drugMap = new Map<string, { qty: number; revenue: number }>();
  for (const sale of sales) {
    for (const it of (sale.items ?? [])) {
      const prev = drugMap.get(it.drug_name) ?? { qty: 0, revenue: 0 };
      drugMap.set(it.drug_name, {
        qty:     prev.qty + it.quantity,
        revenue: prev.revenue + Number(it.total_price),
      });
    }
  }
  const topDrugs = Array.from(drugMap.entries())
    .sort((a, b) => b[1].revenue - a[1].revenue)
    .slice(0, 8);

  const periodLabel: Record<Period, string> = {
    daily: 'Today', weekly: 'This Week', monthly: 'This Month', custom: 'Custom Range',
  };

  return (
    <div className="space-y-5">
      {/* ── Period Selector ──────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-end gap-4">
        <div className="space-y-1">
          <Label className="text-sm font-normal">Period</Label>
          <Tabs value={period} onValueChange={v => setPeriod(v as Period)}>
            <TabsList className="h-9">
              <TabsTrigger value="daily"   className="text-xs">Today</TabsTrigger>
              <TabsTrigger value="weekly"  className="text-xs">This Week</TabsTrigger>
              <TabsTrigger value="monthly" className="text-xs">This Month</TabsTrigger>
              <TabsTrigger value="custom"  className="text-xs">Custom</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {period === 'custom' && (
          <div className="flex items-end gap-2">
            <div className="space-y-1">
              <Label className="text-sm font-normal">From</Label>
              <Input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="h-9 w-36" />
            </div>
            <div className="space-y-1">
              <Label className="text-sm font-normal">To</Label>
              <Input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="h-9 w-36" />
            </div>
            <Button onClick={fetchReport} size="sm" className="h-9 gap-1">
              <RefreshCw className="h-3.5 w-3.5" /> Apply
            </Button>
          </div>
        )}

        <div className="md:ml-auto">
          <div className="relative w-full md:w-56">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search patient or drug…"
              className="h-9 pl-8 text-sm"
            />
          </div>
        </div>
      </div>

      {/* ── Summary Cards ────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total Revenue', value: fmt(summary.totalRevenue), icon: TrendingUp, color: 'text-primary' },
          { label: 'Transactions',  value: String(summary.totalSales),    icon: FileText,   color: 'text-blue-600' },
          { label: 'Drugs Issued',  value: String(summary.totalDrugs),    icon: Package,    color: 'text-amber-600' },
          { label: 'Patients',      value: String(summary.uniquePatients),icon: Users,      color: 'text-green-600' },
        ].map(card => (
          <Card key={card.label} className="h-full">
            <CardContent className="pt-4 pb-3 px-4">
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-md bg-muted ${card.color}`}>
                  <card.icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground text-pretty">{card.label}</p>
                  <p className={`text-lg font-bold tabular-nums ${card.color}`}>{card.value}</p>
                  <p className="text-xs text-muted-foreground">{periodLabel[period]}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* ── Sales Table ──────────────────────────────────── */}
        <Card className="md:col-span-2 h-full flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">
              Sales — {periodLabel[period]}
              {!loading && <Badge variant="secondary" className="ml-2 text-xs">{visible.length}</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 flex-1 min-h-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    {['Date', 'Patient', 'Drugs', 'Total (TZS)'].map(h => (
                      <th key={h} className={`px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap ${h === 'Total (TZS)' ? 'text-right' : 'text-left'}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading
                    ? Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i} className="border-b border-border">
                        <td className="px-4 py-2"><Skeleton className="h-4 w-20 bg-muted" /></td>
                        <td className="px-4 py-2"><Skeleton className="h-4 w-28 bg-muted" /></td>
                        <td className="px-4 py-2"><Skeleton className="h-4 w-36 bg-muted" /></td>
                        <td className="px-4 py-2"><Skeleton className="h-4 w-16 bg-muted ml-auto" /></td>
                      </tr>
                    ))
                    : visible.length === 0
                      ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-10 text-center text-sm text-muted-foreground">
                            No drug sales in this period.
                          </td>
                        </tr>
                      )
                      : visible.map(s => (
                        <tr key={s.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-2 text-muted-foreground whitespace-nowrap">{s.sale_date}</td>
                          <td className="px-4 py-2 font-medium whitespace-nowrap">{s.patient_name}</td>
                          <td className="px-4 py-2">
                            <div className="flex flex-wrap gap-1">
                              {(s.items ?? []).slice(0, 3).map(it => (
                                <Badge key={it.id} variant="secondary" className="text-xs font-normal">
                                  {it.drug_name} ×{it.quantity}
                                </Badge>
                              ))}
                              {(s.items ?? []).length > 3 && (
                                <Badge variant="outline" className="text-xs">+{(s.items ?? []).length - 3}</Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                            {Math.round(s.total_amount).toLocaleString()}
                          </td>
                        </tr>
                      ))
                  }
                </tbody>
                {!loading && visible.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted/50">
                      <td colSpan={3} className="px-4 py-2 text-sm font-semibold">Total</td>
                      <td className="px-4 py-2 text-right font-bold text-primary tabular-nums whitespace-nowrap">
                        {Math.round(visible.reduce((s, r) => s + Number(r.total_amount), 0)).toLocaleString()}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </CardContent>
        </Card>

        {/* ── Top Drugs ────────────────────────────────────── */}
        <Card className="h-full flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Top Drugs by Revenue</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 min-h-0">
            {loading
              ? Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 py-2 border-b border-border">
                  <Skeleton className="h-4 flex-1 bg-muted" />
                  <Skeleton className="h-4 w-16 bg-muted" />
                </div>
              ))
              : topDrugs.length === 0
                ? <p className="text-sm text-muted-foreground text-center py-6">No data</p>
                : (
                  <div className="space-y-2">
                    {topDrugs.map(([name, data], i) => {
                      const maxRev = topDrugs[0][1].revenue;
                      const pct = maxRev > 0 ? Math.round((data.revenue / maxRev) * 100) : 0;
                      return (
                        <div key={name} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs text-muted-foreground w-4 shrink-0">{i + 1}.</span>
                              <span className="text-sm font-medium truncate">{name}</span>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-xs font-semibold tabular-nums">
                                {Math.round(data.revenue).toLocaleString()}
                              </span>
                              <span className="text-xs text-muted-foreground ml-1">×{data.qty}</span>
                            </div>
                          </div>
                          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
            }
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
