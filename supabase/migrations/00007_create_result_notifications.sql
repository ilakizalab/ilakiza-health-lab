
-- ── result_notifications ──────────────────────────────────────────────────────
-- Stores a notification record each time a technician saves a test result.
-- Reception/Admin can mark it as read; history is preserved in the same table.
CREATE TABLE result_notifications (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  test_order_id      uuid        REFERENCES test_orders(id) ON DELETE CASCADE,
  patient_id         uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  patient_name       text        NOT NULL,
  patient_ref        text        NOT NULL,        -- human-readable patient ID e.g. ILK-0042
  test_name          text        NOT NULL,
  result_value       text        NOT NULL,
  result_notes       text,
  result_unit        text,
  result_ref_range   text,
  entered_by_name    text,                        -- display name of the technician
  is_read            boolean     NOT NULL DEFAULT false,
  read_by            uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  read_at            timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- Index for fast unread count lookups
CREATE INDEX result_notifications_is_read_idx ON result_notifications (is_read, created_at DESC);
CREATE INDEX result_notifications_patient_idx ON result_notifications (patient_id);

-- Enable Realtime so the badge updates instantly
ALTER PUBLICATION supabase_realtime ADD TABLE result_notifications;

-- ── RLS ───────────────────────────────────────────────────────────────────────
ALTER TABLE result_notifications ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read notifications
CREATE POLICY "rn_select_all" ON result_notifications
  FOR SELECT TO authenticated
  USING (true);

-- Any authenticated user (technician) can insert a notification
CREATE POLICY "rn_insert_auth" ON result_notifications
  FOR INSERT TO authenticated
  WITH CHECK (true);

-- Any authenticated user can update (mark as read)
CREATE POLICY "rn_update_auth" ON result_notifications
  FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (true);

-- Only admins can delete notifications
CREATE POLICY "rn_delete_admin" ON result_notifications
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  );
