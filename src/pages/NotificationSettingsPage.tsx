/**
 * NotificationSettingsPage — Admin-only
 * Tabs:
 *  1. API Credentials  — Beem Africa + WhatsApp Business creds + test connection
 *  2. Message Templates — SMS & WhatsApp template CRUD with preview
 *  3. Credit Balance   — Beem Africa balance widget, low-balance alert, threshold config
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import MainLayout from '@/components/layouts/MainLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import {
  Settings, MessageSquare, MessageCircle, Wifi, WifiOff,
  RefreshCw, Loader2, Save, Plus, Pencil, Trash2,
  Eye, AlertTriangle, CheckCircle2, Wallet, KeyRound,
  FileText,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

// ── Types ────────────────────────────────────────────────────────────────────
interface NotifSettings {
  id:                   string;
  beem_api_key:         string | null;
  beem_secret_key:      string | null;
  beem_sender_id:       string | null;
  wa_token:             string | null;
  wa_phone_number_id:   string | null;
  low_balance_threshold: number;
}

interface Template {
  id:         string;
  type:       'sms' | 'whatsapp';
  name:       string;
  body:       string;
  is_default: boolean;
  created_at: string;
}

const PLACEHOLDER_VARS = ['{PatientName}', '{TestName}', '{LabName}', '{Date}'];

const SAMPLE_DATA: Record<string, string> = {
  '{PatientName}': 'John Doe',
  '{TestName}':    'Blood Count',
  '{LabName}':     'Ilakiza Health Laboratory',
  '{Date}':        new Date().toLocaleDateString(),
};

function previewBody(body: string) {
  return body.replace(/\{(\w+)\}/g, (match) => SAMPLE_DATA[match] ?? match);
}

// ── Field row helper ─────────────────────────────────────────────────────────
function FieldRow({ label, id, type = 'text', value, onChange, placeholder, hint }: {
  label: string; id: string; type?: string;
  value: string; onChange: (v: string) => void;
  placeholder?: string; hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-normal">{label}</Label>
      <Input
        id={id} type={type} value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="font-mono text-sm"
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

// ── Template card ─────────────────────────────────────────────────────────────
function TemplateCard({
  template, onEdit, onDelete, onPreview,
}: { template: Template; onEdit: () => void; onDelete: () => void; onPreview: () => void }) {
  const isSms = template.type === 'sms';
  return (
    <div className="p-4 rounded-xl border border-border bg-card flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
            isSms ? 'bg-primary/10' : 'bg-green-100 dark:bg-green-900/30'
          }`}>
            {isSms
              ? <MessageSquare className="w-4 h-4 text-primary" />
              : <MessageCircle className="w-4 h-4 text-green-600" />
            }
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{template.name}</p>
            <p className="text-xs text-muted-foreground">
              {new Date(template.created_at).toLocaleDateString()}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {template.is_default && (
            <Badge variant="secondary" className="text-xs">Default</Badge>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground line-clamp-2 bg-muted/40 rounded-lg px-2 py-1.5 font-mono">
        {template.body}
      </p>
      <div className="flex items-center gap-1.5 pt-1">
        <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={onPreview}>
          <Eye className="w-3 h-3" />Preview
        </Button>
        <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={onEdit}>
          <Pencil className="w-3 h-3" />Edit
        </Button>
        {!template.is_default && (
          <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs text-destructive hover:text-destructive" onClick={onDelete}>
            <Trash2 className="w-3 h-3" />Delete
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function NotificationSettingsPage() {
  const { profile } = useAuth();

  // ── Settings state ──────────────────────────────────────────────────────────
  const [settings,     setSettings]     = useState<NotifSettings | null>(null);
  const [loadingCreds, setLoadingCreds] = useState(true);
  const [savingCreds,  setSavingCreds]  = useState(false);
  const [testingSms,   setTestingSms]   = useState(false);
  const [testingWa,    setTestingWa]    = useState(false);

  const [beemApiKey,    setBeemApiKey]    = useState('');
  const [beemSecret,    setBeemSecret]    = useState('');
  const [beemSenderId,  setBeemSenderId]  = useState('ILAKIZA');
  const [waToken,       setWaToken]       = useState('');
  const [waPhoneId,     setWaPhoneId]     = useState('');
  const [balanceThreshold, setBalanceThreshold] = useState('100');

  // ── Balance state ───────────────────────────────────────────────────────────
  const [balance,        setBalance]        = useState<number | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceError,   setBalanceError]   = useState<string | null>(null);

  // ── Templates state ─────────────────────────────────────────────────────────
  const [templates,      setTemplates]      = useState<Template[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [templateDialog, setTemplateDialog] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);
  const [tmplType,        setTmplType]       = useState<'sms' | 'whatsapp'>('sms');
  const [tmplName,        setTmplName]       = useState('');
  const [tmplBody,        setTmplBody]       = useState('');
  const [tmplSaving,      setTmplSaving]     = useState(false);
  const [deleteConfirm,   setDeleteConfirm]  = useState<Template | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<Template | null>(null);

  // ── Load settings ───────────────────────────────────────────────────────────
  const loadSettings = useCallback(async () => {
    setLoadingCreds(true);
    try {
      const { data } = await supabase
        .from('notification_settings')
        .select('*')
        .maybeSingle();
      if (data) {
        setSettings(data);
        setBeemApiKey(data.beem_api_key ?? '');
        setBeemSecret(data.beem_secret_key ?? '');
        setBeemSenderId(data.beem_sender_id ?? 'ILAKIZA');
        setWaToken(data.wa_token ?? '');
        setWaPhoneId(data.wa_phone_number_id ?? '');
        setBalanceThreshold(String(data.low_balance_threshold ?? 100));
      }
    } finally {
      setLoadingCreds(false);
    }
  }, []);

  // ── Load templates ──────────────────────────────────────────────────────────
  const loadTemplates = useCallback(async () => {
    setTemplatesLoading(true);
    try {
      const { data } = await supabase
        .from('notification_templates')
        .select('*')
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true });
      setTemplates(Array.isArray(data) ? (data as Template[]) : []);
    } finally {
      setTemplatesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
    loadTemplates();
  }, [loadSettings, loadTemplates]);

  // ── Save credentials ────────────────────────────────────────────────────────
  const handleSaveCreds = async () => {
    setSavingCreds(true);
    try {
      const payload = {
        beem_api_key:          beemApiKey.trim() || null,
        beem_secret_key:       beemSecret.trim() || null,
        beem_sender_id:        beemSenderId.trim() || 'ILAKIZA',
        wa_token:              waToken.trim() || null,
        wa_phone_number_id:    waPhoneId.trim() || null,
        low_balance_threshold: parseFloat(balanceThreshold) || 100,
        updated_at:            new Date().toISOString(),
        updated_by:            profile?.id ?? null,
      };
      if (settings?.id) {
        const { error } = await supabase
          .from('notification_settings')
          .update(payload)
          .eq('id', settings.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('notification_settings')
          .insert(payload);
        if (error) throw error;
      }
      toast.success('API credentials saved successfully.');
      await loadSettings();
    } catch (err: unknown) {
      toast.error(`Save failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingCreds(false);
    }
  };

  // ── Test connection ─────────────────────────────────────────────────────────
  const handleTestSms = async () => {
    setTestingSms(true);
    try {
      const { data, error } = await supabase.functions.invoke('beem-balance', { method: 'GET' });
      if (error) { const t = await error.context?.text?.(); throw new Error(t ?? error.message); }
      if (data?.success) toast.success(`Beem Africa connection OK. Balance: ${data.credits_available ?? 'N/A'} TZS`);
      else toast.error(`Connection failed: ${data?.error ?? 'Unknown error'}`);
    } catch (err: unknown) {
      toast.error(`SMS test failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTestingSms(false);
    }
  };

  const handleTestWa = async () => {
    setTestingWa(true);
    try {
      if (!waToken.trim()) { toast.error('Enter WhatsApp token first.'); return; }
      // Minimal token validation — try the WhatsApp Business API me endpoint
      const res = await fetch('https://graph.facebook.com/v18.0/me', {
        headers: { Authorization: `Bearer ${waToken.trim()}` },
      });
      if (res.ok) toast.success('WhatsApp token is valid — connection successful.');
      else {
        const body = await res.json().catch(() => ({}));
        toast.error(`WhatsApp token invalid: ${body?.error?.message ?? res.statusText}`);
      }
    } catch (err: unknown) {
      toast.error(`WhatsApp test error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTestingWa(false);
    }
  };

  // ── Fetch balance ───────────────────────────────────────────────────────────
  const fetchBalance = useCallback(async () => {
    setBalanceLoading(true);
    setBalanceError(null);
    try {
      const { data, error } = await supabase.functions.invoke('beem-balance', { method: 'GET' });
      if (error) { const t = await error.context?.text?.(); throw new Error(t ?? error.message); }
      if (data?.success) setBalance(data.credits_available ?? 0);
      else throw new Error(data?.error ?? 'Unknown error');
    } catch (err: unknown) {
      setBalanceError(err instanceof Error ? err.message : String(err));
    } finally {
      setBalanceLoading(false);
    }
  }, []);

  const threshold = parseFloat(balanceThreshold) || 100;
  const isLowBalance = balance !== null && balance < threshold;

  // ── Template CRUD ───────────────────────────────────────────────────────────
  const openCreate = (type: 'sms' | 'whatsapp') => {
    setEditingTemplate(null);
    setTmplType(type);
    setTmplName('');
    setTmplBody('');
    setTemplateDialog(true);
  };

  const openEdit = (t: Template) => {
    setEditingTemplate(t);
    setTmplType(t.type);
    setTmplName(t.name);
    setTmplBody(t.body);
    setTemplateDialog(true);
  };

  const handleSaveTemplate = async () => {
    if (!tmplName.trim() || !tmplBody.trim()) {
      toast.error('Template name and body are required.');
      return;
    }
    setTmplSaving(true);
    try {
      if (editingTemplate) {
        const { error } = await supabase
          .from('notification_templates')
          .update({ name: tmplName.trim(), body: tmplBody.trim(), updated_at: new Date().toISOString() })
          .eq('id', editingTemplate.id);
        if (error) throw error;
        toast.success('Template updated.');
      } else {
        const { error } = await supabase
          .from('notification_templates')
          .insert({ type: tmplType, name: tmplName.trim(), body: tmplBody.trim(), is_default: false, created_by: profile?.id ?? null });
        if (error) throw error;
        toast.success('Template created.');
      }
      setTemplateDialog(false);
      await loadTemplates();
    } catch (err: unknown) {
      toast.error(`Save failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTmplSaving(false);
    }
  };

  const handleDeleteTemplate = async () => {
    if (!deleteConfirm) return;
    try {
      const { error } = await supabase
        .from('notification_templates')
        .delete()
        .eq('id', deleteConfirm.id);
      if (error) throw error;
      toast.success('Template deleted.');
      setDeleteConfirm(null);
      await loadTemplates();
    } catch (err: unknown) {
      toast.error(`Delete failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const smsTemplates = templates.filter(t => t.type === 'sms');
  const waTemplates  = templates.filter(t => t.type === 'whatsapp');

  return (
    <MainLayout>
      <div className="flex flex-col gap-6 p-4 md:p-6 max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <Settings className="w-5 h-5 text-primary" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-balance">Notification Settings</h1>
            <p className="text-sm text-muted-foreground">Configure SMS &amp; WhatsApp API credentials, templates, and credit balance</p>
          </div>
        </div>

        <Tabs defaultValue="credentials" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="credentials" className="gap-1.5">
              <KeyRound className="w-3.5 h-3.5" />API Credentials
            </TabsTrigger>
            <TabsTrigger value="templates" className="gap-1.5">
              <FileText className="w-3.5 h-3.5" />Message Templates
            </TabsTrigger>
            <TabsTrigger value="balance" className="gap-1.5">
              <Wallet className="w-3.5 h-3.5" />Credit Balance
            </TabsTrigger>
          </TabsList>

          {/* ── Tab 1: API Credentials ─────────────────────────────────── */}
          <TabsContent value="credentials">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Beem Africa */}
              <Card className="border border-border h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-primary" />
                    Beem Africa SMS API
                  </CardTitle>
                  <CardDescription>SMS gateway credentials for Tanzania</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {loadingCreds ? (
                    <div className="space-y-3">
                      {[1,2,3].map(i => <Skeleton key={i} className="h-9 w-full bg-muted" />)}
                    </div>
                  ) : (
                    <>
                      <FieldRow
                        label="API Key" id="beem-api-key" type="password"
                        value={beemApiKey} onChange={setBeemApiKey}
                        placeholder="Enter Beem Africa API key"
                      />
                      <FieldRow
                        label="Secret Key" id="beem-secret" type="password"
                        value={beemSecret} onChange={setBeemSecret}
                        placeholder="Enter Beem Africa secret key"
                      />
                      <FieldRow
                        label="Sender ID" id="beem-sender"
                        value={beemSenderId} onChange={setBeemSenderId}
                        placeholder="ILAKIZA"
                        hint="Max 11 chars, no spaces"
                      />
                      <FieldRow
                        label="Low Balance Alert Threshold (TZS)" id="threshold"
                        value={balanceThreshold} onChange={setBalanceThreshold}
                        placeholder="100"
                        hint="Alert when balance drops below this value"
                      />
                    </>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 w-full"
                    onClick={handleTestSms}
                    disabled={testingSms || !beemApiKey || !beemSecret}
                  >
                    {testingSms
                      ? <><Loader2 className="w-4 h-4 animate-spin" />Testing…</>
                      : <><Wifi className="w-4 h-4" />Test Beem Connection</>
                    }
                  </Button>
                </CardContent>
              </Card>

              {/* WhatsApp Business */}
              <Card className="border border-border h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-green-600" />
                    WhatsApp Business API
                  </CardTitle>
                  <CardDescription>Meta/WhatsApp Business Cloud API credentials</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {loadingCreds ? (
                    <div className="space-y-3">
                      {[1,2].map(i => <Skeleton key={i} className="h-9 w-full bg-muted" />)}
                    </div>
                  ) : (
                    <>
                      <FieldRow
                        label="Access Token" id="wa-token" type="password"
                        value={waToken} onChange={setWaToken}
                        placeholder="EAAxxxxx…"
                        hint="Meta permanent or temporary access token"
                      />
                      <FieldRow
                        label="Phone Number ID" id="wa-phone-id"
                        value={waPhoneId} onChange={setWaPhoneId}
                        placeholder="123456789012345"
                        hint="Found in your Meta WhatsApp Business App"
                      />
                    </>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 w-full"
                    onClick={handleTestWa}
                    disabled={testingWa || !waToken}
                  >
                    {testingWa
                      ? <><Loader2 className="w-4 h-4 animate-spin" />Testing…</>
                      : <><WifiOff className="w-4 h-4" />Test WhatsApp Token</>
                    }
                  </Button>
                </CardContent>
              </Card>
            </div>

            {/* Save button */}
            <div className="flex justify-end mt-4">
              <Button onClick={handleSaveCreds} disabled={savingCreds} className="gap-2 min-w-32">
                {savingCreds
                  ? <><Loader2 className="w-4 h-4 animate-spin" />Saving…</>
                  : <><Save className="w-4 h-4" />Save Credentials</>
                }
              </Button>
            </div>
          </TabsContent>

          {/* ── Tab 2: Message Templates ───────────────────────────────── */}
          <TabsContent value="templates">
            <div className="space-y-6">
              {/* Placeholder reference */}
              <Card className="border border-border">
                <CardContent className="p-4 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground shrink-0">Available placeholders:</span>
                  {PLACEHOLDER_VARS.map(p => (
                    <code key={p} className="text-xs bg-muted px-1.5 py-0.5 rounded font-mono">{p}</code>
                  ))}
                </CardContent>
              </Card>

              {/* SMS Templates */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-primary" />SMS Templates
                    <Badge variant="secondary">{smsTemplates.length}</Badge>
                  </h3>
                  <Button size="sm" variant="outline" className="gap-1.5 h-8" onClick={() => openCreate('sms')}>
                    <Plus className="w-3.5 h-3.5" />New SMS Template
                  </Button>
                </div>
                {templatesLoading ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {[1,2].map(i => <Skeleton key={i} className="h-32 rounded-xl bg-muted" />)}
                  </div>
                ) : smsTemplates.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">No SMS templates yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {smsTemplates.map(t => (
                      <TemplateCard
                        key={t.id} template={t}
                        onEdit={() => openEdit(t)}
                        onDelete={() => setDeleteConfirm(t)}
                        onPreview={() => setPreviewTemplate(t)}
                      />
                    ))}
                  </div>
                )}
              </div>

              <Separator />

              {/* WhatsApp Templates */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-green-600" />WhatsApp Templates
                    <Badge variant="secondary">{waTemplates.length}</Badge>
                  </h3>
                  <Button size="sm" variant="outline" className="gap-1.5 h-8" onClick={() => openCreate('whatsapp')}>
                    <Plus className="w-3.5 h-3.5" />New WhatsApp Template
                  </Button>
                </div>
                {templatesLoading ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {[1,2].map(i => <Skeleton key={i} className="h-32 rounded-xl bg-muted" />)}
                  </div>
                ) : waTemplates.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">No WhatsApp templates yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {waTemplates.map(t => (
                      <TemplateCard
                        key={t.id} template={t}
                        onEdit={() => openEdit(t)}
                        onDelete={() => setDeleteConfirm(t)}
                        onPreview={() => setPreviewTemplate(t)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </TabsContent>

          {/* ── Tab 3: Credit Balance ──────────────────────────────────── */}
          <TabsContent value="balance">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Balance card */}
              <Card className="border border-border h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-primary" />
                    SMS Credit Balance
                  </CardTitle>
                  <CardDescription>Current Beem Africa account balance</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Balance display */}
                  <div className="text-center py-6">
                    {balanceLoading ? (
                      <Skeleton className="h-14 w-40 mx-auto bg-muted" />
                    ) : balanceError ? (
                      <div className="space-y-2">
                        <WifiOff className="w-10 h-10 text-muted-foreground mx-auto" />
                        <p className="text-sm text-muted-foreground">{balanceError}</p>
                      </div>
                    ) : balance === null ? (
                      <div className="space-y-2">
                        <Wallet className="w-10 h-10 text-muted-foreground mx-auto" />
                        <p className="text-sm text-muted-foreground">Click refresh to load balance</p>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <p className={`text-4xl font-bold tabular-nums ${isLowBalance ? 'text-destructive' : 'text-[hsl(var(--success))]'}`}>
                          {balance.toLocaleString()}
                        </p>
                        <p className="text-sm text-muted-foreground">TZS credit balance</p>
                      </div>
                    )}
                  </div>

                  {/* Low balance warning */}
                  {isLowBalance && (
                    <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-amber-700 dark:text-amber-400">Low Balance Alert</p>
                        <p className="text-xs text-amber-600 dark:text-amber-500">
                          Your credit balance ({balance?.toLocaleString()} TZS) is below the alert threshold ({threshold.toLocaleString()} TZS). Please top up your Beem Africa account.
                        </p>
                      </div>
                    </div>
                  )}

                  {balance !== null && !isLowBalance && (
                    <div className="flex items-center gap-2 p-3 rounded-lg bg-[hsl(var(--success))]/10 border border-[hsl(var(--success))]/20">
                      <CheckCircle2 className="w-4 h-4 text-[hsl(var(--success))] shrink-0" />
                      <p className="text-sm text-[hsl(var(--success))]">Balance is sufficient for sending messages.</p>
                    </div>
                  )}

                  <Button
                    className="w-full gap-2"
                    onClick={fetchBalance}
                    disabled={balanceLoading}
                  >
                    {balanceLoading
                      ? <><Loader2 className="w-4 h-4 animate-spin" />Fetching…</>
                      : <><RefreshCw className="w-4 h-4" />Refresh Balance</>
                    }
                  </Button>
                </CardContent>
              </Card>

              {/* Info + threshold */}
              <Card className="border border-border h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    Balance Alert Settings
                  </CardTitle>
                  <CardDescription>Configure when to alert on low SMS credits</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="balance-threshold" className="text-sm font-normal">
                      Alert Threshold (TZS)
                    </Label>
                    <Input
                      id="balance-threshold"
                      type="number"
                      min="0"
                      value={balanceThreshold}
                      onChange={e => setBalanceThreshold(e.target.value)}
                      placeholder="100"
                    />
                    <p className="text-xs text-muted-foreground">
                      An alert will appear when your balance drops below this amount.
                    </p>
                  </div>

                  <Button
                    onClick={handleSaveCreds}
                    disabled={savingCreds}
                    variant="outline"
                    className="w-full gap-2"
                  >
                    {savingCreds
                      ? <><Loader2 className="w-4 h-4 animate-spin" />Saving…</>
                      : <><Save className="w-4 h-4" />Save Threshold</>
                    }
                  </Button>

                  <Separator />

                  <div className="space-y-2 text-sm text-muted-foreground">
                    <p className="font-medium text-foreground">About Beem Africa Balance</p>
                    <ul className="list-disc list-inside space-y-1 text-xs">
                      <li>Balance is fetched directly from the Beem Africa API</li>
                      <li>Ensure your API credentials are configured in the API Credentials tab</li>
                      <li>Top up your balance at <span className="font-mono">apisms.beem.africa</span></li>
                      <li>Balance is shown in Tanzanian Shillings (TZS)</li>
                    </ul>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* ── Template Create/Edit Dialog ─────────────────────────────────── */}
      <Dialog open={templateDialog} onOpenChange={o => { if (!o && !tmplSaving) setTemplateDialog(false); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {editingTemplate ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {editingTemplate ? 'Edit Template' : `New ${tmplType === 'sms' ? 'SMS' : 'WhatsApp'} Template`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="tmpl-name" className="text-sm font-normal">Template Name</Label>
              <Input
                id="tmpl-name"
                value={tmplName}
                onChange={e => setTmplName(e.target.value)}
                placeholder="e.g. Result Ready SMS"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="tmpl-body" className="text-sm font-normal">Message Body</Label>
                <span className="text-xs text-muted-foreground">{tmplBody.length} chars</span>
              </div>
              <Textarea
                id="tmpl-body"
                rows={5}
                value={tmplBody}
                onChange={e => setTmplBody(e.target.value)}
                placeholder={`Use placeholders: ${PLACEHOLDER_VARS.join(', ')}`}
                className="font-mono text-sm"
              />
            </div>
            {/* Live preview */}
            {tmplBody.trim() && (
              <div className="rounded-lg bg-muted/50 border border-border p-3 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Preview (with sample data)</p>
                <p className="text-sm whitespace-pre-wrap">{previewBody(tmplBody)}</p>
              </div>
            )}
            <div className="flex flex-wrap gap-1">
              {PLACEHOLDER_VARS.map(p => (
                <button
                  key={p}
                  type="button"
                  className="text-xs bg-muted hover:bg-primary/10 px-1.5 py-0.5 rounded font-mono cursor-pointer transition-colors"
                  onClick={() => setTmplBody(b => b + p)}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setTemplateDialog(false)} disabled={tmplSaving}>Cancel</Button>
            <Button onClick={handleSaveTemplate} disabled={tmplSaving} className="gap-2">
              {tmplSaving
                ? <><Loader2 className="w-4 h-4 animate-spin" />Saving…</>
                : <><Save className="w-4 h-4" />Save Template</>
              }
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Template Preview Dialog ─────────────────────────────────────── */}
      <Dialog open={!!previewTemplate} onOpenChange={o => { if (!o) setPreviewTemplate(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="w-4 h-4" />Template Preview
            </DialogTitle>
          </DialogHeader>
          {previewTemplate && (
            <div className="space-y-4 py-1">
              <div className="flex items-center gap-2">
                {previewTemplate.type === 'sms'
                  ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary"><MessageSquare className="w-3 h-3" />SMS</span>
                  : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700"><MessageCircle className="w-3 h-3" />WhatsApp</span>
                }
                <span className="text-sm font-medium">{previewTemplate.name}</span>
                {previewTemplate.is_default && <Badge variant="secondary" className="text-xs">Default</Badge>}
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Original template</p>
                <div className="rounded-lg bg-muted/40 border border-border p-3">
                  <p className="text-sm font-mono whitespace-pre-wrap">{previewTemplate.body}</p>
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Preview with sample data</p>
                <div className="rounded-lg bg-[hsl(var(--success))]/10 border border-[hsl(var(--success))]/20 p-3">
                  <p className="text-sm whitespace-pre-wrap">{previewBody(previewTemplate.body)}</p>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewTemplate(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirm ──────────────────────────────────────────────── */}
      <AlertDialog open={!!deleteConfirm} onOpenChange={o => { if (!o) setDeleteConfirm(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Template</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete <strong>{deleteConfirm?.name}</strong>? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDeleteTemplate}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
