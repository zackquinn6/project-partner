CREATE OR REPLACE FUNCTION public.assert_caller_owns_project_run(p_run_id uuid)
 RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_owner uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT pr.user_id INTO v_owner FROM public.project_runs pr WHERE pr.id = p_run_id;
  IF v_owner IS NULL OR v_owner IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Not authorized for project run %', p_run_id;
  END IF;
  RETURN v_owner;
END;
$function$;

CREATE OR REPLACE FUNCTION public.copy_project_assumptions_to_run(p_run_id uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_owner uuid; v_project_id uuid; v_phases jsonb; v_foundation_id uuid; v_root_id uuid;
  v_source_ids uuid[]; v_inserted integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT pr.user_id, pr.project_id, pr.phases INTO v_owner, v_project_id, v_phases
  FROM public.project_runs pr WHERE pr.id = p_run_id;
  IF v_owner IS NULL THEN RAISE EXCEPTION 'Project run % not found', p_run_id; END IF;
  IF v_owner IS DISTINCT FROM auth.uid() AND NOT coalesce(public.is_caller_admin(), false) THEN
    RAISE EXCEPTION 'Not authorized for project run %', p_run_id;
  END IF;
  IF v_project_id IS NULL THEN RAISE EXCEPTION 'Project run % has no template project', p_run_id; END IF;
  v_foundation_id := public.standard_foundation_project_id();
  v_root_id := public.project_template_root_id(v_project_id);
  SELECT ARRAY(
    SELECT DISTINCT x.source_id FROM (
      SELECT v_foundation_id AS source_id
      UNION ALL SELECT v_root_id
      UNION ALL SELECT (phase.value->>'sourceProjectId')::uuid
      FROM jsonb_array_elements(public.project_run_phases_array(v_phases)) AS phase(value)
      WHERE phase.value->>'sourceProjectId' ~ '^[0-9a-fA-F-]{36}$'
    ) x) INTO v_source_ids;
  DELETE FROM public.project_run_assumptions WHERE project_run_id = p_run_id;
  INSERT INTO public.project_run_assumptions (
    project_run_id, source_assumption_id, source_project_id, source_level,
    statement, category, protected_goals, handling,
    check_operation_step_id, check_output_id, branch_operation_id, display_order)
  SELECT p_run_id, pa.id, pa.project_id,
    CASE WHEN pa.project_id = v_foundation_id THEN 'foundation' ELSE 'template' END,
    pa.statement, pa.category, pa.protected_goals, pa.handling,
    pa.check_operation_step_id, pa.check_output_id, pa.branch_operation_id, pa.display_order
  FROM public.project_assumptions pa WHERE pa.project_id = ANY (v_source_ids);
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$function$;

CREATE OR REPLACE FUNCTION public.accept_project_owner_invitation(p_invitation_id uuid)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  po_row public.project_owners%rowtype; uid uuid := auth.uid();
  auth_email text; v_confirmed timestamptz; rows_updated int;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  select email, email_confirmed_at into auth_email, v_confirmed from auth.users where id = uid;
  if v_confirmed is null then raise exception 'Please confirm your email address first'; end if;
  select * into po_row from public.project_owners
  where id = p_invitation_id and invitation_status = 'pending' for update;
  if not found then raise exception 'Invitation not found or not pending'; end if;
  if po_row.expires_at is not null and po_row.expires_at < now() then
    raise exception 'This invitation has expired'; end if;
  if po_row.invited_user_id is not null and po_row.invited_user_id is distinct from uid then
    raise exception 'This invitation is for a different account'; end if;
  if po_row.invited_email is not null
     and lower(trim(po_row.invited_email)) is distinct from lower(trim(auth_email)) then
    raise exception 'This invitation is for a different account'; end if;
  update public.project_owners set user_id = uid, invited_user_id = uid, invitation_status = null,
    invitation_token = null, expires_at = null, terms_version = null, invited_email = null, updated_at = now()
  where id = p_invitation_id;
  get diagnostics rows_updated = row_count;
  if rows_updated = 0 then raise exception 'Could not update invitation'; end if;
  update public.user_profiles set roles = case when roles @> array['project_owner']::text[] then roles
      else array_append(coalesce(roles, array[]::text[]), 'project_owner') end, updated_at = now()
  where user_id = uid;
  return json_build_object('ok', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.complete_project_owner_invitation(p_invitation_id uuid, p_terms_version text DEFAULT '1.0'::text, p_user_agent text DEFAULT NULL::text)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); v_email text; v_confirmed timestamptz; rows_updated int;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT lower(email), email_confirmed_at INTO v_email, v_confirmed FROM auth.users WHERE id = uid;
  IF v_confirmed IS NULL THEN RAISE EXCEPTION 'Please confirm your email address first'; END IF;
  UPDATE public.project_owners SET
    user_id = coalesce(user_id, uid), invited_user_id = uid, invitation_status = null,
    invitation_token = null, expires_at = null, terms_version = null, invited_email = null, updated_at = now()
  WHERE id = p_invitation_id
    AND invitation_status = 'pending'
    AND (expires_at IS NULL OR expires_at >= now())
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

REVOKE EXECUTE ON FUNCTION public.assert_caller_owns_project_run(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.copy_project_assumptions_to_run(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.acknowledge_project_run_assumptions(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.close_project_run_guarantee_claim_recovered(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_caller_owns_project_run(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.copy_project_assumptions_to_run(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.acknowledge_project_run_assumptions(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_project_run_guarantee_claim_recovered(uuid) TO authenticated;