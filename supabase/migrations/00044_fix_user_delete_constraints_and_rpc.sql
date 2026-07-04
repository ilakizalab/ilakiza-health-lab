
-- ── 1. Change all NO ACTION FK constraints on profiles.id to SET NULL ──────────

-- bills.created_by
ALTER TABLE public.bills DROP CONSTRAINT IF EXISTS bills_created_by_fkey;
ALTER TABLE public.bills ADD CONSTRAINT bills_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- debt_payments.created_by
ALTER TABLE public.debt_payments DROP CONSTRAINT IF EXISTS debt_payments_created_by_fkey;
ALTER TABLE public.debt_payments ADD CONSTRAINT debt_payments_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- drug_sales.created_by
ALTER TABLE public.drug_sales DROP CONSTRAINT IF EXISTS drug_sales_created_by_fkey;
ALTER TABLE public.drug_sales ADD CONSTRAINT drug_sales_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- patient_debts.created_by
ALTER TABLE public.patient_debts DROP CONSTRAINT IF EXISTS patient_debts_created_by_fkey;
ALTER TABLE public.patient_debts ADD CONSTRAINT patient_debts_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- patients.created_by
ALTER TABLE public.patients DROP CONSTRAINT IF EXISTS patients_created_by_fkey;
ALTER TABLE public.patients ADD CONSTRAINT patients_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- test_consumption_rules.created_by
ALTER TABLE public.test_consumption_rules DROP CONSTRAINT IF EXISTS test_consumption_rules_created_by_fkey;
ALTER TABLE public.test_consumption_rules ADD CONSTRAINT test_consumption_rules_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- test_orders.ordered_by
ALTER TABLE public.test_orders DROP CONSTRAINT IF EXISTS test_orders_ordered_by_fkey;
ALTER TABLE public.test_orders ADD CONSTRAINT test_orders_ordered_by_fkey
  FOREIGN KEY (ordered_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- test_orders.result_entered_by
ALTER TABLE public.test_orders DROP CONSTRAINT IF EXISTS test_orders_result_entered_by_fkey;
ALTER TABLE public.test_orders ADD CONSTRAINT test_orders_result_entered_by_fkey
  FOREIGN KEY (result_entered_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- treatment_payments.created_by
ALTER TABLE public.treatment_payments DROP CONSTRAINT IF EXISTS treatment_payments_created_by_fkey;
ALTER TABLE public.treatment_payments ADD CONSTRAINT treatment_payments_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- ── 2. Create admin_delete_user RPC ─────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.admin_delete_user(target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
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

REVOKE EXECUTE ON FUNCTION public.admin_delete_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(uuid) TO authenticated;
