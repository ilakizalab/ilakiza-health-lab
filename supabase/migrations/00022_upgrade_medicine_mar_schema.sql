
-- ── 1. Alter medicine_records: replace dosage columns with MAR fields ────────
ALTER TABLE medicine_records
  DROP COLUMN IF EXISTS dosage_1,
  DROP COLUMN IF EXISTS dosage_2,
  DROP COLUMN IF EXISTS dosage_3,
  DROP COLUMN IF EXISTS dosage_4,
  DROP COLUMN IF EXISTS dosage_5,
  DROP COLUMN IF EXISTS dose_1_given_at,
  DROP COLUMN IF EXISTS dose_2_given_at,
  DROP COLUMN IF EXISTS dose_3_given_at,
  DROP COLUMN IF EXISTS dose_4_given_at,
  DROP COLUMN IF EXISTS dose_5_given_at,
  DROP COLUMN IF EXISTS dose_1_given_by,
  DROP COLUMN IF EXISTS dose_2_given_by,
  DROP COLUMN IF EXISTS dose_3_given_by,
  DROP COLUMN IF EXISTS dose_4_given_by,
  DROP COLUMN IF EXISTS dose_5_given_by;

ALTER TABLE medicine_records
  ADD COLUMN IF NOT EXISTS route        text    NOT NULL DEFAULT 'Oral',
  ADD COLUMN IF NOT EXISTS frequency    text    NOT NULL DEFAULT 'OD',
  ADD COLUMN IF NOT EXISTS duration     integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS start_date   date    NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS custom_freq  text    NULL;

-- ── 2. Create medicine_doses ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS medicine_doses (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id       uuid        NOT NULL REFERENCES medicine_records(id) ON DELETE CASCADE,
  dose_number     integer     NOT NULL,
  scheduled_at    timestamptz NOT NULL,
  status          text        NOT NULL DEFAULT 'pending',  -- pending | given | missed
  given_at        timestamptz NULL,
  given_by        uuid        NULL REFERENCES auth.users(id),
  notes           text        NULL,
  branch_id       uuid        NULL REFERENCES branches(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT medicine_doses_status_check CHECK (status IN ('pending','given','missed'))
);

-- ── 3. Indexes ───────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_medicine_doses_record  ON medicine_doses(record_id);
CREATE INDEX IF NOT EXISTS idx_medicine_doses_sched   ON medicine_doses(scheduled_at);
CREATE INDEX IF NOT EXISTS idx_medicine_doses_status  ON medicine_doses(status);
CREATE INDEX IF NOT EXISTS idx_medicine_doses_branch  ON medicine_doses(branch_id);
CREATE INDEX IF NOT EXISTS idx_medicine_records_branch ON medicine_records(branch_id);

-- ── 4. RLS ───────────────────────────────────────────────────────────────────
ALTER TABLE medicine_doses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_select_medicine_doses" ON medicine_doses
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "auth_insert_medicine_doses" ON medicine_doses
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "auth_update_medicine_doses" ON medicine_doses
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "auth_delete_medicine_doses" ON medicine_doses
  FOR DELETE TO authenticated USING (true);
