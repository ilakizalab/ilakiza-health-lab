import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USER_URL  = 'https://www.googleapis.com/oauth2/v2/userinfo';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const clientId     = Deno.env.get('GOOGLE_OAUTH_CLIENT_ID');
    const clientSecret = Deno.env.get('GOOGLE_OAUTH_CLIENT_SECRET');
    if (!clientId || !clientSecret) throw new Error('Google OAuth credentials not configured');

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // Verify caller is admin
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Unauthorized');
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) throw new Error('Unauthorized');
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (profile?.role !== 'admin') throw new Error('Admin access required');

    const body   = await req.json();
    const action = body.action as string;

    // ── action: exchange_code — swap auth code for tokens ──────────────
    if (action === 'exchange_code') {
      const { code, redirectUri } = body;
      if (!code || !redirectUri) throw new Error('Missing code or redirectUri');

      const res = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id:     clientId,
          client_secret: clientSecret,
          redirect_uri:  redirectUri,
          grant_type:    'authorization_code',
        }),
      });
      if (!res.ok) throw new Error(`Token exchange failed: ${await res.text()}`);
      const tokens = await res.json();
      if (!tokens.refresh_token) throw new Error('No refresh_token returned — ensure prompt=consent was set in OAuth URL');

      // Get Google account email
      const userRes  = await fetch(GOOGLE_USER_URL, { headers: { Authorization: `Bearer ${tokens.access_token}` } });
      const userInfo = userRes.ok ? await userRes.json() : {};

      const expiresAt = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString();

      await supabase.from('google_drive_tokens').upsert({
        user_id:       user.id,
        access_token:  tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at:    expiresAt,
        email:         userInfo.email ?? null,
        updated_at:    new Date().toISOString(),
      }, { onConflict: 'user_id' });

      return new Response(JSON.stringify({ success: true, email: userInfo.email }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── action: get_status — check if connected ─────────────────────────
    if (action === 'get_status') {
      const { data: row } = await supabase
        .from('google_drive_tokens')
        .select('email, expires_at, folder_id')
        .eq('user_id', user.id)
        .maybeSingle();
      return new Response(JSON.stringify({ connected: !!row, email: row?.email, folderId: row?.folder_id }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── action: disconnect — remove tokens ──────────────────────────────
    if (action === 'disconnect') {
      await supabase.from('google_drive_tokens').delete().eq('user_id', user.id);
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unknown action: ${action}`);

  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('google-drive-auth error:', msg);
    return new Response(JSON.stringify({ success: false, error: msg }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
