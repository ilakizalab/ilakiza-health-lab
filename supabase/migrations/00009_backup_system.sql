
-- Backup history table for cloud-stored and emailed backups
CREATE TABLE backup_history (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  triggered_by  text NOT NULL DEFAULT 'manual',   -- 'manual' | 'scheduled' | 'email'
  destination   text NOT NULL DEFAULT 'local',    -- 'local' | 'email' | 'storage' | 'gdrive'
  file_name     text NOT NULL,
  file_size     bigint,
  storage_path  text,                             -- path in supabase storage (if applicable)
  tables_count  int,
  row_count     int,
  status        text NOT NULL DEFAULT 'success',  -- 'success' | 'failed'
  error_msg     text,
  encrypted     boolean NOT NULL DEFAULT true,
  metadata      jsonb
);

ALTER TABLE backup_history ENABLE ROW LEVEL SECURITY;

-- Only admins can read/write backup history
CREATE POLICY "admin_full_backup_history" ON backup_history
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- Index for fast queries
CREATE INDEX backup_history_created_at_idx ON backup_history (created_at DESC);
