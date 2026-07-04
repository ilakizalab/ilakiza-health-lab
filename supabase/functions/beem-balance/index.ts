/**
 * beem-balance — fetch Beem Africa SMS credit balance
 * GET /beem-balance
 * Returns: { credits_available, currency, success }
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const BEEM_BALANCE_URL = 'https://apisms.beem.africa/public/v1/vendors/balance';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // Load credentials from notification_settings table (admin-persisted)
    const { data: settings } = await supabase
      .from('notification_settings')
      .select('beem_api_key, beem_secret_key')
      .maybeSingle();

    // Fall back to environment secrets
    const apiKey    = settings?.beem_api_key    || Deno.env.get('BEEM_API_KEY')    || '';
    const secretKey = settings?.beem_secret_key || Deno.env.get('BEEM_SECRET_KEY') || '';

    if (!apiKey || !secretKey) {
      return new Response(
        JSON.stringify({ success: false, error: 'Beem Africa API credentials not configured.' }),
        { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const credentials = btoa(`${apiKey}:${secretKey}`);
    const beemRes = await fetch(BEEM_BALANCE_URL, {
      method: 'GET',
      headers: {
        'Authorization': `Basic ${credentials}`,
        'Content-Type':  'application/json',
      },
    });

    const beemBody = await beemRes.json().catch(() => ({}));

    if (!beemRes.ok) {
      return new Response(
        JSON.stringify({ success: false, error: beemBody?.message ?? 'Beem API error', beem_response: beemBody }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Beem response: { successful: true, data: { credit_balance: number } }
    const credits = beemBody?.data?.credit_balance ?? beemBody?.credit_balance ?? null;

    return new Response(
      JSON.stringify({
        success:           true,
        credits_available: credits,
        currency:          'TZS',
        raw:               beemBody,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(
      JSON.stringify({ success: false, error: msg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
