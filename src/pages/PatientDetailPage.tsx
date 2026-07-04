import { useEffect, useState } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import {
  ArrowLeft, User, Phone, MapPin, Calendar, TestTube2,
  Receipt, ClipboardList, FileText, Clock, CheckCircle2,
  Pencil, Trash2, Save, X, MessageSquare, MessageCircle,
} from 'lucide-react';
import type { Patient, TestOrder } from '@/types/types';
import { useLanguage } from '@/contexts/LanguageContext';
import SendNotificationDialog, { type NotifChannel } from '@/components/common/SendNotificationDialog';
import PatientNotificationLog from '@/components/common/PatientNotificationLog';
import MedicineHistorySection from '@/components/common/MedicineHistorySection';

const STATUS_MAP = {
  pending: { label: 'Pending', color: 'bg-[hsl(var(--warning))]/15 text-[hsl(var(--warning))]', icon: Clock },
  in_progress: { label: 'In Progress', color: 'bg-primary/10 text-primary', icon: TestTube2 },
  completed: { label: 'Completed', color: 'bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]', icon: CheckCircle2 },
  cancelled: { label: 'Cancelled', color: 'bg-muted text-muted-foreground', icon: Clock },
} as const;

export default function PatientDetailPage() {
  const { t } = useLanguage();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [patient, setPatient] = useState<Patient | null>(null);
  const [orders, setOrders] = useState<TestOrder[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit state
  const [editMode, setEditMode] = useState(searchParams.get('edit') === '1');
  const [editForm, setEditForm] = useState<Partial<Patient>>({});
  const [saving, setSaving] = useState(false);

  // Delete state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Notification state
  const [notifChannel, setNotifChannel] = useState<NotifChannel>('sms');
  const [notifOpen, setNotifOpen] = useState(false);

  const openNotif = (ch: NotifChannel) => { setNotifChannel(ch); setNotifOpen(true); };

  useEffect(() => {
    if (!id) return;
    fetchData();
  }, [id]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [{ data: pat, error: pe }, { data: ords, error: oe }] = await Promise.all([
        supabase.from('patients').select('*').eq('id', id!).maybeSingle(),
        supabase.from('test_orders')
          .select('*, test_type:test_types(*), bill:bills(bill_number, total_amount, payment_status, created_at)')
          .eq('patient_id', id!)
          .order('ordered_at', { ascending: false }),
      ]);
      if (pe) throw pe;
      if (oe) throw oe;
      setPatient(pat);
      setOrders(Array.isArray(ords) ? ords : []);
      if (pat) populateEditForm(pat);
    } catch {
      toast.error(t('patient.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const populateEditForm = (p: Patient) => {
    setEditForm({
      full_name: p.full_name,
      phone: p.phone ?? '',
      age_value: p.age_value ?? undefined,
      age_unit: p.age_unit ?? 'Years',
      gender: p.gender ?? undefined,
      address: p.address ?? '',
    });
  };

  const handleSaveEdit = async () => {
    if (!patient || !editForm.full_name?.trim()) {
      toast.error(t('patient.fullNameRequired'));
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('patients').update({
        full_name: editForm.full_name?.trim(),
        phone: editForm.phone?.trim() || null,
        age_value: editForm.age_value ?? null,
        age_unit: editForm.age_unit ?? 'Years',
        gender: editForm.gender ?? null,
        address: editForm.address?.trim() || null,
      }).eq('id', patient.id);
      if (error) throw new Error(error.message);
      toast.success(t('patient.updated'));
      setEditMode(false);
      fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('patient.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!patient) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('patients').delete().eq('id', patient.id);
      if (error) throw new Error(error.message);
      toast.success(t('patient.deleted'));
      navigate('/patients');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('patient.deleteFailed'));
      setDeleting(false);
    }
  };

  const ef = (key: keyof Patient) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setEditForm(prev => ({ ...prev, [key]: e.target.value }));

  if (loading) {
    return (
      <MainLayout>
        <div className="max-w-2xl mx-auto space-y-4">
          <Skeleton className="h-8 w-48 bg-muted" />
          <Skeleton className="h-40 w-full bg-muted" />
          <Skeleton className="h-60 w-full bg-muted" />
        </div>
      </MainLayout>
    );
  }

  if (!patient) {
    return (
      <MainLayout>
        <div className="flex flex-col items-center justify-center py-20">
          <p className="text-muted-foreground">{t('patient.notFoundDetail')}</p>
          <Button variant="link" onClick={() => navigate('/patients')}>Back to Patients</Button>
        </div>
      </MainLayout>
    );
  }

  const age = patient.age_value != null
    ? `${patient.age_value} ${patient.age_unit ?? 'Years'}`
    : null;

  return (
    <MainLayout>
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/patients')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="w-1 h-8 rounded-full bg-primary shrink-0" />
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <User className="w-4 h-4 text-primary" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold truncate text-balance leading-tight">{patient.full_name}</h1>
              <p className="text-xs text-muted-foreground tabular-nums font-mono">{patient.patient_id}</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!editMode && (
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary"
                onClick={() => { populateEditForm(patient); setEditMode(true); }} title={t('action.edit')}>
                <Pencil className="w-4 h-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive"
              onClick={() => setShowDeleteConfirm(true)} title={t('action.delete')}>
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Patient Info / Edit Form */}
        <Card className="border border-border">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <User className="w-4 h-4" /> {editMode ? t('patient.edit') : t('patient.details')}
              </CardTitle>
              {editMode && (
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => setEditMode(false)}>
                    <X className="w-3 h-3" /> {t('action.cancel')}
                  </Button>
                  <Button size="sm" className="h-7 gap-1 text-xs" onClick={handleSaveEdit} disabled={saving}>
                    <Save className="w-3 h-3" /> {saving ? t('action.saving') : t('action.save')}
                  </Button>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {editMode ? (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="col-span-2 space-y-1.5">
                  <Label>{t('patient.fullName')} <span className="text-destructive">*</span></Label>
                  <Input value={editForm.full_name ?? ''} onChange={ef('full_name')} />
                </div>
                <div className="space-y-1.5">
                  <Label>{t('patient.phone')}</Label>
                  <Input value={editForm.phone ?? ''} onChange={ef('phone')} />
                </div>
                <div className="space-y-1.5">
                  <Label>{t('patient.gender')}</Label>
                  <Select value={editForm.gender ?? ''} onValueChange={(v) => setEditForm(p => ({ ...p, gender: v as Patient['gender'] }))}>
                    <SelectTrigger><SelectValue placeholder="Select…" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="male">{t('patient.male')}</SelectItem>
                      <SelectItem value="female">{t('patient.female')}</SelectItem>
                      <SelectItem value="other">{t('patient.other')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>{t('patient.age')}</Label>
                  <Input type="number" min={0} value={editForm.age_value ?? ''} onChange={(e) => setEditForm(p => ({ ...p, age_value: e.target.value ? Number(e.target.value) : null }))} />
                </div>
                <div className="space-y-1.5">
                  <Label>{t('patient.ageUnit')}</Label>
                  <Select value={editForm.age_unit ?? 'Years'} onValueChange={(v) => setEditForm(p => ({ ...p, age_unit: v as Patient['age_unit'] }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Years">{t('patient.years')}</SelectItem>
                      <SelectItem value="Months">{t('patient.months')}</SelectItem>
                      <SelectItem value="Days">{t('patient.days')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-2 space-y-1.5">
                  <Label>{t('patient.address')}</Label>
                  <Input value={editForm.address ?? ''} onChange={ef('address')} />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-sm">
                {[
                  { icon: User, label: 'Name', val: patient.full_name },
                  { icon: Phone, label: t('patient.phone'), val: patient.phone ?? '—' },
                  { icon: Calendar, label: t('patient.age'), val: age ?? '—' },
                  {
                    icon: User, label: t('patient.gender'),
                    val: patient.gender
                      ? <Badge variant="outline" className="capitalize text-xs">{patient.gender}</Badge>
                      : '—'
                  },
                  { icon: MapPin, label: t('patient.address'), val: patient.address ?? '—' },
                  {
                    icon: Calendar, label: t('patient.registered'),
                    val: new Date(patient.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
                  },
                ].map((row) => (
                  <div key={row.label} className="flex items-start gap-2">
                    <row.icon className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">{row.label}</p>
                      <div className="font-medium">{row.val}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Action Buttons */}
        {!editMode && (
          <div className="flex flex-wrap gap-2">
            <Link to={`/orders?patient=${id}`}>
              <Button size="sm" className="gap-1.5">
                <TestTube2 className="w-3.5 h-3.5" /> {t('nav.orderTests')}
              </Button>
            </Link>
            <Link to={`/results?patient=${id}`}>
              <Button variant="outline" size="sm" className="gap-1.5">
                <ClipboardList className="w-3.5 h-3.5" /> Enter Results
              </Button>
            </Link>
            <Link to={`/reports?patient=${id}`}>
              <Button variant="outline" size="sm" className="gap-1.5">
                <FileText className="w-3.5 h-3.5" /> {t('action.viewReport')}
              </Button>
            </Link>
            <Link to={`/billing?patient=${id}`}>
              <Button variant="outline" size="sm" className="gap-1.5">
                <Receipt className="w-3.5 h-3.5" /> Billing
              </Button>
            </Link>
            {/* Notification buttons */}
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => openNotif('sms')}
              disabled={!patient?.phone}
              title={!patient?.phone ? 'No phone number on record' : 'Send SMS'}
            >
              <MessageSquare className="w-3.5 h-3.5" /> Send SMS
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 border-green-300 text-green-700 hover:bg-green-50 dark:border-green-700 dark:text-green-400 dark:hover:bg-green-900/20"
              onClick={() => openNotif('whatsapp')}
              disabled={!patient?.phone}
              title={!patient?.phone ? 'No phone number on record' : 'Send WhatsApp'}
            >
              <MessageCircle className="w-3.5 h-3.5" /> Send WhatsApp
            </Button>
          </div>
        )}

        {/* Notification Dialog */}
        {patient && notifOpen && (
          <SendNotificationDialog
            open={notifOpen}
            onClose={() => setNotifOpen(false)}
            channel={notifChannel}
            patientId={patient.id}
            patientName={patient.full_name}
            phone={patient.phone ?? ''}
            onSent={() => setNotifOpen(false)}
          />
        )}

        <Separator />

        {/* Test orders */}
        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <TestTube2 className="w-4 h-4" /> {t('patient.testOrders')} ({orders.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {orders.length === 0 ? (
              <div className="flex flex-col items-center py-10 text-muted-foreground">
                <TestTube2 className="w-8 h-8 mb-2 opacity-30" />
                <p className="text-sm">{t('patient.noTests')}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[400px]">
                  <thead>
                    <tr className="border-t border-border bg-muted/30">
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">Test</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">Status</th>
                      <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">Price (TZS)</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => {
                      const s = STATUS_MAP[o.status as keyof typeof STATUS_MAP] ?? STATUS_MAP.pending;
                      return (
                        <tr key={o.id} className="border-t border-border hover:bg-muted/20 transition-colors">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="text-sm font-medium">{o.test_type?.name ?? '—'}</p>
                            <p className="text-xs text-muted-foreground">{o.test_type?.category ?? ''}</p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${s.color}`}>
                              <s.icon className="w-3 h-3" />
                              {s.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-sm tabular-nums text-right whitespace-nowrap">
                            {o.ordered_price.toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                            {new Date(o.ordered_at).toLocaleDateString('en-GB')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Per-patient notification logs */}
      <PatientNotificationLog patientId={patient.id} />

      {/* Medicine dispensing history */}
      <div className="px-4 md:px-6 pb-4">
        <MedicineHistorySection patientId={patient.id} />
      </div>

      {/* Delete confirm */}
      <AlertDialog open={showDeleteConfirm} onOpenChange={(o) => { if (!o) setShowDeleteConfirm(false); }}>        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('patient.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{patient.full_name}</strong> and all associated records.
              This action cannot be undone.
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
