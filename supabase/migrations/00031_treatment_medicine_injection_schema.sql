
-- ── 1. Alter treatment_payments: drop lab_tests, add new clinical fields ────
ALTER TABLE treatment_payments
  ADD COLUMN IF NOT EXISTS diagnosis        text,
  ADD COLUMN IF NOT EXISTS treatment_given  text,
  ADD COLUMN IF NOT EXISTS clinical_notes   text,
  ADD COLUMN IF NOT EXISTS patient_phone    text;

-- Keep lab_tests column for backward compat but stop populating it
-- (do NOT drop it to avoid breaking old rows)

-- ── 2. treatment_medicines: per-row drug dispensing ─────────────────────────
CREATE TABLE IF NOT EXISTS treatment_medicines (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  treatment_payment_id  uuid NOT NULL REFERENCES treatment_payments(id) ON DELETE CASCADE,
  medicine_name         text NOT NULL,
  quantity              integer NOT NULL DEFAULT 1,
  dose_per_time         text,        -- e.g. "1 tablet", "2 tablets"
  frequency             text,        -- OD | BD | TDS | QID | Weekly | Monthly
  duration_days         integer,
  total_doses           integer,
  route                 text,        -- Oral | IV | IM | SC | Topical
  branch_id             uuid,
  created_at            timestamptz  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_treatment_medicines_tp
  ON treatment_medicines(treatment_payment_id);
CREATE INDEX IF NOT EXISTS idx_treatment_medicines_branch
  ON treatment_medicines(branch_id);

-- ── 3. patient_injections: injection monitoring per treatment ────────────────
CREATE TABLE IF NOT EXISTS patient_injections (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  treatment_payment_id  uuid NOT NULL REFERENCES treatment_payments(id) ON DELETE CASCADE,
  patient_id            uuid,
  patient_name          text NOT NULL,
  patient_phone         text,
  branch_id             uuid,
  injection_name        text NOT NULL,
  total_prescribed      integer NOT NULL DEFAULT 1,
  injections_given      integer NOT NULL DEFAULT 0,
  next_injection_date   date,
  completed             boolean NOT NULL DEFAULT false,
  notes                 text,
  created_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  -- computed helpers (kept as plain columns, updated by app)
  remaining_injections  integer GENERATED ALWAYS AS (GREATEST(total_prescribed - injections_given, 0)) STORED
);

CREATE INDEX IF NOT EXISTS idx_patient_injections_tp
  ON patient_injections(treatment_payment_id);
CREATE INDEX IF NOT EXISTS idx_patient_injections_branch
  ON patient_injections(branch_id);
CREATE INDEX IF NOT EXISTS idx_patient_injections_next_date
  ON patient_injections(next_injection_date);

-- ── 4. RLS ───────────────────────────────────────────────────────────────────
ALTER TABLE treatment_medicines  ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_injections   ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'treatment_medicines' AND policyname = 'allow_all_treatment_medicines'
  ) THEN
    CREATE POLICY allow_all_treatment_medicines ON treatment_medicines
      FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'patient_injections' AND policyname = 'allow_all_patient_injections'
  ) THEN
    CREATE POLICY allow_all_patient_injections ON patient_injections
      FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;
