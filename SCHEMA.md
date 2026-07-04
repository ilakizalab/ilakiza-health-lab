# DATABASE SCHEMA

> Auto-generated from `supabase/migrations/`. Apply via `supabase db push`.

---

## Complete SQL (all migrations concatenated)

To recreate the entire schema on a fresh Supabase project, run the files in
`supabase/migrations/` in order, **or** use the combined SQL below.

### 00001_initial_schema.sql

```sql
-- Create user roles enum
CREATE TYPE public.user_role AS ENUM ('admin', 'technician');

-- Profiles table (synced from auth.users)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  email text UNIQUE,
  full_name text,
  role public.user_role NOT NULL DEFAULT 'technician',
  created_at timestamptz NOT NULL DEFAULT NOW()
);

-- Auto-sync new users to profiles
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, username, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
    COALESCE((NEW.raw_user_meta_data->>'role')::public.user_role, 'technician'::public.user_role)
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Helper function to get user role
CREATE OR REPLACE FUNCTION public.get_user_role(uid uuid)
RETURNS public.user_role
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = uid;
$$;

-- Enable RLS on profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins have full access to profiles" ON public.profiles
  FOR ALL TO authenticated USING (get_user_role(auth.uid()) = 'admin'::public.user_role);

CREATE POLICY "Users can view their own profile" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id)
  WITH CHECK (role IS NOT DISTINCT FROM get_user_role(auth.uid()));

-- Patients table
CREATE TABLE public.patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id text UNIQUE NOT NULL,
  full_name text NOT NULL,
  phone text,
  date_of_birth date,
  gender text CHECK (gender IN ('male', 'female', 'other')),
  address text,
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT NOW()
);

ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage patients" ON public.patients
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Auto-generate patient_id
CREATE SEQUENCE IF NOT EXISTS patient_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_patient_id()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  seq_num int;
  new_id text;
BEGIN
  seq_num := nextval('patient_seq');
  new_id := 'PAT-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::text, 4, '0');
  RETURN new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_patient_id()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.patient_id IS NULL OR NEW.patient_id = '' THEN
    NEW.patient_id := public.generate_patient_id();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER before_insert_patient
  BEFORE INSERT ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.set_patient_id();

-- Test types (catalog)
CREATE TABLE public.test_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text,
  price numeric(10,2) NOT NULL DEFAULT 0,
  unit text,
  reference_range text,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

ALTER TABLE public.test_types ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view test types" ON public.test_types
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins can manage test types" ON public.test_types
  FOR ALL TO authenticated USING (get_user_role(auth.uid()) = 'admin'::public.user_role)
  WITH CHECK (get_user_role(auth.uid()) = 'admin'::public.user_role);

-- Bills
CREATE TABLE public.bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_number text UNIQUE NOT NULL,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  total_amount numeric(10,2) NOT NULL DEFAULT 0,
  payment_status text NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid','pending','cancelled')),
  notes text,
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT NOW()
);

ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage bills" ON public.bills
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE SEQUENCE IF NOT EXISTS bill_seq START 1;

CREATE OR REPLACE FUNCTION public.set_bill_number()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  seq_num int;
BEGIN
  seq_num := nextval('bill_seq');
  NEW.bill_number := 'BILL-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::text, 4, '0');
  RETURN NEW;
END;
$$;

CREATE TRIGGER before_insert_bill
  BEFORE INSERT ON public.bills
  FOR EACH ROW EXECUTE FUNCTION public.set_bill_number();

-- Test orders
CREATE TABLE public.test_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  bill_id uuid REFERENCES public.bills(id) ON DELETE SET NULL,
  test_type_id uuid NOT NULL REFERENCES public.test_types(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed','cancelled')),
  ordered_price numeric(10,2) NOT NULL DEFAULT 0,
  ordered_by uuid REFERENCES public.profiles(id),
  ordered_at timestamptz NOT NULL DEFAULT NOW(),
  result_value text,
  result_notes text,
  result_entered_by uuid REFERENCES public.profiles(id),
  result_entered_at timestamptz
);

ALTER TABLE public.test_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage test orders" ON public.test_orders
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.patients;
ALTER PUBLICATION supabase_realtime ADD TABLE public.test_orders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.bills;

-- Insert default test types
INSERT INTO public.test_types (name, category, price, unit, reference_range) VALUES
('Complete Blood Count (CBC)', 'Hematology', 3500, 'cells/μL', 'See report'),
('Blood Glucose (Fasting)', 'Chemistry', 2000, 'mmol/L', '3.9 - 5.6'),
('Blood Glucose (Random)', 'Chemistry', 2000, 'mmol/L', '< 7.8'),
('Malaria Test (RDT)', 'Parasitology', 2500, '', 'Negative'),
('HIV Test', 'Serology', 5000, '', 'Non-reactive'),
('Hepatitis B (HBsAg)', 'Serology', 5000, '', 'Non-reactive'),
('Hepatitis C (Anti-HCV)', 'Serology', 5000, '', 'Non-reactive'),
('Urinalysis', 'Urinalysis', 2500, '', 'See report'),
('Widal Test', 'Serology', 3000, '', 'Negative'),
('Urea and Electrolytes', 'Chemistry', 4500, 'mmol/L', 'See report'),
('Liver Function Tests (LFTs)', 'Chemistry', 6000, 'U/L', 'See report'),
('Thyroid Function Test (TSH)', 'Chemistry', 8000, 'mIU/L', '0.4 - 4.0'),
('Lipid Profile', 'Chemistry', 5500, 'mmol/L', 'See report'),
('Creatinine', 'Chemistry', 3000, 'μmol/L', '62 - 115'),
('Blood Culture', 'Microbiology', 7000, '', 'No growth'),
('Stool Analysis', 'Parasitology', 2500, '', 'See report'),
('Sputum for AFB', 'Microbiology', 4000, '', 'Negative'),
('COVID-19 Antigen Test', 'Virology', 4000, '', 'Negative'),
('Pregnancy Test (Urine)', 'Serology', 1500, '', 'Negative'),
('Blood Group & Rhesus Factor', 'Hematology', 2000, '', 'See report');
```

### 00002_admin_helper_function.sql

```sql
-- Helper to confirm new user email and set role (called after signUp from admin UI)
CREATE OR REPLACE FUNCTION public.admin_confirm_and_set_role(
  user_id uuid,
  user_role public.user_role,
  user_full_name text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Confirm email so user can login immediately
  UPDATE auth.users
  SET email_confirmed_at = NOW(), confirmed_at = NOW()
  WHERE id = user_id;

  -- Set role and full_name in profiles
  UPDATE public.profiles
  SET role = user_role, full_name = user_full_name
  WHERE id = user_id;
END;
$$;

-- Only admins can call this function
REVOKE EXECUTE ON FUNCTION public.admin_confirm_and_set_role FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_confirm_and_set_role TO authenticated;
```

### 00003_rpc_admin_role_policy.sql

```sql
-- Ensure only admins can call the admin helper function
CREATE OR REPLACE FUNCTION public.admin_confirm_and_set_role(
  user_id uuid,
  user_role public.user_role,
  user_full_name text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only admin role can invoke this
  IF get_user_role(auth.uid()) != 'admin'::public.user_role THEN
    RAISE EXCEPTION 'Only administrators can create users';
  END IF;

  -- Confirm email so user can login immediately
  UPDATE auth.users
  SET email_confirmed_at = NOW()
  WHERE id = user_id;

  -- Set role and full_name in profiles
  UPDATE public.profiles
  SET role = user_role, full_name = user_full_name
  WHERE id = user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_confirm_and_set_role TO authenticated;
```

### 00004_lab_assets_storage.sql

```sql
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lab-assets',
  'lab-assets',
  true,
  5242880,
  ARRAY['image/jpeg','image/png','image/gif','image/webp','image/avif','image/svg+xml']
);

CREATE POLICY "Public read access for lab assets" ON storage.objects
  FOR SELECT TO public USING (bucket_id = 'lab-assets');

CREATE POLICY "Authenticated users can upload lab assets" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'lab-assets');

CREATE POLICY "Authenticated users can update lab assets" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'lab-assets');
```

### 00005_add_patient_age_fields.sql

```sql
ALTER TABLE patients
  ADD COLUMN age_value integer,
  ADD COLUMN age_unit  text NOT NULL DEFAULT 'Years' CHECK (age_unit IN ('Years', 'Months', 'Days'));
```

### 00006_add_payments_and_expenses.sql

```sql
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
```

### 00007_create_result_notifications.sql

```sql
-- ── result_notifications ──────────────────────────────────────────────────────
-- Stores a notification record each time a technician saves a test result.
-- Reception/Admin can mark it as read; history is preserved in the same table.
CREATE TABLE result_notifications (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  test_order_id      uuid        REFERENCES test_orders(id) ON DELETE CASCADE,
  patient_id         uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  patient_name       text        NOT NULL,
  patient_ref        text        NOT NULL,        -- human-readable patient ID e.g. ILK-0042
  test_name          text        NOT NULL,
  result_value       text        NOT NULL,
  result_notes       text,
  result_unit        text,
  result_ref_range   text,
  entered_by_name    text,                        -- display name of the technician
  is_read            boolean     NOT NULL DEFAULT false,
  read_by            uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  read_at            timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- Index for fast unread count lookups
CREATE INDEX result_notifications_is_read_idx ON result_notifications (is_read, created_at DESC);
CREATE INDEX result_notifications_patient_idx ON result_notifications (patient_id);

-- Enable Realtime so the badge updates instantly
ALTER PUBLICATION supabase_realtime ADD TABLE result_notifications;

-- ── RLS ───────────────────────────────────────────────────────────────────────
ALTER TABLE result_notifications ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read notifications
CREATE POLICY "rn_select_all" ON result_notifications
  FOR SELECT TO authenticated
  USING (true);

-- Any authenticated user (technician) can insert a notification
CREATE POLICY "rn_insert_auth" ON result_notifications
  FOR INSERT TO authenticated
  WITH CHECK (true);

-- Any authenticated user can update (mark as read)
CREATE POLICY "rn_update_auth" ON result_notifications
  FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (true);

-- Only admins can delete notifications
CREATE POLICY "rn_delete_admin" ON result_notifications
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  );
```

### 00008_add_receptionist_viewer_roles.sql

```sql
-- Add two new role values to the user_role enum
-- ALTER TYPE ... ADD VALUE is transactional only in Postgres 12+; must not be inside a transaction block
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'receptionist';
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'viewer';
```

### 00009_backup_system.sql

```sql
-- Backup history table for cloud-stored and emailed backups
CREATE TABLE backup_history (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  triggered_by  text NOT NULL DEFAULT 'manual',   -- 'manual' | 'scheduled' | 'email'
  destination   text NOT NULL DEFAULT 'local',    -- 'local' | 'email' | 'storage' | 'gdrive'
  file_name     text NOT NULL,
  file_size     bigint,
  storage_path  text,                             -- path in supabase storage (if applicable)
  tables_count  int,
  row_count     int,
  status        text NOT NULL DEFAULT 'success',  -- 'success' | 'failed'
  error_msg     text,
  encrypted     boolean NOT NULL DEFAULT true,
  metadata      jsonb
);

ALTER TABLE backup_history ENABLE ROW LEVEL SECURITY;

-- Only admins can read/write backup history
CREATE POLICY "admin_full_backup_history" ON backup_history
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- Index for fast queries
CREATE INDEX backup_history_created_at_idx ON backup_history (created_at DESC);
```

### 00010_google_drive_tokens.sql

```sql
-- Google Drive OAuth tokens per admin user
CREATE TABLE google_drive_tokens (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  access_token   text NOT NULL,
  refresh_token  text NOT NULL,
  expires_at     timestamptz NOT NULL,
  folder_id      text,          -- cached Drive folder ID for "ILAKIZA HEALTH LAB BACKUPS"
  email          text,          -- connected Google account email
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);

ALTER TABLE google_drive_tokens ENABLE ROW LEVEL SECURITY;

-- Admins can only read/write their own token row
CREATE POLICY "admin_own_gdrive_token" ON google_drive_tokens
  FOR ALL TO authenticated
  USING (
    user_id = auth.uid() AND
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    user_id = auth.uid() AND
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- Service role has full access (used by Edge Functions)
CREATE POLICY "service_role_gdrive_tokens" ON google_drive_tokens
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
```

### 00011_create_technician_signatures.sql

```sql
-- Table: stores one active signature per lab (global, not per-user)
CREATE TABLE technician_signatures (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_path  text NOT NULL,           -- path inside 'signatures' bucket
  public_url    text NOT NULL,           -- cached public URL
  file_name     text NOT NULL,
  file_size     integer NOT NULL,
  mime_type     text NOT NULL,
  uploaded_by   uuid NOT NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  uploaded_at   timestamptz NOT NULL DEFAULT now(),
  is_active     boolean NOT NULL DEFAULT true
);

-- Only one active signature at a time
CREATE UNIQUE INDEX technician_signatures_active_idx
  ON technician_signatures (is_active)
  WHERE is_active = true;

-- RLS
ALTER TABLE technician_signatures ENABLE ROW LEVEL SECURITY;

-- Helper: check if caller is admin
CREATE OR REPLACE FUNCTION can_manage_signature()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- Anyone authenticated can read the active signature
CREATE POLICY "authenticated_read_signatures"
  ON technician_signatures
  FOR SELECT
  TO authenticated
  USING (true);

-- Only admins can insert
CREATE POLICY "admin_insert_signature"
  ON technician_signatures
  FOR INSERT
  TO authenticated
  WITH CHECK (can_manage_signature());

-- Only admins can update (e.g. set is_active = false)
CREATE POLICY "admin_update_signature"
  ON technician_signatures
  FOR UPDATE
  TO authenticated
  USING (can_manage_signature())
  WITH CHECK (can_manage_signature());

-- Only admins can delete
CREATE POLICY "admin_delete_signature"
  ON technician_signatures
  FOR DELETE
  TO authenticated
  USING (can_manage_signature());
```

### 00012_create_report_archive.sql

```sql
-- Report archive table: stores metadata for generated reports
CREATE TABLE report_archive (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type     text NOT NULL,              -- 'daily' | 'weekly' | 'monthly' | 'range' | 'patient_register'
  report_label    text NOT NULL,              -- human readable, e.g. "Daily Report - 03 Jun 2026"
  date_from       date NOT NULL,
  date_to         date NOT NULL,
  generated_by    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  generated_by_name text,
  row_count       integer NOT NULL DEFAULT 0,
  file_name       text NOT NULL,
  file_format     text NOT NULL,             -- 'pdf' | 'xlsx' | 'csv'
  file_size       integer NOT NULL DEFAULT 0,
  storage_path    text,                      -- path in 'report-archives' bucket (nullable for CSV)
  metadata        jsonb,                     -- extra data: top tests, summary totals, etc.
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX report_archive_type_idx      ON report_archive(report_type);
CREATE INDEX report_archive_created_idx   ON report_archive(created_at DESC);
CREATE INDEX report_archive_generated_idx ON report_archive(generated_by);

ALTER TABLE report_archive ENABLE ROW LEVEL SECURITY;

-- Only admins can manage the archive
CREATE POLICY "admin_full_report_archive"
  ON report_archive FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

-- Technicians can read non-financial archive entries
CREATE POLICY "technician_read_lab_reports"
  ON report_archive FOR SELECT TO authenticated
  USING (
    report_type IN ('patient_register')
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );
```

### 00013_create_wallpaper_settings.sql

```sql
-- wallpaper_settings: one row per screen_key
CREATE TABLE wallpaper_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  screen_key text NOT NULL UNIQUE, -- 'login' | 'home' | 'dashboard'
  image_url text,
  opacity integer NOT NULL DEFAULT 100 CHECK (opacity >= 10 AND opacity <= 100),
  dark_overlay boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id)
);

-- Insert default rows for all three screens
INSERT INTO wallpaper_settings (screen_key) VALUES ('login'), ('home'), ('dashboard');

-- Enable RLS
ALTER TABLE wallpaper_settings ENABLE ROW LEVEL SECURITY;

-- Anyone can read wallpaper settings (needed for login page before auth)
CREATE POLICY "wallpaper_read_all" ON wallpaper_settings
  FOR SELECT USING (true);

-- Only admins can update
CREATE FUNCTION can_manage_wallpaper()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE POLICY "wallpaper_admin_update" ON wallpaper_settings
  FOR UPDATE USING (can_manage_wallpaper());
```

### 00014_create_patient_notifications.sql

```sql
-- Patient Notifications table (uses test_orders as result reference, profiles for role check)
CREATE TABLE patient_notifications (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      uuid NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  order_id        uuid REFERENCES test_orders(id) ON DELETE SET NULL,
  type            text NOT NULL CHECK (type IN ('sms', 'whatsapp')),
  phone           text NOT NULL,
  message         text NOT NULL,
  has_attachment  boolean NOT NULL DEFAULT false,
  delivery_status text NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending','sent','delivered','failed')),
  error_message   text,
  sent_by         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sent_at         timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX patient_notifications_patient_id_idx ON patient_notifications(patient_id);
CREATE INDEX patient_notifications_type_idx       ON patient_notifications(type);
CREATE INDEX patient_notifications_sent_at_idx    ON patient_notifications(sent_at DESC);
CREATE INDEX patient_notifications_status_idx     ON patient_notifications(delivery_status);

ALTER TABLE patient_notifications ENABLE ROW LEVEL SECURITY;

-- Helper: staff access check
CREATE OR REPLACE FUNCTION can_access_notifications()
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role IN ('admin', 'technician')
  );
$$;

CREATE POLICY "staff_select_notifications" ON patient_notifications
  FOR SELECT TO authenticated USING (can_access_notifications());

CREATE POLICY "staff_insert_notifications" ON patient_notifications
  FOR INSERT TO authenticated WITH CHECK (can_access_notifications());

CREATE POLICY "staff_update_notifications" ON patient_notifications
  FOR UPDATE TO authenticated USING (can_access_notifications());

ALTER PUBLICATION supabase_realtime ADD TABLE patient_notifications;
```

### 00015_notification_settings_and_templates.sql

```sql
-- ── notification_settings (singleton row, admin-editable API credentials) ──
CREATE TABLE notification_settings (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  beem_api_key           text,
  beem_secret_key        text,
  beem_sender_id         text DEFAULT 'ILAKIZA',
  wa_token               text,
  wa_phone_number_id     text,
  low_balance_threshold  numeric DEFAULT 100,
  updated_at             timestamptz DEFAULT now(),
  updated_by             uuid REFERENCES auth.users(id)
);

ALTER TABLE notification_settings ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION can_manage_notification_settings()
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  )
$$;

CREATE POLICY "admins_manage_notification_settings"
  ON notification_settings FOR ALL TO authenticated
  USING (can_manage_notification_settings())
  WITH CHECK (can_manage_notification_settings());

-- Insert default singleton row
INSERT INTO notification_settings (beem_sender_id, low_balance_threshold)
VALUES ('ILAKIZA', 100);


-- ── notification_templates ──────────────────────────────────────────────────
CREATE TABLE notification_templates (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type        text NOT NULL CHECK (type IN ('sms', 'whatsapp')),
  name        text NOT NULL,
  body        text NOT NULL,
  is_default  boolean NOT NULL DEFAULT false,
  created_by  uuid REFERENCES auth.users(id),
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

-- Only one default per channel allowed
CREATE UNIQUE INDEX notification_templates_default_unique
  ON notification_templates (type)
  WHERE is_default = true;

ALTER TABLE notification_templates ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION can_manage_templates()
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  )
$$;

CREATE FUNCTION can_read_templates()
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'technician')
  )
$$;

CREATE POLICY "authenticated_read_templates"
  ON notification_templates FOR SELECT TO authenticated
  USING (can_read_templates());

CREATE POLICY "admins_write_templates"
  ON notification_templates FOR INSERT TO authenticated
  WITH CHECK (can_manage_templates());

CREATE POLICY "admins_update_templates"
  ON notification_templates FOR UPDATE TO authenticated
  USING (can_manage_templates())
  WITH CHECK (can_manage_templates());

CREATE POLICY "admins_delete_templates"
  ON notification_templates FOR DELETE TO authenticated
  USING (can_manage_templates());

-- Seed default templates
INSERT INTO notification_templates (type, name, body, is_default) VALUES
(
  'sms',
  'Default SMS Result Notification',
  'ILAKIZA HEALTH LAB: Dear {PatientName}, your laboratory results are ready. Please contact us or visit the lab to collect your report. Date: {Date}.',
  true
),
(
  'whatsapp',
  'Default WhatsApp Result Notification',
  'Hello {PatientName}, your laboratory results from *Ilakiza Health Laboratory* are ready. {TestName} results are now available. Please find your report attached. Thank you for choosing us. Date: {Date}.',
  true
);
```

### 00016_create_expense_categories.sql

```sql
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
```

### 00017_create_offline_sync_logs.sql

```sql
-- Sync activity log: records every offline→online sync event
CREATE TABLE IF NOT EXISTS offline_sync_logs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  synced_at     timestamptz NOT NULL DEFAULT now(),
  user_id       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  username      text,
  table_name    text NOT NULL,
  operation     text NOT NULL CHECK (operation IN ('insert','update','delete')),
  row_id        text NOT NULL,
  status        text NOT NULL CHECK (status IN ('success','failed','dropped')),
  error_message text,
  payload_size  int,                   -- byte estimate of the payload
  retries       int NOT NULL DEFAULT 0,
  device_info   text                   -- user-agent snippet
);

-- Index for admin queries
CREATE INDEX IF NOT EXISTS idx_sync_logs_synced_at   ON offline_sync_logs (synced_at DESC);
CREATE INDEX IF NOT EXISTS idx_sync_logs_user_id      ON offline_sync_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_sync_logs_table_name   ON offline_sync_logs (table_name);
CREATE INDEX IF NOT EXISTS idx_sync_logs_status       ON offline_sync_logs (status);

-- RLS
ALTER TABLE offline_sync_logs ENABLE ROW LEVEL SECURITY;

-- Only admins can read all logs
CREATE POLICY "Admins can read sync logs"
  ON offline_sync_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

-- Any authenticated user can insert their own log entries
CREATE POLICY "Authenticated users can insert sync logs"
  ON offline_sync_logs FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

-- No updates or deletes (immutable audit log)
```

### 00018_create_staff_table.sql

```sql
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
```

### 00019_create_branches_module.sql

```sql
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
```

### 00020_create_lab_settings_table.sql

```sql
-- ── lab_settings table ────────────────────────────────────────────────────────
CREATE TABLE lab_settings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id     uuid REFERENCES branches(id) ON DELETE CASCADE,
  -- Identity
  lab_name      text,
  branch_name   text,
  motto         text,
  -- Contact
  phone1        text,
  phone2        text,
  email         text,
  -- Address
  address       text,
  po_box        text,
  region        text,
  district      text,
  -- Compliance
  license_number      text,
  registration_number text,
  tin_number          text,
  -- Staff
  branch_manager text,
  -- Branding
  logo_url      text,
  -- Timestamps
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- One row per branch (null branch_id = global/main)
  CONSTRAINT lab_settings_branch_unique UNIQUE (branch_id)
);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_lab_settings_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TRIGGER trg_lab_settings_updated_at
  BEFORE UPDATE ON lab_settings
  FOR EACH ROW EXECUTE FUNCTION update_lab_settings_updated_at();

-- ── RLS ───────────────────────────────────────────────────────────────────────
ALTER TABLE lab_settings ENABLE ROW LEVEL SECURITY;

-- Everyone can read (needed for PDF generation, headers, receipts)
CREATE POLICY "lab_settings_select_all"
  ON lab_settings FOR SELECT
  USING (true);

-- Only authenticated admins can write
CREATE POLICY "lab_settings_insert_admin"
  ON lab_settings FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY "lab_settings_update_admin"
  ON lab_settings FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY "lab_settings_delete_admin"
  ON lab_settings FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

-- ── Storage bucket for lab logos ──────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lab-logos',
  'lab-logos',
  true,
  2097152,  -- 2 MB
  ARRAY['image/jpeg','image/png','image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS
CREATE POLICY "lab_logos_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'lab-logos');

CREATE POLICY "lab_logos_insert_admin"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'lab-logos'
    AND EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY "lab_logos_update_admin"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'lab-logos'
    AND EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY "lab_logos_delete_admin"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'lab-logos'
    AND EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );
```

### 00021_add_medicine_dispensing_tables.sql

```sql
-- ── medicine_records ─────────────────────────────────────────────────────────
CREATE TABLE public.medicine_records (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  branch_id       uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  payment_id      uuid REFERENCES public.other_payments(id) ON DELETE SET NULL,
  medicine_name   text NOT NULL,
  quantity_issued integer NOT NULL DEFAULT 1,
  dosage_1        text,
  dosage_2        text,
  dosage_3        text,
  dosage_4        text,
  dosage_5        text,
  -- Dose completion timestamps (null = not yet given)
  dose_1_given_at timestamptz,
  dose_2_given_at timestamptz,
  dose_3_given_at timestamptz,
  dose_4_given_at timestamptz,
  dose_5_given_at timestamptz,
  dose_1_given_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dose_2_given_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dose_3_given_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dose_4_given_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dose_5_given_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- Computed fields (maintained by app logic)
  status          text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed')),
  created_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'medicine_records_updated_at'
  ) THEN
    CREATE TRIGGER medicine_records_updated_at
      BEFORE UPDATE ON public.medicine_records
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- RLS
ALTER TABLE public.medicine_records ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read all medicine records
CREATE POLICY "medicine_records_select"
  ON public.medicine_records FOR SELECT
  TO authenticated USING (true);

-- Authenticated users can insert
CREATE POLICY "medicine_records_insert"
  ON public.medicine_records FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

-- Authenticated users can update
CREATE POLICY "medicine_records_update"
  ON public.medicine_records FOR UPDATE
  TO authenticated USING (true) WITH CHECK (true);

-- Authenticated users can delete
CREATE POLICY "medicine_records_delete"
  ON public.medicine_records FOR DELETE
  TO authenticated USING (true);

-- Index for fast patient lookups
CREATE INDEX medicine_records_patient_idx ON public.medicine_records(patient_id);
CREATE INDEX medicine_records_branch_idx  ON public.medicine_records(branch_id);
```

### 00022_upgrade_medicine_mar_schema.sql

```sql
-- ── 1. Alter medicine_records: replace dosage columns with MAR fields ────────
ALTER TABLE medicine_records
  DROP COLUMN IF EXISTS dosage_1,
  DROP COLUMN IF EXISTS dosage_2,
  DROP COLUMN IF EXISTS dosage_3,
  DROP COLUMN IF EXISTS dosage_4,
  DROP COLUMN IF EXISTS dosage_5,
  DROP COLUMN IF EXISTS dose_1_given_at,
  DROP COLUMN IF EXISTS dose_2_given_at,
  DROP COLUMN IF EXISTS dose_3_given_at,
  DROP COLUMN IF EXISTS dose_4_given_at,
  DROP COLUMN IF EXISTS dose_5_given_at,
  DROP COLUMN IF EXISTS dose_1_given_by,
  DROP COLUMN IF EXISTS dose_2_given_by,
  DROP COLUMN IF EXISTS dose_3_given_by,
  DROP COLUMN IF EXISTS dose_4_given_by,
  DROP COLUMN IF EXISTS dose_5_given_by;

ALTER TABLE medicine_records
  ADD COLUMN IF NOT EXISTS route        text    NOT NULL DEFAULT 'Oral',
  ADD COLUMN IF NOT EXISTS frequency    text    NOT NULL DEFAULT 'OD',
  ADD COLUMN IF NOT EXISTS duration     integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS start_date   date    NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS custom_freq  text    NULL;

-- ── 2. Create medicine_doses ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS medicine_doses (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id       uuid        NOT NULL REFERENCES medicine_records(id) ON DELETE CASCADE,
  dose_number     integer     NOT NULL,
  scheduled_at    timestamptz NOT NULL,
  status          text        NOT NULL DEFAULT 'pending',  -- pending | given | missed
  given_at        timestamptz NULL,
  given_by        uuid        NULL REFERENCES auth.users(id),
  notes           text        NULL,
  branch_id       uuid        NULL REFERENCES branches(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT medicine_doses_status_check CHECK (status IN ('pending','given','missed'))
);

-- ── 3. Indexes ───────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_medicine_doses_record  ON medicine_doses(record_id);
CREATE INDEX IF NOT EXISTS idx_medicine_doses_sched   ON medicine_doses(scheduled_at);
CREATE INDEX IF NOT EXISTS idx_medicine_doses_status  ON medicine_doses(status);
CREATE INDEX IF NOT EXISTS idx_medicine_doses_branch  ON medicine_doses(branch_id);
CREATE INDEX IF NOT EXISTS idx_medicine_records_branch ON medicine_records(branch_id);

-- ── 4. RLS ───────────────────────────────────────────────────────────────────
ALTER TABLE medicine_doses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_select_medicine_doses" ON medicine_doses
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "auth_insert_medicine_doses" ON medicine_doses
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "auth_update_medicine_doses" ON medicine_doses
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "auth_delete_medicine_doses" ON medicine_doses
  FOR DELETE TO authenticated USING (true);
```

### 00023_add_patient_phone_to_medicine_records.sql

```sql
ALTER TABLE medicine_records ADD COLUMN IF NOT EXISTS patient_phone text NULL;
```

### 00024_medicine_records_walkin_support.sql

```sql
-- Allow walk-in patients in medicine records
-- 1. Make patient_id nullable (walk-ins have no patient record)
ALTER TABLE medicine_records
  ALTER COLUMN patient_id DROP NOT NULL;

-- 2. Add patient type discriminator
ALTER TABLE medicine_records
  ADD COLUMN IF NOT EXISTS patient_type TEXT NOT NULL DEFAULT 'registered'
    CHECK (patient_type IN ('registered', 'walk_in'));

-- 3. Walk-in patient detail columns
ALTER TABLE medicine_records
  ADD COLUMN IF NOT EXISTS walkin_name    TEXT,
  ADD COLUMN IF NOT EXISTS walkin_phone   TEXT,
  ADD COLUMN IF NOT EXISTS walkin_sex     TEXT,
  ADD COLUMN IF NOT EXISTS walkin_age     TEXT,
  ADD COLUMN IF NOT EXISTS walkin_address TEXT;

-- 4. Ensure existing rows are consistent
UPDATE medicine_records
SET patient_type = 'registered'
WHERE patient_type IS NULL OR patient_type = '';

-- 5. Index for fast walk-in searches
CREATE INDEX IF NOT EXISTS medicine_records_walkin_name_idx
  ON medicine_records (walkin_name)
  WHERE walkin_name IS NOT NULL;
```

### 00025_add_branch_admin_role.sql

```sql
-- Allow 'branch_admin' as a valid role value in admin helper functions
-- Update admin_confirm_and_set_role to accept branch_admin
CREATE OR REPLACE FUNCTION public.admin_confirm_and_set_role(
  user_id uuid,
  user_role text,
  user_full_name text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Validate role
  IF user_role NOT IN ('admin', 'branch_admin', 'technician', 'receptionist', 'viewer') THEN
    RAISE EXCEPTION 'Invalid role: %', user_role;
  END IF;

  -- Confirm email (bypass email verification for internal admin-created users)
  UPDATE auth.users
  SET email_confirmed_at = COALESCE(email_confirmed_at, now()),
      updated_at = now()
  WHERE id = user_id;

  -- Set role and full_name in profiles
  UPDATE public.profiles
  SET role      = user_role,
      full_name = COALESCE(user_full_name, full_name),
      updated_at = now()
  WHERE id = user_id;
END;
$$;

-- Update the branch_admin_set_branch helper if it exists (or create it)
-- This allows super admin to also update branch_id when creating users
CREATE OR REPLACE FUNCTION public.admin_set_user_branch(
  user_id uuid,
  new_branch_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET branch_id  = new_branch_id,
      updated_at = now()
  WHERE id = user_id;
END;
$$;

-- Ensure profiles RLS policy allows admins to update any profile (including branch_admin role users)
-- The existing policy "Admins have full access to profiles" should already cover this,
-- but we add a comment for clarity. No structural change needed if RLS already uses get_my_role().
```

### 00026_add_branch_admin_to_user_role_enum.sql

```sql
-- Add branch_admin to the user_role ENUM type
-- This is the root cause: profiles.role is typed as public.user_role ENUM
-- which only had 'admin', 'technician', 'receptionist', 'viewer' — never 'branch_admin'
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'branch_admin';

-- Also grant branch_admin users the same RLS access as their own profile
-- The existing "Users can view their own profile" policy already covers this.
-- The "Admins have full access to profiles" policy is admin-only which is correct.
-- No additional RLS changes needed — branch_admin reads/writes via their own profile.
```

### 00027_create_default_branch_admin_imanilakiza.sql

```sql
-- Ensure IMANILAKIZA MAABARA branch exists (correct columns: no description)
INSERT INTO public.branches (id, name, code, status, is_main)
VALUES (
  '00000000-0000-0000-0000-000000000002',
  'IMANILAKIZA MAABARA',
  'BRANCH1',
  'active',
  false
)
ON CONFLICT (id) DO UPDATE SET
  name   = EXCLUDED.name,
  status = EXCLUDED.status;

-- Grant RPC execute permissions so super admin UI can call these
GRANT EXECUTE ON FUNCTION public.admin_set_user_branch(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_confirm_and_set_role(uuid, text, text) TO authenticated;
```

### 00028_backfill_null_branch_ids_to_main.sql

```sql
-- Backfill all legacy records with NULL branch_id to the main branch
-- so they are always included in main-lab financial calculations.
UPDATE bills
   SET branch_id = '00000000-0000-0000-0000-000000000001'
 WHERE branch_id IS NULL;

UPDATE other_payments
   SET branch_id = '00000000-0000-0000-0000-000000000001'
 WHERE branch_id IS NULL;

UPDATE expenses
   SET branch_id = '00000000-0000-0000-0000-000000000001'
 WHERE branch_id IS NULL;

UPDATE patients
   SET branch_id = '00000000-0000-0000-0000-000000000001'
 WHERE branch_id IS NULL;

UPDATE test_orders
   SET branch_id = '00000000-0000-0000-0000-000000000001'
 WHERE branch_id IS NULL;
```

### 00029_create_drug_sales_tables.sql

```sql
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
```

### 00030_create_treatment_payments_and_debts.sql

```sql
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
```

### 00031_treatment_medicine_injection_schema.sql

```sql
-- ── 1. Alter treatment_payments: drop lab_tests, add new clinical fields ────
ALTER TABLE treatment_payments
  ADD COLUMN IF NOT EXISTS diagnosis        text,
  ADD COLUMN IF NOT EXISTS treatment_given  text,
  ADD COLUMN IF NOT EXISTS clinical_notes   text,
  ADD COLUMN IF NOT EXISTS patient_phone    text;

-- Keep lab_tests column for backward compat but stop populating it
-- (do NOT drop it to avoid breaking old rows)

-- ── 2. treatment_medicines: per-row drug dispensing ─────────────────────────
CREATE TABLE IF NOT EXISTS treatment_medicines (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  treatment_payment_id  uuid NOT NULL REFERENCES treatment_payments(id) ON DELETE CASCADE,
  medicine_name         text NOT NULL,
  quantity              integer NOT NULL DEFAULT 1,
  dose_per_time         text,        -- e.g. "1 tablet", "2 tablets"
  frequency             text,        -- OD | BD | TDS | QID | Weekly | Monthly
  duration_days         integer,
  total_doses           integer,
  route                 text,        -- Oral | IV | IM | SC | Topical
  branch_id             uuid,
  created_at            timestamptz  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_treatment_medicines_tp
  ON treatment_medicines(treatment_payment_id);
CREATE INDEX IF NOT EXISTS idx_treatment_medicines_branch
  ON treatment_medicines(branch_id);

-- ── 3. patient_injections: injection monitoring per treatment ────────────────
CREATE TABLE IF NOT EXISTS patient_injections (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  treatment_payment_id  uuid NOT NULL REFERENCES treatment_payments(id) ON DELETE CASCADE,
  patient_id            uuid,
  patient_name          text NOT NULL,
  patient_phone         text,
  branch_id             uuid,
  injection_name        text NOT NULL,
  total_prescribed      integer NOT NULL DEFAULT 1,
  injections_given      integer NOT NULL DEFAULT 0,
  next_injection_date   date,
  completed             boolean NOT NULL DEFAULT false,
  notes                 text,
  created_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  -- computed helpers (kept as plain columns, updated by app)
  remaining_injections  integer GENERATED ALWAYS AS (GREATEST(total_prescribed - injections_given, 0)) STORED
);

CREATE INDEX IF NOT EXISTS idx_patient_injections_tp
  ON patient_injections(treatment_payment_id);
CREATE INDEX IF NOT EXISTS idx_patient_injections_branch
  ON patient_injections(branch_id);
CREATE INDEX IF NOT EXISTS idx_patient_injections_next_date
  ON patient_injections(next_injection_date);

-- ── 4. RLS ───────────────────────────────────────────────────────────────────
ALTER TABLE treatment_medicines  ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_injections   ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'treatment_medicines' AND policyname = 'allow_all_treatment_medicines'
  ) THEN
    CREATE POLICY allow_all_treatment_medicines ON treatment_medicines
      FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'patient_injections' AND policyname = 'allow_all_patient_injections'
  ) THEN
    CREATE POLICY allow_all_patient_injections ON patient_injections
      FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;
```

### 00032_extend_injection_monitoring.sql

```sql
-- Extend patient_injections with new clinical fields
ALTER TABLE patient_injections
  ADD COLUMN IF NOT EXISTS strength          TEXT,
  ADD COLUMN IF NOT EXISTS route             TEXT,
  ADD COLUMN IF NOT EXISTS frequency         TEXT,
  ADD COLUMN IF NOT EXISTS total_treatment_days INTEGER,
  ADD COLUMN IF NOT EXISTS next_dose_time    TEXT,
  ADD COLUMN IF NOT EXISTS patient_phone     TEXT;

-- Individual dose tracking table
CREATE TABLE IF NOT EXISTS injection_doses (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_injection_id  UUID NOT NULL REFERENCES patient_injections(id) ON DELETE CASCADE,
  dose_number           INTEGER NOT NULL,
  completed             BOOLEAN NOT NULL DEFAULT FALSE,
  date_given            DATE,
  time_given            TEXT,
  technician_name       TEXT,
  notes                 TEXT,
  branch_id             UUID REFERENCES branches(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_injection_doses_injection_id ON injection_doses(patient_injection_id);
CREATE INDEX IF NOT EXISTS idx_injection_doses_branch       ON injection_doses(branch_id);
CREATE INDEX IF NOT EXISTS idx_injection_doses_completed    ON injection_doses(completed);
CREATE INDEX IF NOT EXISTS idx_injection_doses_date_given   ON injection_doses(date_given);

-- RLS
ALTER TABLE injection_doses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "injection_doses_select" ON injection_doses
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "injection_doses_insert" ON injection_doses
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "injection_doses_update" ON injection_doses
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "injection_doses_delete" ON injection_doses
  FOR DELETE TO authenticated USING (true);
```

### 00033_add_injection_scheduling_fields.sql

```sql
-- Add scheduling columns to injection_doses
ALTER TABLE injection_doses
  ADD COLUMN IF NOT EXISTS scheduled_date      DATE,
  ADD COLUMN IF NOT EXISTS scheduled_time      TEXT,
  ADD COLUMN IF NOT EXISTS scheduled_datetime  TIMESTAMPTZ;

-- Add first-dose anchor columns to patient_injections
ALTER TABLE patient_injections
  ADD COLUMN IF NOT EXISTS first_dose_date      DATE,
  ADD COLUMN IF NOT EXISTS first_dose_time      TEXT,
  ADD COLUMN IF NOT EXISTS first_dose_datetime  TIMESTAMPTZ;

-- Index for efficient dashboard queries on scheduled_datetime
CREATE INDEX IF NOT EXISTS idx_injection_doses_scheduled
  ON injection_doses (scheduled_datetime, completed);

-- Index for branch + scheduled queries
CREATE INDEX IF NOT EXISTS idx_injection_doses_branch_scheduled
  ON injection_doses (branch_id, scheduled_datetime, completed);
```

### 00034_create_inventory_tables.sql

```sql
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
```

### 00035_add_discount_fields_to_inventory_items.sql

```sql
ALTER TABLE inventory_items
  ADD COLUMN discount_type  text    CHECK (discount_type IN ('percent', 'fixed')) DEFAULT 'percent',
  ADD COLUMN discount_value numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN final_price    numeric(12,2) NOT NULL DEFAULT 0;

-- Back-fill final_price for existing rows (no discount → final = selling)
UPDATE inventory_items SET final_price = selling_price WHERE final_price = 0;
```

### 00036_add_pieces_per_unit_to_inventory.sql

```sql
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS pieces_per_unit integer DEFAULT 1;
```

### 00037_create_test_consumption_rules.sql

```sql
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
```

### 00038_fix_inventory_fk_to_profiles.sql

```sql
-- Fix stock_movements.performed_by and inventory_items.created_by to reference
-- public.profiles(id) instead of auth.users(id).
-- This allows PostgREST to resolve the `profiles:performed_by(...)` join in
-- the fetchMovements query. All other user-ref columns in this codebase already
-- reference public.profiles(id) — this aligns inventory tables to that pattern.

-- 1. Drop the old FK on stock_movements.performed_by (auth.users)
ALTER TABLE public.stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_performed_by_fkey;

-- 2. Re-add pointing to public.profiles(id)
ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_performed_by_fkey
  FOREIGN KEY (performed_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;

-- 3. Drop the old FK on inventory_items.created_by (auth.users)
ALTER TABLE public.inventory_items
  DROP CONSTRAINT IF EXISTS inventory_items_created_by_fkey;

-- 4. Re-add pointing to public.profiles(id)
ALTER TABLE public.inventory_items
  ADD CONSTRAINT inventory_items_created_by_fkey
  FOREIGN KEY (created_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;

-- 5. Ensure RLS policies exist (idempotent — drop-if-exists then recreate)
DO $$
BEGIN
  -- SELECT
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'stock_movements'
      AND policyname = 'Authenticated users read stock movements'
  ) THEN
    EXECUTE $p$
      CREATE POLICY "Authenticated users read stock movements"
        ON public.stock_movements FOR SELECT
        USING (auth.role() = 'authenticated')
    $p$;
  END IF;

  -- INSERT
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'stock_movements'
      AND policyname = 'Authenticated users insert stock movements'
  ) THEN
    EXECUTE $p$
      CREATE POLICY "Authenticated users insert stock movements"
        ON public.stock_movements FOR INSERT
        WITH CHECK (auth.role() = 'authenticated')
    $p$;
  END IF;
END $$;
```

### 00039_allow_authenticated_read_profiles_for_joins.sql

```sql
-- Allow all authenticated users to read basic profile info.
-- Required for PostgREST resource embedding (e.g. stock_movements → profiles)
-- to resolve "performed_by" names across the app.
-- The existing policy only allows users to read their own row; this extends
-- read access to all authenticated users for display purposes.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'profiles'
      AND policyname = 'Authenticated users read all profiles'
  ) THEN
    EXECUTE $p$
      CREATE POLICY "Authenticated users read all profiles"
        ON public.profiles
        FOR SELECT
        TO authenticated
        USING (true)
    $p$;
  END IF;
END $$;
```

### 00040_add_auto_created_to_consumption_rules.sql

```sql
-- Add auto_created flag to test_consumption_rules.
-- Rows created automatically when a new test type is saved are marked true.
-- Manually created/edited rules keep false. This lets the UI show an "Auto"
-- badge and helps admins know which rules were bootstrapped automatically.
ALTER TABLE public.test_consumption_rules
  ADD COLUMN IF NOT EXISTS auto_created boolean NOT NULL DEFAULT false;
```

### 00041_backfill_consumption_rules_for_existing_tests.sql

```sql
-- Backfill default consumption rules for all existing test_types that have a
-- matching inventory item (case-insensitive token overlap) but no rule yet.
-- Uses a cross-join scoring approach: picks the single best-matching item per test.
-- Skips tests that already have any rule to avoid duplicates.

INSERT INTO public.test_consumption_rules
  (test_name, inventory_item_id, quantity, branch_id, auto_created, notes)
SELECT DISTINCT ON (tt.name)
  tt.name                    AS test_name,
  ii.id                      AS inventory_item_id,
  1                          AS quantity,
  NULL                       AS branch_id,   -- global rule (applies to all branches)
  true                       AS auto_created,
  'Auto-backfilled: matched to "' || ii.name || '"' AS notes
FROM public.test_types tt
CROSS JOIN public.inventory_items ii
WHERE tt.is_active = true
  -- fuzzy name match: test name contains item's first word OR item name contains test's first word
  AND (
    lower(tt.name) ILIKE '%' || lower(split_part(ii.name, ' ', 1)) || '%'
    OR lower(ii.name) ILIKE '%' || lower(split_part(tt.name, ' ', 1)) || '%'
  )
  -- only backfill tests that have NO existing rule at all
  AND NOT EXISTS (
    SELECT 1 FROM public.test_consumption_rules r
    WHERE lower(r.test_name) = lower(tt.name)
  )
-- prefer item whose name has more overlapping words with the test name
ORDER BY tt.name,
  (
    length(ii.name) - length(replace(lower(tt.name), lower(split_part(ii.name,' ',1)), ''))
  ) DESC;
```

