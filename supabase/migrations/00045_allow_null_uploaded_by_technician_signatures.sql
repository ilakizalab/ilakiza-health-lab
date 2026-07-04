
-- Allow NULL on uploaded_by so user deletion sets it to NULL instead of failing
ALTER TABLE public.technician_signatures
  ALTER COLUMN uploaded_by DROP NOT NULL;

-- Also ensure the FK has ON DELETE SET NULL (add if missing)
ALTER TABLE public.technician_signatures
  DROP CONSTRAINT IF EXISTS technician_signatures_uploaded_by_fkey;

ALTER TABLE public.technician_signatures
  ADD CONSTRAINT technician_signatures_uploaded_by_fkey
  FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
