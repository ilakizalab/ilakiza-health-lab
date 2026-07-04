/**
 * send-sms — Beem Africa SMS gateway Edge Function
 * POST { patient_id, order_id?, phone, message, sent_by }
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const BEEM_BASE = 'https://apisms.beem.africa/v1/send';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const body = await req.json();
    const { patient_id, order_id, phone, message, sent_by } = body;

    if (!patient_id || !phone || !message) {
      return new Response(
        JSON.stringify({ error: 'patient_id, phone, and message are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Normalize phone — Beem Africa expects country code, no leading +
    const normalizedPhone = phone.replace(/^\+/, '').replace(/\s+/g, '');

    // Load credentials from DB (admin-persisted), fall back to env secrets
    const { data: settings } = await supabase
      .from('notification_settings')
      .select('beem_api_key, beem_secret_key, beem_sender_id')
      .maybeSingle();

    const apiKey    = settings?.beem_api_key    || Deno.env.get('BEEM_API_KEY')    || '';
    const secretKey = settings?.beem_secret_key || Deno.env.get('BEEM_SECRET_KEY') || '';
    const senderId  = settings?.beem_sender_id  || Deno.env.get('BEEM_SENDER_ID')  || 'ILAKIZA';

    // Insert notification row as 'pending' first
    const { data: notifRow, error: insertErr } = await supabase
      .from('patient_notifications')
      .insert({
        patient_id,
        order_id:       order_id ?? null,
        type:           'sms',
        phone:          normalizedPhone,
        message,
        has_attachment: false,
        delivery_status: 'pending',
        sent_by:        sent_by ?? null,
      })
      .select('id')
      .single();

    if (insertErr) throw insertErr;
    const notifId = notifRow?.id;

    // Send via Beem Africa REST API
    const beemPayload = {
      source_addr:  senderId,
      encoding:     0,
      message,
      recipients: [{ recipient_id: 1, dest_addr: normalizedPhone }],
    };

    const credentials = btoa(`${apiKey}:${secretKey}`);
    const beemRes = await fetch(BEEM_BASE, {
      method: 'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Basic ${credentials}`,
      },
      body: JSON.stringify(beemPayload),
    });

    const beemBody = await beemRes.json().catch(() => ({}));
    const success  = beemRes.ok && (beemBody.successful === true || beemBody.code === 100);

    // Update delivery status
    await supabase
      .from('patient_notifications')
      .update({
        delivery_status: success ? 'sent' : 'failed',
        error_message:   success ? null : JSON.stringify(beemBody),
      })
      .eq('id', notifId);

    return new Response(
      JSON.stringify({
        success,
        notification_id: notifId,
        beem_response:   beemBody,
      }),
      {
        status: success ? 200 : 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(
      JSON.stringify({ error: msg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
