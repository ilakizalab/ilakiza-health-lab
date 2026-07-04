import { useEffect, useState } from 'react';
import { supabase } from '@/db/supabase';
import { useLanguage } from '@/contexts/LanguageContext';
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
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import PageHeader from '@/components/common/PageHeader';
import {
  GitBranch, Plus, Pencil, Search, ToggleLeft, ToggleRight,
  Phone, Mail, MapPin, User, Star, Eye,
} from 'lucide-react';
import type { Branch } from '@/types/types';
import { useBranch } from '@/contexts/BranchContext';

interface BranchForm {
  name: string;
  code: string;
  address: string;
  phone: string;
  email: string;
  manager_name: string;
}

const EMPTY_FORM: BranchForm = {
  name: '', code: '', address: '', phone: '', email: '', manager_name: '',
};

export default function BranchesPage() {
  const { t: tr } = useLanguage();
  const { refetchBranches } = useBranch();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [filtered, setFiltered] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Branch | null>(null);
  const [viewTarget, setViewTarget] = useState<Branch | null>(null);
  const [toggleTarget, setToggleTarget] = useState<Branch | null>(null);
  const [form, setForm] = useState<BranchForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => { fetchBranches(); }, []);

  useEffect(() => {
    const q = search.toLowerCase();
    setFiltered(branches.filter(b =>
      b.name.toLowerCase().includes(q) ||
      b.code.toLowerCase().includes(q) ||
      (b.address ?? '').toLowerCase().includes(q) ||
      (b.manager_name ?? '').toLowerCase().includes(q)
    ));
  }, [search, branches]);

  const fetchBranches = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('branches')
        .select('*')
        .order('is_main', { ascending: false })
        .order('name');
      if (error) throw error;
      setBranches(Array.isArray(data) ? (data as Branch[]) : []);
    } catch {
      toast.error(tr('branch.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const openAdd = () => {
    setEditTarget(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (b: Branch) => {
    setEditTarget(b);
    setForm({
      name: b.name,
      code: b.code,
      address: b.address ?? '',
      phone: b.phone ?? '',
      email: b.email ?? '',
      manager_name: b.manager_name ?? '',
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error(tr('branch.nameRequired')); return; }
    if (!form.code.trim()) { toast.error(tr('branch.codeRequired')); return; }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        address: form.address.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        manager_name: form.manager_name.trim() || null,
      };
      if (editTarget) {
        const { error } = await supabase.from('branches').update(payload).eq('id', editTarget.id);
        if (error) throw error;
        toast.success(tr('branch.updated'));
      } else {
        const { error } = await supabase.from('branches').insert({ ...payload, status: 'active' });
        if (error) throw error;
        toast.success(tr('branch.added'));
      }
      setDialogOpen(false);
      fetchBranches();
      refetchBranches();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '';
      toast.error(msg.includes('duplicate') ? tr('branch.duplicateCode') : tr('branch.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async () => {
    if (!toggleTarget) return;
    if (toggleTarget.is_main) { toast.error(tr('branch.cannotDeactivateMain')); setToggleTarget(null); return; }
    const newStatus = toggleTarget.status === 'active' ? 'inactive' : 'active';
    try {
      const { error } = await supabase.from('branches').update({ status: newStatus }).eq('id', toggleTarget.id);
      if (error) throw error;
      toast.success(newStatus === 'active' ? tr('branch.activated') : tr('branch.deactivated'));
      fetchBranches();
      refetchBranches();
    } catch {
      toast.error(tr('branch.saveFailed'));
    } finally {
      setToggleTarget(null);
    }
  };

  const statusBadge = (b: Branch) => (
    <Badge variant="outline" className={b.status === 'active'
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400 border-emerald-200 text-[10px]'
      : 'bg-slate-100 text-slate-600 dark:bg-slate-800/40 dark:text-slate-400 border-slate-200 text-[10px]'}>
      {b.status === 'active' ? tr('branch.active') : tr('branch.inactive')}
    </Badge>
  );

  return (
    <MainLayout>
      <div className="max-w-5xl mx-auto space-y-4">
        <PageHeader icon={GitBranch} title={tr('branch.title')} subtitle={tr('branch.subtitle')} />

        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder={tr('branch.search')} value={search}
              onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Button onClick={openAdd} className="gap-2 shrink-0">
            <Plus className="w-4 h-4" /> {tr('branch.add')}
          </Button>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {[
            { label: tr('branch.total'),    value: branches.length },
            { label: tr('branch.active'),   value: branches.filter(b => b.status === 'active').length },
            { label: tr('branch.inactive'), value: branches.filter(b => b.status === 'inactive').length },
          ].map(s => (
            <Card key={s.label} className="border h-full">
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold tabular-nums">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* List */}
        {loading ? (
          <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
        ) : filtered.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-10 text-center text-muted-foreground">
              {search ? tr('branch.noSearch') : tr('branch.empty')}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map(b => (
              <Card key={b.id} className={`border transition-colors ${b.status === 'inactive' ? 'opacity-60' : 'hover:border-primary/30'}`}>
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      {b.is_main && <Star className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                      <p className="font-semibold text-sm text-balance">{b.name}</p>
                      <Badge variant="outline" className="text-[10px] font-mono">{b.code}</Badge>
                      {statusBadge(b)}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                      {b.address && <span className="flex items-center gap-1"><MapPin className="w-3 h-3 shrink-0" />{b.address}</span>}
                      {b.phone && <span className="flex items-center gap-1"><Phone className="w-3 h-3 shrink-0" />{b.phone}</span>}
                      {b.email && <span className="flex items-center gap-1"><Mail className="w-3 h-3 shrink-0" />{b.email}</span>}
                      {b.manager_name && <span className="flex items-center gap-1"><User className="w-3 h-3 shrink-0" />{b.manager_name}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => setViewTarget(b)}>
                      <Eye className="w-3.5 h-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => openEdit(b)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost"
                      className={`h-8 w-8 p-0 ${b.status === 'active' ? 'text-destructive hover:text-destructive' : 'text-emerald-600 hover:text-emerald-700'}`}
                      onClick={() => setToggleTarget(b)}
                      disabled={b.is_main}
                      title={b.is_main ? tr('branch.cannotDeactivateMain') : ''}>
                      {b.status === 'active'
                        ? <ToggleRight className="w-4 h-4" />
                        : <ToggleLeft className="w-4 h-4" />}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editTarget ? tr('branch.edit') : tr('branch.add')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1.5">
                <Label>{tr('branch.name')} <span className="text-destructive">*</span></Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>{tr('branch.code')} <span className="text-destructive">*</span></Label>
                <Input value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. MAIN" className="font-mono" />
              </div>
              <div className="space-y-1.5">
                <Label>{tr('branch.phone')}</Label>
                <Input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label>{tr('branch.email')}</Label>
                <Input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label>{tr('branch.manager')}</Label>
                <Input value={form.manager_name} onChange={e => setForm(f => ({ ...f, manager_name: e.target.value }))} />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label>{tr('branch.address')}</Label>
                <Textarea value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} rows={2} />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>{tr('action.cancel')}</Button>
            <Button onClick={handleSave} disabled={saving}>{saving ? '…' : tr('action.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Details Dialog */}
      <Dialog open={!!viewTarget} onOpenChange={() => setViewTarget(null)}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {viewTarget?.is_main && <Star className="w-4 h-4 text-amber-500" />}
              {viewTarget?.name}
            </DialogTitle>
          </DialogHeader>
          {viewTarget && (
            <div className="space-y-3 py-1">
              {[
                { label: tr('branch.code'),    value: viewTarget.code },
                { label: tr('branch.address'), value: viewTarget.address },
                { label: tr('branch.phone'),   value: viewTarget.phone },
                { label: tr('branch.email'),   value: viewTarget.email },
                { label: tr('branch.manager'), value: viewTarget.manager_name },
                { label: tr('branch.status'),  value: viewTarget.status === 'active' ? tr('branch.active') : tr('branch.inactive') },
              ].map(r => r.value && (
                <div key={r.label} className="flex items-start justify-between gap-4 text-sm">
                  <span className="text-muted-foreground shrink-0">{r.label}</span>
                  <span className="font-medium text-right">{r.value}</span>
                </div>
              ))}
              <div className="text-xs text-muted-foreground pt-1">
                {tr('branch.created')}: {new Date(viewTarget.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewTarget(null)}>{tr('action.close')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Toggle Confirm */}
      <AlertDialog open={!!toggleTarget} onOpenChange={() => setToggleTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {toggleTarget?.status === 'active' ? tr('branch.confirmDeactivate') : tr('branch.confirmActivate')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{toggleTarget?.name}</strong>
              {toggleTarget?.status === 'active'
                ? ` — ${tr('branch.deactivateDesc')}`
                : ` — ${tr('branch.activateDesc')}`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setToggleTarget(null)}>{tr('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleToggle}
              className={toggleTarget?.status === 'active' ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : ''}>
              {toggleTarget?.status === 'active' ? tr('branch.deactivate') : tr('branch.activate')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
