-- Success Guarantee (Phase 0 + 1) schema. Spec: docs/SUCCESS_GUARANTEE.md
--
-- 1) Rework paths: phase_operations.flow_type = 'rework' operations, linked to the failure modes
--    and outputs they recover (rework_operation_triggers). Loop-back steps re-run an existing step
--    by reference (operation_steps.repeats_operation_step_id). Rework operations stay out of the
--    projects.phases cache and are fetched on demand when Something Wrong triggers them.
-- 2) Assumptions: project_assumptions (foundation + template), snapshotted onto runs
--    (project_run_assumptions). Checked / branched / accepted handling.
-- 3) Guarantee coverage: append-only project_run_guarantee_events, readiness per template,
--    server-side guard on project_runs for custom phases and disabled QC settings.
-- 4) Claims: project_run_guarantee_claims with recovery first, then refund or credit capped at
--    the recorded subscription amount.
--
-- Writes to run-level guarantee tables go through SECURITY DEFINER functions that check run
-- ownership; users get SELECT only. ASCII only. No em dashes.

-- ===========================================================================
-- Shared helpers
-- ===========================================================================

-- project_runs.phases is written as a JSON array by SQL and as a JSON string by the client.
CREATE OR REPLACE FUNCTION public.project_run_phases_array(p_phases jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF p_phases IS NULL THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_phases) = 'array' THEN
    RETURN p_phases;
  END IF;
  IF jsonb_typeof(p_phases) = 'string' THEN
    RETURN (p_phases #>> '{}')::jsonb;
  END IF;
  RAISE EXCEPTION 'project_runs.phases has unexpected JSON type %', jsonb_typeof(p_phases);
END;
$$;

CREATE OR REPLACE FUNCTION public.can_caller_author_project(p_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_caller_admin()
    OR EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = p_project_id AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.project_owners po
      WHERE po.project_id = p_project_id
        AND po.user_id = auth.uid()
        AND po.invitation_status IS NULL
    );
$$;

REVOKE ALL ON FUNCTION public.can_caller_author_project(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_caller_author_project(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.phase_operation_project_id(p_operation_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pp.project_id
  FROM public.phase_operations po
  JOIN public.project_phases pp ON pp.id = po.phase_id
  WHERE po.id = p_operation_id;
$$;

REVOKE ALL ON FUNCTION public.phase_operation_project_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.phase_operation_project_id(uuid) TO authenticated, service_role;

-- True when the phase is owned by the project or adopted onto it as a linked phase.
CREATE OR REPLACE FUNCTION public.project_reaches_phase(p_project_id uuid, p_phase_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_phases pp
    WHERE pp.project_id = p_project_id
      AND (pp.id = p_phase_id OR pp.source_phase_id = p_phase_id)
  );
$$;

REVOKE ALL ON FUNCTION public.project_reaches_phase(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.project_reaches_phase(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.project_template_root_id(p_project_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_parent uuid;
BEGIN
  SELECT p.id, p.parent_project_id INTO v_id, v_parent
  FROM public.projects p
  WHERE p.id = p_project_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Project % not found', p_project_id;
  END IF;
  IF v_parent IS NULL THEN
    RETURN v_id;
  END IF;
  RETURN v_parent;
END;
$$;

REVOKE ALL ON FUNCTION public.project_template_root_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.project_template_root_id(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.standard_foundation_project_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
  v_id uuid;
BEGIN
  SELECT count(*)::integer INTO v_count
  FROM public.projects p
  WHERE p.is_standard IS TRUE AND p.parent_project_id IS NULL;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one Standard Project Foundation root, found %', v_count;
  END IF;
  SELECT p.id INTO v_id
  FROM public.projects p
  WHERE p.is_standard IS TRUE AND p.parent_project_id IS NULL;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.standard_foundation_project_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.standard_foundation_project_id() TO authenticated, service_role;

-- ===========================================================================
-- Loop-back steps
-- ===========================================================================
ALTER TABLE public.operation_steps
  ADD COLUMN IF NOT EXISTS repeats_operation_step_id uuid
    REFERENCES public.operation_steps (id) ON DELETE RESTRICT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'operation_steps_repeats_not_self_check'
      AND conrelid = 'public.operation_steps'::regclass
  ) THEN
    ALTER TABLE public.operation_steps
      ADD CONSTRAINT operation_steps_repeats_not_self_check
      CHECK (repeats_operation_step_id IS NULL OR repeats_operation_step_id <> id);
  END IF;
END
$$;

COMMENT ON COLUMN public.operation_steps.repeats_operation_step_id IS
  'Loop-back step inside a rework operation: re-runs the referenced step. Tools, materials, outputs, process variables, time, and instructions come from the referenced step.';

CREATE OR REPLACE FUNCTION public.validate_operation_step_repeat()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_flow text;
  v_target_repeats uuid;
BEGIN
  IF NEW.repeats_operation_step_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT po.flow_type INTO v_flow
  FROM public.phase_operations po
  WHERE po.id = NEW.operation_id;
  IF v_flow IS DISTINCT FROM 'rework' THEN
    RAISE EXCEPTION 'Loop-back step % must live in a rework operation (operation flow_type is %)',
      NEW.id, v_flow;
  END IF;

  SELECT s.repeats_operation_step_id INTO v_target_repeats
  FROM public.operation_steps s
  WHERE s.id = NEW.repeats_operation_step_id;
  IF v_target_repeats IS NOT NULL THEN
    RAISE EXCEPTION 'Loop-back step % points at another loop-back step %; point at the original step',
      NEW.id, NEW.repeats_operation_step_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS operation_steps_validate_repeat ON public.operation_steps;
CREATE TRIGGER operation_steps_validate_repeat
  BEFORE INSERT OR UPDATE OF repeats_operation_step_id, operation_id ON public.operation_steps
  FOR EACH ROW EXECUTE FUNCTION public.validate_operation_step_repeat();

-- Steps JSON: loop-back steps resolve their content from the referenced step and carry
-- repeatsStepId so the run can show what is being repeated.
CREATE OR REPLACE FUNCTION public.get_operation_steps_json(
  p_operation_id uuid,
  p_is_reference boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  steps_json jsonb;
BEGIN
  SELECT COALESCE(
    (
      SELECT jsonb_agg(step_obj)
      FROM (
        SELECT jsonb_build_object(
          'id', s.id,
          'step', s.step_title,
          'description', s.description,
          'stepType', CASE WHEN r.id IS NULL THEN s.step_type ELSE r.step_type END,
          'flowType', s.flow_type,
          'minQualityGoal', s.min_quality_goal,
          'timeEstimateLow', CASE WHEN r.id IS NULL THEN s.time_estimate_low ELSE r.time_estimate_low END,
          'timeEstimateMedium', CASE WHEN r.id IS NULL THEN s.time_estimate_med ELSE r.time_estimate_med END,
          'timeEstimateHigh', CASE WHEN r.id IS NULL THEN s.time_estimate_high ELSE r.time_estimate_high END,
          'materials', CASE WHEN r.id IS NULL THEN s.materials ELSE r.materials END,
          'tools', CASE WHEN r.id IS NULL THEN s.tools ELSE r.tools END,
          'apps', CASE WHEN r.id IS NULL THEN s.apps ELSE r.apps END,
          'outputs', CASE WHEN r.id IS NULL THEN s.outputs ELSE r.outputs END,
          'processVariables', CASE WHEN r.id IS NULL THEN s.process_variables ELSE r.process_variables END,
          'displayOrder', s.display_order,
          'allowContentEdit', s.allow_content_edit,
          'skillLevel', CASE WHEN r.id IS NULL THEN s.skill_level ELSE r.skill_level END,
          'numberOfWorkers', CASE WHEN r.id IS NULL THEN s.number_of_workers ELSE r.number_of_workers END,
          'repeatsStepId', s.repeats_operation_step_id
        ) AS step_obj
        FROM public.operation_steps s
        LEFT JOIN public.operation_steps r ON r.id = s.repeats_operation_step_id
        WHERE s.operation_id = p_operation_id
        ORDER BY s.display_order NULLS LAST, s.created_at
      ) ordered_rows
    ),
    '[]'::jsonb
  )
  INTO steps_json;

  RETURN steps_json;
END;
$$;

-- Phases cache: rework operations are excluded. They are not part of the plan until triggered.
CREATE OR REPLACE FUNCTION public.rebuild_phases_json_from_project_phases_internal(p_project_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  phases_json jsonb := '[]'::jsonb;
  phase_record RECORD;
  operations_json jsonb;
  op_record RECORD;
  steps_json jsonb;
  ops_phase_id uuid;
BEGIN
  FOR phase_record IN
    SELECT
      id,
      project_id,
      name,
      description,
      is_standard,
      is_linked,
      source_project_id,
      source_phase_id,
      position_rule,
      position_value,
      created_at
    FROM public.project_phases
    WHERE project_id = p_project_id
    ORDER BY
      CASE
        WHEN position_rule = 'nth' THEN COALESCE(position_value, 999)
        WHEN position_rule = 'last' THEN 2147483647
        ELSE 999
      END ASC,
      created_at ASC
  LOOP
    ops_phase_id := COALESCE(phase_record.source_phase_id, phase_record.id);
    operations_json := '[]'::jsonb;

    FOR op_record IN
      SELECT
        id,
        phase_id,
        operation_name,
        operation_description,
        flow_type,
        display_order,
        min_quality_goal
      FROM public.phase_operations
      WHERE phase_id = ops_phase_id
        AND flow_type IS DISTINCT FROM 'rework'
      ORDER BY display_order ASC
    LOOP
      steps_json := public.get_operation_steps_json(op_record.id, false);
      operations_json := operations_json || jsonb_build_array(
        jsonb_build_object(
          'id', op_record.id,
          'name', op_record.operation_name,
          'description', op_record.operation_description,
          'flowType', COALESCE(op_record.flow_type, 'prime'),
          'minQualityGoal', op_record.min_quality_goal,
          'steps', COALESCE(steps_json, '[]'::jsonb),
          'isStandard', phase_record.is_standard
        )
      );
    END LOOP;

    phases_json := phases_json || jsonb_build_array(
      jsonb_build_object(
        'id', phase_record.id,
        'name', phase_record.name,
        'description', phase_record.description,
        'operations', COALESCE(operations_json, '[]'::jsonb),
        'isStandard', phase_record.is_standard,
        'isLinked', COALESCE(phase_record.is_linked, phase_record.source_project_id IS NOT NULL),
        'sourceProjectId', phase_record.source_project_id,
        'sourcePhaseId', phase_record.source_phase_id,
        'phaseOrderNumber',
          CASE
            WHEN phase_record.position_rule = 'last' THEN '"last"'::jsonb
            WHEN phase_record.position_rule = 'nth' AND phase_record.position_value IS NOT NULL
              THEN to_jsonb(phase_record.position_value)
            ELSE to_jsonb(999)
          END,
        'position_rule', phase_record.position_rule,
        'position_value', phase_record.position_value
      )
    );
  END LOOP;

  RETURN COALESCE(phases_json, '[]'::jsonb);
END;
$$;

-- ===========================================================================
-- Rework operation triggers
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.rework_operation_triggers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rework_operation_id uuid NOT NULL REFERENCES public.phase_operations (id) ON DELETE CASCADE,
  trigger_operation_step_id uuid NOT NULL REFERENCES public.operation_steps (id) ON DELETE CASCADE,
  failure_mode_id uuid REFERENCES public.pfmea_failure_modes (id) ON DELETE CASCADE,
  output_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rework_operation_triggers_target_check CHECK (
    failure_mode_id IS NOT NULL
    OR (output_id IS NOT NULL AND btrim(output_id) <> '')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS rework_operation_triggers_op_fm_unique
  ON public.rework_operation_triggers (rework_operation_id, failure_mode_id)
  WHERE failure_mode_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS rework_operation_triggers_op_step_output_unique
  ON public.rework_operation_triggers (rework_operation_id, trigger_operation_step_id, output_id)
  WHERE failure_mode_id IS NULL;

CREATE INDEX IF NOT EXISTS rework_operation_triggers_step_idx
  ON public.rework_operation_triggers (trigger_operation_step_id);

COMMENT ON TABLE public.rework_operation_triggers IS
  'Which failure modes / outputs a rework operation recovers. Something Wrong offers these paths on the trigger step.';

CREATE OR REPLACE FUNCTION public.validate_rework_operation_trigger()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_flow text;
  v_fm_step uuid;
  v_outputs jsonb;
BEGIN
  SELECT po.flow_type INTO v_flow
  FROM public.phase_operations po
  WHERE po.id = NEW.rework_operation_id;
  IF v_flow IS DISTINCT FROM 'rework' THEN
    RAISE EXCEPTION 'Operation % is not a rework operation (flow_type %)', NEW.rework_operation_id, v_flow;
  END IF;

  IF NEW.failure_mode_id IS NOT NULL THEN
    SELECT fm.operation_step_id INTO v_fm_step
    FROM public.pfmea_failure_modes fm
    WHERE fm.id = NEW.failure_mode_id;
    IF v_fm_step IS DISTINCT FROM NEW.trigger_operation_step_id THEN
      RAISE EXCEPTION 'Failure mode % belongs to step %, not trigger step %',
        NEW.failure_mode_id, v_fm_step, NEW.trigger_operation_step_id;
    END IF;
  END IF;

  IF NEW.output_id IS NOT NULL THEN
    SELECT s.outputs INTO v_outputs
    FROM public.operation_steps s
    WHERE s.id = NEW.trigger_operation_step_id;
    IF v_outputs IS NULL OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_outputs) e WHERE e->>'id' = NEW.output_id
    ) THEN
      RAISE EXCEPTION 'Output % is not on trigger step %', NEW.output_id, NEW.trigger_operation_step_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rework_operation_triggers_validate ON public.rework_operation_triggers;
CREATE TRIGGER rework_operation_triggers_validate
  BEFORE INSERT OR UPDATE ON public.rework_operation_triggers
  FOR EACH ROW EXECUTE FUNCTION public.validate_rework_operation_trigger();

ALTER TABLE public.rework_operation_triggers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rework_operation_triggers_select ON public.rework_operation_triggers;
CREATE POLICY rework_operation_triggers_select ON public.rework_operation_triggers
  FOR SELECT TO authenticated
  USING (
    public.can_caller_read_template_risk_authoring(
      public.phase_operation_project_id(rework_operation_id)
    ) IS TRUE
  );

DROP POLICY IF EXISTS rework_operation_triggers_insert ON public.rework_operation_triggers;
CREATE POLICY rework_operation_triggers_insert ON public.rework_operation_triggers
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_caller_author_project(public.phase_operation_project_id(rework_operation_id))
  );

DROP POLICY IF EXISTS rework_operation_triggers_update ON public.rework_operation_triggers;
CREATE POLICY rework_operation_triggers_update ON public.rework_operation_triggers
  FOR UPDATE TO authenticated
  USING (public.can_caller_author_project(public.phase_operation_project_id(rework_operation_id)))
  WITH CHECK (public.can_caller_author_project(public.phase_operation_project_id(rework_operation_id)));

DROP POLICY IF EXISTS rework_operation_triggers_delete ON public.rework_operation_triggers;
CREATE POLICY rework_operation_triggers_delete ON public.rework_operation_triggers
  FOR DELETE TO authenticated
  USING (public.can_caller_author_project(public.phase_operation_project_id(rework_operation_id)));

-- Rework paths offered on a step (the run step id is the template step id).
CREATE OR REPLACE FUNCTION public.get_rework_paths_for_step(p_step_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_project_id uuid;
  v_result jsonb;
BEGIN
  SELECT pp.project_id INTO v_project_id
  FROM public.operation_steps s
  JOIN public.phase_operations po ON po.id = s.operation_id
  JOIN public.project_phases pp ON pp.id = po.phase_id
  WHERE s.id = p_step_id;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Step % not found', p_step_id;
  END IF;
  IF public.can_caller_read_template_risk_authoring(v_project_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Not authorized to read rework paths for step %', p_step_id;
  END IF;

  SELECT jsonb_agg(path ORDER BY path->>'operationName')
  INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'operationId', po.id,
      'operationName', po.operation_name,
      'operationDescription', po.operation_description,
      'failureModes', COALESCE(
        jsonb_agg(DISTINCT jsonb_build_object('id', fm.id, 'failureMode', fm.failure_mode))
          FILTER (WHERE fm.id IS NOT NULL),
        '[]'::jsonb
      ),
      'outputIds', COALESCE(
        jsonb_agg(DISTINCT t.output_id) FILTER (WHERE t.output_id IS NOT NULL),
        '[]'::jsonb
      )
    ) AS path
    FROM public.rework_operation_triggers t
    JOIN public.phase_operations po ON po.id = t.rework_operation_id
    LEFT JOIN public.pfmea_failure_modes fm ON fm.id = t.failure_mode_id
    WHERE t.trigger_operation_step_id = p_step_id
    GROUP BY po.id, po.operation_name, po.operation_description
  ) paths;

  IF v_result IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_rework_paths_for_step(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_rework_paths_for_step(uuid) TO authenticated, service_role;

-- One rework operation as a phases-JSON operation object, plus the phase it belongs to.
CREATE OR REPLACE FUNCTION public.get_rework_operation_json(p_operation_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_op RECORD;
BEGIN
  SELECT po.id, po.phase_id, po.operation_name, po.operation_description, po.flow_type,
         po.min_quality_goal, pp.project_id
  INTO v_op
  FROM public.phase_operations po
  JOIN public.project_phases pp ON pp.id = po.phase_id
  WHERE po.id = p_operation_id;

  IF v_op.id IS NULL THEN
    RAISE EXCEPTION 'Operation % not found', p_operation_id;
  END IF;
  IF v_op.flow_type IS DISTINCT FROM 'rework' THEN
    RAISE EXCEPTION 'Operation % is not a rework operation', p_operation_id;
  END IF;
  IF public.can_caller_read_template_risk_authoring(v_op.project_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Not authorized to read rework operation %', p_operation_id;
  END IF;

  RETURN jsonb_build_object(
    'phaseId', v_op.phase_id,
    'operation', jsonb_build_object(
      'id', v_op.id,
      'name', v_op.operation_name,
      'description', v_op.operation_description,
      'flowType', 'rework',
      'minQualityGoal', v_op.min_quality_goal,
      'steps', public.get_operation_steps_json(v_op.id, false),
      'isStandard', false
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_rework_operation_json(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_rework_operation_json(uuid) TO authenticated, service_role;

-- Copy an operation's step instructions into the run snapshot (rework and branch activation).
-- Loop-back steps take the referenced step's instructions under their own step id.
CREATE OR REPLACE FUNCTION public.snapshot_operation_instructions_to_run(
  p_run_id uuid,
  p_operation_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_inserted integer;
BEGIN
  SELECT pr.user_id INTO v_owner FROM public.project_runs pr WHERE pr.id = p_run_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Project run % not found', p_run_id;
  END IF;
  IF v_owner <> auth.uid() AND NOT public.is_caller_admin() THEN
    RAISE EXCEPTION 'Not authorized for project run %', p_run_id;
  END IF;

  INSERT INTO public.project_run_step_instructions (
    project_run_id, template_step_id, instruction_level, content
  )
  SELECT p_run_id, s.id, si.instruction_level, si.content
  FROM public.operation_steps s
  JOIN public.step_instructions si
    ON si.step_id = CASE WHEN s.repeats_operation_step_id IS NULL THEN s.id ELSE s.repeats_operation_step_id END
  WHERE s.operation_id = p_operation_id
    AND NOT EXISTS (
      SELECT 1 FROM public.project_run_step_instructions existing
      WHERE existing.project_run_id = p_run_id
        AND existing.template_step_id = s.id
        AND existing.instruction_level = si.instruction_level
    );

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.snapshot_operation_instructions_to_run(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.snapshot_operation_instructions_to_run(uuid, uuid) TO authenticated, service_role;

-- ===========================================================================
-- Assumptions (template catalog)
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.project_assumptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  statement text NOT NULL,
  category text NOT NULL,
  protected_goals text[] NOT NULL,
  handling text NOT NULL,
  check_operation_step_id uuid REFERENCES public.operation_steps (id) ON DELETE RESTRICT,
  check_output_id text,
  branch_operation_id uuid REFERENCES public.phase_operations (id) ON DELETE RESTRICT,
  display_order integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_assumptions_statement_check CHECK (btrim(statement) <> ''),
  CONSTRAINT project_assumptions_category_check CHECK (
    category IN ('structure', 'environment', 'utilities', 'materials', 'user', 'external_events')
  ),
  CONSTRAINT project_assumptions_goals_check CHECK (
    cardinality(protected_goals) > 0
    AND protected_goals <@ ARRAY['quality', 'schedule']::text[]
  ),
  CONSTRAINT project_assumptions_handling_check CHECK (
    handling IN ('checked', 'branched', 'accepted')
  ),
  CONSTRAINT project_assumptions_handling_links_check CHECK (
    (handling = 'checked'
      AND check_operation_step_id IS NOT NULL
      AND check_output_id IS NOT NULL
      AND branch_operation_id IS NOT NULL)
    OR (handling = 'branched'
      AND check_operation_step_id IS NULL
      AND check_output_id IS NULL
      AND branch_operation_id IS NOT NULL)
    OR (handling = 'accepted'
      AND check_operation_step_id IS NULL
      AND check_output_id IS NULL
      AND branch_operation_id IS NULL)
  ),
  CONSTRAINT project_assumptions_project_order_unique UNIQUE (project_id, display_order)
);

CREATE INDEX IF NOT EXISTS project_assumptions_project_id_idx
  ON public.project_assumptions (project_id);

COMMENT ON TABLE public.project_assumptions IS
  'Conditions a plan depends on. Foundation rows apply to every run; template rows to one project. Accepted rows are the conditions the plan does not handle.';

CREATE OR REPLACE FUNCTION public.validate_project_assumption()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_step_phase uuid;
  v_outputs jsonb;
  v_branch_phase uuid;
BEGIN
  IF NEW.check_operation_step_id IS NOT NULL THEN
    SELECT po.phase_id, s.outputs INTO v_step_phase, v_outputs
    FROM public.operation_steps s
    JOIN public.phase_operations po ON po.id = s.operation_id
    WHERE s.id = NEW.check_operation_step_id;
    IF NOT public.project_reaches_phase(NEW.project_id, v_step_phase) THEN
      RAISE EXCEPTION 'Check step % is not in project %', NEW.check_operation_step_id, NEW.project_id;
    END IF;
    IF v_outputs IS NULL OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_outputs) e WHERE e->>'id' = NEW.check_output_id
    ) THEN
      RAISE EXCEPTION 'Check output % is not on step %', NEW.check_output_id, NEW.check_operation_step_id;
    END IF;
  END IF;

  IF NEW.branch_operation_id IS NOT NULL THEN
    SELECT po.phase_id INTO v_branch_phase
    FROM public.phase_operations po
    WHERE po.id = NEW.branch_operation_id;
    IF NOT public.project_reaches_phase(NEW.project_id, v_branch_phase) THEN
      RAISE EXCEPTION 'Branch operation % is not in project %', NEW.branch_operation_id, NEW.project_id;
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_assumptions_validate ON public.project_assumptions;
CREATE TRIGGER project_assumptions_validate
  BEFORE INSERT OR UPDATE ON public.project_assumptions
  FOR EACH ROW EXECUTE FUNCTION public.validate_project_assumption();

ALTER TABLE public.project_assumptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS project_assumptions_select ON public.project_assumptions;
CREATE POLICY project_assumptions_select ON public.project_assumptions
  FOR SELECT TO authenticated
  USING (public.can_caller_read_template_risk_authoring(project_id) IS TRUE);

DROP POLICY IF EXISTS project_assumptions_insert ON public.project_assumptions;
CREATE POLICY project_assumptions_insert ON public.project_assumptions
  FOR INSERT TO authenticated
  WITH CHECK (public.can_caller_author_project(project_id));

DROP POLICY IF EXISTS project_assumptions_update ON public.project_assumptions;
CREATE POLICY project_assumptions_update ON public.project_assumptions
  FOR UPDATE TO authenticated
  USING (public.can_caller_author_project(project_id))
  WITH CHECK (public.can_caller_author_project(project_id));

DROP POLICY IF EXISTS project_assumptions_delete ON public.project_assumptions;
CREATE POLICY project_assumptions_delete ON public.project_assumptions
  FOR DELETE TO authenticated
  USING (public.can_caller_author_project(project_id));

-- ===========================================================================
-- Assumptions (run snapshot)
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.project_run_assumptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_run_id uuid NOT NULL REFERENCES public.project_runs (id) ON DELETE CASCADE,
  source_assumption_id uuid NOT NULL,
  source_project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  source_level text NOT NULL,
  statement text NOT NULL,
  category text NOT NULL,
  protected_goals text[] NOT NULL,
  handling text NOT NULL,
  check_operation_step_id uuid,
  check_output_id text,
  branch_operation_id uuid,
  display_order integer NOT NULL,
  acknowledged_at timestamptz,
  violated_at timestamptz,
  violation_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_run_assumptions_level_check CHECK (source_level IN ('foundation', 'template')),
  CONSTRAINT project_run_assumptions_handling_check CHECK (handling IN ('checked', 'branched', 'accepted')),
  CONSTRAINT project_run_assumptions_violation_check CHECK (
    (violated_at IS NULL AND violation_note IS NULL)
    OR (violated_at IS NOT NULL AND violation_note IS NOT NULL AND btrim(violation_note) <> '')
  ),
  CONSTRAINT project_run_assumptions_run_source_unique UNIQUE (project_run_id, source_assumption_id)
);

CREATE INDEX IF NOT EXISTS project_run_assumptions_run_id_idx
  ON public.project_run_assumptions (project_run_id);

ALTER TABLE public.project_run_assumptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS project_run_assumptions_select_own ON public.project_run_assumptions;
CREATE POLICY project_run_assumptions_select_own ON public.project_run_assumptions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.project_runs pr
      WHERE pr.id = project_run_assumptions.project_run_id
        AND pr.user_id = auth.uid()
    )
    OR public.is_caller_admin()
  );

-- Copy foundation + host template + adopted source assumptions onto a run.
CREATE OR REPLACE FUNCTION public.copy_project_assumptions_to_run(p_run_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_project_id uuid;
  v_phases jsonb;
  v_foundation_id uuid;
  v_root_id uuid;
  v_source_ids uuid[];
  v_inserted integer;
BEGIN
  SELECT pr.user_id, pr.project_id, pr.phases INTO v_owner, v_project_id, v_phases
  FROM public.project_runs pr
  WHERE pr.id = p_run_id;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Project run % not found', p_run_id;
  END IF;
  IF v_owner <> auth.uid() AND NOT public.is_caller_admin() THEN
    RAISE EXCEPTION 'Not authorized for project run %', p_run_id;
  END IF;
  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Project run % has no template project', p_run_id;
  END IF;

  v_foundation_id := public.standard_foundation_project_id();
  v_root_id := public.project_template_root_id(v_project_id);

  SELECT ARRAY(
    SELECT DISTINCT x.source_id
    FROM (
      SELECT v_foundation_id AS source_id
      UNION ALL
      SELECT v_root_id
      UNION ALL
      SELECT (phase.value->>'sourceProjectId')::uuid
      FROM jsonb_array_elements(public.project_run_phases_array(v_phases)) AS phase(value)
      WHERE phase.value->>'sourceProjectId' ~ '^[0-9a-fA-F-]{36}$'
    ) x
  )
  INTO v_source_ids;

  DELETE FROM public.project_run_assumptions WHERE project_run_id = p_run_id;

  INSERT INTO public.project_run_assumptions (
    project_run_id, source_assumption_id, source_project_id, source_level,
    statement, category, protected_goals, handling,
    check_operation_step_id, check_output_id, branch_operation_id, display_order
  )
  SELECT
    p_run_id, pa.id, pa.project_id,
    CASE WHEN pa.project_id = v_foundation_id THEN 'foundation' ELSE 'template' END,
    pa.statement, pa.category, pa.protected_goals, pa.handling,
    pa.check_operation_step_id, pa.check_output_id, pa.branch_operation_id,
    pa.display_order
  FROM public.project_assumptions pa
  WHERE pa.project_id = ANY (v_source_ids);

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.copy_project_assumptions_to_run(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.copy_project_assumptions_to_run(uuid) TO authenticated, service_role;

-- ===========================================================================
-- Guarantee events (append-only)
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.project_run_guarantee_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_run_id uuid NOT NULL REFERENCES public.project_runs (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  event_type text NOT NULL,
  ends_coverage boolean NOT NULL,
  step_id text,
  run_assumption_id uuid REFERENCES public.project_run_assumptions (id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_run_guarantee_events_type_check CHECK (
    event_type IN (
      'opted_in',
      'gate_bypassed',
      'qc_setting_disabled',
      'assumption_violated',
      'rework_path_missing',
      'custom_phase_added',
      'opted_out'
    )
  ),
  CONSTRAINT project_run_guarantee_events_coverage_check CHECK (
    CASE event_type
      WHEN 'opted_in' THEN NOT ends_coverage
      WHEN 'assumption_violated' THEN true
      ELSE ends_coverage
    END
  ),
  CONSTRAINT project_run_guarantee_events_assumption_check CHECK (
    (event_type = 'assumption_violated') = (run_assumption_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS project_run_guarantee_events_run_idx
  ON public.project_run_guarantee_events (project_run_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS project_run_guarantee_events_one_opt_in
  ON public.project_run_guarantee_events (project_run_id)
  WHERE event_type = 'opted_in';

ALTER TABLE public.project_run_guarantee_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS project_run_guarantee_events_select_own ON public.project_run_guarantee_events;
CREATE POLICY project_run_guarantee_events_select_own ON public.project_run_guarantee_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.project_runs pr
      WHERE pr.id = project_run_guarantee_events.project_run_id
        AND pr.user_id = auth.uid()
    )
    OR public.is_caller_admin()
  );

CREATE OR REPLACE FUNCTION public.project_run_is_covered(p_run_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_run_guarantee_events e
    WHERE e.project_run_id = p_run_id AND e.event_type = 'opted_in'
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.project_run_guarantee_events e
    WHERE e.project_run_id = p_run_id AND e.ends_coverage
  );
$$;

REVOKE ALL ON FUNCTION public.project_run_is_covered(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.project_run_is_covered(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_project_run_guarantee_event()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.event_type = 'opted_in' THEN
    IF EXISTS (
      SELECT 1 FROM public.project_run_guarantee_events e
      WHERE e.project_run_id = NEW.project_run_id
    ) THEN
      RAISE EXCEPTION 'Project run % already has guarantee history; coverage cannot be restored', NEW.project_run_id;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT public.project_run_is_covered(NEW.project_run_id) THEN
    RAISE EXCEPTION 'Project run % is not covered by the guarantee', NEW.project_run_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_run_guarantee_events_validate ON public.project_run_guarantee_events;
CREATE TRIGGER project_run_guarantee_events_validate
  BEFORE INSERT ON public.project_run_guarantee_events
  FOR EACH ROW EXECUTE FUNCTION public.validate_project_run_guarantee_event();

-- ===========================================================================
-- Readiness
-- ===========================================================================
-- KC candidate: a failure mode with at least one cause whose occurrence driver is human-variable
-- and that cause is not mistake-proofed. The run-level Action Priority test is personalized, so
-- readiness covers every failure mode that can become a Key Characteristic for some user.
CREATE OR REPLACE FUNCTION public.get_project_guarantee_readiness(p_project_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_root uuid;
  v_foundation uuid;
  v_candidate_count integer;
  v_uncovered jsonb;
  v_template_assumptions integer;
  v_foundation_assumptions integer;
BEGIN
  v_root := public.project_template_root_id(p_project_id);
  IF public.can_caller_read_template_risk_authoring(v_root) IS NOT TRUE THEN
    RAISE EXCEPTION 'Not authorized to read readiness for project %', v_root;
  END IF;
  v_foundation := public.standard_foundation_project_id();

  WITH candidates AS (
    SELECT fm.id, fm.failure_mode, fm.operation_step_id, req.output_id
    FROM public.pfmea_failure_modes fm
    JOIN public.pfmea_requirements req ON req.id = fm.requirement_id
    WHERE fm.project_id = v_root
      AND EXISTS (
        SELECT 1
        FROM public.pfmea_potential_causes c
        JOIN public.risk_occurrence_drivers d ON d.driver = c.occurrence_driver
        WHERE c.failure_mode_id = fm.id
          AND d.is_human_variable
          AND NOT EXISTS (
            SELECT 1 FROM public.pfmea_controls ct
            WHERE ct.cause_id = c.id
              AND ct.control_type = 'prevention'
              AND ct.control_strength = 'mistake_proof'
          )
      )
  ),
  uncovered AS (
    SELECT c.*
    FROM candidates c
    WHERE NOT EXISTS (
      SELECT 1 FROM public.rework_operation_triggers t
      WHERE t.failure_mode_id = c.id
        OR (
          t.failure_mode_id IS NULL
          AND t.trigger_operation_step_id = c.operation_step_id
          AND t.output_id = c.output_id
        )
    )
  )
  SELECT
    (SELECT count(*)::integer FROM candidates),
    (SELECT jsonb_agg(
       jsonb_build_object(
         'failureModeId', u.id,
         'failureMode', u.failure_mode,
         'operationStepId', u.operation_step_id
       ) ORDER BY u.failure_mode
     ) FROM uncovered u)
  INTO v_candidate_count, v_uncovered;

  SELECT count(*)::integer INTO v_template_assumptions
  FROM public.project_assumptions WHERE project_id = v_root;
  SELECT count(*)::integer INTO v_foundation_assumptions
  FROM public.project_assumptions WHERE project_id = v_foundation;

  RETURN jsonb_build_object(
    'projectId', v_root,
    'kcCandidateFailureModeCount', v_candidate_count,
    'uncoveredFailureModes', CASE WHEN v_uncovered IS NULL THEN '[]'::jsonb ELSE v_uncovered END,
    'templateAssumptionCount', v_template_assumptions,
    'foundationAssumptionCount', v_foundation_assumptions,
    'ready',
      v_candidate_count > 0
      AND v_uncovered IS NULL
      AND v_template_assumptions > 0
      AND v_foundation_assumptions > 0
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_project_guarantee_readiness(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_project_guarantee_readiness(uuid) TO authenticated, service_role;

-- ===========================================================================
-- Run actions
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.assert_caller_owns_project_run(p_run_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
BEGIN
  SELECT pr.user_id INTO v_owner FROM public.project_runs pr WHERE pr.id = p_run_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Project run % not found', p_run_id;
  END IF;
  IF v_owner <> auth.uid() THEN
    RAISE EXCEPTION 'Not authorized for project run %', p_run_id;
  END IF;
  RETURN v_owner;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_caller_owns_project_run(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assert_caller_owns_project_run(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.acknowledge_project_run_assumptions(p_run_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated integer;
BEGIN
  PERFORM public.assert_caller_owns_project_run(p_run_id);
  UPDATE public.project_run_assumptions
  SET acknowledged_at = now()
  WHERE project_run_id = p_run_id AND acknowledged_at IS NULL;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.acknowledge_project_run_assumptions(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.acknowledge_project_run_assumptions(uuid) TO authenticated, service_role;

-- Returns the violated row's handling and branch operation so the client can route to the branch.
CREATE OR REPLACE FUNCTION public.mark_project_run_assumption_violated(
  p_run_assumption_id uuid,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.project_run_assumptions%ROWTYPE;
  v_owner uuid;
  v_ends boolean;
BEGIN
  IF p_note IS NULL OR btrim(p_note) = '' THEN
    RAISE EXCEPTION 'Describe what happened when marking an assumption violated';
  END IF;

  SELECT * INTO v_row FROM public.project_run_assumptions WHERE id = p_run_assumption_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Run assumption % not found', p_run_assumption_id;
  END IF;
  IF v_row.violated_at IS NOT NULL THEN
    RAISE EXCEPTION 'Run assumption % is already marked violated', p_run_assumption_id;
  END IF;
  v_owner := public.assert_caller_owns_project_run(v_row.project_run_id);

  UPDATE public.project_run_assumptions
  SET violated_at = now(), violation_note = btrim(p_note)
  WHERE id = p_run_assumption_id;

  v_ends := v_row.handling = 'accepted';
  IF public.project_run_is_covered(v_row.project_run_id) THEN
    INSERT INTO public.project_run_guarantee_events (
      project_run_id, user_id, event_type, ends_coverage, run_assumption_id, note
    ) VALUES (
      v_row.project_run_id, v_owner, 'assumption_violated', v_ends, v_row.id, btrim(p_note)
    );
  END IF;

  RETURN jsonb_build_object(
    'handling', v_row.handling,
    'branchOperationId', v_row.branch_operation_id,
    'endsCoverage', v_ends
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_project_run_assumption_violated(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_project_run_assumption_violated(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.opt_in_project_run_guarantee(p_run_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_project_id uuid;
  v_qc jsonb;
  v_readiness jsonb;
  v_total integer;
  v_unacknowledged integer;
  v_event_id uuid;
BEGIN
  v_owner := public.assert_caller_owns_project_run(p_run_id);

  SELECT pr.project_id, pr.quality_control_settings INTO v_project_id, v_qc
  FROM public.project_runs pr WHERE pr.id = p_run_id;
  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Project run % has no template project', p_run_id;
  END IF;

  v_readiness := public.get_project_guarantee_readiness(v_project_id);
  IF (v_readiness->>'ready')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'This project template is not guarantee-ready';
  END IF;

  IF v_qc IS NULL
    OR (v_qc->>'require_photos_per_step') IS DISTINCT FROM 'true'
    OR (v_qc->>'require_all_outputs') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Turn on required photos and require all outputs before opting in';
  END IF;

  SELECT count(*)::integer, count(*) FILTER (WHERE acknowledged_at IS NULL)::integer
  INTO v_total, v_unacknowledged
  FROM public.project_run_assumptions WHERE project_run_id = p_run_id;
  IF v_total = 0 THEN
    RAISE EXCEPTION 'Project run % has no assumptions snapshot', p_run_id;
  END IF;
  IF v_unacknowledged > 0 THEN
    RAISE EXCEPTION 'Acknowledge all % assumptions before opting in', v_unacknowledged;
  END IF;

  INSERT INTO public.project_run_guarantee_events (project_run_id, user_id, event_type, ends_coverage)
  VALUES (p_run_id, v_owner, 'opted_in', false)
  RETURNING id INTO v_event_id;
  RETURN v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.opt_in_project_run_guarantee(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.opt_in_project_run_guarantee(uuid) TO authenticated, service_role;

-- Client-reported coverage-ending events. Custom phases and QC settings are also caught by the
-- project_runs guard below, so a client that skips this call still ends coverage.
CREATE OR REPLACE FUNCTION public.record_project_run_guarantee_event(
  p_run_id uuid,
  p_event_type text,
  p_step_id text,
  p_note text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_event_id uuid;
BEGIN
  IF p_event_type NOT IN ('gate_bypassed', 'rework_path_missing', 'opted_out') THEN
    RAISE EXCEPTION 'Event type % cannot be recorded directly', p_event_type;
  END IF;
  IF p_event_type IN ('gate_bypassed', 'rework_path_missing') AND (p_step_id IS NULL OR btrim(p_step_id) = '') THEN
    RAISE EXCEPTION 'Event type % requires the step id', p_event_type;
  END IF;
  v_owner := public.assert_caller_owns_project_run(p_run_id);

  INSERT INTO public.project_run_guarantee_events (
    project_run_id, user_id, event_type, ends_coverage, step_id, note
  ) VALUES (
    p_run_id, v_owner, p_event_type, true, p_step_id, p_note
  )
  RETURNING id INTO v_event_id;
  RETURN v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_project_run_guarantee_event(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_project_run_guarantee_event(uuid, text, text, text) TO authenticated, service_role;

-- Server-side guard: covered runs lose coverage when a custom phase lands or a required QC
-- setting is turned off, whichever client path wrote the change.
CREATE OR REPLACE FUNCTION public.project_runs_guarantee_coverage_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_custom text;
BEGIN
  IF NOT public.project_run_is_covered(NEW.id) THEN
    RETURN NEW;
  END IF;

  IF NEW.phases IS DISTINCT FROM OLD.phases AND NEW.phases IS NOT NULL THEN
    SELECT string_agg(np.value->>'name', ', ')
    INTO v_new_custom
    FROM jsonb_array_elements(public.project_run_phases_array(NEW.phases)) AS np(value)
    WHERE np.value->>'isCustom' = 'true'
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(public.project_run_phases_array(OLD.phases)) AS op(value)
        WHERE op.value->>'id' = np.value->>'id'
      );
    IF v_new_custom IS NOT NULL THEN
      INSERT INTO public.project_run_guarantee_events (
        project_run_id, user_id, event_type, ends_coverage, note
      ) VALUES (
        NEW.id, NEW.user_id, 'custom_phase_added', true, v_new_custom
      );
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.quality_control_settings IS DISTINCT FROM OLD.quality_control_settings
    AND (
      (NEW.quality_control_settings->>'require_photos_per_step') IS DISTINCT FROM 'true'
      OR (NEW.quality_control_settings->>'require_all_outputs') IS DISTINCT FROM 'true'
    ) THEN
    INSERT INTO public.project_run_guarantee_events (
      project_run_id, user_id, event_type, ends_coverage, note
    ) VALUES (
      NEW.id, NEW.user_id, 'qc_setting_disabled', true, NEW.quality_control_settings::text
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_runs_guarantee_coverage_guard ON public.project_runs;
CREATE TRIGGER project_runs_guarantee_coverage_guard
  AFTER UPDATE OF phases, quality_control_settings ON public.project_runs
  FOR EACH ROW EXECUTE FUNCTION public.project_runs_guarantee_coverage_guard();

-- ===========================================================================
-- Evidence record
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.get_project_run_guarantee_evidence(p_run_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_run public.project_runs%ROWTYPE;
  v_completed jsonb;
BEGIN
  SELECT * INTO v_run FROM public.project_runs WHERE id = p_run_id;
  IF v_run.id IS NULL THEN
    RAISE EXCEPTION 'Project run % not found', p_run_id;
  END IF;
  IF v_run.user_id <> auth.uid() AND NOT public.is_caller_admin() THEN
    RAISE EXCEPTION 'Not authorized for project run %', p_run_id;
  END IF;

  v_completed := public.project_run_phases_array(v_run.completed_steps);

  RETURN jsonb_build_object(
    'generatedAt', now(),
    'run', jsonb_build_object(
      'id', v_run.id,
      'projectId', v_run.project_id,
      'status', v_run.status,
      'progress', v_run.progress,
      'qualityGoal', v_run.initial_quality_goal,
      'qualityControlSettings', v_run.quality_control_settings,
      'planningCompletedAt', v_run.planning_completed_at,
      'baselinePlanEndDate', v_run.planning_scope_baseline #>> '{schedule,plan_end_date}',
      'currentPlanEndDate', v_run.plan_end_date,
      'actualEndDate', v_run.actual_end_date
    ),
    'completedStepCount', CASE WHEN v_completed IS NULL THEN 0 ELSE jsonb_array_length(v_completed) END,
    'customPhases', (
      SELECT jsonb_agg(p.value->>'name')
      FROM jsonb_array_elements(public.project_run_phases_array(v_run.phases)) AS p(value)
      WHERE p.value->>'isCustom' = 'true'
    ),
    'photosByStep', (
      SELECT jsonb_agg(jsonb_build_object('stepTitle', x.step_title, 'photoCount', x.n) ORDER BY x.step_title)
      FROM (
        SELECT ph.step_title, count(*)::integer AS n
        FROM public.project_run_photos ph
        WHERE ph.project_run_id = p_run_id
        GROUP BY ph.step_title
      ) x
    ),
    'reworkEvents', (
      SELECT jsonb_agg(jsonb_build_object(
        'id', re.id,
        'createdAt', re.created_at,
        'stepTitle', re.step_title,
        'triageType', re.triage_type,
        'severity', re.severity,
        'status', re.status,
        'reworkOperationId', re.recovery_plan->>'reworkOperationId',
        'failureModeIds', re.recovery_plan->'failureModeIds'
      ) ORDER BY re.created_at)
      FROM public.rework_events re
      WHERE re.project_run_id = p_run_id
    ),
    'assumptions', (
      SELECT jsonb_agg(jsonb_build_object(
        'id', a.id,
        'statement', a.statement,
        'sourceLevel', a.source_level,
        'handling', a.handling,
        'acknowledgedAt', a.acknowledged_at,
        'violatedAt', a.violated_at,
        'violationNote', a.violation_note
      ) ORDER BY a.source_level, a.display_order)
      FROM public.project_run_assumptions a
      WHERE a.project_run_id = p_run_id
    ),
    'guaranteeEvents', (
      SELECT jsonb_agg(jsonb_build_object(
        'eventType', e.event_type,
        'endsCoverage', e.ends_coverage,
        'stepId', e.step_id,
        'note', e.note,
        'createdAt', e.created_at
      ) ORDER BY e.created_at)
      FROM public.project_run_guarantee_events e
      WHERE e.project_run_id = p_run_id
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_project_run_guarantee_evidence(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_project_run_guarantee_evidence(uuid) TO authenticated, service_role;

-- ===========================================================================
-- Claims
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.project_run_guarantee_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_run_id uuid NOT NULL REFERENCES public.project_runs (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  goal text NOT NULL,
  description text NOT NULL,
  status text NOT NULL,
  opened_at timestamptz NOT NULL DEFAULT now(),
  recovery_closed_at timestamptz,
  refund_requested_at timestamptz,
  evidence jsonb,
  subscription_cap_cents integer,
  decision_amount_cents integer,
  decision_note text,
  decided_at timestamptz,
  decided_by uuid REFERENCES auth.users (id),
  CONSTRAINT project_run_guarantee_claims_goal_check CHECK (goal IN ('quality', 'schedule')),
  CONSTRAINT project_run_guarantee_claims_description_check CHECK (btrim(description) <> ''),
  CONSTRAINT project_run_guarantee_claims_status_check CHECK (
    status IN ('recovery', 'resolved_by_recovery', 'refund_requested', 'approved_refund', 'approved_credit', 'denied')
  ),
  CONSTRAINT project_run_guarantee_claims_recovery_closed_check CHECK (
    (status = 'resolved_by_recovery') = (recovery_closed_at IS NOT NULL)
  ),
  CONSTRAINT project_run_guarantee_claims_refund_request_check CHECK (
    (status IN ('refund_requested', 'approved_refund', 'approved_credit', 'denied'))
      = (refund_requested_at IS NOT NULL AND evidence IS NOT NULL)
  ),
  CONSTRAINT project_run_guarantee_claims_decision_check CHECK (
    (status IN ('approved_refund', 'approved_credit', 'denied'))
      = (decided_at IS NOT NULL AND decided_by IS NOT NULL AND decision_note IS NOT NULL)
  ),
  CONSTRAINT project_run_guarantee_claims_amount_check CHECK (
    (status IN ('approved_refund', 'approved_credit')
      AND subscription_cap_cents IS NOT NULL
      AND decision_amount_cents IS NOT NULL
      AND decision_amount_cents > 0
      AND decision_amount_cents <= subscription_cap_cents)
    OR (status NOT IN ('approved_refund', 'approved_credit')
      AND decision_amount_cents IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS project_run_guarantee_claims_one_open_per_goal
  ON public.project_run_guarantee_claims (project_run_id, goal)
  WHERE status IN ('recovery', 'refund_requested');

CREATE INDEX IF NOT EXISTS project_run_guarantee_claims_status_idx
  ON public.project_run_guarantee_claims (status, opened_at);

ALTER TABLE public.project_run_guarantee_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS project_run_guarantee_claims_select ON public.project_run_guarantee_claims;
CREATE POLICY project_run_guarantee_claims_select ON public.project_run_guarantee_claims
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_caller_admin());

CREATE OR REPLACE FUNCTION public.open_project_run_guarantee_claim(
  p_run_id uuid,
  p_goal text,
  p_description text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_id uuid;
BEGIN
  v_owner := public.assert_caller_owns_project_run(p_run_id);
  IF NOT public.project_run_is_covered(p_run_id) THEN
    RAISE EXCEPTION 'Project run % is not covered by the guarantee', p_run_id;
  END IF;

  INSERT INTO public.project_run_guarantee_claims (
    project_run_id, user_id, goal, description, status
  ) VALUES (
    p_run_id, v_owner, p_goal, btrim(p_description), 'recovery'
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.open_project_run_guarantee_claim(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.open_project_run_guarantee_claim(uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.close_project_run_guarantee_claim_recovered(p_claim_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claim public.project_run_guarantee_claims%ROWTYPE;
BEGIN
  SELECT * INTO v_claim FROM public.project_run_guarantee_claims WHERE id = p_claim_id;
  IF v_claim.id IS NULL THEN
    RAISE EXCEPTION 'Claim % not found', p_claim_id;
  END IF;
  PERFORM public.assert_caller_owns_project_run(v_claim.project_run_id);
  IF v_claim.status <> 'recovery' THEN
    RAISE EXCEPTION 'Claim % is not in recovery', p_claim_id;
  END IF;

  UPDATE public.project_run_guarantee_claims
  SET status = 'resolved_by_recovery', recovery_closed_at = now()
  WHERE id = p_claim_id;
END;
$$;

REVOKE ALL ON FUNCTION public.close_project_run_guarantee_claim_recovered(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.close_project_run_guarantee_claim_recovered(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.request_project_run_guarantee_refund(p_claim_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claim public.project_run_guarantee_claims%ROWTYPE;
BEGIN
  SELECT * INTO v_claim FROM public.project_run_guarantee_claims WHERE id = p_claim_id;
  IF v_claim.id IS NULL THEN
    RAISE EXCEPTION 'Claim % not found', p_claim_id;
  END IF;
  PERFORM public.assert_caller_owns_project_run(v_claim.project_run_id);
  IF v_claim.status <> 'recovery' THEN
    RAISE EXCEPTION 'Claim % is not in recovery', p_claim_id;
  END IF;
  IF NOT public.project_run_is_covered(v_claim.project_run_id) THEN
    RAISE EXCEPTION 'Coverage for this run ended during recovery; a refund cannot be requested';
  END IF;

  UPDATE public.project_run_guarantee_claims
  SET status = 'refund_requested',
      refund_requested_at = now(),
      evidence = public.get_project_run_guarantee_evidence(v_claim.project_run_id)
  WHERE id = p_claim_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_project_run_guarantee_refund(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_project_run_guarantee_refund(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.decide_project_run_guarantee_claim(
  p_claim_id uuid,
  p_decision text,
  p_subscription_cap_cents integer,
  p_amount_cents integer,
  p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claim public.project_run_guarantee_claims%ROWTYPE;
BEGIN
  IF NOT public.is_caller_admin() THEN
    RAISE EXCEPTION 'Only admins can decide guarantee claims';
  END IF;
  IF p_decision NOT IN ('approved_refund', 'approved_credit', 'denied') THEN
    RAISE EXCEPTION 'Unknown claim decision %', p_decision;
  END IF;
  IF p_note IS NULL OR btrim(p_note) = '' THEN
    RAISE EXCEPTION 'A decision note is required';
  END IF;

  SELECT * INTO v_claim FROM public.project_run_guarantee_claims WHERE id = p_claim_id;
  IF v_claim.id IS NULL THEN
    RAISE EXCEPTION 'Claim % not found', p_claim_id;
  END IF;
  IF v_claim.status <> 'refund_requested' THEN
    RAISE EXCEPTION 'Claim % is not awaiting a refund decision', p_claim_id;
  END IF;

  UPDATE public.project_run_guarantee_claims
  SET status = p_decision,
      subscription_cap_cents = p_subscription_cap_cents,
      decision_amount_cents = CASE WHEN p_decision = 'denied' THEN NULL ELSE p_amount_cents END,
      decision_note = btrim(p_note),
      decided_at = now(),
      decided_by = auth.uid()
  WHERE id = p_claim_id;
END;
$$;

REVOKE ALL ON FUNCTION public.decide_project_run_guarantee_claim(uuid, text, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.decide_project_run_guarantee_claim(uuid, text, integer, integer, text) TO authenticated, service_role;

-- Rebuild every template cache so any existing rework operations leave projects.phases.
DO $$
DECLARE
  v_project RECORD;
BEGIN
  FOR v_project IN
    SELECT DISTINCT pp.project_id
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE po.flow_type = 'rework'
  LOOP
    UPDATE public.projects
    SET phases = public.rebuild_phases_json_from_project_phases_internal(v_project.project_id),
        updated_at = now()
    WHERE id = v_project.project_id;
  END LOOP;
END
$$;
