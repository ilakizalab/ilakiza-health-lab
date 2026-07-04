
-- ── medicine_records ─────────────────────────────────────────────────────────
CREATE TABLE public.medicine_records (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  branch_id       uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  payment_id      uuid REFERENCES public.other_payments(id) ON DELETE SET NULL,
  medicine_name   text NOT NULL,
  quantity_issued integer NOT NULL DEFAULT 1,
  dosage_1        text,
  dosage_2        text,
  dosage_3        text,
  dosage_4        text,
  dosage_5        text,
  -- Dose completion timestamps (null = not yet given)
  dose_1_given_at timestamptz,
  dose_2_given_at timestamptz,
  dose_3_given_at timestamptz,
  dose_4_given_at timestamptz,
  dose_5_given_at timestamptz,
  dose_1_given_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dose_2_given_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dose_3_given_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dose_4_given_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dose_5_given_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- Computed fields (maintained by app logic)
  status          text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed')),
  created_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'medicine_records_updated_at'
  ) THEN
    CREATE TRIGGER medicine_records_updated_at
      BEFORE UPDATE ON public.medicine_records
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- RLS
ALTER TABLE public.medicine_records ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read all medicine records
CREATE POLICY "medicine_records_select"
  ON public.medicine_records FOR SELECT
  TO authenticated USING (true);

-- Authenticated users can insert
CREATE POLICY "medicine_records_insert"
  ON public.medicine_records FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

-- Authenticated users can update
CREATE POLICY "medicine_records_update"
  ON public.medicine_records FOR UPDATE
  TO authenticated USING (true) WITH CHECK (true);

-- Authenticated users can delete
CREATE POLICY "medicine_records_delete"
  ON public.medicine_records FOR DELETE
  TO authenticated USING (true);

-- Index for fast patient lookups
CREATE INDEX medicine_records_patient_idx ON public.medicine_records(patient_id);
CREATE INDEX medicine_records_branch_idx  ON public.medicine_records(branch_id);
