
-- Expense categories table with audit trail
CREATE TABLE expense_categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  is_active   boolean NOT NULL DEFAULT true,
  created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT expense_categories_name_key UNIQUE (name)
);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION set_expense_categories_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
CREATE TRIGGER trg_expense_categories_updated_at
  BEFORE UPDATE ON expense_categories
  FOR EACH ROW EXECUTE FUNCTION set_expense_categories_updated_at();

-- RLS
ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read active categories
CREATE POLICY "expense_categories_select_auth"
  ON expense_categories FOR SELECT
  TO authenticated
  USING (true);

-- Only admins can insert/update/delete
CREATE POLICY "expense_categories_insert_admin"
  ON expense_categories FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "expense_categories_update_admin"
  ON expense_categories FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "expense_categories_delete_admin"
  ON expense_categories FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Seed all 24 categories
INSERT INTO expense_categories (name) VALUES
  ('Reagents & Supplies'),
  ('Equipment'),
  ('Maintenance & Repairs'),
  ('Utilities'),
  ('Salaries & Wages'),
  ('Rent'),
  ('Transport'),
  ('Stationery & Office'),
  ('Miscellaneous'),
  ('Chemicals & Reagents'),
  ('Sample Collection Materials'),
  ('Quality Control Materials'),
  ('Laboratory Consumables'),
  ('Staff Training'),
  ('Internet & Communication'),
  ('Licenses & Registration'),
  ('Cleaning & Waste Management'),
  ('Fuel & Transportation'),
  ('Laboratory Maintenance'),
  ('External Quality Assessment (EQA)'),
  ('Calibration & Equipment Servicing'),
  ('Water Supply'),
  ('Electricity'),
  ('Security Services');
