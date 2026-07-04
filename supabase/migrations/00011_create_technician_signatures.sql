
-- Table: stores one active signature per lab (global, not per-user)
CREATE TABLE technician_signatures (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_path  text NOT NULL,           -- path inside 'signatures' bucket
  public_url    text NOT NULL,           -- cached public URL
  file_name     text NOT NULL,
  file_size     integer NOT NULL,
  mime_type     text NOT NULL,
  uploaded_by   uuid NOT NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  uploaded_at   timestamptz NOT NULL DEFAULT now(),
  is_active     boolean NOT NULL DEFAULT true
);

-- Only one active signature at a time
CREATE UNIQUE INDEX technician_signatures_active_idx
  ON technician_signatures (is_active)
  WHERE is_active = true;

-- RLS
ALTER TABLE technician_signatures ENABLE ROW LEVEL SECURITY;

-- Helper: check if caller is admin
CREATE OR REPLACE FUNCTION can_manage_signature()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- Anyone authenticated can read the active signature
CREATE POLICY "authenticated_read_signatures"
  ON technician_signatures
  FOR SELECT
  TO authenticated
  USING (true);

-- Only admins can insert
CREATE POLICY "admin_insert_signature"
  ON technician_signatures
  FOR INSERT
  TO authenticated
  WITH CHECK (can_manage_signature());

-- Only admins can update (e.g. set is_active = false)
CREATE POLICY "admin_update_signature"
  ON technician_signatures
  FOR UPDATE
  TO authenticated
  USING (can_manage_signature())
  WITH CHECK (can_manage_signature());

-- Only admins can delete
CREATE POLICY "admin_delete_signature"
  ON technician_signatures
  FOR DELETE
  TO authenticated
  USING (can_manage_signature());
