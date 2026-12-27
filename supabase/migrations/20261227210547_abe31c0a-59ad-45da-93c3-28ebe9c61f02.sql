CREATE OR REPLACE FUNCTION public.accept_project_owner_invitation(p_invitation_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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
  -- The issuer must still hold the right to invite (administrator) at acceptance time.
  if po_row.invited_by is null or not exists (
    select 1 from public.user_profiles issuer
    where issuer.user_id = po_row.invited_by and issuer.roles @> array['admin']::text[]
  ) then
    raise exception 'This invitation is no longer valid'; end if;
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
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); v_email text; v_confirmed timestamptz; rows_updated int;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT lower(email), email_confirmed_at INTO v_email, v_confirmed FROM auth.users WHERE id = uid;
  IF v_confirmed IS NULL THEN RAISE EXCEPTION 'Please confirm your email address first'; END IF;
  UPDATE public.project_owners po SET
    user_id = coalesce(po.user_id, uid), invited_user_id = uid, invitation_status = null,
    invitation_token = null, expires_at = null, terms_version = null, invited_email = null, updated_at = now()
  WHERE po.id = p_invitation_id
    AND po.invitation_status = 'pending'
    AND (po.expires_at IS NULL OR po.expires_at >= now())
    AND (po.invited_user_id = uid OR (po.invited_user_id IS NULL AND lower(po.invited_email) = v_email))
    -- The issuer must still hold the right to invite (administrator) at acceptance time.
    AND EXISTS (
      SELECT 1 FROM public.user_profiles issuer
      WHERE issuer.user_id = po.invited_by AND issuer.roles @> array['admin']::text[]
    );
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

CREATE OR REPLACE FUNCTION public.get_project_owner_invitation_by_token(p_token text)
 RETURNS TABLE(id uuid, project_id uuid, project_name text, invited_email text, status text, expires_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    po.id,
    po.project_id,
    coalesce(p.name, '')::text as project_name,
    coalesce(po.invited_email, '')::text as invited_email,
    coalesce(po.invitation_status, 'pending')::text as status,
    po.expires_at
  from public.project_owners po
  left join public.projects p on p.id = po.project_id
  where po.invitation_token = p_token
    and po.invitation_status = 'pending'
    and (po.expires_at is null or po.expires_at > now())
    and exists (
      select 1 from public.user_profiles issuer
      where issuer.user_id = po.invited_by and issuer.roles @> array['admin']::text[]
    );
$function$;

REVOKE ALL ON FUNCTION public.accept_project_owner_invitation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_project_owner_invitation(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_project_owner_invitation(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.complete_project_owner_invitation(uuid, text, text) TO authenticated, service_role;