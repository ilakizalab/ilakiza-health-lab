
-- Add scheduling columns to injection_doses
ALTER TABLE injection_doses
  ADD COLUMN IF NOT EXISTS scheduled_date      DATE,
  ADD COLUMN IF NOT EXISTS scheduled_time      TEXT,
  ADD COLUMN IF NOT EXISTS scheduled_datetime  TIMESTAMPTZ;

-- Add first-dose anchor columns to patient_injections
ALTER TABLE patient_injections
  ADD COLUMN IF NOT EXISTS first_dose_date      DATE,
  ADD COLUMN IF NOT EXISTS first_dose_time      TEXT,
  ADD COLUMN IF NOT EXISTS first_dose_datetime  TIMESTAMPTZ;

-- Index for efficient dashboard queries on scheduled_datetime
CREATE INDEX IF NOT EXISTS idx_injection_doses_scheduled
  ON injection_doses (scheduled_datetime, completed);

-- Index for branch + scheduled queries
CREATE INDEX IF NOT EXISTS idx_injection_doses_branch_scheduled
  ON injection_doses (branch_id, scheduled_datetime, completed);
