-- 1) Proposal decisions: the acting administrator comes from the signed-in session, never from a supplied email.
ALTER FUNCTION public.vocab_decide_proposal(uuid, text, text, text, text, integer, text)
  RENAME TO vocab_decide_proposal_internal;

REVOKE ALL ON FUNCTION public.vocab_decide_proposal_internal(uuid, text, text, text, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vocab_decide_proposal_internal(uuid, text, text, text, text, integer, text) TO service_role;

CREATE FUNCTION public.vocab_decide_proposal(
  p_proposal_id uuid,
  p_decision text,
  p_existing_key text,
  p_entity text,
  p_category text,
  p_specialty_scale integer,
  p_email text
)
RETURNS public.vocab_term_proposals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
BEGIN
  IF auth.role() = 'service_role' THEN
    -- Trusted server-to-server caller; the internal function still requires this email to be an admin.
    v_email := p_email;
  ELSE
    IF auth.uid() IS NULL OR NOT public.is_caller_admin() THEN
      RAISE EXCEPTION 'Only a Project Partner admin can decide proposals' USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- Ignore the supplied email: record the signed-in administrator's own account.
    SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
    IF v_email IS NULL THEN
      RAISE EXCEPTION 'Signed-in account has no email' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  RETURN public.vocab_decide_proposal_internal(
    p_proposal_id, p_decision, p_existing_key, p_entity, p_category, p_specialty_scale, v_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vocab_decide_proposal(uuid, text, text, text, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vocab_decide_proposal(uuid, text, text, text, text, integer, text) TO authenticated, service_role;

-- 2) Rental attribution: one handoff links to at most one rental order.
CREATE UNIQUE INDEX IF NOT EXISTS project_run_toolio_orders_one_per_handoff
  ON public.project_run_toolio_orders (handoff_id)
  WHERE handoff_id IS NOT NULL;