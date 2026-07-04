
-- Sync activity log: records every offline→online sync event
CREATE TABLE IF NOT EXISTS offline_sync_logs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  synced_at     timestamptz NOT NULL DEFAULT now(),
  user_id       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  username      text,
  table_name    text NOT NULL,
  operation     text NOT NULL CHECK (operation IN ('insert','update','delete')),
  row_id        text NOT NULL,
  status        text NOT NULL CHECK (status IN ('success','failed','dropped')),
  error_message text,
  payload_size  int,                   -- byte estimate of the payload
  retries       int NOT NULL DEFAULT 0,
  device_info   text                   -- user-agent snippet
);

-- Index for admin queries
CREATE INDEX IF NOT EXISTS idx_sync_logs_synced_at   ON offline_sync_logs (synced_at DESC);
CREATE INDEX IF NOT EXISTS idx_sync_logs_user_id      ON offline_sync_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_sync_logs_table_name   ON offline_sync_logs (table_name);
CREATE INDEX IF NOT EXISTS idx_sync_logs_status       ON offline_sync_logs (status);

-- RLS
ALTER TABLE offline_sync_logs ENABLE ROW LEVEL SECURITY;

-- Only admins can read all logs
CREATE POLICY "Admins can read sync logs"
  ON offline_sync_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

-- Any authenticated user can insert their own log entries
CREATE POLICY "Authenticated users can insert sync logs"
  ON offline_sync_logs FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

-- No updates or deletes (immutable audit log)
