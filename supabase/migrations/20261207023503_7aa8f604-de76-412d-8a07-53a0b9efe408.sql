CREATE OR REPLACE FUNCTION public.accept_project_owner_invitation(p_invitation_id uuid)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  po_row public.project_owners%rowtype;
  uid uuid := auth.uid();
  auth_email text;
  rows_updated int;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  select email into auth_email from auth.users where id = uid;
  select * into po_row from public.project_owners
  where id = p_invitation_id and invitation_status = 'pending' for update;
  if not found then raise exception 'Invitation not found or not pending'; end if;
  if po_row.expires_at is not null and po_row.expires_at < now() then
    raise exception 'This invitation has expired';
  end if;
  if po_row.invited_user_id is not null and po_row.invited_user_id is distinct from uid then
    raise exception 'This invitation is for a different account';
  end if;
  if po_row.invited_email is not null and auth_email is not null
     and lower(trim(po_row.invited_email)) is distinct from lower(trim(auth_email)) then
    raise exception 'This invitation is for a different account';
  end if;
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

DO $do$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.attach_foundational_project(uuid,uuid)'::regprocedure) INTO d;
  d := replace(d, $r$  v_foundation_root := public.project_family_root_id(p_foundation_project_id);$r$,
$r$  IF NOT (
    public.can_caller_edit_project(p_foundation_project_id)
    OR EXISTS (SELECT 1 FROM public.projects lp
               WHERE lp.id = public.latest_published_in_family(p_foundation_project_id)
                 AND lp.publish_status = 'published')
  ) THEN
    RAISE EXCEPTION 'Not authorized to use this foundation';
  END IF;

  v_foundation_root := public.project_family_root_id(p_foundation_project_id);$r$);
  IF position('Not authorized to use this foundation' in d) = 0 THEN RAISE EXCEPTION 'patch failed'; END IF;
  EXECUTE d;
END $do$;