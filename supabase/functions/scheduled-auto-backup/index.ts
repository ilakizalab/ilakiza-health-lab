import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

// AES-GCM constants — must match frontend
const BACKUP_PASSPHRASE = 'ILAKIZA-HEALTH-LAB-SECURE-BACKUP-KEY-v1';
const ILZ_MAGIC         = new Uint8Array([0x49, 0x4c, 0x4b, 0x5a]);
const BACKUP_EMAIL      = 'ilakizahealthlaboratory@gmail.com';
const MAX_STORED_BACKUPS = 30;

const ALL_TABLES = [
  'patients', 'test_orders', 'test_types', 'bills',
  'bill_items', 'other_payments', 'expenses', 'profiles',
];

async function deriveKey(salt: Uint8Array): Promise<CryptoKey> {
  const raw = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(BACKUP_PASSPHRASE),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
}

async function encryptBytes(plainBytes: Uint8Array): Promise<Uint8Array> {
  const salt   = crypto.getRandomValues(new Uint8Array(16));
  const iv     = crypto.getRandomValues(new Uint8Array(12));
  const key    = await deriveKey(salt);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes),
  );
  const out = new Uint8Array(4 + 16 + 12 + cipher.byteLength);
  out.set(ILZ_MAGIC, 0);
  out.set(salt,       4);
  out.set(iv,         20);
  out.set(cipher,     32);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let b = '';
  for (let i = 0; i < bytes.byteLength; i++) b += String.fromCharCode(bytes[i]);
  return btoa(b);
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const resendKey   = Deno.env.get('RESEND_API_KEY');
    const supabase    = createClient(supabaseUrl, serviceKey);

    // Determine trigger type (cron vs manual)
    let triggeredBy = 'manual';
    if (req.method === 'POST') {
      try {
        const b = await req.clone().json();
        triggeredBy = b.triggeredBy ?? 'manual';
      } catch { /* no body — cron call */ }
    }
    if (req.headers.get('x-cron-trigger') === '1') triggeredBy = 'scheduled';

    // Fetch all tables
    const results = await Promise.all(
      ALL_TABLES.map(t => supabase.from(t).select('*').order('id', { ascending: false })),
    );

    const payload: Record<string, unknown[]> = {};
    let totalRows = 0;
    ALL_TABLES.forEach((t, i) => {
      const rows = Array.isArray(results[i].data) ? results[i].data! : [];
      payload[t] = rows;
      totalRows += rows.length;
    });

    const wrapper = {
      app:         'ILAKIZA HEALTH DIAGNOSTIC LABORATORY',
      version:     '2.0',
      exported_at: new Date().toISOString(),
      tables:      payload,
    };

    const plainBytes = new TextEncoder().encode(JSON.stringify(wrapper));
    const encBytes   = await encryptBytes(plainBytes);
    const dateStr    = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
    const fileName   = `ILAKIZA_AutoBackup_${dateStr}.ilz`;
    const fileBase64 = toBase64(encBytes);
    const fileSize   = encBytes.byteLength;

    // Upload to Supabase Storage (keep last 30)
    const storagePath = `auto/${fileName}`;
    await supabase.storage.from('backups').upload(storagePath, encBytes, {
      contentType: 'application/octet-stream',
      upsert: false,
    });

    // Prune old backups beyond 30
    const { data: existing } = await supabase.storage
      .from('backups')
      .list('auto', { limit: 100, sortBy: { column: 'created_at', order: 'asc' } });

    if (existing && existing.length > MAX_STORED_BACKUPS) {
      const toDelete = existing.slice(0, existing.length - MAX_STORED_BACKUPS);
      await supabase.storage.from('backups').remove(toDelete.map(f => `auto/${f.name}`));
    }

    // Log to backup_history
    await supabase.from('backup_history').insert({
      triggered_by: triggeredBy,
      destination:  'storage',
      file_name:    fileName,
      file_size:    fileSize,
      storage_path: storagePath,
      tables_count: ALL_TABLES.length,
      row_count:    totalRows,
      status:       'success',
      encrypted:    true,
    });

    // Also email if Resend is configured
    if (resendKey) {
      try {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: 'ILAKIZA HEALTH LAB <onboarding@resend.dev>',
            to:   [BACKUP_EMAIL],
            subject: `[Auto Backup] ${fileName}`,
            html: `<p>Scheduled backup completed at ${new Date().toUTCString()}.</p><p>File: ${fileName} · Records: ${totalRows} · Encrypted: AES-256</p>`,
            attachments: [{ filename: fileName, content: fileBase64 }],
          }),
        });
        await supabase.from('backup_history').insert({
          triggered_by: triggeredBy,
          destination:  'email',
          file_name:    fileName,
          file_size:    fileSize,
          tables_count: ALL_TABLES.length,
          row_count:    totalRows,
          status:       'success',
          encrypted:    true,
          metadata:     { recipient: BACKUP_EMAIL },
        });
      } catch (emailErr) {
        console.warn('Email send failed:', emailErr);
      }
    }

    // Also push to Google Drive if any admin token exists
    try {
      const { data: driveTokens } = await supabase.from('google_drive_tokens').select('user_id').limit(1);
      if (driveTokens?.length) {
        await fetch(`${supabaseUrl}/functions/v1/google-drive-backup`, {
          method: 'POST',
          headers: {
            'Content-Type':  'application/json',
            'Authorization': `Bearer ${serviceKey}`,
            'x-cron-trigger': '1',
          },
          body: JSON.stringify({ triggeredBy }),
        });
        console.log('Google Drive backup triggered successfully');
      }
    } catch (driveErr) {
      console.warn('Google Drive backup failed during scheduled run:', driveErr);
    }

    return new Response(
      JSON.stringify({ success: true, fileName, rowCount: totalRows, fileSize }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );

  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('scheduled-auto-backup error:', msg);

    // Try to log failure
    try {
      const supabase = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      );
      await supabase.from('backup_history').insert({
        triggered_by: 'scheduled',
        destination:  'storage',
        file_name:    `failed_${new Date().toISOString()}.ilz`,
        status:       'failed',
        encrypted:    true,
        error_msg:    msg,
      });
    } catch { /* swallow */ }

    return new Response(
      JSON.stringify({ success: false, error: msg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
