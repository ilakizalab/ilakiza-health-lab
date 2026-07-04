/**
 * LabSettingsPage — Admin-only
 *
 * Allows editing all lab identity fields per branch:
 * lab name, branch name, motto, phones, email, address, po_box,
 * region, district, license/registration/tin numbers, manager, logo.
 *
 * Settings are saved to `lab_settings` table (one row per branch, null = global/main).
 * Changes propagate instantly via LabSettingsContext to dashboard, reports, invoices.
 */
import { useEffect, useState, useRef } from 'react';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  Settings2, Upload, Building2, Phone, Mail, MapPin,
  FileText, User, Image as ImageIcon, Save, RefreshCw,
} from 'lucide-react';
import { isAdmin } from '@/lib/permissions';
import AccessDenied from '@/components/common/AccessDenied';
import { LAB_CONFIG } from '@/lib/labConfig';

// ── Types ─────────────────────────────────────────────────────────────────────

interface FormState {
  lab_name: string;
  branch_name: string;
  motto: string;
  phone1: string;
  phone2: string;
  email: string;
  address: string;
  po_box: string;
  region: string;
  district: string;
  license_number: string;
  registration_number: string;
  tin_number: string;
  branch_manager: string;
  logo_url: string;
}

const EMPTY: FormState = {
  lab_name: '', branch_name: '', motto: '',
  phone1: '', phone2: '', email: '',
  address: '', po_box: '', region: '', district: '',
  license_number: '', registration_number: '', tin_number: '',
  branch_manager: '', logo_url: '',
};

// ── Component ─────────────────────────────────────────────────────────────────

export default function LabSettingsPage() {
  const { profile } = useAuth();
  const { branches, selectedBranchId, setSelectedBranchId } = useBranch();
  const { loading: ctxLoading, refetch } = useLabSettings();

  const [form, setForm]       = useState<FormState>(EMPTY);
  const [saving, setSaving]   = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Admin guard
  if (!isAdmin(profile?.role)) return <AccessDenied />;

  // Which branch are we editing?
  // We use a local selector so admin can freely pick any branch to edit,
  // independent of the global dashboard branch selector.
  const [editBranchId, setEditBranchId] = useState<string | null>(selectedBranchId);

  // Load existing settings for the chosen branch
  useEffect(() => {
    const load = async () => {
      type DbRow = FormState & { id?: string };
      let data: DbRow | null = null;

      if (editBranchId) {
        const { data: row } = await supabase
          .from('lab_settings')
          .select('*')
          .eq('branch_id', editBranchId)
          .maybeSingle();
        data = row as DbRow | null;
      } else {
        const { data: row } = await supabase
          .from('lab_settings')
          .select('*')
          .is('branch_id', null)
          .maybeSingle();
        data = row as DbRow | null;
      }

      if (data) {
        setSettingsId(data.id ?? null);
        setForm({
          lab_name:            data.lab_name            ?? '',
          branch_name:         data.branch_name         ?? '',
          motto:               data.motto               ?? '',
          phone1:              data.phone1              ?? '',
          phone2:              data.phone2              ?? '',
          email:               data.email               ?? '',
          address:             data.address             ?? '',
          po_box:              data.po_box              ?? '',
          region:              data.region              ?? '',
          district:            data.district            ?? '',
          license_number:      data.license_number      ?? '',
          registration_number: data.registration_number ?? '',
          tin_number:          data.tin_number          ?? '',
          branch_manager:      data.branch_manager      ?? '',
          logo_url:            data.logo_url            ?? '',
        });
        setPreviewUrl(data.logo_url ?? null);
      } else {
        // Pre-fill with LAB_CONFIG defaults for first-time setup
        setSettingsId(null);
        setForm({
          ...EMPTY,
          lab_name: LAB_CONFIG.name,
          motto:    LAB_CONFIG.motto,
          phone1:   LAB_CONFIG.phone,
          email:    LAB_CONFIG.email,
          address:  `${LAB_CONFIG.poBox} · ${LAB_CONFIG.location}`,
          po_box:   LAB_CONFIG.poBox,
          logo_url: LAB_CONFIG.logo,
        });
        setPreviewUrl(LAB_CONFIG.logo);
      }
    };
    load();
  }, [editBranchId]);

  const set = (field: keyof FormState, value: string) =>
    setForm(f => ({ ...f, [field]: value }));

  // ── Logo upload ────────────────────────────────────────────────────────────

  const handleLogoUpload = async (file: File) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Logo must be under 2 MB');
      return;
    }
    setUploading(true);
    try {
      const ext  = file.name.split('.').pop() ?? 'jpg';
      const path = `branch_${editBranchId ?? 'main'}_${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from('lab-logos')
        .upload(path, file, { upsert: true });
      if (error) throw error;

      const { data: urlData } = supabase.storage.from('lab-logos').getPublicUrl(path);
      const url = urlData.publicUrl;
      set('logo_url', url);
      setPreviewUrl(url);
      toast.success('Logo uploaded');
    } catch (err: unknown) {
      toast.error(`Upload failed: ${err instanceof Error ? err.message : 'Unknown'}`);
    } finally {
      setUploading(false);
    }
  };

  // ── Save ───────────────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!form.lab_name.trim()) {
      toast.error('Laboratory name is required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        branch_id:           editBranchId,
        lab_name:            form.lab_name.trim()            || null,
        branch_name:         form.branch_name.trim()         || null,
        motto:               form.motto.trim()               || null,
        phone1:              form.phone1.trim()              || null,
        phone2:              form.phone2.trim()              || null,
        email:               form.email.trim()               || null,
        address:             form.address.trim()             || null,
        po_box:              form.po_box.trim()              || null,
        region:              form.region.trim()              || null,
        district:            form.district.trim()            || null,
        license_number:      form.license_number.trim()      || null,
        registration_number: form.registration_number.trim() || null,
        tin_number:          form.tin_number.trim()          || null,
        branch_manager:      form.branch_manager.trim()      || null,
        logo_url:            form.logo_url.trim()            || null,
      };

      if (settingsId) {
        const { error } = await supabase
          .from('lab_settings')
          .update(payload)
          .eq('id', settingsId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('lab_settings')
          .insert(payload)
          .select('id')
          .maybeSingle();
        if (error) throw error;
        setSettingsId(data?.id ?? null);
      }

      // Sync selected branch so dashboard/reports also update immediately
      setSelectedBranchId(editBranchId);
      await refetch();
      toast.success('Laboratory settings saved');
    } catch (err: unknown) {
      toast.error(`Save failed: ${err instanceof Error ? err.message : 'Unknown'}`);
    } finally {
      setSaving(false);
    }
  };

  // ── Helpers ────────────────────────────────────────────────────────────────

  const editingBranch = branches.find(b => b.id === editBranchId) ?? null;
  const isGlobal      = editBranchId === null;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          icon={Settings2}
          title="Laboratory Settings"
          subtitle="Manage lab identity, contact details and branding per branch"
        />

        {/* Branch picker */}
        {branches.length > 0 && (
          <Card className="border border-border">
            <CardContent className="pt-5 pb-4">
              <div className="flex flex-col md:flex-row md:items-center gap-3">
                <Label className="text-sm font-medium shrink-0">Editing settings for:</Label>
                <Select
                  value={editBranchId ?? 'global'}
                  onValueChange={v => setEditBranchId(v === 'global' ? null : v)}
                >
                  <SelectTrigger className="w-full md:w-72">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="global">★ Global / Main Branch</SelectItem>
                    {branches.map(b => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.is_main ? '★ ' : ''}{b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-xs text-muted-foreground">
                  {isGlobal
                    ? 'Global settings apply when no branch-specific settings exist'
                    : `Specific to: ${editingBranch?.name ?? ''}`}
                </span>
              </div>
            </CardContent>
          </Card>
        )}

        {ctxLoading ? (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full bg-muted" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* ── Left column: Logo + identity ─────────────────────── */}
            <div className="space-y-6">

              {/* Logo card */}
              <Card className="border border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-primary" />
                    Laboratory Logo
                  </CardTitle>
                  <CardDescription className="text-xs">
                    JPG, PNG or WebP · Max 2 MB
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Preview */}
                  <div className="flex justify-center">
                    <div className="w-28 h-28 rounded-full border-2 border-border overflow-hidden bg-muted flex items-center justify-center shrink-0">
                      {previewUrl ? (
                        <img
                          src={previewUrl}
                          alt="Logo preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Building2 className="w-10 h-10 text-muted-foreground" />
                      )}
                    </div>
                  </div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) handleLogoUpload(f);
                      e.target.value = '';
                    }}
                  />
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                  >
                    {uploading ? (
                      <><RefreshCw className="w-4 h-4 mr-2 animate-spin" />Uploading…</>
                    ) : (
                      <><Upload className="w-4 h-4 mr-2" />Upload Logo</>
                    )}
                  </Button>
                  {/* Or enter URL directly */}
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Or paste logo URL</Label>
                    <Input
                      placeholder="https://…"
                      value={form.logo_url}
                      onChange={e => {
                        set('logo_url', e.target.value);
                        setPreviewUrl(e.target.value || null);
                      }}
                      className="px-3 text-xs"
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Identity card */}
              <Card className="border border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-primary" />
                    Identity
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Field label="Laboratory Name *" value={form.lab_name}
                    onChange={v => set('lab_name', v)} placeholder={LAB_CONFIG.name} />
                  <Field label="Branch Name" value={form.branch_name}
                    onChange={v => set('branch_name', v)} placeholder="e.g. IMANILAKIZA MAABARA" />
                  <Field label="Motto / Tagline" value={form.motto}
                    onChange={v => set('motto', v)} placeholder={LAB_CONFIG.motto} />
                  <Field label="Branch Manager" value={form.branch_manager}
                    onChange={v => set('branch_manager', v)} placeholder="Manager full name" icon={User} />
                </CardContent>
              </Card>
            </div>

            {/* ── Middle column: Contact + Address ─────────────────── */}
            <div className="space-y-6">

              <Card className="border border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Phone className="w-4 h-4 text-primary" />
                    Contact Details
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Field label="Phone Number 1" value={form.phone1}
                    onChange={v => set('phone1', v)} placeholder="e.g. 0743407047" icon={Phone} />
                  <Field label="Phone Number 2" value={form.phone2}
                    onChange={v => set('phone2', v)} placeholder="e.g. 0627252995" icon={Phone} />
                  <Field label="Email Address" value={form.email}
                    onChange={v => set('email', v)} placeholder={LAB_CONFIG.email}
                    type="email" icon={Mail} />
                </CardContent>
              </Card>

              <Card className="border border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-primary" />
                    Address
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Field label="Physical Address" value={form.address}
                    onChange={v => set('address', v)} placeholder="e.g. Bugayambelele Street" icon={MapPin} />
                  <Field label="P.O. Box" value={form.po_box}
                    onChange={v => set('po_box', v)} placeholder="e.g. P.O. BOX 123" />
                  <Field label="Region" value={form.region}
                    onChange={v => set('region', v)} placeholder="e.g. Geita" />
                  <Field label="District" value={form.district}
                    onChange={v => set('district', v)} placeholder="e.g. Geita District" />
                </CardContent>
              </Card>
            </div>

            {/* ── Right column: Compliance + Save ──────────────────── */}
            <div className="space-y-6">

              <Card className="border border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <FileText className="w-4 h-4 text-primary" />
                    Compliance & Registration
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Field label="License Number" value={form.license_number}
                    onChange={v => set('license_number', v)} placeholder="e.g. LIC-2024-0001" icon={FileText} />
                  <Field label="Registration Number" value={form.registration_number}
                    onChange={v => set('registration_number', v)} placeholder="e.g. REG-12345" icon={FileText} />
                  <Field label="TIN Number" value={form.tin_number}
                    onChange={v => set('tin_number', v)} placeholder="e.g. 100-200-300" icon={FileText} />
                </CardContent>
              </Card>

              {/* Save button */}
              <Card className="border border-primary/30 bg-primary/5">
                <CardContent className="pt-5 pb-4 space-y-3">
                  <p className="text-sm font-medium text-foreground">
                    Save changes for{' '}
                    <span className="text-primary">
                      {isGlobal ? 'Global / Main Branch' : (editingBranch?.name ?? 'selected branch')}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Changes apply immediately to Dashboard, Reports, Invoices and Receipts.
                  </p>
                  <Button
                    className="w-full"
                    onClick={handleSave}
                    disabled={saving}
                  >
                    {saving ? (
                      <><RefreshCw className="w-4 h-4 mr-2 animate-spin" />Saving…</>
                    ) : (
                      <><Save className="w-4 h-4 mr-2" />Save Settings</>
                    )}
                  </Button>
                </CardContent>
              </Card>

              {/* Preview card */}
              <Card className="border border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs text-muted-foreground uppercase tracking-wide">
                    Header Preview
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-3 bg-[#0D9488] rounded-lg p-3">
                    <div className="w-12 h-12 rounded-full border-2 border-white/40 overflow-hidden shrink-0 bg-white/20">
                      {previewUrl ? (
                        <img src={previewUrl} alt="logo" className="w-full h-full object-cover" />
                      ) : (
                        <Building2 className="w-6 h-6 text-white m-3" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white uppercase truncate text-balance">
                        {form.lab_name || LAB_CONFIG.name}
                      </p>
                      {form.phone1 && (
                        <p className="text-[10px] text-white/80 mt-0.5">{form.phone1}</p>
                      )}
                      {form.email && (
                        <p className="text-[10px] text-white/80">{form.email}</p>
                      )}
                      {form.motto && (
                        <p className="text-[10px] font-bold text-white/90 uppercase mt-0.5">
                          {form.motto}
                        </p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

          </div>
        )}
      </div>
    </MainLayout>
  );
}

// ── Small helper ──────────────────────────────────────────────────────────────

function Field({
  label, value, onChange, placeholder, type = 'text', icon: Icon,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  icon?: any;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-normal">{label}</Label>
      <div className="relative">
        {Icon && (
          <Icon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
        )}
        <Input
          type={type}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          className={`px-3 ${Icon ? 'pl-8' : ''}`}
        />
      </div>
    </div>
  );
}
