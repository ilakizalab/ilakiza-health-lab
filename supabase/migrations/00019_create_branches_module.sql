-- ── 1. branches table ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.branches (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  code          text UNIQUE NOT NULL,
  address       text,
  phone         text,
  email         text,
  manager_name  text,
  status        text NOT NULL DEFAULT 'active',
  is_main       boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.set_branch_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER branches_updated_at
  BEFORE UPDATE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.set_branch_updated_at();

-- RLS
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "branches_select_authenticated" ON public.branches FOR SELECT TO authenticated USING (true);
CREATE POLICY "branches_insert_admin"          ON public.branches FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY "branches_update_admin"          ON public.branches FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "branches_delete_admin"          ON public.branches FOR DELETE TO authenticated USING (is_admin());

-- ── 2. Seed two default branches ─────────────────────────────────────────────
INSERT INTO public.branches (id, name, code, address, phone, email, manager_name, status, is_main)
VALUES
  ('00000000-0000-0000-0000-000000000001',
   'ILAKIZA HEALTH DIAGNOSTIC LABORATORY',
   'MAIN',
   'Main Laboratory',
   NULL, NULL, NULL,
   'active', true),
  ('00000000-0000-0000-0000-000000000002',
   'IMANILAKIZA MAABARA',
   'BRANCH1',
   'Branch Laboratory',
   NULL, NULL, NULL,
   'active', false)
ON CONFLICT (id) DO NOTHING;

-- ── 3. Add branch_id to data tables ──────────────────────────────────────────
ALTER TABLE public.patients       ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.test_orders    ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.bills          ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.other_payments ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.expenses       ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.profiles       ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;

-- ── 4. Assign all existing records to main branch ─────────────────────────────
UPDATE public.patients       SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.test_orders    SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.bills          SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.other_payments SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;
UPDATE public.expenses       SET branch_id = '00000000-0000-0000-0000-000000000001' WHERE branch_id IS NULL;

-- ── 5. Indices for performance ────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_patients_branch_id    ON public.patients(branch_id);
CREATE INDEX IF NOT EXISTS idx_test_orders_branch_id ON public.test_orders(branch_id);
CREATE INDEX IF NOT EXISTS idx_bills_branch_id       ON public.bills(branch_id);
CREATE INDEX IF NOT EXISTS idx_payments_branch_id    ON public.other_payments(branch_id);
CREATE INDEX IF NOT EXISTS idx_expenses_branch_id    ON public.expenses(branch_id);
CREATE INDEX IF NOT EXISTS idx_profiles_branch_id    ON public.profiles(branch_id);