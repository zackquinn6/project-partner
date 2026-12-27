-- Approve maps a Toolio proposal when the proposed key is already that live shared item.
-- Catalog backfill can mint the same key before Toolio's proposal is decided; create stays strict.
-- Re-runnable. Apply in the Project Partner SQL editor.

CREATE OR REPLACE FUNCTION public.vocab_decide_proposal(
  p_proposal_id uuid, p_decision text, p_existing_key text,
  p_entity text, p_category text, p_specialty_scale integer, p_email text
)
RETURNS public.vocab_term_proposals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid;
  v_proposal public.vocab_term_proposals;
  v_result_key text;
  v_entity text;
  v_existing_entity text;
  v_parent_key text;
  v_existing_name text;
  v_existing_parent text;
  v_removed_at timestamptz;
BEGIN
  SELECT u.id INTO v_user FROM auth.users u WHERE lower(u.email) = lower(p_email);
  IF v_user IS NULL OR NOT public.is_admin(v_user) THEN
    RAISE EXCEPTION '% is not a Project Partner admin', p_email USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_proposal FROM public.vocab_term_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown proposal %', p_proposal_id;
  END IF;
  IF v_proposal.status <> 'open' THEN
    RAISE EXCEPTION 'Proposal % is not open', p_proposal_id;
  END IF;

  IF p_decision = 'map' THEN
    IF p_existing_key IS NULL THEN
      RAISE EXCEPTION 'existing_key is required to map a proposal';
    END IF;
    SELECT entity INTO v_existing_entity FROM public.vocab_keys
    WHERE public_key = p_existing_key AND removed_at IS NULL;
    IF v_existing_entity IS NULL THEN
      RAISE EXCEPTION 'No live term %', p_existing_key;
    END IF;
    IF v_proposal.toolio_item_kind = 'inventory_core' AND v_existing_entity NOT IN ('tool', 'material') THEN
      RAISE EXCEPTION 'A product proposal can only map to a tool or material';
    END IF;
    IF v_proposal.toolio_item_kind = 'project' AND v_existing_entity NOT IN ('project', 'category') THEN
      RAISE EXCEPTION 'A project proposal can only map to a project or category';
    END IF;
    IF v_proposal.toolio_item_kind = 'inventory_variant' THEN
      IF v_existing_entity NOT IN ('tool_variation', 'material_variation') THEN
        RAISE EXCEPTION 'A variant proposal can only map to a variation term';
      END IF;
      IF (SELECT parent_public_key FROM public.vocab_keys WHERE public_key = p_existing_key)
         IS DISTINCT FROM v_proposal.proposed_parent_key THEN
        RAISE EXCEPTION 'Mapped variation must share parent %', v_proposal.proposed_parent_key;
      END IF;
    END IF;
    v_result_key := p_existing_key;
    UPDATE public.vocab_term_proposals SET
      status = 'mapped', result_key = v_result_key, decided_by = p_email, decided_at = now(), updated_at = now()
    WHERE id = p_proposal_id RETURNING * INTO v_proposal;

  ELSIF p_decision = 'approve' THEN
    SELECT entity, parent_public_key, removed_at
      INTO v_existing_entity, v_existing_parent, v_removed_at
    FROM public.vocab_keys
    WHERE public_key = v_proposal.proposed_key;

    IF FOUND AND v_removed_at IS NULL THEN
      IF v_proposal.toolio_item_kind = 'inventory_core' THEN
        IF v_existing_entity = 'tool' THEN
          SELECT name INTO v_existing_name FROM public.tools WHERE public_key = v_proposal.proposed_key;
        ELSIF v_existing_entity = 'material' THEN
          SELECT name INTO v_existing_name FROM public.materials WHERE public_key = v_proposal.proposed_key;
        END IF;
        IF v_existing_entity NOT IN ('tool', 'material')
           OR v_existing_name IS NULL
           OR public.vocab_name_key(v_existing_name) IS DISTINCT FROM public.vocab_name_key(v_proposal.proposed_name) THEN
          RAISE EXCEPTION 'Key % already exists for a different item; map this proposal by hand', v_proposal.proposed_key;
        END IF;
      ELSIF v_proposal.toolio_item_kind = 'inventory_variant' THEN
        IF v_existing_entity = 'tool_variation' THEN
          SELECT name INTO v_existing_name FROM public.tool_variations WHERE public_key = v_proposal.proposed_key;
        ELSIF v_existing_entity = 'material_variation' THEN
          SELECT name INTO v_existing_name FROM public.materials_variants WHERE public_key = v_proposal.proposed_key;
        END IF;
        IF v_existing_entity NOT IN ('tool_variation', 'material_variation')
           OR v_existing_parent IS DISTINCT FROM v_proposal.proposed_parent_key
           OR v_existing_name IS NULL
           OR public.vocab_name_key(v_existing_name) IS DISTINCT FROM public.vocab_name_key(v_proposal.proposed_name) THEN
          RAISE EXCEPTION 'Key % already exists for a different item; map this proposal by hand', v_proposal.proposed_key;
        END IF;
      ELSIF v_proposal.toolio_item_kind = 'project' THEN
        IF v_existing_entity = 'project' THEN
          SELECT name INTO v_existing_name
          FROM public.projects
          WHERE public_key = v_proposal.proposed_key AND parent_project_id IS NULL;
        ELSIF v_existing_entity = 'category' THEN
          SELECT name INTO v_existing_name FROM public.project_categories WHERE public_key = v_proposal.proposed_key;
        END IF;
        IF v_existing_entity NOT IN ('project', 'category')
           OR v_existing_name IS NULL
           OR public.vocab_name_key(v_existing_name) IS DISTINCT FROM public.vocab_name_key(v_proposal.proposed_name) THEN
          RAISE EXCEPTION 'Key % already exists for a different item; map this proposal by hand', v_proposal.proposed_key;
        END IF;
      ELSE
        RAISE EXCEPTION 'Unknown toolio_item_kind %', v_proposal.toolio_item_kind;
      END IF;

      v_result_key := v_proposal.proposed_key;
      UPDATE public.vocab_term_proposals SET
        status = 'mapped', result_key = v_result_key, decided_by = p_email, decided_at = now(), updated_at = now()
      WHERE id = p_proposal_id RETURNING * INTO v_proposal;

    ELSE
      IF v_proposal.toolio_item_kind = 'inventory_variant' THEN
        v_entity := v_proposal.entity;
        v_parent_key := v_proposal.proposed_parent_key;
        IF v_parent_key IS NULL THEN
          RAISE EXCEPTION 'Proposal % is missing proposed_parent_key', p_proposal_id;
        END IF;
        PERFORM public.vocab_create_term(
          v_entity, v_proposal.proposed_key, v_proposal.proposed_name, v_proposal.description,
          v_parent_key, NULL, p_email
        );
      ELSIF v_proposal.toolio_item_kind = 'inventory_core' THEN
        v_entity := coalesce(p_entity, v_proposal.entity);
        IF v_entity NOT IN ('tool', 'material') THEN
          RAISE EXCEPTION 'Approve a product as tool or material';
        END IF;
        PERFORM public.vocab_create_term(
          v_entity, v_proposal.proposed_key, v_proposal.proposed_name, v_proposal.description,
          p_category, p_specialty_scale, p_email
        );
      ELSIF v_proposal.toolio_item_kind = 'project' THEN
        PERFORM public.vocab_create_term(
          'project', v_proposal.proposed_key, v_proposal.proposed_name, v_proposal.description,
          p_category, NULL, p_email
        );
      ELSE
        RAISE EXCEPTION 'Unknown toolio_item_kind %', v_proposal.toolio_item_kind;
      END IF;
      v_result_key := v_proposal.proposed_key;
      UPDATE public.vocab_term_proposals SET
        status = 'approved', result_key = v_result_key, decided_by = p_email, decided_at = now(), updated_at = now(),
        entity = CASE WHEN v_proposal.toolio_item_kind = 'inventory_core' THEN coalesce(p_entity, entity) ELSE entity END
      WHERE id = p_proposal_id RETURNING * INTO v_proposal;
    END IF;
  ELSE
    RAISE EXCEPTION 'decision must be approve or map';
  END IF;

  PERFORM public.vocab_emit_proposal(v_proposal);
  RETURN v_proposal;
END;
$$;

REVOKE ALL ON FUNCTION public.vocab_decide_proposal(uuid, text, text, text, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vocab_decide_proposal(uuid, text, text, text, text, integer, text) TO authenticated;
