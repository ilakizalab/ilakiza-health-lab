
-- Drug sales header: one row per dispensing transaction
CREATE TABLE IF NOT EXISTS drug_sales (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_date    date NOT NULL DEFAULT CURRENT_DATE,
  patient_id   uuid REFERENCES patients(id) ON DELETE SET NULL,
  patient_name text NOT NULL,
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  notes        text,
  branch_id    uuid REFERENCES branches(id),
  created_by   uuid REFERENCES profiles(id),
  payment_id   uuid REFERENCES other_payments(id) ON DELETE SET NULL,
  created_at   timestamptz DEFAULT now()
);

-- Drug sale line items: drugs within each transaction
CREATE TABLE IF NOT EXISTS drug_sale_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  drug_sale_id  uuid NOT NULL REFERENCES drug_sales(id) ON DELETE CASCADE,
  drug_name     text NOT NULL,
  quantity      integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price    numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  total_price   numeric(12,2) GENERATED ALWAYS AS (quantity * unit_price) STORED,
  created_at    timestamptz DEFAULT now()
);

-- Indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_drug_sales_branch   ON drug_sales(branch_id);
CREATE INDEX IF NOT EXISTS idx_drug_sales_date     ON drug_sales(sale_date);
CREATE INDEX IF NOT EXISTS idx_drug_sales_patient  ON drug_sales(patient_id);
CREATE INDEX IF NOT EXISTS idx_drug_sale_items_sale ON drug_sale_items(drug_sale_id);

-- RLS
ALTER TABLE drug_sales      ENABLE ROW LEVEL SECURITY;
ALTER TABLE drug_sale_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_drug_sales"      ON drug_sales      FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "auth_drug_sale_items" ON drug_sale_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
