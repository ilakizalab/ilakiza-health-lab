
-- ── Treatment Payments ────────────────────────────────────────────────────
-- Full treatment + payment record; links to other_payments for revenue tracking.
CREATE TABLE IF NOT EXISTS treatment_payments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_date     date NOT NULL DEFAULT CURRENT_DATE,

  -- Patient
  patient_id       uuid REFERENCES patients(id) ON DELETE SET NULL,
  patient_name     text NOT NULL,
  patient_ref_id   text,                        -- denormalized patient_id string

  -- Treatment
  service_type     text NOT NULL DEFAULT '',
  lab_tests        text DEFAULT '',             -- free-text summary of tests done
  medicines        text DEFAULT '',             -- free-text summary of medicines

  -- Financials
  total_cost       numeric(12,2) NOT NULL DEFAULT 0,
  amount_paid      numeric(12,2) NOT NULL DEFAULT 0,
  balance          numeric(12,2) GENERATED ALWAYS AS (total_cost - amount_paid) STORED,
  payment_status   text NOT NULL DEFAULT 'partial_payment'
                     CHECK (payment_status IN ('fully_paid','partial_payment','no_debt')),

  notes            text,
  branch_id        uuid REFERENCES branches(id),
  created_by       uuid REFERENCES profiles(id),
  -- Links to other_payments so revenue engine picks it up automatically
  other_payment_id uuid REFERENCES other_payments(id) ON DELETE SET NULL,
  created_at       timestamptz DEFAULT now(),
  updated_at       timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tp_branch      ON treatment_payments(branch_id);
CREATE INDEX IF NOT EXISTS idx_tp_date        ON treatment_payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_tp_patient     ON treatment_payments(patient_id);
CREATE INDEX IF NOT EXISTS idx_tp_status      ON treatment_payments(payment_status);

ALTER TABLE treatment_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth_treatment_payments" ON treatment_payments FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── Patient Debts ─────────────────────────────────────────────────────────
-- Tracks outstanding balances from partial payments.
CREATE TABLE IF NOT EXISTS patient_debts (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  treatment_payment_id  uuid NOT NULL REFERENCES treatment_payments(id) ON DELETE CASCADE,
  patient_id            uuid REFERENCES patients(id) ON DELETE SET NULL,
  patient_name          text NOT NULL,
  patient_ref_id        text,
  original_balance      numeric(12,2) NOT NULL DEFAULT 0,  -- balance at time of creation
  amount_cleared        numeric(12,2) NOT NULL DEFAULT 0,  -- cumulative debt payments
  remaining_balance     numeric(12,2) GENERATED ALWAYS AS (original_balance - amount_cleared) STORED,
  status                text NOT NULL DEFAULT 'outstanding'
                          CHECK (status IN ('outstanding','partial','settled')),
  branch_id             uuid REFERENCES branches(id),
  created_by            uuid REFERENCES profiles(id),
  created_at            timestamptz DEFAULT now(),
  updated_at            timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pd_branch    ON patient_debts(branch_id);
CREATE INDEX IF NOT EXISTS idx_pd_patient   ON patient_debts(patient_id);
CREATE INDEX IF NOT EXISTS idx_pd_status    ON patient_debts(status);

ALTER TABLE patient_debts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth_patient_debts" ON patient_debts FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── Debt Payments ─────────────────────────────────────────────────────────
-- Records individual debt clearance payments.
CREATE TABLE IF NOT EXISTS debt_payments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  debt_id         uuid NOT NULL REFERENCES patient_debts(id) ON DELETE CASCADE,
  amount          numeric(12,2) NOT NULL DEFAULT 0,
  payment_date    date NOT NULL DEFAULT CURRENT_DATE,
  notes           text,
  other_payment_id uuid REFERENCES other_payments(id) ON DELETE SET NULL,
  created_by      uuid REFERENCES profiles(id),
  branch_id       uuid REFERENCES branches(id),
  created_at      timestamptz DEFAULT now()
);

ALTER TABLE debt_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth_debt_payments" ON debt_payments FOR ALL TO authenticated USING (true) WITH CHECK (true);
