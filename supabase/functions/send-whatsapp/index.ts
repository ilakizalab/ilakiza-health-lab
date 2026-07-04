/**
 * send-whatsapp — WhatsApp notification via Beem Africa WhatsApp gateway
 * POST { patient_id, order_id?, phone, message, sent_by, pdf_url? }
 *
 * When pdf_url is supplied the message is sent as a document (media) message.
 * Beem Africa WhatsApp API: https://apisms.beem.africa
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const BEEM_WA_BASE = 'https://apisms.beem.africa/v1/whatsapp/send-message';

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
    const { patient_id, order_id, phone, message, sent_by, pdf_url } = body;

    if (!patient_id || !phone || !message) {
      return new Response(
        JSON.stringify({ error: 'patient_id, phone, and message are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const normalizedPhone = phone.replace(/^\+/, '').replace(/\s+/g, '');
    const hasAttachment   = !!pdf_url;

    // Load credentials from DB, fall back to env secrets
    const { data: settings } = await supabase
      .from('notification_settings')
      .select('beem_api_key, beem_secret_key, wa_token, wa_phone_number_id')
      .maybeSingle();

    const apiKey    = settings?.beem_api_key    || Deno.env.get('BEEM_API_KEY')    || '';
    const secretKey = settings?.beem_secret_key || Deno.env.get('BEEM_SECRET_KEY') || '';

    // Insert notification row as 'pending'
    const { data: notifRow, error: insertErr } = await supabase
      .from('patient_notifications')
      .insert({
        patient_id,
        order_id:        order_id ?? null,
        type:            'whatsapp',
        phone:           normalizedPhone,
        message,
        has_attachment:  hasAttachment,
        delivery_status: 'pending',
        sent_by:         sent_by ?? null,
      })
      .select('id')
      .single();

    if (insertErr) throw insertErr;
    const notifId = notifRow?.id;

    // Build Beem WhatsApp payload
    // Text-only vs document (with PDF)
    let waPayload: Record<string, unknown>;
    if (hasAttachment && pdf_url) {
      waPayload = {
        dest_addr: normalizedPhone,
        message_type: 'document',
        document: {
          link:     pdf_url,
          filename: 'lab-results.pdf',
          caption:  message,
        },
      };
    } else {
      waPayload = {
        dest_addr:    normalizedPhone,
        message_type: 'text',
        text:         { body: message },
      };
    }

    const credentials = btoa(`${apiKey}:${secretKey}`);
    const waRes = await fetch(BEEM_WA_BASE, {
      method: 'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Basic ${credentials}`,
      },
      body: JSON.stringify(waPayload),
    });

    const waBody  = await waRes.json().catch(() => ({}));
    const success = waRes.ok && (waBody.successful === true || waBody.code === 100 || waRes.status < 300);

    await supabase
      .from('patient_notifications')
      .update({
        delivery_status: success ? 'sent' : 'failed',
        error_message:   success ? null : JSON.stringify(waBody),
      })
      .eq('id', notifId);

    return new Response(
      JSON.stringify({
        success,
        notification_id: notifId,
        beem_response:   waBody,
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
