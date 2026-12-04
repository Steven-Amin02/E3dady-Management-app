-- Optional youth birthdates. Run after the security/reliability migration.
-- Existing profiles remain unknown (NULL); no dates are inferred or backfilled.
BEGIN;

ALTER TABLE public.youth
  ADD COLUMN IF NOT EXISTS birth_date date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.youth'::regclass
      AND conname = 'youth_birth_date_not_future'
  ) THEN
    ALTER TABLE public.youth
      ADD CONSTRAINT youth_birth_date_not_future
      CHECK (birth_date IS NULL OR birth_date <= (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date);
  END IF;
END;
$$;

-- Extend only the profile columns already writable through existing RLS.
-- Do not grant table-wide writes or access to contact timestamps/servant identity.
GRANT INSERT (birth_date), UPDATE (birth_date) ON public.youth TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
