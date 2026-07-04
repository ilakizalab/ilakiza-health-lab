
ALTER TABLE treatment_medicines
  ADD COLUMN IF NOT EXISTS strength     TEXT,
  ADD COLUMN IF NOT EXISTS instructions TEXT;
