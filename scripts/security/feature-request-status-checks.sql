-- Read-only checks against the installed restrictive policy; no requests change.
DO $test$
DECLARE
  expression text;
  candidate text;
  allowed boolean;
BEGIN
  SELECT with_check INTO expression FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'feature_requests'
    AND policyname = 'New feature requests start as submitted'
    AND cmd = 'INSERT' AND permissive = 'RESTRICTIVE'
    AND roles = ARRAY['public']::name[];
  IF expression IS NULL THEN
    RAISE EXCEPTION 'All callers must be subject to the new-request status guard';
  END IF;
  FOREACH candidate IN ARRAY ARRAY['submitted', 'approved', 'under-review', 'rejected', 'implemented', NULL]::text[] LOOP
    EXECUTE 'SELECT ' || expression || ' FROM (SELECT $1::text AS status) request'
      INTO allowed USING candidate;
    IF allowed IS DISTINCT FROM (candidate IS NOT DISTINCT FROM 'submitted') THEN
      RAISE EXCEPTION 'Unexpected insert permission for status %', candidate;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND tablename = 'feature_requests' AND cmd = 'UPDATE'
    AND policyname = 'Admins can update feature requests'
    AND qual = 'is_admin()' AND with_check = 'is_admin()') THEN
    RAISE EXCEPTION 'Administrator review must remain protected and available';
  END IF;
  RAISE NOTICE 'Feature-request status checks passed';
END;
$test$;