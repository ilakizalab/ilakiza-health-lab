/**
 * PatientTreatmentReport — Treatment + Payment report with date range filter.
 * Shows all treatment payments with status breakdown, revenue, and debt totals.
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
import {
  Search, RefreshCw, TrendingUp, AlertCircle, CheckCircle, Clock,
  Stethoscope, Banknote,
} from 'lucide-react';
import { useBranch } from '@/contexts/BranchContext';
import type { TreatmentPayment } from '@/types/types';

type Period = 'daily' | 'weekly' | 'monthly' | 'custom';

const fmt = (n: number) => 'TZS ' + Math.round(n).toLocaleString();
const todayStr  = () => new Date().toISOString().split('T')[0];
const weekStart = () => { const d = new Date(); d.setDate(d.getDate() - d.getDay() + 1); return d.toISOString().split('T')[0]; };
const monthStart= () => { const d = new Date(); d.setDate(1); return d.toISOString().split('T')[0]; };

export default function PatientTreatmentReport() {
  const { selectedBranchId } = useBranch();
  const [period, setPeriod]         = useState<Period>('monthly');
  const [customFrom, setCustomFrom] = useState(monthStart());
  const [customTo,   setCustomTo]   = useState(todayStr());
  const [data, setData]             = useState<TreatmentPayment[]>([]);
  const [loading, setLoading]       = useState(false);
  const [search, setSearch]         = useState('');

  const dateRange = useCallback((): { from: string; to: string } => {
    const to = todayStr();
    if (period === 'daily')   return { from: to, to };
    if (period === 'weekly')  return { from: weekStart(), to };
    if (period === 'monthly') return { from: monthStart(), to };
    return { from: customFrom, to: customTo };
  }, [period, customFrom, customTo]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const { from, to } = dateRange();
      let q = supabase
        .from('treatment_payments')
        .select('*')
        .gte('payment_date', from)
        .lte('payment_date', to)
        .order('payment_date', { ascending: false })
        .order('created_at',   { ascending: false });
      if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
      const { data: rows, error } = await q;
      if (error) throw error;
      setData(Array.isArray(rows) ? (rows as TreatmentPayment[]) : []);
    } catch (err: unknown) {
      toast.error('Failed: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setLoading(false);
    }
  }, [dateRange, selectedBranchId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const visible = data.filter(r =>
    !search.trim() ||
    r.patient_name.toLowerCase().includes(search.toLowerCase()) ||
    r.service_type.toLowerCase().includes(search.toLowerCase())
  );

  const totalRevenue    = data.reduce((s, r) => s + Number(r.amount_paid), 0);
  const totalCost       = data.reduce((s, r) => s + Number(r.total_cost),  0);
  const totalBalance    = data.reduce((s, r) => s + Number(r.balance),     0);
  const fullyPaid       = data.filter(r => r.payment_status === 'fully_paid').length;
  const partial         = data.filter(r => r.payment_status === 'partial_payment').length;

  const periodLabel: Record<Period, string> = {
    daily: 'Today', weekly: 'This Week', monthly: 'This Month', custom: 'Custom',
  };

  return (
    <div className="space-y-5">
      {/* Period selector */}
      <div className="flex flex-col md:flex-row md:items-end gap-3">
        <div className="space-y-1">
          <Label className="text-sm font-normal">Period</Label>
          <Tabs value={period} onValueChange={v => setPeriod(v as Period)}>
            <TabsList className="h-9">
              {(['daily','weekly','monthly','custom'] as Period[]).map(p => (
                <TabsTrigger key={p} value={p} className="text-xs capitalize">{p === 'daily' ? 'Today' : p === 'weekly' ? 'This Week' : p === 'monthly' ? 'This Month' : 'Custom'}</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
        {period === 'custom' && (
          <>
            <div className="space-y-1">
              <Label className="text-sm font-normal">From</Label>
              <Input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="h-9 w-36" />
            </div>
            <div className="space-y-1">
              <Label className="text-sm font-normal">To</Label>
              <Input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="h-9 w-36" />
            </div>
            <Button size="sm" className="h-9 gap-1" onClick={fetchData}><RefreshCw className="h-3.5 w-3.5" /> Apply</Button>
          </>
        )}
        <div className="md:ml-auto relative w-full md:w-56">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search patient or service…" className="pl-8 h-9 text-sm" />
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Revenue Collected',  value: fmt(totalRevenue), icon: TrendingUp,   color: 'text-primary' },
          { label: 'Total Billed',       value: fmt(totalCost),    icon: Banknote,      color: 'text-blue-600' },
          { label: 'Outstanding Debt',   value: fmt(totalBalance), icon: AlertCircle,  color: 'text-amber-600' },
          { label: `${periodLabel[period]} Records`, value: String(data.length), icon: Stethoscope, color: 'text-green-600' },
        ].map(c => (
          <Card key={c.label} className="h-full">
            <CardContent className="pt-4 pb-3 px-4">
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-md bg-muted ${c.color}`}><c.icon className="h-4 w-4" /></div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground text-pretty">{c.label}</p>
                  <p className={`text-base font-bold tabular-nums ${c.color}`}>{c.value}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Status breakdown mini-row */}
      <div className="flex gap-3 flex-wrap">
        {[
          { label: `Fully Paid (${fullyPaid})`,  cls: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300', icon: CheckCircle },
          { label: `Partial (${partial})`,        cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300', icon: Clock },
          { label: `Total Records (${data.length})`, cls: 'bg-muted text-foreground', icon: Stethoscope },
        ].map(b => (
          <span key={b.label} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${b.cls}`}>
            <b.icon className="h-3 w-3" />{b.label}
          </span>
        ))}
      </div>

      {/* Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">
            Treatment Records — {periodLabel[period]}
            <Badge variant="secondary" className="ml-2 text-xs">{visible.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {['Date', 'Patient', 'Service', 'Tests / Medicines', 'Total Cost', 'Paid', 'Balance', 'Status'].map(h => (
                    <th key={h} className={`px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap ${['Total Cost','Paid','Balance'].includes(h) ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading
                  ? Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="border-b border-border">
                      {Array.from({ length: 8 }).map((__, j) => <td key={j} className="px-4 py-2"><Skeleton className="h-4 w-16 bg-muted" /></td>)}
                    </tr>
                  ))
                  : visible.length === 0
                    ? <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">No treatment records in this period.</td></tr>
                    : visible.map(r => (
                      <tr key={r.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2 text-muted-foreground whitespace-nowrap">{r.payment_date}</td>
                        <td className="px-4 py-2 whitespace-nowrap font-medium">{r.patient_name}</td>
                        <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{r.service_type}</td>
                        <td className="px-4 py-2 max-w-[160px]">
                          {r.lab_tests  && <p className="text-xs truncate">{r.lab_tests}</p>}
                          {r.medicines  && <p className="text-xs truncate text-muted-foreground">{r.medicines}</p>}
                          {!r.lab_tests && !r.medicines && <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">{Math.round(r.total_cost).toLocaleString()}</td>
                        <td className="px-4 py-2 text-right tabular-nums font-semibold whitespace-nowrap text-green-600">{Math.round(r.amount_paid).toLocaleString()}</td>
                        <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap text-amber-600">{Math.round(r.balance).toLocaleString()}</td>
                        <td className="px-4 py-2 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                            r.payment_status === 'fully_paid'      ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300' :
                            r.payment_status === 'partial_payment' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' :
                                                                     'bg-blue-100  text-blue-800  dark:bg-blue-900/30  dark:text-blue-300'
                          }`}>
                            {r.payment_status === 'fully_paid' ? <><CheckCircle className="h-3 w-3" />Fully Paid</> :
                             r.payment_status === 'partial_payment' ? <><Clock className="h-3 w-3" />Partial</> :
                             <>No Debt</>}
                          </span>
                        </td>
                      </tr>
                    ))
                }
              </tbody>
              {!loading && visible.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/50">
                    <td colSpan={4} className="px-4 py-2 text-sm font-semibold">Totals</td>
                    <td className="px-4 py-2 text-right font-bold tabular-nums whitespace-nowrap">
                      {Math.round(visible.reduce((s,r) => s+Number(r.total_cost),0)).toLocaleString()}
                    </td>
                    <td className="px-4 py-2 text-right font-bold tabular-nums text-primary whitespace-nowrap">
                      {Math.round(visible.reduce((s,r) => s+Number(r.amount_paid),0)).toLocaleString()}
                    </td>
                    <td className="px-4 py-2 text-right font-bold tabular-nums text-amber-600 whitespace-nowrap">
                      {Math.round(visible.reduce((s,r) => s+Number(r.balance),0)).toLocaleString()}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
