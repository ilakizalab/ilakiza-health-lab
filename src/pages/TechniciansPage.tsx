import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { useLanguage } from '@/contexts/LanguageContext';
import { useBranch } from '@/contexts/BranchContext';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import PageHeader from '@/components/common/PageHeader';
import { UserCheck, Plus, Pencil, Trash2, Search, FlaskConical, ClipboardList } from 'lucide-react';
import type { Staff } from '@/types/types';

interface StaffForm {
  full_name: string;
  registration_number: string;
  phone: string;
  email: string;
  role: StaffRole;
  status: StaffStatus;
  license_number: string;
  department: string;
  notes: string;
}

type StaffRole = 'technician' | 'pathologist' | 'phlebotomist' | 'lab_manager';
type StaffStatus = 'active' | 'inactive' | 'on_leave';

const EMPTY_FORM: StaffForm = {
  full_name: '', registration_number: '', phone: '', email: '',
  role: 'technician', status: 'active', license_number: '',
  department: '', notes: '',
};

const ROLES: { value: StaffRole; label: string }[] = [
  { value: 'technician',    label: 'Technician' },
  { value: 'pathologist',   label: 'Pathologist' },
  { value: 'phlebotomist',  label: 'Phlebotomist' },
  { value: 'lab_manager',   label: 'Lab Manager' },
];

const STATUSES: { value: StaffStatus; label: string; color: string }[] = [
  { value: 'active',    label: 'Active',    color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400 border-emerald-200' },
  { value: 'inactive',  label: 'Inactive',  color: 'bg-slate-100 text-slate-800 dark:bg-slate-800/40 dark:text-slate-400 border-slate-200' },
  { value: 'on_leave',  label: 'On Leave',  color: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400 border-amber-200' },
];

const DEPARTMENTS = ['Hematology', 'Chemistry', 'Microbiology', 'Serology', 'Parasitology', 'Pathology', 'General'];

export default function TechniciansPage() {
  const { t: tr } = useLanguage();
  const navigate = useNavigate();
  const { selectedBranchId } = useBranch();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [filtered, setFiltered] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Staff | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Staff | null>(null);
  const [form, setForm] = useState<StaffForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  // Pending test counts per technician name
  const [pendingCounts, setPendingCounts] = useState<Record<string, number>>({});

  useEffect(() => { fetchStaff(); }, []);
  useEffect(() => {
    const q = search.toLowerCase();
    setFiltered(staff.filter(s =>
      s.full_name.toLowerCase().includes(q) ||
      (s.registration_number ?? '').toLowerCase().includes(q) ||
      (s.phone ?? '').toLowerCase().includes(q) ||
      (s.department ?? '').toLowerCase().includes(q)
    ));
  }, [search, staff]);

  const fetchStaff = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('staff')
        .select('*')
        .order('full_name');
      if (error) throw error;
      setStaff(Array.isArray(data) ? data : []);
    } catch {
      toast.error(tr('staff.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  // Fetch pending test counts grouped by technician name from profiles
  useEffect(() => {
    const fetchPendingCounts = async () => {
      try {
        let q = supabase
          .from('test_orders')
          .select('ordered_by, profiles:ordered_by(full_name, username)')
          .in('status', ['pending', 'in_progress']);
        if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
        const { data } = await q;
        if (!Array.isArray(data)) return;
        const counts: Record<string, number> = {};
        for (const row of data) {
          const profile = row.profiles as { full_name?: string; username?: string } | null;
          const name = profile?.full_name || profile?.username;
          if (name) counts[name] = (counts[name] ?? 0) + 1;
        }
        setPendingCounts(counts);
      } catch { /* non-fatal */ }
    };
    fetchPendingCounts();
  }, [selectedBranchId]);

  const openAdd = () => {
    setEditTarget(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (s: Staff) => {
    setEditTarget(s);
    setForm({
      full_name: s.full_name,
      registration_number: s.registration_number ?? '',
      phone: s.phone ?? '',
      email: s.email ?? '',
      role: (s.role as StaffRole) || 'technician',
      status: (s.status as StaffStatus) || 'active',
      license_number: s.license_number ?? '',
      department: s.department ?? '',
      notes: s.notes ?? '',
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.full_name.trim()) {
      toast.error(tr('staff.nameRequired'));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        registration_number: form.registration_number.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        role: form.role,
        status: form.status,
        license_number: form.license_number.trim() || null,
        department: form.department.trim() || null,
        notes: form.notes.trim() || null,
      };
      if (editTarget) {
        const { error } = await supabase.from('staff').update(payload).eq('id', editTarget.id);
        if (error) throw error;
        toast.success(tr('staff.updated'));
      } else {
        const { error } = await supabase.from('staff').insert(payload);
        if (error) throw error;
        toast.success(tr('staff.added'));
      }
      setDialogOpen(false);
      fetchStaff();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(msg.includes('duplicate') ? tr('staff.duplicateReg') : tr('staff.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const { error } = await supabase.from('staff').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      toast.success(tr('staff.deleted'));
      fetchStaff();
    } catch {
      toast.error(tr('staff.deleteFailed'));
    } finally {
      setDeleteTarget(null);
    }
  };

  const statusBadge = (status: string) => {
    const s = STATUSES.find(x => x.value === status) ?? STATUSES[0];
    return (
      <Badge variant="outline" className={`text-[10px] font-medium ${s.color}`}>
        {s.label}
      </Badge>
    );
  };

  const roleBadge = (role: string) => {
    const r = ROLES.find(x => x.value === role);
    return (
      <span className="text-xs text-muted-foreground">{r?.label ?? role}</span>
    );
  };

  return (
    <MainLayout>
      <div className="max-w-5xl mx-auto space-y-4">
        <PageHeader
          icon={UserCheck}
          title={tr('staff.title')}
          subtitle={tr('staff.subtitle')}
        />

        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder={tr('staff.search')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Button onClick={openAdd} className="gap-2 shrink-0">
            <Plus className="w-4 h-4" /> {tr('staff.add')}
          </Button>
        </div>

        {/* Cards */}
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-10 text-center text-muted-foreground">
              {search ? tr('staff.noSearch') : tr('staff.empty')}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map(s => {
              const pending = pendingCounts[s.full_name] ?? 0;
              return (
              <Card key={s.id} className="border hover:border-primary/30 transition-colors">
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-sm truncate">{s.full_name}</p>
                      {statusBadge(s.status)}
                      {pending > 0 && (
                        <Badge variant="destructive" className="text-[10px] gap-1 px-1.5">
                          <FlaskConical className="w-2.5 h-2.5" />
                          {pending} pending
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                      {s.registration_number && (
                        <span>Reg: <span className="text-foreground font-medium">{s.registration_number}</span></span>
                      )}
                      {s.department && (
                        <span>Dept: <span className="text-foreground font-medium">{s.department}</span></span>
                      )}
                      {roleBadge(s.role)}
                      {s.phone && <span>📞 {s.phone}</span>}
                      {s.email && <span>✉️ {s.email}</span>}
                      {s.license_number && (
                        <span>License: <span className="text-foreground font-medium">{s.license_number}</span></span>
                      )}
                    </div>
                    {s.notes && (
                      <p className="text-[11px] text-muted-foreground truncate">{s.notes}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto flex-wrap justify-end">
                    <Button
                      size="sm"
                      variant={pending > 0 ? 'default' : 'outline'}
                      className="h-8 gap-1.5 text-xs"
                      onClick={() => navigate('/pending-results')}
                      title="Angalia vipimo vinavyosubiri matokeo"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Vipimo</span>
                      {pending > 0 && <span>({pending})</span>}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => openEdit(s)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget(s)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editTarget ? tr('staff.edit') : tr('staff.add')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label>{tr('staff.fullName')} <span className="text-destructive">*</span></Label>
              <Input value={form.full_name} onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{tr('staff.registrationNumber')}</Label>
                <Input value={form.registration_number} onChange={e => setForm(f => ({ ...f, registration_number: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>{tr('staff.licenseNumber')}</Label>
                <Input value={form.license_number} onChange={e => setForm(f => ({ ...f, license_number: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{tr('staff.phone')}</Label>
                <Input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>{tr('staff.email')}</Label>
                <Input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{tr('staff.role')}</Label>
                <Select value={form.role} onValueChange={v => setForm(f => ({ ...f, role: v as StaffRole }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{tr('staff.status')}</Label>
                <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v as StaffStatus }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {STATUSES.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{tr('staff.department')}</Label>
              <Select value={form.department} onValueChange={v => setForm(f => ({ ...f, department: v }))}>
                <SelectTrigger><SelectValue placeholder={tr('staff.selectDept')} /></SelectTrigger>
                <SelectContent>
                  {DEPARTMENTS.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{tr('staff.notes')}</Label>
              <Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={3} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>{tr('action.cancel')}</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? '…' : tr('action.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Alert */}
      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr('staff.confirmDelete')}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr('staff.deleteDesc')} <strong>{deleteTarget?.full_name}</strong>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>{tr('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {tr('action.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
