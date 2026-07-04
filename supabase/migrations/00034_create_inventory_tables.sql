
-- ─────────────────────────────────────────────
--  INVENTORY & STOCK MANAGEMENT TABLES
-- ─────────────────────────────────────────────

-- 1. Storage bucket for inventory item photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'inventory-photos',
  'inventory-photos',
  true,
  5242880,
  ARRAY['image/jpeg','image/png','image/webp','image/gif']
)
ON CONFLICT (id) DO NOTHING;

-- 2. inventory_items table
CREATE TABLE inventory_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       uuid REFERENCES branches(id) ON DELETE SET NULL,
  category        text NOT NULL CHECK (category IN ('kits','reagents','test_strips','medicines','consumables')),
  name            text NOT NULL,
  brand           text,
  unit            text NOT NULL CHECK (unit IN ('box','bottle','pack','vial','strip','test','piece')),
  supplier        text,
  buying_price    numeric(12,2) NOT NULL DEFAULT 0,
  selling_price   numeric(12,2) NOT NULL DEFAULT 0,
  batch_number    text,
  expiry_date     date,
  min_stock       integer NOT NULL DEFAULT 0,
  current_stock   integer NOT NULL DEFAULT 0,
  photo_url       text,
  barcode         text,
  created_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- 3. stock_movements table
CREATE TABLE stock_movements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id         uuid NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  branch_id       uuid REFERENCES branches(id) ON DELETE SET NULL,
  movement_type   text NOT NULL CHECK (movement_type IN ('added','used','removed','adjusted','expired')),
  quantity        integer NOT NULL,
  reason          text,
  reference_id    uuid,   -- optional link to test_order / treatment_record
  reference_type  text,   -- 'test_order' | 'treatment' | 'manual'
  performed_by    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- 4. Indexes
CREATE INDEX idx_inventory_items_branch      ON inventory_items(branch_id);
CREATE INDEX idx_inventory_items_category    ON inventory_items(category);
CREATE INDEX idx_inventory_items_expiry      ON inventory_items(expiry_date);
CREATE INDEX idx_stock_movements_item        ON stock_movements(item_id);
CREATE INDEX idx_stock_movements_branch      ON stock_movements(branch_id);
CREATE INDEX idx_stock_movements_created     ON stock_movements(created_at DESC);

-- 5. updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TRIGGER trg_inventory_items_updated_at
  BEFORE UPDATE ON inventory_items
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────
--  RLS
-- ─────────────────────────────────────────────

ALTER TABLE inventory_items   ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements   ENABLE ROW LEVEL SECURITY;

-- Storage bucket policy
CREATE POLICY "Public read inventory photos"
  ON storage.objects FOR SELECT USING (bucket_id = 'inventory-photos');

CREATE POLICY "Auth users upload inventory photos"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'inventory-photos' AND auth.role() = 'authenticated');

CREATE POLICY "Auth users update inventory photos"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'inventory-photos' AND auth.role() = 'authenticated');

CREATE POLICY "Auth users delete inventory photos"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'inventory-photos' AND auth.role() = 'authenticated');

-- inventory_items: all authenticated users can read
CREATE POLICY "Authenticated users read inventory"
  ON inventory_items FOR SELECT
  USING (auth.role() = 'authenticated');

-- inventory_items: authenticated users can insert/update/delete (role check done in app layer)
CREATE POLICY "Authenticated users insert inventory"
  ON inventory_items FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users update inventory"
  ON inventory_items FOR UPDATE
  USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users delete inventory"
  ON inventory_items FOR DELETE
  USING (auth.role() = 'authenticated');

-- stock_movements: all authenticated users can read + insert (system inserts on deduction)
CREATE POLICY "Authenticated users read stock movements"
  ON stock_movements FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users insert stock movements"
  ON stock_movements FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users update stock movements"
  ON stock_movements FOR UPDATE
  USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users delete stock movements"
  ON stock_movements FOR DELETE
  USING (auth.role() = 'authenticated');
