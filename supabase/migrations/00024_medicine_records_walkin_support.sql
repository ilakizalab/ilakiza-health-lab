-- Allow walk-in patients in medicine records
-- 1. Make patient_id nullable (walk-ins have no patient record)
ALTER TABLE medicine_records
  ALTER COLUMN patient_id DROP NOT NULL;

-- 2. Add patient type discriminator
ALTER TABLE medicine_records
  ADD COLUMN IF NOT EXISTS patient_type TEXT NOT NULL DEFAULT 'registered'
    CHECK (patient_type IN ('registered', 'walk_in'));

-- 3. Walk-in patient detail columns
ALTER TABLE medicine_records
  ADD COLUMN IF NOT EXISTS walkin_name    TEXT,
  ADD COLUMN IF NOT EXISTS walkin_phone   TEXT,
  ADD COLUMN IF NOT EXISTS walkin_sex     TEXT,
  ADD COLUMN IF NOT EXISTS walkin_age     TEXT,
  ADD COLUMN IF NOT EXISTS walkin_address TEXT;

-- 4. Ensure existing rows are consistent
UPDATE medicine_records
SET patient_type = 'registered'
WHERE patient_type IS NULL OR patient_type = '';

-- 5. Index for fast walk-in searches
CREATE INDEX IF NOT EXISTS medicine_records_walkin_name_idx
  ON medicine_records (walkin_name)
  WHERE walkin_name IS NOT NULL;
