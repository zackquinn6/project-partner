-- Read-only regression checks: no project or budget records are changed.
DO $test$
DECLARE
  policy_expression text;
  saved_claims text := current_setting('request.jwt.claims', true);
  saved_sub text := current_setting('request.jwt.claim.sub', true);
  stranger uuid := gen_random_uuid();
  project_record record;
  expected_shared boolean;
  checked integer := 0;
BEGIN
  SELECT qual INTO policy_expression FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'project_budget_lines'
    AND policyname = 'project_budget_lines_select_authenticated'
    AND cmd = 'SELECT' AND roles = ARRAY['authenticated']::name[];
  IF policy_expression IS NULL
    OR position('can_caller_read_template_risk_authoring(project_id)' in policy_expression) = 0
    OR position('IS NOT NULL' in policy_expression) = 0 THEN
    RAISE EXCEPTION 'Budget reads must require sign-in and project authorization';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND tablename = 'project_budget_lines' AND cmd IN ('SELECT', 'ALL')
    AND policyname <> 'project_budget_lines_select_authenticated') THEN
    RAISE EXCEPTION 'Unexpected alternative budget read policy';
  END IF;
  FOR project_record IN SELECT id, user_id, is_standard, publish_status, parent_project_id
    FROM public.projects LOOP
    PERFORM set_config('request.jwt.claim.sub', stranger::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
    expected_shared := coalesce(project_record.is_standard, false)
      OR coalesce(project_record.publish_status IN ('published', 'beta-testing'), false)
      OR EXISTS (SELECT 1 FROM public.projects root WHERE root.id = project_record.parent_project_id
        AND root.publish_status IN ('published', 'beta-testing'));
    IF coalesce(public.can_caller_read_template_risk_authoring(project_record.id), false)
      IS DISTINCT FROM expected_shared THEN
      RAISE EXCEPTION 'Unrelated caller access differs from shared-template visibility';
    END IF;
    IF project_record.user_id IS NOT NULL THEN
      PERFORM set_config('request.jwt.claim.sub', project_record.user_id::text, true);
      PERFORM set_config('request.jwt.claims', json_build_object('sub', project_record.user_id, 'role', 'authenticated')::text, true);
      IF NOT coalesce(public.can_caller_read_template_risk_authoring(project_record.id), false) THEN
        RAISE EXCEPTION 'Project owner cannot read budget template';
      END IF;
    END IF;
    checked := checked + 1;
  END LOOP;
  IF checked = 0 THEN RAISE EXCEPTION 'No projects available to exercise authorization'; END IF;
  PERFORM set_config('request.jwt.claim.sub', coalesce(saved_sub, ''), true);
  PERFORM set_config('request.jwt.claims', coalesce(saved_claims, ''), true);
  RAISE NOTICE 'Budget authorization checks passed for % projects', checked;
END;
$test$;