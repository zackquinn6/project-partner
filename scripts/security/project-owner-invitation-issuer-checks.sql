-- Read-only regression check: project-owner invitations can only be accepted
-- (or shown as valid) while the person who issued them is still an administrator.
-- Run through the migration tool; it changes no records.
DO $$
DECLARE
  fn record;
  v_def text;
BEGIN
  FOR fn IN
    SELECT p.oid, p.proname, p.prosecdef, p.proconfig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('accept_project_owner_invitation', 'complete_project_owner_invitation', 'get_project_owner_invitation_by_token')
  LOOP
    v_def := lower(pg_get_functiondef(fn.oid));
    IF v_def NOT LIKE '%invited_by%' OR v_def NOT LIKE '%issuer.roles @> array[''admin'']%' THEN
      RAISE EXCEPTION '% does not re-check the issuer''s administrator right', fn.proname;
    END IF;
    IF fn.proconfig IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(fn.proconfig) c WHERE c LIKE 'search_path=%') THEN
      RAISE EXCEPTION '% has no fixed search_path', fn.proname;
    END IF;
    IF fn.proname <> 'get_project_owner_invitation_by_token'
       AND (has_function_privilege('anon', fn.oid, 'EXECUTE') OR has_function_privilege('public', fn.oid, 'EXECUTE')) THEN
      RAISE EXCEPTION '% must not be callable without signing in', fn.proname;
    END IF;
  END LOOP;

  IF (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace
        AND proname IN ('accept_project_owner_invitation', 'complete_project_owner_invitation', 'get_project_owner_invitation_by_token')) <> 3 THEN
    RAISE EXCEPTION 'Expected exactly three invitation functions';
  END IF;

  -- No pending invitation may be reported valid while its issuer is not an administrator.
  IF EXISTS (
    SELECT 1 FROM public.project_owners po
    WHERE po.invitation_status = 'pending' AND po.invitation_token IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.user_profiles u WHERE u.user_id = po.invited_by AND u.roles @> array['admin']::text[])
      AND EXISTS (SELECT 1 FROM public.get_project_owner_invitation_by_token(po.invitation_token))
  ) THEN
    RAISE EXCEPTION 'An invitation from a non-administrator is still reported as valid';
  END IF;
END $$;
