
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
