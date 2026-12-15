-- Planning Studio Assumptions tool: per-run agree / does-not-apply + statement edits.

ALTER TABLE public.project_run_assumptions
  ADD COLUMN IF NOT EXISTS excluded_at timestamptz NULL;

COMMENT ON COLUMN public.project_run_assumptions.excluded_at IS
  'Set when the participant marks the assumption Does not apply during planning; leaves the guarantee boundary.';

-- Bulk acknowledge (Success Guarantee): only non-excluded rows.
CREATE OR REPLACE FUNCTION public.acknowledge_project_run_assumptions(p_run_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_updated integer;
BEGIN
  PERFORM public.assert_caller_owns_project_run(p_run_id);
  UPDATE public.project_run_assumptions
  SET acknowledged_at = now()
  WHERE project_run_id = p_run_id
    AND acknowledged_at IS NULL
    AND excluded_at IS NULL;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$function$;

-- Register Planning Studio decisions for every assumption on the run.
CREATE OR REPLACE FUNCTION public.register_project_run_assumption_decisions(
  p_run_id uuid,
  p_decisions jsonb
)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item jsonb;
  v_id uuid;
  v_statement text;
  v_decision text;
  v_updated integer := 0;
  v_row_count integer;
  v_expected integer;
  v_provided integer;
BEGIN
  PERFORM public.assert_caller_owns_project_run(p_run_id);

  IF p_decisions IS NULL OR jsonb_typeof(p_decisions) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Decisions must be a JSON array';
  END IF;

  SELECT count(*)::integer INTO v_expected
  FROM public.project_run_assumptions
  WHERE project_run_id = p_run_id;

  v_provided := jsonb_array_length(p_decisions);
  IF v_provided IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'Expected % assumption decisions, got %', v_expected, v_provided;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_decisions)
  LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Each decision must be an object';
    END IF;

    BEGIN
      v_id := (v_item->>'id')::uuid;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Invalid assumption id';
    END;

    v_statement := trim(coalesce(v_item->>'statement', ''));
    IF v_statement = '' THEN
      RAISE EXCEPTION 'Assumption statement cannot be empty';
    END IF;

    v_decision := v_item->>'decision';
    IF v_decision IS DISTINCT FROM 'agreed' AND v_decision IS DISTINCT FROM 'does_not_apply' THEN
      RAISE EXCEPTION 'Decision must be agreed or does_not_apply';
    END IF;

    IF v_decision = 'agreed' THEN
      UPDATE public.project_run_assumptions
      SET
        statement = v_statement,
        acknowledged_at = now(),
        excluded_at = NULL
      WHERE id = v_id
        AND project_run_id = p_run_id;
    ELSE
      UPDATE public.project_run_assumptions
      SET
        statement = v_statement,
        acknowledged_at = NULL,
        excluded_at = now()
      WHERE id = v_id
        AND project_run_id = p_run_id;
    END IF;

    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    IF v_row_count = 0 THEN
      RAISE EXCEPTION 'Assumption % is not on this run', v_id;
    END IF;
    v_updated := v_updated + v_row_count;
  END LOOP;

  RETURN v_updated;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.acknowledge_project_run_assumptions(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.register_project_run_assumption_decisions(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_project_run_assumptions(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_project_run_assumption_decisions(uuid, jsonb) TO authenticated;
