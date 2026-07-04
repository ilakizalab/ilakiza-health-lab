import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const BACKUP_EMAIL = 'ilakizahealthlaboratory@gmail.com';
const FROM_EMAIL   = 'onboarding@resend.dev';
const FROM_NAME    = 'ILAKIZA HEALTH LAB';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const resendKey = Deno.env.get('RESEND_API_KEY');

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const contentType = req.headers.get('content-type') ?? '';
    const body        = contentType.includes('application/json') ? await req.json().catch(() => ({})) : {};
    const action      = body.action as string | undefined;

    // ── check_config — no auth required ──────────────────────────
    if (action === 'check_config') {
      return new Response(
        JSON.stringify({ configured: !!resendKey, recipient: BACKUP_EMAIL }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    if (!resendKey) throw new Error('RESEND_API_KEY not configured — add it in your project secrets');

    // ── Verify caller is admin ────────────────────────────────────
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Unauthorized');
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) throw new Error('Unauthorized');
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (profile?.role !== 'admin') throw new Error('Admin access required');

    // ── send_test — plain test email (no attachment) ──────────────
    if (action === 'send_test') {
      const testRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from:    `${FROM_NAME} <${FROM_EMAIL}>`,
          to:      [BACKUP_EMAIL],
          subject: 'ILAKIZA Lab — Email Backup Test',
          html: `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
              <div style="background:#166534;padding:20px;border-radius:8px 8px 0 0;">
                <h2 style="color:white;margin:0;">ILAKIZA HEALTH LAB</h2>
                <p style="color:#BBF7D0;margin:4px 0 0;">Email Backup Configuration Test</p>
              </div>
              <div style="background:#F8FAFC;padding:24px;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 8px 8px;">
                <h3 style="color:#16A34A;margin:0 0 12px;">✅ Email Delivery Confirmed</h3>
                <p style="color:#334155;">Your email backup system is correctly configured. Backups will be delivered here automatically every day at 11:00 PM (UTC) and whenever you trigger a manual backup.</p>
                <table style="width:100%;border-collapse:collapse;margin-top:16px;">
                  <tr><td style="padding:8px 0;color:#64748B;width:140px;">Recipient</td><td style="color:#1E293B;font-weight:600;">${BACKUP_EMAIL}</td></tr>
                  <tr><td style="padding:8px 0;color:#64748B;">Schedule</td><td style="color:#1E293B;">Daily at 11:00 PM UTC</td></tr>
                  <tr><td style="padding:8px 0;color:#64748B;">Attachments</td><td style="color:#1E293B;">.ilz (encrypted) + .xlsx + .pdf</td></tr>
                  <tr><td style="padding:8px 0;color:#64748B;">Encryption</td><td style="color:#1E293B;">AES-256-GCM ✓</td></tr>
                  <tr><td style="padding:8px 0;color:#64748B;">Tested At</td><td style="color:#1E293B;">${new Date().toUTCString()}</td></tr>
                </table>
                <p style="color:#94A3B8;font-size:12px;margin-top:24px;">ILAKIZA HEALTH DIAGNOSTIC LABORATORY · Automated Backup System</p>
              </div>
            </div>
          `,
        }),
      });
      if (!testRes.ok) throw new Error(`Resend error: ${await testRes.text()}`);
      const testData = await testRes.json();
      return new Response(
        JSON.stringify({ success: true, emailId: testData.id, recipient: BACKUP_EMAIL }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── Default: send backup with attachments ─────────────────────
    const {
      fileName, fileBase64,
      excelBase64, excelName,
      pdfBase64,   pdfName,
      rowCount, tablesCount, triggeredBy = 'manual',
    } = body;

    if (!fileName || !fileBase64) throw new Error('Missing fileName or fileBase64');

    const now       = new Date();
    const dateLabel = now.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });
    const sizeBytes = Math.round(fileBase64.length * 0.75);
    const sizeMB    = (sizeBytes / 1_048_576).toFixed(2);

    // Build attachments list
    const attachments: { filename: string; content: string }[] = [
      { filename: fileName, content: fileBase64 },
    ];
    if (excelBase64 && excelName) attachments.push({ filename: excelName, content: excelBase64 });
    if (pdfBase64   && pdfName)   attachments.push({ filename: pdfName,   content: pdfBase64 });

    const attachmentCount = attachments.length;
    const attachmentDesc  = attachments.map(a => `• ${a.filename}`).join('<br/>');

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from:    `${FROM_NAME} <${FROM_EMAIL}>`,
        to:      [BACKUP_EMAIL],
        subject: `ILAKIZA Lab Backup — ${fileName}`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
            <div style="background:#166534;padding:20px;border-radius:8px 8px 0 0;">
              <h2 style="color:white;margin:0;">ILAKIZA HEALTH LAB</h2>
              <p style="color:#BBF7D0;margin:4px 0 0;">Automated Backup — ${attachmentCount} Attachment${attachmentCount > 1 ? 's' : ''}</p>
            </div>
            <div style="background:#F8FAFC;padding:24px;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 8px 8px;">
              <h3 style="color:#1E293B;margin:0 0 16px;">✅ Backup Successfully Generated</h3>
              <table style="width:100%;border-collapse:collapse;">
                <tr style="background:#F1F5F9;"><td style="padding:10px;color:#64748B;width:140px;font-weight:600;">Encrypted Backup</td><td style="padding:10px;color:#1E293B;font-weight:700;">${fileName}</td></tr>
                <tr><td style="padding:10px;color:#64748B;">Generated At</td><td style="padding:10px;color:#1E293B;">${dateLabel} UTC</td></tr>
                <tr style="background:#F1F5F9;"><td style="padding:10px;color:#64748B;">Backup Size</td><td style="padding:10px;color:#1E293B;">${sizeMB} MB</td></tr>
                <tr><td style="padding:10px;color:#64748B;">Tables</td><td style="padding:10px;color:#1E293B;">${tablesCount} tables</td></tr>
                <tr style="background:#F1F5F9;"><td style="padding:10px;color:#64748B;">Total Records</td><td style="padding:10px;color:#1E293B;">${rowCount?.toLocaleString?.() ?? 'N/A'}</td></tr>
                <tr><td style="padding:10px;color:#64748B;">Triggered By</td><td style="padding:10px;color:#1E293B;text-transform:capitalize;">${triggeredBy}</td></tr>
                <tr style="background:#F1F5F9;"><td style="padding:10px;color:#64748B;">Encryption</td><td style="padding:10px;color:#16A34A;font-weight:600;">AES-256-GCM ✓</td></tr>
              </table>
              <div style="background:#F0FDF4;border:1px solid #86EFAC;border-radius:6px;padding:12px;margin-top:16px;">
                <strong style="color:#166534;">📎 ${attachmentCount} Attachment${attachmentCount > 1 ? 's' : ''} Included:</strong><br/>
                <span style="color:#15803D;font-size:13px;line-height:2;">${attachmentDesc}</span>
              </div>
              <div style="background:#FEF3C7;border:1px solid #F59E0B;border-radius:6px;padding:12px;margin-top:12px;">
                <strong style="color:#92400E;">⚠️ Security Notice:</strong>
                <span style="color:#78350F;"> The .ilz file is encrypted. To restore, use the Backup &amp; Restore page in ILAKIZA Health Lab System. The .xlsx and .pdf files are for human-readable viewing only.</span>
              </div>
              <p style="color:#94A3B8;font-size:12px;margin-top:24px;border-top:1px solid #E2E8F0;padding-top:16px;">
                ILAKIZA HEALTH DIAGNOSTIC LABORATORY · Automated Backup System<br/>
                This email was sent to ${BACKUP_EMAIL} as the registered backup recipient.
              </p>
            </div>
          </div>
        `,
        attachments,
      }),
    });

    if (!emailRes.ok) {
      const errText = await emailRes.text();
      throw new Error(`Resend API error: ${errText}`);
    }

    const emailData = await emailRes.json();

    // Log to backup_history
    await supabase.from('backup_history').insert({
      triggered_by: triggeredBy,
      destination:  'email',
      file_name:    fileName,
      file_size:    sizeBytes,
      tables_count: tablesCount,
      row_count:    rowCount,
      status:       'success',
      encrypted:    true,
      metadata:     {
        email_id:          emailData.id,
        recipient:         BACKUP_EMAIL,
        attachments_count: attachmentCount,
        has_excel:         !!excelBase64,
        has_pdf:           !!pdfBase64,
      },
    });

    return new Response(
      JSON.stringify({ success: true, emailId: emailData.id, recipient: BACKUP_EMAIL, attachmentCount }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );

  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('send-backup-email error:', msg);
    return new Response(
      JSON.stringify({ success: false, error: msg }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});


serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const resendKey = Deno.env.get('RESEND_API_KEY');

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // ── action: check_config — no auth required, just check keys ─
    const contentType = req.headers.get('content-type') ?? '';
    const body        = contentType.includes('application/json') ? await req.json().catch(() => ({})) : {};
    const action      = body.action as string | undefined;

    if (action === 'check_config') {
      return new Response(
        JSON.stringify({ configured: !!resendKey, recipient: BACKUP_EMAIL }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    if (!resendKey) throw new Error('RESEND_API_KEY not configured — add it in your project secrets');

    // Verify caller is admin
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Unauthorized');
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) throw new Error('Unauthorized');
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (profile?.role !== 'admin') throw new Error('Admin access required');

    // ── action: send_test — send a plain test email (no attachment) ─
    if (action === 'send_test') {
      const testRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from:    `${FROM_NAME} <${FROM_EMAIL}>`,
          to:      [BACKUP_EMAIL],
          subject: 'ILAKIZA Lab — Email Backup Test',
          html:    `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
              <div style="background:#1E40AF;padding:20px;border-radius:8px 8px 0 0;">
                <h2 style="color:white;margin:0;">ILAKIZA HEALTH LAB</h2>
                <p style="color:#BFDBFE;margin:4px 0 0;">Email Backup Configuration Test</p>
              </div>
              <div style="background:#F8FAFC;padding:24px;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 8px 8px;">
                <h3 style="color:#16A34A;margin:0 0 12px;">✅ Email Delivery Confirmed</h3>
                <p style="color:#334155;">Your email backup system is correctly configured. Encrypted backups will be delivered to this address automatically every day at 11:00 PM (UTC) and whenever you trigger a manual backup.</p>
                <table style="width:100%;border-collapse:collapse;margin-top:16px;">
                  <tr><td style="padding:8px 0;color:#64748B;width:140px;">Recipient</td><td style="color:#1E293B;font-weight:600;">${BACKUP_EMAIL}</td></tr>
                  <tr><td style="padding:8px 0;color:#64748B;">Schedule</td><td style="color:#1E293B;">Daily at 11:00 PM UTC</td></tr>
                  <tr><td style="padding:8px 0;color:#64748B;">Encryption</td><td style="color:#1E293B;">AES-256-GCM ✓</td></tr>
                  <tr><td style="padding:8px 0;color:#64748B;">Tested At</td><td style="color:#1E293B;">${new Date().toUTCString()}</td></tr>
                </table>
                <p style="color:#94A3B8;font-size:12px;margin-top:24px;">ILAKIZA HEALTH DIAGNOSTIC LABORATORY · Automated Backup System</p>
              </div>
            </div>
          `,
        }),
      });
      if (!testRes.ok) throw new Error(`Resend error: ${await testRes.text()}`);
      const testData = await testRes.json();
      return new Response(
        JSON.stringify({ success: true, emailId: testData.id, recipient: BACKUP_EMAIL }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── Default: send backup attachment ────────────────────────────
    const { fileName, fileBase64, rowCount, tablesCount, triggeredBy = 'manual' } = body;
    if (!fileName || !fileBase64) throw new Error('Missing fileName or fileBase64');

    const now       = new Date();
    const dateLabel = now.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });
    const sizeBytes = Math.round(fileBase64.length * 0.75);
    const sizeMB    = (sizeBytes / 1_048_576).toFixed(2);

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from:    `${FROM_NAME} <${FROM_EMAIL}>`,
        to:      [BACKUP_EMAIL],
        subject: `ILAKIZA Lab Backup — ${fileName}`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
            <div style="background:#1E40AF;padding:20px;border-radius:8px 8px 0 0;">
              <h2 style="color:white;margin:0;">ILAKIZA HEALTH LAB</h2>
              <p style="color:#BFDBFE;margin:4px 0 0;">Automated Backup Report</p>
            </div>
            <div style="background:#F8FAFC;padding:24px;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 8px 8px;">
              <h3 style="color:#1E293B;margin:0 0 16px;">✅ Backup Successfully Generated</h3>
              <table style="width:100%;border-collapse:collapse;">
                <tr style="background:#F1F5F9;"><td style="padding:10px;color:#64748B;width:140px;font-weight:600;">File Name</td><td style="padding:10px;color:#1E293B;font-weight:700;">${fileName}</td></tr>
                <tr><td style="padding:10px;color:#64748B;">Generated At</td><td style="padding:10px;color:#1E293B;">${dateLabel} UTC</td></tr>
                <tr style="background:#F1F5F9;"><td style="padding:10px;color:#64748B;">File Size</td><td style="padding:10px;color:#1E293B;">${sizeMB} MB</td></tr>
                <tr><td style="padding:10px;color:#64748B;">Tables</td><td style="padding:10px;color:#1E293B;">${tablesCount} tables</td></tr>
                <tr style="background:#F1F5F9;"><td style="padding:10px;color:#64748B;">Total Records</td><td style="padding:10px;color:#1E293B;">${rowCount?.toLocaleString?.() ?? 'N/A'}</td></tr>
                <tr><td style="padding:10px;color:#64748B;">Triggered By</td><td style="padding:10px;color:#1E293B;text-transform:capitalize;">${triggeredBy}</td></tr>
                <tr style="background:#F1F5F9;"><td style="padding:10px;color:#64748B;">Encryption</td><td style="padding:10px;color:#16A34A;font-weight:600;">AES-256-GCM ✓</td></tr>
              </table>
              <div style="background:#FEF3C7;border:1px solid #F59E0B;border-radius:6px;padding:12px;margin-top:16px;">
                <strong style="color:#92400E;">⚠️ Security Notice:</strong>
                <span style="color:#78350F;"> This .ilz attachment is encrypted. To restore, use the Backup &amp; Restore page in ILAKIZA Health Lab System. Do not share this file.</span>
              </div>
              <p style="color:#94A3B8;font-size:12px;margin-top:24px;border-top:1px solid #E2E8F0;padding-top:16px;">
                ILAKIZA HEALTH DIAGNOSTIC LABORATORY · Automated Backup System<br/>
                This email was sent to ${BACKUP_EMAIL} because it is registered as the backup recipient.
              </p>
            </div>
          </div>
        `,
        attachments: [{ filename: fileName, content: fileBase64 }],
      }),
    });

    if (!emailRes.ok) {
      const errText = await emailRes.text();
      throw new Error(`Resend API error: ${errText}`);
    }

    const emailData = await emailRes.json();

    // Log to backup_history
    await supabase.from('backup_history').insert({
      triggered_by: triggeredBy,
      destination:  'email',
      file_name:    fileName,
      file_size:    sizeBytes,
      tables_count: tablesCount,
      row_count:    rowCount,
      status:       'success',
      encrypted:    true,
      metadata:     { email_id: emailData.id, recipient: BACKUP_EMAIL },
    });

    return new Response(
      JSON.stringify({ success: true, emailId: emailData.id, recipient: BACKUP_EMAIL }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );

  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('send-backup-email error:', msg);
    return new Response(
      JSON.stringify({ success: false, error: msg }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});


serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const resendKey = Deno.env.get('RESEND_API_KEY');
    if (!resendKey) throw new Error('RESEND_API_KEY not configured');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase    = createClient(supabaseUrl, serviceKey);

    // Verify caller is admin
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Unauthorized');
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) throw new Error('Unauthorized');
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (profile?.role !== 'admin') throw new Error('Admin access required');

    const body = await req.json();
    const { fileName, fileBase64, rowCount, tablesCount, triggeredBy = 'manual' } = body;

    if (!fileName || !fileBase64) throw new Error('Missing fileName or fileBase64');

    const now       = new Date();
    const dateLabel = now.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' });
    const sizeMB    = ((fileBase64.length * 0.75) / 1048576).toFixed(2);

    // Send email via Resend
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${FROM_NAME} <${FROM_EMAIL}>`,
        to:   [BACKUP_EMAIL],
        subject: `ILAKIZA Lab Backup — ${fileName}`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
            <div style="background:#1E40AF;padding:20px;border-radius:8px 8px 0 0;">
              <h2 style="color:white;margin:0;">ILAKIZA HEALTH LAB</h2>
              <p style="color:#BFDBFE;margin:4px 0 0;">Automated Backup Report</p>
            </div>
            <div style="background:#F8FAFC;padding:24px;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 8px 8px;">
              <h3 style="color:#1E293B;margin:0 0 16px;">✅ Backup Successfully Generated</h3>
              <table style="width:100%;border-collapse:collapse;">
                <tr><td style="padding:8px 0;color:#64748B;width:140px;">File Name</td><td style="padding:8px 0;color:#1E293B;font-weight:600;">${fileName}</td></tr>
                <tr><td style="padding:8px 0;color:#64748B;">Generated At</td><td style="padding:8px 0;color:#1E293B;">${dateLabel}</td></tr>
                <tr><td style="padding:8px 0;color:#64748B;">File Size</td><td style="padding:8px 0;color:#1E293B;">${sizeMB} MB</td></tr>
                <tr><td style="padding:8px 0;color:#64748B;">Tables</td><td style="padding:8px 0;color:#1E293B;">${tablesCount} tables</td></tr>
                <tr><td style="padding:8px 0;color:#64748B;">Total Records</td><td style="padding:8px 0;color:#1E293B;">${rowCount?.toLocaleString() ?? 'N/A'}</td></tr>
                <tr><td style="padding:8px 0;color:#64748B;">Trigger</td><td style="padding:8px 0;color:#1E293B;">${triggeredBy}</td></tr>
                <tr><td style="padding:8px 0;color:#64748B;">Encryption</td><td style="padding:8px 0;color:#1E293B;">AES-256-GCM ✓</td></tr>
              </table>
              <div style="background:#FEF3C7;border:1px solid #F59E0B;border-radius:6px;padding:12px;margin-top:16px;">
                <strong style="color:#92400E;">Security Notice:</strong>
                <span style="color:#78350F;"> This backup is encrypted with AES-256-GCM. Keep the attachment secure and do not share it.</span>
              </div>
              <p style="color:#94A3B8;font-size:12px;margin-top:24px;">
                ILAKIZA HEALTH DIAGNOSTIC LABORATORY · Automated Backup System
              </p>
            </div>
          </div>
        `,
        attachments: [{
          filename: fileName,
          content:  fileBase64,
        }],
      }),
    });

    if (!emailRes.ok) {
      const errText = await emailRes.text();
      throw new Error(`Resend API error: ${errText}`);
    }

    const emailData = await emailRes.json();

    // Log to backup_history
    await supabase.from('backup_history').insert({
      triggered_by: triggeredBy,
      destination:  'email',
      file_name:    fileName,
      file_size:    Math.round(fileBase64.length * 0.75),
      tables_count: tablesCount,
      row_count:    rowCount,
      status:       'success',
      encrypted:    true,
      metadata:     { email_id: emailData.id, recipient: BACKUP_EMAIL },
    });

    return new Response(
      JSON.stringify({ success: true, emailId: emailData.id, recipient: BACKUP_EMAIL }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );

  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('send-backup-email error:', msg);
    return new Response(
      JSON.stringify({ success: false, error: msg }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
