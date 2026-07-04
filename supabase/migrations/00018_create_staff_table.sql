CREATE TABLE IF NOT EXISTS public.staff (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name         text NOT NULL,
  registration_number text UNIQUE,
  phone             text,
  email             text,
  role              text NOT NULL DEFAULT 'technician',
  status            text NOT NULL DEFAULT 'active',
  license_number    text,
  department        text,
  notes             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  user_id           uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

COMMENT ON TABLE public.staff IS 'Lab staff / technicians directory';

CREATE INDEX idx_staff_status    ON public.staff(status);
CREATE INDEX idx_staff_role        ON public.staff(role);
CREATE INDEX idx_staff_department  ON public.staff(department);
CREATE INDEX idx_staff_created_at  ON public.staff(created_at DESC);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER staff_updated_at
  BEFORE UPDATE ON public.staff
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;

CREATE POLICY "staff_select_all"
  ON public.staff
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "staff_insert_admin"
  ON public.staff
  FOR INSERT
  TO authenticated
  WITH CHECK (is_admin());

CREATE POLICY "staff_update_admin"
  ON public.staff
  FOR UPDATE
  TO authenticated
  USING (is_admin())
  WITH CHECK (is_admin());

CREATE POLICY "staff_delete_admin"
  ON public.staff
  FOR DELETE
  TO authenticated
  USING (is_admin());