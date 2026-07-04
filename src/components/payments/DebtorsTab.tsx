/**
 * DebtorsTab — Shows outstanding patient debts with ability to record debt payments.
 * Debt records are created automatically when treatment_payment has balance > 0.
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  Search, AlertCircle, CheckCircle, Clock, CreditCard,
  TrendingDown, Users, Banknote, RefreshCw, Trash2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { canManageTreatmentPayments, canReceiveDebtPayment } from '@/lib/permissions';
import { today as tzToday } from '@/lib/financialEngine';
import type { PatientDebt } from '@/types/types';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const fmt = (n: number) => 'TZS ' + Math.round(n).toLocaleString();

const STATUS_META = {
  outstanding: { label: 'Hajamaliza',  icon: <AlertCircle className="h-3 w-3" />, cls: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300' },
  partial:     { label: 'Sehemu',      icon: <Clock       className="h-3 w-3" />, cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' },
  settled:     { label: 'Amemaliza ✓', icon: <CheckCircle className="h-3 w-3" />, cls: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300 font-semibold' },
};

export default function DebtorsTab() {
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();
  const { notifyPaymentSaved } = useFinancialRefresh();
  const canManage  = canManageTreatmentPayments(profile?.role);
  const canReceive = canReceiveDebtPayment(profile?.role);

  const [debts, setDebts]         = useState<PatientDebt[]>([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [filterStatus, setFilter] = useState<'all' | 'active' | 'outstanding' | 'partial' | 'settled'>('all');

  // Pay-debt dialog
  const [payDebt, setPayDebt]     = useState<PatientDebt | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate]     = useState(tzToday());
  const [payNotes, setPayNotes]   = useState('');
  const [paying, setPaying]       = useState(false);

  // Delete-debt confirm
  const [deleteDebt, setDeleteDebt] = useState<PatientDebt | null>(null);
  const [deleting, setDeleting]     = useState(false);

  // Manual mark-settled
  const [settling, setSettling] = useState<string | null>(null);

  const fetchDebts = useCallback(async () => {
    setLoading(true);
    try {
      let q = supabase
        .from('patient_debts')
        .select('*')
        .order('created_at', { ascending: false });
      if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
      const { data } = await q;
      const list: PatientDebt[] = Array.isArray(data) ? (data as PatientDebt[]) : [];

      // Auto-settle: any debt where cleared >= original but status not yet settled
      const toSettle = list.filter(d => d.status !== 'settled' && Number(d.amount_cleared) >= Number(d.original_balance));
      if (toSettle.length) {
        await Promise.all(toSettle.map(d =>
          supabase.from('patient_debts').update({ status: 'settled', updated_at: new Date().toISOString() }).eq('id', d.id)
        ));
        // Re-fetch after auto-settle
        let q2 = supabase.from('patient_debts').select('*').order('created_at', { ascending: false });
        if (selectedBranchId) q2 = q2.eq('branch_id', selectedBranchId);
        const { data: d2 } = await q2;
        setDebts(Array.isArray(d2) ? (d2 as PatientDebt[]) : []);
      } else {
        setDebts(list);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId]);

  useEffect(() => { fetchDebts(); }, [fetchDebts]);

  const visible = debts.filter(d => {
    const matchStatus =
      filterStatus === 'all' ||
      (filterStatus === 'active' && (d.status === 'outstanding' || d.status === 'partial')) ||
      d.status === filterStatus;
    const matchSearch = !search.trim() ||
      d.patient_name.toLowerCase().includes(search.toLowerCase()) ||
      (d.patient_ref_id ?? '').toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchSearch;
  });

  const totalOutstanding = debts
    .filter(d => d.status !== 'settled')
    .reduce((s, d) => s + Number(d.remaining_balance), 0);

  const handlePay = async () => {
    if (!payDebt) return;
    const amount = parseFloat(payAmount);
    if (!amount || amount <= 0) { toast.error('Enter a valid payment amount'); return; }
    if (amount > Number(payDebt.remaining_balance)) { toast.error('Amount exceeds remaining balance'); return; }

    setPaying(true);
    try {
      const bid = selectedBranchId ?? null;
      const uid = profile?.id ?? null;

      // 1. Insert into other_payments for revenue tracking
      const { data: op, error: opErr } = await supabase
        .from('other_payments')
        .insert({
          payer_name:   payDebt.patient_name,
          service_type: 'Debt Payment',
          amount,
          payment_date: payDate,
          notes:        payNotes.trim() || null,
          branch_id:    bid,
          created_by:   uid,
        })
        .select('id')
        .single();
      if (opErr) throw opErr;

      // 2. Insert debt_payment record
      await supabase.from('debt_payments').insert({
        debt_id:          payDebt.id,
        amount,
        payment_date:     payDate,
        notes:            payNotes.trim() || null,
        other_payment_id: op.id,
        created_by:       uid,
        branch_id:        bid,
      });

      // 3. Update patient_debt — reduce outstanding balance
      const newCleared  = Number(payDebt.amount_cleared) + amount;
      const newBalance  = Number(payDebt.original_balance) - newCleared;
      const newStatus   = newBalance <= 0 ? 'settled' : 'partial';

      await supabase.from('patient_debts').update({
        amount_cleared: newCleared,
        status:         newStatus,
        updated_at:     new Date().toISOString(),
      }).eq('id', payDebt.id);

      // 4. If fully settled, mark the treatment_payment as fully_paid.
      //    We do NOT update treatment_payments.amount_paid here.
      //    Reason: amount_paid must remain at the originally collected amount
      //    so the financial engine can attribute that revenue to the treatment
      //    date without double-counting the debt repayment, which has already
      //    been recorded in other_payments at today's date (step 1 above).
      if (newStatus === 'settled') {
        await supabase.from('treatment_payments')
          .update({ payment_status: 'fully_paid', updated_at: new Date().toISOString() })
          .eq('id', payDebt.treatment_payment_id);
      }

      toast.success(`Payment of ${fmt(amount)} recorded`);
      notifyPaymentSaved();
      setPayAmount('');
      setPayNotes('');
      fetchDebts();
    } catch (err: unknown) {
      toast.error('Failed: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setPaying(false);
    }
  };

  const handleMarkSettled = async (debt: PatientDebt) => {
    setSettling(debt.id);
    try {
      await supabase.from('patient_debts').update({ status: 'settled', updated_at: new Date().toISOString() }).eq('id', debt.id);
      if (debt.treatment_payment_id) {
        await supabase.from('treatment_payments')
          .update({ payment_status: 'fully_paid', updated_at: new Date().toISOString() })
          .eq('id', debt.treatment_payment_id);
      }
      toast.success(`${debt.patient_name} — deni limewekwa kama Amemaliza`);
      notifyPaymentSaved();
      fetchDebts();
    } catch (err: unknown) {
      toast.error('Imeshindwa: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSettling(null);
    }
  };

  const handleDeleteDebt = async () => {    if (!deleteDebt) return;
    setDeleting(true);
    try {
      // Remove related debt_payments first (FK), then the debt itself
      await supabase.from('debt_payments').delete().eq('debt_id', deleteDebt.id);
      const { error } = await supabase.from('patient_debts').delete().eq('id', deleteDebt.id);
      if (error) throw error;
      toast.success(`Debt record for "${deleteDebt.patient_name}" deleted`);
      notifyPaymentSaved();
      setDeleteDebt(null);
      fetchDebts();
    } catch (err: unknown) {
      toast.error('Failed to delete: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Deni Linalobaki',   value: fmt(totalOutstanding), icon: TrendingDown, color: 'text-red-600' },
          { label: 'Wanaodaiwa',        value: String(debts.filter(d => d.status !== 'settled').length), icon: Users, color: 'text-amber-600' },
          { label: 'Wamemaliza',        value: String(debts.filter(d => d.status === 'settled').length), icon: CheckCircle, color: 'text-green-600' },
          { label: 'Rekodi Zote',       value: String(debts.length), icon: Banknote, color: 'text-primary' },
        ].map(c => (
          <Card key={c.label} className="h-full">
            <CardContent className="pt-4 pb-3 px-4">
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-md bg-muted ${c.color}`}>
                  <c.icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground text-pretty">{c.label}</p>
                  <p className={`text-base font-bold tabular-nums ${c.color}`}>{c.value}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by patient name or ID…" className="pl-8 h-9 text-sm" />
        </div>
        <div className="flex gap-1 shrink-0 flex-wrap">
          {([
            { key: 'all',         label: 'Zote' },
            { key: 'active',      label: 'Inayoendelea' },
            { key: 'outstanding', label: 'Hawajalipa' },
            { key: 'partial',     label: 'Sehemu' },
            { key: 'settled',     label: 'Wamemaliza' },
          ] as const).map(s => (
            <Button key={s.key} variant={filterStatus === s.key ? 'default' : 'outline'} size="sm" className="h-9 text-xs"
              onClick={() => setFilter(s.key)}>{s.label}</Button>
          ))}
          <Button variant="outline" size="sm" className="h-9" onClick={fetchDebts}><RefreshCw className="h-3.5 w-3.5" /></Button>
        </div>
      </div>

      {/* Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">
            Debtors — {filterStatus === 'all' ? 'All' : filterStatus.charAt(0).toUpperCase() + filterStatus.slice(1)}
            <Badge variant="secondary" className="ml-2 text-xs">{visible.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {['Patient', 'Original Balance', 'Cleared', 'Remaining', 'Status', (canManage || canReceive) ? 'Action' : ''].filter(Boolean).map(h => (
                    <th key={h} className={`px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap ${h === 'Action' ? 'text-right' : h === 'Original Balance' || h === 'Cleared' || h === 'Remaining' ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading
                  ? Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className="border-b border-border">
                      {Array.from({ length: 5 }).map((__, j) => (
                        <td key={j} className="px-4 py-2"><Skeleton className="h-4 w-20 bg-muted" /></td>
                      ))}
                    </tr>
                  ))
                  : visible.length === 0
                    ? (
                      <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                        No {filterStatus === 'all' ? '' : filterStatus} debt records found.
                      </td></tr>
                    )
                    : visible.map(d => {
                      const meta = STATUS_META[d.status];
                      const isSettled = d.status === 'settled';
                      const zeroBalance = Number(d.remaining_balance) <= 0 && !isSettled;
                      return (
                        <tr key={d.id} className={`border-b border-border transition-colors ${isSettled ? 'bg-green-50/60 dark:bg-green-900/10 hover:bg-green-50 dark:hover:bg-green-900/20' : 'hover:bg-muted/30'}`}>
                          <td className="px-4 py-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="font-medium whitespace-nowrap">{d.patient_name}</p>
                              {isSettled && <CheckCircle className="h-3.5 w-3.5 text-green-600 shrink-0" />}
                            </div>
                            {d.patient_ref_id && <p className="text-xs text-muted-foreground">{d.patient_ref_id}</p>}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">{Math.round(d.original_balance).toLocaleString()}</td>
                          <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap text-green-600">{Math.round(d.amount_cleared).toLocaleString()}</td>
                          <td className={`px-4 py-2 text-right tabular-nums font-semibold whitespace-nowrap ${isSettled ? 'text-green-600' : 'text-amber-600'}`}>
                            {isSettled ? '—' : Math.round(d.remaining_balance).toLocaleString()}
                          </td>
                          <td className="px-4 py-2 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${meta.cls}`}>
                              {meta.icon}{meta.label}
                            </span>
                          </td>
                          {(canManage || canReceive) && (
                            <td className="px-4 py-2 text-right">
                              <div className="flex items-center justify-end gap-1">
                                {canReceive && !isSettled && !zeroBalance && (
                                  <Button size="sm" variant="outline" className="h-7 text-xs gap-1"
                                    onClick={() => { setPayDebt(d); setPayAmount(String(d.remaining_balance)); setPayDate(new Date().toISOString().split('T')[0]); }}>
                                    <CreditCard className="h-3 w-3" /> Lipa
                                  </Button>
                                )}
                                {canReceive && zeroBalance && (
                                  <Button size="sm" variant="outline" className="h-7 text-xs gap-1 border-green-500 text-green-700 hover:bg-green-50"
                                    disabled={settling === d.id}
                                    onClick={() => handleMarkSettled(d)}>
                                    <CheckCircle className="h-3 w-3" />
                                    {settling === d.id ? '…' : 'Maliza'}
                                  </Button>
                                )}
                                {canManage && (
                                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                                    onClick={() => setDeleteDebt(d)}>
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                }
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Pay Debt Dialog */}
      <Dialog open={!!payDebt} onOpenChange={o => { if (!o) setPayDebt(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-sm">
          <DialogHeader>
            <DialogTitle>Record Debt Payment</DialogTitle>
          </DialogHeader>
          {payDebt && (
            <div className="space-y-4 py-1">
              <div className="p-3 rounded-md bg-muted/40 space-y-1">
                <p className="text-sm font-semibold">{payDebt.patient_name}</p>
                <p className="text-xs text-muted-foreground">Remaining balance: <span className="font-semibold text-amber-600">{fmt(payDebt.remaining_balance)}</span></p>
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Amount to Pay (TZS) <span className="text-destructive">*</span></Label>
                <Input type="number" min={1} max={Number(payDebt.remaining_balance)} value={payAmount}
                  onChange={e => setPayAmount(e.target.value)} className="h-9 tabular-nums" />
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Payment Date</Label>
                <Input type="date" value={payDate} onChange={e => setPayDate(e.target.value)} className="h-9" />
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Notes (optional)</Label>
                <Textarea value={payNotes} onChange={e => setPayNotes(e.target.value)} rows={2} className="resize-none" />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPayDebt(null)}>Cancel</Button>
            <Button onClick={handlePay} disabled={paying} className="gap-2">
              <CreditCard className="h-4 w-4" />
              {paying ? 'Processing…' : 'Record Payment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Delete Debt Confirm */}
      <AlertDialog open={!!deleteDebt} onOpenChange={o => { if (!o) setDeleteDebt(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Debt Record?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the debt record for <strong>{deleteDebt?.patient_name}</strong> (balance: {deleteDebt ? fmt(deleteDebt.remaining_balance) : ''}) and all related payment history. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteDebt} disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleting ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
