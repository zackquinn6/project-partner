DO $$
DECLARE r record;
BEGIN
  -- Fixed lookup path on helper functions
  FOR r IN SELECT p.oid::regprocedure AS f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ('preserve_first_schedule_finish_at','vocab_map_entries','vocab_kebab','vocab_walk_phases','vocab_walk_run_phases','vocab_map_owned_tools','vocab_delete_guard')
  LOOP EXECUTE format('ALTER FUNCTION %s SET search_path = public', r.f); END LOOP;

  -- Signed-out visitors may only run the two intentionally public functions
  FOR r IN SELECT p.oid::regprocedure AS f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prosecdef AND has_function_privilege('anon', p.oid, 'execute')
      AND p.proname NOT IN ('log_failed_login','get_project_owner_invitation_by_token')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', r.f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.f);
  END LOOP;

  -- Trigger functions run automatically; nobody needs to call them directly
  FOR r IN SELECT p.oid::regprocedure AS f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prosecdef AND p.prorettype = 'trigger'::regtype
  LOOP EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.f); END LOOP;

  -- Internal-only functions: server code only
  FOR r IN SELECT p.oid::regprocedure AS f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ('notifications_notify_admins','cleanup_old_sessions','vocab_assert_caller','vocab_family_current','vocab_term_payload','vocab_variation_key')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.f);
  END LOOP;
END $$;