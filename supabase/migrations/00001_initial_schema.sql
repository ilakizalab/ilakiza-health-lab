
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
