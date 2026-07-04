
-- Patient Notifications table (uses test_orders as result reference, profiles for role check)
CREATE TABLE patient_notifications (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      uuid NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  order_id        uuid REFERENCES test_orders(id) ON DELETE SET NULL,
  type            text NOT NULL CHECK (type IN ('sms', 'whatsapp')),
  phone           text NOT NULL,
  message         text NOT NULL,
  has_attachment  boolean NOT NULL DEFAULT false,
  delivery_status text NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending','sent','delivered','failed')),
  error_message   text,
  sent_by         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sent_at         timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX patient_notifications_patient_id_idx ON patient_notifications(patient_id);
CREATE INDEX patient_notifications_type_idx       ON patient_notifications(type);
CREATE INDEX patient_notifications_sent_at_idx    ON patient_notifications(sent_at DESC);
CREATE INDEX patient_notifications_status_idx     ON patient_notifications(delivery_status);

ALTER TABLE patient_notifications ENABLE ROW LEVEL SECURITY;

-- Helper: staff access check
CREATE OR REPLACE FUNCTION can_access_notifications()
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role IN ('admin', 'technician')
  );
$$;

CREATE POLICY "staff_select_notifications" ON patient_notifications
  FOR SELECT TO authenticated USING (can_access_notifications());

CREATE POLICY "staff_insert_notifications" ON patient_notifications
  FOR INSERT TO authenticated WITH CHECK (can_access_notifications());

CREATE POLICY "staff_update_notifications" ON patient_notifications
  FOR UPDATE TO authenticated USING (can_access_notifications());

ALTER PUBLICATION supabase_realtime ADD TABLE patient_notifications;
