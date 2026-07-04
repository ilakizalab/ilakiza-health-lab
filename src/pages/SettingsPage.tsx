import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useProtection } from '@/contexts/ProtectionContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/db/supabase';
import MainLayout from '@/components/layouts/MainLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import {
  Settings, User, Lock, Info, Phone, Mail,
  Building2, ArrowLeft, Save, Eye, EyeOff, Database,
  HardDrive, Download, ShieldCheck, History, RefreshCw,
  ShieldAlert, ShieldOff, Globe, Image,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import SignatureManager from '@/components/common/SignatureManager';
import { LAB_CONFIG } from '@/lib/labConfig';
import { canModifySystemConfig } from '@/lib/permissions';
import { LANGUAGES } from '@/lib/translations';

/* ── inline backup helpers (duplicated from BackupPage for standalone use) ── */
const SETTINGS_HISTORY_KEY = 'ilakiza_backup_history';
const MAX_HISTORY = 10;

// Must match the passphrase in BackupPage.tsx
const BACKUP_PASSPHRASE = 'ILAKIZA-HEALTH-LAB-SECURE-BACKUP-KEY-v1';
const ILZ_MAGIC = new Uint8Array([0x49, 0x4c, 0x4b, 0x5a]);

interface QuickBackupRecord {
  id: string; name: string; format: string;
  size: string; date: string; isoDate: string; tables: string[];
  status: 'success' | 'failed'; encrypted: boolean;
}

function loadBackupHistory(): QuickBackupRecord[] {
  try { return JSON.parse(localStorage.getItem(SETTINGS_HISTORY_KEY) ?? '[]'); }
  catch { return []; }
}

function saveBackupHistory(records: QuickBackupRecord[]) {
  localStorage.setItem(SETTINGS_HISTORY_KEY, JSON.stringify(records.slice(0, MAX_HISTORY)));
}

function formatBytes(bytes: number) {
  if (bytes < 1024)         return `${bytes} B`;
  if (bytes < 1024 * 1024)  return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

async function quickDeriveKey(salt: Uint8Array): Promise<CryptoKey> {
  const raw = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(BACKUP_PASSPHRASE) as unknown as ArrayBuffer,
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as unknown as ArrayBuffer, iterations: 100_000, hash: 'SHA-256' },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt'],
  );
}

async function quickEncrypt(plainBytes: Uint8Array): Promise<Uint8Array> {
  const salt   = crypto.getRandomValues(new Uint8Array(16));
  const iv     = crypto.getRandomValues(new Uint8Array(12));
  const key    = await quickDeriveKey(salt);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as unknown as ArrayBuffer },
      key,
      plainBytes.buffer as ArrayBuffer,
    ),
  );
  const out = new Uint8Array(4 + 16 + 12 + cipher.byteLength);
  out.set(ILZ_MAGIC, 0); out.set(salt, 4); out.set(iv, 20); out.set(cipher, 32);
  return out;
}

export default function SettingsPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { protectionEnabled, toggleProtection } = useProtection();
  const { t, language, setLanguage } = useLanguage();

  const isSystemAdmin = canModifySystemConfig(profile?.role);

  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [showPw, setShowPw] = useState({ current: false, next: false, confirm: false });
  const [backingUp, setBackingUp] = useState(false);
  const [backupHistory, setBackupHistory] = useState<QuickBackupRecord[]>(loadBackupHistory);
  const [savingPw, setSavingPw] = useState(false);

  /* ── Quick Backup Now from Settings ──────────────────────────── */
  const handleQuickBackup = async () => {
    setBackingUp(true);
    try {
      const ALL_TABLES = ['patients', 'test_requests', 'results', 'billing', 'payments', 'expenses', 'users'];
      const LABELS = ['Patients', 'Test Requests', 'Test Results', 'Billing', 'Payments', 'Expenses', 'Users'];

      const fetched = await Promise.all([
        supabase.from('patients').select('patient_id, full_name, gender, age_value, age_unit, phone, address, created_at').order('created_at', { ascending: false }),
        supabase.from('test_orders').select('id, status, ordered_price, ordered_at, result_value, result_notes, result_entered_at, patient_id, test_type_id').order('ordered_at', { ascending: false }),
        supabase.from('test_orders').select('id, status, result_value, result_notes, result_entered_at, ordered_at').eq('status', 'completed').order('result_entered_at', { ascending: false }),
        supabase.from('bills').select('bill_number, total_amount, payment_status, notes, created_at').order('created_at', { ascending: false }),
        supabase.from('other_payments').select('payer_name, service_type, amount, payment_date, notes, created_at').order('payment_date', { ascending: false }),
        supabase.from('expenses').select('category, description, amount, expense_date, notes, created_at').order('expense_date', { ascending: false }),
        supabase.from('profiles').select('username, full_name, role, email, created_at').order('created_at', { ascending: false }),
      ]);

      const payload: Record<string, unknown[]> = {};
      ALL_TABLES.forEach((key, i) => { payload[key] = Array.isArray(fetched[i].data) ? fetched[i].data! : []; });

      const wrapper = { app: LAB_CONFIG.name, version: '2.0', exported_at: new Date().toISOString(), tables: payload };
      const plainBytes = new TextEncoder().encode(JSON.stringify(wrapper, null, 2));
      const encBytes   = await quickEncrypt(plainBytes);
      const blob       = new Blob([encBytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
      const dateStr    = new Date().toISOString().slice(0, 10);
      const filename   = `ILAKIZA_Full_Backup_${dateStr}.ilz`;
      downloadBlob(blob, filename);

      const record: QuickBackupRecord = {
        id: crypto.randomUUID(), name: filename, format: 'ILZ',
        size: formatBytes(blob.size), date: new Date().toLocaleString('en-GB'),
        isoDate: new Date().toISOString(), tables: LABELS, status: 'success', encrypted: true,
      };
      const updated = [record, ...backupHistory].slice(0, MAX_HISTORY);
      setBackupHistory(updated);
      saveBackupHistory(updated);

      const totalRows = Object.values(payload).reduce((s, a) => s + a.length, 0);
      toast.success(`Encrypted backup saved — ${totalRows.toLocaleString()} records across 7 tables`);
    } catch (err) {
      toast.error(`Backup failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setBackingUp(false);
    }
  };

  const toggleShow = (field: keyof typeof showPw) =>
    setShowPw(p => ({ ...p, [field]: !p[field] }));

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwForm.next.trim()) { toast.error(t('user.newPassword') + ' ' + t('label.required').toLowerCase()); return; }
    if (pwForm.next.length < 6) { toast.error(t('user.passwordTooShort')); return; }
    if (pwForm.next !== pwForm.confirm) { toast.error(t('user.passwordMismatch')); return; }

    setSavingPw(true);
    const { error } = await supabase.auth.updateUser({ password: pwForm.next });
    setSavingPw(false);

    if (error) {
      toast.error(error.message || t('label.error'));
    } else {
      toast.success(t('user.passwordChanged'));
      setPwForm({ current: '', next: '', confirm: '' });
    }
  };

  return (
    <MainLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <PageHeader
            icon={Settings}
            title={t('settings.title')}
            subtitle={t('settings.subtitle')}
            className="mb-0"
          />
        </div>

        {/* Account Info */}
        <Card className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <User className="w-4 h-4 text-primary" />
              {t('settings.accountInfo')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-2 py-2 border-b border-border">
              <span className="text-sm text-muted-foreground">{t('user.username')}</span>
              <span className="text-sm font-medium">{profile?.username ?? '—'}</span>
            </div>
            <div className="flex items-center justify-between gap-2 py-2 border-b border-border">
              <span className="text-sm text-muted-foreground">{t('user.fullName')}</span>
              <span className="text-sm font-medium">{profile?.full_name ?? '—'}</span>
            </div>
            <div className="flex items-center justify-between gap-2 py-2">
              <span className="text-sm text-muted-foreground">{t('user.role')}</span>
              <Badge variant="outline" className="capitalize">{profile?.role ?? '—'}</Badge>
            </div>
          </CardContent>
        </Card>

        {/* Language Switcher — available to all users */}
        <Card className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Globe className="w-4 h-4 text-primary" />
              {t('settings.languageLabel')}
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('settings.languageSubtitle')}
            </p>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {LANGUAGES.map(lang => (
                <Button
                  key={lang.code}
                  variant={language === lang.code ? 'default' : 'outline'}
                  size="sm"
                  className="gap-2 h-9 min-w-[120px]"
                  onClick={() => {
                    setLanguage(lang.code);
                    toast.success(t('settings.languageSaved'));
                  }}
                >
                  <Globe className="w-3.5 h-3.5" />
                  {lang.nativeLabel}
                  {language === lang.code && (
                    <Badge variant="secondary" className="ml-1 text-xs px-1.5 py-0">
                      ✓
                    </Badge>
                  )}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Change Password */}
        <Card className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Lock className="w-4 h-4 text-primary" />
              {t('user.changePassword')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-sm font-normal">{t('user.newPassword')}</Label>
                <div className="relative">
                  <Input
                    type={showPw.next ? 'text' : 'password'}
                    value={pwForm.next}
                    onChange={e => setPwForm(p => ({ ...p, next: e.target.value }))}
                    placeholder={t('user.newPassword')}
                    className="px-3 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => toggleShow('next')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPw.next ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-sm font-normal">{t('user.confirmPassword')}</Label>
                <div className="relative">
                  <Input
                    type={showPw.confirm ? 'text' : 'password'}
                    value={pwForm.confirm}
                    onChange={e => setPwForm(p => ({ ...p, confirm: e.target.value }))}
                    placeholder={t('user.confirmPassword')}
                    className="px-3 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => toggleShow('confirm')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPw.confirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {pwForm.confirm && pwForm.next !== pwForm.confirm && (
                  <p className="text-xs text-destructive">{t('user.passwordMismatch')}</p>
                )}
              </div>

              <Button type="submit" disabled={savingPw} className="w-full gap-2">
                <Save className="w-4 h-4" />
                {savingPw ? t('action.saving') : t('user.changePassword')}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Lab Information */}
        <Card className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" />
              Laboratory Information
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-3 mb-4">
              <img
                src={LAB_CONFIG.logo}
                alt={LAB_CONFIG.shortName}
                className="w-14 h-14 rounded-full object-cover border-2 border-primary/20 shrink-0"
              />
              <div>
                <p className="font-bold text-sm text-balance">{LAB_CONFIG.name}</p>
                <p className="text-xs text-primary font-medium">{LAB_CONFIG.motto}</p>
              </div>
            </div>
            <Separator />
            <div className="space-y-2 pt-2">
              <div className="flex items-center gap-2 text-sm">
                <Mail className="w-4 h-4 text-primary shrink-0" />
                <span className="text-muted-foreground">Email:</span>
                <a
                  href={`mailto:${LAB_CONFIG.email}`}
                  className="text-primary hover:underline font-medium break-all"
                >
                  {LAB_CONFIG.email}
                </a>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Phone className="w-4 h-4 text-primary shrink-0" />
                <span className="text-muted-foreground">Phone:</span>
                <span className="font-medium">{LAB_CONFIG.phone}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Technician Signature */}
        <SignatureManager />

        {/* ── Application Protection Mode (admin only) ─────── */}
        {isSystemAdmin ? (
          <Card className={`border-2 shadow-md bg-white dark:bg-card ${protectionEnabled ? 'border-[#2563EB]' : 'border-amber-400'}`}>
            <CardHeader className="pb-3 bg-[#F0F8FF] dark:bg-primary/10 rounded-t-xl border-b border-[#DBEAFE] dark:border-primary/20">
              <CardTitle className="text-base flex items-center gap-2 font-bold text-[#1E3A5F] dark:text-foreground">
                {protectionEnabled
                  ? <ShieldCheck className="w-5 h-5 text-[#2563EB] shrink-0" />
                  : <ShieldOff className="w-5 h-5 text-amber-500 shrink-0" />
                }
                {t('settings.protection')}
                <Badge className={`ml-auto text-xs px-3 py-0.5 font-bold tracking-wide rounded-full ${protectionEnabled ? 'bg-[#2563EB] text-white' : 'bg-amber-500 text-white'}`}>
                  {protectionEnabled ? t('action.enable').toUpperCase() : t('action.disable').toUpperCase()}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <p className="text-sm text-[#374151] dark:text-foreground/80 font-medium text-pretty leading-relaxed">
                {t('settings.protectionDesc')}
              </p>

              {/* What is protected list */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 p-3 rounded-lg bg-[#F0F8FF] dark:bg-primary/5 border border-[#DBEAFE] dark:border-primary/20">
                {[
                  'System Settings & Configuration',
                  'Database Structure & Backup',
                  'Test Catalog Management',
                  'User & Role Management',
                  'Report Templates',
                  'Lab Configuration',
                ].map(item => (
                  <div key={item} className="flex items-center gap-2 text-xs font-semibold text-[#1E3A5F] dark:text-foreground">
                    <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${protectionEnabled ? 'text-[#2563EB]' : 'text-amber-500'}`} />
                    {item}
                  </div>
                ))}
              </div>

              <Separator className="bg-[#DBEAFE] dark:bg-border" />

              {/* Toggle row */}
              <div className="flex items-center justify-between gap-4 py-1">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1E3A5F] dark:text-foreground">
                    {protectionEnabled ? t('settings.protectionOn') : t('settings.protectionOff')}
                  </p>
                  <p className="text-xs font-medium text-[#6B7280] dark:text-foreground/70 mt-0.5">
                    {protectionEnabled
                      ? t('settings.protectionDesc')
                      : 'Warning: system configuration is currently editable by admins only — but protection badge is hidden.'}
                  </p>
                </div>
                <Switch
                  checked={protectionEnabled}
                  onCheckedChange={toggleProtection}
                  aria-label="Toggle application protection mode"
                />
              </div>
            </CardContent>
          </Card>
        ) : (
          /* Non-admin: read-only protection status card */
          <Card className={`border-2 shadow-md bg-white dark:bg-card ${protectionEnabled ? 'border-[#2563EB]' : 'border-border'}`}>
            <CardContent className="py-4 px-4">
              <div className="flex items-center gap-3">
                <div className={`rounded-full p-2.5 shrink-0 ${protectionEnabled ? 'bg-[#2563EB] text-white' : 'bg-[#F3F4F6] dark:bg-muted'}`}>
                  {protectionEnabled
                    ? <ShieldCheck className="w-5 h-5 text-white" />
                    : <ShieldAlert className="w-5 h-5 text-[#6B7280] dark:text-foreground/60" />
                  }
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1E3A5F] dark:text-foreground text-balance">
                    {protectionEnabled
                      ? t('protection.modeOn')
                      : t('protection.modeOff')}
                  </p>
                  <p className="text-xs font-medium text-[#6B7280] dark:text-foreground/70 mt-0.5 text-pretty">
                    {protectionEnabled
                      ? t('settings.protectionDesc')
                      : 'System protection is currently disabled. Contact your administrator.'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* System Info */}        <Card className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Info className="w-4 h-4 text-primary" />
              {t('settings.systemInfo')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between gap-2 py-1.5 border-b border-border">
              <span className="text-muted-foreground">{t('settings.system')}</span>
              <span className="font-medium">ILAKIZA HEALTH LAB SYSTEM</span>
            </div>
            <div className="flex justify-between gap-2 py-1.5 border-b border-border">
              <span className="text-muted-foreground">{t('settings.version')}</span>
              <span className="font-medium tabular-nums">v4.0</span>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <span className="text-muted-foreground">{t('settings.copyright')}</span>
              <span className="font-medium tabular-nums">{new Date().getFullYear()}</span>
            </div>
          </CardContent>
        </Card>

        {isSystemAdmin ? (
        <Card className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Image className="w-4 h-4 text-primary" />
              Wallpaper Settings
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Customize background images for Login, Home, and Dashboard screens
            </p>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl bg-primary/5 border border-primary/20">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <Image className="w-4 h-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Manage Wallpapers</p>
                  <p className="text-xs text-muted-foreground">
                    Upload, change, remove wallpapers · Opacity &amp; dark overlay controls
                  </p>
                </div>
              </div>
              <Button
                className="gap-2 shrink-0"
                size="sm"
                onClick={() => navigate('/wallpaper-settings')}
              >
                <Image className="w-4 h-4" />
                Open Wallpaper Settings
              </Button>
            </div>
          </CardContent>
        </Card>
        ) : null}

        {isSystemAdmin ? (
        <Card className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-primary" />
              {t('settings.backup')}
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Save all system data to your device — works offline
            </p>
          </CardHeader>
          <CardContent className="space-y-4">

            {/* Backup Now strip */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl bg-primary/5 border border-primary/20">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">One-Click Full Backup</p>
                  <p className="text-xs text-muted-foreground">
                    All 7 tables · JSON · auto-saved to device
                  </p>
                </div>
              </div>
              <Button
                className="gap-2 shrink-0"
                size="sm"
                onClick={handleQuickBackup}
                disabled={backingUp}
              >
                {backingUp
                  ? <RefreshCw className="w-4 h-4 animate-spin" />
                  : <Download className="w-4 h-4" />
                }
                {backingUp ? t('action.loading') : t('settings.backupNow')}
              </Button>
            </div>

            {/* What's included */}
            <div className="flex flex-wrap gap-1.5">
              {['Patients', 'Test Requests', 'Test Results', 'Billing', 'Payments', 'Expenses', 'Users'].map(t2 => (
                <Badge key={t2} variant="secondary" className="text-xs">{t2}</Badge>
              ))}
            </div>

            <Separator />

            {/* Recent backup history */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-muted-foreground" />
                  {t('settings.recentBackups')}
                  <span className="text-muted-foreground tabular-nums">({backupHistory.length}/{MAX_HISTORY})</span>
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs gap-1.5"
                  onClick={() => navigate('/backup')}
                >
                  <Database className="w-3.5 h-3.5" />
                  {t('backup.title')}
                </Button>
              </div>

              {backupHistory.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center">
                  {t('settings.noBackups')}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {backupHistory.slice(0, 5).map(rec => (
                    <div key={rec.id} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/40 border border-border text-xs">
                      <div className="w-1.5 h-1.5 rounded-full bg-[hsl(var(--success))] shrink-0" />
                      <span className="font-mono truncate flex-1 min-w-0 text-muted-foreground">{rec.name}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">{rec.size}</span>
                      <span className="shrink-0 text-muted-foreground">{rec.date.split(',')[0]}</span>
                    </div>
                  ))}
                  {backupHistory.length > 5 && (
                    <p className="text-center text-xs text-muted-foreground pt-1">
                      +{backupHistory.length - 5} more in {t('backup.title')}
                    </p>
                  )}
                </div>
              )}
            </div>

          </CardContent>
        </Card>
        ) : (
          /* Non-admin: locked backup notice */
          <Card className="border border-border opacity-70">
            <CardContent className="py-4 px-4">
              <div className="flex items-center gap-3">
                <div className="rounded-full bg-muted p-2 shrink-0">
                  <Lock className="w-5 h-5 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-sm font-semibold">{t('settings.backupRestricted')}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t('settings.adminOnly')}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </MainLayout>
  );
}
