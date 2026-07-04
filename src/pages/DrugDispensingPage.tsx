/**
 * DrugDispensingPage — Medication Administration Record (MAR)
 * Route: /drug-dispensing  (admin + technician)
 *
 * - Dispense to REGISTERED patients (dropdown) or WALK-IN patients (name/phone/sex/age/address)
 * - Add/edit/delete medicine records with Route, Frequency, Duration
 * - Auto-generates scheduled doses on creation
 * - Inline Pending / Given / Missed status per dose
 * - Branch-filtered, mobile-friendly
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import PageHeader from '@/components/common/PageHeader';
import {
  Search, Plus, Pencil, Trash2, Pill, Clock, CheckCircle, XCircle, Circle,
  User, UserPlus,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { canAccessPayments } from '@/lib/permissions';
import { useStockCheck } from '@/hooks/useStockCheck';
import AccessDenied from '@/components/common/AccessDenied';
import type { MedicineRecord, MedicineDose, Patient } from '@/types/types';
import { buildDoseTimes, doseCountLabel, ROUTES, FREQUENCIES } from '@/lib/medicineUtils';

const SEX_OPTIONS = ['Male', 'Female', 'Other'];

const EMPTY_FORM = {
  patient_type: 'registered' as 'registered' | 'walk_in',
  patient_id: '',
  patient_phone: '',
  walkin_name: '',
  walkin_phone: '',
  walkin_sex: '',
  walkin_age: '',
  walkin_address: '',
  medicine_name: '',
  quantity_issued: '1',
  route: 'Oral' as MedicineRecord['route'],
  frequency: 'OD' as MedicineRecord['frequency'],
  custom_freq: '',
  duration: '1',
  start_date: new Date().toISOString().split('T')[0],
};

interface RecordWithDoses extends MedicineRecord {
  doses: MedicineDose[];
  patient?: Pick<Patient, 'id' | 'full_name' | 'patient_id'>;
}

// ── Normalised row that covers both medicine_records and patient_injections ──
interface UnifiedRow {
  id:           string;
  source:       'mar' | 'treatment';   // which table it came from
  name:         string;                // medicine/injection name
  patientName:  string;
  route:        string;
  frequency:    string;
  duration:     number;
  qty:          number;
  isWalkIn:     boolean;
  isCompleted:  boolean;   // true when record/injection is explicitly marked complete
  // MAR-specific
  rec?:         RecordWithDoses;
  // Treatment-specific
  inj?:         import('@/types/types').PatientInjection;
  // Unified dose list (normalised)
  doses:        UnifiedDose[];
}

interface UnifiedDose {
  id:           string;
  doseNumber:   number;
  scheduledAt:  string | null;
  status:       'given' | 'pending' | 'missed';
  givenAt:      string | null;
  // source discriminator
  source:       'mar' | 'treatment';
  recordId:     string;   // medicine_record.id OR patient_injection.id
}

function calcSummaryU(doses: UnifiedDose[]) {
  const total   = doses.length;
  const given   = doses.filter(d => d.status === 'given').length;
  const missed  = doses.filter(d => d.status === 'missed').length;
  const pending = doses.filter(d => d.status === 'pending').length;
  const pct     = total > 0 ? Math.round((given / total) * 100) : 0;
  return { total, given, missed, pending, pct };
}



const statusColor: Record<string, string> = {
  given:   'text-green-600 bg-green-50 border-green-200',
  missed:  'text-red-500 bg-red-50 border-red-200',
  pending: 'text-muted-foreground bg-muted border-border',
};

const StatusIcon = ({ s }: { s: string }) =>
  s === 'given'    ? <CheckCircle className="w-3.5 h-3.5 text-green-600" />
  : s === 'missed' ? <XCircle     className="w-3.5 h-3.5 text-red-500" />
  :                  <Circle      className="w-3.5 h-3.5 text-muted-foreground" />;



export default function DrugDispensingPage() {
  const { profile }          = useAuth();
  const { selectedBranchId } = useBranch();
  const { checkStock, deductStock } = useStockCheck();

  const [records,    setRecords]    = useState<RecordWithDoses[]>([]);
  const [injections, setInjections] = useState<import('@/types/types').PatientInjection[]>([]);
  const [patients,   setPatients]   = useState<Pick<Patient, 'id' | 'full_name' | 'patient_id'>[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [search,     setSearch]     = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing,    setEditing]    = useState<MedicineRecord | null>(null);
  const [form,       setForm]       = useState({ ...EMPTY_FORM });
  const [saving,     setSaving]     = useState(false);
  const [deleteId,   setDeleteId]   = useState<string | null>(null);
  const [deleting,   setDeleting]   = useState(false);
  const [doseSaving, setDoseSaving] = useState<string | null>(null);
  const [outOfStockName, setOutOfStockName] = useState<string | null>(null);
  const [pendingSavePayload, setPendingSavePayload] = useState<(() => Promise<void>) | null>(null);

  if (!canAccessPayments(profile?.role)) return <AccessDenied />;

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const { data: pats } = await supabase
        .from('patients').select('id, full_name, patient_id').order('full_name');
      setPatients(Array.isArray(pats) ? pats : []);

      // ── 1. medicine_records (manually-added MAR) ────────────────────────
      let rq = supabase.from('medicine_records').select('*').order('created_at', { ascending: false });
      if (selectedBranchId) rq = rq.or(`branch_id.eq.${selectedBranchId},branch_id.is.null`);
      const { data: recs, error: re } = await rq;
      if (re) throw re;

      let recordsWithDoses: RecordWithDoses[] = [];
      if (recs && recs.length > 0) {
        const ids = (recs as MedicineRecord[]).map(r => r.id);
        const { data: doses, error: de } = await supabase
          .from('medicine_doses').select('*').in('record_id', ids)
          .order('scheduled_at', { ascending: true });
        if (de) throw de;
        const doseMap: Record<string, MedicineDose[]> = {};
        (doses ?? []).forEach((d: MedicineDose) => {
          if (!doseMap[d.record_id]) doseMap[d.record_id] = [];
          doseMap[d.record_id].push(d);
        });
        const patMap: Record<string, Pick<Patient, 'id' | 'full_name' | 'patient_id'>> = {};
        (pats ?? []).forEach((p: Pick<Patient, 'id' | 'full_name' | 'patient_id'>) => { patMap[p.id] = p; });
        recordsWithDoses = (recs as MedicineRecord[]).map(r => ({
          ...r, doses: doseMap[r.id] ?? [],
          patient: r.patient_id ? patMap[r.patient_id] : undefined,
        }));
      }
      setRecords(recordsWithDoses);

      // ── 2. patient_injections (from Treatment & Payment) ────────────────
      let iq = supabase
        .from('patient_injections')
        .select('*, injection_doses(*)')
        .order('created_at', { ascending: false });
      if (selectedBranchId) iq = iq.or(`branch_id.eq.${selectedBranchId},branch_id.is.null`);
      const { data: injs, error: ie } = await iq;
      if (ie) throw ie;
      setInjections(Array.isArray(injs) ? (injs as import('@/types/types').PatientInjection[]) : []);
    } catch { toast.error('Failed to load records.'); }
    finally { setLoading(false); }
  }, [selectedBranchId]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // ── Build unified rows ─────────────────────────────────────────────────
  const allRows: UnifiedRow[] = [
    ...records.map((rec): UnifiedRow => ({
      id: rec.id, source: 'mar',
      name: rec.medicine_name,
      patientName: rec.patient_type === 'walk_in' ? (rec.walkin_name ?? 'Walk-in') : (rec.patient?.full_name ?? '—'),
      route: rec.route ?? '',
      frequency: rec.frequency === 'Custom' ? (rec.custom_freq ?? 'Custom') : (rec.frequency ?? ''),
      duration: rec.duration ?? 0,
      qty: rec.quantity_issued ?? 1,
      isWalkIn: rec.patient_type === 'walk_in',
      isCompleted: rec.status === 'completed',
      rec,
      doses: rec.doses.map((d): UnifiedDose => ({
        id: d.id, doseNumber: d.dose_number,
        scheduledAt: d.scheduled_at ?? null,
        status: d.status as UnifiedDose['status'],
        givenAt: d.given_at ?? null,
        source: 'mar', recordId: rec.id,
      })),
    })),
    ...injections.map((inj): UnifiedRow => {
      const injDoses = (inj.injection_doses ?? []) as import('@/types/types').InjectionDose[];
      return {
        id: inj.id!, source: 'treatment',
        name: inj.injection_name + (inj.strength ? ` ${inj.strength}` : ''),
        patientName: inj.patient_name ?? '—',
        route: inj.route ?? 'IM Injection',
        frequency: inj.frequency ?? '',
        duration: Number(inj.total_treatment_days) || 0,
        qty: inj.total_prescribed ?? 1,
        isWalkIn: false,
        isCompleted: !!inj.completed,
        inj,
        doses: injDoses
          .slice()
          .sort((a, b) => (a.dose_number ?? 0) - (b.dose_number ?? 0))
          .map((d): UnifiedDose => ({
            id: d.id!, doseNumber: d.dose_number,
            scheduledAt: d.scheduled_datetime ?? (d.scheduled_date ? `${d.scheduled_date}T${d.scheduled_time ?? '00:00'}:00` : null),
            status: d.completed ? 'given' : 'pending',
            givenAt: d.date_given ? `${d.date_given}T${d.time_given ?? '00:00'}:00` : null,
            source: 'treatment', recordId: inj.id!,
          })),
      };
    }),
  ];

  const q = search.trim().toLowerCase();
  const visible = q
    ? allRows.filter(r =>
        r.name.toLowerCase().includes(q) ||
        r.patientName.toLowerCase().includes(q)
      )
    : allRows;

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, start_date: new Date().toISOString().split('T')[0] });
    setDialogOpen(true);
  };

  const openEdit = (rec: MedicineRecord) => {
    setEditing(rec);
    setForm({
      patient_type:   rec.patient_type ?? 'registered',
      patient_id:     rec.patient_id     ?? '',
      patient_phone:  rec.patient_phone  ?? '',
      walkin_name:    rec.walkin_name    ?? '',
      walkin_phone:   rec.walkin_phone   ?? '',
      walkin_sex:     rec.walkin_sex     ?? '',
      walkin_age:     rec.walkin_age     ?? '',
      walkin_address: rec.walkin_address ?? '',
      medicine_name:  rec.medicine_name,
      quantity_issued:String(rec.quantity_issued),
      route:          rec.route,
      frequency:      rec.frequency,
      custom_freq:    rec.custom_freq ?? '',
      duration:       String(rec.duration),
      start_date:     rec.start_date,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (form.patient_type === 'registered' && !form.patient_id) {
      toast.error('Please select a patient.'); return;
    }
    if (form.patient_type === 'walk_in' && !form.walkin_name.trim()) {
      toast.error("Please enter the walk-in patient's full name."); return;
    }
    if (!form.medicine_name.trim()) { toast.error('Enter medicine name.'); return; }

    // ── Inventory stock check ─────────────────────────────────────
    if (!editing) {
      const stockInfo = await checkStock(form.medicine_name.trim(), 'medicines', selectedBranchId);
      if (stockInfo && stockInfo.currentStock === 0) {
        // Block and ask for confirmation
        setPendingSavePayload(() => () => doSave());
        setOutOfStockName(form.medicine_name.trim());
        return;
      }
      if (stockInfo && stockInfo.currentStock <= stockInfo.minStock) {
        toast.warning(`⚠️ ${form.medicine_name.trim()} is running low (${stockInfo.currentStock} ${stockInfo.unit}s left). Consider restocking.`);
      }
    }

    await doSave();
  };

  const doSave = async () => {
    setSaving(true);
    try {
      const isWalkIn = form.patient_type === 'walk_in';
      const payload = {
        patient_type:   form.patient_type,
        patient_id:     isWalkIn ? null : form.patient_id,
        patient_phone:  (!isWalkIn && form.patient_phone.trim()) ? form.patient_phone.trim() : null,
        walkin_name:    isWalkIn ? form.walkin_name.trim()    : null,
        walkin_phone:   isWalkIn ? (form.walkin_phone.trim()   || null) : null,
        walkin_sex:     isWalkIn ? (form.walkin_sex            || null) : null,
        walkin_age:     isWalkIn ? (form.walkin_age.trim()     || null) : null,
        walkin_address: isWalkIn ? (form.walkin_address.trim() || null) : null,
        medicine_name:  form.medicine_name.trim(),
        quantity_issued:parseInt(form.quantity_issued) || 1,
        route:          form.route,
        frequency:      form.frequency,
        custom_freq:    form.frequency === 'Custom' ? (form.custom_freq || null) : null,
        duration:       parseInt(form.duration) || 1,
        start_date:     form.start_date,
        branch_id:      selectedBranchId ?? null,
      };

      if (editing) {
        const { error } = await supabase.from('medicine_records').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast.success('Record updated.');
      } else {
        const { data: inserted, error } = await supabase
          .from('medicine_records')
          .insert({ ...payload, created_by: profile?.id ?? null })
          .select('id').single();
        if (error) throw error;
        const doseTimes = buildDoseTimes(
          form.frequency, form.custom_freq, parseInt(form.duration) || 1, form.start_date
        );
        if (doseTimes.length > 0) {
          await supabase.from('medicine_doses').insert(
            doseTimes.map((t, i) => ({
              record_id: inserted.id, dose_number: i + 1,
              scheduled_at: t, status: 'pending', branch_id: selectedBranchId ?? null,
            }))
          );
        }
        const label = isWalkIn
          ? form.walkin_name.trim()
          : (patients.find(p => p.id === form.patient_id)?.full_name ?? 'Patient');

        // ── Deduct dispensed quantity from inventory ──────────────────
        const qty = parseInt(form.quantity_issued) || 1;
        const invItem = await checkStock(form.medicine_name.trim(), 'medicines', selectedBranchId);
        if (invItem?.itemId) {
          const ok = await deductStock(
            invItem.itemId,
            qty,
            `Dispensed for patient: ${label}`,
            profile?.id,
            selectedBranchId,
            inserted.id,
            'medicine_record',
          );
          const updated = await checkStock(form.medicine_name.trim(), 'medicines', selectedBranchId);
          const remaining = updated?.currentStock ?? null;
          if (ok) {
            toast.success(
              `Medicine added for ${label} — ${doseTimes.length} doses scheduled. ` +
              `📦 ${qty} ${form.medicine_name.trim()} unit(s) deducted` +
              (remaining !== null ? ` · ${remaining} remaining in stock` : ''),
            );
          } else {
            toast.success(`Medicine added for ${label} — ${doseTimes.length} doses scheduled.`);
            toast.warning(`⚠️ Stock deduction failed for ${form.medicine_name.trim()} — check inventory.`);
          }
        } else {
          toast.success(`Medicine added for ${label} — ${doseTimes.length} doses scheduled.`);
          toast.warning(`⚠️ ${form.medicine_name.trim()} not found in inventory — add it to track stock.`);
        }
      }
      setDialogOpen(false); fetchAll();
    } catch { toast.error('Failed to save.'); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('medicine_records').delete().eq('id', deleteId);
      if (error) throw error;
      toast.success('Deleted.'); setDeleteId(null); fetchAll();
    } catch { toast.error('Failed to delete.'); }
    finally { setDeleting(false); }
  };

  const markDose = async (dose: UnifiedDose, newStatus: 'given' | 'pending' | 'missed') => {
    setDoseSaving(dose.id);
    try {
      if (dose.source === 'mar') {
        // medicine_doses table
        const update: Partial<MedicineDose> = { status: newStatus };
        if (newStatus === 'given') {
          update.given_at = new Date().toISOString(); update.given_by = profile?.id ?? null;
        } else { update.given_at = null; update.given_by = null; }
        const { error } = await supabase.from('medicine_doses').update(update).eq('id', dose.id);
        if (error) throw error;
        const rec = records.find(r => r.id === dose.recordId);
        if (rec) {
          const updatedDoses = rec.doses.map(d => d.id === dose.id ? { ...d, ...update } : d);
          const allGiven = updatedDoses.length > 0 && updatedDoses.every(d => d.status === 'given');
          if (allGiven)
            await supabase.from('medicine_records').update({ status: 'completed' }).eq('id', rec.id);
          else if (rec.status === 'completed')
            await supabase.from('medicine_records').update({ status: 'in_progress' }).eq('id', rec.id);
        }
      } else {
        // injection_doses table
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0];
        const timeStr = now.toTimeString().slice(0, 5);
        const { error } = await supabase.from('injection_doses').update({
          completed:  newStatus === 'given',
          date_given: newStatus === 'given' ? dateStr : null,
          time_given: newStatus === 'given' ? timeStr : null,
        }).eq('id', dose.id);
        if (error) throw error;
        // Update injections_given count on the parent record
        const inj = injections.find(i => i.id === dose.recordId);
        if (inj) {
          const updatedGiven = newStatus === 'given'
            ? (inj.injections_given ?? 0) + 1
            : Math.max(0, (inj.injections_given ?? 0) - 1);
          const allDone = updatedGiven >= (inj.total_prescribed ?? 1);
          await supabase.from('patient_injections').update({
            injections_given: updatedGiven,
            completed: allDone,
          }).eq('id', dose.recordId);
        }
      }
      fetchAll();
    } catch { toast.error('Failed to update dose.'); }
    finally { setDoseSaving(null); }
  };

  const previewCount = doseCountLabel(form.frequency, parseInt(form.duration) || 1);

  return (
    <MainLayout>
      <div className="space-y-4 p-4 md:p-6">
        <PageHeader title="Drug Dispensing" subtitle="Medication Administration Record (MAR)" icon={Pill} />

        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-sm min-w-0">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search medicine or patient..." value={search}
              onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Button onClick={openAdd} className="shrink-0">
            <Plus className="w-4 h-4 mr-2" /> Add Medicine
          </Button>
        </div>

        {loading ? (
          <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-40 w-full" />)}</div>
        ) : visible.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <Pill className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <p className="text-sm">No medicine records found.</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {visible.map(row => {
              const s = calcSummaryU(row.doses);
              const effectivePct = row.isCompleted ? 100 : s.pct;
              const isDone = effectivePct === 100;
              return (
                <Card key={`${row.source}-${row.id}`} className="h-full flex flex-col">
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap gap-2 items-start justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <CardTitle className="text-sm text-balance">{row.name}</CardTitle>
                          {row.source === 'treatment' && (
                            <Badge variant="outline" className="text-xs h-4 px-1.5 py-0 border-primary/40 text-primary shrink-0">
                              From T&amp;P
                            </Badge>
                          )}
                          {row.isWalkIn && (
                            <Badge variant="outline" className="text-xs h-4 px-1 py-0 border-amber-400 text-amber-700 dark:text-amber-400 shrink-0">
                              Walk-in
                            </Badge>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground">{row.patientName}</span>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {row.route} · {row.frequency}{row.duration ? ` · ${row.duration}d` : ''} · Qty: {row.qty}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge variant={isDone ? 'default' : 'secondary'} className="text-xs">
                          {isDone ? '✓ Done' : `${effectivePct}%`}
                        </Badge>
                        {row.source === 'mar' && row.rec && (
                          <>
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(row.rec!)}>
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive"
                              onClick={() => setDeleteId(row.rec!.id)}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="w-full bg-muted rounded-full h-1.5 mt-2">
                      <div className={`rounded-full h-1.5 transition-all ${isDone ? 'bg-green-500' : 'bg-primary'}`}
                        style={{ width: `${effectivePct}%` }} />
                    </div>
                    <div className="flex flex-wrap gap-3 mt-1.5 text-xs">
                      <span className="text-muted-foreground">Total: <strong>{s.total}</strong></span>
                      <span className="text-green-600">Given: <strong>{isDone && s.given === 0 ? s.total || row.qty : s.given}</strong></span>
                      <span className="text-muted-foreground">Pending: <strong>{isDone ? 0 : s.pending}</strong></span>
                      {!isDone && s.missed > 0 && <span className="text-red-500">Missed: <strong>{s.missed}</strong></span>}
                    </div>
                  </CardHeader>
                  <CardContent className="flex-1">
                    {row.doses.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No doses scheduled.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs min-w-max">
                          <thead>
                            <tr className="border-b border-border">
                              <th className="text-left py-1 pr-3 font-medium whitespace-nowrap">Dose #</th>
                              <th className="text-left py-1 pr-3 font-medium whitespace-nowrap">Scheduled</th>
                              <th className="text-left py-1 pr-3 font-medium whitespace-nowrap">Status</th>
                              <th className="text-left py-1 font-medium whitespace-nowrap">Given At</th>
                            </tr>
                          </thead>
                          <tbody>
                            {row.doses.map(dose => (
                              <tr key={dose.id} className="border-b border-border/50 last:border-0">
                                <td className="py-1 pr-3 whitespace-nowrap font-medium">#{dose.doseNumber}</td>
                                <td className="py-1 pr-3 whitespace-nowrap">
                                  <div className="flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-muted-foreground shrink-0" />
                                    {dose.scheduledAt
                                      ? new Date(dose.scheduledAt).toLocaleString('en-GB', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' })
                                      : '—'}
                                  </div>
                                </td>
                                <td className="py-1 pr-3 whitespace-nowrap">
                                  <div className="flex items-center gap-1">
                                    <StatusIcon s={dose.status} />
                                    <select
                                      value={dose.status}
                                      disabled={doseSaving === dose.id}
                                      onChange={e => markDose(dose, e.target.value as 'given' | 'pending' | 'missed')}
                                      className={`text-xs border rounded px-1 py-0.5 cursor-pointer ${statusColor[dose.status]}`}
                                    >
                                      <option value="pending">Pending</option>
                                      <option value="given">Given</option>
                                      {dose.source === 'mar' && <option value="missed">Missed</option>}
                                    </select>
                                  </div>
                                </td>
                                <td className="py-1 whitespace-nowrap text-muted-foreground">
                                  {dose.givenAt
                                    ? new Date(dose.givenAt).toLocaleString('en-GB', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' })
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Medicine Record' : 'Add Medicine (MAR)'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">

            {/* Patient type toggle */}
            {!editing && (
              <div className="space-y-1.5">
                <Label className="text-sm font-normal">Patient Type *</Label>
                <div className="flex rounded-lg border border-border overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setForm(f => ({
                      ...f, patient_type: 'registered',
                      walkin_name: '', walkin_phone: '', walkin_sex: '', walkin_age: '', walkin_address: '',
                    }))}
                    className={[
                      'flex-1 flex items-center justify-center gap-1.5 h-9 text-xs font-medium transition-colors',
                      form.patient_type === 'registered'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background text-muted-foreground hover:bg-muted',
                    ].join(' ')}
                  >
                    <User className="w-3.5 h-3.5" /> Registered Patient
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(f => ({ ...f, patient_type: 'walk_in', patient_id: '' }))}
                    className={[
                      'flex-1 flex items-center justify-center gap-1.5 h-9 text-xs font-medium border-l border-border transition-colors',
                      form.patient_type === 'walk_in'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background text-muted-foreground hover:bg-muted',
                    ].join(' ')}
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Walk-in Patient
                  </button>
                </div>
              </div>
            )}

            {/* Registered: patient dropdown + phone */}
            {form.patient_type === 'registered' && !editing && (
              <>
                <div className="space-y-1">
                  <Label className="text-sm font-normal">Patient *</Label>
                  <Select value={form.patient_id} onValueChange={v => setForm(f => ({ ...f, patient_id: v }))}>
                    <SelectTrigger><SelectValue placeholder="Select patient…" /></SelectTrigger>
                    <SelectContent>
                      {patients.map(p => (
                        <SelectItem key={p.id} value={p.id}>{p.full_name} ({p.patient_id})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-sm font-normal">Patient Phone Number</Label>
                  <Input type="tel" value={form.patient_phone}
                    onChange={e => setForm(f => ({ ...f, patient_phone: e.target.value }))}
                    placeholder="e.g. +255 712 345 678" />
                </div>
              </>
            )}

            {/* Walk-in: name/phone/sex/age/address */}
            {form.patient_type === 'walk_in' && (
              <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/20 p-3">
                <p className="text-xs font-medium text-amber-800 dark:text-amber-400 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5" /> Walk-in Patient Details
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2 space-y-1">
                    <Label className="text-sm font-normal">Full Name *</Label>
                    <Input value={form.walkin_name}
                      onChange={e => setForm(f => ({ ...f, walkin_name: e.target.value }))}
                      placeholder="Patient's full name" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-sm font-normal">Phone Number</Label>
                    <Input type="tel" value={form.walkin_phone}
                      onChange={e => setForm(f => ({ ...f, walkin_phone: e.target.value }))}
                      placeholder="+255 7xx xxx xxx" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-sm font-normal">Age</Label>
                    <Input value={form.walkin_age}
                      onChange={e => setForm(f => ({ ...f, walkin_age: e.target.value }))}
                      placeholder="e.g. 34" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-sm font-normal">Sex</Label>
                    <Select
                      value={form.walkin_sex || 'unset'}
                      onValueChange={v => setForm(f => ({ ...f, walkin_sex: v === 'unset' ? '' : v }))}
                    >
                      <SelectTrigger><SelectValue placeholder="Select…" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unset">— Not specified —</SelectItem>
                        {SEX_OPTIONS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-2 space-y-1">
                    <Label className="text-sm font-normal">
                      Address <span className="text-muted-foreground">(optional)</span>
                    </Label>
                    <Input value={form.walkin_address}
                      onChange={e => setForm(f => ({ ...f, walkin_address: e.target.value }))}
                      placeholder="e.g. Kariakoo, Dar es Salaam" />
                  </div>
                </div>
              </div>
            )}

            {/* Medicine details */}
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1">
                <Label className="text-sm font-normal">Medicine Name *</Label>
                <Input value={form.medicine_name}
                  onChange={e => setForm(f => ({ ...f, medicine_name: e.target.value }))}
                  placeholder="e.g. Ceftriaxone" />
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Quantity</Label>
                <Input type="number" min="1" value={form.quantity_issued}
                  onChange={e => setForm(f => ({ ...f, quantity_issued: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Start Date</Label>
                <Input type="date" value={form.start_date}
                  onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Route</Label>
                <Select value={form.route}
                  onValueChange={v => setForm(f => ({ ...f, route: v as MedicineRecord['route'] }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{ROUTES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Frequency</Label>
                <Select value={form.frequency}
                  onValueChange={v => setForm(f => ({ ...f, frequency: v as MedicineRecord['frequency'] }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{FREQUENCIES.map(fr => <SelectItem key={fr} value={fr}>{fr}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {form.frequency === 'Custom' && (
                <div className="col-span-2 space-y-1">
                  <Label className="text-sm font-normal">Custom Frequency Description</Label>
                  <Input value={form.custom_freq}
                    onChange={e => setForm(f => ({ ...f, custom_freq: e.target.value }))}
                    placeholder="e.g. Every 8 hours" />
                </div>
              )}
              <div className="space-y-1">
                <Label className="text-sm font-normal">Duration (days)</Label>
                <Input type="number" min="1" value={form.duration}
                  onChange={e => setForm(f => ({ ...f, duration: e.target.value }))} />
              </div>
            </div>

            {!editing && (
              <p className="text-xs text-muted-foreground">
                {previewCount} will be auto-scheduled from {form.start_date}.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <AlertDialog open={!!deleteId} onOpenChange={o => { if (!o) setDeleteId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Medicine Record</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this medicine record and all scheduled doses. Continue?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleting ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Out-of-Stock Warning */}
      <AlertDialog open={!!outOfStockName} onOpenChange={o => { if (!o) { setOutOfStockName(null); setPendingSavePayload(null); } }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              ⚠️ Medicine Out of Stock
            </AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{outOfStockName}</strong> is currently out of stock in inventory.
              Dispensing this medicine will not deduct from inventory since there is no stock recorded.
              Do you want to proceed anyway?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => { setOutOfStockName(null); setPendingSavePayload(null); }}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                setOutOfStockName(null);
                if (pendingSavePayload) { await pendingSavePayload(); setPendingSavePayload(null); }
              }}>
              Dispense Anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
