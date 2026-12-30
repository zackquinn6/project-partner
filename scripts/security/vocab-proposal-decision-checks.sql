-- Read-only regression check: catalog proposal decisions are bound to the signed-in
-- administrator, and a rental handoff links at most one order.
-- Run through the migration tool; it changes no records.
DO $$
DECLARE
  v_sig text := 'uuid, text, text, text, text, integer, text';
  v_wrapper regprocedure := ('public.vocab_decide_proposal(' || v_sig || ')')::regprocedure;
  v_internal regprocedure := ('public.vocab_decide_proposal_internal(' || v_sig || ')')::regprocedure;
  v_def text := pg_get_functiondef(v_wrapper);
  v_stranger uuid;
  v_admin_email text;
  v_refused boolean := false;
BEGIN
  IF position('is_caller_admin()' in v_def) = 0 OR position('auth.uid()' in v_def) = 0 THEN
    RAISE EXCEPTION 'vocab_decide_proposal no longer checks the signed-in caller';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = v_wrapper AND proconfig::text LIKE '%search_path=public%') THEN
    RAISE EXCEPTION 'vocab_decide_proposal has no fixed search_path';
  END IF;
  IF has_function_privilege('anon', v_wrapper, 'EXECUTE') THEN
    RAISE EXCEPTION 'Signed-out visitors can call vocab_decide_proposal';
  END IF;
  IF has_function_privilege('authenticated', v_internal, 'EXECUTE')
     OR has_function_privilege('anon', v_internal, 'EXECUTE') THEN
    RAISE EXCEPTION 'The internal proposal decision function is callable from the app';
  END IF;

  -- A signed-in non-administrator supplying an administrator''s email is refused before anything is read or written.
  SELECT up.user_id INTO v_stranger FROM public.user_profiles up
  WHERE NOT (COALESCE(up.roles, ARRAY[]::text[]) @> ARRAY['admin']::text[]) LIMIT 1;
  SELECT u.email INTO v_admin_email FROM auth.users u
  JOIN public.user_profiles up ON up.user_id = u.id
  WHERE up.roles @> ARRAY['admin']::text[] LIMIT 1;
  IF v_stranger IS NOT NULL AND v_admin_email IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims',
      json_build_object('sub', v_stranger, 'role', 'authenticated')::text, true);
    BEGIN
      PERFORM public.vocab_decide_proposal(gen_random_uuid(), 'approve', NULL, NULL, NULL, NULL, v_admin_email);
    EXCEPTION WHEN insufficient_privilege THEN
      v_refused := true;
    END;
    PERFORM set_config('request.jwt.claims', '', true);
    IF NOT v_refused THEN
      RAISE EXCEPTION 'A non-administrator was not refused when supplying an administrator email';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'project_run_toolio_orders'
      AND indexname = 'project_run_toolio_orders_one_per_handoff' AND indexdef LIKE 'CREATE UNIQUE INDEX%'
  ) THEN
    RAISE EXCEPTION 'A rental handoff can link more than one order';
  END IF;
END $$;
