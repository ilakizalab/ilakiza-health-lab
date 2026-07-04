
-- Table: test_consumption_rules
-- Links a test name pattern to one or more inventory items with quantity to deduct.
CREATE TABLE IF NOT EXISTS test_consumption_rules (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       uuid REFERENCES branches(id) ON DELETE CASCADE,
  test_name       text NOT NULL,          -- matches test_types.name (case-insensitive)
  inventory_item_id uuid NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  quantity        integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  notes           text,
  created_by      uuid REFERENCES profiles(id),
  created_at      timestamptz DEFAULT now(),
  updated_at      timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_consumption_rules_test_name   ON test_consumption_rules (lower(test_name));
CREATE INDEX IF NOT EXISTS idx_consumption_rules_branch      ON test_consumption_rules (branch_id);
CREATE INDEX IF NOT EXISTS idx_consumption_rules_item        ON test_consumption_rules (inventory_item_id);

-- Auto-update updated_at
CREATE TRIGGER update_consumption_rules_updated_at
  BEFORE UPDATE ON test_consumption_rules
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- RLS
ALTER TABLE test_consumption_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read consumption rules"
  ON test_consumption_rules FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins can manage consumption rules"
  ON test_consumption_rules FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin','branch_admin'))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin','branch_admin'))
  );
