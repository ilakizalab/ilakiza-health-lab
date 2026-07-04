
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
