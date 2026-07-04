import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const DRIVE_UPLOAD_URL  = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
const DRIVE_FILES_URL   = 'https://www.googleapis.com/drive/v3/files';
const GOOGLE_TOKEN_URL  = 'https://oauth2.googleapis.com/token';
const FOLDER_NAME       = 'ILAKIZA HEALTH LAB BACKUPS';
const MAX_DRIVE_BACKUPS = 30;

const BACKUP_PASSPHRASE = 'ILAKIZA-HEALTH-LAB-SECURE-BACKUP-KEY-v1';
const ILZ_MAGIC         = new Uint8Array([0x49, 0x4c, 0x4b, 0x5a]);

const ALL_TABLES = ['patients','test_orders','test_types','bills','bill_items','other_payments','expenses','profiles'];

// ── Crypto helpers ────────────────────────────────────────────────
async function deriveKey(salt: Uint8Array): Promise<CryptoKey> {
  const raw = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(BACKUP_PASSPHRASE), { name: 'PBKDF2' }, false, ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt.buffer as ArrayBuffer, iterations: 100_000, hash: 'SHA-256' },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt'],
  );
}

async function encryptBytes(plain: Uint8Array): Promise<Uint8Array> {
  const salt   = crypto.getRandomValues(new Uint8Array(16));
  const iv     = crypto.getRandomValues(new Uint8Array(12));
  const key    = await deriveKey(salt);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv.buffer as ArrayBuffer }, key, plain.buffer as ArrayBuffer));
  const out    = new Uint8Array(4 + 16 + 12 + cipher.byteLength);
  out.set(ILZ_MAGIC, 0); out.set(salt, 4); out.set(iv, 20); out.set(cipher, 32);
  return out;
}

// ── Google token helpers ──────────────────────────────────────────
async function getValidAccessToken(supabase: ReturnType<typeof createClient>, userId: string): Promise<string> {
  const { data: row } = await supabase.from('google_drive_tokens').select('*').eq('user_id', userId).maybeSingle();
  if (!row) throw new Error('Google Drive not connected. Please connect your Google account first.');

  const expired = new Date(row.expires_at).getTime() < Date.now() + 60_000;
  if (!expired) return row.access_token;

  // Refresh token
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

async function ensureFolder(accessToken: string, supabase: ReturnType<typeof createClient>, userId: string): Promise<string> {
  const { data: row } = await supabase.from('google_drive_tokens').select('folder_id').eq('user_id', userId).maybeSingle();
  if (row?.folder_id) return row.folder_id;

  // Search for existing folder
  const searchRes = await fetch(
    `${DRIVE_FILES_URL}?q=${encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const searchData = await searchRes.json();
  if (searchData.files?.length > 0) {
    const folderId = searchData.files[0].id;
    await supabase.from('google_drive_tokens').update({ folder_id: folderId }).eq('user_id', userId);
    return folderId;
  }

  // Create folder
  const createRes = await fetch(DRIVE_FILES_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  });
  if (!createRes.ok) throw new Error(`Failed to create Drive folder: ${await createRes.text()}`);
  const folder = await createRes.json();
  await supabase.from('google_drive_tokens').update({ folder_id: folder.id }).eq('user_id', userId);
  return folder.id;
}

async function pruneOldBackups(accessToken: string, folderId: string) {
  const listRes = await fetch(
    `${DRIVE_FILES_URL}?q=${encodeURIComponent(`'${folderId}' in parents and trashed=false and name contains 'ILAKIZA_BACKUP'`)}&orderBy=createdTime&fields=files(id,name,createdTime)&pageSize=100`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const listData = await listRes.json();
  const files: { id: string; name: string; createdTime: string }[] = listData.files ?? [];
  if (files.length <= MAX_DRIVE_BACKUPS) return;

  const toDelete = files.slice(0, files.length - MAX_DRIVE_BACKUPS);
  for (const f of toDelete) {
    await fetch(`${DRIVE_FILES_URL}/${f.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }
  console.log(`Pruned ${toDelete.length} old Drive backup(s)`);
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // Determine user from auth header or cron trigger
    let userId: string | null = null;
    let triggeredBy = 'manual';

    const authHeader = req.headers.get('Authorization');
    if (authHeader) {
      const token = authHeader.replace('Bearer ', '');
      const { data: { user }, error } = await supabase.auth.getUser(token);
      if (error || !user) throw new Error('Unauthorized');
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
      if (profile?.role !== 'admin') throw new Error('Admin access required');
      userId = user.id;
    }

    const body: Record<string, unknown> = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    triggeredBy = (body.triggeredBy as string) ?? 'manual';
    if (req.headers.get('x-cron-trigger') === '1') triggeredBy = 'scheduled';

    // For cron: find any admin with a connected token
    if (!userId) {
      const { data: tokens } = await supabase.from('google_drive_tokens').select('user_id').limit(1);
      if (!tokens?.length) throw new Error('No Google Drive connection found for any admin');
      userId = tokens[0].user_id;
    }

    // Build backup payload from all tables
    const results = await Promise.all(ALL_TABLES.map(t => supabase.from(t).select('*').order('id', { ascending: false })));
    const payload: Record<string, unknown[]> = {};
    let totalRows = 0;
    ALL_TABLES.forEach((t, i) => {
      const rows = Array.isArray(results[i].data) ? results[i].data! : [];
      payload[t] = rows;
      totalRows += rows.length;
    });

    const wrapper = {
      app: 'ILAKIZA HEALTH DIAGNOSTIC LABORATORY',
      version: '2.0',
      exported_at: new Date().toISOString(),
      tables: payload,
    };

    const plainBytes = new TextEncoder().encode(JSON.stringify(wrapper));
    const encBytes   = await encryptBytes(plainBytes);

    // Build filename: ILAKIZA_BACKUP_YYYY-MM-DD_HH-MM.ilz
    const now     = new Date();
    const pad2    = (n: number) => String(n).padStart(2, '0');
    const datePart = `${now.getUTCFullYear()}-${pad2(now.getUTCMonth()+1)}-${pad2(now.getUTCDate())}`;
    const timePart = `${pad2(now.getUTCHours())}-${pad2(now.getUTCMinutes())}`;
    const fileName = `ILAKIZA_BACKUP_${datePart}_${timePart}.ilz`;

    // Upload to Google Drive (multipart)
    const accessToken = await getValidAccessToken(supabase, userId);
    const folderId    = await ensureFolder(accessToken, supabase, userId);

    const boundary = `----ILAKIZABoundary${Date.now()}`;
    const metadata = JSON.stringify({ name: fileName, parents: [folderId] });
    const metaPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`;
    const dataPart = `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`;
    const endPart  = `\r\n--${boundary}--`;

    const metaBytes = new TextEncoder().encode(metaPart);
    const dataHdr   = new TextEncoder().encode(dataPart);
    const endBytes  = new TextEncoder().encode(endPart);
    const body2     = new Uint8Array(metaBytes.length + dataHdr.length + encBytes.length + endBytes.length);
    body2.set(metaBytes, 0);
    body2.set(dataHdr, metaBytes.length);
    body2.set(encBytes, metaBytes.length + dataHdr.length);
    body2.set(endBytes, metaBytes.length + dataHdr.length + encBytes.length);

    const uploadRes = await fetch(DRIVE_UPLOAD_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: body2,
    });
    if (!uploadRes.ok) throw new Error(`Drive upload failed: ${await uploadRes.text()}`);
    const uploadedFile = await uploadRes.json();

    // Prune old backups
    await pruneOldBackups(accessToken, folderId);

    // Log to backup_history
    await supabase.from('backup_history').insert({
      triggered_by: triggeredBy,
      destination:  'gdrive',
      file_name:    fileName,
      file_size:    encBytes.byteLength,
      tables_count: ALL_TABLES.length,
      row_count:    totalRows,
      status:       'success',
      encrypted:    true,
      metadata:     { drive_file_id: uploadedFile.id, folder_id: folderId },
    });

    return new Response(JSON.stringify({ success: true, fileName, fileId: uploadedFile.id, rowCount: totalRows, fileSize: encBytes.byteLength }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('google-drive-backup error:', msg);
    try {
      const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      await supabase.from('backup_history').insert({ triggered_by: 'manual', destination: 'gdrive', file_name: `failed_${Date.now()}.ilz`, status: 'failed', encrypted: true, error_msg: msg });
    } catch { /* swallow */ }
    return new Response(JSON.stringify({ success: false, error: msg }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
