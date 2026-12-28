-- Read-only regression checks: catalog templates are readable; drafts stay closed.
DO $test$
DECLARE
  policy_expression text;
BEGIN
  SELECT qual INTO policy_expression FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'projects'
    AND policyname = 'projects_select_public_catalog'
    AND cmd = 'SELECT';
  IF policy_expression IS NULL
    OR position('is_public_catalog_project(id)' in policy_expression) = 0 THEN
    RAISE EXCEPTION 'Catalog reads must use is_public_catalog_project';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'is_public_catalog_project'
  ) THEN
    RAISE EXCEPTION 'is_public_catalog_project is missing';
  END IF;

  SELECT qual INTO policy_expression FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'projects'
    AND policyname = 'projects_select_authenticated_template'
    AND cmd = 'SELECT';
  IF policy_expression IS NULL
    OR position('can_caller_read_template_risk_authoring(id)' in policy_expression) = 0
    OR position('auth.uid()' in policy_expression) = 0 THEN
    RAISE EXCEPTION 'Signed-in template project reads must require sign-in and project authorization';
  END IF;

  SELECT qual INTO policy_expression FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'project_phases'
    AND policyname = 'project_phases_select_authenticated_template'
    AND cmd = 'SELECT';
  IF policy_expression IS NULL
    OR position('can_caller_read_template_risk_authoring(project_id)' in policy_expression) = 0
    OR position('auth.uid()' in policy_expression) = 0 THEN
    RAISE EXCEPTION 'Signed-in template phase reads must require sign-in and project authorization';
  END IF;

  SELECT qual INTO policy_expression FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'phase_operations'
    AND policyname = 'phase_operations_select_authenticated_template'
    AND cmd = 'SELECT';
  IF policy_expression IS NULL
    OR position('can_caller_read_template_risk_authoring(pp.project_id)' in policy_expression) = 0
    OR position('auth.uid()' in policy_expression) = 0 THEN
    RAISE EXCEPTION 'Signed-in template operation reads must require sign-in and project authorization';
  END IF;

  SELECT qual INTO policy_expression FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'operation_steps'
    AND policyname = 'operation_steps_select_authenticated_template'
    AND cmd = 'SELECT';
  IF policy_expression IS NULL
    OR position('can_caller_read_template_risk_authoring(pp.project_id)' in policy_expression) = 0
    OR position('auth.uid()' in policy_expression) = 0 THEN
    RAISE EXCEPTION 'Signed-in template step reads must require sign-in and project authorization';
  END IF;

  SELECT qual INTO policy_expression FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'step_instructions'
    AND policyname = 'step_instructions_select_authenticated_template'
    AND cmd = 'SELECT';
  IF policy_expression IS NULL
    OR position('can_caller_read_template_risk_authoring(pp.project_id)' in policy_expression) = 0
    OR position('auth.uid()' in policy_expression) = 0 THEN
    RAISE EXCEPTION 'Signed-in template instruction reads must require sign-in and project authorization';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.is_standard IS TRUE
      AND public.is_public_catalog_project(p.id)
  ) THEN
    RAISE EXCEPTION 'Standard Foundation must stay out of the public catalog';
  END IF;

  RAISE NOTICE 'Catalog project read checks passed';
END
$test$;
