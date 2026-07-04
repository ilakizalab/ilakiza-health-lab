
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
