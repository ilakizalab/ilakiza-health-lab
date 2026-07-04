import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { useBranch } from '@/contexts/BranchContext';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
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
import { Search, UserPlus, Users, Pencil, Trash2, Eye } from 'lucide-react';
import type { Patient } from '@/types/types';
import { useLanguage } from '@/contexts/LanguageContext';

export default function PatientListPage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { selectedBranchId } = useBranch();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [total, setTotal] = useState(0);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchPatients = useCallback(async (q: string) => {
    setLoading(true);
    try {
      if (navigator.onLine) {
        let query = supabase
          .from('patients')
          .select('*', { count: 'exact' })
          .order('created_at', { ascending: false })
          .limit(100);
        if (q.trim()) {
          query = query.or(
            `full_name.ilike.%${q.trim()}%,phone.ilike.%${q.trim()}%,patient_id.ilike.%${q.trim()}%`
          );
        }
        if (selectedBranchId) query = query.eq('branch_id', selectedBranchId);
        const { data, count, error } = await query;
        if (error) throw error;
        setPatients(Array.isArray(data) ? data : []);
        setTotal(count ?? 0);
      } else {
        const { offlineDB } = await import('@/lib/offlineDB');
        const lower = q.trim().toLowerCase();
        const all = await offlineDB.patients.orderBy('created_at').reverse().toArray();
        const filtered = lower
          ? all.filter(p =>
              p.full_name.toLowerCase().includes(lower) ||
              (p.phone ?? '').includes(q.trim()) ||
              p.patient_id.toLowerCase().includes(lower)
            )
          : all;
        setPatients(filtered.slice(0, 100) as unknown as Patient[]);
        setTotal(filtered.length);
      }
    } catch {
      toast.error(t('patient.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => fetchPatients(search), 300);
    return () => clearTimeout(timer);
  }, [search, fetchPatients, selectedBranchId]);

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('patients').delete().eq('id', deleteId);
      if (error) throw new Error(error.message);
      toast.success(t('patient.deleted'));
      setDeleteId(null);
      fetchPatients(search);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('patient.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <MainLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <PageHeader icon={Users} title={t('nav.patients')} subtitle={`${total} ${t('patient.totalPatients')}`} className="mb-0 flex-1" />
          <Button onClick={() => navigate('/patients/new')} className="shrink-0 gap-2">
            <UserPlus className="w-4 h-4" />
            <span className="hidden md:inline">{t('patient.registerNew')}</span>
            <span className="md:hidden">{t('action.new')}</span>
          </Button>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder={t('patient.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 px-9"
          />
        </div>

        <Card className="border border-border">
          <CardHeader className="pb-2 px-4 pt-4">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Users className="w-4 h-4" /> {t('patient.records')}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {loading ? (
              <div className="space-y-px">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="px-4 py-3 border-t border-border">
                    <Skeleton className="h-5 w-48 bg-muted mb-1" />
                    <Skeleton className="h-3.5 w-32 bg-muted" />
                  </div>
                ))}
              </div>
            ) : patients.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <Users className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">{t('patient.notFound')}</p>
                {search && <p className="text-xs mt-1">{t('label.tryDifferentSearch')}</p>}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px]">
                  <thead>
                    <tr className="border-t border-border bg-muted/30">
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('patient.id')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('patient.fullName')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('patient.phone')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('patient.gender')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('patient.registered')}</th>
                      <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {patients.map((p) => (
                      <tr
                        key={p.id}
                        className="border-t border-border hover:bg-muted/30 cursor-pointer transition-colors"
                        onClick={() => navigate(`/patients/${p.id}`)}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-mono text-xs font-medium text-primary tabular-nums">{p.patient_id}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                              <span className="text-[10px] font-bold text-primary uppercase">{p.full_name[0]}</span>
                            </div>
                            <span className="text-sm font-medium">{p.full_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm whitespace-nowrap tabular-nums">{p.phone ?? '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {p.gender ? (
                            <Badge variant="outline" className="capitalize text-xs">{p.gender}</Badge>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap tabular-nums">
                          {new Date(p.created_at).toLocaleDateString('en-GB')}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
                            <Button
                              variant="ghost" size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              onClick={() => navigate(`/patients/${p.id}`)}
                              title={t('action.view')}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost" size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-primary"
                              onClick={() => navigate(`/patients/${p.id}?edit=1`)}
                              title={t('action.edit')}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost" size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={() => setDeleteId(p.id)}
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

      <AlertDialog open={!!deleteId} onOpenChange={(o) => { if (!o) setDeleteId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('patient.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('patient.deleteConfirm')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? t('action.deleting') : t('patient.deleteButton')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}

