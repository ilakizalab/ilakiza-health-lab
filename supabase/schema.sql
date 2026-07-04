-- ============================================================
-- SECTION: SCHEMA
-- ============================================================

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pg_cron; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";


--
-- Name: EXTENSION "pg_cron"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "pg_cron" IS 'Job scheduler for PostgreSQL';


--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS "public";


--
-- Name: SCHEMA "public"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA "public" IS 'standard public schema';


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";


--
-- Name: EXTENSION "pgcrypto"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "pgcrypto" IS 'cryptographic functions';


--
-- Name: supabase_vault; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";


--
-- Name: EXTENSION "supabase_vault"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "supabase_vault" IS 'Supabase Vault Extension';


--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


--
-- Name: user_role; Type: TYPE; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
      AND t.typname = 'user_role'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE TYPE "public"."user_role" AS ENUM (
    'admin',
    'technician',
    'receptionist',
    'viewer',
    'branch_admin'
);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: admin_confirm_and_set_role("uuid", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."admin_confirm_and_set_role"("user_id" "uuid", "user_role" "text", "user_full_name" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


--
-- Name: admin_confirm_and_set_role("uuid", "public"."user_role", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."admin_confirm_and_set_role"("user_id" "uuid", "user_role" "public"."user_role", "user_full_name" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


--
-- Name: admin_delete_user("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."admin_delete_user"("target_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Only super admin can delete users
  IF get_user_role(auth.uid()) != 'admin'::public.user_role THEN
    RAISE EXCEPTION 'Only administrators can delete users';
  END IF;

  -- Cannot delete yourself
  IF target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot delete your own account';
  END IF;

  -- Delete profile first (child FK tables will SET NULL via constraints above)
  DELETE FROM public.profiles WHERE id = target_user_id;

  -- Delete the auth user (removes login credentials)
  DELETE FROM auth.users WHERE id = target_user_id;
END;
$$;


--
-- Name: admin_set_user_branch("uuid", "uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."admin_set_user_branch"("user_id" "uuid", "new_branch_id" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE public.profiles
  SET branch_id  = new_branch_id,
      updated_at = now()
  WHERE id = user_id;
END;
$$;


--
-- Name: can_access_notifications(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."can_access_notifications"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role IN ('admin', 'technician')
  );
$$;


--
-- Name: can_manage_notification_settings(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."can_manage_notification_settings"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  )
$$;


--
-- Name: can_manage_signature(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."can_manage_signature"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;


--
-- Name: can_manage_templates(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."can_manage_templates"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  )
$$;


--
-- Name: can_manage_wallpaper(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."can_manage_wallpaper"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;


--
-- Name: can_read_templates(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."can_read_templates"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'technician')
  )
$$;


--
-- Name: generate_patient_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."generate_patient_id"() RETURNS "text"
    LANGUAGE "plpgsql"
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


--
-- Name: get_user_role("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."get_user_role"("uid" "uuid") RETURNS "public"."user_role"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT role FROM public.profiles WHERE id = uid;
$$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


--
-- Name: is_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;


--
-- Name: is_staff(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."is_staff"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid()
  );
$$;


--
-- Name: save_treatment_with_inventory("jsonb", "jsonb", "uuid", "text", "uuid", "uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."save_treatment_with_inventory"("p_treatment" "jsonb", "p_medicines" "jsonb", "p_other_payment_id" "uuid" DEFAULT NULL::"uuid", "p_patient_name" "text" DEFAULT ''::"text", "p_user_id" "uuid" DEFAULT NULL::"uuid", "p_branch_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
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


--
-- Name: set_bill_number(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."set_bill_number"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  seq_num int;
BEGIN
  seq_num := nextval('bill_seq');
  NEW.bill_number := 'BILL-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::text, 4, '0');
  RETURN NEW;
END;
$$;


--
-- Name: set_branch_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."set_branch_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;


--
-- Name: set_expense_categories_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."set_expense_categories_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;


--
-- Name: set_patient_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."set_patient_id"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  IF NEW.patient_id IS NULL OR NEW.patient_id = '' THEN
    NEW.patient_id := public.generate_patient_id();
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;


--
-- Name: update_lab_settings_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."update_lab_settings_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;


SET default_tablespace = '';

SET default_table_access_method = "heap";

--
-- Name: backup_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."backup_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "triggered_by" "text" DEFAULT 'manual'::"text" NOT NULL,
    "destination" "text" DEFAULT 'local'::"text" NOT NULL,
    "file_name" "text" NOT NULL,
    "file_size" bigint,
    "storage_path" "text",
    "tables_count" integer,
    "row_count" integer,
    "status" "text" DEFAULT 'success'::"text" NOT NULL,
    "error_msg" "text",
    "encrypted" boolean DEFAULT true NOT NULL,
    "metadata" "jsonb"
);


--
-- Name: bill_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS "public"."bill_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: bills; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."bills" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "bill_number" "text" NOT NULL,
    "patient_id" "uuid" NOT NULL,
    "total_amount" numeric(10,2) DEFAULT 0 NOT NULL,
    "payment_status" "text" DEFAULT 'paid'::"text" NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "branch_id" "uuid",
    CONSTRAINT "bills_payment_status_check" CHECK (("payment_status" = ANY (ARRAY['paid'::"text", 'pending'::"text", 'cancelled'::"text"])))
);


--
-- Name: branches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."branches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "code" "text" NOT NULL,
    "address" "text",
    "phone" "text",
    "email" "text",
    "manager_name" "text",
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "is_main" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: debt_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."debt_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "debt_id" "uuid" NOT NULL,
    "amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "payment_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "notes" "text",
    "other_payment_id" "uuid",
    "created_by" "uuid",
    "branch_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"()
);


--
-- Name: drug_sale_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."drug_sale_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "drug_sale_id" "uuid" NOT NULL,
    "drug_name" "text" NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "unit_price" numeric(12,2) DEFAULT 0 NOT NULL,
    "total_price" numeric(12,2) GENERATED ALWAYS AS ((("quantity")::numeric * "unit_price")) STORED,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "drug_sale_items_quantity_check" CHECK (("quantity" > 0)),
    CONSTRAINT "drug_sale_items_unit_price_check" CHECK (("unit_price" >= (0)::numeric))
);


--
-- Name: drug_sales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."drug_sales" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sale_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "patient_id" "uuid",
    "patient_name" "text" NOT NULL,
    "total_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "notes" "text",
    "branch_id" "uuid",
    "created_by" "uuid",
    "payment_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"()
);


--
-- Name: expense_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."expense_categories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: expenses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."expenses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "category" "text" NOT NULL,
    "description" "text" NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "expense_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "branch_id" "uuid",
    CONSTRAINT "expenses_amount_check" CHECK (("amount" >= (0)::numeric))
);


--
-- Name: google_drive_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."google_drive_tokens" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "access_token" "text" NOT NULL,
    "refresh_token" "text" NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "folder_id" "text",
    "email" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: injection_doses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."injection_doses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "patient_injection_id" "uuid" NOT NULL,
    "dose_number" integer NOT NULL,
    "completed" boolean DEFAULT false NOT NULL,
    "date_given" "date",
    "time_given" "text",
    "technician_name" "text",
    "notes" "text",
    "branch_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "scheduled_date" "date",
    "scheduled_time" "text",
    "scheduled_datetime" timestamp with time zone
);


--
-- Name: inventory_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."inventory_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "branch_id" "uuid",
    "category" "text" NOT NULL,
    "name" "text" NOT NULL,
    "brand" "text",
    "unit" "text" NOT NULL,
    "supplier" "text",
    "buying_price" numeric(12,2) DEFAULT 0 NOT NULL,
    "selling_price" numeric(12,2) DEFAULT 0 NOT NULL,
    "batch_number" "text",
    "expiry_date" "date",
    "min_stock" integer DEFAULT 0 NOT NULL,
    "current_stock" integer DEFAULT 0 NOT NULL,
    "photo_url" "text",
    "barcode" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "discount_type" "text" DEFAULT 'percent'::"text",
    "discount_value" numeric(12,2) DEFAULT 0 NOT NULL,
    "final_price" numeric(12,2) DEFAULT 0 NOT NULL,
    "pieces_per_unit" integer DEFAULT 1,
    CONSTRAINT "inventory_items_category_check" CHECK (("category" = ANY (ARRAY['kits'::"text", 'reagents'::"text", 'test_strips'::"text", 'medicines'::"text", 'consumables'::"text"]))),
    CONSTRAINT "inventory_items_discount_type_check" CHECK (("discount_type" = ANY (ARRAY['percent'::"text", 'fixed'::"text"]))),
    CONSTRAINT "inventory_items_unit_check" CHECK (("unit" = ANY (ARRAY['box'::"text", 'bottle'::"text", 'pack'::"text", 'vial'::"text", 'strip'::"text", 'test'::"text", 'piece'::"text"])))
);


--
-- Name: inventory_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."inventory_transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "inventory_item_id" "uuid",
    "medicine_name" "text" NOT NULL,
    "quantity_dispensed" integer NOT NULL,
    "previous_stock" integer NOT NULL,
    "remaining_stock" integer NOT NULL,
    "dispensed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "patient_name" "text",
    "treatment_payment_id" "uuid",
    "dispensed_by" "uuid",
    "branch_id" "uuid",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "inventory_transactions_quantity_dispensed_check" CHECK (("quantity_dispensed" > 0))
);


--
-- Name: lab_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."lab_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "branch_id" "uuid",
    "lab_name" "text",
    "branch_name" "text",
    "motto" "text",
    "phone1" "text",
    "phone2" "text",
    "email" "text",
    "address" "text",
    "po_box" "text",
    "region" "text",
    "district" "text",
    "license_number" "text",
    "registration_number" "text",
    "tin_number" "text",
    "branch_manager" "text",
    "logo_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: medicine_doses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."medicine_doses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "record_id" "uuid" NOT NULL,
    "dose_number" integer NOT NULL,
    "scheduled_at" timestamp with time zone NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "given_at" timestamp with time zone,
    "given_by" "uuid",
    "notes" "text",
    "branch_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "medicine_doses_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'given'::"text", 'missed'::"text"])))
);


--
-- Name: medicine_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."medicine_records" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "patient_id" "uuid",
    "branch_id" "uuid",
    "payment_id" "uuid",
    "medicine_name" "text" NOT NULL,
    "quantity_issued" integer DEFAULT 1 NOT NULL,
    "status" "text" DEFAULT 'in_progress'::"text" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "route" "text" DEFAULT 'Oral'::"text" NOT NULL,
    "frequency" "text" DEFAULT 'OD'::"text" NOT NULL,
    "duration" integer DEFAULT 1 NOT NULL,
    "start_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "custom_freq" "text",
    "patient_phone" "text",
    "patient_type" "text" DEFAULT 'registered'::"text" NOT NULL,
    "walkin_name" "text",
    "walkin_phone" "text",
    "walkin_sex" "text",
    "walkin_age" "text",
    "walkin_address" "text",
    CONSTRAINT "medicine_records_patient_type_check" CHECK (("patient_type" = ANY (ARRAY['registered'::"text", 'walk_in'::"text"]))),
    CONSTRAINT "medicine_records_status_check" CHECK (("status" = ANY (ARRAY['in_progress'::"text", 'completed'::"text"])))
);


--
-- Name: notification_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."notification_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "beem_api_key" "text",
    "beem_secret_key" "text",
    "beem_sender_id" "text" DEFAULT 'ILAKIZA'::"text",
    "wa_token" "text",
    "wa_phone_number_id" "text",
    "low_balance_threshold" numeric DEFAULT 100,
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "updated_by" "uuid"
);


--
-- Name: notification_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."notification_templates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "type" "text" NOT NULL,
    "name" "text" NOT NULL,
    "body" "text" NOT NULL,
    "is_default" boolean DEFAULT false NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "notification_templates_type_check" CHECK (("type" = ANY (ARRAY['sms'::"text", 'whatsapp'::"text"])))
);


--
-- Name: offline_sync_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."offline_sync_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "synced_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "user_id" "uuid",
    "username" "text",
    "table_name" "text" NOT NULL,
    "operation" "text" NOT NULL,
    "row_id" "text" NOT NULL,
    "status" "text" NOT NULL,
    "error_message" "text",
    "payload_size" integer,
    "retries" integer DEFAULT 0 NOT NULL,
    "device_info" "text",
    CONSTRAINT "offline_sync_logs_operation_check" CHECK (("operation" = ANY (ARRAY['insert'::"text", 'update'::"text", 'delete'::"text"]))),
    CONSTRAINT "offline_sync_logs_status_check" CHECK (("status" = ANY (ARRAY['success'::"text", 'failed'::"text", 'dropped'::"text"])))
);


--
-- Name: other_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."other_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "payer_name" "text" NOT NULL,
    "service_type" "text" NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "payment_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "branch_id" "uuid",
    CONSTRAINT "other_payments_amount_check" CHECK (("amount" >= (0)::numeric))
);


--
-- Name: patient_debts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."patient_debts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "treatment_payment_id" "uuid" NOT NULL,
    "patient_id" "uuid",
    "patient_name" "text" NOT NULL,
    "patient_ref_id" "text",
    "original_balance" numeric(12,2) DEFAULT 0 NOT NULL,
    "amount_cleared" numeric(12,2) DEFAULT 0 NOT NULL,
    "remaining_balance" numeric(12,2) GENERATED ALWAYS AS (("original_balance" - "amount_cleared")) STORED,
    "status" "text" DEFAULT 'outstanding'::"text" NOT NULL,
    "branch_id" "uuid",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "patient_debts_status_check" CHECK (("status" = ANY (ARRAY['outstanding'::"text", 'partial'::"text", 'settled'::"text"])))
);


--
-- Name: patient_injections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."patient_injections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "treatment_payment_id" "uuid" NOT NULL,
    "patient_id" "uuid",
    "patient_name" "text" NOT NULL,
    "patient_phone" "text",
    "branch_id" "uuid",
    "injection_name" "text" NOT NULL,
    "total_prescribed" integer DEFAULT 1 NOT NULL,
    "injections_given" integer DEFAULT 0 NOT NULL,
    "next_injection_date" "date",
    "completed" boolean DEFAULT false NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "remaining_injections" integer GENERATED ALWAYS AS (GREATEST(("total_prescribed" - "injections_given"), 0)) STORED,
    "strength" "text",
    "route" "text",
    "frequency" "text",
    "total_treatment_days" integer,
    "next_dose_time" "text",
    "first_dose_date" "date",
    "first_dose_time" "text",
    "first_dose_datetime" timestamp with time zone
);


--
-- Name: patient_notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."patient_notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "patient_id" "uuid" NOT NULL,
    "order_id" "uuid",
    "type" "text" NOT NULL,
    "phone" "text" NOT NULL,
    "message" "text" NOT NULL,
    "has_attachment" boolean DEFAULT false NOT NULL,
    "delivery_status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "error_message" "text",
    "sent_by" "uuid",
    "sent_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "patient_notifications_delivery_status_check" CHECK (("delivery_status" = ANY (ARRAY['pending'::"text", 'sent'::"text", 'delivered'::"text", 'failed'::"text"]))),
    CONSTRAINT "patient_notifications_type_check" CHECK (("type" = ANY (ARRAY['sms'::"text", 'whatsapp'::"text"])))
);


--
-- Name: patient_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS "public"."patient_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: patients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."patients" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "patient_id" "text" NOT NULL,
    "full_name" "text" NOT NULL,
    "phone" "text",
    "date_of_birth" "date",
    "gender" "text",
    "address" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "age_value" integer,
    "age_unit" "text" DEFAULT 'Years'::"text" NOT NULL,
    "branch_id" "uuid",
    CONSTRAINT "patients_age_unit_check" CHECK (("age_unit" = ANY (ARRAY['Years'::"text", 'Months'::"text", 'Days'::"text"]))),
    CONSTRAINT "patients_gender_check" CHECK (("gender" = ANY (ARRAY['male'::"text", 'female'::"text", 'other'::"text"])))
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "username" "text" NOT NULL,
    "email" "text",
    "full_name" "text",
    "role" "public"."user_role" DEFAULT 'technician'::"public"."user_role" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "branch_id" "uuid"
);


--
-- Name: report_archive; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."report_archive" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "report_type" "text" NOT NULL,
    "report_label" "text" NOT NULL,
    "date_from" "date" NOT NULL,
    "date_to" "date" NOT NULL,
    "generated_by" "uuid",
    "generated_by_name" "text",
    "row_count" integer DEFAULT 0 NOT NULL,
    "file_name" "text" NOT NULL,
    "file_format" "text" NOT NULL,
    "file_size" integer DEFAULT 0 NOT NULL,
    "storage_path" "text",
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: result_notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."result_notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "test_order_id" "uuid",
    "patient_id" "uuid" NOT NULL,
    "patient_name" "text" NOT NULL,
    "patient_ref" "text" NOT NULL,
    "test_name" "text" NOT NULL,
    "result_value" "text" NOT NULL,
    "result_notes" "text",
    "result_unit" "text",
    "result_ref_range" "text",
    "entered_by_name" "text",
    "is_read" boolean DEFAULT false NOT NULL,
    "read_by" "uuid",
    "read_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: staff; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."staff" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "full_name" "text" NOT NULL,
    "registration_number" "text",
    "phone" "text",
    "email" "text",
    "role" "text" DEFAULT 'technician'::"text" NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "license_number" "text",
    "department" "text",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "user_id" "uuid"
);


--
-- Name: TABLE "staff"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."staff" IS 'Lab staff / technicians directory';


--
-- Name: stock_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."stock_movements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "item_id" "uuid" NOT NULL,
    "branch_id" "uuid",
    "movement_type" "text" NOT NULL,
    "quantity" integer NOT NULL,
    "reason" "text",
    "reference_id" "uuid",
    "reference_type" "text",
    "performed_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "stock_movements_movement_type_check" CHECK (("movement_type" = ANY (ARRAY['added'::"text", 'used'::"text", 'removed'::"text", 'adjusted'::"text", 'expired'::"text"])))
);


--
-- Name: technician_signatures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."technician_signatures" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "storage_path" "text" NOT NULL,
    "public_url" "text" NOT NULL,
    "file_name" "text" NOT NULL,
    "file_size" integer NOT NULL,
    "mime_type" "text" NOT NULL,
    "uploaded_by" "uuid",
    "uploaded_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL
);


--
-- Name: test_consumption_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."test_consumption_rules" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "branch_id" "uuid",
    "test_name" "text" NOT NULL,
    "inventory_item_id" "uuid" NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "auto_created" boolean DEFAULT false NOT NULL,
    CONSTRAINT "test_consumption_rules_quantity_check" CHECK (("quantity" > 0))
);


--
-- Name: test_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."test_orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "patient_id" "uuid" NOT NULL,
    "bill_id" "uuid",
    "test_type_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "ordered_price" numeric(10,2) DEFAULT 0 NOT NULL,
    "ordered_by" "uuid",
    "ordered_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "result_value" "text",
    "result_notes" "text",
    "result_entered_by" "uuid",
    "result_entered_at" timestamp with time zone,
    "branch_id" "uuid",
    CONSTRAINT "test_orders_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'in_progress'::"text", 'completed'::"text", 'cancelled'::"text"])))
);


--
-- Name: test_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."test_types" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "category" "text",
    "price" numeric(10,2) DEFAULT 0 NOT NULL,
    "unit" "text",
    "reference_range" "text",
    "description" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: treatment_medicines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."treatment_medicines" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "treatment_payment_id" "uuid" NOT NULL,
    "medicine_name" "text" NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "dose_per_time" "text",
    "frequency" "text",
    "duration_days" integer,
    "total_doses" integer,
    "route" "text",
    "branch_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "strength" "text",
    "instructions" "text"
);


--
-- Name: treatment_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."treatment_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "payment_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "patient_id" "uuid",
    "patient_name" "text" NOT NULL,
    "patient_ref_id" "text",
    "service_type" "text" DEFAULT ''::"text" NOT NULL,
    "lab_tests" "text" DEFAULT ''::"text",
    "medicines" "text" DEFAULT ''::"text",
    "total_cost" numeric(12,2) DEFAULT 0 NOT NULL,
    "amount_paid" numeric(12,2) DEFAULT 0 NOT NULL,
    "balance" numeric(12,2) GENERATED ALWAYS AS (("total_cost" - "amount_paid")) STORED,
    "payment_status" "text" DEFAULT 'partial_payment'::"text" NOT NULL,
    "notes" "text",
    "branch_id" "uuid",
    "created_by" "uuid",
    "other_payment_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "diagnosis" "text",
    "treatment_given" "text",
    "clinical_notes" "text",
    "patient_phone" "text",
    CONSTRAINT "treatment_payments_payment_status_check" CHECK (("payment_status" = ANY (ARRAY['fully_paid'::"text", 'partial_payment'::"text", 'no_debt'::"text"])))
);


--
-- Name: wallpaper_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE IF NOT EXISTS "public"."wallpaper_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "screen_key" "text" NOT NULL,
    "image_url" "text",
    "opacity" integer DEFAULT 100 NOT NULL,
    "dark_overlay" boolean DEFAULT false NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid",
    CONSTRAINT "wallpaper_settings_opacity_check" CHECK ((("opacity" >= 10) AND ("opacity" <= 100)))
);


--
-- Name: backup_history backup_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'backup_history_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'backup_history'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."backup_history"
    ADD CONSTRAINT "backup_history_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: bills bills_bill_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'bills_bill_number_key'
      AND n.nspname = 'public'
      AND c.relname = 'bills'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."bills"
    ADD CONSTRAINT "bills_bill_number_key" UNIQUE ("bill_number");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: bills bills_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'bills_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'bills'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."bills"
    ADD CONSTRAINT "bills_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: branches branches_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'branches_code_key'
      AND n.nspname = 'public'
      AND c.relname = 'branches'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."branches"
    ADD CONSTRAINT "branches_code_key" UNIQUE ("code");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: branches branches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'branches_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'branches'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."branches"
    ADD CONSTRAINT "branches_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: debt_payments debt_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'debt_payments_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'debt_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."debt_payments"
    ADD CONSTRAINT "debt_payments_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: drug_sale_items drug_sale_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'drug_sale_items_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'drug_sale_items'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."drug_sale_items"
    ADD CONSTRAINT "drug_sale_items_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: drug_sales drug_sales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'drug_sales_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'drug_sales'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."drug_sales"
    ADD CONSTRAINT "drug_sales_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expense_categories expense_categories_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'expense_categories_name_key'
      AND n.nspname = 'public'
      AND c.relname = 'expense_categories'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."expense_categories"
    ADD CONSTRAINT "expense_categories_name_key" UNIQUE ("name");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expense_categories expense_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'expense_categories_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'expense_categories'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."expense_categories"
    ADD CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expenses expenses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'expenses_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'expenses'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."expenses"
    ADD CONSTRAINT "expenses_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: google_drive_tokens google_drive_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'google_drive_tokens_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'google_drive_tokens'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."google_drive_tokens"
    ADD CONSTRAINT "google_drive_tokens_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: google_drive_tokens google_drive_tokens_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'google_drive_tokens_user_id_key'
      AND n.nspname = 'public'
      AND c.relname = 'google_drive_tokens'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."google_drive_tokens"
    ADD CONSTRAINT "google_drive_tokens_user_id_key" UNIQUE ("user_id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: injection_doses injection_doses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'injection_doses_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'injection_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."injection_doses"
    ADD CONSTRAINT "injection_doses_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_items inventory_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'inventory_items_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_items'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."inventory_items"
    ADD CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_transactions inventory_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'inventory_transactions_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_transactions'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."inventory_transactions"
    ADD CONSTRAINT "inventory_transactions_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: lab_settings lab_settings_branch_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'lab_settings_branch_unique'
      AND n.nspname = 'public'
      AND c.relname = 'lab_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."lab_settings"
    ADD CONSTRAINT "lab_settings_branch_unique" UNIQUE ("branch_id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: lab_settings lab_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'lab_settings_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'lab_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."lab_settings"
    ADD CONSTRAINT "lab_settings_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_doses medicine_doses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'medicine_doses_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."medicine_doses"
    ADD CONSTRAINT "medicine_doses_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_records medicine_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'medicine_records_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_records'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."medicine_records"
    ADD CONSTRAINT "medicine_records_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: notification_settings notification_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'notification_settings_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'notification_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."notification_settings"
    ADD CONSTRAINT "notification_settings_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: notification_templates notification_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'notification_templates_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'notification_templates'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."notification_templates"
    ADD CONSTRAINT "notification_templates_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: offline_sync_logs offline_sync_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'offline_sync_logs_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'offline_sync_logs'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."offline_sync_logs"
    ADD CONSTRAINT "offline_sync_logs_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: other_payments other_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'other_payments_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'other_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."other_payments"
    ADD CONSTRAINT "other_payments_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_debts patient_debts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_debts_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_debts'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_debts"
    ADD CONSTRAINT "patient_debts_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_injections patient_injections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_injections_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_injections'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_injections"
    ADD CONSTRAINT "patient_injections_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_notifications patient_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_notifications_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_notifications"
    ADD CONSTRAINT "patient_notifications_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patients patients_patient_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patients_patient_id_key'
      AND n.nspname = 'public'
      AND c.relname = 'patients'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patients"
    ADD CONSTRAINT "patients_patient_id_key" UNIQUE ("patient_id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patients patients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patients_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'patients'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patients"
    ADD CONSTRAINT "patients_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: profiles profiles_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'profiles_email_key'
      AND n.nspname = 'public'
      AND c.relname = 'profiles'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_email_key" UNIQUE ("email");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'profiles_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'profiles'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: profiles profiles_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'profiles_username_key'
      AND n.nspname = 'public'
      AND c.relname = 'profiles'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_username_key" UNIQUE ("username");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: report_archive report_archive_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'report_archive_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'report_archive'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."report_archive"
    ADD CONSTRAINT "report_archive_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: result_notifications result_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'result_notifications_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'result_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."result_notifications"
    ADD CONSTRAINT "result_notifications_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: staff staff_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'staff_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'staff'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."staff"
    ADD CONSTRAINT "staff_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: staff staff_registration_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'staff_registration_number_key'
      AND n.nspname = 'public'
      AND c.relname = 'staff'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."staff"
    ADD CONSTRAINT "staff_registration_number_key" UNIQUE ("registration_number");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: stock_movements stock_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'stock_movements_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'stock_movements'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."stock_movements"
    ADD CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: technician_signatures technician_signatures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'technician_signatures_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'technician_signatures'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."technician_signatures"
    ADD CONSTRAINT "technician_signatures_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_consumption_rules test_consumption_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_consumption_rules_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_consumption_rules'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_consumption_rules"
    ADD CONSTRAINT "test_consumption_rules_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_orders test_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_orders_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_orders'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_orders"
    ADD CONSTRAINT "test_orders_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_types test_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_types_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_types'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_types"
    ADD CONSTRAINT "test_types_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: treatment_medicines treatment_medicines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'treatment_medicines_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'treatment_medicines'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."treatment_medicines"
    ADD CONSTRAINT "treatment_medicines_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: treatment_payments treatment_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'treatment_payments_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'treatment_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."treatment_payments"
    ADD CONSTRAINT "treatment_payments_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: wallpaper_settings wallpaper_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'wallpaper_settings_pkey'
      AND n.nspname = 'public'
      AND c.relname = 'wallpaper_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."wallpaper_settings"
    ADD CONSTRAINT "wallpaper_settings_pkey" PRIMARY KEY ("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: wallpaper_settings wallpaper_settings_screen_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'wallpaper_settings_screen_key_key'
      AND n.nspname = 'public'
      AND c.relname = 'wallpaper_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."wallpaper_settings"
    ADD CONSTRAINT "wallpaper_settings_screen_key_key" UNIQUE ("screen_key");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: backup_history_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "backup_history_created_at_idx" ON "public"."backup_history" USING "btree" ("created_at" DESC);


--
-- Name: idx_bills_branch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_bills_branch_id" ON "public"."bills" USING "btree" ("branch_id");


--
-- Name: idx_consumption_rules_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_consumption_rules_branch" ON "public"."test_consumption_rules" USING "btree" ("branch_id");


--
-- Name: idx_consumption_rules_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_consumption_rules_item" ON "public"."test_consumption_rules" USING "btree" ("inventory_item_id");


--
-- Name: idx_consumption_rules_test_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_consumption_rules_test_name" ON "public"."test_consumption_rules" USING "btree" ("lower"("test_name"));


--
-- Name: idx_drug_sale_items_sale; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_drug_sale_items_sale" ON "public"."drug_sale_items" USING "btree" ("drug_sale_id");


--
-- Name: idx_drug_sales_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_drug_sales_branch" ON "public"."drug_sales" USING "btree" ("branch_id");


--
-- Name: idx_drug_sales_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_drug_sales_date" ON "public"."drug_sales" USING "btree" ("sale_date");


--
-- Name: idx_drug_sales_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_drug_sales_patient" ON "public"."drug_sales" USING "btree" ("patient_id");


--
-- Name: idx_expenses_branch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_expenses_branch_id" ON "public"."expenses" USING "btree" ("branch_id");


--
-- Name: idx_expenses_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_expenses_category" ON "public"."expenses" USING "btree" ("category");


--
-- Name: idx_expenses_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_expenses_date" ON "public"."expenses" USING "btree" ("expense_date" DESC);


--
-- Name: idx_injection_doses_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_injection_doses_branch" ON "public"."injection_doses" USING "btree" ("branch_id");


--
-- Name: idx_injection_doses_branch_scheduled; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_injection_doses_branch_scheduled" ON "public"."injection_doses" USING "btree" ("branch_id", "scheduled_datetime", "completed");


--
-- Name: idx_injection_doses_completed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_injection_doses_completed" ON "public"."injection_doses" USING "btree" ("completed");


--
-- Name: idx_injection_doses_date_given; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_injection_doses_date_given" ON "public"."injection_doses" USING "btree" ("date_given");


--
-- Name: idx_injection_doses_injection_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_injection_doses_injection_id" ON "public"."injection_doses" USING "btree" ("patient_injection_id");


--
-- Name: idx_injection_doses_scheduled; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_injection_doses_scheduled" ON "public"."injection_doses" USING "btree" ("scheduled_datetime", "completed");


--
-- Name: idx_inv_tx_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_inv_tx_branch" ON "public"."inventory_transactions" USING "btree" ("branch_id");


--
-- Name: idx_inv_tx_dispensed_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_inv_tx_dispensed_at" ON "public"."inventory_transactions" USING "btree" ("dispensed_at" DESC);


--
-- Name: idx_inv_tx_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_inv_tx_item" ON "public"."inventory_transactions" USING "btree" ("inventory_item_id");


--
-- Name: idx_inv_tx_treatment; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_inv_tx_treatment" ON "public"."inventory_transactions" USING "btree" ("treatment_payment_id");


--
-- Name: idx_inventory_items_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_inventory_items_branch" ON "public"."inventory_items" USING "btree" ("branch_id");


--
-- Name: idx_inventory_items_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_inventory_items_category" ON "public"."inventory_items" USING "btree" ("category");


--
-- Name: idx_inventory_items_expiry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_inventory_items_expiry" ON "public"."inventory_items" USING "btree" ("expiry_date");


--
-- Name: idx_medicine_doses_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_medicine_doses_branch" ON "public"."medicine_doses" USING "btree" ("branch_id");


--
-- Name: idx_medicine_doses_record; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_medicine_doses_record" ON "public"."medicine_doses" USING "btree" ("record_id");


--
-- Name: idx_medicine_doses_sched; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_medicine_doses_sched" ON "public"."medicine_doses" USING "btree" ("scheduled_at");


--
-- Name: idx_medicine_doses_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_medicine_doses_status" ON "public"."medicine_doses" USING "btree" ("status");


--
-- Name: idx_medicine_records_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_medicine_records_branch" ON "public"."medicine_records" USING "btree" ("branch_id");


--
-- Name: idx_other_payments_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_other_payments_date" ON "public"."other_payments" USING "btree" ("payment_date" DESC);


--
-- Name: idx_other_payments_payer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_other_payments_payer" ON "public"."other_payments" USING "btree" ("payer_name");


--
-- Name: idx_patient_injections_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_patient_injections_branch" ON "public"."patient_injections" USING "btree" ("branch_id");


--
-- Name: idx_patient_injections_next_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_patient_injections_next_date" ON "public"."patient_injections" USING "btree" ("next_injection_date");


--
-- Name: idx_patient_injections_tp; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_patient_injections_tp" ON "public"."patient_injections" USING "btree" ("treatment_payment_id");


--
-- Name: idx_patients_branch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_patients_branch_id" ON "public"."patients" USING "btree" ("branch_id");


--
-- Name: idx_payments_branch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_payments_branch_id" ON "public"."other_payments" USING "btree" ("branch_id");


--
-- Name: idx_pd_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_pd_branch" ON "public"."patient_debts" USING "btree" ("branch_id");


--
-- Name: idx_pd_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_pd_patient" ON "public"."patient_debts" USING "btree" ("patient_id");


--
-- Name: idx_pd_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_pd_status" ON "public"."patient_debts" USING "btree" ("status");


--
-- Name: idx_profiles_branch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_profiles_branch_id" ON "public"."profiles" USING "btree" ("branch_id");


--
-- Name: idx_staff_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_staff_created_at" ON "public"."staff" USING "btree" ("created_at" DESC);


--
-- Name: idx_staff_department; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_staff_department" ON "public"."staff" USING "btree" ("department");


--
-- Name: idx_staff_role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_staff_role" ON "public"."staff" USING "btree" ("role");


--
-- Name: idx_staff_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_staff_status" ON "public"."staff" USING "btree" ("status");


--
-- Name: idx_stock_movements_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_stock_movements_branch" ON "public"."stock_movements" USING "btree" ("branch_id");


--
-- Name: idx_stock_movements_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_stock_movements_created" ON "public"."stock_movements" USING "btree" ("created_at" DESC);


--
-- Name: idx_stock_movements_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_stock_movements_item" ON "public"."stock_movements" USING "btree" ("item_id");


--
-- Name: idx_sync_logs_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_sync_logs_status" ON "public"."offline_sync_logs" USING "btree" ("status");


--
-- Name: idx_sync_logs_synced_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_sync_logs_synced_at" ON "public"."offline_sync_logs" USING "btree" ("synced_at" DESC);


--
-- Name: idx_sync_logs_table_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_sync_logs_table_name" ON "public"."offline_sync_logs" USING "btree" ("table_name");


--
-- Name: idx_sync_logs_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_sync_logs_user_id" ON "public"."offline_sync_logs" USING "btree" ("user_id");


--
-- Name: idx_test_orders_branch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_test_orders_branch_id" ON "public"."test_orders" USING "btree" ("branch_id");


--
-- Name: idx_tp_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_tp_branch" ON "public"."treatment_payments" USING "btree" ("branch_id");


--
-- Name: idx_tp_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_tp_date" ON "public"."treatment_payments" USING "btree" ("payment_date");


--
-- Name: idx_tp_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_tp_patient" ON "public"."treatment_payments" USING "btree" ("patient_id");


--
-- Name: idx_tp_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_tp_status" ON "public"."treatment_payments" USING "btree" ("payment_status");


--
-- Name: idx_treatment_medicines_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_treatment_medicines_branch" ON "public"."treatment_medicines" USING "btree" ("branch_id");


--
-- Name: idx_treatment_medicines_tp; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "idx_treatment_medicines_tp" ON "public"."treatment_medicines" USING "btree" ("treatment_payment_id");


--
-- Name: medicine_records_branch_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "medicine_records_branch_idx" ON "public"."medicine_records" USING "btree" ("branch_id");


--
-- Name: medicine_records_patient_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "medicine_records_patient_idx" ON "public"."medicine_records" USING "btree" ("patient_id");


--
-- Name: medicine_records_walkin_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "medicine_records_walkin_name_idx" ON "public"."medicine_records" USING "btree" ("walkin_name") WHERE ("walkin_name" IS NOT NULL);


--
-- Name: notification_templates_default_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS "notification_templates_default_unique" ON "public"."notification_templates" USING "btree" ("type") WHERE ("is_default" = true);


--
-- Name: patient_notifications_patient_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "patient_notifications_patient_id_idx" ON "public"."patient_notifications" USING "btree" ("patient_id");


--
-- Name: patient_notifications_sent_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "patient_notifications_sent_at_idx" ON "public"."patient_notifications" USING "btree" ("sent_at" DESC);


--
-- Name: patient_notifications_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "patient_notifications_status_idx" ON "public"."patient_notifications" USING "btree" ("delivery_status");


--
-- Name: patient_notifications_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "patient_notifications_type_idx" ON "public"."patient_notifications" USING "btree" ("type");


--
-- Name: report_archive_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "report_archive_created_idx" ON "public"."report_archive" USING "btree" ("created_at" DESC);


--
-- Name: report_archive_generated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "report_archive_generated_idx" ON "public"."report_archive" USING "btree" ("generated_by");


--
-- Name: report_archive_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "report_archive_type_idx" ON "public"."report_archive" USING "btree" ("report_type");


--
-- Name: result_notifications_is_read_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "result_notifications_is_read_idx" ON "public"."result_notifications" USING "btree" ("is_read", "created_at" DESC);


--
-- Name: result_notifications_patient_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX IF NOT EXISTS "result_notifications_patient_idx" ON "public"."result_notifications" USING "btree" ("patient_id");


--
-- Name: technician_signatures_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS "technician_signatures_active_idx" ON "public"."technician_signatures" USING "btree" ("is_active") WHERE ("is_active" = true);


--
-- Name: bills before_insert_bill; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "before_insert_bill" BEFORE INSERT ON "public"."bills" FOR EACH ROW EXECUTE FUNCTION "public"."set_bill_number"();


--
-- Name: patients before_insert_patient; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "before_insert_patient" BEFORE INSERT ON "public"."patients" FOR EACH ROW EXECUTE FUNCTION "public"."set_patient_id"();


--
-- Name: branches branches_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "branches_updated_at" BEFORE UPDATE ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "public"."set_branch_updated_at"();


--
-- Name: medicine_records medicine_records_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "medicine_records_updated_at" BEFORE UPDATE ON "public"."medicine_records" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


--
-- Name: staff staff_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "staff_updated_at" BEFORE UPDATE ON "public"."staff" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


--
-- Name: expense_categories trg_expense_categories_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "trg_expense_categories_updated_at" BEFORE UPDATE ON "public"."expense_categories" FOR EACH ROW EXECUTE FUNCTION "public"."set_expense_categories_updated_at"();


--
-- Name: expenses trg_expenses_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "trg_expenses_updated_at" BEFORE UPDATE ON "public"."expenses" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


--
-- Name: inventory_items trg_inventory_items_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "trg_inventory_items_updated_at" BEFORE UPDATE ON "public"."inventory_items" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();


--
-- Name: lab_settings trg_lab_settings_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "trg_lab_settings_updated_at" BEFORE UPDATE ON "public"."lab_settings" FOR EACH ROW EXECUTE FUNCTION "public"."update_lab_settings_updated_at"();


--
-- Name: other_payments trg_other_payments_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "trg_other_payments_updated_at" BEFORE UPDATE ON "public"."other_payments" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


--
-- Name: test_consumption_rules update_consumption_rules_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE OR REPLACE TRIGGER "update_consumption_rules_updated_at" BEFORE UPDATE ON "public"."test_consumption_rules" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();


--
-- Name: bills bills_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'bills_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'bills'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."bills"
    ADD CONSTRAINT "bills_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: bills bills_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'bills_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'bills'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."bills"
    ADD CONSTRAINT "bills_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: bills bills_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'bills_patient_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'bills'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."bills"
    ADD CONSTRAINT "bills_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: debt_payments debt_payments_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'debt_payments_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'debt_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."debt_payments"
    ADD CONSTRAINT "debt_payments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: debt_payments debt_payments_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'debt_payments_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'debt_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."debt_payments"
    ADD CONSTRAINT "debt_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: debt_payments debt_payments_debt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'debt_payments_debt_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'debt_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."debt_payments"
    ADD CONSTRAINT "debt_payments_debt_id_fkey" FOREIGN KEY ("debt_id") REFERENCES "public"."patient_debts"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: debt_payments debt_payments_other_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'debt_payments_other_payment_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'debt_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."debt_payments"
    ADD CONSTRAINT "debt_payments_other_payment_id_fkey" FOREIGN KEY ("other_payment_id") REFERENCES "public"."other_payments"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: drug_sale_items drug_sale_items_drug_sale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'drug_sale_items_drug_sale_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'drug_sale_items'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."drug_sale_items"
    ADD CONSTRAINT "drug_sale_items_drug_sale_id_fkey" FOREIGN KEY ("drug_sale_id") REFERENCES "public"."drug_sales"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: drug_sales drug_sales_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'drug_sales_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'drug_sales'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."drug_sales"
    ADD CONSTRAINT "drug_sales_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: drug_sales drug_sales_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'drug_sales_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'drug_sales'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."drug_sales"
    ADD CONSTRAINT "drug_sales_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: drug_sales drug_sales_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'drug_sales_patient_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'drug_sales'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."drug_sales"
    ADD CONSTRAINT "drug_sales_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: drug_sales drug_sales_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'drug_sales_payment_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'drug_sales'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."drug_sales"
    ADD CONSTRAINT "drug_sales_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."other_payments"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expense_categories expense_categories_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'expense_categories_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'expense_categories'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."expense_categories"
    ADD CONSTRAINT "expense_categories_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expense_categories expense_categories_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'expense_categories_updated_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'expense_categories'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."expense_categories"
    ADD CONSTRAINT "expense_categories_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expenses expenses_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'expenses_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'expenses'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."expenses"
    ADD CONSTRAINT "expenses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expenses expenses_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'expenses_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'expenses'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."expenses"
    ADD CONSTRAINT "expenses_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: google_drive_tokens google_drive_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'google_drive_tokens_user_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'google_drive_tokens'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."google_drive_tokens"
    ADD CONSTRAINT "google_drive_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: injection_doses injection_doses_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'injection_doses_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'injection_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."injection_doses"
    ADD CONSTRAINT "injection_doses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: injection_doses injection_doses_patient_injection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'injection_doses_patient_injection_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'injection_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."injection_doses"
    ADD CONSTRAINT "injection_doses_patient_injection_id_fkey" FOREIGN KEY ("patient_injection_id") REFERENCES "public"."patient_injections"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_items inventory_items_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'inventory_items_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_items'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."inventory_items"
    ADD CONSTRAINT "inventory_items_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_items inventory_items_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'inventory_items_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_items'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."inventory_items"
    ADD CONSTRAINT "inventory_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_transactions inventory_transactions_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'inventory_transactions_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_transactions'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."inventory_transactions"
    ADD CONSTRAINT "inventory_transactions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_transactions inventory_transactions_dispensed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'inventory_transactions_dispensed_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_transactions'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."inventory_transactions"
    ADD CONSTRAINT "inventory_transactions_dispensed_by_fkey" FOREIGN KEY ("dispensed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_transactions inventory_transactions_inventory_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'inventory_transactions_inventory_item_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_transactions'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."inventory_transactions"
    ADD CONSTRAINT "inventory_transactions_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_items"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_transactions inventory_transactions_treatment_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'inventory_transactions_treatment_payment_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_transactions'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."inventory_transactions"
    ADD CONSTRAINT "inventory_transactions_treatment_payment_id_fkey" FOREIGN KEY ("treatment_payment_id") REFERENCES "public"."treatment_payments"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: lab_settings lab_settings_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'lab_settings_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'lab_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."lab_settings"
    ADD CONSTRAINT "lab_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_doses medicine_doses_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'medicine_doses_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."medicine_doses"
    ADD CONSTRAINT "medicine_doses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_doses medicine_doses_given_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'medicine_doses_given_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."medicine_doses"
    ADD CONSTRAINT "medicine_doses_given_by_fkey" FOREIGN KEY ("given_by") REFERENCES "auth"."users"("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_doses medicine_doses_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'medicine_doses_record_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."medicine_doses"
    ADD CONSTRAINT "medicine_doses_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "public"."medicine_records"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_records medicine_records_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'medicine_records_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_records'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."medicine_records"
    ADD CONSTRAINT "medicine_records_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_records medicine_records_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'medicine_records_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_records'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."medicine_records"
    ADD CONSTRAINT "medicine_records_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_records medicine_records_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'medicine_records_patient_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_records'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."medicine_records"
    ADD CONSTRAINT "medicine_records_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_records medicine_records_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'medicine_records_payment_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_records'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."medicine_records"
    ADD CONSTRAINT "medicine_records_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."other_payments"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: notification_settings notification_settings_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'notification_settings_updated_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'notification_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."notification_settings"
    ADD CONSTRAINT "notification_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: notification_templates notification_templates_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'notification_templates_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'notification_templates'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."notification_templates"
    ADD CONSTRAINT "notification_templates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: offline_sync_logs offline_sync_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'offline_sync_logs_user_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'offline_sync_logs'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."offline_sync_logs"
    ADD CONSTRAINT "offline_sync_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: other_payments other_payments_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'other_payments_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'other_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."other_payments"
    ADD CONSTRAINT "other_payments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: other_payments other_payments_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'other_payments_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'other_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."other_payments"
    ADD CONSTRAINT "other_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_debts patient_debts_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_debts_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_debts'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_debts"
    ADD CONSTRAINT "patient_debts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_debts patient_debts_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_debts_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_debts'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_debts"
    ADD CONSTRAINT "patient_debts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_debts patient_debts_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_debts_patient_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_debts'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_debts"
    ADD CONSTRAINT "patient_debts_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_debts patient_debts_treatment_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_debts_treatment_payment_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_debts'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_debts"
    ADD CONSTRAINT "patient_debts_treatment_payment_id_fkey" FOREIGN KEY ("treatment_payment_id") REFERENCES "public"."treatment_payments"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_injections patient_injections_treatment_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_injections_treatment_payment_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_injections'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_injections"
    ADD CONSTRAINT "patient_injections_treatment_payment_id_fkey" FOREIGN KEY ("treatment_payment_id") REFERENCES "public"."treatment_payments"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_notifications patient_notifications_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_notifications_order_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_notifications"
    ADD CONSTRAINT "patient_notifications_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."test_orders"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_notifications patient_notifications_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_notifications_patient_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_notifications"
    ADD CONSTRAINT "patient_notifications_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_notifications patient_notifications_sent_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patient_notifications_sent_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'patient_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patient_notifications"
    ADD CONSTRAINT "patient_notifications_sent_by_fkey" FOREIGN KEY ("sent_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patients patients_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patients_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'patients'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patients"
    ADD CONSTRAINT "patients_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patients patients_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'patients_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'patients'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."patients"
    ADD CONSTRAINT "patients_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: profiles profiles_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'profiles_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'profiles'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'profiles_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'profiles'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: report_archive report_archive_generated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'report_archive_generated_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'report_archive'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."report_archive"
    ADD CONSTRAINT "report_archive_generated_by_fkey" FOREIGN KEY ("generated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: result_notifications result_notifications_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'result_notifications_patient_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'result_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."result_notifications"
    ADD CONSTRAINT "result_notifications_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: result_notifications result_notifications_read_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'result_notifications_read_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'result_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."result_notifications"
    ADD CONSTRAINT "result_notifications_read_by_fkey" FOREIGN KEY ("read_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: result_notifications result_notifications_test_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'result_notifications_test_order_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'result_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."result_notifications"
    ADD CONSTRAINT "result_notifications_test_order_id_fkey" FOREIGN KEY ("test_order_id") REFERENCES "public"."test_orders"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: staff staff_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'staff_user_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'staff'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."staff"
    ADD CONSTRAINT "staff_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: stock_movements stock_movements_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'stock_movements_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'stock_movements'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."stock_movements"
    ADD CONSTRAINT "stock_movements_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: stock_movements stock_movements_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'stock_movements_item_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'stock_movements'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."stock_movements"
    ADD CONSTRAINT "stock_movements_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: stock_movements stock_movements_performed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'stock_movements_performed_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'stock_movements'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."stock_movements"
    ADD CONSTRAINT "stock_movements_performed_by_fkey" FOREIGN KEY ("performed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: technician_signatures technician_signatures_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'technician_signatures_uploaded_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'technician_signatures'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."technician_signatures"
    ADD CONSTRAINT "technician_signatures_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_consumption_rules test_consumption_rules_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_consumption_rules_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_consumption_rules'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_consumption_rules"
    ADD CONSTRAINT "test_consumption_rules_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_consumption_rules test_consumption_rules_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_consumption_rules_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_consumption_rules'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_consumption_rules"
    ADD CONSTRAINT "test_consumption_rules_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_consumption_rules test_consumption_rules_inventory_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_consumption_rules_inventory_item_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_consumption_rules'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_consumption_rules"
    ADD CONSTRAINT "test_consumption_rules_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_items"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_orders test_orders_bill_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_orders_bill_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_orders'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_orders"
    ADD CONSTRAINT "test_orders_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_orders test_orders_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_orders_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_orders'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_orders"
    ADD CONSTRAINT "test_orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_orders test_orders_ordered_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_orders_ordered_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_orders'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_orders"
    ADD CONSTRAINT "test_orders_ordered_by_fkey" FOREIGN KEY ("ordered_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_orders test_orders_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_orders_patient_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_orders'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_orders"
    ADD CONSTRAINT "test_orders_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_orders test_orders_result_entered_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_orders_result_entered_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_orders'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_orders"
    ADD CONSTRAINT "test_orders_result_entered_by_fkey" FOREIGN KEY ("result_entered_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_orders test_orders_test_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'test_orders_test_type_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'test_orders'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."test_orders"
    ADD CONSTRAINT "test_orders_test_type_id_fkey" FOREIGN KEY ("test_type_id") REFERENCES "public"."test_types"("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: treatment_medicines treatment_medicines_treatment_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'treatment_medicines_treatment_payment_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'treatment_medicines'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."treatment_medicines"
    ADD CONSTRAINT "treatment_medicines_treatment_payment_id_fkey" FOREIGN KEY ("treatment_payment_id") REFERENCES "public"."treatment_payments"("id") ON DELETE CASCADE;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: treatment_payments treatment_payments_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'treatment_payments_branch_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'treatment_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."treatment_payments"
    ADD CONSTRAINT "treatment_payments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: treatment_payments treatment_payments_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'treatment_payments_created_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'treatment_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."treatment_payments"
    ADD CONSTRAINT "treatment_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: treatment_payments treatment_payments_other_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'treatment_payments_other_payment_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'treatment_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."treatment_payments"
    ADD CONSTRAINT "treatment_payments_other_payment_id_fkey" FOREIGN KEY ("other_payment_id") REFERENCES "public"."other_payments"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: treatment_payments treatment_payments_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'treatment_payments_patient_id_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'treatment_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."treatment_payments"
    ADD CONSTRAINT "treatment_payments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE SET NULL;
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: wallpaper_settings wallpaper_settings_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.conname = 'wallpaper_settings_updated_by_fkey'
      AND n.nspname = 'public'
      AND c.relname = 'wallpaper_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
ALTER TABLE ONLY "public"."wallpaper_settings"
    ADD CONSTRAINT "wallpaper_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_consumption_rules Admins can manage consumption rules; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Admins can manage consumption rules'
      AND n.nspname = 'public'
      AND c.relname = 'test_consumption_rules'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Admins can manage consumption rules" ON "public"."test_consumption_rules" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = ANY (ARRAY['admin'::"public"."user_role", 'branch_admin'::"public"."user_role"])))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = ANY (ARRAY['admin'::"public"."user_role", 'branch_admin'::"public"."user_role"]))))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_types Admins can manage test types; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Admins can manage test types'
      AND n.nspname = 'public'
      AND c.relname = 'test_types'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Admins can manage test types" ON "public"."test_types" TO "authenticated" USING (("public"."get_user_role"("auth"."uid"()) = 'admin'::"public"."user_role")) WITH CHECK (("public"."get_user_role"("auth"."uid"()) = 'admin'::"public"."user_role"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: offline_sync_logs Admins can read sync logs; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Admins can read sync logs'
      AND n.nspname = 'public'
      AND c.relname = 'offline_sync_logs'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Admins can read sync logs" ON "public"."offline_sync_logs" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: profiles Admins have full access to profiles; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Admins have full access to profiles'
      AND n.nspname = 'public'
      AND c.relname = 'profiles'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Admins have full access to profiles" ON "public"."profiles" TO "authenticated" USING (("public"."get_user_role"("auth"."uid"()) = 'admin'::"public"."user_role"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_transactions Authenticated users can insert inventory_transactions; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users can insert inventory_transactions'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_transactions'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users can insert inventory_transactions" ON "public"."inventory_transactions" FOR INSERT TO "authenticated" WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: offline_sync_logs Authenticated users can insert sync logs; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users can insert sync logs'
      AND n.nspname = 'public'
      AND c.relname = 'offline_sync_logs'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users can insert sync logs" ON "public"."offline_sync_logs" FOR INSERT WITH CHECK (("auth"."uid"() IS NOT NULL));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: bills Authenticated users can manage bills; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users can manage bills'
      AND n.nspname = 'public'
      AND c.relname = 'bills'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users can manage bills" ON "public"."bills" TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patients Authenticated users can manage patients; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users can manage patients'
      AND n.nspname = 'public'
      AND c.relname = 'patients'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users can manage patients" ON "public"."patients" TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_orders Authenticated users can manage test orders; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users can manage test orders'
      AND n.nspname = 'public'
      AND c.relname = 'test_orders'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users can manage test orders" ON "public"."test_orders" TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_consumption_rules Authenticated users can read consumption rules; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users can read consumption rules'
      AND n.nspname = 'public'
      AND c.relname = 'test_consumption_rules'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users can read consumption rules" ON "public"."test_consumption_rules" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_transactions Authenticated users can view inventory_transactions; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users can view inventory_transactions'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_transactions'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users can view inventory_transactions" ON "public"."inventory_transactions" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: test_types Authenticated users can view test types; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users can view test types'
      AND n.nspname = 'public'
      AND c.relname = 'test_types'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users can view test types" ON "public"."test_types" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_items Authenticated users delete inventory; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users delete inventory'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_items'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users delete inventory" ON "public"."inventory_items" FOR DELETE USING (("auth"."role"() = 'authenticated'::"text"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: stock_movements Authenticated users delete stock movements; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users delete stock movements'
      AND n.nspname = 'public'
      AND c.relname = 'stock_movements'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users delete stock movements" ON "public"."stock_movements" FOR DELETE USING (("auth"."role"() = 'authenticated'::"text"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_items Authenticated users insert inventory; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users insert inventory'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_items'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users insert inventory" ON "public"."inventory_items" FOR INSERT WITH CHECK (("auth"."role"() = 'authenticated'::"text"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: stock_movements Authenticated users insert stock movements; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users insert stock movements'
      AND n.nspname = 'public'
      AND c.relname = 'stock_movements'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users insert stock movements" ON "public"."stock_movements" FOR INSERT WITH CHECK (("auth"."role"() = 'authenticated'::"text"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: profiles Authenticated users read all profiles; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users read all profiles'
      AND n.nspname = 'public'
      AND c.relname = 'profiles'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users read all profiles" ON "public"."profiles" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_items Authenticated users read inventory; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users read inventory'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_items'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users read inventory" ON "public"."inventory_items" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: stock_movements Authenticated users read stock movements; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users read stock movements'
      AND n.nspname = 'public'
      AND c.relname = 'stock_movements'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users read stock movements" ON "public"."stock_movements" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_items Authenticated users update inventory; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users update inventory'
      AND n.nspname = 'public'
      AND c.relname = 'inventory_items'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users update inventory" ON "public"."inventory_items" FOR UPDATE USING (("auth"."role"() = 'authenticated'::"text"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: stock_movements Authenticated users update stock movements; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users update stock movements'
      AND n.nspname = 'public'
      AND c.relname = 'stock_movements'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Authenticated users update stock movements" ON "public"."stock_movements" FOR UPDATE USING (("auth"."role"() = 'authenticated'::"text"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: profiles Users can update their own profile; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Users can update their own profile'
      AND n.nspname = 'public'
      AND c.relname = 'profiles'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Users can update their own profile" ON "public"."profiles" FOR UPDATE TO "authenticated" USING (("auth"."uid"() = "id")) WITH CHECK ((NOT ("role" IS DISTINCT FROM "public"."get_user_role"("auth"."uid"()))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: profiles Users can view their own profile; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Users can view their own profile'
      AND n.nspname = 'public'
      AND c.relname = 'profiles'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "Users can view their own profile" ON "public"."profiles" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "id"));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: technician_signatures admin_delete_signature; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admin_delete_signature'
      AND n.nspname = 'public'
      AND c.relname = 'technician_signatures'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "admin_delete_signature" ON "public"."technician_signatures" FOR DELETE TO "authenticated" USING ("public"."can_manage_signature"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: backup_history admin_full_backup_history; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admin_full_backup_history'
      AND n.nspname = 'public'
      AND c.relname = 'backup_history'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "admin_full_backup_history" ON "public"."backup_history" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: report_archive admin_full_report_archive; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admin_full_report_archive'
      AND n.nspname = 'public'
      AND c.relname = 'report_archive'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "admin_full_report_archive" ON "public"."report_archive" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: technician_signatures admin_insert_signature; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admin_insert_signature'
      AND n.nspname = 'public'
      AND c.relname = 'technician_signatures'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "admin_insert_signature" ON "public"."technician_signatures" FOR INSERT TO "authenticated" WITH CHECK ("public"."can_manage_signature"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: google_drive_tokens admin_own_gdrive_token; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admin_own_gdrive_token'
      AND n.nspname = 'public'
      AND c.relname = 'google_drive_tokens'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "admin_own_gdrive_token" ON "public"."google_drive_tokens" TO "authenticated" USING ((("user_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))))) WITH CHECK ((("user_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role"))))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: technician_signatures admin_update_signature; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admin_update_signature'
      AND n.nspname = 'public'
      AND c.relname = 'technician_signatures'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "admin_update_signature" ON "public"."technician_signatures" FOR UPDATE TO "authenticated" USING ("public"."can_manage_signature"()) WITH CHECK ("public"."can_manage_signature"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: notification_templates admins_delete_templates; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admins_delete_templates'
      AND n.nspname = 'public'
      AND c.relname = 'notification_templates'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "admins_delete_templates" ON "public"."notification_templates" FOR DELETE TO "authenticated" USING ("public"."can_manage_templates"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: notification_settings admins_manage_notification_settings; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admins_manage_notification_settings'
      AND n.nspname = 'public'
      AND c.relname = 'notification_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "admins_manage_notification_settings" ON "public"."notification_settings" TO "authenticated" USING ("public"."can_manage_notification_settings"()) WITH CHECK ("public"."can_manage_notification_settings"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: notification_templates admins_update_templates; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admins_update_templates'
      AND n.nspname = 'public'
      AND c.relname = 'notification_templates'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "admins_update_templates" ON "public"."notification_templates" FOR UPDATE TO "authenticated" USING ("public"."can_manage_templates"()) WITH CHECK ("public"."can_manage_templates"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: notification_templates admins_write_templates; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admins_write_templates'
      AND n.nspname = 'public'
      AND c.relname = 'notification_templates'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "admins_write_templates" ON "public"."notification_templates" FOR INSERT TO "authenticated" WITH CHECK ("public"."can_manage_templates"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_injections allow_all_patient_injections; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'allow_all_patient_injections'
      AND n.nspname = 'public'
      AND c.relname = 'patient_injections'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "allow_all_patient_injections" ON "public"."patient_injections" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: treatment_medicines allow_all_treatment_medicines; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'allow_all_treatment_medicines'
      AND n.nspname = 'public'
      AND c.relname = 'treatment_medicines'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "allow_all_treatment_medicines" ON "public"."treatment_medicines" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: debt_payments auth_debt_payments; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'auth_debt_payments'
      AND n.nspname = 'public'
      AND c.relname = 'debt_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "auth_debt_payments" ON "public"."debt_payments" TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_doses auth_delete_medicine_doses; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'auth_delete_medicine_doses'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "auth_delete_medicine_doses" ON "public"."medicine_doses" FOR DELETE TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: drug_sale_items auth_drug_sale_items; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'auth_drug_sale_items'
      AND n.nspname = 'public'
      AND c.relname = 'drug_sale_items'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "auth_drug_sale_items" ON "public"."drug_sale_items" TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: drug_sales auth_drug_sales; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'auth_drug_sales'
      AND n.nspname = 'public'
      AND c.relname = 'drug_sales'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "auth_drug_sales" ON "public"."drug_sales" TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_doses auth_insert_medicine_doses; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'auth_insert_medicine_doses'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "auth_insert_medicine_doses" ON "public"."medicine_doses" FOR INSERT TO "authenticated" WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_debts auth_patient_debts; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'auth_patient_debts'
      AND n.nspname = 'public'
      AND c.relname = 'patient_debts'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "auth_patient_debts" ON "public"."patient_debts" TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_doses auth_select_medicine_doses; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'auth_select_medicine_doses'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "auth_select_medicine_doses" ON "public"."medicine_doses" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: treatment_payments auth_treatment_payments; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'auth_treatment_payments'
      AND n.nspname = 'public'
      AND c.relname = 'treatment_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "auth_treatment_payments" ON "public"."treatment_payments" TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_doses auth_update_medicine_doses; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'auth_update_medicine_doses'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "auth_update_medicine_doses" ON "public"."medicine_doses" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: technician_signatures authenticated_read_signatures; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'authenticated_read_signatures'
      AND n.nspname = 'public'
      AND c.relname = 'technician_signatures'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "authenticated_read_signatures" ON "public"."technician_signatures" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: notification_templates authenticated_read_templates; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'authenticated_read_templates'
      AND n.nspname = 'public'
      AND c.relname = 'notification_templates'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "authenticated_read_templates" ON "public"."notification_templates" FOR SELECT TO "authenticated" USING ("public"."can_read_templates"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: backup_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."backup_history" ENABLE ROW LEVEL SECURITY;

--
-- Name: bills; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."bills" ENABLE ROW LEVEL SECURITY;

--
-- Name: branches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."branches" ENABLE ROW LEVEL SECURITY;

--
-- Name: branches branches_delete_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'branches_delete_admin'
      AND n.nspname = 'public'
      AND c.relname = 'branches'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "branches_delete_admin" ON "public"."branches" FOR DELETE TO "authenticated" USING ("public"."is_admin"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: branches branches_insert_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'branches_insert_admin'
      AND n.nspname = 'public'
      AND c.relname = 'branches'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "branches_insert_admin" ON "public"."branches" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: branches branches_select_authenticated; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'branches_select_authenticated'
      AND n.nspname = 'public'
      AND c.relname = 'branches'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "branches_select_authenticated" ON "public"."branches" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: branches branches_update_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'branches_update_admin'
      AND n.nspname = 'public'
      AND c.relname = 'branches'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "branches_update_admin" ON "public"."branches" FOR UPDATE TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: debt_payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."debt_payments" ENABLE ROW LEVEL SECURITY;

--
-- Name: drug_sale_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."drug_sale_items" ENABLE ROW LEVEL SECURITY;

--
-- Name: drug_sales; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."drug_sales" ENABLE ROW LEVEL SECURITY;

--
-- Name: expense_categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."expense_categories" ENABLE ROW LEVEL SECURITY;

--
-- Name: expense_categories expense_categories_delete_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'expense_categories_delete_admin'
      AND n.nspname = 'public'
      AND c.relname = 'expense_categories'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "expense_categories_delete_admin" ON "public"."expense_categories" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expense_categories expense_categories_insert_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'expense_categories_insert_admin'
      AND n.nspname = 'public'
      AND c.relname = 'expense_categories'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "expense_categories_insert_admin" ON "public"."expense_categories" FOR INSERT TO "authenticated" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expense_categories expense_categories_select_auth; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'expense_categories_select_auth'
      AND n.nspname = 'public'
      AND c.relname = 'expense_categories'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "expense_categories_select_auth" ON "public"."expense_categories" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expense_categories expense_categories_update_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'expense_categories_update_admin'
      AND n.nspname = 'public'
      AND c.relname = 'expense_categories'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "expense_categories_update_admin" ON "public"."expense_categories" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expenses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."expenses" ENABLE ROW LEVEL SECURITY;

--
-- Name: google_drive_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."google_drive_tokens" ENABLE ROW LEVEL SECURITY;

--
-- Name: injection_doses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."injection_doses" ENABLE ROW LEVEL SECURITY;

--
-- Name: injection_doses injection_doses_delete; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'injection_doses_delete'
      AND n.nspname = 'public'
      AND c.relname = 'injection_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "injection_doses_delete" ON "public"."injection_doses" FOR DELETE TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: injection_doses injection_doses_insert; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'injection_doses_insert'
      AND n.nspname = 'public'
      AND c.relname = 'injection_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "injection_doses_insert" ON "public"."injection_doses" FOR INSERT TO "authenticated" WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: injection_doses injection_doses_select; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'injection_doses_select'
      AND n.nspname = 'public'
      AND c.relname = 'injection_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "injection_doses_select" ON "public"."injection_doses" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: injection_doses injection_doses_update; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'injection_doses_update'
      AND n.nspname = 'public'
      AND c.relname = 'injection_doses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "injection_doses_update" ON "public"."injection_doses" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: inventory_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."inventory_items" ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."inventory_transactions" ENABLE ROW LEVEL SECURITY;

--
-- Name: lab_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."lab_settings" ENABLE ROW LEVEL SECURITY;

--
-- Name: lab_settings lab_settings_delete_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'lab_settings_delete_admin'
      AND n.nspname = 'public'
      AND c.relname = 'lab_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "lab_settings_delete_admin" ON "public"."lab_settings" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: lab_settings lab_settings_insert_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'lab_settings_insert_admin'
      AND n.nspname = 'public'
      AND c.relname = 'lab_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "lab_settings_insert_admin" ON "public"."lab_settings" FOR INSERT TO "authenticated" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: lab_settings lab_settings_select_all; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'lab_settings_select_all'
      AND n.nspname = 'public'
      AND c.relname = 'lab_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "lab_settings_select_all" ON "public"."lab_settings" FOR SELECT USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: lab_settings lab_settings_update_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'lab_settings_update_admin'
      AND n.nspname = 'public'
      AND c.relname = 'lab_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "lab_settings_update_admin" ON "public"."lab_settings" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_doses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."medicine_doses" ENABLE ROW LEVEL SECURITY;

--
-- Name: medicine_records; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."medicine_records" ENABLE ROW LEVEL SECURITY;

--
-- Name: medicine_records medicine_records_delete; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'medicine_records_delete'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_records'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "medicine_records_delete" ON "public"."medicine_records" FOR DELETE TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_records medicine_records_insert; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'medicine_records_insert'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_records'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "medicine_records_insert" ON "public"."medicine_records" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() IS NOT NULL));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_records medicine_records_select; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'medicine_records_select'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_records'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "medicine_records_select" ON "public"."medicine_records" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: medicine_records medicine_records_update; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'medicine_records_update'
      AND n.nspname = 'public'
      AND c.relname = 'medicine_records'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "medicine_records_update" ON "public"."medicine_records" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: notification_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."notification_settings" ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_templates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."notification_templates" ENABLE ROW LEVEL SECURITY;

--
-- Name: offline_sync_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."offline_sync_logs" ENABLE ROW LEVEL SECURITY;

--
-- Name: other_payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."other_payments" ENABLE ROW LEVEL SECURITY;

--
-- Name: patient_debts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."patient_debts" ENABLE ROW LEVEL SECURITY;

--
-- Name: patient_injections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."patient_injections" ENABLE ROW LEVEL SECURITY;

--
-- Name: patient_notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."patient_notifications" ENABLE ROW LEVEL SECURITY;

--
-- Name: patients; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."patients" ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;

--
-- Name: report_archive; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."report_archive" ENABLE ROW LEVEL SECURITY;

--
-- Name: result_notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."result_notifications" ENABLE ROW LEVEL SECURITY;

--
-- Name: result_notifications rn_delete_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'rn_delete_admin'
      AND n.nspname = 'public'
      AND c.relname = 'result_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "rn_delete_admin" ON "public"."result_notifications" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role")))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: result_notifications rn_insert_auth; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'rn_insert_auth'
      AND n.nspname = 'public'
      AND c.relname = 'result_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "rn_insert_auth" ON "public"."result_notifications" FOR INSERT TO "authenticated" WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: result_notifications rn_select_all; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'rn_select_all'
      AND n.nspname = 'public'
      AND c.relname = 'result_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "rn_select_all" ON "public"."result_notifications" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: result_notifications rn_update_auth; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'rn_update_auth'
      AND n.nspname = 'public'
      AND c.relname = 'result_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "rn_update_auth" ON "public"."result_notifications" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: google_drive_tokens service_role_gdrive_tokens; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'service_role_gdrive_tokens'
      AND n.nspname = 'public'
      AND c.relname = 'google_drive_tokens'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "service_role_gdrive_tokens" ON "public"."google_drive_tokens" TO "service_role" USING (true) WITH CHECK (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: staff; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."staff" ENABLE ROW LEVEL SECURITY;

--
-- Name: staff staff_delete_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_delete_admin'
      AND n.nspname = 'public'
      AND c.relname = 'staff'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_delete_admin" ON "public"."staff" FOR DELETE TO "authenticated" USING ("public"."is_admin"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: bills staff_delete_bills; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_delete_bills'
      AND n.nspname = 'public'
      AND c.relname = 'bills'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_delete_bills" ON "public"."bills" FOR DELETE TO "authenticated" USING ("public"."is_staff"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expenses staff_delete_expenses; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_delete_expenses'
      AND n.nspname = 'public'
      AND c.relname = 'expenses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_delete_expenses" ON "public"."expenses" FOR DELETE TO "authenticated" USING ("public"."is_staff"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: other_payments staff_delete_payments; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_delete_payments'
      AND n.nspname = 'public'
      AND c.relname = 'other_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_delete_payments" ON "public"."other_payments" FOR DELETE TO "authenticated" USING ("public"."is_staff"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: staff staff_insert_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_insert_admin'
      AND n.nspname = 'public'
      AND c.relname = 'staff'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_insert_admin" ON "public"."staff" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expenses staff_insert_expenses; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_insert_expenses'
      AND n.nspname = 'public'
      AND c.relname = 'expenses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_insert_expenses" ON "public"."expenses" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_staff"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_notifications staff_insert_notifications; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_insert_notifications'
      AND n.nspname = 'public'
      AND c.relname = 'patient_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_insert_notifications" ON "public"."patient_notifications" FOR INSERT TO "authenticated" WITH CHECK ("public"."can_access_notifications"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: other_payments staff_insert_payments; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_insert_payments'
      AND n.nspname = 'public'
      AND c.relname = 'other_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_insert_payments" ON "public"."other_payments" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_staff"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expenses staff_read_expenses; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_read_expenses'
      AND n.nspname = 'public'
      AND c.relname = 'expenses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_read_expenses" ON "public"."expenses" FOR SELECT TO "authenticated" USING ("public"."is_staff"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: other_payments staff_read_payments; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_read_payments'
      AND n.nspname = 'public'
      AND c.relname = 'other_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_read_payments" ON "public"."other_payments" FOR SELECT TO "authenticated" USING ("public"."is_staff"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: staff staff_select_all; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_select_all'
      AND n.nspname = 'public'
      AND c.relname = 'staff'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_select_all" ON "public"."staff" FOR SELECT TO "authenticated" USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_notifications staff_select_notifications; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_select_notifications'
      AND n.nspname = 'public'
      AND c.relname = 'patient_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_select_notifications" ON "public"."patient_notifications" FOR SELECT TO "authenticated" USING ("public"."can_access_notifications"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: staff staff_update_admin; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_update_admin'
      AND n.nspname = 'public'
      AND c.relname = 'staff'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_update_admin" ON "public"."staff" FOR UPDATE TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: bills staff_update_bills; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_update_bills'
      AND n.nspname = 'public'
      AND c.relname = 'bills'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_update_bills" ON "public"."bills" FOR UPDATE TO "authenticated" USING ("public"."is_staff"()) WITH CHECK ("public"."is_staff"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: expenses staff_update_expenses; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_update_expenses'
      AND n.nspname = 'public'
      AND c.relname = 'expenses'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_update_expenses" ON "public"."expenses" FOR UPDATE TO "authenticated" USING ("public"."is_staff"()) WITH CHECK ("public"."is_staff"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: patient_notifications staff_update_notifications; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_update_notifications'
      AND n.nspname = 'public'
      AND c.relname = 'patient_notifications'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_update_notifications" ON "public"."patient_notifications" FOR UPDATE TO "authenticated" USING ("public"."can_access_notifications"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: other_payments staff_update_payments; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'staff_update_payments'
      AND n.nspname = 'public'
      AND c.relname = 'other_payments'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "staff_update_payments" ON "public"."other_payments" FOR UPDATE TO "authenticated" USING ("public"."is_staff"()) WITH CHECK ("public"."is_staff"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: stock_movements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."stock_movements" ENABLE ROW LEVEL SECURITY;

--
-- Name: report_archive technician_read_lab_reports; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'technician_read_lab_reports'
      AND n.nspname = 'public'
      AND c.relname = 'report_archive'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "technician_read_lab_reports" ON "public"."report_archive" FOR SELECT TO "authenticated" USING ((("report_type" = 'patient_register'::"text") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"public"."user_role"))))));
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: technician_signatures; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."technician_signatures" ENABLE ROW LEVEL SECURITY;

--
-- Name: test_consumption_rules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."test_consumption_rules" ENABLE ROW LEVEL SECURITY;

--
-- Name: test_orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."test_orders" ENABLE ROW LEVEL SECURITY;

--
-- Name: test_types; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."test_types" ENABLE ROW LEVEL SECURITY;

--
-- Name: treatment_medicines; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."treatment_medicines" ENABLE ROW LEVEL SECURITY;

--
-- Name: treatment_payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."treatment_payments" ENABLE ROW LEVEL SECURITY;

--
-- Name: wallpaper_settings wallpaper_admin_update; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'wallpaper_admin_update'
      AND n.nspname = 'public'
      AND c.relname = 'wallpaper_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "wallpaper_admin_update" ON "public"."wallpaper_settings" FOR UPDATE USING ("public"."can_manage_wallpaper"());
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: wallpaper_settings wallpaper_read_all; Type: POLICY; Schema: public; Owner: -
--

DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'wallpaper_read_all'
      AND n.nspname = 'public'
      AND c.relname = 'wallpaper_settings'
  ) THEN
    EXECUTE $pg_schema_sql$
CREATE POLICY "wallpaper_read_all" ON "public"."wallpaper_settings" FOR SELECT USING (true);
$pg_schema_sql$;
  END IF;
END
$pg_schema_restore$;


--
-- Name: wallpaper_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."wallpaper_settings" ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--




-- ============================================================
-- SECTION: DIFF FILTER OBJECTS
-- ============================================================
-- Objects that match diff-filter.json but cannot be represented
-- precisely by pg_dump --filter.

-- auth.users trigger: on_auth_user_created
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE NOT t.tgisinternal
      AND t.tgname = 'on_auth_user_created'
      AND n.nspname = 'auth'
      AND c.relname = 'users'
  ) THEN
    EXECUTE 'CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();';
  END IF;
END
$pg_schema_restore$;
-- policy: "Auth users delete inventory photos" on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Auth users delete inventory photos'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY "Auth users delete inventory photos" ON storage.objects AS PERMISSIVE FOR DELETE TO PUBLIC USING (((bucket_id = ''inventory-photos''::text) AND (auth.role() = ''authenticated''::text)));';
  END IF;
END
$pg_schema_restore$;
-- policy: "Auth users update inventory photos" on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Auth users update inventory photos'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY "Auth users update inventory photos" ON storage.objects AS PERMISSIVE FOR UPDATE TO PUBLIC USING (((bucket_id = ''inventory-photos''::text) AND (auth.role() = ''authenticated''::text)));';
  END IF;
END
$pg_schema_restore$;
-- policy: "Auth users upload inventory photos" on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Auth users upload inventory photos'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY "Auth users upload inventory photos" ON storage.objects AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (((bucket_id = ''inventory-photos''::text) AND (auth.role() = ''authenticated''::text)));';
  END IF;
END
$pg_schema_restore$;
-- policy: "Authenticated users can update lab assets" on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users can update lab assets'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY "Authenticated users can update lab assets" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING ((bucket_id = ''lab-assets''::text));';
  END IF;
END
$pg_schema_restore$;
-- policy: "Authenticated users can upload lab assets" on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Authenticated users can upload lab assets'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY "Authenticated users can upload lab assets" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((bucket_id = ''lab-assets''::text));';
  END IF;
END
$pg_schema_restore$;
-- policy: "Public read access for lab assets" on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Public read access for lab assets'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY "Public read access for lab assets" ON storage.objects AS PERMISSIVE FOR SELECT TO PUBLIC USING ((bucket_id = ''lab-assets''::text));';
  END IF;
END
$pg_schema_restore$;
-- policy: "Public read inventory photos" on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'Public read inventory photos'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY "Public read inventory photos" ON storage.objects AS PERMISSIVE FOR SELECT TO PUBLIC USING ((bucket_id = ''inventory-photos''::text));';
  END IF;
END
$pg_schema_restore$;
-- policy: admin_backup_storage_insert on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admin_backup_storage_insert'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY admin_backup_storage_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = ''backups''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: admin_backup_storage_select on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'admin_backup_storage_select'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY admin_backup_storage_select ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = ''backups''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: lab_logos_delete_admin on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'lab_logos_delete_admin'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY lab_logos_delete_admin ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = ''lab-logos''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: lab_logos_insert_admin on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'lab_logos_insert_admin'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY lab_logos_insert_admin ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = ''lab-logos''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: lab_logos_select_all on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'lab_logos_select_all'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY lab_logos_select_all ON storage.objects AS PERMISSIVE FOR SELECT TO PUBLIC USING ((bucket_id = ''lab-logos''::text));';
  END IF;
END
$pg_schema_restore$;
-- policy: lab_logos_update_admin on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'lab_logos_update_admin'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY lab_logos_update_admin ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = ''lab-logos''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: report_archives_admin_delete on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'report_archives_admin_delete'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY report_archives_admin_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = ''report-archives''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: report_archives_admin_insert on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'report_archives_admin_insert'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY report_archives_admin_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = ''report-archives''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: report_archives_admin_read on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'report_archives_admin_read'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY report_archives_admin_read ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = ''report-archives''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: service_role_backup_storage on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'service_role_backup_storage'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY service_role_backup_storage ON storage.objects AS PERMISSIVE FOR ALL TO service_role USING ((bucket_id = ''backups''::text)) WITH CHECK ((bucket_id = ''backups''::text));';
  END IF;
END
$pg_schema_restore$;
-- policy: signatures_admin_delete on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'signatures_admin_delete'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY signatures_admin_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = ''signatures''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: signatures_admin_insert on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'signatures_admin_insert'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY signatures_admin_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = ''signatures''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: signatures_public_read on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'signatures_public_read'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY signatures_public_read ON storage.objects AS PERMISSIVE FOR SELECT TO PUBLIC USING ((bucket_id = ''signatures''::text));';
  END IF;
END
$pg_schema_restore$;
-- policy: wallpaper_storage_delete on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'wallpaper_storage_delete'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY wallpaper_storage_delete ON storage.objects AS PERMISSIVE FOR DELETE TO PUBLIC USING (((bucket_id = ''wallpapers''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: wallpaper_storage_insert on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'wallpaper_storage_insert'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY wallpaper_storage_insert ON storage.objects AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (((bucket_id = ''wallpapers''::text) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ''admin''::public.user_role))))));';
  END IF;
END
$pg_schema_restore$;
-- policy: wallpaper_storage_read on storage.objects
DO $pg_schema_restore$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pol.polname = 'wallpaper_storage_read'
      AND n.nspname = 'storage'
      AND c.relname = 'objects'
  ) THEN
    EXECUTE 'CREATE POLICY wallpaper_storage_read ON storage.objects AS PERMISSIVE FOR SELECT TO PUBLIC USING ((bucket_id = ''wallpapers''::text));';
  END IF;
END
$pg_schema_restore$;
-- publication table: supabase_realtime -> public.bills
DO $pg_schema_restore$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    WHERE p.pubname = 'supabase_realtime'
      AND pr.prrelid = to_regclass('public.bills')
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.bills;';
  END IF;
END
$pg_schema_restore$;
-- publication table: supabase_realtime -> public.patient_notifications
DO $pg_schema_restore$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    WHERE p.pubname = 'supabase_realtime'
      AND pr.prrelid = to_regclass('public.patient_notifications')
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.patient_notifications;';
  END IF;
END
$pg_schema_restore$;
-- publication table: supabase_realtime -> public.patients
DO $pg_schema_restore$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    WHERE p.pubname = 'supabase_realtime'
      AND pr.prrelid = to_regclass('public.patients')
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.patients;';
  END IF;
END
$pg_schema_restore$;
-- publication table: supabase_realtime -> public.result_notifications
DO $pg_schema_restore$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    WHERE p.pubname = 'supabase_realtime'
      AND pr.prrelid = to_regclass('public.result_notifications')
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.result_notifications;';
  END IF;
END
$pg_schema_restore$;
-- publication table: supabase_realtime -> public.test_orders
DO $pg_schema_restore$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    WHERE p.pubname = 'supabase_realtime'
      AND pr.prrelid = to_regclass('public.test_orders')
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.test_orders;';
  END IF;
END
$pg_schema_restore$;

-- ============================================================
-- SECTION: STORAGE BUCKETS DATA
-- ============================================================

INSERT INTO "storage"."buckets" ("id", "name", "owner", "created_at", "updated_at", "public", "avif_autodetection", "file_size_limit", "allowed_mime_types", "owner_id", "type") VALUES ('backups', 'backups', NULL, '2026-06-06 09:26:46.245214+00', '2026-06-06 09:26:46.245214+00', 'false', 'false', '104857600', '{application/octet-stream,application/json,application/zip}', NULL, 'STANDARD') ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name", "owner" = EXCLUDED."owner", "created_at" = EXCLUDED."created_at", "updated_at" = EXCLUDED."updated_at", "public" = EXCLUDED."public", "avif_autodetection" = EXCLUDED."avif_autodetection", "file_size_limit" = EXCLUDED."file_size_limit", "allowed_mime_types" = EXCLUDED."allowed_mime_types", "owner_id" = EXCLUDED."owner_id", "type" = EXCLUDED."type";
INSERT INTO "storage"."buckets" ("id", "name", "owner", "created_at", "updated_at", "public", "avif_autodetection", "file_size_limit", "allowed_mime_types", "owner_id", "type") VALUES ('inventory-photos', 'inventory-photos', NULL, '2026-06-24 22:57:32.685034+00', '2026-06-24 22:57:32.685034+00', 'true', 'false', '5242880', '{image/jpeg,image/png,image/webp,image/gif}', NULL, 'STANDARD') ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name", "owner" = EXCLUDED."owner", "created_at" = EXCLUDED."created_at", "updated_at" = EXCLUDED."updated_at", "public" = EXCLUDED."public", "avif_autodetection" = EXCLUDED."avif_autodetection", "file_size_limit" = EXCLUDED."file_size_limit", "allowed_mime_types" = EXCLUDED."allowed_mime_types", "owner_id" = EXCLUDED."owner_id", "type" = EXCLUDED."type";
INSERT INTO "storage"."buckets" ("id", "name", "owner", "created_at", "updated_at", "public", "avif_autodetection", "file_size_limit", "allowed_mime_types", "owner_id", "type") VALUES ('lab-assets', 'lab-assets', NULL, '2026-06-03 21:34:06.821147+00', '2026-06-03 21:34:06.821147+00', 'true', 'false', '5242880', '{image/jpeg,image/png,image/gif,image/webp,image/avif,image/svg+xml}', NULL, 'STANDARD') ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name", "owner" = EXCLUDED."owner", "created_at" = EXCLUDED."created_at", "updated_at" = EXCLUDED."updated_at", "public" = EXCLUDED."public", "avif_autodetection" = EXCLUDED."avif_autodetection", "file_size_limit" = EXCLUDED."file_size_limit", "allowed_mime_types" = EXCLUDED."allowed_mime_types", "owner_id" = EXCLUDED."owner_id", "type" = EXCLUDED."type";
INSERT INTO "storage"."buckets" ("id", "name", "owner", "created_at", "updated_at", "public", "avif_autodetection", "file_size_limit", "allowed_mime_types", "owner_id", "type") VALUES ('lab-logos', 'lab-logos', NULL, '2026-06-23 10:14:32.438203+00', '2026-06-23 10:14:32.438203+00', 'true', 'false', '2097152', '{image/jpeg,image/png,image/webp}', NULL, 'STANDARD') ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name", "owner" = EXCLUDED."owner", "created_at" = EXCLUDED."created_at", "updated_at" = EXCLUDED."updated_at", "public" = EXCLUDED."public", "avif_autodetection" = EXCLUDED."avif_autodetection", "file_size_limit" = EXCLUDED."file_size_limit", "allowed_mime_types" = EXCLUDED."allowed_mime_types", "owner_id" = EXCLUDED."owner_id", "type" = EXCLUDED."type";
INSERT INTO "storage"."buckets" ("id", "name", "owner", "created_at", "updated_at", "public", "avif_autodetection", "file_size_limit", "allowed_mime_types", "owner_id", "type") VALUES ('report-archives', 'report-archives', NULL, '2026-06-06 14:20:10.296914+00', '2026-06-06 14:20:10.296914+00', 'false', 'false', '20971520', '{application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv}', NULL, 'STANDARD') ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name", "owner" = EXCLUDED."owner", "created_at" = EXCLUDED."created_at", "updated_at" = EXCLUDED."updated_at", "public" = EXCLUDED."public", "avif_autodetection" = EXCLUDED."avif_autodetection", "file_size_limit" = EXCLUDED."file_size_limit", "allowed_mime_types" = EXCLUDED."allowed_mime_types", "owner_id" = EXCLUDED."owner_id", "type" = EXCLUDED."type";
INSERT INTO "storage"."buckets" ("id", "name", "owner", "created_at", "updated_at", "public", "avif_autodetection", "file_size_limit", "allowed_mime_types", "owner_id", "type") VALUES ('signatures', 'signatures', NULL, '2026-06-06 13:49:15.977506+00', '2026-06-06 13:49:15.977506+00', 'true', 'false', '2097152', '{image/png,image/jpeg,image/jpg}', NULL, 'STANDARD') ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name", "owner" = EXCLUDED."owner", "created_at" = EXCLUDED."created_at", "updated_at" = EXCLUDED."updated_at", "public" = EXCLUDED."public", "avif_autodetection" = EXCLUDED."avif_autodetection", "file_size_limit" = EXCLUDED."file_size_limit", "allowed_mime_types" = EXCLUDED."allowed_mime_types", "owner_id" = EXCLUDED."owner_id", "type" = EXCLUDED."type";
INSERT INTO "storage"."buckets" ("id", "name", "owner", "created_at", "updated_at", "public", "avif_autodetection", "file_size_limit", "allowed_mime_types", "owner_id", "type") VALUES ('wallpapers', 'wallpapers', NULL, '2026-06-08 07:38:49.525694+00', '2026-06-08 07:38:49.525694+00', 'true', 'false', '5242880', '{image/jpeg,image/png,image/webp}', NULL, 'STANDARD') ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name", "owner" = EXCLUDED."owner", "created_at" = EXCLUDED."created_at", "updated_at" = EXCLUDED."updated_at", "public" = EXCLUDED."public", "avif_autodetection" = EXCLUDED."avif_autodetection", "file_size_limit" = EXCLUDED."file_size_limit", "allowed_mime_types" = EXCLUDED."allowed_mime_types", "owner_id" = EXCLUDED."owner_id", "type" = EXCLUDED."type";
