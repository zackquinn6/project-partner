CREATE OR REPLACE FUNCTION public.copy_project_quality_levels_to_run(p_run_id uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_host_project_id uuid; v_owner uuid; v_source_ids uuid[]; v_inserted integer := 0;
BEGIN
  IF auth.uid() IS NULL AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT project_id, user_id INTO v_host_project_id, v_owner FROM public.project_runs WHERE id = p_run_id;
  IF v_host_project_id IS NULL THEN
    RAISE EXCEPTION 'copy_project_quality_levels_to_run: run not found';
  END IF;
  IF auth.uid() IS NOT NULL AND v_owner IS DISTINCT FROM auth.uid() AND NOT public.is_caller_admin() THEN
    RAISE EXCEPTION 'Not authorized for this project run';
  END IF;
  SELECT ARRAY(
    SELECT DISTINCT x.source_id FROM (
      SELECT v_host_project_id AS source_id
      UNION ALL
      SELECT (phase.value->>'sourceProjectId')::uuid
      FROM public.project_runs pr
      CROSS JOIN LATERAL jsonb_array_elements(COALESCE(pr.phases, '[]'::jsonb)) AS phase(value)
      WHERE pr.id = p_run_id AND phase.value->>'sourceProjectId' ~ '^[0-9a-fA-F-]{36}$'
    ) x WHERE x.source_id IS NOT NULL
  ) INTO v_source_ids;
  DELETE FROM public.project_run_quality_levels WHERE project_run_id = p_run_id;
  INSERT INTO public.project_run_quality_levels (project_run_id, source_project_id, source_project_name, quality_level, kickoff_summary, outcome_summary, process_summary, vs_lower_summary, example_image_urls)
  SELECT p_run_id, pql.project_id, COALESCE(p.name, pql.project_id::text), pql.quality_level, pql.kickoff_summary, pql.outcome_summary, pql.process_summary, pql.vs_lower_summary, pql.example_image_urls
  FROM public.project_quality_levels pql JOIN public.projects p ON p.id = pql.project_id
  WHERE pql.project_id = ANY (v_source_ids);
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.copy_project_quality_levels_to_run(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.copy_project_quality_levels_to_run(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.log_failed_login(user_email text, ip_addr text DEFAULT NULL::text, user_agent_string text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.failed_login_attempts (user_email, ip_address, user_agent)
  VALUES (left(user_email, 255), left(ip_addr, 64), left(user_agent_string, 512));
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_admin(check_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NOT NULL
         AND check_user_id IS DISTINCT FROM auth.uid()
         AND NOT EXISTS (SELECT 1 FROM public.user_profiles me WHERE me.user_id = auth.uid() AND 'admin' = ANY(COALESCE(me.roles, ARRAY[]::text[])))
      THEN false
    ELSE COALESCE((SELECT 'admin' = ANY (COALESCE(up.roles, ARRAY[]::text[])) FROM public.user_profiles up WHERE up.user_id = check_user_id), false)
  END;
$function$;