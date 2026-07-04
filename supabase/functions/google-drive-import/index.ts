import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const DRIVE_FILES_URL  = 'https://www.googleapis.com/drive/v3/files';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FOLDER_NAME      = 'ILAKIZA HEALTH LAB BACKUPS';

const BACKUP_PASSPHRASE = 'ILAKIZA-HEALTH-LAB-SECURE-BACKUP-KEY-v1';
const ILZ_MAGIC         = new Uint8Array([0x49, 0x4c, 0x4b, 0x5a]);

// ── Crypto helpers ────────────────────────────────────────────────
async function deriveKey(salt: Uint8Array): Promise<CryptoKey> {
  const raw = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(BACKUP_PASSPHRASE), { name: 'PBKDF2' }, false, ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt.buffer as ArrayBuffer, iterations: 100_000, hash: 'SHA-256' },
    raw, { name: 'AES-GCM', length: 256 }, false, ['decrypt'],
  );
}

async function decryptBytes(data: Uint8Array): Promise<Uint8Array> {
  for (let i = 0; i < 4; i++) {
    if (data[i] !== ILZ_MAGIC[i]) throw new Error('Invalid .ilz file — magic header mismatch');
  }
  const salt   = data.slice(4,  20);
  const iv     = data.slice(20, 32);
  const cipher = data.slice(32);
  const key    = await deriveKey(salt);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv.buffer as ArrayBuffer }, key, cipher.buffer as ArrayBuffer));
}

// ── Token refresh helper ──────────────────────────────────────────
async function getValidAccessToken(supabase: ReturnType<typeof createClient>, userId: string): Promise<string> {
  const { data: row } = await supabase.from('google_drive_tokens').select('*').eq('user_id', userId).maybeSingle();
  if (!row) throw new Error('Google Drive not connected');

  const expired = new Date(row.expires_at).getTime() < Date.now() + 60_000;
  if (!expired) return row.access_token;

  const clientId     = Deno.env.get('GOOGLE_OAUTH_CLIENT_ID')!;
  const clientSecret = Deno.env.get('GOOGLE_OAUTH_CLIENT_SECRET')!;
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: row.refresh_token, client_id: clientId, client_secret: clientSecret }),
  });
  if (!res.ok) throw new Error('Failed to refresh Google access token');
  const tokens = await res.json();
  const expiresAt = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString();
  await supabase.from('google_drive_tokens').update({ access_token: tokens.access_token, expires_at: expiresAt, updated_at: new Date().toISOString() }).eq('user_id', userId);
  return tokens.access_token;
}

async function getFolderId(accessToken: string, supabase: ReturnType<typeof createClient>, userId: string): Promise<string | null> {
  const { data: row } = await supabase.from('google_drive_tokens').select('folder_id').eq('user_id', userId).maybeSingle();
  if (row?.folder_id) return row.folder_id;

  const searchRes = await fetch(
    `${DRIVE_FILES_URL}?q=${encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const data = await searchRes.json();
  return data.files?.[0]?.id ?? null;
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Unauthorized');
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) throw new Error('Unauthorized');
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (profile?.role !== 'admin') throw new Error('Admin access required');

    const body   = await req.json();
    const action = body.action as string;

    const accessToken = await getValidAccessToken(supabase, user.id);
    const folderId    = await getFolderId(accessToken, supabase, user.id);

    // ── action: list_files ─────────────────────────────────────────
    if (action === 'list_files') {
      if (!folderId) return new Response(JSON.stringify({ success: true, files: [] }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

      const listRes = await fetch(
        `${DRIVE_FILES_URL}?q=${encodeURIComponent(`'${folderId}' in parents and trashed=false and name contains 'ILAKIZA_BACKUP'`)}&orderBy=createdTime desc&fields=files(id,name,size,createdTime,modifiedTime)&pageSize=50`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!listRes.ok) throw new Error(`Failed to list Drive files: ${await listRes.text()}`);
      const listData = await listRes.json();
      return new Response(JSON.stringify({ success: true, files: listData.files ?? [] }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── action: download_and_restore ──────────────────────────────
    if (action === 'download_and_restore') {
      const { fileId, fileName } = body;
      if (!fileId) throw new Error('Missing fileId');

      // Step 1 — Verify file is accessible
      const metaRes = await fetch(`${DRIVE_FILES_URL}/${fileId}?fields=id,name,size`, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!metaRes.ok) throw new Error('File not accessible on Google Drive');

      // Step 2 — Download file bytes
      const dlRes = await fetch(`${DRIVE_FILES_URL}/${fileId}?alt=media`, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!dlRes.ok) throw new Error(`Download failed: ${await dlRes.text()}`);
      const fileBytes = new Uint8Array(await dlRes.arrayBuffer());

      // Step 3 — Verify integrity (magic header + decrypt attempt)
      if (fileBytes.length < 32) throw new Error('File too small — not a valid .ilz backup');
      const decrypted = await decryptBytes(fileBytes);
      const parsed    = JSON.parse(new TextDecoder().decode(decrypted));
      if (!parsed.tables) throw new Error('Invalid backup structure — missing tables');

      const tables = parsed.tables as Record<string, unknown>;

      // Step 4 — Restore patients (upsert), expenses and payments (insert)
      const restoreResults: { table: string; inserted: number; errors: string[] }[] = [];

      if (Array.isArray(tables.patients)) {
        const mapped = (tables.patients as Record<string,unknown>[]).map(r => ({
          patient_id: r.patient_id ?? `IMP-${Date.now()}`,
          full_name:  r.full_name ?? 'Unknown',
          gender:     r.gender    ?? null,
          age_value:  r.age_value != null ? Number(r.age_value) : null,
          age_unit:   r.age_unit  ?? 'Years',
          phone:      r.phone     ?? null,
          address:    r.address   ?? null,
        }));
        const { error } = await supabase.from('patients').upsert(mapped, { onConflict: 'patient_id', ignoreDuplicates: true });
        restoreResults.push({ table: 'Patients', inserted: error ? 0 : mapped.length, errors: error ? [error.message] : [] });
      }

      if (Array.isArray(tables.expenses)) {
        const mapped = (tables.expenses as Record<string,unknown>[]).map(r => ({
          category: r.category ?? 'Other', description: r.description ?? '',
          amount: Number(r.amount ?? 0), expense_date: r.expense_date ?? new Date().toISOString().slice(0,10),
          notes: r.notes ?? null,
        }));
        const { error } = await supabase.from('expenses').insert(mapped);
        restoreResults.push({ table: 'Expenses', inserted: error ? 0 : mapped.length, errors: error ? [error.message] : [] });
      }

      const payRows = tables.other_payments ?? tables.payments;
      if (Array.isArray(payRows)) {
        const mapped = (payRows as Record<string,unknown>[]).map(r => ({
          payer_name: r.payer_name ?? 'Unknown', service_type: r.service_type ?? 'General',
          amount: Number(r.amount ?? 0), payment_date: r.payment_date ?? new Date().toISOString().slice(0,10),
          notes: r.notes ?? null,
        }));
        const { error } = await supabase.from('other_payments').insert(mapped);
        restoreResults.push({ table: 'Payments', inserted: error ? 0 : mapped.length, errors: error ? [error.message] : [] });
      }

      const totalRestored = restoreResults.reduce((s, r) => s + r.inserted, 0);

      // Log restore activity
      await supabase.from('backup_history').insert({
        triggered_by: 'manual',
        destination:  'gdrive',
        file_name:    fileName ?? 'drive_restore.ilz',
        file_size:    fileBytes.byteLength,
        tables_count: Object.keys(tables).length,
        row_count:    totalRestored,
        status:       'success',
        encrypted:    true,
        metadata:     { action: 'restore', drive_file_id: fileId },
      });

      return new Response(JSON.stringify({ success: true, restoreResults, totalRestored, exportedAt: parsed.exported_at }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── action: delete_file ────────────────────────────────────────
    if (action === 'delete_file') {
      const { fileId } = body;
      if (!fileId) throw new Error('Missing fileId');
      const delRes = await fetch(`${DRIVE_FILES_URL}/${fileId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } });
      if (!delRes.ok && delRes.status !== 404) throw new Error('Failed to delete file from Drive');
      return new Response(JSON.stringify({ success: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    throw new Error(`Unknown action: ${action}`);

  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('google-drive-import error:', msg);
    return new Response(JSON.stringify({ success: false, error: msg }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
