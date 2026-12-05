CREATE OR REPLACE FUNCTION public.create_project_with_standard_foundation(p_project_name text, p_project_description text, p_category text DEFAULT 'general'::text, p_created_by uuid DEFAULT auth.uid())
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE new_project_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF p_created_by IS DISTINCT FROM auth.uid() AND NOT public.is_caller_admin() THEN
    RAISE EXCEPTION 'Cannot create projects for another user';
  END IF;
  INSERT INTO public.projects (name, description, category, publish_status, user_id)
  VALUES (p_project_name, p_project_description, ARRAY[COALESCE(p_category, 'general')], 'draft', COALESCE(p_created_by, auth.uid()))
  RETURNING id INTO new_project_id;
  RETURN new_project_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.log_comprehensive_security_event(p_event_type text, p_severity text, p_description text, p_user_id uuid DEFAULT NULL::uuid, p_user_email text DEFAULT NULL::text, p_ip_address text DEFAULT NULL::text, p_user_agent text DEFAULT NULL::text, p_additional_data jsonb DEFAULT NULL::jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_user_id UUID; v_metadata JSONB; v_ip INET;
BEGIN
  IF p_event_type IS NULL OR btrim(p_event_type) = '' THEN RAISE EXCEPTION 'p_event_type is required'; END IF;
  IF p_description IS NULL OR btrim(p_description) = '' THEN RAISE EXCEPTION 'p_description is required'; END IF;
  IF p_severity IS NULL OR p_severity NOT IN ('low','medium','high','critical') THEN
    RAISE EXCEPTION 'p_severity must be one of: low, medium, high, critical';
  END IF;
  -- Bind to the caller unless running as service role / internal
  IF auth.uid() IS NOT NULL THEN
    v_user_id := auth.uid();
  ELSE
    v_user_id := p_user_id;
  END IF;
  v_ip := CASE WHEN p_ip_address IS NULL THEN NULL ELSE p_ip_address::INET END;
  IF p_user_email IS NULL THEN v_metadata := p_additional_data;
  ELSIF p_additional_data IS NULL THEN v_metadata := jsonb_build_object('user_email', p_user_email);
  ELSE v_metadata := p_additional_data || jsonb_build_object('user_email', p_user_email);
  END IF;
  INSERT INTO public.security_events (event_type, severity, description, user_id, ip_address, user_agent, metadata)
  VALUES (p_event_type, p_severity, p_description, v_user_id, v_ip, p_user_agent, v_metadata);
END;
$function$;

CREATE OR REPLACE FUNCTION public.copy_project_quality_levels_to_run(p_run_id uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_host_project_id uuid; v_owner uuid; v_source_ids uuid[]; v_inserted integer := 0;
BEGIN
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

CREATE OR REPLACE FUNCTION public.complete_project_owner_invitation(p_invitation_id uuid, p_terms_version text DEFAULT '1.0'::text, p_user_agent text DEFAULT NULL::text)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); v_email text; rows_updated int;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = uid;
  UPDATE public.project_owners SET
    user_id = coalesce(user_id, uid), invited_user_id = uid, invitation_status = null,
    invitation_token = null, expires_at = null, terms_version = null, invited_email = null, updated_at = now()
  WHERE id = p_invitation_id
    AND invitation_status = 'pending'
    AND (invited_user_id = uid OR (invited_user_id IS NULL AND lower(invited_email) = v_email));
  GET DIAGNOSTICS rows_updated = row_count;
  IF rows_updated = 0 THEN RAISE EXCEPTION 'Invitation not found or not pending'; END IF;
  UPDATE public.user_profiles SET
    roles = CASE WHEN roles @> array['project_owner']::text[] THEN roles
                 ELSE array_append(coalesce(roles, array[]::text[]), 'project_owner') END,
    updated_at = now()
  WHERE user_id = uid;
  RETURN json_build_object('ok', true, 'terms_version', p_terms_version, 'user_agent', p_user_agent);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_project_workflow_with_standards(p_project_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  standard_project_id uuid; workflow_json jsonb; standard_phases_json jsonb; custom_phases_json jsonb;
  is_standard_project boolean; template_phases_fallback jsonb;
BEGIN
  -- Caller must be able to read the project: published catalog, owner/editor, or admin
  IF NOT EXISTS (
    SELECT 1 FROM public.projects p WHERE p.id = p_project_id AND (
      p.is_standard = true
      OR p.publish_status IN ('published','beta-testing')
      OR p.user_id = auth.uid()
      OR public.can_caller_edit_project(p.id)
      OR public.is_caller_admin()
    )
  ) THEN
    RAISE EXCEPTION 'Project not found';
  END IF;

  SELECT id INTO standard_project_id FROM public.projects WHERE is_standard = true LIMIT 1;
  IF standard_project_id IS NULL THEN standard_project_id := 'd82dff80-e8ac-4511-be46-3d0e64bb5fc5'::uuid; END IF;
  SELECT COALESCE(p.is_standard, false) INTO is_standard_project FROM public.projects p WHERE p.id = p_project_id;
  IF is_standard_project = true OR p_project_id = standard_project_id THEN
    SELECT public.rebuild_phases_json_from_project_phases_internal(p_project_id) INTO workflow_json;
    RETURN COALESCE(workflow_json, '[]'::jsonb);
  END IF;
  SELECT public.rebuild_phases_json_from_project_phases_internal(standard_project_id) INTO standard_phases_json;
  SELECT COALESCE(jsonb_agg(phase), '[]'::jsonb) INTO custom_phases_json
  FROM (SELECT public.rebuild_phases_json_from_project_phases_internal(p_project_id) AS all_phases) phases_data,
  LATERAL jsonb_array_elements(COALESCE(phases_data.all_phases, '[]'::jsonb)) AS phase
  WHERE (phase->>'isStandard') IS DISTINCT FROM 'true';
  workflow_json := COALESCE(standard_phases_json, '[]'::jsonb) || COALESCE(custom_phases_json, '[]'::jsonb);
  workflow_json := public.filter_hidden_operations_from_workflow(p_project_id, workflow_json);
  IF workflow_json IS NULL OR jsonb_array_length(workflow_json) = 0 THEN
    SELECT p.phases INTO template_phases_fallback FROM public.projects p WHERE p.id = p_project_id;
    IF template_phases_fallback IS NOT NULL AND jsonb_array_length(COALESCE(template_phases_fallback, '[]'::jsonb)) > 0 THEN
      RETURN public.filter_hidden_operations_from_workflow(p_project_id, template_phases_fallback);
    END IF;
  END IF;
  RETURN COALESCE(workflow_json, '[]'::jsonb);
END;
$function$;

-- Rate-limit probe: bind identifier to the caller
CREATE OR REPLACE FUNCTION public.enhanced_rate_limit_check(identifier text, operation_type text, max_attempts integer DEFAULT 10, window_minutes integer DEFAULT 15)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE attempt_count INTEGER; window_start TIMESTAMPTZ; v_ident text;
BEGIN
  IF operation_type IS NULL OR btrim(operation_type) = '' THEN RAISE EXCEPTION 'operation_type is required'; END IF;
  max_attempts := GREATEST(COALESCE(max_attempts, 10), 5);
  window_minutes := LEAST(GREATEST(COALESCE(window_minutes, 15), 1), 60);
  v_ident := COALESCE(auth.uid()::text, identifier);
  IF v_ident IS NULL OR btrim(v_ident) = '' THEN RAISE EXCEPTION 'identifier is required'; END IF;
  window_start := now() - (window_minutes || ' minutes')::INTERVAL;
  SELECT COUNT(*) INTO attempt_count FROM public.security_events
  WHERE metadata->>'identifier' = v_ident AND metadata->>'operation_type' = operation_type AND created_at > window_start;
  IF attempt_count >= max_attempts THEN
    PERFORM public.log_comprehensive_security_event('rate_limit_exceeded','high','Rate limit exceeded for operation: ' || operation_type, auth.uid(), NULL, NULL, NULL,
      jsonb_build_object('identifier', v_ident, 'operation_type', operation_type));
    RETURN FALSE;
  END IF;
  PERFORM public.log_comprehensive_security_event('rate_limit_check','low','Rate limit check passed for operation: ' || operation_type, auth.uid(), NULL, NULL, NULL,
    jsonb_build_object('identifier', v_ident, 'operation_type', operation_type));
  RETURN TRUE;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.vocab_rebuild_family_tools(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vocab_rebuild_family_tools(uuid) TO service_role;