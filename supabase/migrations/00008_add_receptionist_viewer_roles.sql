
-- Add two new role values to the user_role enum
-- ALTER TYPE ... ADD VALUE is transactional only in Postgres 12+; must not be inside a transaction block
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'receptionist';
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'viewer';
