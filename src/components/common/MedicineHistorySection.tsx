/**
 * MedicineHistorySection
 *
 * Shown on PatientDetailPage. Displays all MAR records + scheduled doses
 * with Pending / Given / Missed status, completion summary, and inline
 * add/edit/delete using the new route/frequency/duration schema.
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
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
import { Plus, Pencil, Trash2, Pill, Clock, CheckCircle, XCircle, Circle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import type { MedicineRecord, MedicineDose } from '@/types/types';
import { buildDoseTimes, ROUTES, FREQUENCIES } from '@/lib/medicineUtils';

const EMPTY_FORM = {
  medicine_name: '', quantity_issued: '1',
  patient_phone: '',
  route: 'Oral' as MedicineRecord['route'],
  frequency: 'OD' as MedicineRecord['frequency'],
  custom_freq: '',
  duration: '1',
  start_date: new Date().toISOString().split('T')[0],
};

interface RecordWithDoses extends MedicineRecord {
  doses: MedicineDose[];
}

function calcSummary(doses: MedicineDose[]) {
  const total = doses.length;
  const given = doses.filter(d => d.status === 'given').length;
  const missed = doses.filter(d => d.status === 'missed').length;
  const pending = doses.filter(d => d.status === 'pending').length;
  const pct = total > 0 ? Math.round((given / total) * 100) : 0;
  return { total, given, missed, pending, pct };
}

const statusColor: Record<string, string> = {
  given: 'text-green-600 bg-green-50 border-green-200',
  missed: 'text-red-500 bg-red-50 border-red-200',
  pending: 'text-muted-foreground bg-muted border-border',
};
const StatusIcon = ({ s }: { s: string }) =>
  s === 'given' ? <CheckCircle className="w-3.5 h-3.5 text-green-600" />
  : s === 'missed' ? <XCircle className="w-3.5 h-3.5 text-red-500" />
  : <Circle className="w-3.5 h-3.5 text-muted-foreground" />;

interface Props { patientId: string; }

export default function MedicineHistorySection({ patientId }: Props) {
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();

  const [records, setRecords] = useState<RecordWithDoses[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<MedicineRecord | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [doseSaving, setDoseSaving] = useState<string | null>(null);

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    try {
      const { data: recs, error: re } = await supabase
        .from('medicine_records').select('*').eq('patient_id', patientId)
        .order('created_at', { ascending: false });
      if (re) throw re;
      if (!recs || recs.length === 0) { setRecords([]); return; }
      const ids = recs.map((r: MedicineRecord) => r.id);
      const { data: doses, error: de } = await supabase
        .from('medicine_doses').select('*').in('record_id', ids)
        .order('scheduled_at', { ascending: true });
      if (de) throw de;
      const doseMap: Record<string, MedicineDose[]> = {};
      (doses ?? []).forEach((d: MedicineDose) => {
        if (!doseMap[d.record_id]) doseMap[d.record_id] = [];
        doseMap[d.record_id].push(d);
      });
      setRecords((recs as MedicineRecord[]).map(r => ({ ...r, doses: doseMap[r.id] ?? [] })));
    } catch { toast.error('Failed to load medicine history.'); }
    finally { setLoading(false); }
  }, [patientId]);

  useEffect(() => { fetchRecords(); }, [fetchRecords]);

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, start_date: new Date().toISOString().split('T')[0] });
    setDialogOpen(true);
  };
  const openEdit = (rec: MedicineRecord) => {
    setEditing(rec);
    setForm({
      patient_phone: rec.patient_phone ?? '',
      medicine_name: rec.medicine_name, quantity_issued: String(rec.quantity_issued),
      route: rec.route, frequency: rec.frequency, custom_freq: rec.custom_freq ?? '',
      duration: String(rec.duration), start_date: rec.start_date,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.medicine_name.trim()) { toast.error('Enter medicine name.'); return; }
    setSaving(true);
    try {
      const payload = {
        patient_id: patientId,
        patient_phone: form.patient_phone.trim() || null,
        medicine_name: form.medicine_name.trim(),
        quantity_issued: parseInt(form.quantity_issued) || 1,
        route: form.route, frequency: form.frequency,
        custom_freq: form.frequency === 'Custom' ? form.custom_freq || null : null,
        duration: parseInt(form.duration) || 1, start_date: form.start_date,
        branch_id: selectedBranchId ?? null,
      };
      if (editing) {
        const { error } = await supabase.from('medicine_records').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast.success('Medicine record updated.');
      } else {
        const { data: inserted, error } = await supabase
          .from('medicine_records').insert({ ...payload, created_by: profile?.id ?? null })
          .select('id').single();
        if (error) throw error;
        // Auto-generate dose schedule
        const doseTimes = buildDoseTimes(form.frequency, form.custom_freq, parseInt(form.duration) || 1, form.start_date);
        if (doseTimes.length > 0) {
          await supabase.from('medicine_doses').insert(
            doseTimes.map((t, i) => ({
              record_id: inserted.id, dose_number: i + 1,
              scheduled_at: t, status: 'pending',
              branch_id: selectedBranchId ?? null,
            }))
          );
        }
        toast.success('Medicine added with dose schedule.');
      }
      setDialogOpen(false); fetchRecords();
    } catch { toast.error('Failed to save.'); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('medicine_records').delete().eq('id', deleteId);
      if (error) throw error;
      toast.success('Record deleted.'); setDeleteId(null); fetchRecords();
    } catch { toast.error('Failed to delete.'); }
    finally { setDeleting(false); }
  };

  const markDose = async (dose: MedicineDose, newStatus: MedicineDose['status']) => {
    setDoseSaving(dose.id);
    try {
      const update: Partial<MedicineDose> = { status: newStatus };
      if (newStatus === 'given') {
        update.given_at = new Date().toISOString();
        update.given_by = profile?.id ?? null;
      } else {
        update.given_at = null; update.given_by = null;
      }
      const { error } = await supabase.from('medicine_doses').update(update).eq('id', dose.id);
      if (error) throw error;
      // Auto-complete parent if all given
      const rec = records.find(r => r.id === dose.record_id);
      if (rec) {
        const updatedDoses = rec.doses.map(d => d.id === dose.id ? { ...d, ...update } : d);
        const allGiven = updatedDoses.every(d => d.status === 'given');
        if (allGiven) await supabase.from('medicine_records').update({ status: 'completed' }).eq('id', rec.id);
        else if (rec.status === 'completed') await supabase.from('medicine_records').update({ status: 'in_progress' }).eq('id', rec.id);
      }
      fetchRecords();
    } catch { toast.error('Failed to update dose.'); }
    finally { setDoseSaving(null); }
  };

  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Pill className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold">Medication Administration Record</h3>
        </div>
        <Button size="sm" variant="outline" onClick={openAdd}>
          <Plus className="w-4 h-4 mr-1" /> Add Medicine
        </Button>
      </div>

      {loading ? (
        <div className="space-y-2">{[1,2].map(i => <Skeleton key={i} className="h-28 w-full" />)}</div>
      ) : records.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">No medicine records for this patient.</p>
      ) : (
        <div className="space-y-3">
          {records.map(rec => {
            const s = calcSummary(rec.doses);
            return (
              <Card key={rec.id} className="h-full flex flex-col">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap gap-2 items-start justify-between">
                    <div className="min-w-0 flex-1">
                      <CardTitle className="text-sm text-balance">{rec.medicine_name}</CardTitle>
                      <p className="text-xs text-muted-foreground">
                        {rec.patient_phone && <span className="mr-1">{rec.patient_phone} ·</span>}{rec.route} · {rec.frequency === 'Custom' ? rec.custom_freq : rec.frequency} · {rec.duration}d · Qty: {rec.quantity_issued}
                      </p>                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant={rec.status === 'completed' ? 'default' : 'secondary'} className="text-xs">
                        {rec.status === 'completed' ? '✓ Done' : `${s.pct}%`}
                      </Badge>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(rec)}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => setDeleteId(rec.id)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                  {/* Progress bar */}
                  <div className="w-full bg-muted rounded-full h-1 mt-1">
                    <div className="bg-primary rounded-full h-1 transition-all" style={{ width: `${s.pct}%` }} />
                  </div>
                  {/* Summary pills */}
                  <div className="flex flex-wrap gap-2 mt-1.5 text-xs">
                    <span className="text-muted-foreground">Total: {s.total}</span>
                    <span className="text-green-600">Given: {s.given}</span>
                    <span className="text-muted-foreground">Pending: {s.pending}</span>
                    {s.missed > 0 && <span className="text-red-500">Missed: {s.missed}</span>}
                  </div>
                </CardHeader>
                <CardContent className="flex-1">
                  {rec.doses.length === 0 ? (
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
                          {rec.doses.map(dose => (
                            <tr key={dose.id} className="border-b border-border/50 last:border-0">
                              <td className="py-1 pr-3 whitespace-nowrap font-medium">#{dose.dose_number}</td>
                              <td className="py-1 pr-3 whitespace-nowrap">
                                <div className="flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-muted-foreground shrink-0" />
                                  {new Date(dose.scheduled_at).toLocaleString('en-GB', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' })}
                                </div>
                              </td>
                              <td className="py-1 pr-3 whitespace-nowrap">
                                <div className="flex items-center gap-1">
                                  <StatusIcon s={dose.status} />
                                  <select
                                    value={dose.status}
                                    disabled={doseSaving === dose.id}
                                    onChange={e => markDose(dose, e.target.value as MedicineDose['status'])}
                                    className={`text-xs border rounded px-1 py-0.5 cursor-pointer ${statusColor[dose.status]}`}
                                  >
                                    <option value="pending">Pending</option>
                                    <option value="given">Given</option>
                                    <option value="missed">Missed</option>
                                  </select>
                                </div>
                              </td>
                              <td className="py-1 whitespace-nowrap text-muted-foreground">
                                {dose.given_at ? new Date(dose.given_at).toLocaleString('en-GB', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' }) : '—'}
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

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? 'Edit Medicine' : 'Add Medicine (MAR)'}</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-sm font-normal">Patient Phone Number</Label>
              <input
                type="tel"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={form.patient_phone}
                onChange={e => setForm(f => ({ ...f, patient_phone: e.target.value }))}
                placeholder="e.g. +255 712 345 678"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1">
                <Label className="text-sm font-normal">Medicine Name *</Label>
                <Input value={form.medicine_name} onChange={e => setForm(f => ({ ...f, medicine_name: e.target.value }))} placeholder="e.g. Ceftriaxone" />
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Quantity</Label>
                <Input type="number" min="1" value={form.quantity_issued} onChange={e => setForm(f => ({ ...f, quantity_issued: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Start Date</Label>
                <Input type="date" value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Route</Label>
                <Select value={form.route} onValueChange={v => setForm(f => ({ ...f, route: v as MedicineRecord['route'] }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{ROUTES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Frequency</Label>
                <Select value={form.frequency} onValueChange={v => setForm(f => ({ ...f, frequency: v as MedicineRecord['frequency'] }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{FREQUENCIES.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {form.frequency === 'Custom' && (
                <div className="col-span-2 space-y-1">
                  <Label className="text-sm font-normal">Custom Frequency</Label>
                  <Input value={form.custom_freq} onChange={e => setForm(f => ({ ...f, custom_freq: e.target.value }))} placeholder="e.g. Every 8 hours" />
                </div>
              )}
              <div className="space-y-1">
                <Label className="text-sm font-normal">Duration (days)</Label>
                <Input type="number" min="1" value={form.duration} onChange={e => setForm(f => ({ ...f, duration: e.target.value }))} />
              </div>
            </div>
            {!editing && (
              <p className="text-xs text-muted-foreground">
                This will auto-schedule {form.frequency !== 'Custom'
                  ? buildDoseTimes(form.frequency, form.custom_freq, parseInt(form.duration)||1, form.start_date).length
                  : '?'} doses.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <AlertDialog open={!!deleteId} onOpenChange={o => { if (!o) setDeleteId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Medicine Record</AlertDialogTitle>
            <AlertDialogDescription>This will permanently delete this medicine record and all scheduled doses. Continue?</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={deleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleting ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
