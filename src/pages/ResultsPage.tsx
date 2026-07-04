import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { updateTestOrderResult } from '@/lib/offlineData';
import { useStockCheck } from '@/hooks/useStockCheck';
import { useConsumptionRules } from '@/hooks/useConsumptionRules';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  Search, ClipboardList, CheckCircle2, Clock,
  Pencil, Trash2, X, RefreshCw, FlaskConical,
  MessageSquare, MessageCircle, Send, Loader2, Bell,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { useLanguage } from '@/contexts/LanguageContext';
import type { TestOrder } from '@/types/types';
import { sendSms, sendWhatsApp } from '@/lib/notificationService';

/** Slim patient shape returned by the join */
interface PatientSlim {
  patient_id: string;
  full_name:  string;
  phone:      string | null;
}

/** A test order row enriched with patient info */
interface OrderRow extends Omit<TestOrder, 'patient'> {
  patient?: PatientSlim | null;
}

export default function ResultsPage() {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();
  const { checkStock, deductStock } = useStockCheck();
  const { autoDeductForTest, autoSyncRulesForItem } = useConsumptionRules();

  // All non-cancelled orders across all patients
  const [allOrders, setAllOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Search / filter
  const [search, setSearch] = useState('');

  // Inline result form state — keyed by order.id
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formValue, setFormValue] = useState('');
  const [formNotes, setFormNotes] = useState('');

  // Action states
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);

  // ── Approval / notification state ────────────────────────────
  const [pendingApproveOrder, setPendingApproveOrder] = useState<OrderRow | null>(null);
  const [approveNotifOpen, setApproveNotifOpen]       = useState(false);
  const [sendSmsChecked, setSendSmsChecked]           = useState(true);
  const [sendWaChecked,  setSendWaChecked]            = useState(false);
  const [sendingNotifs,  setSendingNotifs]            = useState(false);

  // ── Load all orders ────────────────────────────────────────────
  const loadAllOrders = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('test_orders')
        .select('*, patient:patients(patient_id, full_name, phone), test_type:test_types(name, category, unit, reference_range)')
        .neq('status', 'cancelled')
        .order('ordered_at', { ascending: false })
        .limit(500);
      if (selectedBranchId) query = query.eq('branch_id', selectedBranchId);
      const { data, error } = await query;
      if (error) throw error;

      const rows = Array.isArray(data) ? (data as OrderRow[]) : [];
      // Sort: pending/in_progress first, then completed
      rows.sort((a, b) => {
        const rank = (s: string) => s === 'pending' ? 0 : s === 'in_progress' ? 1 : 2;
        const diff = rank(a.status) - rank(b.status);
        if (diff !== 0) return diff;
        return new Date(b.ordered_at).getTime() - new Date(a.ordered_at).getTime();
      });
      setAllOrders(rows);
    } catch (err: unknown) {
      toast.error(`Failed to load results: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllOrders();
    // If deep-linked with ?patient=, pre-filter by patient name
    const pid = searchParams.get('patient');
    if (pid) {
      supabase.from('patients').select('patient_id, full_name').eq('id', pid).maybeSingle().then(({ data }) => {
        if (data) setSearch(data.full_name);
      });
    }
  }, [loadAllOrders, searchParams, selectedBranchId]);

  // ── Filtered view ──────────────────────────────────────────────
  const filtered = search.trim()
    ? allOrders.filter(o => {
        const q = search.toLowerCase();
        return (
          (o.patient?.full_name ?? '').toLowerCase().includes(q) ||
          (o.patient?.patient_id ?? '').toLowerCase().includes(q) ||
          (o.test_type?.name ?? '').toLowerCase().includes(q)
        );
      })
    : allOrders;

  const pendingCount = filtered.filter(o => o.status !== 'completed').length;
  const completedCount = filtered.filter(o => o.status === 'completed').length;

  // ── Open edit form ─────────────────────────────────────────────
  const openEdit = (order: OrderRow) => {
    setEditingId(order.id);
    setFormValue(order.result_value ?? '');
    setFormNotes(order.result_notes ?? '');
  };

  const closeEdit = () => {
    setEditingId(null);
    setFormValue('');
    setFormNotes('');
  };

  // ── Save result ────────────────────────────────────────────────
  const handleSave = async (orderId: string) => {
    if (!formValue.trim()) { toast.error(t('result.enterValue')); return; }
    setSaving(true);
    try {
      const order = allOrders.find(o => o.id === orderId);

      // ── Auto-deduct inventory + stock check (non-blocking) ───────
      if (order?.test_type?.name) {
        const testName = order.test_type.name;

        // 1. Auto-deduct based on configured consumption rules
        const { deducted, alerts } = await autoDeductForTest(
          testName, selectedBranchId, profile?.id, orderId,
        );
        if (deducted > 0) {
          toast.success(`📦 Inventory auto-deducted for ${testName} (${deducted} item${deducted !== 1 ? 's' : ''})`);
        }
        // Show any low-stock / out-of-stock alerts from deduction
        alerts.forEach(a => toast.warning(a));

        // 2. Fallback name-based deduction if no consumption rules configured
        if (deducted === 0) {
          const stockInfo = await checkStock(testName, 'test_strips', selectedBranchId);
          if (!stockInfo) {
            const kitInfo = await checkStock(testName, 'kits', selectedBranchId);
            if (kitInfo) {
              // Deduct 1 kit automatically and save rule for next time
              await deductStock(kitInfo.itemId, 1,
                `Test kit used: ${testName}`,
                profile?.id, selectedBranchId, orderId, 'test_order');
              autoSyncRulesForItem(kitInfo.itemId, testName, selectedBranchId, profile?.id);
              if (kitInfo.currentStock - 1 <= 0) {
                toast.warning(`⚠️ ${testName} kit is now OUT OF STOCK. Please restock in Inventory.`);
              } else if (kitInfo.currentStock - 1 <= kitInfo.minStock) {
                toast.warning(`⚠️ ${testName} kit is running low (${kitInfo.currentStock - 1} ${kitInfo.unit}s left).`);
              } else {
                toast.success(`📦 Kit deducted for ${testName} (${kitInfo.currentStock - 1} remaining)`);
              }
            }
          } else {
            // Deduct 1 test strip automatically and save rule for next time
            await deductStock(stockInfo.itemId, 1,
              `Test strip used: ${testName}`,
              profile?.id, selectedBranchId, orderId, 'test_order');
            autoSyncRulesForItem(stockInfo.itemId, testName, selectedBranchId, profile?.id);
            if (stockInfo.currentStock - 1 <= 0) {
              toast.warning(`⚠️ ${testName} test strip is now OUT OF STOCK. Please restock in Inventory.`);
            } else if (stockInfo.currentStock - 1 <= stockInfo.minStock) {
              toast.warning(`⚠️ ${testName} test strip is running low (${stockInfo.currentStock - 1} ${stockInfo.unit}s left).`);
            } else {
              toast.success(`📦 Test strip deducted for ${testName} (${stockInfo.currentStock - 1} remaining)`);
            }
          }
        }
      }

      const updates = {
        result_value: formValue.trim(),
        result_notes: formNotes.trim() || null,
        status: 'completed' as const,
        result_entered_by: profile?.id ?? null,
        result_entered_at: new Date().toISOString(),
      };
      const { error } = await updateTestOrderResult(orderId, updates);
      if (error) throw new Error(error);

      // ── Insert result notification (unread by default) ──────
      if (order) {
        await supabase.from('result_notifications').insert({
          test_order_id: orderId,
          patient_id: order.patient_id,
          patient_name: order.patient?.full_name ?? 'Unknown',
          patient_ref: order.patient?.patient_id ?? '',
          test_name: order.test_type?.name ?? 'Unknown Test',
          result_value: formValue.trim(),
          result_notes: formNotes.trim() || null,
          result_unit: order.test_type?.unit ?? null,
          result_ref_range: order.test_type?.reference_range ?? null,
          entered_by_name: profile?.full_name || profile?.username || null,
        });
      }

      toast.success(t('result.saved'));
      closeEdit();
      await loadAllOrders();

      // ── Open approval/notification dialog ────────────────────
      if (order) {
        setPendingApproveOrder({ ...order, result_value: formValue.trim() });
        setSendSmsChecked(true);
        setSendWaChecked(false);
        setApproveNotifOpen(true);
      }
    } catch (err: unknown) {
      toast.error(`Failed to save: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  };

  // ── Send approval notifications ───────────────────────────────
  const handleSendApprovalNotifs = async () => {
    if (!pendingApproveOrder) { setApproveNotifOpen(false); return; }
    const phone = pendingApproveOrder.patient?.phone ?? '';
    if ((sendSmsChecked || sendWaChecked) && !phone) {
      toast.error('Patient has no phone number on record — cannot send notifications.');
      setApproveNotifOpen(false);
      return;
    }
    if (!sendSmsChecked && !sendWaChecked) {
      setApproveNotifOpen(false);
      return;
    }

    setSendingNotifs(true);
    const patientName = pendingApproveOrder.patient?.full_name ?? 'Patient';

    try {
      const results: string[] = [];

      if (sendSmsChecked) {
        const r = await sendSms({
          patient_id: pendingApproveOrder.patient_id,
          order_id:   pendingApproveOrder.id,
          phone,
          sent_by:    profile?.id,
        });
        results.push(r.success ? 'SMS sent' : `SMS failed: ${r.error}`);
      }

      if (sendWaChecked) {
        const r = await sendWhatsApp({
          patient_id:   pendingApproveOrder.patient_id,
          patient_name: patientName,
          order_id:     pendingApproveOrder.id,
          phone,
          sent_by:      profile?.id,
        });
        results.push(r.success ? 'WhatsApp sent' : `WhatsApp failed: ${r.error}`);
      }

      const allOk = results.every(r => !r.includes('failed'));
      if (allOk) toast.success(`Notifications sent: ${results.join(' · ')}`);
      else       toast.warning(results.join(' · '));
    } finally {
      setSendingNotifs(false);
      setApproveNotifOpen(false);
      setPendingApproveOrder(null);
    }
  };

  // ── Clear result (revert completed → pending) ──────────────────
  const handleClearResult = async (orderId: string) => {
    setDeleting(orderId);
    setConfirmDeleteId(null);
    try {
      const { error } = await supabase
        .from('test_orders')
        .update({
          result_value: null,
          result_notes: null,
          status: 'pending',
          result_entered_by: null,
          result_entered_at: null,
        })
        .eq('id', orderId);
      if (error) throw new Error(error.message);
      toast.success(t('result.cleared'));
      if (editingId === orderId) closeEdit();
      await loadAllOrders();
    } catch (err: unknown) {
      toast.error(`Failed to clear result: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDeleting(null);
    }
  };

  // ── Permanently delete test order (pending rows) ───────────────
  const handleDeleteOrder = async (orderId: string) => {
    setDeleting(orderId);
    setConfirmDeleteOrderId(null);
    try {
      const { error } = await supabase.from('test_orders').delete().eq('id', orderId);
      if (error) throw new Error(error.message);
      toast.success(t('order.deleted'));
      if (editingId === orderId) closeEdit();
      await loadAllOrders();
    } catch (err: unknown) {
      toast.error(`Failed to delete: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDeleting(null);
    }
  };

  // ── Confirm delete target (for dialog label) ───────────────────
  const confirmTarget = allOrders.find(o => o.id === (confirmDeleteId ?? confirmDeleteOrderId));

  // ── Render ─────────────────────────────────────────────────────
  return (
    <MainLayout>
      <div className="space-y-4 max-w-5xl mx-auto">

        {/* Page header */}
        <div className="flex items-center justify-between gap-3">
          <PageHeader
            icon={ClipboardList}
            title={t('nav.results')}
            subtitle={t('result.subtitle')}
            className="mb-0 flex-1"
          />
          <Button
            variant="outline"
            size="sm"
            className="gap-2 shrink-0"
            onClick={loadAllOrders}
            disabled={loading}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">Refresh</span>
          </Button>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <div className="rounded border border-border p-3 bg-card">
            <p className="text-xs text-muted-foreground">Total Tests</p>
            <p className="text-xl font-bold tabular-nums mt-0.5">{filtered.length}</p>
          </div>
          <div className="rounded border border-[hsl(var(--warning))]/40 p-3 bg-[hsl(var(--warning))]/5">
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Clock className="w-3 h-3" /> Pending
            </p>
            <p className="text-xl font-bold tabular-nums mt-0.5 text-[hsl(var(--warning))]">{pendingCount}</p>
          </div>
          <div className="rounded border border-[hsl(var(--success))]/40 p-3 bg-[hsl(var(--success))]/5 col-span-2 md:col-span-1">
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> Completed
            </p>
            <p className="text-xl font-bold tabular-nums mt-0.5 text-[hsl(var(--success))]">{completedCount}</p>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder={t('result.searchPlaceholder')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 px-9"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Results table */}
        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-primary" />
              All Test Results
              {!loading && (
                <Badge variant="outline" className="text-xs ml-1">{filtered.length}</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full bg-muted" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <ClipboardList className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">
                  {search ? t('result.noMatch') : t('result.noOrders')}
                </p>
                {search && (
                  <button onClick={() => setSearch('')} className="text-xs text-primary mt-1 hover:underline">
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px]">
                  <thead>
                    <tr className="border-b border-border bg-muted/50">
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2.5 whitespace-nowrap">Patient Name</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2.5 whitespace-nowrap">Patient ID</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2.5 whitespace-nowrap">Test Name</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2.5 whitespace-nowrap">Status</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2.5 whitespace-nowrap">Result</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2.5 whitespace-nowrap">Date</th>
                      <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2.5 whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(order => {
                      const isCompleted = order.status === 'completed';
                      const isEditing = editingId === order.id;
                      const isBusy = deleting === order.id || (saving && isEditing);

                      return [
                        /* ── Main data row ── */
                        <tr
                          key={order.id}
                          className={`border-b border-border transition-colors ${
                            isEditing
                              ? 'bg-primary/5'
                              : isCompleted
                                ? 'hover:bg-[hsl(var(--success))]/5'
                                : 'hover:bg-[hsl(var(--warning))]/5'
                          }`}
                        >
                          {/* Patient Name */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                                <span className="text-[10px] font-bold text-primary uppercase">
                                  {(order.patient?.full_name ?? '?')[0]}
                                </span>
                              </div>
                              <span className="text-sm font-medium truncate max-w-[130px]">
                                {order.patient?.full_name ?? '—'}
                              </span>
                            </div>
                          </td>

                          {/* Patient ID */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                              {order.patient?.patient_id ?? '—'}
                            </span>
                          </td>

                          {/* Test Name */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <p className="text-sm font-medium truncate max-w-[160px]">{order.test_type?.name ?? '—'}</p>
                            {order.test_type?.unit && (
                              <p className="text-[11px] text-muted-foreground">{order.test_type.unit}</p>
                            )}
                          </td>

                          {/* Status badge */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <Badge
                              className={`text-xs gap-1 border-none ${
                                isCompleted
                                  ? 'bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]'
                                  : 'bg-[hsl(var(--warning))]/15 text-[hsl(var(--warning))]'
                              }`}
                            >
                              {isCompleted
                                ? <><CheckCircle2 className="w-3 h-3" />Completed</>
                                : <><Clock className="w-3 h-3" />Pending</>
                              }
                            </Badge>
                          </td>

                          {/* Result value */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            {isCompleted && order.result_value ? (
                              <span className="text-sm font-semibold tabular-nums">{order.result_value}</span>
                            ) : (
                              <span className="text-xs text-muted-foreground italic">Not entered</span>
                            )}
                          </td>

                          {/* Date */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <p className="text-xs tabular-nums text-muted-foreground">
                              {isCompleted && order.result_entered_at
                                ? new Date(order.result_entered_at).toLocaleDateString('en-GB')
                                : new Date(order.ordered_at).toLocaleDateString('en-GB')
                              }
                            </p>
                            <p className="text-[10px] text-muted-foreground/60">
                              {isCompleted && order.result_entered_at ? t('result.resultDate') : t('result.orderDate')}
                            </p>
                          </td>

                          {/* Actions */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              {isEditing ? (
                                /* Cancel edit */
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                  onClick={closeEdit}
                                  title={t('action.cancel')}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </Button>
                              ) : (
                                /* Edit / Enter result */
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-primary"
                                  onClick={() => openEdit(order)}
                                  disabled={isBusy}
                                  title={isCompleted ? t('result.edit') : t('result.enter')}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </Button>
                              )}

                              {/* Delete */}
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                onClick={() => isCompleted
                                  ? setConfirmDeleteId(order.id)
                                  : setConfirmDeleteOrderId(order.id)
                                }
                                disabled={isBusy}
                                title={isCompleted ? t('result.clear') : t('order.deleteOrder')}
                              >
                                {isBusy
                                  ? <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                  : <Trash2 className="w-3.5 h-3.5" />
                                }
                              </Button>
                            </div>
                          </td>
                        </tr>,

                        /* ── Inline edit form row (expands below the row) ── */
                        isEditing && (
                          <tr key={`${order.id}-form`} className="bg-primary/5 border-b border-primary/20">
                            <td colSpan={7} className="px-4 py-3">
                              <div className="flex flex-col md:flex-row gap-3">
                                {/* Patient + test info */}
                                <div className="shrink-0">
                                  <p className="text-xs font-semibold text-foreground mb-0.5">
                                    {order.patient?.full_name} · {order.test_type?.name}
                                  </p>
                                  {order.test_type?.reference_range && (
                                    <p className="text-[11px] text-muted-foreground">
                                      Ref: {order.test_type.reference_range}
                                      {order.test_type.unit ? ` · Unit: ${order.test_type.unit}` : ''}
                                    </p>
                                  )}
                                </div>

                                {/* Form fields */}
                                <div className="flex flex-col md:flex-row gap-2 flex-1 min-w-0">
                                  <div className="flex-1 min-w-0 space-y-1">
                                    <Label className="text-xs font-normal text-muted-foreground">
                                      Result Value <span className="text-destructive">*</span>
                                    </Label>
                                    <Input
                                      value={formValue}
                                      onChange={e => setFormValue(e.target.value)}
                                      placeholder="Enter result…"
                                      className="h-8 px-3 text-sm"
                                      autoFocus
                                      onKeyDown={e => { if (e.key === 'Enter') handleSave(order.id); }}
                                    />
                                  </div>
                                  <div className="flex-1 min-w-0 space-y-1">
                                    <Label className="text-xs font-normal text-muted-foreground">Notes (optional)</Label>
                                    <Textarea
                                      value={formNotes}
                                      onChange={e => setFormNotes(e.target.value)}
                                      placeholder="Clinical notes…"
                                      rows={1}
                                      className="px-3 text-sm resize-none min-h-[32px] h-8 py-1.5"
                                    />
                                  </div>
                                  <div className="flex gap-2 items-end shrink-0">
                                    <Button
                                      size="sm"
                                      className="h-8 px-4"
                                      onClick={() => handleSave(order.id)}
                                      disabled={saving || !formValue.trim()}
                                    >
                                      {saving
                                        ? <><RefreshCw className="w-3.5 h-3.5 animate-spin mr-1" />Saving…</>
                                        : order.status === 'completed' ? t('action.update') : t('result.save')
                                      }
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-8"
                                      onClick={closeEdit}
                                      disabled={saving}
                                    >
                                      {t('action.cancel')}
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ),
                      ];
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Confirm: clear completed result (revert to pending) */}
      <AlertDialog open={!!confirmDeleteId} onOpenChange={o => { if (!o) setConfirmDeleteId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Clear Result?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the saved result for{' '}
              <strong>{confirmTarget?.test_type?.name}</strong>{' '}
              ({confirmTarget?.patient?.full_name}) and return the test to{' '}
              <strong>Pending</strong> status.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => confirmDeleteId && handleClearResult(confirmDeleteId)}
            >
              Clear Result
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm: permanently delete pending test order */}
      <AlertDialog open={!!confirmDeleteOrderId} onOpenChange={o => { if (!o) setConfirmDeleteOrderId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('order.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the <strong>{confirmTarget?.test_type?.name}</strong> test
              for <strong>{confirmTarget?.patient?.full_name}</strong>.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => confirmDeleteOrderId && handleDeleteOrder(confirmDeleteOrderId)}
            >
              {t('action.deletePermanently')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Result Approval — Notification Dialog ─────────────────────── */}
      <Dialog
        open={approveNotifOpen}
        onOpenChange={o => { if (!o && !sendingNotifs) { setApproveNotifOpen(false); setPendingApproveOrder(null); } }}
      >
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-[hsl(var(--success))]/15 text-[hsl(var(--success))] flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </span>
              Result Saved — Send Notifications?
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {/* Patient strip */}
            <div className="px-3 py-2 rounded-lg bg-muted/50 border border-border text-sm">
              <p className="font-medium">{pendingApproveOrder?.patient?.full_name ?? '—'}</p>
              <p className="text-xs text-muted-foreground">{pendingApproveOrder?.test_type?.name} result approved</p>
              {pendingApproveOrder?.patient?.phone
                ? <p className="text-xs text-muted-foreground mt-0.5">{pendingApproveOrder.patient.phone}</p>
                : <p className="text-xs text-destructive mt-0.5">No phone number on record</p>
              }
            </div>

            {/* Channel checkboxes */}
            <p className="text-sm font-medium">Select notification channels:</p>
            <div className="space-y-3">
              <label className="flex items-center gap-3 cursor-pointer select-none p-3 rounded-lg border border-border hover:bg-muted/40 transition-colors">
                <Checkbox
                  id="notif-sms"
                  checked={sendSmsChecked}
                  onCheckedChange={v => setSendSmsChecked(!!v)}
                  disabled={!pendingApproveOrder?.patient?.phone}
                />
                <span className="flex items-center gap-2 flex-1 min-w-0">
                  <span className="w-7 h-7 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                    <MessageSquare className="w-4 h-4 text-primary" />
                  </span>
                  <span>
                    <span className="text-sm font-medium block">Send SMS</span>
                    <span className="text-xs text-muted-foreground">Via Beem Africa</span>
                  </span>
                </span>
              </label>

              <label className="flex items-center gap-3 cursor-pointer select-none p-3 rounded-lg border border-border hover:bg-muted/40 transition-colors">
                <Checkbox
                  id="notif-wa"
                  checked={sendWaChecked}
                  onCheckedChange={v => setSendWaChecked(!!v)}
                  disabled={!pendingApproveOrder?.patient?.phone}
                />
                <span className="flex items-center gap-2 flex-1 min-w-0">
                  <span className="w-7 h-7 rounded-md bg-green-100 dark:bg-green-900/30 flex items-center justify-center shrink-0">
                    <MessageCircle className="w-4 h-4 text-green-600" />
                  </span>
                  <span>
                    <span className="text-sm font-medium block">Send WhatsApp</span>
                    <span className="text-xs text-muted-foreground">Message + PDF report</span>
                  </span>
                </span>
              </label>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => { setApproveNotifOpen(false); setPendingApproveOrder(null); }}
              disabled={sendingNotifs}
            >
              Skip
            </Button>
            <Button
              onClick={handleSendApprovalNotifs}
              disabled={sendingNotifs || (!sendSmsChecked && !sendWaChecked)}
              className="gap-2"
            >
              {sendingNotifs
                ? <><Loader2 className="w-4 h-4 animate-spin" />Sending…</>
                : <><Send className="w-4 h-4" />Send Notifications</>
              }
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
