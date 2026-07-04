import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { useBranch } from '@/contexts/BranchContext';
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import PageHeader from '@/components/common/PageHeader';
import { Search, Receipt, Eye, Pencil, Trash2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Bill, Patient } from '@/types/types';
import { useAuth } from '@/contexts/AuthContext';
import { canAccessBilling } from '@/lib/permissions';
import AccessDenied from '@/components/common/AccessDenied';

type BillWithPatient = Bill & { patient: Patient };

const STATUS_BADGE: Record<string, string> = {
  paid: 'bg-[hsl(var(--success))]/15 text-[hsl(var(--success))] border-[hsl(var(--success))]/30',
  pending: 'bg-[hsl(var(--warning))]/15 text-[hsl(var(--warning))] border-[hsl(var(--warning))]/30',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

export default function BillingListPage() {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();
  const { notifyPaymentSaved } = useFinancialRefresh();
  const [bills, setBills] = useState<BillWithPatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Edit state
  const [editBill, setEditBill] = useState<BillWithPatient | null>(null);
  const [editStatus, setEditStatus] = useState<string>('pending');
  const [editAmount, setEditAmount] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete state
  const [deleteBillId, setDeleteBillId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchBills = useCallback(async (q: string) => {
    setLoading(true);
    try {
      let query = supabase
        .from('bills')
        .select('*, patient:patients(*)')
        .order('created_at', { ascending: false })
        .limit(200);

      const patientId = searchParams.get('patient');
      if (patientId) query = query.eq('patient_id', patientId);
      if (selectedBranchId) query = query.eq('branch_id', selectedBranchId);

      const { data, error } = await query;
      if (error) throw error;
      let rows = Array.isArray(data) ? (data as BillWithPatient[]) : [];
      if (q.trim()) {
        const lq = q.toLowerCase();
        rows = rows.filter(b =>
          b.bill_number?.toLowerCase().includes(lq) ||
          b.patient?.full_name?.toLowerCase().includes(lq) ||
          b.patient?.patient_id?.toLowerCase().includes(lq)
        );
      }
      setBills(rows);
    } catch {
      toast.error(t('billing.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    const t = setTimeout(() => fetchBills(search), 300);
    return () => clearTimeout(t);
  }, [search, fetchBills, selectedBranchId]);

  const visibleBills = statusFilter === 'all'
    ? bills
    : bills.filter(b => b.payment_status === statusFilter);

  const openEdit = (b: BillWithPatient, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditBill(b);
    setEditStatus(b.payment_status);
    setEditAmount(String(b.total_amount));
    setEditNotes(b.notes ?? '');
  };

  const handleSaveEdit = async () => {
    if (!editBill) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('bills')
        .update({
          payment_status: editStatus,
          total_amount: parseFloat(editAmount) || editBill.total_amount,
          notes: editNotes.trim() || null,
        })
        .eq('id', editBill.id);
      if (error) throw new Error(error.message);
      toast.success(t('billing.updated'));
      notifyPaymentSaved();
      setEditBill(null);
      fetchBills(search);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('billing.updateFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteBillId) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('bills').delete().eq('id', deleteBillId);
      if (error) throw new Error(error.message);
      toast.success(t('billing.deleted'));
      setDeleteBillId(null);
      fetchBills(search);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('billing.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  if (!canAccessBilling(profile?.role)) {
    return <MainLayout><AccessDenied resource="Billing" /></MainLayout>;
  }

  return (
    <MainLayout>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <PageHeader icon={Receipt} title={t('nav.billing')} subtitle={`${visibleBills.length} ${t('label.records')}`} className="mb-0 flex-1" />
          <Button onClick={() => navigate('/orders')} className="shrink-0 gap-2">
            <Receipt className="w-4 h-4" />
            <span className="hidden md:inline">{t('order.new')}</span>
            <span className="md:hidden">{t('action.new')}</span>
          </Button>
        </div>

        {/* Search + filter */}
        <div className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder={t('billing.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 px-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-36 shrink-0">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('label.allStatus')}</SelectItem>
              <SelectItem value="paid">{t('status.paid')}</SelectItem>
              <SelectItem value="pending">Unpaid</SelectItem>
              <SelectItem value="cancelled">{t('status.cancelled')}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        <Card className="border border-border">
          <CardHeader className="pb-2 px-4 pt-4">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Receipt className="w-4 h-4" /> {t('billing.billsAndReceipts')}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {loading ? (
              <div className="space-y-px">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="px-4 py-3 border-t border-border">
                    <Skeleton className="h-5 w-48 bg-muted mb-1" />
                    <Skeleton className="h-3.5 w-32 bg-muted" />
                  </div>
                ))}
              </div>
            ) : visibleBills.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <Receipt className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">{t('billing.noBills')}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px]">
                  <thead>
                    <tr className="border-t border-border bg-muted/30">
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('billing.billNo')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.patient')}</th>
                      <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.amountTZS')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.status')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.date')}</th>
                      <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleBills.map((b) => (
                      <tr
                        key={b.id}
                        className="border-t border-border hover:bg-muted/30 cursor-pointer transition-colors"
                        onClick={() => navigate(`/billing/${b.id}`)}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-mono text-xs font-semibold text-primary tabular-nums">{b.bill_number}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="text-sm font-medium">{b.patient?.full_name ?? '—'}</p>
                          <p className="text-xs text-muted-foreground tabular-nums">{b.patient?.patient_id ?? ''}</p>
                        </td>
                        <td className="px-4 py-3 text-sm font-semibold tabular-nums text-right whitespace-nowrap">
                          {Number(b.total_amount).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge variant="outline" className={`text-xs capitalize ${STATUS_BADGE[b.payment_status] ?? ''}`}>
                            {b.payment_status === 'pending' ? 'Unpaid' : b.payment_status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap tabular-nums">
                          {new Date(b.created_at).toLocaleDateString('en-GB')}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
                            <Button
                              variant="ghost" size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              onClick={() => navigate(`/billing/${b.id}`)}
                              title={t('billing.viewReceipt')}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost" size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-primary"
                              onClick={(e) => openEdit(b, e)}
                              title={t('action.edit')}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost" size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={(e) => { e.stopPropagation(); setDeleteBillId(b.id); }}
                              title={t('action.delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Edit Dialog */}
      <Dialog open={!!editBill} onOpenChange={(o) => { if (!o) setEditBill(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Bill — {editBill?.bill_number}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>{t('billing.paymentStatus')}</Label>
              <Select value={editStatus} onValueChange={setEditStatus}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="paid">{t('status.paid')}</SelectItem>
                  <SelectItem value="pending">Unpaid</SelectItem>
                  <SelectItem value="cancelled">{t('status.cancelled')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t('billing.totalAmount')}</Label>
              <Input
                type="number"
                min="0"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Notes (optional)</Label>
              <Input
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Add notes…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditBill(null)}>{t('action.cancel')}</Button>
            <Button onClick={handleSaveEdit} disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <AlertDialog open={!!deleteBillId} onOpenChange={(o) => { if (!o) setDeleteBillId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('billing.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the billing record. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? t('action.deleting') : t('billing.deleteButton')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
