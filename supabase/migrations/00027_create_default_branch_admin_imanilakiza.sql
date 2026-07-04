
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
