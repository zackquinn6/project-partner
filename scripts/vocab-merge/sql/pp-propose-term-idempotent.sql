-- Idempotent vocab_propose_term: if Toolio re-proposes an item that already has an open
-- proposal (mirror gap), return that row instead of raising unique_violation.
-- Apply in Project Partner SQL editor (service role / postgres). Re-runnable.

CREATE OR REPLACE FUNCTION public.vocab_propose_term(
  p_entity text, p_key text, p_name text, p_description text,
  p_item_kind text, p_item_id uuid, p_requested_by text,
  p_parent_key text DEFAULT NULL
)
RETURNS public.vocab_term_proposals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_proposal public.vocab_term_proposals;
  v_parent_entity text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'vocab_propose_term is for the project-partner-vocab function' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_entity NOT IN ('tool', 'material', 'project', 'tool_variation', 'material_variation') THEN
    RAISE EXCEPTION 'entity must be tool, material, project, tool_variation, or material_variation';
  END IF;
  IF p_item_kind NOT IN ('inventory_core', 'project', 'inventory_variant') THEN
    RAISE EXCEPTION 'toolio_item_kind must be inventory_core, project, or inventory_variant';
  END IF;
  IF (p_entity IN ('tool_variation', 'material_variation')) <> (p_item_kind = 'inventory_variant') THEN
    RAISE EXCEPTION 'variant entities require inventory_variant kind';
  END IF;
  IF p_item_kind = 'inventory_variant' THEN
    IF p_parent_key IS NULL THEN
      RAISE EXCEPTION 'parent_key is required for inventory_variant proposals';
    END IF;
    SELECT entity INTO v_parent_entity FROM public.vocab_keys
    WHERE public_key = p_parent_key AND removed_at IS NULL;
    IF p_entity = 'tool_variation' AND v_parent_entity IS DISTINCT FROM 'tool' THEN
      RAISE EXCEPTION 'Parent % is not a live tool', p_parent_key;
    ELSIF p_entity = 'material_variation' AND v_parent_entity IS DISTINCT FROM 'material' THEN
      RAISE EXCEPTION 'Parent % is not a live material', p_parent_key;
    END IF;
  ELSIF p_parent_key IS NOT NULL THEN
    RAISE EXCEPTION 'parent_key is only valid for inventory_variant proposals';
  END IF;
  -- Idempotent: Toolio refresh may re-propose after a mirror gap; return the open row.
  SELECT * INTO v_proposal
  FROM public.vocab_term_proposals
  WHERE toolio_item_id = p_item_id AND status = 'open'
  LIMIT 1;
  IF FOUND THEN
    RETURN v_proposal;
  END IF;

  INSERT INTO public.vocab_term_proposals (
    entity, proposed_key, proposed_name, description, requested_by,
    toolio_item_kind, toolio_item_id, proposed_parent_key, status
  ) VALUES (
    p_entity, p_key, p_name, p_description, p_requested_by,
    p_item_kind, p_item_id, p_parent_key, 'open'
  ) RETURNING * INTO v_proposal;

  PERFORM public.vocab_emit_proposal(v_proposal);
  PERFORM public.notifications_notify_admins(
    'vocab_term_proposal',
    'New shared item from Toolio',
    p_name,
    jsonb_build_object('proposal_id', v_proposal.id, 'entity', p_entity, 'proposed_key', p_key)
  );
  RETURN v_proposal;
END;
$$;
