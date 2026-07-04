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