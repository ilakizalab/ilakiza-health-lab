/**
 * WallpaperSettings — Admin-only module to upload, preview, and manage
 * background wallpapers for Login, Home (sidebar layout), and Dashboard screens.
 */
import { useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useWallpaper, ScreenKey, WallpaperSetting } from '@/contexts/WallpaperContext';
import MainLayout from '@/components/layouts/MainLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import {
  Image, Upload, RefreshCw, Trash2, RotateCcw,
  Eye, Monitor, Home, LogIn, ChevronLeft,
  ShieldAlert, Loader2, Check,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';

/* ─────────────────────────────────────────────────────────────────────── */
/*  Types                                                                   */
/* ─────────────────────────────────────────────────────────────────────── */
interface ScreenConfig {
  key: ScreenKey;
  label: string;
  description: string;
  icon: React.ReactNode;
  aspectClass: string; // preview aspect ratio
}

const SCREENS: ScreenConfig[] = [
  {
    key: 'login',
    label: 'Login Screen',
    description: 'Background shown on the sign-in page',
    icon: <LogIn className="w-4 h-4" />,
    aspectClass: 'aspect-[9/16] md:aspect-[4/3]',
  },
  {
    key: 'home',
    label: 'Home Screen',
    description: 'Background applied to the main app layout / sidebar area',
    icon: <Home className="w-4 h-4" />,
    aspectClass: 'aspect-[4/3] md:aspect-video',
  },
  {
    key: 'dashboard',
    label: 'Dashboard',
    description: 'Background shown behind the dashboard content',
    icon: <Monitor className="w-4 h-4" />,
    aspectClass: 'aspect-video',
  },
];

const ACCEPTED = 'image/jpeg,image/png,image/webp';
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

/* ─────────────────────────────────────────────────────────────────────── */
/*  Helper: resize image via canvas to max 1920×1080                       */
/* ─────────────────────────────────────────────────────────────────────── */
async function resizeImage(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new globalThis.Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const MAX_W = 1920;
      const MAX_H = 1080;
      let { width, height } = img;
      if (width > MAX_W || height > MAX_H) {
        const ratio = Math.min(MAX_W / width, MAX_H / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('Canvas not supported')); return; }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas toBlob failed'));
      }, 'image/webp', 0.9);
    };
    img.onerror = reject;
    img.src = url;
  });
}

/* ─────────────────────────────────────────────────────────────────────── */
/*  Single screen wallpaper card                                            */
/* ─────────────────────────────────────────────────────────────────────── */
interface WallpaperCardProps {
  config: ScreenConfig;
  setting: WallpaperSetting;
  onSettingChange: (key: ScreenKey, patch: Partial<WallpaperSetting>) => void;
}

function WallpaperCard({ config, setting, onSettingChange }: WallpaperCardProps) {
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewOpacity, setPreviewOpacity] = useState(setting.opacity);
  const [previewOverlay, setPreviewOverlay] = useState(setting.dark_overlay);
  const fileRef = useRef<HTMLInputElement>(null);

  const currentImage = previewUrl ?? setting.image_url;
  const overlayAlpha = currentImage
    ? Math.min(1 - previewOpacity / 100 + (previewOverlay ? 0.35 : 0), 0.85)
    : 0;

  /* File selected → resize → show preview */
  const handleFile = useCallback(async (file: File) => {
    if (!ACCEPTED.includes(file.type)) {
      toast.error('Unsupported format. Use JPG, PNG, or WebP.');
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error('File too large. Maximum size is 5 MB.');
      return;
    }
    setUploading(true);
    try {
      const blob = await resizeImage(file);
      const objUrl = URL.createObjectURL(blob);
      setPreviewUrl(objUrl);
      setPreviewBlob(blob);
    } catch {
      toast.error('Failed to process image.');
    } finally {
      setUploading(false);
    }
  }, []);

  /* Upload to Supabase Storage + save settings row */
  const handleSave = async () => {
    if (!previewBlob && !previewUrl) {
      toast.error('No image selected.');
      return;
    }
    setSaving(true);
    try {
      let finalUrl = setting.image_url;

      if (previewBlob) {
        const path = `${config.key}/${Date.now()}.webp`;
        const { error: upErr } = await supabase.storage
          .from('wallpapers')
          .upload(path, previewBlob, { contentType: 'image/webp', upsert: true });
        if (upErr) throw upErr;

        const { data: urlData } = supabase.storage
          .from('wallpapers')
          .getPublicUrl(path);
        finalUrl = urlData.publicUrl;
      }

      const { error: dbErr } = await supabase
        .from('wallpaper_settings')
        .update({
          image_url: finalUrl,
          opacity: previewOpacity,
          dark_overlay: previewOverlay,
          updated_at: new Date().toISOString(),
        })
        .eq('screen_key', config.key);
      if (dbErr) throw dbErr;

      onSettingChange(config.key, {
        image_url: finalUrl,
        opacity: previewOpacity,
        dark_overlay: previewOverlay,
      });
      setPreviewBlob(null);
      setPreviewUrl(null);
      toast.success(`${config.label} wallpaper saved!`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      toast.error(`Failed to save: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  /* Save only opacity + overlay changes (no new image) */
  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from('wallpaper_settings')
        .update({
          opacity: previewOpacity,
          dark_overlay: previewOverlay,
          updated_at: new Date().toISOString(),
        })
        .eq('screen_key', config.key);
      if (error) throw error;
      onSettingChange(config.key, { opacity: previewOpacity, dark_overlay: previewOverlay });
      toast.success('Settings saved!');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      toast.error(`Failed to save settings: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  /* Remove wallpaper */
  const handleRemove = async () => {
    if (!setting.image_url) {
      toast.info('No custom wallpaper to remove.');
      return;
    }
    setSaving(true);
    try {
      // Extract storage path from URL
      const path = setting.image_url.split('/wallpapers/')[1];
      if (path) {
        await supabase.storage.from('wallpapers').remove([path]);
      }
      const { error } = await supabase
        .from('wallpaper_settings')
        .update({ image_url: null, updated_at: new Date().toISOString() })
        .eq('screen_key', config.key);
      if (error) throw error;
      onSettingChange(config.key, { image_url: null });
      setPreviewUrl(null);
      setPreviewBlob(null);
      toast.success('Wallpaper removed.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      toast.error(`Failed to remove: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  /* Restore default */
  const handleRestore = async () => {
    if (!setting.image_url) {
      toast.info('Already using the default background.');
      return;
    }
    setSaving(true);
    try {
      const path = setting.image_url.split('/wallpapers/')[1];
      if (path) await supabase.storage.from('wallpapers').remove([path]);
      const { error } = await supabase
        .from('wallpaper_settings')
        .update({
          image_url: null,
          opacity: 100,
          dark_overlay: false,
          updated_at: new Date().toISOString(),
        })
        .eq('screen_key', config.key);
      if (error) throw error;
      onSettingChange(config.key, { image_url: null, opacity: 100, dark_overlay: false });
      setPreviewUrl(null);
      setPreviewBlob(null);
      setPreviewOpacity(100);
      setPreviewOverlay(false);
      toast.success('Default wallpaper restored.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      toast.error(`Failed to restore: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  const settingsChanged =
    previewOpacity !== setting.opacity || previewOverlay !== setting.dark_overlay;

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {config.icon}
            {config.label}
          </CardTitle>
          <Badge variant={setting.image_url ? 'default' : 'secondary'} className="shrink-0 text-xs">
            {setting.image_url ? 'Custom' : 'Default'}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">{config.description}</p>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col gap-4">

        {/* ── Preview ────────────────────────────── */}
        <div
          className={`relative w-full ${config.aspectClass} rounded-xl overflow-hidden bg-muted border border-border`}
          style={
            currentImage
              ? {
                  backgroundImage: `url(${currentImage})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }
              : {}
          }
        >
          {/* Dark overlay */}
          {currentImage && overlayAlpha > 0 && (
            <div
              className="absolute inset-0"
              style={{ background: `rgba(0,0,0,${overlayAlpha.toFixed(2)})` }}
            />
          )}

          {/* Placeholder */}
          {!currentImage && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <Image className="w-8 h-8 opacity-40" />
              <span className="text-xs">No wallpaper set</span>
            </div>
          )}

          {/* Preview badge */}
          {previewUrl && (
            <div className="absolute top-2 left-2">
              <Badge variant="secondary" className="text-[10px] bg-black/60 text-white border-0">
                <Eye className="w-2.5 h-2.5 mr-1" /> Preview
              </Badge>
            </div>
          )}

          {/* Uploading spinner */}
          {uploading && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
              <Loader2 className="w-8 h-8 text-white animate-spin" />
            </div>
          )}
        </div>

        {/* ── Opacity ─────────────────────────────── */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-medium">Opacity</Label>
            <span className="text-xs font-mono text-muted-foreground">{previewOpacity}%</span>
          </div>
          <Slider
            min={10}
            max={100}
            step={5}
            value={[previewOpacity]}
            onValueChange={([v]) => setPreviewOpacity(v)}
            disabled={!currentImage}
            className="w-full"
          />
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>10%</span><span>100%</span>
          </div>
        </div>

        {/* ── Dark Overlay ─────────────────────────── */}
        <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
          <div>
            <p className="text-sm font-medium">Dark Overlay</p>
            <p className="text-xs text-muted-foreground">Improves text readability</p>
          </div>
          <Switch
            checked={previewOverlay}
            onCheckedChange={setPreviewOverlay}
            disabled={!currentImage}
          />
        </div>

        {/* ── Save settings (opacity/overlay only) ─── */}
        {settingsChanged && !previewBlob && (
          <Button
            size="sm"
            className="w-full"
            onClick={handleSaveSettings}
            disabled={saving}
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Check className="w-3.5 h-3.5 mr-1.5" />}
            Apply Settings
          </Button>
        )}

        <Separator />

        {/* ── Action Buttons ───────────────────────── */}
        <div className="grid grid-cols-2 gap-2">
          {/* Upload / Change */}
          <Button
            size="sm"
            variant="default"
            onClick={() => fileRef.current?.click()}
            disabled={uploading || saving}
            className="col-span-2"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5 mr-1.5" />
            )}
            {setting.image_url ? 'Change Wallpaper' : 'Upload Wallpaper'}
          </Button>

          {/* Save (new image queued) */}
          {previewBlob && (
            <Button
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="col-span-2 bg-green-600 hover:bg-green-700 text-white"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Check className="w-3.5 h-3.5 mr-1.5" />}
              Save Wallpaper
            </Button>
          )}

          {/* Remove */}
          <Button
            size="sm"
            variant="outline"
            onClick={handleRemove}
            disabled={saving || !setting.image_url}
          >
            <Trash2 className="w-3.5 h-3.5 mr-1.5" />
            Remove
          </Button>

          {/* Restore Default */}
          <Button
            size="sm"
            variant="outline"
            onClick={handleRestore}
            disabled={saving || !setting.image_url}
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Default
          </Button>
        </div>

        {/* Hidden file input */}
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPTED}
          className="hidden"
          onChange={e => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
      </CardContent>
    </Card>
  );
}

/* ─────────────────────────────────────────────────────────────────────── */
/*  Main Page                                                               */
/* ─────────────────────────────────────────────────────────────────────── */
export default function WallpaperSettingsPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { settings, loading, updateSetting, reload } = useWallpaper();
  const [refreshing, setRefreshing] = useState(false);

  const isAdmin = profile?.role === 'admin';

  const handleReload = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  /* Access guard */
  if (!isAdmin) {
    return (
      <MainLayout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 p-6">
          <ShieldAlert className="w-16 h-16 text-destructive/60" />
          <h2 className="text-xl font-semibold">Access Restricted</h2>
          <p className="text-muted-foreground text-center max-w-sm">
            Wallpaper management is available to administrators only.
          </p>
          <Button variant="outline" onClick={() => navigate('/settings')}>
            <ChevronLeft className="w-4 h-4 mr-1" /> Back to Settings
          </Button>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="flex flex-col gap-6 p-4 md:p-6 max-w-6xl mx-auto">
        <PageHeader
          title="Wallpaper Settings"
          subtitle="Manage background images for each screen"
          icon={Image}
          actions={
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleReload}
                disabled={refreshing}
              >
                <RefreshCw className={`w-4 h-4 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/settings')}
              >
                <ChevronLeft className="w-4 h-4 mr-1" /> Settings
              </Button>
            </div>
          }
        />

        {/* Info banner */}
        <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40 px-4 py-3 text-sm text-blue-800 dark:text-blue-200">
          <Eye className="w-4 h-4 mt-0.5 shrink-0" />
          <div>
            <span className="font-semibold">Live Preview</span> — Changes are applied instantly
            across the app as soon as you save. Supported formats: JPG, PNG, WebP (max 5 MB).
          </div>
        </div>

        {/* Wallpaper cards grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {SCREENS.map(s => (
              <Card key={s.key} className="animate-pulse">
                <CardContent className="p-6">
                  <div className="aspect-video bg-muted rounded-xl" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            {SCREENS.map(screen => (
              <WallpaperCard
                key={screen.key}
                config={screen}
                setting={settings[screen.key]}
                onSettingChange={updateSetting}
              />
            ))}
          </div>
        )}
      </div>
    </MainLayout>
  );
}
