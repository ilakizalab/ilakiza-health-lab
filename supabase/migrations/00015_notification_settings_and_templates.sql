
-- ── notification_settings (singleton row, admin-editable API credentials) ──
CREATE TABLE notification_settings (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  beem_api_key           text,
  beem_secret_key        text,
  beem_sender_id         text DEFAULT 'ILAKIZA',
  wa_token               text,
  wa_phone_number_id     text,
  low_balance_threshold  numeric DEFAULT 100,
  updated_at             timestamptz DEFAULT now(),
  updated_by             uuid REFERENCES auth.users(id)
);

ALTER TABLE notification_settings ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION can_manage_notification_settings()
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  )
$$;

CREATE POLICY "admins_manage_notification_settings"
  ON notification_settings FOR ALL TO authenticated
  USING (can_manage_notification_settings())
  WITH CHECK (can_manage_notification_settings());

-- Insert default singleton row
INSERT INTO notification_settings (beem_sender_id, low_balance_threshold)
VALUES ('ILAKIZA', 100);


-- ── notification_templates ──────────────────────────────────────────────────
CREATE TABLE notification_templates (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type        text NOT NULL CHECK (type IN ('sms', 'whatsapp')),
  name        text NOT NULL,
  body        text NOT NULL,
  is_default  boolean NOT NULL DEFAULT false,
  created_by  uuid REFERENCES auth.users(id),
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

-- Only one default per channel allowed
CREATE UNIQUE INDEX notification_templates_default_unique
  ON notification_templates (type)
  WHERE is_default = true;

ALTER TABLE notification_templates ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION can_manage_templates()
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  )
$$;

CREATE FUNCTION can_read_templates()
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'technician')
  )
$$;

CREATE POLICY "authenticated_read_templates"
  ON notification_templates FOR SELECT TO authenticated
  USING (can_read_templates());

CREATE POLICY "admins_write_templates"
  ON notification_templates FOR INSERT TO authenticated
  WITH CHECK (can_manage_templates());

CREATE POLICY "admins_update_templates"
  ON notification_templates FOR UPDATE TO authenticated
  USING (can_manage_templates())
  WITH CHECK (can_manage_templates());

CREATE POLICY "admins_delete_templates"
  ON notification_templates FOR DELETE TO authenticated
  USING (can_manage_templates());

-- Seed default templates
INSERT INTO notification_templates (type, name, body, is_default) VALUES
(
  'sms',
  'Default SMS Result Notification',
  'ILAKIZA HEALTH LAB: Dear {PatientName}, your laboratory results are ready. Please contact us or visit the lab to collect your report. Date: {Date}.',
  true
),
(
  'whatsapp',
  'Default WhatsApp Result Notification',
  'Hello {PatientName}, your laboratory results from *Ilakiza Health Laboratory* are ready. {TestName} results are now available. Please find your report attached. Thank you for choosing us. Date: {Date}.',
  true
);
