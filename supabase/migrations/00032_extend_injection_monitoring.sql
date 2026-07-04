
-- Extend patient_injections with new clinical fields
ALTER TABLE patient_injections
  ADD COLUMN IF NOT EXISTS strength          TEXT,
  ADD COLUMN IF NOT EXISTS route             TEXT,
  ADD COLUMN IF NOT EXISTS frequency         TEXT,
  ADD COLUMN IF NOT EXISTS total_treatment_days INTEGER,
  ADD COLUMN IF NOT EXISTS next_dose_time    TEXT,
  ADD COLUMN IF NOT EXISTS patient_phone     TEXT;

-- Individual dose tracking table
CREATE TABLE IF NOT EXISTS injection_doses (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_injection_id  UUID NOT NULL REFERENCES patient_injections(id) ON DELETE CASCADE,
  dose_number           INTEGER NOT NULL,
  completed             BOOLEAN NOT NULL DEFAULT FALSE,
  date_given            DATE,
  time_given            TEXT,
  technician_name       TEXT,
  notes                 TEXT,
  branch_id             UUID REFERENCES branches(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_injection_doses_injection_id ON injection_doses(patient_injection_id);
CREATE INDEX IF NOT EXISTS idx_injection_doses_branch       ON injection_doses(branch_id);
CREATE INDEX IF NOT EXISTS idx_injection_doses_completed    ON injection_doses(completed);
CREATE INDEX IF NOT EXISTS idx_injection_doses_date_given   ON injection_doses(date_given);

-- RLS
ALTER TABLE injection_doses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "injection_doses_select" ON injection_doses
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "injection_doses_insert" ON injection_doses
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "injection_doses_update" ON injection_doses
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "injection_doses_delete" ON injection_doses
  FOR DELETE TO authenticated USING (true);
