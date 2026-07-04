/**
 * notificationService.ts
 * Helper functions for sending SMS and WhatsApp via Supabase Edge Functions.
 * Templates are loaded from the notification_templates table (admin-managed).
 * Falls back to hardcoded defaults if no DB template is found.
 */
import { supabase } from '@/db/supabase';

const SMS_TEMPLATE_DEFAULT =
  'ILAKIZA HEALTH LAB: Your laboratory results are ready. Please contact us or log in to view your report.';

const WA_TEMPLATE_DEFAULT = (name: string) =>
  `Hello ${name}, your laboratory results from Ilakiza Health Laboratory are ready. Attached is your report. Thank you for choosing us.`;

// Keep legacy exports for components that reference them directly
const SMS_TEMPLATE = SMS_TEMPLATE_DEFAULT;
const WA_TEMPLATE  = WA_TEMPLATE_DEFAULT;

// ── Template loader ───────────────────────────────────────────────────────────
const SAMPLE: Record<string, string> = {
  '{PatientName}': '{PatientName}',
  '{TestName}':    '{TestName}',
  '{LabName}':     'Ilakiza Health Laboratory',
  '{Date}':        new Date().toLocaleDateString(),
};

function fillTemplate(body: string, vars: Record<string, string>): string {
  return body.replace(/\{(\w+)\}/g, (match) => vars[match] ?? match);
}

async function loadDefaultTemplate(type: 'sms' | 'whatsapp'): Promise<string | null> {
  try {
    const { data } = await supabase
      .from('notification_templates')
      .select('body')
      .eq('type', type)
      .eq('is_default', true)
      .maybeSingle();
    return data?.body ?? null;
  } catch {
    return null;
  }
}

async function resolveMessage(
  type: 'sms' | 'whatsapp',
  patientName: string,
  testName = '',
  customMessage?: string,
): Promise<string> {
  if (customMessage) return customMessage;
  const dbTemplate = await loadDefaultTemplate(type);
  const template = dbTemplate
    ?? (type === 'sms' ? SMS_TEMPLATE_DEFAULT : WA_TEMPLATE_DEFAULT(patientName));
  return fillTemplate(template, {
    ...SAMPLE,
    '{PatientName}': patientName,
    '{TestName}':    testName,
    '{LabName}':     'Ilakiza Health Laboratory',
    '{Date}':        new Date().toLocaleDateString(),
  });
}

export interface SendSmsOptions {
  patient_id:   string;
  patient_name?: string;
  order_id?:    string;
  phone:        string;
  message?:     string;
  test_name?:   string;
  sent_by?:     string;
}

export interface SendWhatsAppOptions {
  patient_id:   string;
  patient_name: string;
  order_id?:    string;
  phone:        string;
  message?:     string;
  test_name?:   string;
  sent_by?:     string;
  pdf_url?:     string;
}

export interface NotifResult {
  success:         boolean;
  notification_id: string | null;
  error?:          string;
}

export async function sendSms(opts: SendSmsOptions): Promise<NotifResult> {
  const msg = await resolveMessage('sms', opts.patient_name ?? 'Patient', opts.test_name, opts.message);
  const { data, error } = await supabase.functions.invoke<NotifResult>('send-sms', {
    body: {
      patient_id: opts.patient_id,
      order_id:   opts.order_id ?? null,
      phone:      opts.phone,
      message:    msg,
      sent_by:    opts.sent_by ?? null,
    },
  });

  if (error) {
    const errText = await error.context?.text?.().catch(() => error.message);
    return { success: false, notification_id: null, error: errText ?? error.message };
  }
  return data ?? { success: false, notification_id: null, error: 'No response' };
}

export async function sendWhatsApp(opts: SendWhatsAppOptions): Promise<NotifResult> {
  const msg = await resolveMessage('whatsapp', opts.patient_name, opts.test_name, opts.message);
  const { data, error } = await supabase.functions.invoke<NotifResult>('send-whatsapp', {
    body: {
      patient_id: opts.patient_id,
      order_id:   opts.order_id ?? null,
      phone:      opts.phone,
      message:    msg,
      sent_by:    opts.sent_by ?? null,
      pdf_url:    opts.pdf_url ?? null,
    },
  });

  if (error) {
    const errText = await error.context?.text?.().catch(() => error.message);
    return { success: false, notification_id: null, error: errText ?? error.message };
  }
  return data ?? { success: false, notification_id: null, error: 'No response' };
}

export { SMS_TEMPLATE, WA_TEMPLATE };
