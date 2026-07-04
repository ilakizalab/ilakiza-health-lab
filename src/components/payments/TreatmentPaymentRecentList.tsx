/**
 * TreatmentPaymentRecentList — inline list of recent treatment payments,
 * shown inside the Treatment & Payment tab of OtherPaymentsPage.
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { Search, Pencil, Trash2, CheckCircle, Clock, RefreshCw } from 'lucide-react';
import type { TreatmentPayment } from '@/types/types';

interface Props {
  branchId: string | null | undefined;
  canManage: boolean;
  onEdit: (tp: TreatmentPayment) => void;
}

const STATUS_CLS: Record<string, string> = {
  fully_paid:      'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  partial_payment: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  no_debt:         'bg-blue-100  text-blue-800  dark:bg-blue-900/30  dark:text-blue-300',
};
const STATUS_LABEL: Record<string, string> = {
  fully_paid:      'Fully Paid',
  partial_payment: 'Partial',
  no_debt:         'No Debt',
};

export default function TreatmentPaymentRecentList({ branchId, canManage, onEdit }: Props) {
  const [records, setRecords]   = useState<TreatmentPayment[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    try {
      let q = supabase
        .from('treatment_payments')
        .select('*')
        .order('payment_date', { ascending: false })
        .order('created_at',   { ascending: false })
        .limit(100);
      if (branchId) q = q.eq('branch_id', branchId);
      const { data } = await q;
      setRecords(Array.isArray(data) ? (data as TreatmentPayment[]) : []);
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => { fetchRecords(); }, [fetchRecords]);

  const visible = records.filter(r =>
    !search.trim() ||
    r.patient_name.toLowerCase().includes(search.toLowerCase()) ||
    r.service_type.toLowerCase().includes(search.toLowerCase()) ||
    (r.patient_ref_id ?? '').toLowerCase().includes(search.toLowerCase())
  );

  const totalCollected  = records.reduce((s, r) => s + Number(r.amount_paid), 0);
  const totalOutstanding= records.reduce((s, r) => s + Number(r.balance), 0);

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      // Get linked other_payment_id before deleting
      const { data: tp } = await supabase
        .from('treatment_payments')
        .select('other_payment_id')
        .eq('id', deleteId)
        .single();

      await supabase.from('treatment_payments').delete().eq('id', deleteId);

      // Clean up linked other_payment
      if (tp?.other_payment_id) {
        await supabase.from('other_payments').delete().eq('id', tp.other_payment_id);
      }

      toast.success('Record deleted');
      setDeleteId(null);
      fetchRecords();
    } catch (err: unknown) {
      toast.error('Delete failed: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Summary row */}
      <div className="flex flex-wrap gap-3">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300 text-sm">
          <CheckCircle className="h-3.5 w-3.5" />
          Collected: <span className="font-semibold tabular-nums">TZS {Math.round(totalCollected).toLocaleString()}</span>
        </div>
        {totalOutstanding > 0 && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 text-sm">
            <Clock className="h-3.5 w-3.5" />
            Outstanding: <span className="font-semibold tabular-nums">TZS {Math.round(totalOutstanding).toLocaleString()}</span>
          </div>
        )}
      </div>

      {/* Search + refresh */}
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search patient, ID or service…" className="pl-8 h-9 text-sm" />
        </div>
        <Button variant="outline" size="sm" className="h-9 shrink-0" onClick={fetchRecords}>
          <RefreshCw className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            Treatment &amp; Payment Records
            {!loading && <Badge variant="secondary" className="text-xs">{visible.length}</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {['Date','Patient','Service','Tests / Medicines','Total','Paid','Balance','Status', canManage ? 'Actions' : ''].filter(Boolean).map(h => (
                    <th key={h} className={`px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap ${['Total','Paid','Balance'].includes(h) ? 'text-right' : h === 'Actions' ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading
                  ? Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="border-b border-border">
                      {Array.from({ length: canManage ? 9 : 8 }).map((__, j) => (
                        <td key={j} className="px-4 py-2"><Skeleton className="h-4 w-14 bg-muted" /></td>
                      ))}
                    </tr>
                  ))
                  : visible.length === 0
                    ? (
                      <tr><td colSpan={canManage ? 9 : 8} className="px-4 py-12 text-center text-sm text-muted-foreground">
                        No treatment records yet. Click &quot;New Treatment &amp; Payment&quot; to add one.
                      </td></tr>
                    )
                    : visible.map(r => (
                      <tr key={r.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2 whitespace-nowrap text-muted-foreground text-xs">{r.payment_date}</td>
                        <td className="px-4 py-2 whitespace-nowrap">
                          <p className="font-medium">{r.patient_name}</p>
                          {r.patient_ref_id && <p className="text-xs text-muted-foreground">{r.patient_ref_id}</p>}
                        </td>
                        <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{r.service_type}</td>
                        <td className="px-4 py-2 max-w-[160px]">
                          {r.lab_tests  && <p className="text-xs truncate">{r.lab_tests}</p>}
                          {r.medicines  && <p className="text-xs truncate text-muted-foreground">{r.medicines}</p>}
                          {!r.lab_tests && !r.medicines && <span className="text-muted-foreground text-xs">—</span>}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">{Math.round(r.total_cost).toLocaleString()}</td>
                        <td className="px-4 py-2 text-right tabular-nums font-semibold whitespace-nowrap text-green-600">{Math.round(r.amount_paid).toLocaleString()}</td>
                        <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap text-amber-600">{Math.round(r.balance).toLocaleString()}</td>
                        <td className="px-4 py-2 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_CLS[r.payment_status] ?? ''}`}>
                            {STATUS_LABEL[r.payment_status] ?? r.payment_status}
                          </span>
                        </td>
                        {canManage && (
                          <td className="px-4 py-2 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-primary" onClick={() => onEdit(r)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => setDeleteId(r.id)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                }
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Delete confirm */}
      <AlertDialog open={!!deleteId} onOpenChange={o => { if (!o) setDeleteId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Treatment Record?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently delete this treatment &amp; payment record and its linked revenue entry. This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
