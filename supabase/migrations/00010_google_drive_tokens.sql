
-- Google Drive OAuth tokens per admin user
CREATE TABLE google_drive_tokens (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  access_token   text NOT NULL,
  refresh_token  text NOT NULL,
  expires_at     timestamptz NOT NULL,
  folder_id      text,          -- cached Drive folder ID for "ILAKIZA HEALTH LAB BACKUPS"
  email          text,          -- connected Google account email
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);

ALTER TABLE google_drive_tokens ENABLE ROW LEVEL SECURITY;

-- Admins can only read/write their own token row
CREATE POLICY "admin_own_gdrive_token" ON google_drive_tokens
  FOR ALL TO authenticated
  USING (
    user_id = auth.uid() AND
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    user_id = auth.uid() AND
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- Service role has full access (used by Edge Functions)
CREATE POLICY "service_role_gdrive_tokens" ON google_drive_tokens
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
