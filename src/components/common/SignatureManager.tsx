/**
 * SignatureManager — Admin-only card for uploading / replacing / deleting
 * the permanent technician signature stored in Supabase Storage.
 *
 * Displays:
 *  - Current signature preview (or "No signature uploaded" empty state)
 *  - Upload / Replace button (PNG, JPG, JPEG — max 2 MB)
 *  - Delete button (admin only)
 *  - Metadata: filename, size, upload date
 */

import { useRef, useState } from 'react';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useSignature } from '@/hooks/useSignature';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import {
  PenLine, Upload, Trash2, RefreshCw, ImageOff,
  CheckCircle2, CalendarDays, HardDrive,
} from 'lucide-react';

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg'];
const MAX_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

function formatBytes(bytes: number) {
  if (bytes < 1024)        return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SignatureManager() {
  const { profile } = useAuth();
  const { signature, loading, refresh } = useSignature();
  const isAdmin = profile?.role === 'admin';

  const fileRef   = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting]   = useState(false);

  // ── Upload / Replace ──────────────────────────────────────────
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!e.target) return;
    // reset so same file can be re-selected after delete
    (e.target as HTMLInputElement).value = '';

    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error('Only PNG, JPG, and JPEG files are supported');
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      toast.error(`File too large — maximum size is 2 MB (your file: ${formatBytes(file.size)})`);
      return;
    }

    setUploading(true);
    try {
      // 1. Deactivate existing signature row(s)
      if (signature) {
        await supabase
          .from('technician_signatures')
          .update({ is_active: false })
          .eq('is_active', true);

        // Also remove the old file from storage
        await supabase.storage
          .from('signatures')
          .remove([signature.storage_path]);
      }

      // 2. Upload new file
      const ext       = file.name.split('.').pop()?.toLowerCase() ?? 'png';
      const path      = `signature_${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('signatures')
        .upload(path, file, { contentType: file.type, upsert: false });

      if (uploadErr) throw uploadErr;

      // 3. Get public URL
      const { data: urlData } = supabase.storage
        .from('signatures')
        .getPublicUrl(path);

      // 4. Insert new row
      const { data: { user } } = await supabase.auth.getUser();
      const { error: insertErr } = await supabase
        .from('technician_signatures')
        .insert({
          storage_path: path,
          public_url:   urlData.publicUrl,
          file_name:    file.name,
          file_size:    file.size,
          mime_type:    file.type,
          uploaded_by:  user!.id,
          is_active:    true,
        });

      if (insertErr) throw insertErr;

      refresh();
      toast.success('Signature saved — it will appear on all reports automatically');
    } catch (err) {
      toast.error(`Upload failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setUploading(false);
    }
  };

  // ── Delete ────────────────────────────────────────────────────
  const handleDelete = async () => {
    if (!signature) return;
    setDeleting(true);
    try {
      // Remove from storage
      await supabase.storage
        .from('signatures')
        .remove([signature.storage_path]);

      // Remove from table
      await supabase
        .from('technician_signatures')
        .delete()
        .eq('id', signature.id);

      refresh();
      toast.success('Signature removed successfully');
    } catch (err) {
      toast.error(`Delete failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <>
      <Card className="border border-border">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <PenLine className="w-4 h-4 text-primary" />
            Technician Signature
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Permanently stored — auto-loaded on all lab reports. Supports PNG, JPG, JPEG (max 2 MB).
          </p>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* ── Preview area ─────────────────────────────────── */}
          {loading ? (
            <Skeleton className="h-28 w-full bg-muted rounded-xl" />
          ) : signature ? (
            <div className="relative rounded-xl border-2 border-primary/20 bg-muted/30 p-4 flex flex-col items-center gap-3">
              {/* Active badge */}
              <Badge className="absolute top-3 right-3 gap-1 bg-[hsl(var(--success))]/15 text-[hsl(var(--success))] border-[hsl(var(--success))]/30 text-[11px]">
                <CheckCircle2 className="w-3 h-3" />
                Active
              </Badge>

              {/* Signature image — white bg so ink is visible in any theme */}
              <div className="bg-white rounded-lg px-6 py-3 border border-border w-full flex justify-center">
                <img
                  src={signature.public_url}
                  alt="Technician Signature"
                  className="max-h-20 max-w-[280px] object-contain"
                  onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                />
              </div>

              {/* Metadata */}
              <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <HardDrive className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate font-mono">{signature.file_name}</span>
                </div>
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <HardDrive className="w-3.5 h-3.5 shrink-0 opacity-0" />
                  <span>{formatBytes(signature.file_size)}</span>
                </div>
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                  <span>{new Date(signature.uploaded_at).toLocaleDateString('en-GB', {
                    day: '2-digit', month: 'short', year: 'numeric',
                  })}</span>
                </div>
              </div>
            </div>
          ) : (
            /* Empty state */
            <div className="rounded-xl border-2 border-dashed border-border bg-muted/20 py-8 flex flex-col items-center gap-2 text-center">
              <ImageOff className="w-8 h-8 text-muted-foreground/40" />
              <p className="text-sm font-medium text-muted-foreground">No signature uploaded</p>
              <p className="text-xs text-muted-foreground/70">
                Reports will show an empty space above the technician name.
              </p>
            </div>
          )}

          {/* ── Admin actions ─────────────────────────────────── */}
          {isAdmin && (
            <div className="flex flex-col sm:flex-row gap-2">
              {/* Hidden file input */}
              <input
                ref={fileRef}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                className="hidden"
                onChange={handleFileChange}
              />

              <Button
                className="flex-1 gap-2"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
              >
                {uploading
                  ? <RefreshCw className="w-4 h-4 animate-spin" />
                  : <Upload className="w-4 h-4" />
                }
                {uploading
                  ? 'Uploading…'
                  : signature ? 'Replace Signature' : 'Upload Signature'
                }
              </Button>

              {signature && (
                <Button
                  variant="outline"
                  className="gap-2 text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30"
                  onClick={() => setConfirmDelete(true)}
                  disabled={deleting}
                >
                  {deleting
                    ? <RefreshCw className="w-4 h-4 animate-spin" />
                    : <Trash2 className="w-4 h-4" />
                  }
                  {deleting ? 'Removing…' : 'Remove'}
                </Button>
              )}
            </div>
          )}

          {!isAdmin && (
            <p className="text-xs text-muted-foreground text-center py-1">
              Only Administrators can upload or change the signature.
            </p>
          )}
        </CardContent>
      </Card>

      {/* ── Delete confirmation ───────────────────────────────── */}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Signature?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the stored signature image. Reports will show
              "No signature uploaded" until a new one is uploaded. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Remove Signature
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
