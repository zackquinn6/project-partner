-- Tile homeowner content: optional self-leveler, one row per product, and plain wording.
-- Existing project runs keep their own snapshot. New runs get the corrected content.

-- ---------------------------------------------------------------------------
-- 1. Whether adopted work is optional belongs on the host phase, not in a list of ids
--    inside the rebuild function. project_phases row level security covers the column.
-- ---------------------------------------------------------------------------

ALTER TABLE public.project_phases
  ADD COLUMN linked_flow_type text
  CONSTRAINT project_phases_linked_flow_type_check
  CHECK (
    linked_flow_type IS NULL
    OR (linked_flow_type = 'if-necessary' AND source_phase_id IS NOT NULL)
  );

COMMENT ON COLUMN public.project_phases.linked_flow_type IS
  'Flow type this project gives every operation of a linked phase. NULL keeps the flow types of the source project.';

DO $$
DECLARE
  v_count integer;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.project_phases'::regclass) THEN
    RAISE EXCEPTION 'project_phases must have row level security enabled';
  END IF;

  UPDATE public.project_phases
  SET linked_flow_type = 'if-necessary', updated_at = now()
  WHERE project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    AND id IN (
      'de6cf44d-1993-4b5b-931a-efb003142457', -- Toilet Removal
      '130a7fb1-8b22-4277-9296-9d1a6abb484f', -- Dishwasher Removal
      'b692a79d-a310-4f6e-87b6-b41232d7d1a8', -- Baseboard Removal
      '373adcbf-0a8c-42e9-9bcb-a5c300000301', -- Subfloor Removal
      '373adcbf-0a8c-42e9-9bcb-a5c300000302', -- Subfloor Installation
      '373adcbf-0a8c-42e9-9bcb-a5c300000303', -- Subfloor Finishing
      '5cdca101-7b8b-470d-89a9-8da5e9702c01', -- Prepare Floor & Seal (self-leveler primer)
      '900c3bb5-92f6-4cf3-9d66-6ca8f9d3d6ae', -- Apply Self-Leveler
      '2de66a27-6bfb-4bc9-996a-dd2873a05768', -- Dishwasher Installation
      'be4e712b-77dd-49ab-ab7d-a94c03497eb4', -- Toilet Installation
      '2ee588fe-f77b-4a5e-85d4-1dfb3aad5200', -- Baseboard Installation: Stain-grade
      '592964d7-caa0-449b-956c-19e6e93e87a7', -- Baseboard Installation: Paint-grade
      '08367bf7-c835-4f34-bff7-afce04d55414', -- Sanding & Filling
      '12c7cd82-503c-4db0-a42c-0c48330f10d2', -- Staining & Finishing
      'e9fccd69-5e88-4dfa-9e20-dee783a5c448'  -- Wood Trim Interior Painting
    );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 15 THEN
    RAISE EXCEPTION 'Expected 15 optional tile phases, found %', v_count;
  END IF;

  UPDATE public.project_phases
  SET description = CASE id
        WHEN '5cdca101-7b8b-470d-89a9-8da5e9702c01'
          THEN 'Clean and prime the subfloor for self-leveler. Add this with Apply Self-Leveler.'
        ELSE 'Pour self-leveler when the subfloor has dips or humps that tile cannot bridge.'
      END,
      updated_at = now()
  WHERE id IN ('5cdca101-7b8b-470d-89a9-8da5e9702c01', '900c3bb5-92f6-4cf3-9d66-6ca8f9d3d6ae');
END;
$$;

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
  next_source_phase_id uuid;
  source_name text;
  source_unit text;
  walk_guard integer;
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
      linked_flow_type,
      position_rule,
      position_value,
      created_at
    FROM public.project_phases
    WHERE project_id = p_project_id
    ORDER BY
      CASE
        WHEN position_rule = 'nth' THEN
          CASE WHEN position_value IS NULL THEN 999 ELSE position_value END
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

    ops_phase_id := phase_record.id;
    IF phase_record.source_phase_id IS NOT NULL THEN
      ops_phase_id := phase_record.source_phase_id;
    END IF;
    walk_guard := 0;
    LOOP
      SELECT source_phase_id INTO next_source_phase_id
      FROM public.project_phases
      WHERE id = ops_phase_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Linked phase % points at missing source phase %', phase_record.id, ops_phase_id;
      END IF;
      EXIT WHEN next_source_phase_id IS NULL;
      ops_phase_id := next_source_phase_id;
      walk_guard := walk_guard + 1;
      IF walk_guard > 8 THEN
        RAISE EXCEPTION 'Linked phase % has a source cycle', phase_record.id;
      END IF;
    END LOOP;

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
          'flowType', CASE WHEN op_record.flow_type IS NULL THEN 'prime' ELSE op_record.flow_type END,
          'minQualityGoal', op_record.min_quality_goal,
          'steps', CASE WHEN steps_json IS NULL THEN '[]'::jsonb ELSE steps_json END,
          'isStandard', phase_record.is_standard
        )
      );
    END LOOP;

    -- A linked phase copies its source operations. The host project can still make that work
    -- optional without changing the source project.
    IF phase_record.linked_flow_type IS NOT NULL AND jsonb_array_length(operations_json) > 0 THEN
      SELECT jsonb_agg(
        jsonb_set(op.op, '{flowType}', to_jsonb(phase_record.linked_flow_type), true) ORDER BY op.ord
      )
      INTO operations_json
      FROM jsonb_array_elements(operations_json) WITH ORDINALITY AS op(op, ord);
    END IF;

    phases_json := phases_json || jsonb_build_array(
      jsonb_build_object(
        'id', phase_record.id,
        'name', phase_record.name,
        'description', phase_record.description,
        'operations', operations_json,
        'isStandard', phase_record.is_standard,
        'isLinked', CASE
          WHEN phase_record.is_linked IS NULL THEN phase_record.source_project_id IS NOT NULL
          ELSE phase_record.is_linked
        END,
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

  RETURN phases_json;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 2 to 4. Content
-- ---------------------------------------------------------------------------

-- Working text says what the joint is. The code stays only where it is cited as a reference.
CREATE FUNCTION pg_temp.plain_movement_joints(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
      replace(p_text, 'EJ171 requires', 'Tile industry guidance requires'),
      ',? per TCNA EJ171', '', 'g'),
      ' \(EJ171\)', '', 'g'),
      'EJ171-designated joint', 'designated movement joint', 'g'),
      '(^|"|[.] )EJ171 (movement )?joint', '\1Movement joint', 'g'),
      '(^|"|[.] )EJ171 soft', '\1Soft', 'g'),
      '(^|"|[.] )EJ171 perimeter', '\1Perimeter', 'g'),
      '(^|"|[.] )EJ171', '\1Movement joint', 'g'),
      '(?<!TCNA )EJ171 (movement|soft|perimeter)', '\1', 'g'),
      '(?<!TCNA )EJ171 joint', 'movement joint', 'g'),
      '(?<!TCNA )EJ171', 'movement joint', 'g');
$function$;

DO $$
DECLARE
  v_tile constant uuid := '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0';
  v_goggles constant uuid := '5c68c669-c5ef-4acd-8722-c1525831fcae';
  v_glasses_suffix constant text := '-glasses-safety-glasses-1pair';
  v_code constant text := '(?<!TCNA )EJ171|per TCNA EJ171';
  v_row record;
  v_goggles_item jsonb;
  v_projects uuid[];
  v_project uuid;
  v_count integer;
  v_before jsonb;
  v_after jsonb;
BEGIN
  -- 2. One row per product. These steps list several sizes of the same product as separate
  --    purchases. One size stays the item to buy and the others become its alternatives.
  FOR v_row IN
    SELECT * FROM (VALUES
    ('materials', 'd057c001-1a7e-4c1d-9f03-d057c0010301'::uuid, 'pp-match-flooring-only-caution-tape-100ft', ARRAY[
      'pp-match-flooring-only-caution-tape-3in-1000ft'
    ]),
    ('materials', 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010101'::uuid, 'pp-match-tile-flooring-degreasing-cleaner-32oz', ARRAY[
      'pp-match-tile-flooring-degreasing-cleaner-1gal'
    ]),
    ('materials', 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010102'::uuid, 'pp-match-tile-flooring-paint-roller-cover-9in-3-8nap', ARRAY[
      'pp-match-tile-flooring-paint-roller-cover-9in-1-4nap',
      'pp-match-tile-flooring-paint-roller-cover-9in-1-2nap',
      'pp-match-tile-flooring-paint-roller-cover-9in-3-4nap'
    ]),
    ('materials', '9d9ebf39-3844-4e5c-9b0f-52336a8df203'::uuid, 'd3b50e21-61fc-4a87-9a2f-7ae6ea4ef007-nitrile-gloves-medium-50', ARRAY[
      'd3b50e21-61fc-4a87-9a2f-7ae6ea4ef007-nitrile-gloves-large-50',
      'd3b50e21-61fc-4a87-9a2f-7ae6ea4ef007-nitrile-gloves-one-size-10'
    ]),
    ('materials', '9d9ebf39-3844-4e5c-9b0f-52336a8df204'::uuid, 'd3b50e21-61fc-4a87-9a2f-7ae6ea4ef007-nitrile-gloves-medium-50', ARRAY[
      'd3b50e21-61fc-4a87-9a2f-7ae6ea4ef007-nitrile-gloves-large-50',
      'd3b50e21-61fc-4a87-9a2f-7ae6ea4ef007-nitrile-gloves-one-size-10'
    ]),
    ('materials', '9d9ebf39-3844-4e5c-9b0f-52336a8df204'::uuid, '29a219d3-1ba4-4329-b3c7-514dd5462a7a-painters-tape-1in', ARRAY[
      '29a219d3-1ba4-4329-b3c7-514dd5462a7a-painters-tape-1-5in',
      '29a219d3-1ba4-4329-b3c7-514dd5462a7a-painters-tape-2in'
    ]),
    ('tools', '90428c0f-db43-4efe-9906-3e1469f9b7ba'::uuid, 'tl-b1-gloves-ppe-gloves-large', ARRAY[
      'tl-b1-gloves-ppe-gloves-small',
      'tl-b1-gloves-ppe-gloves-medium',
      'tl-b1-gloves-ppe-gloves-xl'
    ]),
    ('tools', '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid, 'tl-m1-tape-tape-measure-tape-measure-25-ft', ARRAY[
      'tl-m1-tape-tape-measure-tape-measure-100-ft'
    ]),
    ('tools', '1fa3c0bd-cf6f-4712-9bc8-121edebe676d'::uuid, 'tl-m3-tape-tape-measure-tape-measure-25-ft', ARRAY[
      'tl-m3-tape-tape-measure-tape-measure-100-ft'
    ]),
    ('tools', '90428c0f-db43-4efe-9906-3e1469f9b7ba'::uuid, 'tl-b1-tape-tape-measure-tape-measure-25-ft', ARRAY[
      'tl-b1-tape-tape-measure-tape-measure-100-ft'
    ]),
    ('tools', '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'::uuid, 'tl-i1-tape-tape-measure-tape-measure-25-ft', ARRAY[
      'tl-i1-tape-tape-measure-tape-measure-100-ft'
    ]),
    ('tools', '1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid, 'tl-i2-tape-tape-measure-tape-measure-25-ft', ARRAY[
      'tl-i2-tape-tape-measure-tape-measure-100-ft'
    ]),
    ('tools', '373adcbf-0a8c-42e9-9bcb-a5c100000005'::uuid, 'tl-cl-tape-tape-measure-tape-measure-25-ft', ARRAY[
      'tl-cl-tape-tape-measure-tape-measure-100-ft'
    ]),
    ('tools', '373adcbf-0a8c-42e9-9bcb-a5c100000001'::uuid, 'tl-qc-tape-tape-measure-tape-measure-25-ft', ARRAY[
      'tl-qc-tape-tape-measure-tape-measure-100-ft'
    ]),
    ('tools', '373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid, 'tl-ff-tape-tape-measure-tape-measure-25-ft', ARRAY[
      'tl-ff-tape-tape-measure-tape-measure-100-ft'
    ])
    ) AS t(kind, step_id, primary_id, alternate_ids)
  LOOP
    SELECT count(*) INTO v_count
    FROM public.operation_steps s
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE v_row.kind WHEN 'tools' THEN s.tools ELSE s.materials END
    ) AS m(item)
    WHERE s.id = v_row.step_id
      AND (m.item->>'id' = v_row.primary_id OR m.item->>'id' = ANY (v_row.alternate_ids));
    IF v_count <> 1 + cardinality(v_row.alternate_ids) THEN
      RAISE EXCEPTION 'Step % does not list the expected sizes of %', v_row.step_id, v_row.primary_id;
    END IF;

    EXECUTE format(
      'UPDATE public.operation_steps s
       SET %1$I = (
             SELECT jsonb_agg(
               CASE WHEN m.item->>''id'' = ANY ($2)
                 THEN m.item || jsonb_build_object(''parentId'', $1)
                 ELSE m.item
               END ORDER BY m.ord)
             FROM jsonb_array_elements(s.%1$I) WITH ORDINALITY AS m(item, ord)
           ),
           updated_at = now()
       WHERE s.id = $3', v_row.kind)
    USING v_row.primary_id, v_row.alternate_ids, v_row.step_id;
  END LOOP;

  -- Eye protection: the dust and self-leveler steps ask for goggles and accept glasses. The
  -- tile steps now ask the same way, so the list holds one item instead of two.
  SELECT jsonb_build_object(
           'name', t.name,
           'category', t.category,
           'quantity', 1,
           'alternates', '',
           'library_id', t.id,
           'description', t.description
         )
  INTO v_goggles_item
  FROM public.tools t
  WHERE t.id = v_goggles;
  IF v_goggles_item IS NULL THEN
    RAISE EXCEPTION 'Safety Goggles are missing from the tool library';
  END IF;

  UPDATE public.operation_steps s
  SET tools = (
        SELECT jsonb_agg(entry.item ORDER BY entry.ord, entry.part)
        FROM (
          SELECT
            m.ord,
            1 AS part,
            v_goggles_item || jsonb_build_object(
              'id', replace(m.item->>'id', v_glasses_suffix, '-glasses-safety-goggles')
            ) AS item
          FROM jsonb_array_elements(s.tools) WITH ORDINALITY AS m(item, ord)
          WHERE right(m.item->>'id', length(v_glasses_suffix)) = v_glasses_suffix
          UNION ALL
          SELECT
            m.ord,
            2,
            CASE
              WHEN right(m.item->>'id', length(v_glasses_suffix)) = v_glasses_suffix
                THEN m.item || jsonb_build_object(
                  'parentId', replace(m.item->>'id', v_glasses_suffix, '-glasses-safety-goggles')
                )
              ELSE m.item
            END
          FROM jsonb_array_elements(s.tools) WITH ORDINALITY AS m(item, ord)
        ) entry
      ),
      updated_at = now()
  WHERE s.id IN (
    '17c7f59c-5920-4dfd-89ee-4394d87bb6d0',
    '90428c0f-db43-4efe-9906-3e1469f9b7ba',
    '1adef138-8919-4d07-aeaa-ea957ce3504f',
    '373adcbf-0a8c-42e9-9bcb-a5c100000005',
    '2e6fb34e-4d8e-4e8d-b503-dd8a6589263f',
    '373adcbf-0a8c-42e9-9bcb-a5c100000004'
  )
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(s.tools) AS m(item)
    WHERE right(m.item->>'id', length(v_glasses_suffix)) = v_glasses_suffix
  );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 6 THEN
    RAISE EXCEPTION 'Expected safety glasses on 6 tile steps, found %', v_count;
  END IF;

  -- 3. Joist stiffness in terms a homeowner can measure. 3/8 in across 12 ft is inside L/360.
  UPDATE public.project_assumptions
  SET statement = 'Joists under the floor are stiff enough for tile (no more than about 3/8 in of bend across a 12 ft joist for ceramic or porcelain, and half that for natural stone), or they are repaired in the Subfloor Replacement phases.',
      excluded_statement = 'Joists under the floor are stiff enough for tile (no more than about 3/8 in of bend across a 12 ft joist for ceramic or porcelain, and half that for natural stone). If they are not, stop and reassess before continuing.',
      updated_at = now()
  WHERE id = '373adcbf-0a8c-42e9-9bcb-a5c600000003'
    AND statement LIKE '%L/360%';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Joist condition was not found';
  END IF;

  UPDATE public.operation_steps
  SET process_variables = replace(
        process_variables::text,
        'L/360 for ceramic and porcelain, L/720 for natural stone',
        'No more than about 3/8 in of bend across a 12 ft joist for ceramic and porcelain (L/360), and half that for natural stone (L/720)'
      )::jsonb,
      updated_at = now()
  WHERE id = '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'
    AND process_variables::text LIKE '%L/360 for ceramic and porcelain, L/720 for natural stone%';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Joist stiffness target was not found on the substrate check';
  END IF;

  -- 4. Movement joints without the code.
  UPDATE public.phase_operations SET operation_description = pg_temp.plain_movement_joints(operation_description)
  WHERE operation_description ~ v_code;
  UPDATE public.operation_steps SET description = pg_temp.plain_movement_joints(description), updated_at = now()
  WHERE description ~ v_code;
  UPDATE public.operation_steps SET outputs = pg_temp.plain_movement_joints(outputs::text)::jsonb, updated_at = now()
  WHERE outputs::text ~ v_code;
  UPDATE public.operation_steps SET process_variables = pg_temp.plain_movement_joints(process_variables::text)::jsonb, updated_at = now()
  WHERE process_variables::text ~ v_code;
  UPDATE public.step_instructions SET content = pg_temp.plain_movement_joints(content::text)::jsonb
  WHERE content::text ~ v_code;
  UPDATE public.project_risks SET risk_title = pg_temp.plain_movement_joints(risk_title)
  WHERE risk_title ~ v_code;
  UPDATE public.project_risks SET risk_description = pg_temp.plain_movement_joints(risk_description)
  WHERE risk_description ~ v_code;
  UPDATE public.project_risks SET recommendation = pg_temp.plain_movement_joints(recommendation)
  WHERE recommendation ~ v_code;
  UPDATE public.project_risks SET mitigation_strategy = pg_temp.plain_movement_joints(mitigation_strategy)
  WHERE mitigation_strategy ~ v_code;
  UPDATE public.project_risks SET mitigation_actions = pg_temp.plain_movement_joints(mitigation_actions::text)::jsonb
  WHERE mitigation_actions::text ~ v_code;
  UPDATE public.pfmea_failure_modes SET failure_mode = pg_temp.plain_movement_joints(failure_mode)
  WHERE failure_mode ~ v_code;
  UPDATE public.pfmea_requirements SET requirement_text = pg_temp.plain_movement_joints(requirement_text)
  WHERE requirement_text ~ v_code;
  UPDATE public.pfmea_potential_causes SET cause_description = pg_temp.plain_movement_joints(cause_description)
  WHERE cause_description ~ v_code;
  UPDATE public.pfmea_controls SET control_description = pg_temp.plain_movement_joints(control_description)
  WHERE control_description ~ v_code;

  IF EXISTS (
    SELECT 1 FROM public.phase_operations WHERE operation_description::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.operation_steps WHERE description::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.operation_steps WHERE outputs::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.operation_steps WHERE process_variables::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.step_instructions WHERE content::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.project_risks WHERE risk_title::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.project_risks WHERE risk_description::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.project_risks WHERE recommendation::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.project_risks WHERE mitigation_strategy::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.project_risks WHERE mitigation_actions::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.pfmea_failure_modes WHERE failure_mode::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.pfmea_requirements WHERE requirement_text::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.pfmea_potential_causes WHERE cause_description::text ~ v_code
    UNION ALL
    SELECT 1 FROM public.pfmea_controls WHERE control_description::text ~ v_code
  ) THEN
    RAISE EXCEPTION 'Some working text still uses the movement joint code';
  END IF;

  -- 5. Publish to every project that owns or adopts the changed steps, and prove that no
  --    phase or step was dropped.
  WITH RECURSIVE touched AS (
    SELECT ph.project_id
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases ph ON ph.id = o.phase_id
    WHERE s.updated_at = now()
       OR o.id IN (
         'b45eb00d-1a7e-4c1d-9f02-b45e00000004',
         '9d9ebf39-3844-4e5c-9b0f-52336a8df103',
         '9d9ebf39-3844-4e5c-9b0f-52336a8df104'
       )
    UNION
    SELECT adopter.project_id
    FROM touched
    JOIN public.project_phases adopter ON adopter.source_project_id = touched.project_id
  )
  SELECT array_agg(project_id) INTO v_projects FROM touched;

  IF v_projects IS NULL OR NOT (v_tile = ANY (v_projects)) THEN
    RAISE EXCEPTION 'The tile project was not selected for publishing';
  END IF;

  FOREACH v_project IN ARRAY v_projects LOOP
    SELECT jsonb_build_array(count(DISTINCT x.phase->>'id'), count(st.step))
    INTO v_before
    FROM public.projects p
    CROSS JOIN LATERAL jsonb_array_elements(p.phases) AS x(phase)
    LEFT JOIN LATERAL jsonb_array_elements(x.phase->'operations') AS o(op) ON true
    LEFT JOIN LATERAL jsonb_array_elements(o.op->'steps') AS st(step) ON true
    WHERE p.id = v_project;

    UPDATE public.projects
    SET phases = public.rebuild_phases_json_from_project_phases_internal(id),
        updated_at = now()
    WHERE id = v_project;

    SELECT jsonb_build_array(count(DISTINCT x.phase->>'id'), count(st.step))
    INTO v_after
    FROM public.projects p
    CROSS JOIN LATERAL jsonb_array_elements(p.phases) AS x(phase)
    LEFT JOIN LATERAL jsonb_array_elements(x.phase->'operations') AS o(op) ON true
    LEFT JOIN LATERAL jsonb_array_elements(o.op->'steps') AS st(step) ON true
    WHERE p.id = v_project;

    IF v_before IS DISTINCT FROM v_after THEN
      RAISE EXCEPTION 'Project % changed shape: % to %', v_project, v_before, v_after;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_count
  FROM public.projects p
  CROSS JOIN LATERAL jsonb_array_elements(p.phases) AS x(phase)
  JOIN public.project_phases ph ON ph.id = (x.phase->>'id')::uuid
  CROSS JOIN LATERAL jsonb_array_elements(x.phase->'operations') AS o(op)
  WHERE p.id = v_tile
    AND ph.linked_flow_type IS NOT NULL
    AND o.op->>'flowType' IS DISTINCT FROM ph.linked_flow_type;
  IF v_count <> 0 THEN
    RAISE EXCEPTION '% optional tile operations are not published as optional', v_count;
  END IF;
END;
$$;

DROP FUNCTION pg_temp.plain_movement_joints(text);
