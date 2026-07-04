-- ── lab_settings table ────────────────────────────────────────────────────────
CREATE TABLE lab_settings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id     uuid REFERENCES branches(id) ON DELETE CASCADE,
  -- Identity
  lab_name      text,
  branch_name   text,
  motto         text,
  -- Contact
  phone1        text,
  phone2        text,
  email         text,
  -- Address
  address       text,
  po_box        text,
  region        text,
  district      text,
  -- Compliance
  license_number      text,
  registration_number text,
  tin_number          text,
  -- Staff
  branch_manager text,
  -- Branding
  logo_url      text,
  -- Timestamps
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- One row per branch (null branch_id = global/main)
  CONSTRAINT lab_settings_branch_unique UNIQUE (branch_id)
);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_lab_settings_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TRIGGER trg_lab_settings_updated_at
  BEFORE UPDATE ON lab_settings
  FOR EACH ROW EXECUTE FUNCTION update_lab_settings_updated_at();

-- ── RLS ───────────────────────────────────────────────────────────────────────
ALTER TABLE lab_settings ENABLE ROW LEVEL SECURITY;

-- Everyone can read (needed for PDF generation, headers, receipts)
CREATE POLICY "lab_settings_select_all"
  ON lab_settings FOR SELECT
  USING (true);

-- Only authenticated admins can write
CREATE POLICY "lab_settings_insert_admin"
  ON lab_settings FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY "lab_settings_update_admin"
  ON lab_settings FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY "lab_settings_delete_admin"
  ON lab_settings FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

-- ── Storage bucket for lab logos ──────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lab-logos',
  'lab-logos',
  true,
  2097152,  -- 2 MB
  ARRAY['image/jpeg','image/png','image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS
CREATE POLICY "lab_logos_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'lab-logos');

CREATE POLICY "lab_logos_insert_admin"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'lab-logos'
    AND EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY "lab_logos_update_admin"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'lab-logos'
    AND EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY "lab_logos_delete_admin"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'lab-logos'
    AND EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );