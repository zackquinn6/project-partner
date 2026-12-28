-- Family structure and step tool lists resolve variation and core library ids.
-- A named core emits its own key. Rebuild uses the current family revision, including drafts.
-- Re-runnable. ASCII only.

CREATE OR REPLACE FUNCTION public.vocab_library_term(p_library_id text)
RETURNS TABLE (
  term_key text,
  kind text,
  item_name text,
  is_core_with_variations boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_library_id IS NULL OR btrim(p_library_id) = '' THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.tool_variations v WHERE v.id::text = p_library_id AND v.public_key IS NOT NULL) THEN
    RETURN QUERY
    SELECT v.public_key, 'tool'::text, v.name, false
    FROM public.tool_variations v
    WHERE v.id::text = p_library_id AND v.public_key IS NOT NULL;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.materials_variants m WHERE m.id::text = p_library_id AND m.public_key IS NOT NULL) THEN
    RETURN QUERY
    SELECT m.public_key, 'material'::text, m.name, false
    FROM public.materials_variants m
    WHERE m.id::text = p_library_id AND m.public_key IS NOT NULL;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.tools t WHERE t.id::text = p_library_id AND t.public_key IS NOT NULL) THEN
    RETURN QUERY
    SELECT t.public_key, 'tool'::text, t.name,
           EXISTS (SELECT 1 FROM public.tool_variations v WHERE v.core_item_id = t.id AND v.public_key IS NOT NULL)
    FROM public.tools t
    WHERE t.id::text = p_library_id AND t.public_key IS NOT NULL;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.materials m WHERE m.id::text = p_library_id AND m.public_key IS NOT NULL) THEN
    RETURN QUERY
    SELECT m.public_key, 'material'::text, m.name,
           EXISTS (SELECT 1 FROM public.materials_variants v WHERE v.material_id = m.id AND v.public_key IS NOT NULL)
    FROM public.materials m
    WHERE m.id::text = p_library_id AND m.public_key IS NOT NULL;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.vocab_family_structure(p_family_key text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_root uuid;
  v_rev uuid;
  v_phases jsonb := '[]'::jsonb;
  v_gaps jsonb := '[]'::jsonb;
  v_phase record;
  v_op record;
  v_step record;
  v_entry jsonb;
  v_lib record;
  v_items jsonb;
  v_ops jsonb;
  v_steps jsonb;
  v_phase_order integer := 0;
  v_op_order integer;
  v_step_order integer;
  v_kind text;
  v_owned boolean;
  v_content_phase uuid;
BEGIN
  SELECT p.id INTO v_root
  FROM public.projects p
  WHERE p.public_key = p_family_key AND p.parent_project_id IS NULL;
  IF v_root IS NULL THEN
    RAISE EXCEPTION 'vocab: family % not found', p_family_key;
  END IF;

  v_rev := public.vocab_family_current(v_root);
  IF v_rev IS NULL THEN
    v_rev := v_root;
  END IF;

  FOR v_phase IN
    SELECT ph.*
    FROM public.project_phases ph
    WHERE ph.project_id = v_rev
    ORDER BY public.vocab_phase_sort_key(ph.position_rule, ph.position_value), ph.created_at, ph.id
  LOOP
    v_phase_order := v_phase_order + 1;
    v_owned := v_phase.is_standard IS NOT TRUE
      AND v_phase.is_linked IS NOT TRUE
      AND v_phase.source_phase_id IS NULL
      AND v_phase.source_project_id IS NULL;
    v_content_phase := COALESCE(v_phase.source_phase_id, v_phase.id);
    v_ops := '[]'::jsonb;
    v_op_order := 0;

    FOR v_op IN
      SELECT op.*
      FROM public.phase_operations op
      WHERE op.phase_id = v_content_phase
      ORDER BY op.display_order, op.created_at, op.id
    LOOP
      v_op_order := v_op_order + 1;
      v_steps := '[]'::jsonb;
      v_step_order := 0;

      FOR v_step IN
        SELECT s.*
        FROM public.operation_steps s
        WHERE s.operation_id = v_op.id
        ORDER BY s.display_order, s.created_at, s.id
      LOOP
        v_step_order := v_step_order + 1;
        v_items := '[]'::jsonb;

        FOR v_kind, v_entry IN
          SELECT 'tool', e.value
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_step.tools) = 'array' THEN v_step.tools ELSE '[]'::jsonb END) e
          UNION ALL
          SELECT 'material', e.value
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_step.materials) = 'array' THEN v_step.materials ELSE '[]'::jsonb END) e
        LOOP
          SELECT * INTO v_lib FROM public.vocab_library_term(v_entry->>'library_id');
          IF v_lib.term_key IS NULL THEN
            v_gaps := v_gaps || jsonb_build_array(jsonb_build_object(
              'kind', v_kind,
              'gap_kind', 'unresolved',
              'step_key', v_step.structure_key,
              'step_title', v_step.step_title,
              'entry_name', COALESCE(v_entry->>'name', v_entry->>'library_id')
            ));
            CONTINUE;
          END IF;
          v_items := v_items || jsonb_build_array(jsonb_build_object(
            'kind', v_lib.kind,
            'entry_id', COALESCE(v_entry->>'id', v_step.structure_key || '-' || v_lib.term_key),
            'quantity', CASE WHEN jsonb_typeof(v_entry->'quantity') = 'number' THEN v_entry->'quantity' ELSE '1'::jsonb END,
            'term_key', v_lib.term_key,
            'substitute_of', CASE WHEN v_entry ? 'parentId' THEN v_entry->>'parentId' ELSE NULL END
          ));
        END LOOP;

        v_steps := v_steps || jsonb_build_array(jsonb_build_object(
          'key', v_step.structure_key,
          'title', v_step.step_title,
          'order', v_step_order,
          'flow_type', v_step.flow_type,
          'items', v_items
        ));
      END LOOP;

      v_ops := v_ops || jsonb_build_array(jsonb_build_object(
        'key', v_op.structure_key,
        'name', v_op.operation_name,
        'order', v_op_order,
        'flow_type', v_op.flow_type,
        'steps', v_steps
      ));
    END LOOP;

    v_phases := v_phases || jsonb_build_array(jsonb_build_object(
      'key', v_phase.structure_key,
      'name', v_phase.name,
      'order', v_phase_order,
      'owned', v_owned,
      'operations', v_ops
    ));
  END LOOP;

  RETURN jsonb_build_object('phases', v_phases, 'gaps', v_gaps);
END;
$$;

CREATE OR REPLACE FUNCTION public.vocab_record_structure_gaps(p_family_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.vocab_family_structure(p_family_key);
END;
$$;

CREATE OR REPLACE FUNCTION public.vocab_rebuild_family_tools(p_root uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text;
  v_rev uuid;
BEGIN
  SELECT public_key INTO v_key FROM public.projects WHERE id = p_root;
  v_rev := public.vocab_family_current(p_root);
  IF v_key IS NULL OR v_rev IS NULL THEN
    RETURN;
  END IF;

  DELETE FROM public.project_family_tools WHERE family_key = v_key AND source = 'steps';

  INSERT INTO public.project_family_tools (family_key, term_key, role, source)
  SELECT v_key, x.term_key, CASE WHEN bool_or(NOT x.is_substitute) THEN 'required' ELSE 'substitute' END, 'steps'
  FROM (
    SELECT lib.term_key, (e.value ? 'parentId') AS is_substitute
    FROM public.project_phases ph
    JOIN public.phase_operations op
      ON op.phase_id = CASE WHEN ph.source_phase_id IS NULL THEN ph.id ELSE ph.source_phase_id END
    JOIN public.operation_steps s ON s.operation_id = op.id
    CROSS JOIN LATERAL jsonb_array_elements(
      (CASE WHEN jsonb_typeof(s.tools) = 'array' THEN s.tools ELSE '[]'::jsonb END)
      || (CASE WHEN jsonb_typeof(s.materials) = 'array' THEN s.materials ELSE '[]'::jsonb END)
    ) AS e(value)
    CROSS JOIN LATERAL public.vocab_library_term(e.value->>'library_id') lib
    WHERE ph.project_id = v_rev
      AND lib.term_key IS NOT NULL
  ) x
  GROUP BY x.term_key;

  PERFORM public.vocab_emit(v_key, 'upsert');
END;
$$;

REVOKE ALL ON FUNCTION public.vocab_library_term(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vocab_library_term(text) TO authenticated, service_role;
