-- Homeowner planning fixes. Idempotent. ASCII only.
-- 1) Public catalog reads for published, beta, and coming-soon templates.
-- 2) Signed-in reads of Standard Foundation and catalog template structure.
-- 3) Admin guest preview flag, default off, public-readable.
-- 4) Tile Flooring host: non-core adopted work is if-necessary.
-- 5) New runs copy host flow types and leave the default space unnamed.
-- 6) Linked dust and demolition steps get hours from stored operation estimates.
-- 7) Placeholder operations are removed from tile-linked catalog sources.
-- 8) Standard Foundation planning and closeout steps are fixed hours, not area-scaled.
-- 9) New runs keep Close last, copy scaling unit, and record linked-phase source units.
-- 10) In-progress tile runs get the same phase order, source units, and scaling unit.
-- 11) Replace a first schedule finish locked from unplaced conflict tasks.
-- 12) Restore plan end dates overwritten when planning was confirmed.

-- ---------------------------------------------------------------------------
-- Catalog public read
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_public_catalog_project(p_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.projects p
    WHERE p.id = p_project_id
      AND p.id <> '00000000-0000-0000-0000-000000000000'::uuid
      AND p.id <> '00000000-0000-0000-0000-000000000001'::uuid
      AND coalesce(p.is_standard, false) = false
      AND coalesce(p.visibility_status, 'default') <> 'hidden'
      AND (
        coalesce(p.visibility_status, 'default') = 'coming-soon'
        OR p.publish_status IN ('published', 'beta-testing')
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_public_catalog_project(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_public_catalog_project(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS projects_select_public_catalog ON public.projects;
CREATE POLICY projects_select_public_catalog ON public.projects
  FOR SELECT TO anon, authenticated
  USING (public.is_public_catalog_project(id));

-- ---------------------------------------------------------------------------
-- Signed-in template structure
-- Standard Foundation stays hidden from catalog. Starting a run still needs
-- the foundation row, catalog phases, operations, steps, and instructions.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS projects_select_authenticated_template ON public.projects;
CREATE POLICY projects_select_authenticated_template ON public.projects
  FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.can_caller_read_template_risk_authoring(id) IS TRUE
  );

DROP POLICY IF EXISTS project_phases_select_authenticated_template ON public.project_phases;
CREATE POLICY project_phases_select_authenticated_template ON public.project_phases
  FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.can_caller_read_template_risk_authoring(project_id) IS TRUE
  );

DROP POLICY IF EXISTS phase_operations_select_authenticated_template ON public.phase_operations;
CREATE POLICY phase_operations_select_authenticated_template ON public.phase_operations
  FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.project_phases pp
      WHERE pp.id = phase_operations.phase_id
        AND public.can_caller_read_template_risk_authoring(pp.project_id) IS TRUE
    )
  );

DROP POLICY IF EXISTS operation_steps_select_authenticated_template ON public.operation_steps;
CREATE POLICY operation_steps_select_authenticated_template ON public.operation_steps
  FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.phase_operations po
      JOIN public.project_phases pp ON pp.id = po.phase_id
      WHERE po.id = operation_steps.operation_id
        AND public.can_caller_read_template_risk_authoring(pp.project_id) IS TRUE
    )
  );

DROP POLICY IF EXISTS step_instructions_select_authenticated_template ON public.step_instructions;
CREATE POLICY step_instructions_select_authenticated_template ON public.step_instructions
  FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.operation_steps os
      JOIN public.phase_operations po ON po.id = os.operation_id
      JOIN public.project_phases pp ON pp.id = po.phase_id
      WHERE os.id = step_instructions.step_id
        AND public.can_caller_read_template_risk_authoring(pp.project_id) IS TRUE
    )
  );

-- ---------------------------------------------------------------------------
-- Guest preview setting
-- ---------------------------------------------------------------------------

INSERT INTO public.app_settings (setting_key, setting_value, updated_at)
VALUES ('guest_mode_enabled', '{"enabled": false}'::jsonb, now())
ON CONFLICT (setting_key) DO NOTHING;

DROP POLICY IF EXISTS "Public can view public app settings" ON public.app_settings;
CREATE POLICY "Public can view public app settings" ON public.app_settings
  FOR SELECT TO anon, authenticated
  USING (
    setting_key = ANY (
      ARRAY[
        'ai_features_enabled'::text,
        'ai_project_generator_enabled'::text,
        'ai_project_help_chat_enabled'::text,
        'ai_repair_enabled'::text,
        'ai_scheduler_availability_enabled'::text,
        'beta_mode'::text,
        'default_landing_view'::text,
        'expert_support_enabled'::text,
        'guest_mode_enabled'::text,
        'partner_apps_enabled'::text,
        'project_catalog_enabled'::text,
        'simplified_public_landing'::text,
        'tile_focus_mode'::text,
        'tool_rentals_enabled'::text,
        'waste_removal_enabled'::text,
        'workshop_labs_accordion_enabled'::text
      ]
    )
  );

-- ---------------------------------------------------------------------------
-- Tile Flooring optional adopted phases
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_project_id uuid := '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid;
  v_found uuid;
  v_optional uuid[] := ARRAY[
    'de6cf44d-1993-4b5b-931a-efb003142457'::uuid, -- Toilet Removal
    '130a7fb1-8b22-4277-9296-9d1a6abb484f'::uuid, -- Dishwasher Removal
    'b692a79d-a310-4f6e-87b6-b41232d7d1a8'::uuid, -- Baseboard Removal
    '373adcbf-0a8c-42e9-9bcb-a5c300000301'::uuid, -- Subfloor Removal
    '373adcbf-0a8c-42e9-9bcb-a5c300000302'::uuid, -- Subfloor Installation
    '373adcbf-0a8c-42e9-9bcb-a5c300000303'::uuid, -- Subfloor Finishing
    '2de66a27-6bfb-4bc9-996a-dd2873a05768'::uuid, -- Dishwasher Installation
    'be4e712b-77dd-49ab-ab7d-a94c03497eb4'::uuid, -- Toilet Installation
    '2ee588fe-f77b-4a5e-85d4-1dfb3aad5200'::uuid, -- Baseboard Installation: Stain-grade
    '592964d7-caa0-449b-956c-19e6e93e87a7'::uuid, -- Baseboard Installation: Paint-grade
    '08367bf7-c835-4f34-bff7-afce04d55414'::uuid, -- Sanding & Filling
    '12c7cd82-503c-4db0-a42c-0c48330f10d2'::uuid, -- Staining & Finishing
    'e9fccd69-5e88-4dfa-9e20-dee783a5c448'::uuid  -- Wood Trim Interior Painting
  ];
  v_updated integer;
BEGIN
  SELECT p.id INTO v_found
  FROM public.projects p
  WHERE p.id = v_project_id
     OR (
       p.parent_project_id IS NULL
       AND (p.is_standard IS DISTINCT FROM true)
       AND lower(btrim(p.name)) = 'tile flooring installation'
     )
  ORDER BY CASE WHEN p.id = v_project_id THEN 0 ELSE 1 END
  LIMIT 1;

  IF v_found IS NULL THEN
    RAISE EXCEPTION 'Tile Flooring Installation root not found';
  END IF;
  v_project_id := v_found;

  UPDATE public.phase_operations po
  SET
    flow_type = 'if-necessary',
    updated_at = now()
  WHERE po.phase_id = ANY (v_optional)
    AND EXISTS (
      SELECT 1
      FROM public.project_phases pp
      WHERE pp.id = po.phase_id
        AND pp.project_id = v_project_id
    )
    AND coalesce(po.flow_type, 'prime') <> 'if-necessary';

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  UPDATE public.projects
  SET
    phases = public.rebuild_phases_json_from_project_phases_internal(v_project_id),
    updated_at = now()
  WHERE id = v_project_id;

  -- Linked adopted phases keep operations on the source template. Overlay if-necessary
  -- on the host JSON only so source templates stay prime for their own catalog jobs.
  UPDATE public.projects p
  SET
    phases = (
      SELECT coalesce(jsonb_agg(patched.phase ORDER BY patched.ord), '[]'::jsonb)
      FROM (
        SELECT
          t.ord,
          CASE
            WHEN (t.phase->>'id')::uuid = ANY (v_optional) THEN
              jsonb_set(
                t.phase,
                '{operations}',
                coalesce(
                  (
                    SELECT jsonb_agg(
                      jsonb_set(op.op, '{flowType}', '"if-necessary"'::jsonb, true)
                      ORDER BY op.op_ord
                    )
                    FROM jsonb_array_elements(coalesce(t.phase->'operations', '[]'::jsonb))
                      WITH ORDINALITY AS op(op, op_ord)
                  ),
                  '[]'::jsonb
                ),
                true
              )
            ELSE t.phase
          END AS phase
        FROM jsonb_array_elements(p.phases) WITH ORDINALITY AS t(phase, ord)
      ) patched
    ),
    updated_at = now()
  WHERE p.id = v_project_id;

  RAISE NOTICE 'Marked % tile host operations if-necessary', v_updated;
END
$$;

-- ---------------------------------------------------------------------------
-- Snapshot: host flow types and unnamed default space
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_project_run_snapshot_internal(
  p_project_id uuid,
  p_user_id uuid,
  p_run_name text,
  p_home_id uuid DEFAULT NULL::uuid,
  p_start_date timestamp with time zone DEFAULT now(),
  p_plan_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  new_run_id uuid;
  workflow_json jsonb;
  host_phases jsonb;
  default_home_id uuid;
  default_space_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id) THEN
    RAISE EXCEPTION 'Template project not found: %', p_project_id;
  END IF;

  IF p_home_id IS NOT NULL THEN
    default_home_id := p_home_id;
  ELSE
    SELECT h.id
    INTO default_home_id
    FROM public.homes h
    WHERE h.user_id = p_user_id
    ORDER BY h.created_at ASC
    LIMIT 1;

    IF default_home_id IS NULL THEN
      INSERT INTO public.homes (user_id, name, address)
      VALUES (p_user_id, 'My Home', '')
      RETURNING id INTO default_home_id;
    END IF;
  END IF;

  SELECT public.get_project_workflow_with_standards(p_project_id)
  INTO workflow_json;

  IF workflow_json IS NULL OR jsonb_array_length(workflow_json) = 0 THEN
    RAISE EXCEPTION 'Template has no phases. Cannot create project run without phases.';
  END IF;

  SELECT p.phases
  INTO host_phases
  FROM public.projects p
  WHERE p.id = p_project_id;

  IF host_phases IS NOT NULL AND jsonb_typeof(host_phases) = 'array' THEN
    SELECT coalesce(jsonb_agg(patched.phase ORDER BY patched.ord), '[]'::jsonb)
    INTO workflow_json
    FROM (
      SELECT
        t.ord,
        jsonb_set(
          t.phase,
          '{operations}',
          coalesce(
            (
              SELECT jsonb_agg(
                CASE
                  WHEN host_op.flow_type IS NOT NULL THEN
                    jsonb_set(op.op, '{flowType}', to_jsonb(host_op.flow_type), true)
                  ELSE op.op
                END
                ORDER BY op.op_ord
              )
              FROM jsonb_array_elements(coalesce(t.phase->'operations', '[]'::jsonb))
                WITH ORDINALITY AS op(op, op_ord)
              LEFT JOIN LATERAL (
                SELECT h.op->>'flowType' AS flow_type
                FROM jsonb_array_elements(coalesce(host_phases, '[]'::jsonb)) AS hp(phase),
                  jsonb_array_elements(coalesce(hp.phase->'operations', '[]'::jsonb)) AS h(op)
                WHERE h.op->>'id' = op.op->>'id'
                  AND h.op->>'flowType' IS NOT NULL
                LIMIT 1
              ) host_op ON true
            ),
            '[]'::jsonb
          ),
          true
        ) AS phase
      FROM jsonb_array_elements(workflow_json) WITH ORDINALITY AS t(phase, ord)
    ) patched;
  END IF;

  INSERT INTO public.project_runs (
    project_id,
    user_id,
    name,
    home_id,
    start_date,
    plan_end_date,
    phases,
    created_at,
    updated_at
  )
  VALUES (
    p_project_id,
    p_user_id,
    p_run_name,
    default_home_id,
    p_start_date,
    p_plan_end_date,
    workflow_json,
    now(),
    now()
  )
  RETURNING id INTO new_run_id;

  INSERT INTO public.project_run_spaces (
    project_run_id,
    space_name,
    space_type,
    created_at
  )
  VALUES (
    new_run_id,
    '',
    'room',
    now()
  )
  RETURNING id INTO default_space_id;

  INSERT INTO public.project_run_step_instructions (
    project_run_id,
    template_step_id,
    instruction_level,
    content
  )
  SELECT
    new_run_id,
    si.step_id,
    si.instruction_level,
    si.content
  FROM public.step_instructions si
  WHERE si.step_id IN (
    SELECT DISTINCT (st->>'id')::uuid
    FROM jsonb_array_elements(workflow_json) AS ph(phase_el),
      jsonb_array_elements(coalesce(phase_el->'operations', '[]'::jsonb)) AS op(op_el),
      jsonb_array_elements(coalesce(op_el->'steps', '[]'::jsonb)) AS s(st)
    WHERE st->>'id' IS NOT NULL
  );

  RETURN new_run_id;

EXCEPTION
  WHEN OTHERS THEN
    IF new_run_id IS NOT NULL THEN
      DELETE FROM public.project_runs WHERE id = new_run_id;
    END IF;
    RAISE;
END;
$function$;

-- ---------------------------------------------------------------------------
-- Linked catalog hours and placeholder cleanup
-- Dust and demolition operations already store estimated_time ranges.
-- Step hours were left null, so Generate Schedule treated those tasks as
-- unschedulable. Split each stored range evenly across that operation's steps.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_project_ids uuid[] := ARRAY[
    'c3143e48-2e0d-4dea-aad8-f65e2e4263c3'::uuid, -- Manage Dust Control
    'a118dafe-b290-4c76-932a-7cf580ff9d81'::uuid  -- Tile Flooring Demolition
  ];
  v_op record;
  v_norm text;
  v_low numeric;
  v_high numeric;
  v_unit text;
  v_step_count integer;
  v_low_h numeric;
  v_med_h numeric;
  v_high_h numeric;
BEGIN
  FOR v_op IN
    SELECT po.id, po.operation_name, po.estimated_time
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE pp.project_id = ANY (v_project_ids)
      AND po.estimated_time IS NOT NULL
      AND btrim(po.estimated_time) <> ''
  LOOP
    v_norm := replace(replace(replace(v_op.estimated_time, chr(8211), '-'), chr(8212), '-'), '  ', ' ');
    IF v_norm !~* '^\s*[0-9]+(\.[0-9]+)?\s*-\s*[0-9]+(\.[0-9]+)?\s*(min|mins|minute|minutes|hr|hrs|hour|hours)\s*$' THEN
      RAISE EXCEPTION 'Cannot parse estimated_time % on operation %', v_op.estimated_time, v_op.operation_name;
    END IF;

    v_low := (regexp_match(v_norm, '([0-9]+(?:\.[0-9]+)?)'))[1]::numeric;
    v_high := (regexp_match(v_norm, '-\s*([0-9]+(?:\.[0-9]+)?)'))[1]::numeric;
    v_unit := lower((regexp_match(v_norm, '(min|mins|minute|minutes|hr|hrs|hour|hours)\s*$'))[1]);

    IF v_unit LIKE 'min%' THEN
      v_low := v_low / 60.0;
      v_high := v_high / 60.0;
    END IF;

    SELECT count(*) INTO v_step_count
    FROM public.operation_steps os
    WHERE os.operation_id = v_op.id;

    IF v_step_count IS NULL OR v_step_count < 1 THEN
      RAISE EXCEPTION 'Operation % has estimated_time but no steps', v_op.operation_name;
    END IF;

    v_low_h := round(v_low / v_step_count, 2);
    v_high_h := round(v_high / v_step_count, 2);
    v_med_h := round(((v_low + v_high) / 2.0) / v_step_count, 2);

    UPDATE public.operation_steps os
    SET
      time_estimate_low = v_low_h,
      time_estimate_med = v_med_h,
      time_estimate_high = v_high_h,
      updated_at = now()
    WHERE os.operation_id = v_op.id
      AND os.time_estimate_med IS NULL;
  END LOOP;
END $$;

DELETE FROM public.operation_steps os
WHERE os.step_title = 'New Step'
  AND os.operation_id IN (
    SELECT po.id
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE pp.project_id IN (
      SELECT DISTINCT source_project_id
      FROM public.project_phases
      WHERE project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
        AND source_project_id IS NOT NULL
      UNION
      SELECT '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid
      UNION
      SELECT id
      FROM public.projects
      WHERE parent_project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.operation_steps other
    WHERE other.operation_id = os.operation_id
      AND other.id <> os.id
  );

DELETE FROM public.phase_operations po
WHERE po.operation_name IN ('New Operation', 'Toolio catalog holding')
  AND NOT EXISTS (
    SELECT 1 FROM public.operation_steps os WHERE os.operation_id = po.id
  )
  AND po.phase_id IN (
    SELECT pp.id
    FROM public.project_phases pp
    WHERE pp.project_id IN (
      SELECT DISTINCT source_project_id
      FROM public.project_phases
      WHERE project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
        AND source_project_id IS NOT NULL
      UNION
      SELECT '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid
      UNION
      SELECT id
      FROM public.projects
      WHERE parent_project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    )
  );

DELETE FROM public.operation_steps os
WHERE os.step_title = 'Toolio catalog holding'
  AND os.operation_id IN (
    SELECT po.id
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE pp.project_id IN (
      SELECT '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid
      UNION
      SELECT id
      FROM public.projects
      WHERE parent_project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    )
  );

DELETE FROM public.phase_operations po
WHERE po.operation_name = 'Toolio catalog holding'
  AND NOT EXISTS (
    SELECT 1 FROM public.operation_steps os WHERE os.operation_id = po.id
  );

DELETE FROM public.phase_operations po
WHERE NOT EXISTS (
    SELECT 1 FROM public.operation_steps os WHERE os.operation_id = po.id
  )
  AND po.phase_id IN (
    SELECT pp.id
    FROM public.project_phases pp
    WHERE pp.project_id IN (
      SELECT DISTINCT source_project_id
      FROM public.project_phases
      WHERE project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
        AND source_project_id IS NOT NULL
      UNION
      SELECT '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid
      UNION
      SELECT id
      FROM public.projects
      WHERE parent_project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    )
  );

UPDATE public.projects p
SET
  phases = public.rebuild_phases_json_from_project_phases_internal(p.id),
  updated_at = now()
WHERE p.id IN (
  SELECT DISTINCT source_project_id
  FROM public.project_phases
  WHERE project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    AND source_project_id IS NOT NULL
  UNION
  SELECT '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid
  UNION
  SELECT id
  FROM public.projects
  WHERE parent_project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
);

-- Foundation kickoff/plan/order/closeout hours are whole-job hours.
UPDATE public.operation_steps os
SET
  step_type = 'prime',
  updated_at = now()
FROM public.phase_operations po
JOIN public.project_phases pp ON pp.id = po.phase_id
WHERE os.operation_id = po.id
  AND pp.project_id = 'd82dff80-e8ac-4511-be46-3d0e64bb5fc5'
  AND os.step_type = 'scaled'
  AND os.step_title IN (
    'Project Kickoff',
    'Build Your Plan',
    'Tool & Material Ordering',
    'Complete Punchlist',
    'Return Tools',
    'Dispose of Waste'
  );

UPDATE public.projects
SET
  phases = public.rebuild_phases_json_from_project_phases_internal(id),
  updated_at = now()
WHERE id = 'd82dff80-e8ac-4511-be46-3d0e64bb5fc5';

-- Keep in-progress tile runs schedulable without replacing scope choices.
-- Some runs store phases as a JSON string inside jsonb.
UPDATE public.project_runs r
SET
  phases = CASE
    WHEN jsonb_typeof(r.phases) = 'string' THEN to_jsonb(patched.phases::text)
    ELSE patched.phases
  END,
  updated_at = now()
FROM (
  SELECT
    run.id,
    coalesce(jsonb_agg(patched_phase.phase ORDER BY patched_phase.ord), '[]'::jsonb) AS phases
  FROM public.project_runs run
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN jsonb_typeof(run.phases) = 'array' THEN run.phases
      WHEN jsonb_typeof(run.phases) = 'string' THEN (run.phases #>> '{}')::jsonb
      ELSE '[]'::jsonb
    END AS phases
  ) parsed
  CROSS JOIN LATERAL jsonb_array_elements(parsed.phases) WITH ORDINALITY AS ph(phase, ord)
  CROSS JOIN LATERAL (
    SELECT
      ph.ord,
      jsonb_set(
      ph.phase,
      '{operations}',
      coalesce(
        (
          SELECT jsonb_agg(patched_op.op ORDER BY patched_op.op_ord)
          FROM (
            SELECT
              op.op_ord,
              jsonb_set(
                op.op,
                '{steps}',
                coalesce(
                  (
                    SELECT jsonb_agg(patched_step.step ORDER BY patched_step.step_ord)
                    FROM (
                      SELECT
                        st.step_ord,
                        CASE
                          WHEN src.id IS NOT NULL THEN
                            st.step
                            || jsonb_build_object('stepType', src.step_type)
                            || CASE
                              WHEN src.time_estimate_med IS NOT NULL THEN
                                jsonb_build_object(
                                  'timeEstimateLow', src.time_estimate_low,
                                  'timeEstimateMedium', src.time_estimate_med,
                                  'timeEstimateHigh', src.time_estimate_high
                                )
                              ELSE '{}'::jsonb
                            END
                          ELSE st.step
                        END AS step
                      FROM jsonb_array_elements(coalesce(op.op->'steps', '[]'::jsonb))
                        WITH ORDINALITY AS st(step, step_ord)
                      LEFT JOIN public.operation_steps src
                        ON src.id = (st.step->>'id')::uuid
                      WHERE coalesce(st.step->>'step', '') NOT IN ('New Step', 'Toolio catalog holding')
                    ) patched_step
                  ),
                  '[]'::jsonb
                )
              ) AS op
            FROM jsonb_array_elements(coalesce(ph.phase->'operations', '[]'::jsonb))
              WITH ORDINALITY AS op(op, op_ord)
            WHERE coalesce(op.op->>'name', '') NOT IN ('New Operation', 'Toolio catalog holding')
          ) patched_op
          WHERE jsonb_array_length(coalesce(patched_op.op->'steps', '[]'::jsonb)) > 0
        ),
        '[]'::jsonb
      )
    ) AS phase
  ) patched_phase
  WHERE run.project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    AND run.planning_completed_at IS NULL
    AND (
      jsonb_typeof(run.phases) = 'array'
      OR (
        jsonb_typeof(run.phases) = 'string'
        AND jsonb_typeof((run.phases #>> '{}')::jsonb) = 'array'
      )
    )
  GROUP BY run.id
) patched
WHERE r.id = patched.id;

-- Linked phases must carry the source project name and scaling unit.
CREATE OR REPLACE FUNCTION public.rebuild_phases_json_from_project_phases_internal(p_project_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $function$
DECLARE
  phases_json jsonb := '[]'::jsonb;
  phase_record RECORD;
  operations_json jsonb;
  op_record RECORD;
  steps_json jsonb;
  ops_phase_id uuid;
  source_name text;
  source_unit text;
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
    source_name := NULL;
    source_unit := NULL;
    IF phase_record.source_project_id IS NOT NULL THEN
      SELECT p.name, p.scaling_unit
      INTO source_name, source_unit
      FROM public.projects p
      WHERE p.id = phase_record.source_project_id;
      IF source_name IS NULL OR source_unit IS NULL THEN
        RAISE EXCEPTION 'Linked phase % is missing source project name or scaling unit', phase_record.id;
      END IF;
    END IF;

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
        'sourceProjectName', source_name,
        'sourceScalingUnit', source_unit,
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
$function$;

CREATE OR REPLACE FUNCTION public.get_project_workflow_with_standards(p_project_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $function$
DECLARE
  standard_project_id uuid;
  workflow_json jsonb;
  standard_phases_json jsonb;
  custom_phases_json jsonb;
  is_standard_project boolean;
  template_phases_fallback jsonb;
BEGIN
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
  IF standard_project_id IS NULL THEN
    standard_project_id := 'd82dff80-e8ac-4511-be46-3d0e64bb5fc5'::uuid;
  END IF;
  SELECT COALESCE(p.is_standard, false) INTO is_standard_project FROM public.projects p WHERE p.id = p_project_id;
  IF is_standard_project = true OR p_project_id = standard_project_id THEN
    SELECT public.rebuild_phases_json_from_project_phases_internal(p_project_id) INTO workflow_json;
  ELSE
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
        workflow_json := public.filter_hidden_operations_from_workflow(p_project_id, template_phases_fallback);
      END IF;
    END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(ordered.phase ORDER BY ordered.bucket, ordered.ord), '[]'::jsonb)
  INTO workflow_json
  FROM (
    SELECT
      phase,
      ord,
      CASE
        WHEN phase->>'isStandard' = 'true' AND phase->>'phaseOrderNumber' = 'last' THEN 1
        ELSE 0
      END AS bucket
    FROM jsonb_array_elements(COALESCE(workflow_json, '[]'::jsonb)) WITH ORDINALITY AS t(phase, ord)
  ) ordered;

  RETURN COALESCE(workflow_json, '[]'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_project_run_snapshot_internal(
  p_project_id uuid,
  p_user_id uuid,
  p_run_name text,
  p_home_id uuid DEFAULT NULL::uuid,
  p_start_date timestamp with time zone DEFAULT now(),
  p_plan_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $function$
DECLARE
  new_run_id uuid;
  workflow_json jsonb;
  host_phases jsonb;
  default_home_id uuid;
  default_space_id uuid;
  host_scaling_unit text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id) THEN
    RAISE EXCEPTION 'Template project not found: %', p_project_id;
  END IF;

  SELECT p.scaling_unit
  INTO host_scaling_unit
  FROM public.projects p
  WHERE p.id = p_project_id;

  IF host_scaling_unit IS NULL THEN
    RAISE EXCEPTION 'Template project % is missing scaling_unit', p_project_id;
  END IF;

  IF p_home_id IS NOT NULL THEN
    default_home_id := p_home_id;
  ELSE
    SELECT h.id
    INTO default_home_id
    FROM public.homes h
    WHERE h.user_id = p_user_id
    ORDER BY h.created_at ASC
    LIMIT 1;

    IF default_home_id IS NULL THEN
      INSERT INTO public.homes (user_id, name, address)
      VALUES (p_user_id, 'My Home', '')
      RETURNING id INTO default_home_id;
    END IF;
  END IF;

  SELECT public.get_project_workflow_with_standards(p_project_id)
  INTO workflow_json;

  IF workflow_json IS NULL OR jsonb_array_length(workflow_json) = 0 THEN
    RAISE EXCEPTION 'Template has no phases. Cannot create project run without phases.';
  END IF;

  SELECT p.phases
  INTO host_phases
  FROM public.projects p
  WHERE p.id = p_project_id;

  IF host_phases IS NOT NULL AND jsonb_typeof(host_phases) = 'array' THEN
    SELECT coalesce(jsonb_agg(patched.phase ORDER BY patched.ord), '[]'::jsonb)
    INTO workflow_json
    FROM (
      SELECT
        t.ord,
        jsonb_set(
          t.phase,
          '{operations}',
          coalesce(
            (
              SELECT jsonb_agg(
                CASE
                  WHEN host_op.flow_type IS NOT NULL THEN
                    jsonb_set(op.op, '{flowType}', to_jsonb(host_op.flow_type), true)
                  ELSE op.op
                END
                ORDER BY op.op_ord
              )
              FROM jsonb_array_elements(coalesce(t.phase->'operations', '[]'::jsonb))
                WITH ORDINALITY AS op(op, op_ord)
              LEFT JOIN LATERAL (
                SELECT h.op->>'flowType' AS flow_type
                FROM jsonb_array_elements(coalesce(host_phases, '[]'::jsonb)) AS hp(phase),
                  jsonb_array_elements(coalesce(hp.phase->'operations', '[]'::jsonb)) AS h(op)
                WHERE h.op->>'id' = op.op->>'id'
                  AND h.op->>'flowType' IS NOT NULL
                LIMIT 1
              ) host_op ON true
            ),
            '[]'::jsonb
          ),
          true
        ) AS phase
      FROM jsonb_array_elements(workflow_json) WITH ORDINALITY AS t(phase, ord)
    ) patched;
  END IF;

  INSERT INTO public.project_runs (
    project_id,
    user_id,
    name,
    home_id,
    start_date,
    plan_end_date,
    phases,
    scaling_unit,
    created_at,
    updated_at
  )
  VALUES (
    p_project_id,
    p_user_id,
    p_run_name,
    default_home_id,
    p_start_date,
    p_plan_end_date,
    workflow_json,
    host_scaling_unit,
    now(),
    now()
  )
  RETURNING id INTO new_run_id;

  INSERT INTO public.project_run_spaces (
    project_run_id,
    space_name,
    space_type,
    created_at
  )
  VALUES (
    new_run_id,
    '',
    'room',
    now()
  )
  RETURNING id INTO default_space_id;

  INSERT INTO public.project_run_step_instructions (
    project_run_id,
    template_step_id,
    instruction_level,
    content
  )
  SELECT
    new_run_id,
    si.step_id,
    si.instruction_level,
    si.content
  FROM public.step_instructions si
  WHERE si.step_id IN (
    SELECT DISTINCT (st->>'id')::uuid
    FROM jsonb_array_elements(workflow_json) AS ph(phase_el),
      jsonb_array_elements(coalesce(phase_el->'operations', '[]'::jsonb)) AS op(op_el),
      jsonb_array_elements(coalesce(op_el->'steps', '[]'::jsonb)) AS s(st)
    WHERE st->>'id' IS NOT NULL
  );

  RETURN new_run_id;

EXCEPTION
  WHEN OTHERS THEN
    IF new_run_id IS NOT NULL THEN
      DELETE FROM public.project_runs WHERE id = new_run_id;
    END IF;
    RAISE;
END;
$function$;

UPDATE public.project_runs r
SET
  scaling_unit = p.scaling_unit,
  updated_at = now()
FROM public.projects p
WHERE r.project_id = p.id
  AND r.project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
  AND r.planning_completed_at IS NULL
  AND r.scaling_unit IS NULL
  AND p.scaling_unit IS NOT NULL;

UPDATE public.project_runs r
SET
  phases = CASE
    WHEN jsonb_typeof(r.phases) = 'string' THEN to_jsonb(patched.phases::text)
    ELSE patched.phases
  END,
  updated_at = now()
FROM (
  SELECT
    run.id,
    coalesce(jsonb_agg(patched_phase.phase ORDER BY patched_phase.bucket, patched_phase.ord), '[]'::jsonb) AS phases
  FROM public.project_runs run
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN jsonb_typeof(run.phases) = 'array' THEN run.phases
      WHEN jsonb_typeof(run.phases) = 'string' THEN (run.phases #>> '{}')::jsonb
      ELSE '[]'::jsonb
    END AS phases
  ) parsed
  CROSS JOIN LATERAL jsonb_array_elements(parsed.phases) WITH ORDINALITY AS ph(phase, ord)
  CROSS JOIN LATERAL (
    SELECT
      ph.ord,
      CASE
        WHEN ph.phase->>'isStandard' = 'true' AND ph.phase->>'phaseOrderNumber' = 'last' THEN 1
        ELSE 0
      END AS bucket,
      CASE
        WHEN src.id IS NOT NULL THEN
          ph.phase || jsonb_build_object(
            'sourceProjectName', src.name,
            'sourceScalingUnit', src.scaling_unit
          )
        ELSE ph.phase
      END AS phase
    FROM public.projects src
    WHERE src.id = (ph.phase->>'sourceProjectId')::uuid
    UNION ALL
    SELECT
      ph.ord,
      CASE
        WHEN ph.phase->>'isStandard' = 'true' AND ph.phase->>'phaseOrderNumber' = 'last' THEN 1
        ELSE 0
      END,
      ph.phase
    WHERE ph.phase->>'sourceProjectId' IS NULL
  ) patched_phase
  WHERE run.project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    AND run.planning_completed_at IS NULL
    AND (
      jsonb_typeof(run.phases) = 'array'
      OR (
        jsonb_typeof(run.phases) = 'string'
        AND jsonb_typeof((run.phases #>> '{}')::jsonb) = 'array'
      )
    )
  GROUP BY run.id
) patched
WHERE r.id = patched.id;

UPDATE public.projects
SET
  phases = public.rebuild_phases_json_from_project_phases_internal(id),
  updated_at = now()
WHERE id IN (
  '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0',
  'd82dff80-e8ac-4511-be46-3d0e64bb5fc5'
)
OR parent_project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
OR id IN (
  SELECT source_project_id
  FROM public.project_phases
  WHERE project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    AND source_project_id IS NOT NULL
);

ALTER TABLE public.project_runs DISABLE TRIGGER project_runs_preserve_first_schedule_finish_at;

UPDATE public.project_runs r
SET
  first_schedule_finish_at = repaired.finish_at,
  updated_at = now()
FROM (
  SELECT
    first_rev.project_run_id,
    (
      SELECT later.finish_at
      FROM public.project_run_schedule_revisions later
      WHERE later.project_run_id = first_rev.project_run_id
        AND later.created_at > first_rev.created_at
        AND later.finish_at IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
            CASE
              WHEN jsonb_typeof(later.schedule_events) = 'object'
                THEN later.schedule_events->'events'
              WHEN jsonb_typeof(later.schedule_events) = 'string'
                THEN ((later.schedule_events #>> '{}')::jsonb)->'events'
              ELSE '[]'::jsonb
            END
          ) ev
          WHERE (ev->>'duration') ~ '^[0-9]+(\\.[0-9]+)?$'
            AND (ev->>'duration')::numeric > 0
        )
      ORDER BY later.created_at
      LIMIT 1
    ) AS finish_at
  FROM public.project_run_schedule_revisions first_rev
  WHERE first_rev.created_at = (
    SELECT min(earlier.created_at)
    FROM public.project_run_schedule_revisions earlier
    WHERE earlier.project_run_id = first_rev.project_run_id
  )
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(first_rev.schedule_events) = 'object'
            THEN first_rev.schedule_events->'events'
          WHEN jsonb_typeof(first_rev.schedule_events) = 'string'
            THEN ((first_rev.schedule_events #>> '{}')::jsonb)->'events'
          ELSE '[]'::jsonb
        END
      ) ev
      WHERE (ev->>'duration') ~ '^[0-9]+(\\.[0-9]+)?$'
        AND (ev->>'duration')::numeric > 0
    )
) repaired
WHERE r.id = repaired.project_run_id
  AND r.project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
  AND repaired.finish_at IS NOT NULL
  AND r.first_schedule_finish_at IS NOT NULL;

ALTER TABLE public.project_runs ENABLE TRIGGER project_runs_preserve_first_schedule_finish_at;



-- 12) Restore plan end dates overwritten when planning was confirmed.
UPDATE public.project_runs r
SET
  plan_end_date = latest.finish_at,
  updated_at = now()
FROM (
  SELECT DISTINCT ON (project_run_id)
    project_run_id,
    finish_at
  FROM public.project_run_schedule_revisions
  WHERE finish_at IS NOT NULL
  ORDER BY project_run_id, created_at DESC
) latest
WHERE r.id = latest.project_run_id
  AND r.project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
  AND r.status = 'in-progress'
  AND r.planning_completed_at IS NOT NULL
  AND r.plan_end_date = r.planning_completed_at
  AND latest.finish_at > r.planning_completed_at;
