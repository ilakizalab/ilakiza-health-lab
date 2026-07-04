import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import MainLayout from '@/components/layouts/MainLayout';
import { useBranch } from '@/contexts/BranchContext';
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import PageHeader from '@/components/common/PageHeader';
import {
  Search, Plus, Pencil, Trash2, Wallet, Pill, X, BarChart2,
  Stethoscope, AlertCircle, FileText, Calendar, Syringe,
} from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { OtherPayment, Patient, TreatmentPayment } from '@/types/types';
import { useAuth } from '@/contexts/AuthContext';
import {
  canAccessPayments, canAccessDrugSales, canViewFinancials,
  canCreateTreatmentPayment, canManageTreatmentPayments, canViewDebtors,
} from '@/lib/permissions';
import AccessDenied from '@/components/common/AccessDenied';
import { ROUTES, FREQUENCIES, buildDoseTimes } from '@/lib/medicineUtils';
import type { MedicineRecord } from '@/types/types';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import DrugSalesTab from '@/components/payments/DrugSalesTab';
import DrugSalesReportTab from '@/components/payments/DrugSalesReportTab';
import TreatmentPaymentForm from '@/components/payments/TreatmentPaymentForm';
import TreatmentPaymentRecentList from '@/components/payments/TreatmentPaymentRecentList';
import DebtorsTab from '@/components/payments/DebtorsTab';
import DailyCollectionTab from '@/components/payments/DailyCollectionTab';
import PatientTreatmentReport from '@/components/payments/PatientTreatmentReport';
import InjectionFollowUpReport from '@/components/payments/InjectionFollowUpReport';

const EMPTY_FORM = { payer_name: '', service_type: '', amount: '', payment_date: '', notes: '' };

interface MedicineRow {
  medicine_name: string;
  quantity_issued: string;
  route: MedicineRecord['route'];
  frequency: MedicineRecord['frequency'];
  custom_freq: string;
  duration: string;
  start_date: string;
}
const EMPTY_MED_ROW = (): MedicineRow => ({
  medicine_name: '', quantity_issued: '1',
  route: 'Oral', frequency: 'OD', custom_freq: '', duration: '1',
  start_date: new Date().toISOString().split('T')[0],
});

export default function OtherPaymentsPage() {
  const { t } = useLanguage();
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();
  const { notifyPaymentSaved } = useFinancialRefresh();
  const [payments, setPayments] = useState<OtherPayment[]>([]);
  const [patients, setPatients] = useState<Pick<Patient, 'id' | 'full_name' | 'patient_id'>[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<OtherPayment | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  // Medicine dispensing rows for the Add Payment dialog
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [medicineRows, setMedicineRows] = useState<MedicineRow[]>([]);

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const today = new Date().toISOString().split('T')[0];

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      let q = supabase
        .from('other_payments')
        .select('*')
        .order('payment_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(500);
      if (dateFrom) q = q.gte('payment_date', dateFrom);
      if (dateTo) q = q.lte('payment_date', dateTo);
      const { data, error } = await q;
      if (error) throw error;
      setPayments(Array.isArray(data) ? (data as OtherPayment[]) : []);
    } catch {
      toast.error(t('payment.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  // Load patients once for the medicine dispensing selector
  useEffect(() => {
    supabase
      .from('patients')
      .select('id, full_name, patient_id')
      .order('full_name')
      .then(({ data }) => setPatients(Array.isArray(data) ? data : []));
  }, []);

  useEffect(() => { fetchPayments(); }, [fetchPayments]);

  const visible = search.trim()
    ? payments.filter(p =>
        p.payer_name.toLowerCase().includes(search.toLowerCase()) ||
        p.service_type.toLowerCase().includes(search.toLowerCase())
      )
    : payments;

  const totalAmount = visible.reduce((s, p) => s + Number(p.amount), 0);

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, payment_date: today });
    setSelectedPatientId('');
    setMedicineRows([]);
    setDialogOpen(true);
  };

  const openEdit = (p: OtherPayment) => {
    setEditing(p);
    setForm({
      payer_name: p.payer_name,
      service_type: p.service_type,
      amount: String(p.amount),
      payment_date: p.payment_date,
      notes: p.notes ?? '',
    });
    setSelectedPatientId('');
    setMedicineRows([]);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.payer_name.trim() || !form.service_type.trim() || !form.amount || !form.payment_date) {
      toast.error(t('label.fillRequired'));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        payer_name: form.payer_name.trim(),
        service_type: form.service_type.trim(),
        amount: parseFloat(form.amount),
        payment_date: form.payment_date,
        notes: form.notes.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from('other_payments').update(payload).eq('id', editing.id);
        if (error) throw new Error(error.message);
        toast.success(t('payment.updated'));
      } else {
        const { data: inserted, error } = await supabase
          .from('other_payments')
          .insert({ ...payload, created_by: profile?.id ?? null, branch_id: selectedBranchId ?? null })
          .select('id')
          .single();
        if (error) throw new Error(error.message);

        // Save medicine dispensing rows if patient selected and rows filled
        const validMeds = medicineRows.filter(r => r.medicine_name.trim());
        if (selectedPatientId && validMeds.length > 0 && inserted?.id) {
          for (const r of validMeds) {
            const dur = parseInt(r.duration) || 1;
            const { data: mr, error: me } = await supabase.from('medicine_records').insert({
              patient_id: selectedPatientId,
              payment_id: inserted.id,
              branch_id: selectedBranchId ?? null,
              medicine_name: r.medicine_name.trim(),
              quantity_issued: parseInt(r.quantity_issued) || 1,
              route: r.route,
              frequency: r.frequency,
              custom_freq: r.frequency === 'Custom' ? r.custom_freq || null : null,
              duration: dur,
              start_date: r.start_date,
              created_by: profile?.id ?? null,
            }).select('id').single();
            if (!me && mr?.id) {
              const doseTimes = buildDoseTimes(r.frequency, r.custom_freq, dur, r.start_date);
              if (doseTimes.length > 0) {
                await supabase.from('medicine_doses').insert(
                  doseTimes.map((t, i) => ({
                    record_id: mr.id, dose_number: i + 1,
                    scheduled_at: t, status: 'pending',
                    branch_id: selectedBranchId ?? null,
                  }))
                );
              }
            }
          }
        }
        toast.success(t('payment.recorded'));
        notifyPaymentSaved();
      }
      setDialogOpen(false);
      fetchPayments();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('payment.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const updateMedRow = (idx: number, field: keyof MedicineRow, value: string) =>
    setMedicineRows(rows => rows.map((r, i) => i === idx ? { ...r, [field]: value } : r));

  const removeMedRow = (idx: number) =>
    setMedicineRows(rows => rows.filter((_, i) => i !== idx));

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('other_payments').delete().eq('id', deleteId);
      if (error) throw new Error(error.message);
      toast.success(t('payment.deleted'));
      setDeleteId(null);
      fetchPayments();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('payment.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const f = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }));

  // Treatment payment form state — must be declared before any early return
  const [treatFormOpen, setTreatFormOpen]   = useState(false);
  const [editingTreatment, setEditingTreat] = useState<TreatmentPayment | null>(null);

  if (!canAccessPayments(profile?.role) && !canAccessDrugSales(profile?.role)) {
    return <MainLayout><AccessDenied resource="Payments" /></MainLayout>;
  }

  const role = profile?.role;
  const showPayments        = canAccessPayments(role);
  const showDrugSales       = canAccessDrugSales(role);
  const showDrugReport      = canViewFinancials(role);
  const showTreatment        = canCreateTreatmentPayment(role);
  const showDebtors          = canViewDebtors(role);
  const showDailyCollection  = canViewFinancials(role);
  const showTreatmentReport  = canViewFinancials(role);
  const showInjectionFollowUp = canCreateTreatmentPayment(role);
  const defaultTab = showTreatment ? 'treatment' : showPayments ? 'payments' : 'drug-sales';

  return (
    <MainLayout>
      <div className="space-y-4">
        <PageHeader icon={Wallet} title="Payments" subtitle="Other Payments · Drug Sales · Reports" className="mb-0" />

        <Tabs defaultValue={defaultTab} className="space-y-4">
          <TabsList className="h-9 flex-wrap">
            {showTreatment        && <TabsTrigger value="treatment"          className="text-xs gap-1.5"><Stethoscope className="h-3.5 w-3.5" />Treatment &amp; Payment</TabsTrigger>}
            {showPayments         && <TabsTrigger value="payments"           className="text-xs gap-1.5"><Wallet      className="h-3.5 w-3.5" />Other Payments</TabsTrigger>}
            {showDrugSales        && <TabsTrigger value="drug-sales"         className="text-xs gap-1.5"><Pill        className="h-3.5 w-3.5" />Drug Sales</TabsTrigger>}
            {showInjectionFollowUp && <TabsTrigger value="injection-followup" className="text-xs gap-1.5"><Syringe     className="h-3.5 w-3.5" />Injection Follow-up</TabsTrigger>}
            {showDebtors          && <TabsTrigger value="debtors"            className="text-xs gap-1.5"><AlertCircle className="h-3.5 w-3.5" />Debtors</TabsTrigger>}
            {showDailyCollection  && <TabsTrigger value="daily-collection"   className="text-xs gap-1.5"><Calendar    className="h-3.5 w-3.5" />Daily Collection</TabsTrigger>}
            {showTreatmentReport  && <TabsTrigger value="treatment-report"   className="text-xs gap-1.5"><FileText    className="h-3.5 w-3.5" />Treatment Report</TabsTrigger>}
            {showDrugReport       && <TabsTrigger value="drug-report"        className="text-xs gap-1.5"><BarChart2   className="h-3.5 w-3.5" />Drug Sales Report</TabsTrigger>}
          </TabsList>

          {/* ── Other Payments tab ──────────────────────────────── */}
          {showPayments && (
            <TabsContent value="payments" className="space-y-4 mt-0">
              <div className="flex items-center justify-between gap-3">
                <PageHeader icon={Wallet} title={t('nav.otherPayments')} subtitle={`${visible.length} ${t('label.records')} · TZS ${totalAmount.toLocaleString()}`} className="mb-0 flex-1" />
                <Button onClick={openAdd} className="shrink-0 gap-2">
                  <Plus className="w-4 h-4" />
                  <span className="hidden md:inline">{t('payment.add')}</span>
                  <span className="md:hidden">{t('action.add')}</span>
                </Button>
              </div>

              <div className="flex flex-col md:flex-row gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input placeholder={t('payment.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 px-9" />
                </div>
                <div className="flex gap-2 shrink-0">
                  <Input type="date" lang="en-GB" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-36" placeholder="From" />
                  <Input type="date" lang="en-GB" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-36" placeholder="To" />
                  {(dateFrom || dateTo) && (
                    <Button variant="outline" size="sm" onClick={() => { setDateFrom(''); setDateTo(''); }}>{t('action.clear')}</Button>
                  )}
                </div>
              </div>

              <Card className="border border-border">
                <CardHeader className="pb-2 px-4 pt-4">
                  <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                    <Wallet className="w-4 h-4" /> {t('payment.records')}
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
                  ) : visible.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                      <Wallet className="w-10 h-10 mb-3 opacity-30" />
                      <p className="text-sm font-medium">{t('payment.noPayments')}</p>
                      <Button variant="outline" size="sm" className="mt-3" onClick={openAdd}>
                        <Plus className="w-3.5 h-3.5 mr-1" /> {t('payment.addFirst')}
                      </Button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[520px]">
                        <thead>
                          <tr className="border-t border-border bg-muted/30">
                            <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('payment.payerName')}</th>
                            <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('payment.serviceType')}</th>
                            <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.amountTZS')}</th>
                            <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.date')}</th>
                            <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.actions')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((p) => (
                            <tr key={p.id} className="border-t border-border hover:bg-muted/20 transition-colors">
                              <td className="px-4 py-3 whitespace-nowrap">
                                <p className="text-sm font-medium">{p.payer_name}</p>
                                {p.notes && <p className="text-xs text-muted-foreground truncate max-w-[160px]">{p.notes}</p>}
                              </td>
                              <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">{p.service_type}</td>
                              <td className="px-4 py-3 text-sm font-semibold tabular-nums text-right whitespace-nowrap text-[hsl(var(--success))]">
                                {Number(p.amount).toLocaleString()}
                              </td>
                              <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap tabular-nums">
                                {new Date(p.payment_date).toLocaleDateString('en-GB')}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="flex items-center justify-end gap-1">
                                  <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-primary" onClick={() => openEdit(p)}>
                                    <Pencil className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => setDeleteId(p.id)}>
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        {visible.length > 0 && (
                          <tfoot>
                            <tr className="border-t-2 border-border bg-muted/30">
                              <td colSpan={2} className="px-4 py-2 text-sm font-semibold">{t('label.total')}</td>
                              <td className="px-4 py-2 text-sm font-bold tabular-nums text-right text-[hsl(var(--success))]">
                                {totalAmount.toLocaleString()}
                              </td>
                              <td colSpan={2}></td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Add / Edit Dialog */}
              <Dialog open={dialogOpen} onOpenChange={(o) => { if (!o) setDialogOpen(false); }}>
                <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
                  <DialogHeader>
                    <DialogTitle>{editing ? t('payment.edit') : t('payment.add')}</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3 py-2">
                    <div className="space-y-1.5">
                      <Label>{t('payment.payerName')} <span className="text-destructive">*</span></Label>
                      <Input value={form.payer_name} onChange={f('payer_name')} placeholder="e.g. John Doe" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t('payment.serviceType')} <span className="text-destructive">*</span></Label>
                      <Input value={form.service_type} onChange={f('service_type')} placeholder="e.g. Consultation, Lab Test" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>{t('label.amountTZS')} <span className="text-destructive">*</span></Label>
                        <Input type="number" min="0" value={form.amount} onChange={f('amount')} className="tabular-nums" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>{t('label.date')} <span className="text-destructive">*</span></Label>
                        <Input type="date" lang="en-GB" value={form.payment_date} onChange={f('payment_date')} />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t('expense.notes')}</Label>
                      <Textarea value={form.notes} onChange={f('notes')} placeholder={t('expense.notesPlaceholder')} rows={2} />
                    </div>
                    {!editing && (
                      <div className="space-y-2 border-t border-border pt-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <Pill className="w-4 h-4 text-primary" />
                            <span className="text-sm font-medium">Medicine Dispensing</span>
                            <span className="text-xs text-muted-foreground">(optional)</span>
                          </div>
                          <Button type="button" variant="outline" size="sm" onClick={() => setMedicineRows(r => [...r, EMPTY_MED_ROW()])}>
                            <Plus className="w-3.5 h-3.5 mr-1" /> Add Medicine
                          </Button>
                        </div>
                        {medicineRows.length > 0 && (
                          <div className="space-y-1">
                            <Label className="text-sm font-normal">Patient</Label>
                            <Select value={selectedPatientId} onValueChange={setSelectedPatientId}>
                              <SelectTrigger><SelectValue placeholder="Select patient for medicine..." /></SelectTrigger>
                              <SelectContent>
                                {patients.map(p => (
                                  <SelectItem key={p.id} value={p.id}>{p.full_name} ({p.patient_id})</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                        {medicineRows.map((row, idx) => (
                          <div key={idx} className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-muted-foreground">Medicine {idx + 1}</span>
                              <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => removeMedRow(idx)}>
                                <X className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div className="col-span-2 space-y-1">
                                <Label className="text-xs font-normal">Medicine Name</Label>
                                <Input value={row.medicine_name} onChange={e => updateMedRow(idx, 'medicine_name', e.target.value)} placeholder="e.g. Amoxicillin" className="h-8 text-sm" />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs font-normal">Qty</Label>
                                <Input type="number" min="1" value={row.quantity_issued} onChange={e => updateMedRow(idx, 'quantity_issued', e.target.value)} className="h-8 text-sm" />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs font-normal">Duration (days)</Label>
                                <Input type="number" min="1" value={row.duration} onChange={e => updateMedRow(idx, 'duration', e.target.value)} className="h-8 text-sm" />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs font-normal">Route</Label>
                                <Select value={row.route} onValueChange={v => updateMedRow(idx, 'route', v)}>
                                  <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                                  <SelectContent>{ROUTES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs font-normal">Frequency</Label>
                                <Select value={row.frequency} onValueChange={v => updateMedRow(idx, 'frequency', v)}>
                                  <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                                  <SelectContent>{FREQUENCIES.map(fr => <SelectItem key={fr} value={fr}>{fr}</SelectItem>)}</SelectContent>
                                </Select>
                              </div>
                              {row.frequency === 'Custom' && (
                                <div className="col-span-2 space-y-1">
                                  <Label className="text-xs font-normal">Custom Frequency</Label>
                                  <Input value={row.custom_freq} onChange={e => updateMedRow(idx, 'custom_freq', e.target.value)} placeholder="e.g. Every 8 hours" className="h-8 text-sm" />
                                </div>
                              )}
                              <div className="col-span-2 space-y-1">
                                <Label className="text-xs font-normal">Start Date</Label>
                                <Input type="date" value={row.start_date} onChange={e => updateMedRow(idx, 'start_date', e.target.value)} className="h-8 text-sm" />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setDialogOpen(false)}>{t('action.cancel')}</Button>
                    <Button onClick={handleSave} disabled={saving}>
                      {saving ? t('action.saving') : editing ? t('action.saveChanges') : t('payment.add')}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              {/* Delete Confirm */}
              <AlertDialog open={!!deleteId} onOpenChange={(o) => { if (!o) setDeleteId(null); }}>
                <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t('payment.deleteTitle')}</AlertDialogTitle>
                    <AlertDialogDescription>{t('payment.deleteConfirm')}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={handleDelete}
                      disabled={deleting}
                    >
                      {deleting ? t('action.deleting') : t('payment.deleteButton')}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </TabsContent>
          )}

          {/* ── Treatment & Payment tab ─────────────────────────── */}
          {showTreatment && (
            <TabsContent value="treatment" className="space-y-4 mt-0">
              <div className="flex items-center justify-between gap-3">
                <PageHeader icon={Stethoscope} title="Treatment & Payment"
                  subtitle="Record patient treatments, lab tests, medicines and payments"
                  className="mb-0 flex-1" />
                <Button onClick={() => { setEditingTreat(null); setTreatFormOpen(true); }} className="shrink-0 gap-2">
                  <Plus className="w-4 h-4" />
                  <span className="hidden md:inline">New Treatment & Payment</span>
                  <span className="md:hidden">Add</span>
                </Button>
              </div>
              <TreatmentPaymentRecentList
                branchId={selectedBranchId}
                canManage={canManageTreatmentPayments(role)}
                onEdit={(tp) => { setEditingTreat(tp); setTreatFormOpen(true); }}
              />
              <TreatmentPaymentForm
                open={treatFormOpen}
                onOpenChange={setTreatFormOpen}
                editing={editingTreatment}
                onSaved={() => setTreatFormOpen(false)}
              />
            </TabsContent>
          )}

          {/* ── Drug Sales tab ──────────────────────────────────── */}
          {showDrugSales && (
            <TabsContent value="drug-sales" className="mt-0">
              <DrugSalesTab />
            </TabsContent>
          )}

          {/* ── Injection Follow-up tab ──────────────────────────── */}
          {showInjectionFollowUp && (
            <TabsContent value="injection-followup" className="mt-0">
              <InjectionFollowUpReport
                branchId={selectedBranchId}
                canRecord={canCreateTreatmentPayment(role)}
              />
            </TabsContent>
          )}

          {/* ── Debtors tab ─────────────────────────────────────── */}
          {showDebtors && (
            <TabsContent value="debtors" className="mt-0">
              <DebtorsTab />
            </TabsContent>
          )}

          {/* ── Daily Collection tab ────────────────────────────── */}
          {showDailyCollection && (
            <TabsContent value="daily-collection" className="mt-0">
              <DailyCollectionTab />
            </TabsContent>
          )}

          {/* ── Treatment Report tab ────────────────────────────── */}
          {showTreatmentReport && (
            <TabsContent value="treatment-report" className="mt-0">
              <PatientTreatmentReport />
            </TabsContent>
          )}

          {/* ── Drug Sales Report tab ───────────────────────────── */}
          {showDrugReport && (
            <TabsContent value="drug-report" className="mt-0">
              <DrugSalesReportTab />
            </TabsContent>
          )}
        </Tabs>
      </div>
    </MainLayout>
  );
}
