-- Fix stock_movements.performed_by and inventory_items.created_by to reference
-- public.profiles(id) instead of auth.users(id).
-- This allows PostgREST to resolve the `profiles:performed_by(...)` join in
-- the fetchMovements query. All other user-ref columns in this codebase already
-- reference public.profiles(id) — this aligns inventory tables to that pattern.

-- 1. Drop the old FK on stock_movements.performed_by (auth.users)
ALTER TABLE public.stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_performed_by_fkey;

-- 2. Re-add pointing to public.profiles(id)
ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_performed_by_fkey
  FOREIGN KEY (performed_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;

-- 3. Drop the old FK on inventory_items.created_by (auth.users)
ALTER TABLE public.inventory_items
  DROP CONSTRAINT IF EXISTS inventory_items_created_by_fkey;

-- 4. Re-add pointing to public.profiles(id)
ALTER TABLE public.inventory_items
  ADD CONSTRAINT inventory_items_created_by_fkey
  FOREIGN KEY (created_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;

-- 5. Ensure RLS policies exist (idempotent — drop-if-exists then recreate)
DO $$
BEGIN
  -- SELECT
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'stock_movements'
      AND policyname = 'Authenticated users read stock movements'
  ) THEN
    EXECUTE $p$
      CREATE POLICY "Authenticated users read stock movements"
        ON public.stock_movements FOR SELECT
        USING (auth.role() = 'authenticated')
    $p$;
  END IF;

  -- INSERT
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'stock_movements'
      AND policyname = 'Authenticated users insert stock movements'
  ) THEN
    EXECUTE $p$
      CREATE POLICY "Authenticated users insert stock movements"
        ON public.stock_movements FOR INSERT
        WITH CHECK (auth.role() = 'authenticated')
    $p$;
  END IF;
END $$;