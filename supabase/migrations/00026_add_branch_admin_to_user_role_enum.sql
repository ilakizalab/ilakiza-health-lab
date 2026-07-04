
-- Add branch_admin to the user_role ENUM type
-- This is the root cause: profiles.role is typed as public.user_role ENUM
-- which only had 'admin', 'technician', 'receptionist', 'viewer' — never 'branch_admin'
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'branch_admin';

-- Also grant branch_admin users the same RLS access as their own profile
-- The existing "Users can view their own profile" policy already covers this.
-- The "Admins have full access to profiles" policy is admin-only which is correct.
-- No additional RLS changes needed — branch_admin reads/writes via their own profile.
