-- Add auto_created flag to test_consumption_rules.
-- Rows created automatically when a new test type is saved are marked true.
-- Manually created/edited rules keep false. This lets the UI show an "Auto"
-- badge and helps admins know which rules were bootstrapped automatically.
ALTER TABLE public.test_consumption_rules
  ADD COLUMN IF NOT EXISTS auto_created boolean NOT NULL DEFAULT false;