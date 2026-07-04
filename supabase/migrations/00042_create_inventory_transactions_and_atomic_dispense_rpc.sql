
-- ─────────────────────────────────────────────────────────────────────────────
-- 1. inventory_transactions table
--    Records every automatic stock deduction when medicines are dispensed
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inventory_transactions (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_item_id    UUID             REFERENCES inventory_items(id) ON DELETE SET NULL,
  medicine_name        TEXT             NOT NULL,
  quantity_dispensed   INTEGER          NOT NULL CHECK (quantity_dispensed > 0),
  previous_stock       INTEGER          NOT NULL,
  remaining_stock      INTEGER          NOT NULL,
  dispensed_at         TIMESTAMPTZ      NOT NULL DEFAULT now(),
  patient_name         TEXT,
  treatment_payment_id UUID             REFERENCES treatment_payments(id) ON DELETE SET NULL,
  dispensed_by         UUID             REFERENCES profiles(id) ON DELETE SET NULL,
  branch_id            UUID             REFERENCES branches(id) ON DELETE SET NULL,
  notes                TEXT,
  created_at           TIMESTAMPTZ      NOT NULL DEFAULT now()
);

-- Indexes for fast lookup by treatment, item, branch, date
CREATE INDEX IF NOT EXISTS idx_inv_tx_treatment   ON inventory_transactions(treatment_payment_id);
CREATE INDEX IF NOT EXISTS idx_inv_tx_item        ON inventory_transactions(inventory_item_id);
CREATE INDEX IF NOT EXISTS idx_inv_tx_branch      ON inventory_transactions(branch_id);
CREATE INDEX IF NOT EXISTS idx_inv_tx_dispensed_at ON inventory_transactions(dispensed_at DESC);

-- RLS
ALTER TABLE inventory_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view inventory_transactions"
  ON inventory_transactions FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated users can insert inventory_transactions"
  ON inventory_transactions FOR INSERT TO authenticated WITH CHECK (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Atomic RPC: save_treatment_with_inventory
--    Inserts treatment_payment + treatment_medicines + deducts inventory
--    all in ONE transaction.  If any medicine stock is insufficient the
--    entire transaction is rolled back and an error is raised.
--
--    Parameters (all JSONB / primitive):
--      p_treatment   – treatment_payments row fields (JSONB)
--      p_medicines   – array of medicine objects (JSONB)
--                      each: { item_id, medicine_name, quantity, dose_per_time,
--                              frequency, duration_days, total_doses, route }
--      p_other_payment_id – UUID or NULL
--      p_patient_name TEXT
--      p_user_id      UUID or NULL
--      p_branch_id    UUID or NULL
--
--    Returns: UUID of the newly-created treatment_payment row
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION save_treatment_with_inventory(
  p_treatment        JSONB,
  p_medicines        JSONB,
  p_other_payment_id UUID    DEFAULT NULL,
  p_patient_name     TEXT    DEFAULT '',
  p_user_id          UUID    DEFAULT NULL,
  p_branch_id        UUID    DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_tp_id       UUID;
  v_med         JSONB;
  v_item_id     UUID;
  v_med_name    TEXT;
  v_qty         INTEGER;
  v_prev_stock  INTEGER;
  v_new_stock   INTEGER;
BEGIN
  -- ── 1. Insert treatment_payment ────────────────────────────────────────
  INSERT INTO treatment_payments (
    payment_date, patient_id, patient_name, patient_ref_id, patient_phone,
    service_type, diagnosis, treatment_given, clinical_notes,
    lab_tests, medicines,
    total_cost, amount_paid, payment_status, notes,
    branch_id, created_by, other_payment_id
  )
  VALUES (
    (p_treatment->>'payment_date')::DATE,
    (p_treatment->>'patient_id')::UUID,
    p_treatment->>'patient_name',
    p_treatment->>'patient_ref_id',
    p_treatment->>'patient_phone',
    p_treatment->>'service_type',
    p_treatment->>'diagnosis',
    p_treatment->>'treatment_given',
    p_treatment->>'clinical_notes',
    COALESCE(p_treatment->>'lab_tests', ''),
    COALESCE(p_treatment->>'medicines', ''),
    (p_treatment->>'total_cost')::NUMERIC,
    (p_treatment->>'amount_paid')::NUMERIC,
    (p_treatment->>'payment_status')::TEXT,
    p_treatment->>'notes',
    p_branch_id,
    p_user_id,
    p_other_payment_id
  )
  RETURNING id INTO v_tp_id;

  -- ── 2. Process each medicine ──────────────────────────────────────────
  FOR v_med IN SELECT * FROM jsonb_array_elements(p_medicines)
  LOOP
    v_med_name := v_med->>'medicine_name';
    v_qty      := (v_med->>'quantity')::INTEGER;

    -- Resolve item_id: use provided id if valid, else look up by name+branch
    IF (v_med->>'item_id') IS NOT NULL AND (v_med->>'item_id') != '' THEN
      v_item_id := (v_med->>'item_id')::UUID;
    ELSE
      -- Fallback: match by name in medicines category
      SELECT id INTO v_item_id
      FROM inventory_items
      WHERE category = 'medicines'
        AND LOWER(name) = LOWER(v_med_name)
        AND (p_branch_id IS NULL OR branch_id = p_branch_id)
      LIMIT 1;
    END IF;

    -- Skip if medicine not found in inventory (no deduction, just record)
    IF v_item_id IS NULL THEN
      -- Insert treatment_medicine row without deduction
      INSERT INTO treatment_medicines (
        treatment_payment_id, medicine_name, quantity, dose_per_time,
        frequency, duration_days, total_doses, route, branch_id
      ) VALUES (
        v_tp_id, v_med_name, v_qty,
        NULLIF(v_med->>'dose_per_time', ''),
        NULLIF(v_med->>'frequency', ''),
        NULLIF(v_med->>'duration_days', '')::INTEGER,
        NULLIF(v_med->>'total_doses', '')::INTEGER,
        NULLIF(v_med->>'route', ''),
        p_branch_id
      );
      CONTINUE;
    END IF;

    -- Lock the row and get current stock
    SELECT current_stock INTO v_prev_stock
    FROM inventory_items
    WHERE id = v_item_id
    FOR UPDATE;

    -- Check sufficient stock
    IF v_prev_stock < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for "%": available %, requested %',
        v_med_name, v_prev_stock, v_qty
        USING ERRCODE = 'P0001';
    END IF;

    v_new_stock := v_prev_stock - v_qty;

    -- Deduct from inventory
    UPDATE inventory_items
    SET current_stock = v_new_stock,
        updated_at    = now()
    WHERE id = v_item_id;

    -- Record stock movement
    INSERT INTO stock_movements (
      item_id, branch_id, movement_type, quantity,
      reason, performed_by, reference_id, reference_type
    ) VALUES (
      v_item_id, p_branch_id, 'used', v_qty,
      'Medicine dispensed to ' || p_patient_name,
      p_user_id, v_tp_id, 'treatment_payment'
    );

    -- Record inventory transaction (detailed audit)
    INSERT INTO inventory_transactions (
      inventory_item_id, medicine_name, quantity_dispensed,
      previous_stock, remaining_stock, dispensed_at,
      patient_name, treatment_payment_id, dispensed_by, branch_id
    ) VALUES (
      v_item_id, v_med_name, v_qty,
      v_prev_stock, v_new_stock, now(),
      p_patient_name, v_tp_id, p_user_id, p_branch_id
    );

    -- Insert treatment_medicine row
    INSERT INTO treatment_medicines (
      treatment_payment_id, medicine_name, quantity, dose_per_time,
      frequency, duration_days, total_doses, route, branch_id
    ) VALUES (
      v_tp_id, v_med_name, v_qty,
      NULLIF(v_med->>'dose_per_time', ''),
      NULLIF(v_med->>'frequency', ''),
      NULLIF(v_med->>'duration_days', '')::INTEGER,
      NULLIF(v_med->>'total_doses', '')::INTEGER,
      NULLIF(v_med->>'route', ''),
      p_branch_id
    );

  END LOOP;

  RETURN v_tp_id;
END;
$$;

-- Grant execute to authenticated users
GRANT EXECUTE ON FUNCTION save_treatment_with_inventory(JSONB, JSONB, UUID, TEXT, UUID, UUID)
  TO authenticated;
