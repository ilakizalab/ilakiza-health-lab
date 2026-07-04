
ALTER TABLE inventory_items
  ADD COLUMN discount_type  text    CHECK (discount_type IN ('percent', 'fixed')) DEFAULT 'percent',
  ADD COLUMN discount_value numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN final_price    numeric(12,2) NOT NULL DEFAULT 0;

-- Back-fill final_price for existing rows (no discount → final = selling)
UPDATE inventory_items SET final_price = selling_price WHERE final_price = 0;
