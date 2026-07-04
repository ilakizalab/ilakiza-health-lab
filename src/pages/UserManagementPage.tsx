import { useEffect, useState } from 'react';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { useLanguage } from '@/contexts/LanguageContext';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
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
  UserCog, UserPlus, Pencil, Trash2, Eye, EyeOff,
  ShieldCheck, FlaskConical, ClipboardList, Building2, KeyRound,
} from 'lucide-react';
import type { Profile, UserRole } from '@/types/types';
import {
  ROLE_LABELS, ROLE_BADGE_CLASSES, ROLE_DESCRIPTIONS,
} from '@/lib/permissions';

interface UserForm {
  username: string;
  full_name: string;
  role: UserRole;
  password: string;
  branch_id: string;
}

const EMPTY_FORM: UserForm = { username: '', full_name: '', role: 'technician', password: '', branch_id: '' };

// Role reference cards displayed at the top of the page
const ROLE_REFERENCE: {
  role: UserRole;
  icon: React.ElementType;
  accent: string;
  modules: string[];
}[] = [
  {
    role: 'admin',
    icon: ShieldCheck,
    accent: 'bg-primary/10 text-primary border-primary/20',
    modules: ['All Branches', 'Dashboard', 'Patients', 'Tests & Results', 'Reports', 'Analytics',
              'Billing & Payments', 'Expenses', 'Financials', 'Monthly Financial',
              'Test Catalog', 'User Management', 'Backup', 'Settings'],
  },
  {
    role: 'branch_admin',
    icon: Building2,
    accent: 'bg-violet-500/10 text-violet-700 border-violet-500/20',
    modules: ['Own Branch', 'Dashboard', 'Patients', 'Tests & Results', 'Reports', 'Analytics',
              'Billing & Payments', 'Expenses', 'Financials', 'Monthly Financial', 'Settings'],
  },
  {
    role: 'technician',
    icon: FlaskConical,
    accent: 'bg-sky-500/10 text-sky-700 border-sky-500/20',
    modules: ['Own Branch', 'Dashboard', 'Patients', 'Order Tests', 'Results', 'New Results',
              'Reports', 'Analytics', 'Settings'],
  },
  {
    role: 'receptionist',
    icon: ClipboardList,
    accent: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20',
    modules: ['Own Branch', 'Patients', 'Billing', 'Payments', 'Settings'],
  },
];

export default function UserManagementPage() {
  const { t } = useLanguage();
  const { profile: currentUser } = useAuth();
  const { branches } = useBranch();
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Profile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const [form, setForm] = useState<UserForm>(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  // Reset password state
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => { fetchUsers(); }, []);

  const fetchUsers = async () => {
    setLoading(true);
    const { data } = await supabase.from('profiles').select('*').order('created_at');
    setUsers(Array.isArray(data) ? data : []);
    setLoading(false);
  };

  const openAdd = () => {
    setEditTarget(null);
    setForm(EMPTY_FORM);
    setShowPassword(false);
    setDialogOpen(true);
  };

  const openEdit = (u: Profile) => {
    setEditTarget(u);
    setForm({ username: u.username, full_name: u.full_name ?? '', role: u.role, password: '', branch_id: u.branch_id ?? '' });
    setShowPassword(false);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.username.trim()) { toast.error(t('user.usernameRequired')); return; }
    if (!/^[a-zA-Z0-9_.]+$/.test(form.username)) {
      toast.error(t('user.usernameInvalid'));
      return;
    }
    if (!editTarget && form.password.length < 8) {
      toast.error(t('user.passwordShort'));
      return;
    }
    // Branch is required for all non-admin roles
    if (form.role !== 'admin' && !form.branch_id) {
      toast.error('Branch assignment is required for this role. Please select a branch.');
      return;
    }
    setSaving(true);
    try {
      if (editTarget) {
        // Update role, full_name and branch_id via direct profile update
        const updates: Partial<Profile> = {
          role: form.role,
          full_name: form.full_name || null,
          branch_id: form.branch_id || null,
        };
        const { error } = await supabase.from('profiles').update(updates).eq('id', editTarget.id);
        if (error) throw error;
        toast.success(t('user.updated'));
      } else {
        // Register new user via auth.signUp
        const email = `${form.username.toLowerCase()}@${import.meta.env.VITE_AUTH_EMAIL_DOMAIN ?? 'ilakiza-health-lab.local'}`;
        const { data: authData, error: authError } = await supabase.auth.signUp({
          email,
          password: form.password,
          options: {
            data: {
              username: form.username.toLowerCase(),
              role: form.role,
            },
          },
        });
        if (authError) throw authError;
        if (authData.user) {
          // Step 1: confirm email + set role + full_name
          await supabase.rpc('admin_confirm_and_set_role', {
            user_id: authData.user.id,
            user_role: form.role,
            user_full_name: form.full_name || null,
          }).throwOnError();
          // Step 2: save branch_id (critical for branch_admin / technician / receptionist)
          if (form.branch_id) {
            await supabase.rpc('admin_set_user_branch', {
              user_id: authData.user.id,
              new_branch_id: form.branch_id,
            }).throwOnError();
          }
        }
        toast.success(t('user.created'));
      }
      setDialogOpen(false);
      fetchUsers();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to save user';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.id === currentUser?.id) {
      toast.error(t('user.cannotDeleteSelf'));
      setDeleteTarget(null);
      return;
    }
    try {
      // Use RPC — nullifies FK references first, then removes profile + auth.users entry
      const { error } = await supabase.rpc('admin_delete_user', { target_user_id: deleteTarget.id });
      if (error) throw error;
      toast.success(t('user.deleted'));
      fetchUsers();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to delete user';
      toast.error(msg);
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget) return;
    if (resetPassword.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    setResetting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-reset-password`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({
            target_user_id: resetTarget.id,
            new_password: resetPassword,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to reset password');
      toast.success(`Password reset for ${resetTarget.username}`);
      setResetTarget(null);
      setResetPassword('');
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to reset password');
    } finally {
      setResetting(false);
    }
  };

  return (
    <MainLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <PageHeader icon={UserCog} title={t('nav.userManagement')} subtitle={`${users.length} ${t('user.systemUsers')}`} className="mb-0 flex-1" />
          <Button onClick={openAdd} className="shrink-0 gap-2">
            <UserPlus className="w-4 h-4" />
            <span className="hidden md:inline">{t('user.addUser')}</span>
            <span className="md:hidden">{t('action.add')}</span>
          </Button>
        </div>

        {/* ── Role reference cards ─────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {ROLE_REFERENCE.map(({ role, icon: Icon, accent, modules }) => (
            <Card key={role} className={`border ${accent} h-full`}>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-2">
                  <div className={`rounded-lg p-1.5 ${accent}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-semibold">{ROLE_LABELS[role]}</span>
                </div>
                <p className="text-xs text-muted-foreground text-pretty leading-relaxed mb-2.5">
                  {ROLE_DESCRIPTIONS[role]}
                </p>
                <div className="flex flex-wrap gap-1">
                  {modules.map(m => (
                    <span key={m} className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${accent}`}>
                      {m}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* ── Users table ──────────────────────────────────── */}
        <Card className="border border-border">
          <CardHeader className="pb-2 px-4 pt-4">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <UserCog className="w-4 h-4" /> {t('user.systemUsers')}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {loading ? (
              <div className="space-y-px">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="px-4 py-3 border-t border-border">
                    <Skeleton className="h-5 w-40 bg-muted mb-1" />
                    <Skeleton className="h-3.5 w-24 bg-muted" />
                  </div>
                ))}
              </div>
            ) : users.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <UserCog className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm">{t('user.noUsers')}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[400px]">
                  <thead>
                    <tr className="border-t border-border bg-muted/30">
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('user.username')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('patient.fullName')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('user.role')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('patient.registered')}</th>
                      <th className="w-20 px-4 py-2 whitespace-nowrap"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id} className="border-t border-border hover:bg-muted/20">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                              <span className="text-[11px] font-bold text-primary uppercase">{u.username[0]}</span>
                            </div>
                            <div>
                              <p className="text-sm font-medium">{u.username}</p>
                              {u.id === currentUser?.id && (
                                <p className="text-[10px] text-primary">You</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">
                          {u.full_name ?? '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full ${ROLE_BADGE_CLASSES[u.role]}`}>
                            {ROLE_LABELS[u.role]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap tabular-nums">
                          {new Date(u.created_at).toLocaleDateString('en-GB')}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1 justify-end">
                            <Button variant="ghost" size="icon" className="h-7 w-7" title="Reset password" onClick={() => { setResetTarget(u); setResetPassword(''); setShowResetPassword(false); }}>
                              <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(u)}>
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            {u.id !== currentUser?.id && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive hover:text-destructive"
                                onClick={() => setDeleteTarget(u)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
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

      {/* Add/Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editTarget ? t('user.editUser') : t('user.addNewUser')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-sm font-normal">{t('user.username')} *</Label>
              <Input
                value={form.username}
                onChange={(e) => setForm(f => ({ ...f, username: e.target.value }))}
                placeholder="e.g. john_lab"
                disabled={!!editTarget}
                className="px-3"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-normal">{t('patient.fullName')}</Label>
              <Input
                value={form.full_name}
                onChange={(e) => setForm(f => ({ ...f, full_name: e.target.value }))}
                placeholder="e.g. John Mwanga"
                className="px-3"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-normal">{t('user.role')} *</Label>
              <Select value={form.role} onValueChange={(v) => setForm(f => ({ ...f, role: v as UserRole }))}>
                <SelectTrigger className="px-3">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">
                    <div>
                      <p className="font-medium">{t('role.admin')}</p>
                      <p className="text-xs text-muted-foreground">{t('role.adminDesc')}</p>
                    </div>
                  </SelectItem>
                  <SelectItem value="branch_admin">
                    <div>
                      <p className="font-medium">Branch Admin</p>
                      <p className="text-xs text-muted-foreground">Branch-level access with financials, locked to assigned branch</p>
                    </div>
                  </SelectItem>
                  <SelectItem value="technician">
                    <div>
                      <p className="font-medium">{t('role.technician')}</p>
                      <p className="text-xs text-muted-foreground">{t('role.technicianDesc')}</p>
                    </div>
                  </SelectItem>
                  <SelectItem value="receptionist">
                    <div>
                      <p className="font-medium">{t('role.receptionist')}</p>
                      <p className="text-xs text-muted-foreground">{t('role.receptionistDesc')}</p>
                    </div>
                  </SelectItem>
                  <SelectItem value="viewer">
                    <div>
                      <p className="font-medium">{t('role.viewer')}</p>
                      <p className="text-xs text-muted-foreground">{t('role.viewerDesc')}</p>
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-normal">{t('branch.selectBranch')}</Label>
              <Select value={form.branch_id || 'none'} onValueChange={v => setForm(f => ({ ...f, branch_id: v === 'none' ? '' : v }))}>
                <SelectTrigger className="px-3">
                  <SelectValue placeholder={t('branch.selectBranch')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— {t('branch.allBranches')} —</SelectItem>
                  {branches.map(b => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!editTarget && (
              <div className="space-y-1.5">
                <Label className="text-sm font-normal">{t('user.password')} *</Label>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                    onChange={(e) => setForm(f => ({ ...f, password: e.target.value }))}
                    placeholder={t('user.passwordPlaceholder')}
                    className="px-3 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(s => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>{t('action.cancel')}</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? t('action.saving') : editTarget ? t('user.updateUser') : t('user.createUser')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('user.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete user <strong>{deleteTarget?.username}</strong>? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t('action.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reset Password dialog */}
      <Dialog open={!!resetTarget} onOpenChange={(o) => !o && setResetTarget(null)}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-600" />
              Reset Password
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Set a new password for <strong>{resetTarget?.username}</strong>. The user must use this new password to sign in.
          </p>
          <div className="space-y-1.5">
            <Label className="text-sm font-normal">New Password *</Label>
            <div className="relative">
              <Input
                type={showResetPassword ? 'text' : 'password'}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Min. 8 characters"
                className="px-3 pr-10"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowResetPassword(s => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setResetTarget(null)} disabled={resetting}>Cancel</Button>
            <Button onClick={handleResetPassword} disabled={resetting || resetPassword.length < 8} className="bg-amber-600 hover:bg-amber-700 text-white">
              {resetting ? 'Resetting…' : 'Reset Password'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
