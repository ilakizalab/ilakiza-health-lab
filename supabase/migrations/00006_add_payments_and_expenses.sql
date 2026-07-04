
-- ─── Other Payments ──────────────────────────────────────────────────
CREATE TABLE other_payments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payer_name    text NOT NULL,
  service_type  text NOT NULL,
  amount        numeric(12,2) NOT NULL CHECK (amount >= 0),
  payment_date  date NOT NULL DEFAULT current_date,
  notes         text,
  created_by    uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- ─── Expenses ────────────────────────────────────────────────────────
CREATE TABLE expenses (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category      text NOT NULL,
  description   text NOT NULL,
  amount        numeric(12,2) NOT NULL CHECK (amount >= 0),
  expense_date  date NOT NULL DEFAULT current_date,
  notes         text,
  created_by    uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- ─── updated_at triggers ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TRIGGER trg_other_payments_updated_at
  BEFORE UPDATE ON other_payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON expenses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─── Indexes ─────────────────────────────────────────────────────────
CREATE INDEX idx_other_payments_date  ON other_payments(payment_date DESC);
CREATE INDEX idx_expenses_date        ON expenses(expense_date DESC);
CREATE INDEX idx_other_payments_payer ON other_payments(payer_name);
CREATE INDEX idx_expenses_category    ON expenses(category);

-- ─── RLS ─────────────────────────────────────────────────────────────
ALTER TABLE other_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses        ENABLE ROW LEVEL SECURITY;

-- Helper: is current user an authenticated staff member?
CREATE OR REPLACE FUNCTION is_staff()
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid()
  );
$$;

-- Helper: is current user admin?
CREATE OR REPLACE FUNCTION is_admin()
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- other_payments: staff can read/write, admin can delete
CREATE POLICY "staff_read_payments"
  ON other_payments FOR SELECT TO authenticated
  USING (is_staff());

CREATE POLICY "staff_insert_payments"
  ON other_payments FOR INSERT TO authenticated
  WITH CHECK (is_staff());

CREATE POLICY "staff_update_payments"
  ON other_payments FOR UPDATE TO authenticated
  USING (is_staff()) WITH CHECK (is_staff());

CREATE POLICY "staff_delete_payments"
  ON other_payments FOR DELETE TO authenticated
  USING (is_staff());

-- expenses: staff can read/write, admin can delete
CREATE POLICY "staff_read_expenses"
  ON expenses FOR SELECT TO authenticated
  USING (is_staff());

CREATE POLICY "staff_insert_expenses"
  ON expenses FOR INSERT TO authenticated
  WITH CHECK (is_staff());

CREATE POLICY "staff_update_expenses"
  ON expenses FOR UPDATE TO authenticated
  USING (is_staff()) WITH CHECK (is_staff());

CREATE POLICY "staff_delete_expenses"
  ON expenses FOR DELETE TO authenticated
  USING (is_staff());

-- ─── Also add update policy on bills table ────────────────────────────
CREATE POLICY "staff_update_bills"
  ON bills FOR UPDATE TO authenticated
  USING (is_staff()) WITH CHECK (is_staff());

CREATE POLICY "staff_delete_bills"
  ON bills FOR DELETE TO authenticated
  USING (is_staff());
