-- Homeowner planning follow-up bundle.
-- Runs after 20261228024000_pp_match_shared_phase_products.sql.
-- Does not rewrite preserved run bb729271-5b92-4635-8537-64c4de8ee4e8 phases or baseline.

-- >>> 01-risk-references.sql
-- Section 1: repair risk references and preserve them during product changes.
-- The combined migration must run after 20261228024000_pp_match_shared_phase_products.sql.
-- Earlier product-matching migrations rewrite item IDs and do not update risk references.

CREATE OR REPLACE FUNCTION public.step_risk_item_exists(
  p_step public.operation_steps,
  p_kind public.risk_item_kind,
  p_item_id text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_items jsonb;
BEGIN
  IF p_kind IS NULL THEN
    RETURN p_item_id IS NULL;
  END IF;
  IF p_kind = 'step' THEN
    RETURN p_item_id IS NULL;
  END IF;
  IF p_item_id IS NULL THEN
    RETURN false;
  END IF;

  CASE p_kind
    WHEN 'output' THEN v_items := p_step.outputs;
    WHEN 'process_variable' THEN v_items := p_step.process_variables;
    WHEN 'material' THEN v_items := p_step.materials;
    WHEN 'tool' THEN v_items := p_step.tools;
    WHEN 'instruction' THEN
      SELECT jsonb_agg(x.value) INTO v_items
      FROM public.step_instructions si
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(si.content) = 'array' THEN si.content ELSE '[]'::jsonb END
      ) x
      WHERE si.step_id = p_step.id;
  END CASE;

  IF v_items IS NULL OR jsonb_typeof(v_items) <> 'array' THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_items) e
    WHERE jsonb_typeof(e.value) = 'object'
      AND jsonb_typeof(e.value->'id') = 'string'
      AND btrim(e.value->>'id') = p_item_id
      AND (
        (jsonb_typeof(e.value->'name') = 'string' AND btrim(e.value->>'name') <> '')
        OR (jsonb_typeof(e.value->'title') = 'string' AND btrim(e.value->>'title') <> '')
        OR (jsonb_typeof(e.value->'item') = 'string' AND btrim(e.value->>'item') <> '')
      )
  );
END;
$$;

-- Data repair. Only template data and template caches are changed.
DO $$
DECLARE
  v_map record;
  v_step public.operation_steps;
  v_glove record;
  v_entry jsonb;
  v_count integer;
  v_project record;
  v_phases jsonb;
BEGIN
  FOR v_map IN
    SELECT * FROM (VALUES
      ('373adcbf-0a8c-42e9-9bcb-a4b400000007'::uuid, '1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid, 'tool'::public.risk_item_kind, 'tl-i2-saw', 'tl-i2-saw-tile-saw-10in'),
      ('373adcbf-0a8c-42e9-9bcb-a4b400000015'::uuid, '1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid, 'tool'::public.risk_item_kind, 'tl-i2-saw', 'tl-i2-saw-tile-saw-10in'),
      ('373adcbf-0a8c-42e9-9bcb-a4b400000012'::uuid, '876a00bb-c501-473d-8d47-e88c57fe3b71'::uuid, 'material'::public.risk_item_kind, 'mt-i4-tile', 'mt-i4-tile-floor-tile')
    ) AS m(risk_id, step_id, kind, old_id, new_id)
  LOOP
    SELECT * INTO v_step FROM public.operation_steps WHERE id = v_map.step_id FOR UPDATE;
    IF NOT FOUND OR NOT public.step_risk_item_exists(v_step, v_map.kind, v_map.new_id) THEN
      RAISE EXCEPTION 'Replacement item % is missing from step %', v_map.new_id, v_map.step_id;
    END IF;

    UPDATE public.project_risks
    SET implicated_item_id = v_map.new_id, updated_at = now()
    WHERE id = v_map.risk_id
      AND project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
      AND operation_step_id = v_map.step_id
      AND implicated_item_kind = v_map.kind
      AND implicated_item_id = v_map.old_id;

    IF NOT EXISTS (
      SELECT 1 FROM public.project_risks
      WHERE id = v_map.risk_id
        AND operation_step_id = v_map.step_id
        AND implicated_item_kind = v_map.kind
        AND implicated_item_id = v_map.new_id
    ) THEN
      RAISE EXCEPTION 'Risk % does not have the expected reference %', v_map.risk_id, v_map.new_id;
    END IF;
  END LOOP;

  SELECT * INTO v_step
  FROM public.operation_steps
  WHERE id = '52a7055b-0031-4056-9d1c-ac137deb184a'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Grout packing step is missing';
  END IF;

  -- Nitrile gloves are stored as materials in the shared library.
  SELECT v.id, v.name, v.public_key, m.category
    INTO v_glove
  FROM public.materials_variants v
  JOIN public.materials m ON m.id = v.material_id
  WHERE v.public_key = 'nitrile-gloves-medium-50';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shared library item nitrile-gloves-medium-50 is missing';
  END IF;
  IF v_glove.category IS NULL THEN
    RAISE EXCEPTION 'Shared library item % has no category', v_glove.public_key;
  END IF;

  -- Every project using this shared step must already allow the selected product.
  FOR v_project IN
    SELECT DISTINCT p.id, p.name, root.public_key
    FROM public.phase_operations op
    JOIN public.project_phases ph ON ph.id = op.phase_id OR ph.source_phase_id = op.phase_id
    JOIN public.projects p ON p.id = ph.project_id
    JOIN public.projects root ON root.id = CASE WHEN p.parent_project_id IS NULL THEN p.id ELSE p.parent_project_id END
    WHERE op.id = v_step.operation_id
  LOOP
    IF v_project.public_key IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.project_family_tools f
      WHERE f.family_key = v_project.public_key
        AND f.term_key = v_glove.public_key
    ) THEN
      RAISE EXCEPTION 'Product % is not in the product list for project %', v_glove.public_key, v_project.name;
    END IF;
  END LOOP;

  IF v_step.materials IS NULL OR jsonb_typeof(v_step.materials) <> 'array' THEN
    RAISE EXCEPTION 'Grout packing step has no material array';
  END IF;

  v_entry := jsonb_build_object(
    'id', 'tl-g2-gloves',
    'name', v_glove.name,
    'library_id', v_glove.id::text,
    'description', '',
    'category', v_glove.category,
    'alternates', '',
    'quantity', 1
  );

  SELECT count(*) INTO v_count
  FROM jsonb_array_elements(
    v_step.materials || CASE WHEN jsonb_typeof(v_step.tools) = 'array' THEN v_step.tools ELSE '[]'::jsonb END
  ) e
  WHERE e.value->>'id' = 'tl-g2-gloves';

  IF v_count = 0 THEN
    UPDATE public.operation_steps
    SET materials = materials || jsonb_build_array(v_entry), updated_at = now()
    WHERE id = v_step.id;
  ELSIF v_count <> 1 OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_step.materials) e
    WHERE e.value->>'id' = 'tl-g2-gloves'
      AND e.value->>'library_id' = v_glove.id::text
  ) THEN
    RAISE EXCEPTION 'Item tl-g2-gloves already exists with different content';
  END IF;

  UPDATE public.project_risks
  SET implicated_item_kind = 'material', implicated_item_id = 'tl-g2-gloves', updated_at = now()
  WHERE id = '373adcbf-0a8c-42e9-9bcb-a4b400000008'
    AND project_id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    AND operation_step_id = v_step.id
    AND implicated_item_kind = 'tool'
    AND implicated_item_id = 'tl-g2-gloves';

  SELECT * INTO v_step FROM public.operation_steps WHERE id = v_step.id;
  IF NOT EXISTS (
    SELECT 1 FROM public.project_risks r
    WHERE r.id = '373adcbf-0a8c-42e9-9bcb-a4b400000008'
      AND r.operation_step_id = v_step.id
      AND r.implicated_item_kind = 'material'
      AND r.implicated_item_id = 'tl-g2-gloves'
  ) OR NOT public.step_risk_item_exists(v_step, 'material', 'tl-g2-gloves') THEN
    RAISE EXCEPTION 'Grout risk could not be linked to the restored gloves';
  END IF;

  -- Patch only the affected cached step, preserving other cached workflow content.
  FOR v_project IN
    SELECT p.id, p.phases
    FROM public.projects p
    WHERE jsonb_typeof(p.phases) = 'array'
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p.phases) ph
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(ph.value->'operations') = 'array' THEN ph.value->'operations' ELSE '[]'::jsonb END
        ) op
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(op.value->'steps') = 'array' THEN op.value->'steps' ELSE '[]'::jsonb END
        ) st
        WHERE st.value->>'id' = v_step.id::text
      )
    FOR UPDATE
  LOOP
    SELECT jsonb_agg(
      CASE WHEN jsonb_typeof(ph.value->'operations') = 'array' THEN
        jsonb_set(ph.value, '{operations}', COALESCE((
          SELECT jsonb_agg(
            CASE WHEN jsonb_typeof(op.value->'steps') = 'array' THEN
              jsonb_set(op.value, '{steps}', COALESCE((
                SELECT jsonb_agg(
                  CASE WHEN st.value->>'id' = v_step.id::text THEN
                    jsonb_set(st.value, '{materials}', v_step.materials)
                  ELSE st.value END
                  ORDER BY st.n)
                FROM jsonb_array_elements(op.value->'steps') WITH ORDINALITY st(value, n)
              ), '[]'::jsonb))
            ELSE op.value END
            ORDER BY op.n)
          FROM jsonb_array_elements(ph.value->'operations') WITH ORDINALITY op(value, n)
        ), '[]'::jsonb))
      ELSE ph.value END
      ORDER BY ph.n)
    INTO v_phases
    FROM jsonb_array_elements(v_project.phases) WITH ORDINALITY ph(value, n);

    UPDATE public.projects SET phases = v_phases WHERE id = v_project.id;
  END LOOP;
END;
$$;

-- Validate every published template, including risks inherited by its runtime.
CREATE OR REPLACE FUNCTION public.broken_risk_references(p_project_id uuid)
RETURNS TABLE (
  source text,
  risk_id uuid,
  project_id uuid,
  operation_step_id uuid,
  step_title text,
  item_kind public.risk_item_kind,
  item_id text,
  risk_title text
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH refs AS (
    SELECT 'project_risks'::text AS source, r.id AS risk_id, r.project_id,
           r.operation_step_id, r.implicated_item_kind AS item_kind,
           r.implicated_item_id AS item_id, r.risk_title
    FROM public.project_risks r
    WHERE p_project_id IS NULL OR r.project_id IN (
      SELECT p.id FROM public.projects p WHERE p.id = p_project_id
      UNION
      SELECT p.parent_project_id FROM public.projects p
      WHERE p.id = p_project_id AND p.parent_project_id IS NOT NULL
      UNION
      SELECT p.id FROM public.projects p WHERE p.is_standard = true
    )
    UNION ALL
    SELECT 'pfmea_potential_causes'::text, c.id, f.project_id,
           f.operation_step_id, c.implicated_item_kind,
           c.implicated_item_id, c.cause_description
    FROM public.pfmea_potential_causes c
    JOIN public.pfmea_failure_modes f ON f.id = c.failure_mode_id
    WHERE p_project_id IS NULL OR f.project_id = p_project_id
  )
  SELECT refs.source, refs.risk_id, refs.project_id, refs.operation_step_id,
         s.step_title, refs.item_kind, refs.item_id, refs.risk_title
  FROM refs
  LEFT JOIN public.operation_steps s ON s.id = refs.operation_step_id
  WHERE refs.item_kind IS NOT NULL
    AND refs.item_kind <> 'step'
    AND (s.id IS NULL OR NOT public.step_risk_item_exists(s, refs.item_kind, refs.item_id));
$$;

DO $$
DECLARE
  v_errors text;
BEGIN
  SELECT string_agg(
    format('%s %s: project %s, step %s, %s %s',
      b.source, b.risk_id, p.name, b.step_title, b.item_kind, b.item_id),
    E'\n'
  )
  INTO v_errors
  FROM public.broken_risk_references(NULL) b
  JOIN public.projects p ON p.id = b.project_id
  WHERE p.publish_status = 'published';

  IF v_errors IS NOT NULL THEN
    RAISE EXCEPTION E'Published templates have broken risk references:\n%', v_errors;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.broken_risk_references(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.broken_risk_references(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.remap_risk_item_reference(
  p_step_id uuid,
  p_kind public.risk_item_kind,
  p_old_id text,
  p_new_id text
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF p_old_id IS NULL OR p_new_id IS NULL OR btrim(p_old_id) = '' OR btrim(p_new_id) = '' THEN
    RAISE EXCEPTION 'Risk item remapping needs both the previous id and the replacement id';
  END IF;

  UPDATE public.project_risks
  SET implicated_item_id = p_new_id, updated_at = now()
  WHERE operation_step_id = p_step_id
    AND implicated_item_kind = p_kind
    AND implicated_item_id = p_old_id;

  UPDATE public.pfmea_potential_causes c
  SET implicated_item_id = p_new_id
  FROM public.pfmea_failure_modes f
  WHERE c.failure_mode_id = f.id
    AND f.operation_step_id = p_step_id
    AND c.implicated_item_kind = p_kind
    AND c.implicated_item_id = p_old_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_step_risk_references()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_step public.operation_steps;
  v_errors text;
BEGIN
  SELECT * INTO v_step FROM public.operation_steps WHERE id = NEW.id;
  SELECT string_agg(format('%s %s', b.item_kind, b.item_id), ', ')
    INTO v_errors
  FROM public.broken_risk_references(NULL) b
  WHERE b.operation_step_id = NEW.id;

  IF v_errors IS NOT NULL THEN
    RAISE EXCEPTION 'Step % still has broken risk references: %', NEW.id, v_errors;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS operation_steps_risk_refs ON public.operation_steps;
CREATE CONSTRAINT TRIGGER operation_steps_risk_refs
AFTER UPDATE OF tools, materials, outputs, process_variables ON public.operation_steps
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.assert_step_risk_references();



-- >>> 02-shopping-budget.sql
-- Sections 2 and 3: shopping measurements, nullable budget prices, shopping source lines.
-- Does not invent prices, caulk coverage, or perimeter measurements.
-- Does not rewrite the preserved run baseline or completed steps.

ALTER TABLE public.materials
  ADD COLUMN IF NOT EXISTS coverage_per_unit numeric,
  ADD COLUMN IF NOT EXISTS coverage_unit text,
  ADD COLUMN IF NOT EXISTS waste_factor numeric,
  ADD COLUMN IF NOT EXISTS pack_size numeric;

ALTER TABLE public.materials_variants
  ADD COLUMN IF NOT EXISTS coverage_per_unit numeric,
  ADD COLUMN IF NOT EXISTS coverage_unit text,
  ADD COLUMN IF NOT EXISTS waste_factor numeric,
  ADD COLUMN IF NOT EXISTS pack_size numeric;

ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials_variants ENABLE ROW LEVEL SECURITY;

COMMENT ON COLUMN public.materials.coverage_per_unit IS
  'Scope units covered by one sales unit. Null when the item does not scale.';
COMMENT ON COLUMN public.materials.coverage_unit IS
  'sizing_by_unit key that coverage_per_unit applies to.';
COMMENT ON COLUMN public.materials.waste_factor IS
  'Waste fraction 0-1. Null when the item has no stored waste allowance.';
COMMENT ON COLUMN public.materials.pack_size IS
  'Sales units per package. Null when the sales unit is the purchase unit.';

-- Restore authored coverage only where every current use of the product shares one
-- preserved-run value. Thinset, grout, and clips keep step-level values because
-- those products now cover more than one authored rate. Caulk has no stored coverage.
UPDATE public.materials
SET coverage_per_unit = 1,
    waste_factor = 0.1,
    coverage_unit = 'per square feet',
    updated_at = now()
WHERE id = '5212776d-6cee-4f79-8ee5-09f545188d06'
  AND coverage_per_unit IS NULL;

UPDATE public.materials
SET coverage_per_unit = 1,
    waste_factor = 0.1,
    pack_size = 150,
    coverage_unit = 'per square feet',
    updated_at = now()
WHERE id = 'ecc409ba-6240-4a17-bdef-7f67afbb6d95'
  AND coverage_per_unit IS NULL;

ALTER TABLE public.project_run_budget_lines
  ALTER COLUMN selected_unit_cost DROP NOT NULL,
  ALTER COLUMN selected_unit_cost DROP DEFAULT,
  ALTER COLUMN calculated_amount DROP NOT NULL,
  ALTER COLUMN calculated_amount DROP DEFAULT,
  ALTER COLUMN unit_cost_min DROP NOT NULL,
  ALTER COLUMN unit_cost_min DROP DEFAULT,
  ALTER COLUMN unit_cost_max DROP NOT NULL,
  ALTER COLUMN unit_cost_max DROP DEFAULT,
  ALTER COLUMN unit_cost_economy DROP NOT NULL,
  ALTER COLUMN unit_cost_economy DROP DEFAULT,
  ALTER COLUMN unit_cost_mid DROP NOT NULL,
  ALTER COLUMN unit_cost_mid DROP DEFAULT,
  ALTER COLUMN unit_cost_premium DROP NOT NULL,
  ALTER COLUMN unit_cost_premium DROP DEFAULT,
  ALTER COLUMN selected_quality_tier DROP NOT NULL;

ALTER TABLE public.project_run_budget_lines
  ADD COLUMN IF NOT EXISTS shopping_item_key text,
  ADD COLUMN IF NOT EXISTS catalog_unit_cost numeric;

ALTER TABLE public.project_run_budget_lines
  DROP CONSTRAINT IF EXISTS project_run_budget_lines_source_check;

ALTER TABLE public.project_run_budget_lines
  ADD CONSTRAINT project_run_budget_lines_source_check
  CHECK (source_kind = ANY (ARRAY['template'::text, 'user'::text, 'risk_contingency'::text, 'profile_contingency'::text, 'shopping'::text]));

CREATE UNIQUE INDEX IF NOT EXISTS project_run_budget_lines_shopping_item_key_uidx
  ON public.project_run_budget_lines (project_run_id, shopping_item_key)
  WHERE shopping_item_key IS NOT NULL;

ALTER TABLE public.project_run_budget_lines ENABLE ROW LEVEL SECURITY;

COMMENT ON COLUMN public.project_run_budget_lines.shopping_item_key IS
  'Stable shopping rollup row id for source_kind = shopping.';
COMMENT ON COLUMN public.project_run_budget_lines.catalog_unit_cost IS
  'Original catalog unit price, kept separate from the homeowner-edited selected_unit_cost.';


-- >>> 04-scope.sql
-- Section 4: assumption wording when the related repair work is excluded from the run.

ALTER TABLE public.project_assumptions
  ADD COLUMN IF NOT EXISTS excluded_statement text;

ALTER TABLE public.project_run_assumptions
  ADD COLUMN IF NOT EXISTS excluded_statement text;

UPDATE public.project_assumptions
SET excluded_statement = 'Subfloor flatness is inside the limit for your tile size. If it is not, stop and reassess before continuing.',
    updated_at = now()
WHERE id = '373adcbf-0a8c-42e9-9bcb-a5c600000001'
  AND statement = 'Subfloor flatness is inside the limit for your tile size, or out-of-flat areas are leveled in the Self-Leveler phases before underlayment.';

UPDATE public.project_assumptions
SET excluded_statement = 'The subfloor is firm and dry. If you find soft or wet sections, stop and reassess before continuing.',
    updated_at = now()
WHERE id = '373adcbf-0a8c-42e9-9bcb-a5c600000002'
  AND statement = 'The subfloor is firm and dry, or soft and wet sections are replaced in the Subfloor Replacement phases before underlayment.';

UPDATE public.project_assumptions
SET excluded_statement = 'Joists under the floor are stiff enough for tile (about L/360 for ceramic and porcelain, L/720 for natural stone). If they are not, stop and reassess before continuing.',
    updated_at = now()
WHERE id = '373adcbf-0a8c-42e9-9bcb-a5c600000003'
  AND statement = 'Joists under the floor are stiff enough for tile (about L/360 for ceramic and porcelain, L/720 for natural stone), or they are repaired in the Subfloor Replacement phases.';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.project_assumptions
    WHERE id IN (
      '373adcbf-0a8c-42e9-9bcb-a5c600000001',
      '373adcbf-0a8c-42e9-9bcb-a5c600000002',
      '373adcbf-0a8c-42e9-9bcb-a5c600000003'
    )
      AND (excluded_statement IS NULL OR btrim(excluded_statement) = '')
  ) THEN
    RAISE EXCEPTION 'Tile repair assumptions are missing excluded-work wording';
  END IF;
END;
$$;

UPDATE public.project_run_assumptions run_assumption
SET excluded_statement = template.excluded_statement
FROM public.project_assumptions template
WHERE run_assumption.source_assumption_id = template.id
  AND template.excluded_statement IS NOT NULL
  AND run_assumption.excluded_statement IS NULL;

CREATE OR REPLACE FUNCTION public.copy_project_assumptions_to_run(p_run_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_owner uuid; v_project_id uuid; v_phases jsonb; v_foundation_id uuid; v_root_id uuid;
  v_source_ids uuid[]; v_inserted integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT pr.user_id, pr.project_id, pr.phases INTO v_owner, v_project_id, v_phases
  FROM public.project_runs pr WHERE pr.id = p_run_id;
  IF v_owner IS NULL THEN RAISE EXCEPTION 'Project run % not found', p_run_id; END IF;
  IF v_owner IS DISTINCT FROM auth.uid() AND NOT coalesce(public.is_caller_admin(), false) THEN
    RAISE EXCEPTION 'Not authorized for project run %', p_run_id;
  END IF;
  IF v_project_id IS NULL THEN RAISE EXCEPTION 'Project run % has no template project', p_run_id; END IF;
  v_foundation_id := public.standard_foundation_project_id();
  v_root_id := public.project_template_root_id(v_project_id);
  SELECT ARRAY(
    SELECT DISTINCT x.source_id FROM (
      SELECT v_foundation_id AS source_id
      UNION ALL SELECT v_root_id
      UNION ALL SELECT (phase.value->>'sourceProjectId')::uuid
      FROM jsonb_array_elements(public.project_run_phases_array(v_phases)) AS phase(value)
      WHERE phase.value->>'sourceProjectId' ~ '^[0-9a-fA-F-]{36}$'
    ) x) INTO v_source_ids;
  DELETE FROM public.project_run_assumptions WHERE project_run_id = p_run_id;
  INSERT INTO public.project_run_assumptions (
    project_run_id, source_assumption_id, source_project_id, source_level,
    statement, excluded_statement, category, protected_goals, handling,
    check_operation_step_id, check_output_id, branch_operation_id, display_order)
  SELECT p_run_id, pa.id, pa.project_id,
    CASE WHEN pa.project_id = v_foundation_id THEN 'foundation' ELSE 'template' END,
    pa.statement, pa.excluded_statement, pa.category, pa.protected_goals, pa.handling,
    pa.check_operation_step_id, pa.check_output_id, pa.branch_operation_id, pa.display_order
  FROM public.project_assumptions pa WHERE pa.project_id = ANY (v_source_ids);
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$function$;


-- >>> 05b-linked-rebuild.sql
-- Follow linked phases to the phase that owns the operations.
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

    -- Linked adopted phases copy source operations, which stay prime on the
    -- source catalog. Tile host optional work is if-necessary on the host only.
    IF phase_record.id = ANY (ARRAY[
      'de6cf44d-1993-4b5b-931a-efb003142457'::uuid,
      '130a7fb1-8b22-4277-9296-9d1a6abb484f'::uuid,
      'b692a79d-a310-4f6e-87b6-b41232d7d1a8'::uuid,
      '373adcbf-0a8c-42e9-9bcb-a5c300000301'::uuid,
      '373adcbf-0a8c-42e9-9bcb-a5c300000302'::uuid,
      '373adcbf-0a8c-42e9-9bcb-a5c300000303'::uuid,
      '2de66a27-6bfb-4bc9-996a-dd2873a05768'::uuid,
      'be4e712b-77dd-49ab-ab7d-a94c03497eb4'::uuid,
      '2ee588fe-f77b-4a5e-85d4-1dfb3aad5200'::uuid,
      '592964d7-caa0-449b-956c-19e6e93e87a7'::uuid,
      '08367bf7-c835-4f34-bff7-afce04d55414'::uuid,
      '12c7cd82-503c-4db0-a42c-0c48330f10d2'::uuid,
      'e9fccd69-5e88-4dfa-9e20-dee783a5c448'::uuid
    ]) THEN
      SELECT coalesce(
        jsonb_agg(jsonb_set(op.op, '{flowType}', '"if-necessary"'::jsonb, true) ORDER BY op.ord),
        '[]'::jsonb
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


-- >>> 05-workflow-content.sql
-- Section 5: complete and reorder workflow content.
-- Apply after 20261228024000_pp_match_shared_phase_products.sql.
-- Re-runnable. ASCII only. Does not update existing project runs.
-- New library rows are catalog inserts on existing RLS-protected tables.

-- Bootstrap missing shared library products. Never set public_key.
INSERT INTO public.tools (name, description, category)
SELECT 'HEPA Vacuum', 'Vacuum with a HEPA filter that captures fine demolition, cutting, and cleanup dust.', 'Power Tool'
WHERE NOT EXISTS (
  SELECT 1 FROM public.tools t WHERE public.vocab_name_key(t.name) = public.vocab_name_key('HEPA Vacuum')
);
INSERT INTO public.tools (name, description, category)
SELECT 'Vacuum Hose Adapter', 'Adapter that connects a vacuum hose to a tool dust port or shroud.', 'Other'
WHERE NOT EXISTS (
  SELECT 1 FROM public.tools t WHERE public.vocab_name_key(t.name) = public.vocab_name_key('Vacuum Hose Adapter')
);
INSERT INTO public.tools (name, description, category)
SELECT 'Cold Chisel', 'Hardened steel chisel for cutting and chipping mortar, thinset, and masonry.', 'Hand Tool'
WHERE NOT EXISTS (
  SELECT 1 FROM public.tools t WHERE public.vocab_name_key(t.name) = public.vocab_name_key('Cold Chisel')
);
INSERT INTO public.tools (name, description, category)
SELECT 'Spike Roller', 'Spiked roller that releases trapped air from freshly poured self-leveling underlayment.', 'Hand Tool'
WHERE NOT EXISTS (
  SELECT 1 FROM public.tools t WHERE public.vocab_name_key(t.name) = public.vocab_name_key('Spike Roller')
);
INSERT INTO public.materials (name, description, category, unit, unit_size)
SELECT 'Dust Barrier Zipper', 'Adhesive zipper that creates a resealable entry in plastic containment sheeting.', 'Consumables', 'each', '1 zipper'
WHERE NOT EXISTS (
  SELECT 1 FROM public.materials m WHERE public.vocab_name_key(m.name) = public.vocab_name_key('Dust Barrier Zipper')
);
INSERT INTO public.materials (name, description, category, unit, unit_size)
SELECT 'Floor Protection Paper', 'Protective paper covering for finished floors along a work route.', 'Consumables', 'roll', '1 roll'
WHERE NOT EXISTS (
  SELECT 1 FROM public.materials m WHERE public.vocab_name_key(m.name) = public.vocab_name_key('Floor Protection Paper')
);
INSERT INTO public.materials (name, description, category, unit, unit_size)
SELECT 'Hardboard', 'Rigid sheet used as impact protection over thresholds and adjoining floors.', 'Components', 'sheet', '4 ft x 8 ft sheet'
WHERE NOT EXISTS (
  SELECT 1 FROM public.materials m WHERE public.vocab_name_key(m.name) = public.vocab_name_key('Hardboard')
);
INSERT INTO public.materials (name, description, category, unit, unit_size)
SELECT 'Vacuum Collection Bag', 'Replacement collection bag sized for the vacuum in use.', 'Consumables', 'each', '1 bag'
WHERE NOT EXISTS (
  SELECT 1 FROM public.materials m WHERE public.vocab_name_key(m.name) = public.vocab_name_key('Vacuum Collection Bag')
);
INSERT INTO public.materials (name, description, category, unit, unit_size)
SELECT 'HEPA Vacuum Filter', 'Replacement HEPA filter for a HEPA vacuum.', 'Consumables', 'each', '1 filter'
WHERE NOT EXISTS (
  SELECT 1 FROM public.materials m WHERE public.vocab_name_key(m.name) = public.vocab_name_key('HEPA Vacuum Filter')
);
INSERT INTO public.materials (name, description, category, unit, unit_size)
SELECT 'Self-Leveler Primer', 'Primer specified by the self-leveling underlayment manufacturer for the substrate.', 'Consumables', 'gallon', '1 gal'
WHERE NOT EXISTS (
  SELECT 1 FROM public.materials m WHERE public.vocab_name_key(m.name) = public.vocab_name_key('Self-Leveler Primer')
);

CREATE OR REPLACE FUNCTION pg_temp.s5_tool(p_name text, p_id text, p_parent text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v record; v_n int; v_row jsonb;
BEGIN
  SELECT count(*) INTO v_n FROM public.tools t
  WHERE public.vocab_name_key(t.name) = public.vocab_name_key(p_name);
  IF v_n <> 1 THEN RAISE EXCEPTION 'Expected one tool named %, found %', p_name, v_n; END IF;
  SELECT t.id::text AS id, t.name, t.category, t.description INTO v FROM public.tools t
  WHERE public.vocab_name_key(t.name) = public.vocab_name_key(p_name);
  IF v.category IS NULL OR btrim(v.category) = '' THEN RAISE EXCEPTION 'Tool % is missing category', p_name; END IF;
  IF v.description IS NULL THEN RAISE EXCEPTION 'Tool % is missing description', p_name; END IF;
  v_row := jsonb_build_object(
    'id', p_id, 'name', v.name, 'library_id', v.id, 'description', v.description,
    'category', v.category, 'alternates', '', 'quantity', 1
  );
  IF p_parent IS NOT NULL THEN v_row := v_row || jsonb_build_object('parentId', p_parent); END IF;
  RETURN v_row;
END; $$;

CREATE OR REPLACE FUNCTION pg_temp.s5_mat(p_name text, p_id text, p_qty numeric, p_parent text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v record; v_n int; v_row jsonb;
BEGIN
  SELECT count(*) INTO v_n FROM public.materials m
  WHERE public.vocab_name_key(m.name) = public.vocab_name_key(p_name);
  IF v_n <> 1 THEN RAISE EXCEPTION 'Expected one material named %, found %', p_name, v_n; END IF;
  SELECT m.id::text AS id, m.name, m.category, m.description, m.unit, m.unit_size INTO v FROM public.materials m
  WHERE public.vocab_name_key(m.name) = public.vocab_name_key(p_name);
  IF v.category IS NULL OR btrim(v.category) = '' THEN RAISE EXCEPTION 'Material % is missing category', p_name; END IF;
  IF v.description IS NULL THEN RAISE EXCEPTION 'Material % is missing description', p_name; END IF;
  v_row := jsonb_build_object(
    'id', p_id, 'name', v.name, 'library_id', v.id, 'description', v.description,
    'category', v.category, 'alternates', '', 'quantity', p_qty
  );
  IF v.unit IS NOT NULL THEN v_row := v_row || jsonb_build_object('unit', v.unit); END IF;
  IF v.unit_size IS NOT NULL THEN v_row := v_row || jsonb_build_object('unit_size', v.unit_size); END IF;
  IF p_parent IS NOT NULL THEN v_row := v_row || jsonb_build_object('parentId', p_parent); END IF;
  RETURN v_row;
END; $$;

CREATE OR REPLACE FUNCTION pg_temp.s5_lib_id(p_kind text, p_name text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_id text; v_n int;
BEGIN
  IF p_kind = 'tool' THEN
    SELECT count(*), min(t.id::text) INTO v_n, v_id FROM public.tools t
    WHERE public.vocab_name_key(t.name) = public.vocab_name_key(p_name);
  ELSIF p_kind = 'material' THEN
    SELECT count(*), min(m.id::text) INTO v_n, v_id FROM public.materials m
    WHERE public.vocab_name_key(m.name) = public.vocab_name_key(p_name);
  ELSE
    RAISE EXCEPTION 'Unknown library kind %', p_kind;
  END IF;
  IF v_n <> 1 OR v_id IS NULL THEN RAISE EXCEPTION 'Expected one % named %, found %', p_kind, p_name, v_n; END IF;
  RETURN v_id;
END; $$;

DO $$
DECLARE
  v_tile uuid := '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0';
  v_dust uuid := 'c3143e48-2e0d-4dea-aad8-f65e2e4263c3';
  v_demo uuid := 'a118dafe-b290-4c76-932a-7cf580ff9d81';
  v_level uuid := '97da9cd1-6c86-4043-8ee0-4fee4cf07557';
  v_back uuid := '3c45b9e3-1a18-4a7b-bba8-7553b66841f7';
  v_rev uuid := '7d708c7d-323d-4ff6-a88e-86224116a5b1';
  v_setup uuid := 'ada3689b-fe33-416f-83a5-fad4b208549d';
  v_teardown uuid := '6f0b602f-a192-46f4-9bfe-ba0a44a211c9';
  v_count int;
  v_step uuid;
  v_out jsonb;
  v_next jsonb;
  v_item jsonb;
  v_patch jsonb;
  v_i int;
  v_run uuid := 'bb729271-5b92-4635-8537-64c4de8ee4e8';
  v_run_phases jsonb;
  v_run_baseline jsonb;
  v_prereq jsonb;
  v_tools jsonb;
  v_mats jsonb;
  v_rake text;
  v_shoes text;
  v_slu text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = v_tile AND parent_project_id IS NULL) THEN
    RAISE EXCEPTION 'Tile template missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = v_dust AND parent_project_id IS NULL) THEN
    RAISE EXCEPTION 'Manage Dust Control source missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = v_demo AND parent_project_id IS NULL) THEN
    RAISE EXCEPTION 'Tile Flooring Demolition source missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = v_level AND parent_project_id IS NULL) THEN
    RAISE EXCEPTION 'Self-Leveler Application source missing';
  END IF;
  SELECT phases, planning_scope_baseline INTO v_run_phases, v_run_baseline
  FROM public.project_runs WHERE id = v_run;
  IF v_run_phases IS NULL THEN RAISE EXCEPTION 'Existing run missing'; END IF;
  IF v_run_baseline IS NULL THEN RAISE EXCEPTION 'Existing run locked baseline missing'; END IF;

  -- Move extraction, HVAC protection, surface protection, and containment checks into setup.
  UPDATE public.phase_operations SET phase_id = v_setup, display_order = 1
    WHERE id = 'd057c001-1a7e-4c1d-9f02-d057c0010101';
  UPDATE public.phase_operations SET phase_id = v_setup, display_order = 2,
    operation_description = 'Registers sealed and horizontal surfaces covered before dusty work starts.'
    WHERE id = 'd057c001-1a7e-4c1d-9f02-d057c0010103';
  UPDATE public.phase_operations SET phase_id = v_setup, display_order = 3,
    operation_description = 'Vacuum ports sealed and wet or extracted cutting ready before demolition or cutting.'
    WHERE id = 'd057c001-1a7e-4c1d-9f02-d057c0010102';
  UPDATE public.phase_operations SET phase_id = v_setup, display_order = 4,
    operation_description = 'Barrier integrity checked and vacuum bags or filters serviced before and during dusty work.'
    WHERE id = 'd057c001-1a7e-4c1d-9f02-d057c0010104';

  UPDATE public.project_phases
    SET description = 'Seal the work area, protect surfaces and HVAC, connect dust extraction, and confirm containment before dusty work.'
    WHERE id = v_setup;
  UPDATE public.project_phases
    SET description = 'Remove barriers and covers and clean remaining dust after the floor is finished.'
    WHERE id = v_teardown;

  IF NOT EXISTS (SELECT 1 FROM public.phase_operations WHERE id = 'd057c001-1a7e-4c1d-9f02-d057c0050101') THEN
    INSERT INTO public.phase_operations (id, phase_id, operation_name, operation_description, display_order, flow_type, structure_key)
    VALUES (
      'd057c001-1a7e-4c1d-9f02-d057c0050101', v_teardown,
      'Remove barriers and covers',
      'Used containment and covers bagged after the floor finishes have cured.',
      1, 'prime', 'd057c001-1a7e-4c1d-9f02-d057c0050101'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.phase_operations WHERE id = 'd057c001-1a7e-4c1d-9f02-d057c0050102') THEN
    INSERT INTO public.phase_operations (id, phase_id, operation_name, operation_description, display_order, flow_type, structure_key)
    VALUES (
      'd057c001-1a7e-4c1d-9f02-d057c0050102', v_teardown,
      'Clean remaining dust and restore HVAC',
      'Remaining dust vacuumed, vents uncovered, and the HVAC system restored.',
      2, 'prime', 'd057c001-1a7e-4c1d-9f02-d057c0050102'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0050101') THEN
    INSERT INTO public.operation_steps (
      id, operation_id, step_title, description, display_order, flow_type, step_type,
      number_of_workers, skill_level, structure_key, time_estimate_low, time_estimate_med, time_estimate_high
    ) VALUES (
      'd057c001-1a7e-4c1d-9f03-d057c0050101', 'd057c001-1a7e-4c1d-9f02-d057c0050101',
      'Remove barriers and covers', 'Containment and covers removed after floor finishes cure.',
      1, 'prime', 'prime', 1, 'Beginner', 'd057c001-1a7e-4c1d-9f03-d057c0050101', 0.25, 0.50, 0.75
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0050102') THEN
    INSERT INTO public.operation_steps (
      id, operation_id, step_title, description, display_order, flow_type, step_type,
      number_of_workers, skill_level, structure_key, time_estimate_low, time_estimate_med, time_estimate_high, last_chance_to_fix
    ) VALUES (
      'd057c001-1a7e-4c1d-9f03-d057c0050102', 'd057c001-1a7e-4c1d-9f02-d057c0050102',
      'Vacuum remaining dust and restore HVAC', 'Remaining dust removed and HVAC vents restored.',
      1, 'prime', 'quality_control_non_scaled', 1, 'Beginner', 'd057c001-1a7e-4c1d-9f03-d057c0050102', 0.25, 0.50, 0.75, true
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010301') THEN
    RAISE EXCEPTION 'Missing step d057c001-1a7e-4c1d-9f03-d057c0010301';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-dc1-1","name":"Sealed work area","description":"Every opening between the work area and the rest of the home is covered, and the entry closes completely.","type":"safety","requirement":"Every opening between the work area and the rest of the home is covered, and the entry closes completely.","qualityChecks":"Visual inspection: look along the top, sides, and bottom of every barrier and open and close the entry once.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-dc1","name":"Barrier seam overlap","type":"process","description":"Overlapping plastic sheets prevent dust from escaping through seams.","required":true,"targetValue":"6 inches minimum","unit":"in"}]'::jsonb
  WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010301';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('Tape Measure', 'tl-dc1-0'), pg_temp.s5_tool('Digital Tape Measure', 'tl-dc1-0-alt', 'tl-dc1-0'), pg_temp.s5_tool('Utility Knife', 'tl-dc1-1'), pg_temp.s5_tool('Scissors', 'tl-dc1-1-alt', 'tl-dc1-1'), pg_temp.s5_tool('Ladder', 'tl-dc1-2'), pg_temp.s5_tool('Safety Goggles', 'tl-dc1-3'), pg_temp.s5_tool('Safety Glasses', 'tl-dc1-3-alt', 'tl-dc1-3')), materials = jsonb_build_array(pg_temp.s5_mat('Plastic Sheeting', 'mt-dc1-0', 1), pg_temp.s5_mat('Painter''s Tape', 'mt-dc1-1', 1), pg_temp.s5_mat('Duct tape', 'mt-dc1-2', 1), pg_temp.s5_mat('Dust Barrier Zipper', 'mt-dc1-3', 1)) WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010301';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010301', 'beginner', '[{"id":"dc1-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Use a stable ladder on a level floor when reaching the top of a doorway, and keep at least one exit usable at all times.","severity":"high","display_order":0},{"id":"dc1-b-bg","type":"text","title":"Background/Need-to-Know","content":"A sealed barrier keeps fine demolition dust from traveling through doorways into the rest of the home. Install the barrier before any demolition or cutting and leave it in place until the floor is finished. The checklist confirms that every opening is sealed and that the entry closes after each pass.","display_order":1},{"id":"dc1-b-ins","type":"text","title":"Instructions","content":"1. Move people, pets, and loose belongings out of the work area, and close the doors to adjoining rooms.\n2. Measure each open doorway and cut a sheet of plastic long enough to reach from above the door frame to the floor, adding about 6 inches.\n3. Apply painter''s tape to the door frame and wall where the plastic will attach, then tape the top and both sides of the plastic to that strip with duct tape.\n4. Attach a dust barrier zipper vertically to the plastic at the main entry, following the zipper package, and cut the plastic between the zipper tracks.\n5. Seal any other openings with overlapping plastic sheets, overlapping seams by at least 6 inches, and tape the bottom edge to the floor protection.\n6. Walk through the entry and close the zipper behind you, then check that the plastic stays attached along every edge.","display_order":2},{"id":"dc1-b-er","type":"text","title":"Error-Recovery","content":"If the tape pulls away from a textured wall, attach the plastic to a wider strip of painter''s tape or use a tension-mounted support instead of pulling harder on the plastic.\nIf the zipper does not close, smooth the plastic around it and press the adhesive strips flat; replace the zipper if the teeth are damaged.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010301', 'intermediate', '[{"id":"dc1-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Use a stable ladder on a level floor when reaching the top of a doorway, and keep at least one exit usable at all times.","severity":"high","display_order":0},{"id":"dc1-i-bg","type":"text","title":"Background/Need-to-Know","content":"A sealed barrier keeps fine demolition dust from traveling through doorways into the rest of the home. Install the barrier before any demolition or cutting and leave it in place until the floor is finished. The checklist confirms that every opening is sealed and that the entry closes after each pass.","display_order":1},{"id":"dc1-i-ins","type":"text","title":"Instructions","content":"1. Clear the work area of people, pets, and loose belongings, and close adjoining doors.\n2. Cut plastic sheets to cover each opening from above the frame to the floor, with extra length at the bottom.\n3. Apply painter''s tape to finished surfaces and attach the plastic over it, overlapping seams by at least 6 inches.\n4. Install a dust barrier zipper at the main entry and cut between its tracks.\n5. Tape the bottom of the barrier to the floor protection and test that the entry closes fully.","display_order":2},{"id":"dc1-i-er","type":"text","title":"Error-Recovery","content":"If the tape pulls away from a textured wall, attach the plastic to a wider strip of painter''s tape or use a tension-mounted support instead of pulling harder on the plastic.\nIf the zipper does not close, smooth the plastic around it and press the adhesive strips flat; replace the zipper if the teeth are damaged.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010301', 'advanced', '[{"id":"dc1-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Use a stable ladder on a level floor when reaching the top of a doorway, and keep at least one exit usable at all times.","severity":"high","display_order":0},{"id":"dc1-a-bg","type":"text","title":"Background/Need-to-Know","content":"A sealed barrier keeps fine demolition dust from traveling through doorways into the rest of the home. Install the barrier before any demolition or cutting and leave it in place until the floor is finished. The checklist confirms that every opening is sealed and that the entry closes after each pass.","display_order":1},{"id":"dc1-a-ins","type":"text","title":"Instructions","content":"1. Clear and isolate the work area, keeping one usable exit.\n2. Hang plastic across every opening on painter''s tape, overlapping seams by at least 6 inches.\n3. Fit a zipper entry, seal the barrier to the floor protection, and test the closure.","display_order":2},{"id":"dc1-a-er","type":"text","title":"Error-Recovery","content":"If the tape pulls away from a textured wall, attach the plastic to a wider strip of painter''s tape or use a tension-mounted support instead of pulling harder on the plastic.\nIf the zipper does not close, smooth the plastic around it and press the adhesive strips flat; replace the zipper if the teeth are damaged.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010302') THEN
    RAISE EXCEPTION 'Missing step d057c001-1a7e-4c1d-9f03-d057c0010302';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-dc2-1","name":"Protected exit route","description":"One continuous, secure path leads from the work area outside, with a place to remove dust from footwear.","type":"safety","requirement":"One continuous, secure path leads from the work area outside, with a place to remove dust from footwear.","qualityChecks":"Visual inspection: walk the full route and check that no edge lifts and no finished floor is exposed.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-dc2","name":"Route coverage","type":"process","description":"The protected route should be continuous to the outside door.","required":true,"targetValue":"Continuous coverage with secured edges"}]'::jsonb
  WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010302';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('HEPA Vacuum', 'tl-dc2-0'), pg_temp.s5_tool('Tape Measure', 'tl-dc2-1'), pg_temp.s5_tool('Digital Tape Measure', 'tl-dc2-1-alt', 'tl-dc2-1'), pg_temp.s5_tool('Utility Knife', 'tl-dc2-2'), pg_temp.s5_tool('Scissors', 'tl-dc2-2-alt', 'tl-dc2-2'), pg_temp.s5_tool('Canvas Drop Cloth', 'tl-dc2-3'), pg_temp.s5_tool('Drop Cloth', 'tl-dc2-3-alt', 'tl-dc2-3')), materials = jsonb_build_array(pg_temp.s5_mat('Floor Protection Paper', 'mt-dc2-0', 1), pg_temp.s5_mat('Painter''s Tape', 'mt-dc2-1', 1), pg_temp.s5_mat('Shoe Covers', 'mt-dc2-2', 1)) WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010302';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010302', 'beginner', '[{"id":"dc2-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Tape down every edge of the floor protection so it does not become a tripping hazard, especially on stairs.","severity":"high","display_order":0},{"id":"dc2-b-bg","type":"text","title":"Background/Need-to-Know","content":"Shoes and debris containers carry dust out of the work area even when the barriers are sealed. A single protected route limits where dust and grit can land. Leave this protection in place until teardown after the floor is finished.","display_order":1},{"id":"dc2-b-ins","type":"text","title":"Instructions","content":"1. Choose one route from the work area to the outside door for carrying debris.\n2. Vacuum any grit from the floors along that route before covering them, because grit trapped underneath can scratch the finish.\n3. Lay floor protection paper or plastic along the route, overlapping the pieces and taping the edges with painter''s tape.\n4. Place a walk-off mat inside the entry and a second mat or sheet outside it.\n5. Cover nearby walls, door trim, and corners that could be struck while carrying debris.\n6. Set out shoe covers and change or remove dusty footwear at the entry each time you leave.","display_order":2},{"id":"dc2-b-er","type":"text","title":"Error-Recovery","content":"If the floor protection slides, secure the edges with painter''s tape and replace any torn section.\nIf you see dust on an unprotected floor, vacuum it with a HEPA vacuum and extend the protected route to that spot.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010302', 'intermediate', '[{"id":"dc2-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Tape down every edge of the floor protection so it does not become a tripping hazard, especially on stairs.","severity":"high","display_order":0},{"id":"dc2-i-bg","type":"text","title":"Background/Need-to-Know","content":"Shoes and debris containers carry dust out of the work area even when the barriers are sealed. A single protected route limits where dust and grit can land. Leave this protection in place until teardown after the floor is finished.","display_order":1},{"id":"dc2-i-ins","type":"text","title":"Instructions","content":"1. Choose and vacuum one debris route from the work area to the outside door.\n2. Cover the route with floor protection, overlapping pieces and taping all edges.\n3. Place walk-off mats on both sides of the entry and cover walls and trim exposed to impacts.\n4. Remove or cover dusty footwear at the entry whenever you leave the work area.","display_order":2},{"id":"dc2-i-er","type":"text","title":"Error-Recovery","content":"If the floor protection slides, secure the edges with painter''s tape and replace any torn section.\nIf you see dust on an unprotected floor, vacuum it with a HEPA vacuum and extend the protected route to that spot.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010302', 'advanced', '[{"id":"dc2-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Tape down every edge of the floor protection so it does not become a tripping hazard, especially on stairs.","severity":"high","display_order":0},{"id":"dc2-a-bg","type":"text","title":"Background/Need-to-Know","content":"Shoes and debris containers carry dust out of the work area even when the barriers are sealed. A single protected route limits where dust and grit can land. Leave this protection in place until teardown after the floor is finished.","display_order":1},{"id":"dc2-a-ins","type":"text","title":"Instructions","content":"1. Vacuum the chosen debris route and lay taped floor protection along it.\n2. Set walk-off mats at the entry and protect exposed walls and trim.\n3. Change dusty footwear at the entry before walking onto unprotected floors.","display_order":2},{"id":"dc2-a-er","type":"text","title":"Error-Recovery","content":"If the floor protection slides, secure the edges with painter''s tape and replace any torn section.\nIf you see dust on an unprotected floor, vacuum it with a HEPA vacuum and extend the protected route to that spot.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010303') THEN
    RAISE EXCEPTION 'Missing step d057c001-1a7e-4c1d-9f03-d057c0010303';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-dc3-1","name":"Dust extraction connected","description":"The HEPA vacuum connects securely to each power tool and draws air without leaks.","type":"safety","requirement":"The HEPA vacuum connects securely to each power tool and draws air without leaks.","qualityChecks":"Short functional test: run the vacuum with each tool connected and check every joint for leaking air.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-dc3","name":"Hose connection","type":"process","description":"A loose connection lets fine dust escape.","required":true,"targetValue":"Secure connection with no leaking air"}]'::jsonb
  WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010303';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('HEPA Vacuum', 'tl-dc3-0'), pg_temp.s5_tool('Vacuum Hose Adapter', 'tl-dc3-1'), pg_temp.s5_tool('Safety Goggles', 'tl-dc3-2'), pg_temp.s5_tool('Safety Glasses', 'tl-dc3-2-alt', 'tl-dc3-2')), materials = jsonb_build_array(pg_temp.s5_mat('Duct tape', 'mt-dc3-0', 1), pg_temp.s5_mat('N95 Disposable Respirator', 'mt-dc3-1', 1)) WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010303';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010303', 'beginner', '[{"id":"dc3-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Unplug tools and the vacuum before fitting hoses or adapters. Use a vacuum rated for fine dust with a HEPA filter; an ordinary household vacuum can blow fine dust back into the room.","severity":"high","display_order":0},{"id":"dc3-b-bg","type":"text","title":"Background/Need-to-Know","content":"Capturing dust where the tool creates it reduces the amount that reaches your breathing zone and the barriers. Different tools have different port sizes, so test every connection before demolition or cutting starts.","display_order":1},{"id":"dc3-b-ins","type":"text","title":"Instructions","content":"1. Unplug the vacuum and each power tool you plan to use.\n2. Open the vacuum and check that its collection bag and HEPA filter are installed as the vacuum manual describes.\n3. Connect the hose to the vacuum, then fit the adapter that matches the dust port or shroud of the first tool.\n4. Repeat the fit check for every other power tool, and label any adapter that belongs to a specific tool.\n5. Plug in the vacuum and the first tool, start the vacuum, and feel around the connections for escaping air.\n6. Route the hose and cords along the edge of the work area, and start the vacuum before the tool whenever you begin cutting or breaking.","display_order":2},{"id":"dc3-b-er","type":"text","title":"Error-Recovery","content":"If an adapter is loose, replace it with the size specified for that tool or vacuum; do not rely on a connection that separates when the hose moves.\nIf suction is weak during the test, unplug the vacuum and check the hose for blockages and the bag and filter for correct installation.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010303', 'intermediate', '[{"id":"dc3-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Unplug tools and the vacuum before fitting hoses or adapters. Use a vacuum rated for fine dust with a HEPA filter; an ordinary household vacuum can blow fine dust back into the room.","severity":"high","display_order":0},{"id":"dc3-i-bg","type":"text","title":"Background/Need-to-Know","content":"Capturing dust where the tool creates it reduces the amount that reaches your breathing zone and the barriers. Different tools have different port sizes, so test every connection before demolition or cutting starts.","display_order":1},{"id":"dc3-i-ins","type":"text","title":"Instructions","content":"1. Unplug the vacuum and tools, and check that the vacuum bag and HEPA filter are installed.\n2. Fit the hose and matching adapters to each tool''s dust port or shroud.\n3. Run the vacuum and check each connection for leaks.\n4. Route hoses and cords away from the walking path, and start the vacuum before starting any tool.","display_order":2},{"id":"dc3-i-er","type":"text","title":"Error-Recovery","content":"If an adapter is loose, replace it with the size specified for that tool or vacuum; do not rely on a connection that separates when the hose moves.\nIf suction is weak during the test, unplug the vacuum and check the hose for blockages and the bag and filter for correct installation.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010303', 'advanced', '[{"id":"dc3-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Unplug tools and the vacuum before fitting hoses or adapters. Use a vacuum rated for fine dust with a HEPA filter; an ordinary household vacuum can blow fine dust back into the room.","severity":"high","display_order":0},{"id":"dc3-a-bg","type":"text","title":"Background/Need-to-Know","content":"Capturing dust where the tool creates it reduces the amount that reaches your breathing zone and the barriers. Different tools have different port sizes, so test every connection before demolition or cutting starts.","display_order":1},{"id":"dc3-a-ins","type":"text","title":"Instructions","content":"1. With power disconnected, verify the vacuum bag, HEPA filter, and adapter fit for every tool.\n2. Run the vacuum to test each connection, then route hoses and cords clear of the work path.","display_order":2},{"id":"dc3-a-er","type":"text","title":"Error-Recovery","content":"If an adapter is loose, replace it with the size specified for that tool or vacuum; do not rely on a connection that separates when the hose moves.\nIf suction is weak during the test, unplug the vacuum and check the hose for blockages and the bag and filter for correct installation.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010304') THEN
    RAISE EXCEPTION 'Missing step d057c001-1a7e-4c1d-9f03-d057c0010304';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Intermediate',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-dc4-1","name":"Wet dust control ready","description":"The approved wet-cutting or misting method is ready, and water and electrical connections are kept separate.","type":"safety","requirement":"The approved wet-cutting or misting method is ready, and water and electrical connections are kept separate.","qualityChecks":"Short functional test: run the wet saw water supply or test the sprayer, and press the test button on the GFCI outlet.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-dc4","name":"Dust suppression method","type":"process","description":"The tool and material instructions determine whether water or vacuum extraction is used.","required":true,"targetValue":"Method approved by the tool and material manufacturers"}]'::jsonb
  WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010304';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('Pump Sprayer', 'tl-dc4-0'), pg_temp.s5_tool('Wet Tile Saw', 'tl-dc4-1'), pg_temp.s5_tool('Manual Tile Cutter', 'tl-dc4-1-alt', 'tl-dc4-1'), pg_temp.s5_tool('Bucket', 'tl-dc4-2'), pg_temp.s5_tool('Safety Goggles', 'tl-dc4-3'), pg_temp.s5_tool('Safety Glasses', 'tl-dc4-3-alt', 'tl-dc4-3'), pg_temp.s5_tool('Hearing Protection', 'tl-dc4-4'), pg_temp.s5_tool('Hearing Protection Earmuffs', 'tl-dc4-4-alt', 'tl-dc4-4')), materials = jsonb_build_array(pg_temp.s5_mat('Microfiber Cloths', 'mt-dc4-0', 1), pg_temp.s5_mat('Contractor Trash Bag', 'mt-dc4-1', 2), pg_temp.s5_mat('Trash Bags', 'mt-dc4-1-alt', 2, 'mt-dc4-1')) WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010304';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010304', 'beginner', '[{"id":"dc4-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Keep water away from electrical connections and plug corded tools used near water into a ground-fault circuit interrupter (GFCI) outlet. Use water only with tools designed for wet cutting.","severity":"high","display_order":0},{"id":"dc4-b-bg","type":"text","title":"Background/Need-to-Know","content":"Water holds down dust during cutting and demolition, but too much water creates slippery floors and can soak a wood subfloor. Prepare the wet method before dusty work begins, then use it during demolition and cutting whenever the tool or material instructions call for it. Some tools use vacuum extraction instead of water.","display_order":1},{"id":"dc4-b-ins","type":"text","title":"Instructions","content":"1. Read the instructions for each tool and material to determine whether to use wet cutting, a light mist, or dry cutting with vacuum extraction.\n2. Fill the wet tile saw reservoir or connect its water supply, and place the saw on a stable surface where splashes will stay contained.\n3. Fill the pump sprayer with clean water for lightly misting debris and mortar during manual removal.\n4. Connect corded tools to a GFCI outlet and keep plugs and cords off wet areas.\n5. When cutting or demolition starts, confirm that water reaches the blade before the tile touches it, or apply a light mist to the debris before lifting it.\n6. Collect slurry and wet debris in a bucket or contractor bag, and wipe up puddles before they spread.","display_order":2},{"id":"dc4-b-er","type":"text","title":"Error-Recovery","content":"If the wet saw stops delivering water, switch it off and unplug it before clearing the pump or hose.\nIf a wood subfloor becomes wet, stop misting, absorb the water, and let the wood dry before covering it.\nIf the tool is not designed for water, use its dust shroud and HEPA vacuum instead.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010304', 'intermediate', '[{"id":"dc4-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Keep water away from electrical connections and plug corded tools used near water into a ground-fault circuit interrupter (GFCI) outlet. Use water only with tools designed for wet cutting.","severity":"high","display_order":0},{"id":"dc4-i-bg","type":"text","title":"Background/Need-to-Know","content":"Water holds down dust during cutting and demolition, but too much water creates slippery floors and can soak a wood subfloor. Prepare the wet method before dusty work begins, then use it during demolition and cutting whenever the tool or material instructions call for it. Some tools use vacuum extraction instead of water.","display_order":1},{"id":"dc4-i-ins","type":"text","title":"Instructions","content":"1. Check each tool and material for the required dust-control method: wet cutting, light misting, or vacuum extraction.\n2. Set up the wet saw water supply and fill the pump sprayer, connecting corded tools to a GFCI outlet.\n3. During cutting, confirm water flow before the blade meets the tile; during manual removal, lightly mist debris without soaking the floor.\n4. Collect slurry and wipe up standing water as you work.","display_order":2},{"id":"dc4-i-er","type":"text","title":"Error-Recovery","content":"If the wet saw stops delivering water, switch it off and unplug it before clearing the pump or hose.\nIf a wood subfloor becomes wet, stop misting, absorb the water, and let the wood dry before covering it.\nIf the tool is not designed for water, use its dust shroud and HEPA vacuum instead.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010304', 'advanced', '[{"id":"dc4-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Keep water away from electrical connections and plug corded tools used near water into a ground-fault circuit interrupter (GFCI) outlet. Use water only with tools designed for wet cutting.","severity":"high","display_order":0},{"id":"dc4-a-bg","type":"text","title":"Background/Need-to-Know","content":"Water holds down dust during cutting and demolition, but too much water creates slippery floors and can soak a wood subfloor. Prepare the wet method before dusty work begins, then use it during demolition and cutting whenever the tool or material instructions call for it. Some tools use vacuum extraction instead of water.","display_order":1},{"id":"dc4-a-ins","type":"text","title":"Instructions","content":"1. Prepare the manufacturer-approved wet method or vacuum extraction for each cutting and removal task.\n2. Maintain water flow or light misting during active work on a GFCI-protected circuit, and contain slurry and spills.","display_order":2},{"id":"dc4-a-er","type":"text","title":"Error-Recovery","content":"If the wet saw stops delivering water, switch it off and unplug it before clearing the pump or hose.\nIf a wood subfloor becomes wet, stop misting, absorb the water, and let the wood dry before covering it.\nIf the tool is not designed for water, use its dust shroud and HEPA vacuum instead.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010305') THEN
    RAISE EXCEPTION 'Missing step d057c001-1a7e-4c1d-9f03-d057c0010305';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-dc5-1","name":"HVAC vents sealed","description":"The heating and cooling system is off, and every supply and return vent in the work area is sealed.","type":"safety","requirement":"The heating and cooling system is off, and every supply and return vent in the work area is sealed.","qualityChecks":"Visual inspection: count the vents in the work area and check that each cover is sealed on all four sides.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-dc5","name":"HVAC operating state","type":"process","description":"Running the system during dusty work spreads dust through the ducts.","required":true,"targetValue":"Heating, cooling, and fan off"}]'::jsonb
  WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010305';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('Utility Knife', 'tl-dc5-0'), pg_temp.s5_tool('Scissors', 'tl-dc5-0-alt', 'tl-dc5-0'), pg_temp.s5_tool('Ladder', 'tl-dc5-1'), pg_temp.s5_tool('Flashlight', 'tl-dc5-2'), pg_temp.s5_tool('Portable Work Light', 'tl-dc5-2-alt', 'tl-dc5-2')), materials = jsonb_build_array(pg_temp.s5_mat('Plastic Sheeting', 'mt-dc5-0', 1), pg_temp.s5_mat('Painter''s Tape', 'mt-dc5-1', 1)) WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010305';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010305', 'beginner', '[{"id":"dc5-b-warn","type":"safety-warning","title":"Safety","content":"Turn off heating, cooling, and the system fan before covering vents. Sealing vents while the system is running can strain the equipment. Never cover a vent or exhaust for a furnace, water heater, or other fuel-burning appliance. Use a stable ladder for ceiling vents.","severity":"high","display_order":0},{"id":"dc5-b-bg","type":"text","title":"Background/Need-to-Know","content":"Heating and cooling ducts can carry fine dust to every room in the house. Cover the supply and return vents in the work area before starting demolition. Leave the covers on until the final cleanup, then uncover the vents and restore the system.","display_order":1},{"id":"dc5-b-ins","type":"text","title":"Instructions","content":"1. Write down the current thermostat settings, then turn the heating, cooling, and fan off.\n2. Find every supply vent and return grille in the work area, including floor, wall, and ceiling vents.\n3. Cut a piece of plastic for each vent that extends about 2 inches beyond every side.\n4. Apply painter''s tape around each vent on the finished surface, place the plastic over the vent, and press the edges onto the tape.\n5. Check that no corner of any cover is loose, and keep the system off while dusty work is underway.\n6. If the home cannot remain without heating or cooling, stop and arrange a way to isolate the room before continuing.","display_order":2},{"id":"dc5-b-er","type":"text","title":"Error-Recovery","content":"If a vent cover comes loose, stop dusty work and reseal it before continuing.\nIf dust has entered an uncovered vent, keep the system off and have the duct cleaned before running it again.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010305', 'intermediate', '[{"id":"dc5-i-warn","type":"safety-warning","title":"Safety","content":"Turn off heating, cooling, and the system fan before covering vents. Sealing vents while the system is running can strain the equipment. Never cover a vent or exhaust for a furnace, water heater, or other fuel-burning appliance. Use a stable ladder for ceiling vents.","severity":"high","display_order":0},{"id":"dc5-i-bg","type":"text","title":"Background/Need-to-Know","content":"Heating and cooling ducts can carry fine dust to every room in the house. Cover the supply and return vents in the work area before starting demolition. Leave the covers on until the final cleanup, then uncover the vents and restore the system.","display_order":1},{"id":"dc5-i-ins","type":"text","title":"Instructions","content":"1. Record the thermostat settings and turn off heating, cooling, and the fan.\n2. Cover every supply and return vent in the work area with plastic extending about 2 inches past each side.\n3. Seal the covers onto painter''s tape and check every edge.\n4. Keep the system off during dusty work.","display_order":2},{"id":"dc5-i-er","type":"text","title":"Error-Recovery","content":"If a vent cover comes loose, stop dusty work and reseal it before continuing.\nIf dust has entered an uncovered vent, keep the system off and have the duct cleaned before running it again.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010305', 'advanced', '[{"id":"dc5-a-warn","type":"safety-warning","title":"Safety","content":"Turn off heating, cooling, and the system fan before covering vents. Sealing vents while the system is running can strain the equipment. Never cover a vent or exhaust for a furnace, water heater, or other fuel-burning appliance. Use a stable ladder for ceiling vents.","severity":"high","display_order":0},{"id":"dc5-a-bg","type":"text","title":"Background/Need-to-Know","content":"Heating and cooling ducts can carry fine dust to every room in the house. Cover the supply and return vents in the work area before starting demolition. Leave the covers on until the final cleanup, then uncover the vents and restore the system.","display_order":1},{"id":"dc5-a-ins","type":"text","title":"Instructions","content":"1. Record thermostat settings and shut down heating, cooling, and the fan.\n2. Seal all supply and return vents in the work area with plastic on painter''s tape, and keep the system off during dusty work.","display_order":2},{"id":"dc5-a-er","type":"text","title":"Error-Recovery","content":"If a vent cover comes loose, stop dusty work and reseal it before continuing.\nIf dust has entered an uncovered vent, keep the system off and have the duct cleaned before running it again.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010306') THEN
    RAISE EXCEPTION 'Missing step d057c001-1a7e-4c1d-9f03-d057c0010306';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-dc6-1","name":"Surfaces covered","description":"Fixed cabinets, counters, fixtures, and ledges are covered and the covers are secure.","type":"major-aesthetics","requirement":"Fixed cabinets, counters, fixtures, and ledges are covered and the covers are secure.","qualityChecks":"Visual inspection: look over every fixed surface in the work area for uncovered tops or loose covers.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-dc6","name":"Surface coverage","type":"process","description":"Uncovered horizontal surfaces collect fine dust.","required":true,"targetValue":"All fixed horizontal surfaces covered"}]'::jsonb
  WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010306';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('Scissors', 'tl-dc6-0'), pg_temp.s5_tool('Utility Knife', 'tl-dc6-0-alt', 'tl-dc6-0'), pg_temp.s5_tool('Ladder', 'tl-dc6-1'), pg_temp.s5_tool('Drop Cloth', 'tl-dc6-2'), pg_temp.s5_tool('Canvas Drop Cloth', 'tl-dc6-2-alt', 'tl-dc6-2')), materials = jsonb_build_array(pg_temp.s5_mat('Plastic Sheeting', 'mt-dc6-0', 1), pg_temp.s5_mat('Painter''s Tape', 'mt-dc6-1', 1)) WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010306';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010306', 'beginner', '[{"id":"dc6-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Do not cover appliances that are running or hot. Unplug small appliances before covering them.","severity":"high","display_order":0},{"id":"dc6-b-bg","type":"text","title":"Background/Need-to-Know","content":"Fine dust settles on every horizontal surface and works into cabinet doors and drawers. Removing movable items and covering fixed ones before demolition reduces the final cleaning and protects finishes.","display_order":1},{"id":"dc6-b-ins","type":"text","title":"Instructions","content":"1. Remove food, dishes, and other loose items from open shelves and counters in the work area.\n2. Close cabinet doors and drawers, and seal their edges with painter''s tape if the finish allows it.\n3. Cover cabinets, counters, fixtures, and ledges with plastic sheeting or drop cloths.\n4. Secure the covers with painter''s tape, starting at the top and working downward so overlapping pieces shed dust away from the surface.\n5. Check that the covers do not block the entry or create loose material in the walking path.","display_order":2},{"id":"dc6-b-er","type":"text","title":"Error-Recovery","content":"If a cover slips, reattach it to a clean, dry surface with fresh painter''s tape.\nIf dust gets behind a cover, vacuum that surface with a HEPA vacuum before replacing the cover.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010306', 'intermediate', '[{"id":"dc6-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Do not cover appliances that are running or hot. Unplug small appliances before covering them.","severity":"high","display_order":0},{"id":"dc6-i-bg","type":"text","title":"Background/Need-to-Know","content":"Fine dust settles on every horizontal surface and works into cabinet doors and drawers. Removing movable items and covering fixed ones before demolition reduces the final cleaning and protects finishes.","display_order":1},{"id":"dc6-i-ins","type":"text","title":"Instructions","content":"1. Remove loose items and close cabinets and drawers.\n2. Cover cabinets, counters, fixtures, and ledges from top to bottom.\n3. Secure the covers with painter''s tape and keep them clear of the entry and walking path.","display_order":2},{"id":"dc6-i-er","type":"text","title":"Error-Recovery","content":"If a cover slips, reattach it to a clean, dry surface with fresh painter''s tape.\nIf dust gets behind a cover, vacuum that surface with a HEPA vacuum before replacing the cover.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010306', 'advanced', '[{"id":"dc6-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Do not cover appliances that are running or hot. Unplug small appliances before covering them.","severity":"high","display_order":0},{"id":"dc6-a-bg","type":"text","title":"Background/Need-to-Know","content":"Fine dust settles on every horizontal surface and works into cabinet doors and drawers. Removing movable items and covering fixed ones before demolition reduces the final cleaning and protects finishes.","display_order":1},{"id":"dc6-a-ins","type":"text","title":"Instructions","content":"1. Clear loose items, close cabinets, and cover fixed surfaces and fixtures from top to bottom.\n2. Secure all covers with painter''s tape clear of the entry and walking path.","display_order":2},{"id":"dc6-a-er","type":"text","title":"Error-Recovery","content":"If a cover slips, reattach it to a clean, dry surface with fresh painter''s tape.\nIf dust gets behind a cover, vacuum that surface with a HEPA vacuum before replacing the cover.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010307') THEN
    RAISE EXCEPTION 'Missing step d057c001-1a7e-4c1d-9f03-d057c0010307';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'quality_control_non_scaled',
    outputs = '[{"id":"out-dc7-1","name":"Containment checked","description":"All barriers, vent covers, and surface covers are intact before dusty work begins.","type":"safety","requirement":"All barriers, vent covers, and surface covers are intact before dusty work begins.","qualityChecks":"Visual inspection: walk the entire perimeter with a flashlight and check for gaps, tears, and dust outside the entry.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-dc7","name":"Containment gaps","type":"process","description":"Any open gap allows dust to leave the work area.","required":true,"targetValue":"No open gaps"}]'::jsonb
  WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010307';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('Flashlight', 'tl-dc7-0'), pg_temp.s5_tool('Portable Work Light', 'tl-dc7-0-alt', 'tl-dc7-0'), pg_temp.s5_tool('Scissors', 'tl-dc7-1'), pg_temp.s5_tool('Utility Knife', 'tl-dc7-1-alt', 'tl-dc7-1'), pg_temp.s5_tool('HEPA Vacuum', 'tl-dc7-2')), materials = jsonb_build_array(pg_temp.s5_mat('Plastic Sheeting', 'mt-dc7-0', 1), pg_temp.s5_mat('Duct tape', 'mt-dc7-1', 1), pg_temp.s5_mat('Painter''s Tape', 'mt-dc7-2', 1)) WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010307';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010307', 'beginner', '[{"id":"dc7-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air.","severity":"high","display_order":0},{"id":"dc7-b-bg","type":"text","title":"Background/Need-to-Know","content":"Containment has to be checked before dusty work starts, because a small gap can let dust spread through the house. Repeat this check at the start of each work session and whenever you notice dust outside the work area.","display_order":1},{"id":"dc7-b-ins","type":"text","title":"Instructions","content":"1. Close the entry zipper and start at the entry.\n2. Walk the full perimeter inside the work area, shining a flashlight along the tops, sides, seams, and bottoms of the barriers.\n3. Check the vent covers and the covers on cabinets and fixtures.\n4. Press loose tape back into place and patch tears with overlapping plastic and duct tape.\n5. Leave through the entry, close it, and look at the floor and surfaces immediately outside for dust.\n6. Return to the work area and start demolition or cutting only after every gap is repaired.","display_order":2},{"id":"dc7-b-er","type":"text","title":"Error-Recovery","content":"If you find dust outside the barrier, stop work, locate and repair the gap, and clean the outside area with a HEPA vacuum.\nIf a large section of barrier has fallen, replace that section before resuming work.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010307', 'intermediate', '[{"id":"dc7-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air.","severity":"high","display_order":0},{"id":"dc7-i-bg","type":"text","title":"Background/Need-to-Know","content":"Containment has to be checked before dusty work starts, because a small gap can let dust spread through the house. Repeat this check at the start of each work session and whenever you notice dust outside the work area.","display_order":1},{"id":"dc7-i-ins","type":"text","title":"Instructions","content":"1. Walk the inside perimeter with a flashlight, checking barrier tops, sides, seams, and bottoms.\n2. Check vent covers and surface covers.\n3. Reseal loose tape and patch tears with overlapping plastic.\n4. Check the area outside the entry before starting dusty work, and repeat at the start of each work session.","display_order":2},{"id":"dc7-i-er","type":"text","title":"Error-Recovery","content":"If you find dust outside the barrier, stop work, locate and repair the gap, and clean the outside area with a HEPA vacuum.\nIf a large section of barrier has fallen, replace that section before resuming work.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010307', 'advanced', '[{"id":"dc7-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air.","severity":"high","display_order":0},{"id":"dc7-a-bg","type":"text","title":"Background/Need-to-Know","content":"Containment has to be checked before dusty work starts, because a small gap can let dust spread through the house. Repeat this check at the start of each work session and whenever you notice dust outside the work area.","display_order":1},{"id":"dc7-a-ins","type":"text","title":"Instructions","content":"1. Inspect the barrier perimeter, seams, vent covers, and surface covers with a flashlight.\n2. Repair all gaps and check outside the entry before starting dusty work and at each new session.","display_order":2},{"id":"dc7-a-er","type":"text","title":"Error-Recovery","content":"If you find dust outside the barrier, stop work, locate and repair the gap, and clean the outside area with a HEPA vacuum.\nIf a large section of barrier has fallen, replace that section before resuming work.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010308') THEN
    RAISE EXCEPTION 'Missing step d057c001-1a7e-4c1d-9f03-d057c0010308';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-dc8-1","name":"Vacuum suction maintained","description":"The vacuum has a usable bag and filter and pulls dust away from the work.","type":"safety","requirement":"The vacuum has a usable bag and filter and pulls dust away from the work.","qualityChecks":"Short functional test: run the vacuum and check suction at the hose before and during dusty work.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-dc8","name":"Vacuum suction","type":"process","description":"Reduced suction allows dust to escape at the tool.","required":true,"targetValue":"Suction maintained as described in the vacuum manual"}]'::jsonb
  WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010308';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('HEPA Vacuum', 'tl-dc8-0'), pg_temp.s5_tool('Half-Face Respirator', 'tl-dc8-1'), pg_temp.s5_tool('Full-Face Respirator', 'tl-dc8-1-alt', 'tl-dc8-1'), pg_temp.s5_tool('Safety Goggles', 'tl-dc8-2'), pg_temp.s5_tool('Safety Glasses', 'tl-dc8-2-alt', 'tl-dc8-2')), materials = jsonb_build_array(pg_temp.s5_mat('Vacuum Collection Bag', 'mt-dc8-0', 1), pg_temp.s5_mat('HEPA Vacuum Filter', 'mt-dc8-1', 1), pg_temp.s5_mat('Contractor Trash Bag', 'mt-dc8-2', 2), pg_temp.s5_mat('Trash Bags', 'mt-dc8-2-alt', 2, 'mt-dc8-2'), pg_temp.s5_mat('P100 Particulate Filters', 'mt-dc8-3', 1)) WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0010308';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010308', 'beginner', '[{"id":"dc8-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Unplug the vacuum before opening it. Open it inside the contained work area, and do not shake or blow out a used filter.","severity":"high","display_order":0},{"id":"dc8-b-bg","type":"text","title":"Background/Need-to-Know","content":"A full bag or clogged filter reduces suction, so dust escapes from the tool. Check suction before starting and during demolition and cutting. Change the bag or filter at the interval in the vacuum manual or sooner if suction drops.","display_order":1},{"id":"dc8-b-ins","type":"text","title":"Instructions","content":"1. Before starting dusty work, run the vacuum briefly to check its suction.\n2. During demolition and cutting, stop the tool whenever suction drops or dust becomes visible around it.\n3. Unplug the vacuum and open it inside the contained area.\n4. Seal the used bag, place it directly into a contractor trash bag, and seal that bag.\n5. Replace a clogged filter with the filter specified for the vacuum, or clean it only by the method the vacuum manual allows.\n6. Install a new bag, close the vacuum, and run it to confirm that suction has returned.","display_order":2},{"id":"dc8-b-er","type":"text","title":"Error-Recovery","content":"If suction remains weak after changing the bag and filter, unplug the vacuum and check the hose, adapter, and shroud for blockages.\nIf dust spills while changing a bag, vacuum the spill with a HEPA vacuum once it is reassembled; do not sweep it.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010308', 'intermediate', '[{"id":"dc8-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Unplug the vacuum before opening it. Open it inside the contained work area, and do not shake or blow out a used filter.","severity":"high","display_order":0},{"id":"dc8-i-bg","type":"text","title":"Background/Need-to-Know","content":"A full bag or clogged filter reduces suction, so dust escapes from the tool. Check suction before starting and during demolition and cutting. Change the bag or filter at the interval in the vacuum manual or sooner if suction drops.","display_order":1},{"id":"dc8-i-ins","type":"text","title":"Instructions","content":"1. Check vacuum suction before starting and during dusty work.\n2. When suction drops or the manual''s service interval is reached, stop and unplug the vacuum.\n3. Inside containment, seal and bag the used bag or filter and install the specified replacement.\n4. Close the vacuum and confirm that suction has returned.","display_order":2},{"id":"dc8-i-er","type":"text","title":"Error-Recovery","content":"If suction remains weak after changing the bag and filter, unplug the vacuum and check the hose, adapter, and shroud for blockages.\nIf dust spills while changing a bag, vacuum the spill with a HEPA vacuum once it is reassembled; do not sweep it.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0010308', 'advanced', '[{"id":"dc8-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Unplug the vacuum before opening it. Open it inside the contained work area, and do not shake or blow out a used filter.","severity":"high","display_order":0},{"id":"dc8-a-bg","type":"text","title":"Background/Need-to-Know","content":"A full bag or clogged filter reduces suction, so dust escapes from the tool. Check suction before starting and during demolition and cutting. Change the bag or filter at the interval in the vacuum manual or sooner if suction drops.","display_order":1},{"id":"dc8-a-ins","type":"text","title":"Instructions","content":"1. Monitor suction before and during dusty work.\n2. Service the unplugged vacuum inside containment at the manual''s interval or when suction drops, sealing used bags and filters immediately.\n3. Verify restored suction before resuming work.","display_order":2},{"id":"dc8-a-er","type":"text","title":"Error-Recovery","content":"If suction remains weak after changing the bag and filter, unplug the vacuum and check the hose, adapter, and shroud for blockages.\nIf dust spills while changing a bag, vacuum the spill with a HEPA vacuum once it is reassembled; do not sweep it.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040101') THEN
    RAISE EXCEPTION 'Missing step e4e4e104-1a7e-4c1d-9f03-e4e4e1040101';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-td1-1","name":"Tile area isolated","description":"The tile demolition area is sealed and the HVAC system is off before any tile is broken.","type":"safety","requirement":"The tile demolition area is sealed and the HVAC system is off before any tile is broken.","qualityChecks":"Visual inspection: check all openings and vents in the tile area and confirm the HVAC system remains off.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-td1","name":"Containment readiness","type":"process","description":"Demolition should not start until containment is complete.","required":true,"targetValue":"All openings sealed and HVAC off"}]'::jsonb
  WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040101';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('HEPA Vacuum', 'tl-td1-0'), pg_temp.s5_tool('Safety Goggles', 'tl-td1-1'), pg_temp.s5_tool('Safety Glasses', 'tl-td1-1-alt', 'tl-td1-1'), pg_temp.s5_tool('Utility Knife', 'tl-td1-2'), pg_temp.s5_tool('Scissors', 'tl-td1-2-alt', 'tl-td1-2')), materials = jsonb_build_array(pg_temp.s5_mat('Plastic Sheeting', 'mt-td1-0', 1), pg_temp.s5_mat('Painter''s Tape', 'mt-td1-1', 1), pg_temp.s5_mat('N95 Disposable Respirator', 'mt-td1-2', 1)) WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040101';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040101', 'beginner', '[{"id":"td1-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it.","severity":"high","display_order":0},{"id":"td1-b-bg","type":"text","title":"Background/Need-to-Know","content":"Dust and water during tile removal can damage neighboring floors and finishes. This repeats the shared dust-control setup specifically for the tile floor, so the demolition zone is sealed before any tile is broken. Keep the controls in place through demolition and cutting.","display_order":1},{"id":"td1-b-ins","type":"text","title":"Instructions","content":"1. Confirm that the shared dust-control barriers, entry, and HVAC vent covers are already in place.\n2. Walk the tile demolition area and identify every opening, doorway, and vent that is still uncovered.\n3. Close and seal any remaining openings with plastic and painter''s tape.\n4. Check that the heating, cooling, and fan are off.\n5. Test the HEPA vacuum and respirator, then inspect the perimeter for gaps before breaking tile.","display_order":2},{"id":"td1-b-er","type":"text","title":"Error-Recovery","content":"If any opening or vent is uncovered, finish sealing it before demolition begins.\nIf dust is already visible outside the work area, stop and repair the containment before continuing.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040101', 'intermediate', '[{"id":"td1-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it.","severity":"high","display_order":0},{"id":"td1-i-bg","type":"text","title":"Background/Need-to-Know","content":"Dust and water during tile removal can damage neighboring floors and finishes. This repeats the shared dust-control setup specifically for the tile floor, so the demolition zone is sealed before any tile is broken. Keep the controls in place through demolition and cutting.","display_order":1},{"id":"td1-i-ins","type":"text","title":"Instructions","content":"1. Confirm barriers, entry, and HVAC vent covers are in place.\n2. Seal any remaining openings around the tile area.\n3. Confirm the HVAC system is off, then check vacuum suction, respirator fit, and the barrier perimeter.","display_order":2},{"id":"td1-i-er","type":"text","title":"Error-Recovery","content":"If any opening or vent is uncovered, finish sealing it before demolition begins.\nIf dust is already visible outside the work area, stop and repair the containment before continuing.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040101', 'advanced', '[{"id":"td1-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it.","severity":"high","display_order":0},{"id":"td1-a-bg","type":"text","title":"Background/Need-to-Know","content":"Dust and water during tile removal can damage neighboring floors and finishes. This repeats the shared dust-control setup specifically for the tile floor, so the demolition zone is sealed before any tile is broken. Keep the controls in place through demolition and cutting.","display_order":1},{"id":"td1-a-ins","type":"text","title":"Instructions","content":"1. Seal remaining openings around the tile area after confirming shared containment and vent covers.\n2. Verify HVAC shutdown, vacuum suction, respirator fit, and barrier integrity before demolition.","display_order":2},{"id":"td1-a-er","type":"text","title":"Error-Recovery","content":"If any opening or vent is uncovered, finish sealing it before demolition begins.\nIf dust is already visible outside the work area, stop and repair the containment before continuing.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040102') THEN
    RAISE EXCEPTION 'Missing step e4e4e104-1a7e-4c1d-9f03-e4e4e1040102';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-td2-1","name":"Transitions protected","description":"Thresholds and adjoining floors are covered with secured hard protection.","type":"major-aesthetics","requirement":"Thresholds and adjoining floors are covered with secured hard protection.","qualityChecks":"Visual inspection: check every threshold and adjoining floor edge for coverage and secured tape.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-td2","name":"Transition coverage","type":"process","description":"Unprotected thresholds get damaged by debris and tools.","required":true,"targetValue":"All transitions covered and secured"}]'::jsonb
  WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040102';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('Utility Knife', 'tl-td2-0'), pg_temp.s5_tool('Scissors', 'tl-td2-0-alt', 'tl-td2-0'), pg_temp.s5_tool('Tape Measure', 'tl-td2-1'), pg_temp.s5_tool('Digital Tape Measure', 'tl-td2-1-alt', 'tl-td2-1'), pg_temp.s5_tool('HEPA Vacuum', 'tl-td2-2')), materials = jsonb_build_array(pg_temp.s5_mat('Hardboard', 'mt-td2-0', 2), pg_temp.s5_mat('Painter''s Tape', 'mt-td2-1', 1), pg_temp.s5_mat('Floor Protection Paper', 'mt-td2-2', 1)) WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040102';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040102', 'beginner', '[{"id":"td2-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Tape all edges of hard protection so carts and boots cannot catch an edge.","severity":"high","display_order":0},{"id":"td2-b-bg","type":"text","title":"Background/Need-to-Know","content":"Broken tile and tools can scar adjoining floors and door thresholds. Hard protection at transitions keeps that damage from happening while tile is removed.","display_order":1},{"id":"td2-b-ins","type":"text","title":"Instructions","content":"1. Vacuum grit from door thresholds and adjoining floors next to the tile area.\n2. Cut protective board or rigid sheets to cover each threshold and a strip of the adjoining floor.\n3. Lay the hard protection so it fully covers the threshold and overlaps the protected route.\n4. Tape the edges with painter''s tape so the protection cannot slide.\n5. Walk a loaded debris container across each protected transition and confirm nothing shifts.","display_order":2},{"id":"td2-b-er","type":"text","title":"Error-Recovery","content":"If protection slides or cracks under a load, replace it with thicker board and retape the edges.\nIf an adjoining finish is scratched, stop hauling across that transition until the protection is repaired.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040102', 'intermediate', '[{"id":"td2-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Tape all edges of hard protection so carts and boots cannot catch an edge.","severity":"high","display_order":0},{"id":"td2-i-bg","type":"text","title":"Background/Need-to-Know","content":"Broken tile and tools can scar adjoining floors and door thresholds. Hard protection at transitions keeps that damage from happening while tile is removed.","display_order":1},{"id":"td2-i-ins","type":"text","title":"Instructions","content":"1. Vacuum grit from thresholds and adjoining floors.\n2. Cut and lay hard protection over each transition.\n3. Tape edges and test each transition with a loaded debris container.","display_order":2},{"id":"td2-i-er","type":"text","title":"Error-Recovery","content":"If protection slides or cracks under a load, replace it with thicker board and retape the edges.\nIf an adjoining finish is scratched, stop hauling across that transition until the protection is repaired.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040102', 'advanced', '[{"id":"td2-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Tape all edges of hard protection so carts and boots cannot catch an edge.","severity":"high","display_order":0},{"id":"td2-a-bg","type":"text","title":"Background/Need-to-Know","content":"Broken tile and tools can scar adjoining floors and door thresholds. Hard protection at transitions keeps that damage from happening while tile is removed.","display_order":1},{"id":"td2-a-ins","type":"text","title":"Instructions","content":"1. Lay and tape hard protection over thresholds and adjoining floors.\n2. Test each protected transition under load before demolition.","display_order":2},{"id":"td2-a-er","type":"text","title":"Error-Recovery","content":"If protection slides or cracks under a load, replace it with thicker board and retape the edges.\nIf an adjoining finish is scratched, stop hauling across that transition until the protection is repaired.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040103') THEN
    RAISE EXCEPTION 'Missing step e4e4e104-1a7e-4c1d-9f03-e4e4e1040103';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Intermediate',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-td3-1","name":"Field tile removed","description":"Field tile is lifted without damaging finished walls or cabinets.","type":"performance-durability","requirement":"Field tile is lifted without damaging finished walls or cabinets.","qualityChecks":"Visual inspection: the field is free of tile, and finished walls and cabinets show no new damage from levers or tools.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-td3","name":"Removal method","type":"process","description":"Levering against finished surfaces damages the room.","required":true,"targetValue":"No levering against finished walls or cabinets"}]'::jsonb
  WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040103';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('Hammer', 'tl-td3-0'), pg_temp.s5_tool('Claw Hammer', 'tl-td3-0-alt', 'tl-td3-0'), pg_temp.s5_tool('Cold Chisel', 'tl-td3-1'), pg_temp.s5_tool('Floor Scraper', 'tl-td3-2'), pg_temp.s5_tool('Pry Bar', 'tl-td3-2-alt', 'tl-td3-2'), pg_temp.s5_tool('HEPA Vacuum', 'tl-td3-3'), pg_temp.s5_tool('Half-Face Respirator', 'tl-td3-4'), pg_temp.s5_tool('Full-Face Respirator', 'tl-td3-4-alt', 'tl-td3-4'), pg_temp.s5_tool('Safety Goggles', 'tl-td3-5'), pg_temp.s5_tool('Safety Glasses', 'tl-td3-5-alt', 'tl-td3-5'), pg_temp.s5_tool('Cut-Resistant Work Gloves', 'tl-td3-6'), pg_temp.s5_tool('Leather Work Gloves', 'tl-td3-6-alt', 'tl-td3-6'), pg_temp.s5_tool('Hearing Protection', 'tl-td3-7'), pg_temp.s5_tool('Hearing Protection Earmuffs', 'tl-td3-7-alt', 'tl-td3-7'), pg_temp.s5_tool('Knee Pads', 'tl-td3-8')), materials = jsonb_build_array(pg_temp.s5_mat('Contractor Trash Bag', 'mt-td3-0', 4), pg_temp.s5_mat('Trash Bags', 'mt-td3-0-alt', 4, 'mt-td3-0'), pg_temp.s5_mat('P100 Particulate Filters', 'mt-td3-1', 1), pg_temp.s5_mat('Disposable Coveralls', 'mt-td3-2', 1)) WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040103';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040103', 'beginner', '[{"id":"td3-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Wear safety goggles, hearing protection, and cut-resistant gloves. Keep the chisel edge angled away from your body. Never strike a damaged chisel or hammer.","severity":"high","display_order":0},{"id":"td3-b-bg","type":"text","title":"Background/Need-to-Know","content":"Tile removal is loud, dusty, and messy. The old floor will look worse before the new floor can go in. The room looks usable again after the new tile is set and grouted. Keep dust controls running while you break and strip the field.","display_order":1},{"id":"td3-b-ins","type":"text","title":"Instructions","content":"1. Put on your respirator, goggles, hearing protection, gloves, and knee pads, and start the HEPA vacuum if it is capturing dust nearby.\n2. Starting at a grout joint, chip or pry the first tiles free without levering against finished walls or cabinets.\n3. Work across the field in small sections, lifting broken pieces into a contractor bag as soon as they come free.\n4. Keep the vacuum running and lightly mist heavy debris if dust becomes visible.\n5. Stop at walls, fixtures, and floor openings without prying against finished surfaces.\n6. When a section is clear of tile, bag the debris and vacuum the exposed bed before moving on.","display_order":2},{"id":"td3-b-er","type":"text","title":"Error-Recovery","content":"If a tile will not release, score the grout around it and try a shallower chisel angle instead of forcing a pry against the wall.\nIf dust escapes the containment, stop, restore suction and barriers, and clean the escaped dust before continuing.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040103', 'intermediate', '[{"id":"td3-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Wear safety goggles, hearing protection, and cut-resistant gloves. Keep the chisel edge angled away from your body. Never strike a damaged chisel or hammer.","severity":"high","display_order":0},{"id":"td3-i-bg","type":"text","title":"Background/Need-to-Know","content":"Tile removal is loud, dusty, and messy. The old floor will look worse before the new floor can go in. The room looks usable again after the new tile is set and grouted. Keep dust controls running while you break and strip the field.","display_order":1},{"id":"td3-i-ins","type":"text","title":"Instructions","content":"1. Put on PPE and start dust capture.\n2. Break and lift tile from a grout joint, working in sections without levering against finished surfaces.\n3. Bag debris as it is removed and vacuum each cleared section.","display_order":2},{"id":"td3-i-er","type":"text","title":"Error-Recovery","content":"If a tile will not release, score the grout around it and try a shallower chisel angle instead of forcing a pry against the wall.\nIf dust escapes the containment, stop, restore suction and barriers, and clean the escaped dust before continuing.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040103', 'advanced', '[{"id":"td3-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Wear safety goggles, hearing protection, and cut-resistant gloves. Keep the chisel edge angled away from your body. Never strike a damaged chisel or hammer.","severity":"high","display_order":0},{"id":"td3-a-bg","type":"text","title":"Background/Need-to-Know","content":"Tile removal is loud, dusty, and messy. The old floor will look worse before the new floor can go in. The room looks usable again after the new tile is set and grouted. Keep dust controls running while you break and strip the field.","display_order":1},{"id":"td3-a-ins","type":"text","title":"Instructions","content":"1. Break and strip field tile in sections with PPE and dust capture in place.\n2. Bag debris immediately and vacuum the cleared bed before advancing.","display_order":2},{"id":"td3-a-er","type":"text","title":"Error-Recovery","content":"If a tile will not release, score the grout around it and try a shallower chisel angle instead of forcing a pry against the wall.\nIf dust escapes the containment, stop, restore suction and barriers, and clean the escaped dust before continuing.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040104') THEN
    RAISE EXCEPTION 'Missing step e4e4e104-1a7e-4c1d-9f03-e4e4e1040104';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Intermediate',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-td4-1","name":"Bed removed to substrate","description":"Mortar or thinset is removed to sound substrate without gouging.","type":"performance-durability","requirement":"Mortar or thinset is removed to sound substrate without gouging.","qualityChecks":"Visual inspection: the bed is gone and the substrate is not torn, splintered, or cracked by the removal tools.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-td4","name":"Substrate condition","type":"process","description":"Gouging the substrate creates low spots that later prep must repair.","required":true,"targetValue":"Sound substrate with no new gouges"}]'::jsonb
  WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040104';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('Floor Scraper', 'tl-td4-0'), pg_temp.s5_tool('Cold Chisel', 'tl-td4-1'), pg_temp.s5_tool('Hammer', 'tl-td4-2'), pg_temp.s5_tool('Claw Hammer', 'tl-td4-2-alt', 'tl-td4-2'), pg_temp.s5_tool('Angle Grinder', 'tl-td4-3'), pg_temp.s5_tool('HEPA Vacuum', 'tl-td4-4'), pg_temp.s5_tool('Half-Face Respirator', 'tl-td4-5'), pg_temp.s5_tool('Full-Face Respirator', 'tl-td4-5-alt', 'tl-td4-5'), pg_temp.s5_tool('Safety Goggles', 'tl-td4-6'), pg_temp.s5_tool('Safety Glasses', 'tl-td4-6-alt', 'tl-td4-6'), pg_temp.s5_tool('Cut-Resistant Work Gloves', 'tl-td4-7'), pg_temp.s5_tool('Leather Work Gloves', 'tl-td4-7-alt', 'tl-td4-7'), pg_temp.s5_tool('Hearing Protection', 'tl-td4-8'), pg_temp.s5_tool('Hearing Protection Earmuffs', 'tl-td4-8-alt', 'tl-td4-8'), pg_temp.s5_tool('Knee Pads', 'tl-td4-9')), materials = jsonb_build_array(pg_temp.s5_mat('Contractor Trash Bag', 'mt-td4-0', 4), pg_temp.s5_mat('Trash Bags', 'mt-td4-0-alt', 4, 'mt-td4-0'), pg_temp.s5_mat('P100 Particulate Filters', 'mt-td4-1', 1), pg_temp.s5_mat('Disposable Coveralls', 'mt-td4-2', 1)) WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040104';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040104', 'beginner', '[{"id":"td4-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. If you grind mortar or thinset, use a shrouded grinder with HEPA capture. Do not dry-grind open to the room.","severity":"high","display_order":0},{"id":"td4-b-bg","type":"text","title":"Background/Need-to-Know","content":"Leftover mortar and thinset prevent the new underlayment from bonding and keep the floor from sitting flat. Remove the old bed down to sound substrate before hauling debris out. The substrate remains exposed until the next prep step.","display_order":1},{"id":"td4-b-ins","type":"text","title":"Instructions","content":"1. Keep PPE and dust capture in place.\n2. Scrape remaining mortar or thinset with the floor scraper, working in the direction that lifts ridges rather than gouging the substrate.\n3. Use a chisel or, where needed, a shrouded grinder with HEPA capture for stubborn ridges.\n4. Stop scraping if the substrate begins to splinter or crack.\n5. Vacuum the scraped material as you go and bag it immediately.\n6. Check the exposed substrate for remaining high ridges before leaving this step.","display_order":2},{"id":"td4-b-er","type":"text","title":"Error-Recovery","content":"If the scraper gouges plywood, stop and switch to a shallower angle or a chisel.\nIf grinding creates visible dust, stop, restore shroud capture and vacuum suction, and do not continue dry grinding open to the room.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040104', 'intermediate', '[{"id":"td4-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. If you grind mortar or thinset, use a shrouded grinder with HEPA capture. Do not dry-grind open to the room.","severity":"high","display_order":0},{"id":"td4-i-bg","type":"text","title":"Background/Need-to-Know","content":"Leftover mortar and thinset prevent the new underlayment from bonding and keep the floor from sitting flat. Remove the old bed down to sound substrate before hauling debris out. The substrate remains exposed until the next prep step.","display_order":1},{"id":"td4-i-ins","type":"text","title":"Instructions","content":"1. Keep PPE and dust capture on.\n2. Scrape mortar or thinset to sound substrate without gouging it.\n3. Use a chisel or shrouded grinder with HEPA capture only where scraping cannot remove ridges.\n4. Vacuum and bag the scrapings, then check the exposed bed.","display_order":2},{"id":"td4-i-er","type":"text","title":"Error-Recovery","content":"If the scraper gouges plywood, stop and switch to a shallower angle or a chisel.\nIf grinding creates visible dust, stop, restore shroud capture and vacuum suction, and do not continue dry grinding open to the room.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040104', 'advanced', '[{"id":"td4-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. If you grind mortar or thinset, use a shrouded grinder with HEPA capture. Do not dry-grind open to the room.","severity":"high","display_order":0},{"id":"td4-a-bg","type":"text","title":"Background/Need-to-Know","content":"Leftover mortar and thinset prevent the new underlayment from bonding and keep the floor from sitting flat. Remove the old bed down to sound substrate before hauling debris out. The substrate remains exposed until the next prep step.","display_order":1},{"id":"td4-a-ins","type":"text","title":"Instructions","content":"1. Remove mortar and thinset to sound substrate with dust capture in place.\n2. Vacuum and bag scrapings, and stop if the substrate is being damaged.","display_order":2},{"id":"td4-a-er","type":"text","title":"Error-Recovery","content":"If the scraper gouges plywood, stop and switch to a shallower angle or a chisel.\nIf grinding creates visible dust, stop, restore shroud capture and vacuum suction, and do not continue dry grinding open to the room.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040105') THEN
    RAISE EXCEPTION 'Missing step e4e4e104-1a7e-4c1d-9f03-e4e4e1040105';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-td5-1","name":"Debris hauled out","description":"Sealed debris bags have left the home on the protected route.","type":"safety","requirement":"Sealed debris bags have left the home on the protected route.","qualityChecks":"Visual inspection: the work area is clear of debris bags and the haul route shows no dropped tile or dust.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-td5","name":"Bag weight","type":"process","description":"Overfilled bags tear and cause back strain.","required":true,"targetValue":"Bags filled only to a weight you can carry or wheel safely"}]'::jsonb
  WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040105';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('Wheelbarrow', 'tl-td5-0'), pg_temp.s5_tool('Appliance Dolly', 'tl-td5-0-alt', 'tl-td5-0'), pg_temp.s5_tool('HEPA Vacuum', 'tl-td5-1'), pg_temp.s5_tool('Half-Face Respirator', 'tl-td5-2'), pg_temp.s5_tool('Full-Face Respirator', 'tl-td5-2-alt', 'tl-td5-2'), pg_temp.s5_tool('Safety Goggles', 'tl-td5-3'), pg_temp.s5_tool('Safety Glasses', 'tl-td5-3-alt', 'tl-td5-3'), pg_temp.s5_tool('Cut-Resistant Work Gloves', 'tl-td5-4'), pg_temp.s5_tool('Leather Work Gloves', 'tl-td5-4-alt', 'tl-td5-4')), materials = jsonb_build_array(pg_temp.s5_mat('Contractor Trash Bag', 'mt-td5-0', 6), pg_temp.s5_mat('Trash Bags', 'mt-td5-0-alt', 6, 'mt-td5-0'), pg_temp.s5_mat('Shoe Covers', 'mt-td5-1', 1)) WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040105';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040105', 'beginner', '[{"id":"td5-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Lift with your legs, not your back. Do not overfill bags; broken tile is heavy. Follow local disposal rules for construction debris.","severity":"high","display_order":0},{"id":"td5-b-bg","type":"text","title":"Background/Need-to-Know","content":"Tile and mortar debris cannot stay in the work area, because it damages protection and spreads dust. Haul debris out on the protected route and keep bags sealed until they leave the home.","display_order":1},{"id":"td5-b-ins","type":"text","title":"Instructions","content":"1. Seal contractor bags while they are still inside the containment.\n2. Carry bags along the protected route, or load them onto a cart or wheelbarrow if the bags are heavy.\n3. Wipe or vacuum dust from the outside of each bag before it leaves the work area.\n4. Place the bags in the approved outdoor debris container or disposal site.\n5. Return through the entry, close it, and check the route for dropped debris or dust.","display_order":2},{"id":"td5-b-er","type":"text","title":"Error-Recovery","content":"If a bag tears, stop, place it inside a second bag, and vacuum the spilled debris before continuing.\nIf the route shows dust, vacuum it with a HEPA vacuum and repair the floor protection.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040105', 'intermediate', '[{"id":"td5-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Lift with your legs, not your back. Do not overfill bags; broken tile is heavy. Follow local disposal rules for construction debris.","severity":"high","display_order":0},{"id":"td5-i-bg","type":"text","title":"Background/Need-to-Know","content":"Tile and mortar debris cannot stay in the work area, because it damages protection and spreads dust. Haul debris out on the protected route and keep bags sealed until they leave the home.","display_order":1},{"id":"td5-i-ins","type":"text","title":"Instructions","content":"1. Seal bags inside containment.\n2. Carry or wheel bags out on the protected route.\n3. Clean the outside of bags before leaving, then dispose of them according to local rules.\n4. Check the route for dropped debris.","display_order":2},{"id":"td5-i-er","type":"text","title":"Error-Recovery","content":"If a bag tears, stop, place it inside a second bag, and vacuum the spilled debris before continuing.\nIf the route shows dust, vacuum it with a HEPA vacuum and repair the floor protection.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040105', 'advanced', '[{"id":"td5-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Lift with your legs, not your back. Do not overfill bags; broken tile is heavy. Follow local disposal rules for construction debris.","severity":"high","display_order":0},{"id":"td5-a-bg","type":"text","title":"Background/Need-to-Know","content":"Tile and mortar debris cannot stay in the work area, because it damages protection and spreads dust. Haul debris out on the protected route and keep bags sealed until they leave the home.","display_order":1},{"id":"td5-a-ins","type":"text","title":"Instructions","content":"1. Seal and haul debris out on the protected route.\n2. Dispose of bags according to local rules and inspect the route for dropped debris.","display_order":2},{"id":"td5-a-er","type":"text","title":"Error-Recovery","content":"If a bag tears, stop, place it inside a second bag, and vacuum the spilled debris before continuing.\nIf the route shows dust, vacuum it with a HEPA vacuum and repair the floor protection.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040106') THEN
    RAISE EXCEPTION 'Missing step e4e4e104-1a7e-4c1d-9f03-e4e4e1040106';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'quality_control_non_scaled',
    outputs = '[{"id":"out-td6-1","name":"Substrate vacuumed clean","description":"Loose debris and dust are removed from the exposed substrate.","type":"performance-durability","requirement":"Loose debris and dust are removed from the exposed substrate.","qualityChecks":"Visual inspection: a gloved hand wiped across the substrate shows no transferable dust or debris.","mustGetRight":true},{"id":"out-td6-2","name":"Substrate condition recorded","description":"Cracks, moisture signs, and remaining high spots are documented for the next step.","type":"performance-durability","requirement":"Cracks, moisture signs, and remaining high spots are documented for the next step.","qualityChecks":"Visual inspection: inspect the whole field under raking light and record findings before covering the floor.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-td6","name":"Cleanliness","type":"process","description":"Dust left on the substrate weakens later bonds.","required":true,"targetValue":"No transferable dust or debris"}]'::jsonb
  WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040106';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('HEPA Vacuum', 'tl-td6-0'), pg_temp.s5_tool('Broom and Dustpan', 'tl-td6-1'), pg_temp.s5_tool('Push Broom', 'tl-td6-1-alt', 'tl-td6-1'), pg_temp.s5_tool('Flashlight', 'tl-td6-2'), pg_temp.s5_tool('Portable Work Light', 'tl-td6-2-alt', 'tl-td6-2'), pg_temp.s5_tool('Carpenter Pencil', 'tl-td6-3'), pg_temp.s5_tool('Permanent Marker', 'tl-td6-3-alt', 'tl-td6-3'), pg_temp.s5_tool('Half-Face Respirator', 'tl-td6-4'), pg_temp.s5_tool('Full-Face Respirator', 'tl-td6-4-alt', 'tl-td6-4'), pg_temp.s5_tool('Safety Goggles', 'tl-td6-5'), pg_temp.s5_tool('Safety Glasses', 'tl-td6-5-alt', 'tl-td6-5'), pg_temp.s5_tool('Knee Pads', 'tl-td6-6')), materials = jsonb_build_array(pg_temp.s5_mat('Microfiber Cloths', 'mt-td6-0', 1), pg_temp.s5_mat('N95 Disposable Respirator', 'mt-td6-1', 1)) WHERE id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040106';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040106', 'beginner', '[{"id":"td6-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Do not dry sweep remaining powder. Vacuum first.","severity":"high","display_order":0},{"id":"td6-b-bg","type":"text","title":"Background/Need-to-Know","content":"The next trade needs a clean, visible substrate. Sweeping and vacuuming also lets you see cracks, moisture stains, and high spots before any new prep starts.","display_order":1},{"id":"td6-b-ins","type":"text","title":"Instructions","content":"1. Vacuum the exposed substrate with a HEPA vacuum, including edges, corners, and floor openings.\n2. Use a stiff broom only for larger pieces, then vacuum again.\n3. Shine a light across the floor to find leftover ridges, cracks, soft spots, and moisture stains.\n4. Mark any cracks, soft spots, or moisture concerns on the floor or in your notes.\n5. Do not cover the substrate until those findings are recorded.","display_order":2},{"id":"td6-b-er","type":"text","title":"Error-Recovery","content":"If vacuuming leaves a dusty film, replace or clean the vacuum filter and vacuum again.\nIf you find soft or wet areas, stop and address them in the subfloor repair work before underlayment.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040106', 'intermediate', '[{"id":"td6-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Do not dry sweep remaining powder. Vacuum first.","severity":"high","display_order":0},{"id":"td6-i-bg","type":"text","title":"Background/Need-to-Know","content":"The next trade needs a clean, visible substrate. Sweeping and vacuuming also lets you see cracks, moisture stains, and high spots before any new prep starts.","display_order":1},{"id":"td6-i-ins","type":"text","title":"Instructions","content":"1. Vacuum the substrate, including edges and corners.\n2. Inspect under a light for ridges, cracks, soft spots, and moisture stains.\n3. Record findings before any covering work starts.","display_order":2},{"id":"td6-i-er","type":"text","title":"Error-Recovery","content":"If vacuuming leaves a dusty film, replace or clean the vacuum filter and vacuum again.\nIf you find soft or wet areas, stop and address them in the subfloor repair work before underlayment.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('e4e4e104-1a7e-4c1d-9f03-e4e4e1040106', 'advanced', '[{"id":"td6-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. If you find old vinyl, sheet flooring, or black adhesive that may contain asbestos, or painted material in a home built before 1978 that may contain lead, stop and have the material tested before disturbing it. Do not dry sweep remaining powder. Vacuum first.","severity":"high","display_order":0},{"id":"td6-a-bg","type":"text","title":"Background/Need-to-Know","content":"The next trade needs a clean, visible substrate. Sweeping and vacuuming also lets you see cracks, moisture stains, and high spots before any new prep starts.","display_order":1},{"id":"td6-a-ins","type":"text","title":"Instructions","content":"1. Vacuum the substrate thoroughly and inspect it under a light.\n2. Record cracks, soft spots, moisture stains, and remaining ridges before the next prep step.","display_order":2},{"id":"td6-a-er","type":"text","title":"Error-Recovery","content":"If vacuuming leaves a dusty film, replace or clean the vacuum filter and vacuum again.\nIf you find soft or wet areas, stop and address them in the subfloor repair work before underlayment.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0050101') THEN
    RAISE EXCEPTION 'Missing step d057c001-1a7e-4c1d-9f03-d057c0050101';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'prime',
    outputs = '[{"id":"out-tc1-1","name":"Barriers and covers removed","description":"Surface covers and barrier sheeting are down, folded inward, and bagged.","type":"performance-durability","requirement":"Surface covers and barrier sheeting are down, folded inward, and bagged.","qualityChecks":"Visual inspection: covers are gone except vent covers and the entry, and used plastic is bagged.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-tc1","name":"Finish cure","type":"process","description":"Removing containment before cure lets dust settle on unfinished joints.","required":true,"targetValue":"Cure times on grout, sealer, and caulk labels completed"}]'::jsonb
  WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0050101';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('HEPA Vacuum', 'tl-tc1-0'), pg_temp.s5_tool('Utility Knife', 'tl-tc1-1'), pg_temp.s5_tool('Scissors', 'tl-tc1-1-alt', 'tl-tc1-1'), pg_temp.s5_tool('Half-Face Respirator', 'tl-tc1-2'), pg_temp.s5_tool('Full-Face Respirator', 'tl-tc1-2-alt', 'tl-tc1-2'), pg_temp.s5_tool('Safety Goggles', 'tl-tc1-3'), pg_temp.s5_tool('Safety Glasses', 'tl-tc1-3-alt', 'tl-tc1-3')), materials = jsonb_build_array(pg_temp.s5_mat('Contractor Trash Bag', 'mt-tc1-0', 3), pg_temp.s5_mat('Trash Bags', 'mt-tc1-0-alt', 3, 'mt-tc1-0'), pg_temp.s5_mat('N95 Disposable Respirator', 'mt-tc1-1', 1), pg_temp.s5_mat('Microfiber Cloths', 'mt-tc1-2', 2)) WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0050101';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0050101', 'beginner', '[{"id":"tc1-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Let the grout, sealer, and caulk finish curing before taking down barriers. Do not walk on or clean the new floor until the product instructions allow it.","severity":"high","display_order":0},{"id":"tc1-b-bg","type":"text","title":"Background/Need-to-Know","content":"Barriers and covers are still holding construction dust after the floor is finished. Removing them too early lets that dust settle onto the new floor. Start teardown only after the floor finish and joints have cured as their product instructions require.","display_order":1},{"id":"tc1-b-ins","type":"text","title":"Instructions","content":"1. Confirm that grout, sealer, and caulk have cured for the time listed on their product labels.\n2. Put on a respirator and safety glasses before disturbing any remaining dust.\n3. Vacuum plastic, barrier tape, and covers with a HEPA vacuum before peeling them.\n4. Start at the top of each cover and peel downward so dust falls into the vacuum or onto a drop cloth.\n5. Fold used plastic inward so dust stays inside, and place it in a contractor bag.\n6. Leave the HVAC vent covers and the entry barrier until the floor and surfaces have been vacuumed.","display_order":2},{"id":"tc1-b-er","type":"text","title":"Error-Recovery","content":"If tape leaves residue, wipe it with a cloth dampened with water or a cleaner that is safe for that finish.\nIf dust falls onto the new floor, vacuum it immediately; do not grind it in by walking.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0050101', 'intermediate', '[{"id":"tc1-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Let the grout, sealer, and caulk finish curing before taking down barriers. Do not walk on or clean the new floor until the product instructions allow it.","severity":"high","display_order":0},{"id":"tc1-i-bg","type":"text","title":"Background/Need-to-Know","content":"Barriers and covers are still holding construction dust after the floor is finished. Removing them too early lets that dust settle onto the new floor. Start teardown only after the floor finish and joints have cured as their product instructions require.","display_order":1},{"id":"tc1-i-ins","type":"text","title":"Instructions","content":"1. Confirm the floor finishes have cured as their labels require.\n2. Vacuum covers and tape, then peel from the top down.\n3. Fold used plastic inward and bag it, leaving vent covers and the entry barrier in place.","display_order":2},{"id":"tc1-i-er","type":"text","title":"Error-Recovery","content":"If tape leaves residue, wipe it with a cloth dampened with water or a cleaner that is safe for that finish.\nIf dust falls onto the new floor, vacuum it immediately; do not grind it in by walking.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0050101', 'advanced', '[{"id":"tc1-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Let the grout, sealer, and caulk finish curing before taking down barriers. Do not walk on or clean the new floor until the product instructions allow it.","severity":"high","display_order":0},{"id":"tc1-a-bg","type":"text","title":"Background/Need-to-Know","content":"Barriers and covers are still holding construction dust after the floor is finished. Removing them too early lets that dust settle onto the new floor. Start teardown only after the floor finish and joints have cured as their product instructions require.","display_order":1},{"id":"tc1-a-ins","type":"text","title":"Instructions","content":"1. After the floor finishes cure, vacuum and remove surface covers and barrier tape from the top down.\n2. Bag used plastic, keeping vent covers and the entry barrier in place until vacuuming is complete.","display_order":2},{"id":"tc1-a-er","type":"text","title":"Error-Recovery","content":"If tape leaves residue, wipe it with a cloth dampened with water or a cleaner that is safe for that finish.\nIf dust falls onto the new floor, vacuum it immediately; do not grind it in by walking.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0050102') THEN
    RAISE EXCEPTION 'Missing step d057c001-1a7e-4c1d-9f03-d057c0050102';
  END IF;
  UPDATE public.operation_steps SET
    skill_level = 'Beginner',
    number_of_workers = 1,
    step_type = 'quality_control_non_scaled',
    outputs = '[{"id":"out-tc2-1","name":"Room vacuumed and wiped","description":"Remaining construction dust is removed from surfaces and the new floor.","type":"performance-durability","requirement":"Remaining construction dust is removed from surfaces and the new floor.","qualityChecks":"Visual inspection: raking light and a white cloth wipe on ledges and the floor show no remaining dust film.","mustGetRight":true},{"id":"out-tc2-2","name":"HVAC restored","description":"Vent covers are removed and the heating and cooling system is restored.","type":"safety","requirement":"Vent covers are removed and the heating and cooling system is restored.","qualityChecks":"Short functional test: uncover the vents, restore the recorded settings, and confirm the system starts without dust blowing from the vents.","mustGetRight":true}]'::jsonb,
    process_variables = '[{"id":"pv-tc2","name":"Final dust","type":"process","description":"Dust left on vents is blown back into the room when the system starts.","required":true,"targetValue":"No visible dust on vents or surrounding surfaces"}]'::jsonb
  WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0050102';
  UPDATE public.operation_steps SET tools = jsonb_build_array(pg_temp.s5_tool('HEPA Vacuum', 'tl-tc2-0'), pg_temp.s5_tool('Broom and Dustpan', 'tl-tc2-1'), pg_temp.s5_tool('Half-Face Respirator', 'tl-tc2-2'), pg_temp.s5_tool('Full-Face Respirator', 'tl-tc2-2-alt', 'tl-tc2-2'), pg_temp.s5_tool('Safety Goggles', 'tl-tc2-3'), pg_temp.s5_tool('Safety Glasses', 'tl-tc2-3-alt', 'tl-tc2-3')), materials = jsonb_build_array(pg_temp.s5_mat('Microfiber Cloths', 'mt-tc2-0', 4), pg_temp.s5_mat('Contractor Trash Bag', 'mt-tc2-1', 2), pg_temp.s5_mat('Trash Bags', 'mt-tc2-1-alt', 2, 'mt-tc2-1'), pg_temp.s5_mat('N95 Disposable Respirator', 'mt-tc2-2', 1)) WHERE id = 'd057c001-1a7e-4c1d-9f03-d057c0050102';
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0050102', 'beginner', '[{"id":"tc2-b-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Keep the HVAC system off until the vents are uncovered and the surrounding area is vacuumed.","severity":"high","display_order":0},{"id":"tc2-b-bg","type":"text","title":"Background/Need-to-Know","content":"Fine dust remains after the big covers come down, especially on ledges, vents, and the new floor. HEPA vacuuming captures that dust instead of pushing it around. The last check is that no visible dust remains and the HVAC vents can be safely uncovered.","display_order":1},{"id":"tc2-b-ins","type":"text","title":"Instructions","content":"1. Vacuum remaining walls, ledges, window sills, cabinet tops, and the new floor with a HEPA vacuum.\n2. Wipe remaining film from hard surfaces with a damp microfiber cloth, turning the cloth as it loads.\n3. Remove the HVAC vent covers last, then vacuum the vent faces and the surfaces around them.\n4. Turn the HVAC system back on using the thermostat settings you recorded during setup.\n5. Walk the room and the former entry path looking for leftover tape, dust, and debris.\n6. Remove shoe covers and open the work area only after the room is clean.","display_order":2},{"id":"tc2-b-er","type":"text","title":"Error-Recovery","content":"If a cloth leaves streaks, use a clean cloth and a cleaner that the surface manufacturer allows.\nIf dust reappears after the HVAC starts, turn the system off again and vacuum the vents and nearby surfaces.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0050102', 'intermediate', '[{"id":"tc2-i-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Keep the HVAC system off until the vents are uncovered and the surrounding area is vacuumed.","severity":"high","display_order":0},{"id":"tc2-i-bg","type":"text","title":"Background/Need-to-Know","content":"Fine dust remains after the big covers come down, especially on ledges, vents, and the new floor. HEPA vacuuming captures that dust instead of pushing it around. The last check is that no visible dust remains and the HVAC vents can be safely uncovered.","display_order":1},{"id":"tc2-i-ins","type":"text","title":"Instructions","content":"1. HEPA vacuum remaining surfaces and the new floor.\n2. Wipe remaining film with damp microfiber cloths.\n3. Uncover HVAC vents last, vacuum around them, and restore the recorded thermostat settings.\n4. Inspect the room and entry path, then reopen the area.","display_order":2},{"id":"tc2-i-er","type":"text","title":"Error-Recovery","content":"If a cloth leaves streaks, use a clean cloth and a cleaner that the surface manufacturer allows.\nIf dust reappears after the HVAC starts, turn the system off again and vacuum the vents and nearby surfaces.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES ('d057c001-1a7e-4c1d-9f03-d057c0050102', 'advanced', '[{"id":"tc2-a-warn","type":"safety-warning","title":"Safety","content":"Breaking, scraping, and cutting tile, mortar, and concrete releases fine dust that can contain crystalline silica, which damages the lungs. Keep children and pets out of the work area. Wear a fitted respirator, seal-check it before starting, and keep it on during cleanup. Do not dry sweep or blow dust with compressed air. Keep the HVAC system off until the vents are uncovered and the surrounding area is vacuumed.","severity":"high","display_order":0},{"id":"tc2-a-bg","type":"text","title":"Background/Need-to-Know","content":"Fine dust remains after the big covers come down, especially on ledges, vents, and the new floor. HEPA vacuuming captures that dust instead of pushing it around. The last check is that no visible dust remains and the HVAC vents can be safely uncovered.","display_order":1},{"id":"tc2-a-ins","type":"text","title":"Instructions","content":"1. HEPA vacuum and wipe remaining surfaces and the new floor.\n2. Uncover vents, restore HVAC settings, and inspect the room before reopening it.","display_order":2},{"id":"tc2-a-er","type":"text","title":"Error-Recovery","content":"If a cloth leaves streaks, use a clean cloth and a cleaner that the surface manufacturer allows.\nIf dust reappears after the HVAC starts, turn the system off again and vacuum the vents and nearby surfaces.","display_order":3}]'::jsonb)
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET content = EXCLUDED.content, updated_at = now();

  UPDATE public.operation_steps SET
    number_of_workers = 1,
    tools = jsonb_build_array(
      pg_temp.s5_tool('HEPA Vacuum','tl-sl-clean-vac'),
      pg_temp.s5_tool('Floor Scraper','tl-sl-clean-scraper'),
      pg_temp.s5_tool('Half-Face Respirator','tl-sl-clean-resp'),
      pg_temp.s5_tool('Full-Face Respirator','tl-sl-clean-resp-alt','tl-sl-clean-resp'),
      pg_temp.s5_tool('Safety Goggles','tl-sl-clean-eye'),
      pg_temp.s5_tool('Broom and Dustpan','tl-sl-clean-broom')
    ),
    materials = jsonb_build_array(
      pg_temp.s5_mat('N95 Disposable Respirator','mt-sl-clean-n95',1),
      pg_temp.s5_mat('Contractor Trash Bag','mt-sl-clean-bag',2)
    )
  WHERE id = 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010101';

  UPDATE public.operation_steps SET
    number_of_workers = 1,
    tools = jsonb_build_array(
      pg_temp.s5_tool('Paint Roller Frame','tl-sl-prime-roller'),
      pg_temp.s5_tool('Paint Roller Tray','tl-sl-prime-tray'),
      pg_temp.s5_tool('Utility Knife','tl-sl-prime-knife'),
      pg_temp.s5_tool('Safety Goggles','tl-sl-prime-eye')
    ),
    materials = jsonb_build_array(
      pg_temp.s5_mat('Self-Leveler Primer','mt-sl-prime',1),
      pg_temp.s5_mat('Foam Board','mt-sl-dam',1),
      pg_temp.s5_mat('Project Plywood','mt-sl-dam-alt',1,'mt-sl-dam'),
      pg_temp.s5_mat('Plastic Sheeting','mt-sl-prime-plastic',1)
    )
  WHERE id = 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010102';

  UPDATE public.operation_steps SET
    number_of_workers = 1,
    tools = jsonb_build_array(
      pg_temp.s5_tool('Bucket','tl-sl-mix-bucket'),
      pg_temp.s5_tool('Measuring Pitcher','tl-sl-mix-pitcher'),
      pg_temp.s5_tool('Mixing Paddle','tl-sl-mix-paddle'),
      pg_temp.s5_tool('Mortar and Grout Mixer','tl-sl-mix-mixer'),
      pg_temp.s5_tool('Safety Goggles','tl-sl-mix-eye'),
      pg_temp.s5_tool('Half-Face Respirator','tl-sl-mix-resp')
    ),
    materials = jsonb_build_array(
      pg_temp.s5_mat('Self-Leveling Underlayment','mt-sl-bags',1),
      pg_temp.s5_mat('P100 Particulate Filters','mt-sl-mix-p100',1)
    )
  WHERE id = 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010103';

  UPDATE public.operation_steps SET
    number_of_workers = 1,
    tools = jsonb_build_array(
      pg_temp.s5_tool('Gauge Rake','tl-sl-spread-rake'),
      pg_temp.s5_tool('Spike Roller','tl-sl-spread-spike'),
      pg_temp.s5_tool('Spiked Shoes','tl-sl-spread-shoes'),
      pg_temp.s5_tool('Safety Goggles','tl-sl-spread-eye')
    ),
    materials = '[]'::jsonb
  WHERE id = 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010104';

  UPDATE public.operation_steps SET
    number_of_workers = 1,
    tools = jsonb_build_array(pg_temp.s5_tool('Do Not Walk Sign','tl-sl-cure-sign')),
    materials = '[]'::jsonb
  WHERE id = 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010105';

  UPDATE public.operation_steps SET
    number_of_workers = 1,
    tools = jsonb_build_array(
      pg_temp.s5_tool('Straightedge','tl-sl-flat-straight'),
      pg_temp.s5_tool('Moisture Meter','tl-sl-flat-moist')
    ),
    materials = '[]'::jsonb
  WHERE id = 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010106';

  v_rake := pg_temp.s5_lib_id('tool', 'Gauge Rake');
  v_shoes := pg_temp.s5_lib_id('tool', 'Spiked Shoes');
  v_slu := pg_temp.s5_lib_id('material', 'Self-Leveling Underlayment');

  SELECT tools, materials INTO v_tools, v_mats
  FROM public.operation_steps WHERE id = '503b28f0-50ba-4038-8c5e-2c4e7e4810e5';
  IF v_tools IS NULL OR jsonb_typeof(v_tools) <> 'array' THEN
    RAISE EXCEPTION 'Flooring holding step tools missing';
  END IF;
  IF v_mats IS NULL OR jsonb_typeof(v_mats) <> 'array' THEN
    RAISE EXCEPTION 'Flooring holding step materials missing';
  END IF;
  SELECT jsonb_agg(e.value) INTO v_tools
  FROM jsonb_array_elements(v_tools) e
  WHERE e.value->>'library_id' IS DISTINCT FROM v_rake
    AND e.value->>'library_id' IS DISTINCT FROM v_shoes;
  SELECT jsonb_agg(e.value) INTO v_mats
  FROM jsonb_array_elements(v_mats) e
  WHERE e.value->>'library_id' IS DISTINCT FROM v_slu;
  IF v_tools IS NULL OR v_mats IS NULL THEN
    RAISE EXCEPTION 'Holding step filter removed every remaining item';
  END IF;
  UPDATE public.operation_steps SET tools = v_tools, materials = v_mats
  WHERE id = '503b28f0-50ba-4038-8c5e-2c4e7e4810e5';

  -- Apply authored quality copy, types, and optional standard citations.
  v_patch := '{"qualityChecks":"Dimensional / flatness measurement: lay an 8 ft or longer straightedge on a 10 ft grid and at doorways; log the gap with a feeler gauge or marked shim; sample every bay and each change of plane."}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-ci-flat' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"type":"performance-durability","qualityChecks":"Sample / frequency check: take one moisture reading per room, or per slab pour, when the product sheet requires a moisture test; attach the selected limit and measured value to the plan."}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-m1c' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"referenceSpecification":"Membrane manufacturer coverage instructions and ANSI A108.5 contact intent"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-tm-cov' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"type":"performance-durability","qualityChecks":"Dimensional / flatness measurement: tape every cut strip at walls and openings; reject any strip under 2 in, or the print minimum if that minimum is stricter."}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-b1a' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"type":"major-aesthetics","description":"Start line and cut sizes are chalked so first-seen walls get cuts at least half a tile, or the stricter plan minimum; selected joint width and movement-joint lines are marked on the substrate.","requirement":"Start line and cut sizes are chalked so first-seen walls get cuts at least half a tile, or the stricter plan minimum; selected joint width and movement-joint lines are marked on the substrate.","qualityChecks":"Dimensional / flatness measurement: dry-lay one full row with spacers; measure both end cuts; rewrite the start line if either cut is under the half-tile or plan minimum.","referenceSpecification":"TCNA EJ171 movement-joint layout"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-i1a' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"type":"performance-durability"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-i2a' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"allowancesByQuality":{"good":"Average mortar contact at least 80% on interior dry floors and 95% in wet areas; at least 85% in any square foot; no void over 2 sq in.","great":"Same coverage floor as Good, with suspect areas lifted and reset before the mortar skins over.","professional":"Same coverage floor as Good, with lift photos logged for each sample."}}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-ts-cov' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"description":"Mortar class matches the tile and substrate: large-and-heavy-tile mortar, or the manufacturer equivalent, when any edge is over 15 in; otherwise the class named for the tile on the bag.","requirement":"Mortar class matches the tile and substrate: large-and-heavy-tile mortar, or the manufacturer equivalent, when any edge is over 15 in; otherwise the class named for the tile on the bag.","qualityChecks":"Visual inspection: confirm the mortar class on the bag against tile size before the first mix; keep the wrong class bags out of the set area.","referenceSpecification":"ANSI A118.15 for large-and-heavy-tile mortar"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-ts-class' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"allowancesByQuality":{"good":"Lippage within 1/32 in plus measured tile warpage for joints from 1/16 in up to under 1/4 in; within 1/16 in plus warpage for joints 1/4 in or wider. Correct while mortar is plastic.","great":"Same lippage floor as Good, checked with fingertip and straightedge every 10-15 tiles while mortar is plastic.","professional":"Same lippage floor as Good, with clipped edges flush under tension before mortar skins."}}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-pl-lip' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"name":"Movement joints left open in bed","description":"Every marked perimeter and field movement joint is free of thinset for the full joint width and continues as a soft joint through the set field.","requirement":"Every marked perimeter and field movement joint is free of thinset for the full joint width and continues as a soft joint through the set field.","qualityChecks":"Visual inspection: inspect every marked soft-joint line after setting; scrape any bridging thinset before cure.","referenceSpecification":"TCNA EJ171"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-pl-ej' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"type":"performance-durability","name":"Coverage sample meets mortar contact limits","allowancesByQuality":{"good":"Lift samples show average contact at least 80% dry / 95% wet, at least 85% in any square foot, no void over 2 sq in, corners supported.","great":"Same coverage floor as Good; lift 1 tile per 50 sq ft plus any suspect area and reset below-limit tiles before skin-over.","professional":"Same coverage floor as Good; photo and location logged for each lift."},"referenceSpecification":"ANSI A108.5 mortar coverage"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-qc1b' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"description":"Every lippage, joint, coverage, or movement-joint failure found in this inspection is corrected and re-verified before the mortar open window closes.","requirement":"Every lippage, joint, coverage, or movement-joint failure found in this inspection is corrected and re-verified before the mortar open window closes.","qualityChecks":"Short functional test: keep a punch list; mark each item corrected with a time stamp before open time expires.","referenceSpecification":"TCNA EJ171 movement joints"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-qc1c' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"name":"Movement joints kept free of grout","description":"Every marked movement joint remains free of cement grout for the full planned width, ready for elastomeric sealant.","requirement":"Every marked movement joint remains free of cement grout for the full planned width, ready for elastomeric sealant.","qualityChecks":"Visual inspection: inspect every soft-joint line before the haze wash; remove any grout intrusion immediately.","referenceSpecification":"TCNA EJ171"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-ag-ej' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"allowancesByQuality":{"good":"Finished lippage within 1/32 in plus measured warpage for joints under 1/4 in.","great":"Finished lippage within the recorded lippage floor; sampled shared edges checked under light.","professional":"Finished lippage within 1/32 in plus measured warpage for joints under 1/4 in; no edge catches a credit card under raking light beyond that limit."}}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-ff1a' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"description":"Every designated movement joint is free of cement grout and filled with the specified elastomeric sealant after cure, continuous wall-to-wall or as marked.","requirement":"Every designated movement joint is free of cement grout and filled with the specified elastomeric sealant after cure, continuous wall-to-wall or as marked.","qualityChecks":"Visual inspection: inspect every soft joint; probe for grout bridges; confirm sealant presence and tooling.","referenceSpecification":"TCNA EJ171"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-ff1c' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"type":"major-aesthetics"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-ff1d' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"qualityChecks":"Visual inspection: wipe or vacuum the pour area and confirm no transferable film remains; mark soft spots for repair before primer."}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-sl-clean' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"qualityChecks":"Visual inspection: look for bare dry spots in the field; test that water or a mock bead does not escape at openings."}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-sl-primer' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"qualityChecks":"Visual inspection: confirm each batch has no dry-powder lumps and that pour fronts knit without cold joints."}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-sl-mix' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"qualityChecks":"Visual inspection: confirm gauge marks and roller passes cover the field without unworked islands."}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-sl-spread' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"qualityChecks":"Visual inspection: confirm the surface shows no traffic marks or dusting from early disturbance."}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-sl-cure' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"qualityChecks":"Dimensional / flatness measurement: for large-format tile with any edge over 15 in, the gap under a 10 ft straightedge is at most 1/8 in; smaller tile uses the limit recorded at assess.","referenceSpecification":"TCNA Handbook flatness for tile size"}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-sl-flat' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;
  v_patch := '{"type":"performance-durability","qualityChecks":"Visual inspection: confirm no pourable underlayment work remains and that subfloor preparation is the next assembly step."}'::jsonb;
  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id IN (v_tile, v_level)
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'id' = 'out-sl-handoff' THEN
        v_item := v_item || v_patch;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    IF v_next IS DISTINCT FROM v_out THEN
      UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
    END IF;
  END LOOP;

  FOR v_step, v_out IN
    SELECT s.id, s.outputs
    FROM public.operation_steps s
    JOIN public.phase_operations o ON o.id = s.operation_id
    JOIN public.project_phases p ON p.id = o.phase_id
    WHERE p.project_id = v_rev
      AND p.is_linked IS NOT TRUE
      AND jsonb_typeof(s.outputs) = 'array'
  LOOP
    v_next := '[]'::jsonb;
    FOR v_i IN 0 .. jsonb_array_length(v_out) - 1 LOOP
      v_item := v_out -> v_i;
      IF v_item ->> 'type' = 'none' THEN
        IF v_item ->> 'id' = 'out-m1a' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-m1b' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-m1c' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-b1a' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-b1b' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-m3a' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-m3b' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-b2a' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-b2b' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-m2a' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-m2b' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-b3a' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-b3b' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-i2a' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-i2b' THEN
          v_item := jsonb_set(v_item, '{type}', '"major-aesthetics"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-i1a' THEN
          v_item := jsonb_set(v_item, '{type}', '"major-aesthetics"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-i1b' THEN
          v_item := jsonb_set(v_item, '{type}', '"major-aesthetics"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-i4a' THEN
          v_item := jsonb_set(v_item, '{type}', '"major-aesthetics"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-i4b' THEN
          v_item := jsonb_set(v_item, '{type}', '"major-aesthetics"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-i3a' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-i3b' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-g3a' THEN
          v_item := jsonb_set(v_item, '{type}', '"major-aesthetics"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-g3b' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-g2a' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-g2b' THEN
          v_item := jsonb_set(v_item, '{type}', '"major-aesthetics"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-g1a' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
        IF v_item ->> 'id' = 'out-g1b' THEN
          v_item := jsonb_set(v_item, '{type}', '"performance-durability"'::jsonb);
        END IF;
      END IF;
      v_next := v_next || jsonb_build_array(v_item);
    END LOOP;
    UPDATE public.operation_steps SET outputs = v_next WHERE id = v_step;
  END LOOP;

  SELECT scheduling_prerequisites INTO v_prereq FROM public.projects WHERE id = v_dust;
  IF v_prereq IS NULL THEN RAISE EXCEPTION 'Dust source prerequisites missing'; END IF;
  UPDATE public.projects SET scheduling_prerequisites = v_prereq || jsonb_build_object(
    'd057c001-1a7e-4c1d-9f02-d057c0010103', jsonb_build_array('d057c001-1a7e-4c1d-9f02-d057c0010101'),
    'd057c001-1a7e-4c1d-9f02-d057c0010102', jsonb_build_array('d057c001-1a7e-4c1d-9f02-d057c0010103'),
    'd057c001-1a7e-4c1d-9f02-d057c0010104', jsonb_build_array('d057c001-1a7e-4c1d-9f02-d057c0010102'),
    'd057c001-1a7e-4c1d-9f02-d057c0050101', jsonb_build_array('ada3689b-fe33-416f-83a5-fad4b208549d'),
    'd057c001-1a7e-4c1d-9f02-d057c0050102', jsonb_build_array('d057c001-1a7e-4c1d-9f02-d057c0050101')
  ) WHERE id = v_dust;

  SELECT scheduling_prerequisites INTO v_prereq FROM public.projects WHERE id = v_demo;
  IF v_prereq IS NULL THEN RAISE EXCEPTION 'Demolition source prerequisites missing'; END IF;
  UPDATE public.projects SET scheduling_prerequisites =
    (v_prereq - 'e4e4e104-1a7e-4c1d-9f02-e4e4e1040101')
    || jsonb_build_object(
      'e4e4e104-1a7e-4c1d-9f02-e4e4e1040102', jsonb_build_array('e4e4e104-1a7e-4c1d-9f02-e4e4e1040101'),
      'e4e4e104-1a7e-4c1d-9f02-e4e4e1040103', jsonb_build_array('e4e4e104-1a7e-4c1d-9f02-e4e4e1040102')
    )
  WHERE id = v_demo;

  SELECT scheduling_prerequisites INTO v_prereq FROM public.projects WHERE id = v_level;
  IF v_prereq IS NULL THEN RAISE EXCEPTION 'Self-leveler source prerequisites missing'; END IF;
  UPDATE public.projects SET scheduling_prerequisites = v_prereq || jsonb_build_object(
    'e1e1e101-1a7e-4c1d-9f02-e1e1e1010102', jsonb_build_array('e1e1e101-1a7e-4c1d-9f02-e1e1e1010101'),
    'e1e1e101-1a7e-4c1d-9f02-e1e1e1010103', jsonb_build_array('e1e1e101-1a7e-4c1d-9f02-e1e1e1010102'),
    'e76bd5ff-f717-41e1-8cdf-63677410e327', jsonb_build_array('d8e1d539-bc9b-4f8b-a9fe-3e1a6a801988')
  ) WHERE id = v_level;

  SELECT scheduling_prerequisites INTO v_prereq FROM public.projects WHERE id = v_tile;
  IF v_prereq IS NULL THEN RAISE EXCEPTION 'Tile template prerequisites missing'; END IF;
  IF v_prereq -> '373adcbf-0a8c-42e9-9bcb-a1b100000001' IS NULL THEN
    RAISE EXCEPTION 'Tile demolition phase prerequisites missing';
  END IF;
  UPDATE public.projects SET scheduling_prerequisites = jsonb_set(
    v_prereq,
    '{373adcbf-0a8c-42e9-9bcb-a1b100000001}',
    (
      SELECT jsonb_agg(DISTINCT x)
      FROM jsonb_array_elements_text(
        (v_prereq -> '373adcbf-0a8c-42e9-9bcb-a1b100000001')
        || jsonb_build_array('5d6f78f8-2a36-4048-abfb-c3ef919c0b26')
      ) x
    )
  ) WHERE id = v_tile;

  UPDATE public.project_phases SET position_value = 2
    WHERE id = 'ba048d95-4404-4b90-ae42-8c503e2f56fe' AND project_id = v_back;
  UPDATE public.project_phases SET position_value = 21
    WHERE id = '0292a144-4f37-4a7f-a75a-2dc22dc2662c' AND project_id = v_back;

  SELECT scheduling_prerequisites INTO v_prereq FROM public.projects WHERE id = v_back;
  IF v_prereq IS NULL THEN RAISE EXCEPTION 'Backsplash prerequisites missing'; END IF;
  UPDATE public.projects SET scheduling_prerequisites = v_prereq || jsonb_build_object(
    '097ddc69-84d9-41b7-9223-fc5bce870228', jsonb_build_array('ba048d95-4404-4b90-ae42-8c503e2f56fe'),
    '0292a144-4f37-4a7f-a75a-2dc22dc2662c', jsonb_build_array('a072c231-d102-4be1-9c86-0dcc376282b9')
  ) WHERE id = v_back;

  SELECT scheduling_prerequisites INTO v_prereq FROM public.projects WHERE id = v_rev;
  IF v_prereq IS NULL THEN RAISE EXCEPTION 'Revision prerequisites missing'; END IF;
  IF v_prereq -> 'b76e5d88-5cda-4526-934c-32b1d9850a96' IS NULL THEN
    RAISE EXCEPTION 'Revision setup dust prerequisites missing';
  END IF;
  UPDATE public.projects SET scheduling_prerequisites =
    (v_prereq - 'b76e5d88-5cda-4526-934c-32b1d9850a96')
    || jsonb_build_object(
      '6981e951-45aa-463a-8129-8ac0737dfc3b', jsonb_build_array('b76e5d88-5cda-4526-934c-32b1d9850a96'),
      'e7765e57-bf8b-4fe7-814c-a40cff101782', jsonb_build_array(
        '97562af7-cf95-421d-a8fb-c4cc305e9127',
        '7730b64e-0463-4546-9717-ff88aa1db7ee',
        '7c868624-6a3a-42d1-b9f7-179411f98cb0',
        '82247509-87e4-487e-9910-198025deb31e'
      )
    )
  WHERE id = v_rev;

  UPDATE public.projects SET phases = public.rebuild_phases_json_from_project_phases_internal(id)
  WHERE id IN (v_dust, v_demo, v_level, v_tile, v_back, v_rev);

  IF (SELECT phases FROM public.project_runs WHERE id = v_run) IS DISTINCT FROM v_run_phases
     OR (SELECT planning_scope_baseline FROM public.project_runs WHERE id = v_run) IS DISTINCT FROM v_run_baseline THEN
    RAISE EXCEPTION 'Existing run snapshot changed';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.operation_steps s
  WHERE s.id IN (
    'd057c001-1a7e-4c1d-9f03-d057c0010301','d057c001-1a7e-4c1d-9f03-d057c0010302','d057c001-1a7e-4c1d-9f03-d057c0010303',
    'd057c001-1a7e-4c1d-9f03-d057c0010304','d057c001-1a7e-4c1d-9f03-d057c0010305','d057c001-1a7e-4c1d-9f03-d057c0010306',
    'd057c001-1a7e-4c1d-9f03-d057c0010307','d057c001-1a7e-4c1d-9f03-d057c0010308',
    'e4e4e104-1a7e-4c1d-9f03-e4e4e1040101','e4e4e104-1a7e-4c1d-9f03-e4e4e1040102','e4e4e104-1a7e-4c1d-9f03-e4e4e1040103',
    'e4e4e104-1a7e-4c1d-9f03-e4e4e1040104','e4e4e104-1a7e-4c1d-9f03-e4e4e1040105','e4e4e104-1a7e-4c1d-9f03-e4e4e1040106',
    'd057c001-1a7e-4c1d-9f03-d057c0050101','d057c001-1a7e-4c1d-9f03-d057c0050102'
  )
  AND jsonb_typeof(s.outputs) = 'array' AND jsonb_array_length(s.outputs) > 0
  AND jsonb_typeof(s.tools) = 'array' AND jsonb_array_length(s.tools) > 0
  AND jsonb_typeof(s.materials) = 'array'
  AND jsonb_typeof(s.process_variables) = 'array' AND jsonb_array_length(s.process_variables) > 0
  AND s.skill_level IS NOT NULL
  AND s.number_of_workers IS NOT NULL
  AND s.time_estimate_low IS NOT NULL AND s.time_estimate_med IS NOT NULL AND s.time_estimate_high IS NOT NULL
  AND (SELECT count(*) FROM public.step_instructions i WHERE i.step_id = s.id) = 3;
  IF v_count <> 16 THEN RAISE EXCEPTION 'Dust and demolition content incomplete: %', v_count; END IF;

  SELECT count(*) INTO v_count FROM public.phase_operations WHERE phase_id = v_setup;
  IF v_count <> 4 THEN RAISE EXCEPTION 'Setup dust phase should hold 4 operations, found %', v_count; END IF;
  SELECT count(*) INTO v_count FROM public.phase_operations WHERE phase_id = v_teardown;
  IF v_count <> 2 THEN RAISE EXCEPTION 'Teardown dust phase should hold 2 operations, found %', v_count; END IF;

  SELECT count(*) INTO v_count
  FROM public.operation_steps s
  JOIN public.phase_operations o ON o.id = s.operation_id
  JOIN public.project_phases p ON p.id = o.phase_id
  CROSS JOIN LATERAL jsonb_array_elements(s.outputs) e
  WHERE p.project_id IN (v_tile, v_level, v_rev)
    AND e.value ->> 'type' = 'none';
  IF v_count <> 0 THEN RAISE EXCEPTION 'Unclassified outputs remain: %', v_count; END IF;
END;
$$;

DROP FUNCTION IF EXISTS pg_temp.s5_tool(text,text,text);
DROP FUNCTION IF EXISTS pg_temp.s5_mat(text,text,numeric,text);
DROP FUNCTION IF EXISTS pg_temp.s5_lib_id(text,text);


-- >>> 05c-coverage-and-caulk.sql
-- Restore authored step coverage from the preserved Tile Flooring run, and put
-- painters caulk back on the caulk-bead step. Does not update project runs.
CREATE OR REPLACE FUNCTION pg_temp.patch_step_material(
  p_step_id uuid,
  p_library_id text,
  p_coverage numeric,
  p_waste numeric,
  p_pack numeric,
  p_coverage_unit text
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_materials jsonb;
  v_next jsonb := '[]'::jsonb;
  v_item jsonb;
  v_found integer := 0;
BEGIN
  SELECT materials INTO v_materials FROM public.operation_steps WHERE id = p_step_id FOR UPDATE;
  IF v_materials IS NULL OR jsonb_typeof(v_materials) <> 'array' THEN
    RAISE EXCEPTION 'Step % has no material array', p_step_id;
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_materials)
  LOOP
    IF v_item->>'library_id' = p_library_id THEN
      v_found := v_found + 1;
      IF p_coverage IS NOT NULL THEN
        v_item := v_item || jsonb_build_object('coveragePerUnit', p_coverage);
      END IF;
      IF p_waste IS NOT NULL THEN
        v_item := v_item || jsonb_build_object('wasteFactor', p_waste);
      END IF;
      IF p_pack IS NOT NULL THEN
        v_item := v_item || jsonb_build_object('packSize', p_pack);
      END IF;
      IF p_coverage_unit IS NOT NULL THEN
        v_item := v_item || jsonb_build_object('coverageUnit', p_coverage_unit);
      END IF;
    END IF;
    v_next := v_next || jsonb_build_array(v_item);
  END LOOP;
  IF v_found <> 1 THEN
    RAISE EXCEPTION 'Step % expected one material %, found %', p_step_id, p_library_id, v_found;
  END IF;
  UPDATE public.operation_steps SET materials = v_next, updated_at = now() WHERE id = p_step_id;
END;
$$;

SELECT pg_temp.patch_step_material('d6b793a9-f226-458b-ad2e-51e9ac73e875', '704844e8-700b-4460-be61-0347e14da319', 100, 0.1, 1, 'per square feet');
SELECT pg_temp.patch_step_material('4738a5a5-8caf-4185-afa6-b8e6711e005b', '704844e8-700b-4460-be61-0347e14da319', 75, 0.1, 1, 'per square feet');
SELECT pg_temp.patch_step_material('52a7055b-0031-4056-9d1c-ac137deb184a', 'c3bddedd-9214-4d4f-a717-2ffca03c039b', 40, 0.1, 1, 'per square feet');
SELECT pg_temp.patch_step_material('876a00bb-c501-473d-8d47-e88c57fe3b71', '5212776d-6cee-4f79-8ee5-09f545188d06', 1, 0.1, NULL, 'per square feet');
SELECT pg_temp.patch_step_material('876a00bb-c501-473d-8d47-e88c57fe3b71', '9ad0d528-6d34-4def-a0f4-7eff34a09994', 25, 0.1, 100, 'per square feet');
SELECT pg_temp.patch_step_material('373adcbf-0a8c-42e9-9bcb-a5c100000005', '9ad0d528-6d34-4def-a0f4-7eff34a09994', 40, 0.1, 100, 'per square feet');
SELECT pg_temp.patch_step_material('503b28f0-50ba-4038-8c5e-2c4e7e4810e5', 'ecc409ba-6240-4a17-bdef-7f67afbb6d95', 1, 0.1, 150, 'per square feet');

DO $$
DECLARE
  v_materials jsonb;
  v_caulk jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.project_family_tools
    WHERE family_key = 'caulking-application' AND term_key = 'painters-caulk'
  ) THEN
    RAISE EXCEPTION 'Caulking Application does not allow painters-caulk';
  END IF;

  SELECT materials INTO v_materials
  FROM public.operation_steps
  WHERE id = '9d9ebf39-3844-4e5c-9b0f-52336a8df204'
  FOR UPDATE;
  IF v_materials IS NULL OR jsonb_typeof(v_materials) <> 'array' THEN
    RAISE EXCEPTION 'Apply caulk bead has no material array';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_materials) e
    WHERE e.value->>'library_id' = 'd3b50e21-61fc-4a87-9a2f-7ae6ea4ef010'
       OR e.value->>'id' = 'd3b50e21-61fc-4a87-9a2f-7ae6ea4ef010'
  ) THEN
    v_caulk := jsonb_build_object(
      'id', 'd3b50e21-61fc-4a87-9a2f-7ae6ea4ef010',
      'name', 'Painters caulk',
      'library_id', 'd3b50e21-61fc-4a87-9a2f-7ae6ea4ef010',
      'description', 'Paintable acrylic-latex caulk used to seal trim, casing, and small finish gaps before painting.',
      'category', 'Consumables',
      'alternates', '',
      'quantity', 1,
      'unit', 'tube'
    );
    UPDATE public.operation_steps
    SET materials = v_materials || jsonb_build_array(v_caulk), updated_at = now()
    WHERE id = '9d9ebf39-3844-4e5c-9b0f-52336a8df204';
  END IF;
END;
$$;

UPDATE public.projects
SET phases = public.rebuild_phases_json_from_project_phases_internal(id)
WHERE id IN (
  '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0',
  '3c45b9e3-1a18-4a7b-bba8-7553b66841f7',
  'dbd4d8b4-da79-4fc0-b53a-c8caa1768db1'
);

DO $$
BEGIN
  IF (SELECT phases FROM public.project_runs WHERE id = 'bb729271-5b92-4635-8537-64c4de8ee4e8') IS NULL THEN
    RAISE EXCEPTION 'Preserved run is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.projects p
    CROSS JOIN LATERAL jsonb_array_elements(p.phases) phase
    CROSS JOIN LATERAL jsonb_array_elements(phase.value->'operations') operation
    CROSS JOIN LATERAL jsonb_array_elements(operation.value->'steps') step
    CROSS JOIN LATERAL jsonb_array_elements(step.value->'materials') material
    WHERE p.id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
      AND step.value->>'id' = '52a7055b-0031-4056-9d1c-ac137deb184a'
      AND material.value->>'library_id' = 'c3bddedd-9214-4d4f-a717-2ffca03c039b'
      AND (material.value->>'coveragePerUnit')::numeric = 40
  ) THEN
    RAISE EXCEPTION 'Grout coverage was not rebuilt onto the tile template';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.projects p
    CROSS JOIN LATERAL jsonb_array_elements(p.phases) phase
    WHERE p.id = '3c45b9e3-1a18-4a7b-bba8-7553b66841f7'
      AND phase.value->>'name' = 'Setup Dust Control'
      AND jsonb_array_length(phase.value->'operations') > 0
  ) THEN
    RAISE EXCEPTION 'Backsplash Setup Dust Control still has no operations';
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS pg_temp.patch_step_material(uuid, text, numeric, numeric, numeric, text);


-- >>> 07-risk-radar.sql
-- Section 7: Risk Radar grouping support, authored duplicate links, room-neutral guidance,
-- and an include rule that keeps the toilet fixture risk on runs that selected toilet work.
-- Does not modify project_run_risks or project_runs. Existing run bb729271-5b92-4635-8537-64c4de8ee4e8
-- keeps its rows; opening Risk Radar re-evaluates rules after this SQL is applied.

alter table public.project_risks
  add column if not exists duplicate_of_pfmea_failure_mode_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'project_risks_duplicate_of_pfmea_failure_mode_id_fkey'
      and conrelid = 'public.project_risks'::regclass
  ) then
    alter table public.project_risks
      add constraint project_risks_duplicate_of_pfmea_failure_mode_id_fkey
      foreign key (duplicate_of_pfmea_failure_mode_id)
      references public.pfmea_failure_modes(id)
      on delete set null;
  end if;
end
$$;

create unique index if not exists project_risks_duplicate_of_pfmea_failure_mode_id_uidx
  on public.project_risks (duplicate_of_pfmea_failure_mode_id)
  where duplicate_of_pfmea_failure_mode_id is not null;

create or replace function public.validate_project_risk_duplicate_failure_mode()
returns trigger
language plpgsql
as $$
begin
  if new.duplicate_of_pfmea_failure_mode_id is null then
    return new;
  end if;
  if new.operation_step_id is null then
    raise exception 'Register risk % cannot link a failure-analysis duplicate without a step.', new.id;
  end if;
  if not exists (
    select 1
    from public.pfmea_failure_modes fm
    where fm.id = new.duplicate_of_pfmea_failure_mode_id
      and fm.operation_step_id = new.operation_step_id
  ) then
    raise exception
      'Register risk % can link failure mode % only when both sit on the same step.',
      new.id,
      new.duplicate_of_pfmea_failure_mode_id;
  end if;
  return new;
end;
$$;

drop trigger if exists project_risks_validate_duplicate_failure_mode on public.project_risks;
create trigger project_risks_validate_duplicate_failure_mode
  before insert or update of duplicate_of_pfmea_failure_mode_id, operation_step_id
  on public.project_risks
  for each row
  execute function public.validate_project_risk_duplicate_failure_mode();

-- Table RLS already covers the new column. No column grants exist to extend.
comment on column public.project_risks.duplicate_of_pfmea_failure_mode_id is
  'When set, Risk Radar merges this register risk with the named failure-analysis row on the same step.';

update public.project_risks
set duplicate_of_pfmea_failure_mode_id = 'aee4fbaf-9cfa-50ea-af50-30dfc32f2570'
where id = '373adcbf-0a8c-42e9-9bcb-a4b400000001'
  and operation_step_id = '17c7f59c-5920-4dfd-89ee-4394d87bb6d0';

update public.project_risks
set duplicate_of_pfmea_failure_mode_id = '7681a1f3-239b-5de6-ac1f-3399e4ae9ea8'
where id = '373adcbf-0a8c-42e9-9bcb-a5c2000010e1'
  and operation_step_id = '1fa3c0bd-cf6f-4712-9bc8-121edebe676d';

update public.project_risks
set duplicate_of_pfmea_failure_mode_id = '1532e470-55fd-55f0-abc7-d107f115455e'
where id = '373adcbf-0a8c-42e9-9bcb-a5c2000010b1'
  and operation_step_id = '373adcbf-0a8c-42e9-9bcb-a5c100000002';

update public.project_risks
set benefit = 'Discovering the wait after the tile is set is what pushes the work room out of service through a work week. Unplanned cure days also burn soft cash: figure $0-$250 for extra meals, lodging, or an added rental day while the floor sits.'
where id = '373adcbf-0a8c-42e9-9bcb-a4b400000013';

update public.project_risks
set risk_description = 'Needed demo, appliance, fixture, or baseboard work was assumed in this project but lives in linked templates, causing idle waits or double booking.'
where id in (
  '373adcbf-0a8c-42e9-9bcb-a4b400000005',
  'fc3ea07e-fd25-457e-a626-05dc4c49a9b0'
);

update public.project_risks
set mitigation_actions = jsonb_set(
  mitigation_actions,
  '{1,action}',
  '"Stage a temporary kit for the work room before demo if that room is offline more than 24 hours"'::jsonb
)
where id = '761be3ef-cab6-48d1-ac2b-da555263880a'
  and mitigation_actions->1->>'action' = 'Stage a mini kitchen or bathroom kit before demo if that room is offline more than 24 hours';

insert into public.project_risk_rules (
  id,
  project_id,
  target_kind,
  target_id,
  conditions,
  effect,
  delta,
  rationale,
  display_order
)
values (
  '373adcbf-0a8c-42e9-9bcb-a5c200002026',
  '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0',
  'template_risk',
  '373adcbf-0a8c-42e9-9bcb-a5c2000010d2',
  jsonb_build_array(
    jsonb_build_object(
      'signal', 'environment.run_plan_step_ids',
      'operator', 'is_any_of',
      'values', jsonb_build_array(
        '8267c526-036d-4f5c-9f17-5409ed1f21e1',
        '8267c526-036d-4f5c-9f17-5409ed1f21e2',
        '8267c526-036d-4f5c-9f17-5409ed1f21e3',
        '8267c526-036d-4f5c-9f17-5409ed1f21e4',
        '8267c526-036d-4f5c-9f17-5409ed1f21e5',
        '8267c526-036d-4f5c-9f17-5409ed1f21e6',
        '8267c526-036d-4f5c-9f17-5409ed1f21e7',
        '8267c526-036d-4f5c-9f17-5409ed1f21e8',
        '8267c526-036d-4f5c-9f17-5409ed1f21e9',
        '8267c526-036d-4f5c-9f17-5409ed1f21ea'
      )
    )
  ),
  'include',
  null,
  'This fixture risk applies when toilet removal or installation steps are on the run plan.',
  260
)
on conflict (id) do update
set
  project_id = excluded.project_id,
  target_kind = excluded.target_kind,
  target_id = excluded.target_id,
  conditions = excluded.conditions,
  effect = excluded.effect,
  delta = excluded.delta,
  rationale = excluded.rationale,
  display_order = excluded.display_order;


-- >>> 06-dates.sql
-- Repair stored finishes that were saved as UTC midnight for a date-only schedule day.
-- Identified rows only. The preserved run bb729271-5b92-4635-8537-64c4de8ee4e8 is not changed.
DO $$
DECLARE
  v_corrected timestamptz;
BEGIN
  IF (SELECT time_zone FROM public.user_profiles p JOIN public.project_runs r ON r.user_id = p.user_id WHERE r.id = '74426520-cc1b-4240-bc18-a05fc1b7d54f') IS DISTINCT FROM 'America/New_York' THEN
    RAISE EXCEPTION 'Run 74426520 time zone changed';
  END IF;
  IF (SELECT first_schedule_finish_at FROM public.project_runs WHERE id = '74426520-cc1b-4240-bc18-a05fc1b7d54f') IS DISTINCT FROM timestamptz '2027-02-07 00:00:00+00' THEN
    RAISE EXCEPTION 'Run 74426520 finish is no longer the identified UTC midnight value';
  END IF;
  v_corrected := timestamp '2027-02-07 09:00:00' AT TIME ZONE 'America/New_York';
  -- first_schedule_finish_at is locked after the first save. Disable that guard
  -- only for this identified repair, then restore it.
  ALTER TABLE public.project_runs DISABLE TRIGGER project_runs_preserve_first_schedule_finish_at;
  UPDATE public.project_runs
  SET first_schedule_finish_at = v_corrected,
      plan_end_date = CASE
        WHEN plan_end_date = timestamptz '2027-02-07 00:00:00+00' THEN v_corrected
        ELSE plan_end_date
      END
  WHERE id = '74426520-cc1b-4240-bc18-a05fc1b7d54f';
  UPDATE public.project_run_schedule_revisions
  SET finish_at = v_corrected
  WHERE project_run_id = '74426520-cc1b-4240-bc18-a05fc1b7d54f'
    AND finish_at = timestamptz '2027-02-07 00:00:00+00';

  IF (SELECT time_zone FROM public.user_profiles p JOIN public.project_runs r ON r.user_id = p.user_id WHERE r.id = 'a81146ce-9e63-44fd-a18b-756f4069d58d') IS DISTINCT FROM 'America/New_York' THEN
    RAISE EXCEPTION 'Run a81146ce time zone changed';
  END IF;
  IF (SELECT first_schedule_finish_at FROM public.project_runs WHERE id = 'a81146ce-9e63-44fd-a18b-756f4069d58d') IS DISTINCT FROM timestamptz '2026-12-27 00:00:00+00' THEN
    RAISE EXCEPTION 'Run a81146ce finish is no longer the identified UTC midnight value';
  END IF;
  v_corrected := timestamp '2026-12-27 09:00:00' AT TIME ZONE 'America/New_York';
  UPDATE public.project_runs
  SET first_schedule_finish_at = v_corrected
  WHERE id = 'a81146ce-9e63-44fd-a18b-756f4069d58d';
  ALTER TABLE public.project_runs ENABLE TRIGGER project_runs_preserve_first_schedule_finish_at;

  IF (SELECT first_schedule_finish_at FROM public.project_runs WHERE id = '74426520-cc1b-4240-bc18-a05fc1b7d54f')
       IS DISTINCT FROM (timestamp '2027-02-07 09:00:00' AT TIME ZONE 'America/New_York') THEN
    RAISE EXCEPTION 'Run 74426520 finish was not repaired';
  END IF;
  IF (SELECT first_schedule_finish_at FROM public.project_runs WHERE id = 'a81146ce-9e63-44fd-a18b-756f4069d58d')
       IS DISTINCT FROM (timestamp '2026-12-27 09:00:00' AT TIME ZONE 'America/New_York') THEN
    RAISE EXCEPTION 'Run a81146ce finish was not repaired';
  END IF;
  IF (SELECT plan_end_date FROM public.project_runs WHERE id = 'bb729271-5b92-4635-8537-64c4de8ee4e8') IS DISTINCT FROM timestamptz '2027-02-10 02:24:00+00' THEN
    RAISE EXCEPTION 'Preserved run finish changed';
  END IF;
END;
$$;

-- Rebuild the tile host after the linked-phase function so optional adopted
-- work stays if-necessary. Source catalogs keep their own prime flow types.
UPDATE public.projects
SET phases = public.rebuild_phases_json_from_project_phases_internal(id),
    updated_at = now()
WHERE id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0';

DO $$
DECLARE
  v_bad integer;
BEGIN
  SELECT count(*) INTO v_bad
  FROM public.projects p
  CROSS JOIN LATERAL jsonb_array_elements(p.phases) phase
  CROSS JOIN LATERAL jsonb_array_elements(phase.value->'operations') operation
  WHERE p.id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'
    AND (phase.value->>'id')::uuid = ANY (ARRAY[
      'de6cf44d-1993-4b5b-931a-efb003142457'::uuid,
      '130a7fb1-8b22-4277-9296-9d1a6abb484f'::uuid,
      'b692a79d-a310-4f6e-87b6-b41232d7d1a8'::uuid,
      '373adcbf-0a8c-42e9-9bcb-a5c300000301'::uuid,
      '373adcbf-0a8c-42e9-9bcb-a5c300000302'::uuid,
      '373adcbf-0a8c-42e9-9bcb-a5c300000303'::uuid,
      '2de66a27-6bfb-4bc9-996a-dd2873a05768'::uuid,
      'be4e712b-77dd-49ab-ab7d-a94c03497eb4'::uuid,
      '2ee588fe-f77b-4a5e-85d4-1dfb3aad5200'::uuid,
      '592964d7-caa0-449b-956c-19e6e93e87a7'::uuid,
      '08367bf7-c835-4f34-bff7-afce04d55414'::uuid,
      '12c7cd82-503c-4db0-a42c-0c48330f10d2'::uuid,
      'e9fccd69-5e88-4dfa-9e20-dee783a5c448'::uuid
    ])
    AND operation.value->>'flowType' IS DISTINCT FROM 'if-necessary';

  IF v_bad <> 0 THEN
    RAISE EXCEPTION 'Tile optional operations are not if-necessary: %', v_bad;
  END IF;

  IF (SELECT plan_end_date FROM public.project_runs WHERE id = 'bb729271-5b92-4635-8537-64c4de8ee4e8')
       IS DISTINCT FROM timestamptz '2027-02-10 02:24:00+00' THEN
    RAISE EXCEPTION 'Preserved run finish changed';
  END IF;
END;
$$;

-- Completion and issue notifications must read project_runs.project_id.
-- project_runs has no template_id column, so the previous functions blocked
-- the update that marks a run complete.
CREATE OR REPLACE FUNCTION public.notifications_notify_project_owners(
  p_project_run_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_project_id uuid;
  v_parent_id uuid;
  v_run_name text;
  v_owner_record record;
BEGIN
  SELECT project_id, name INTO v_project_id, v_run_name
  FROM project_runs
  WHERE id = p_project_run_id;

  IF v_project_id IS NULL THEN
    RETURN;
  END IF;

  v_parent_id := notifications_resolve_parent_project_id(v_project_id);

  FOR v_owner_record IN
    SELECT DISTINCT po.user_id
    FROM project_owners po
    WHERE po.project_id = v_parent_id
       OR po.project_id = v_project_id
  LOOP
    INSERT INTO notifications (user_id, type, title, body, metadata)
    VALUES (
      v_owner_record.user_id,
      p_type,
      p_title,
      p_body,
      p_metadata || jsonb_build_object('project_run_id', p_project_run_id, 'project_id', v_project_id, 'run_name', v_run_name)
    );
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notifications_on_issue_reported()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_old_len int;
  v_new_len int;
  v_run_name text;
BEGIN
  IF OLD.issue_reports IS NULL THEN
    v_old_len := 0;
  ELSE
    v_old_len := jsonb_array_length((OLD.issue_reports::text)::jsonb);
  END IF;
  IF NEW.issue_reports IS NULL THEN
    v_new_len := 0;
  ELSE
    v_new_len := jsonb_array_length((NEW.issue_reports::text)::jsonb);
  END IF;

  IF v_new_len > v_old_len THEN
    v_run_name := NEW.name;
    PERFORM notifications_notify_project_owners(
      NEW.id,
      'issue_reported',
      'Issue reported',
      'A user reported an issue on: ' || v_run_name,
      jsonb_build_object('project_run_id', NEW.id, 'project_id', NEW.project_id)
    );
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notifications_on_project_run_completed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.status IS DISTINCT FROM 'complete' AND NEW.status = 'complete' THEN
    PERFORM notifications_notify_project_owners(
      NEW.id,
      'project_completed',
      'Project completed',
      'A user completed the project: ' || NEW.name,
      jsonb_build_object('project_run_id', NEW.id, 'project_id', NEW.project_id)
    );
  END IF;
  RETURN NEW;
END;
$function$;

-- Put the authored uncoupling membrane on the embed step.
-- Existing runs keep their saved phases.
DO $$
DECLARE
  v_item jsonb;
  v_hold jsonb;
  v_embed jsonb;
  v_remaining jsonb;
BEGIN
  SELECT materials INTO v_hold
  FROM public.operation_steps
  WHERE id = '503b28f0-50ba-4038-8c5e-2c4e7e4810e5';

  SELECT materials INTO v_embed
  FROM public.operation_steps
  WHERE id = '1fa3c0bd-cf6f-4712-9bc8-121edebe676d';

  IF v_hold IS NULL OR jsonb_typeof(v_hold) <> 'array' THEN
    RAISE EXCEPTION 'Holding step materials are missing';
  END IF;
  IF v_embed IS NULL THEN
    v_embed := '[]'::jsonb;
  ELSIF jsonb_typeof(v_embed) <> 'array' THEN
    RAISE EXCEPTION 'Embed membrane step materials are not an array';
  END IF;

  SELECT e.value INTO v_item
  FROM jsonb_array_elements(v_hold) e
  WHERE e.value->>'id' = 'pp-match-flooring-only-uncoupling-membrane';

  IF v_item IS NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_embed) e
      WHERE e.value->>'id' = 'pp-match-flooring-only-uncoupling-membrane'
    ) THEN
      RAISE EXCEPTION 'Uncoupling membrane is missing from the holding step and the embed step';
    END IF;
  ELSE
    SELECT jsonb_agg(e.value) INTO v_remaining
    FROM jsonb_array_elements(v_hold) e
    WHERE e.value->>'id' IS DISTINCT FROM 'pp-match-flooring-only-uncoupling-membrane';
    IF v_remaining IS NULL THEN
      v_remaining := '[]'::jsonb;
    END IF;
    UPDATE public.operation_steps
    SET materials = v_remaining,
        updated_at = now()
    WHERE id = '503b28f0-50ba-4038-8c5e-2c4e7e4810e5';

    IF NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_embed) e
      WHERE e.value->>'id' = 'pp-match-flooring-only-uncoupling-membrane'
    ) THEN
      UPDATE public.operation_steps
      SET materials = v_embed || jsonb_build_array(v_item),
          updated_at = now()
      WHERE id = '1fa3c0bd-cf6f-4712-9bc8-121edebe676d';
    END IF;
  END IF;

  UPDATE public.projects
  SET phases = public.rebuild_phases_json_from_project_phases_internal(id),
      updated_at = now()
  WHERE id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0';

  IF (SELECT plan_end_date FROM public.project_runs WHERE id = 'bb729271-5b92-4635-8537-64c4de8ee4e8')
       IS DISTINCT FROM timestamptz '2027-02-10 02:24:00+00' THEN
    RAISE EXCEPTION 'Preserved run finish changed';
  END IF;
END;
$$;

-- Restore the tile inspect kit and move catalog dump items onto the steps that use them.
-- Product matching parked unmatched family SKUs on the first owned step and leftover
-- flooring-only products on the holding phase. Does not rewrite existing project runs.

DO $$
DECLARE
  v_host uuid := '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0';
  v_inspect uuid := '17c7f59c-5920-4dfd-89ee-4394d87bb6d0';
  v_hold_step uuid := '503b28f0-50ba-4038-8c5e-2c4e7e4810e5';
  v_hold_phase uuid := 'e05f6da4-e476-4707-96f8-baf832981a1f';
  v_item jsonb;
  v_step uuid;
  v_tools jsonb;
  v_mats jsonb;
  v_core uuid;
  v_parent text;
  v_class_count integer;
  v_placed boolean;
  v_missing text;
  r record;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.operation_steps s,
         jsonb_array_elements(coalesce(s.tools, '[]'::jsonb) || coalesce(s.materials, '[]'::jsonb)) e
    WHERE s.id = v_inspect
      AND e.value->>'id' LIKE 'pp-match-tile-flooring-%'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.project_phases WHERE id = v_hold_phase
  ) THEN
    IF (SELECT plan_end_date FROM public.project_runs WHERE id = 'bb729271-5b92-4635-8537-64c4de8ee4e8')
         IS DISTINCT FROM timestamptz '2027-02-10 02:24:00+00' THEN
      RAISE EXCEPTION 'Preserved run finish changed';
    END IF;
    RETURN;
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS pg_temp.tile_kit_items (
    item_id text PRIMARY KEY,
    kind text NOT NULL,
    library_id text NOT NULL,
    payload jsonb NOT NULL
  ) ON COMMIT DROP;
  TRUNCATE pg_temp.tile_kit_items;

  INSERT INTO pg_temp.tile_kit_items (item_id, kind, library_id, payload)
  SELECT e.value->>'id', 'tool', e.value->>'library_id', e.value
  FROM public.operation_steps s,
       jsonb_array_elements(CASE WHEN jsonb_typeof(s.tools) = 'array' THEN s.tools ELSE '[]'::jsonb END) e
  WHERE s.id IN (v_inspect, v_hold_step)
    AND (s.id = v_hold_step OR e.value->>'id' LIKE 'pp-match-tile-flooring-%')
  ON CONFLICT (item_id) DO NOTHING;

  INSERT INTO pg_temp.tile_kit_items (item_id, kind, library_id, payload)
  SELECT e.value->>'id', 'material', e.value->>'library_id', e.value
  FROM public.operation_steps s,
       jsonb_array_elements(CASE WHEN jsonb_typeof(s.materials) = 'array' THEN s.materials ELSE '[]'::jsonb END) e
  WHERE s.id IN (v_inspect, v_hold_step)
    AND (s.id = v_hold_step OR e.value->>'id' LIKE 'pp-match-tile-flooring-%')
  ON CONFLICT (item_id) DO NOTHING;

  SELECT jsonb_agg(item ORDER BY item->>'name') INTO v_tools
  FROM (
    SELECT (t - 'parentId') || jsonb_build_object('id', 'tl-m1-hepa') AS item
    FROM public.operation_steps s, jsonb_array_elements(s.tools) t
    WHERE s.id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040106' AND t->>'name' = 'HEPA Vacuum'
    UNION ALL
    SELECT (t - 'parentId') || jsonb_build_object('id', 'tl-m1-push-broom')
    FROM public.operation_steps s, jsonb_array_elements(s.tools) t
    WHERE s.id = 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040106' AND t->>'name' = 'Push Broom'
    UNION ALL
    SELECT (t - 'parentId') || jsonb_build_object('id', 'tl-m1-straightedge')
    FROM public.operation_steps s, jsonb_array_elements(s.tools) t
    WHERE s.id = 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010106' AND t->>'name' = 'Straightedge'
    UNION ALL
    SELECT t
    FROM public.operation_steps s, jsonb_array_elements(s.tools) t
    WHERE s.id = v_inspect
      AND t->>'id' IN (
        'tl-m1-broom-broom-dustpan',
        'tl-m1-resp-face-mask-1pack',
        'tl-m1-glasses-safety-glasses-1pair',
        'tl-m1-tape-tape-measure-tape-measure-100-ft',
        'tl-m1-tape-tape-measure-tape-measure-25-ft'
      )
  ) kit;

  SELECT jsonb_agg(m) INTO v_mats
  FROM public.operation_steps s, jsonb_array_elements(s.materials) m
  WHERE s.id = v_inspect
    AND m->>'id' = 'mt-m1-bags-contractor-trash-bags-42gal-10';

  IF v_tools IS NULL OR jsonb_array_length(v_tools) <> 8 THEN
    RAISE EXCEPTION 'Inspect tool kit is incomplete';
  END IF;
  IF v_mats IS NULL OR jsonb_array_length(v_mats) <> 1 THEN
    RAISE EXCEPTION 'Inspect material kit is incomplete';
  END IF;

  UPDATE public.operation_steps
  SET tools = v_tools, materials = v_mats, updated_at = now()
  WHERE id = v_inspect;

  CREATE TEMP TABLE IF NOT EXISTS pg_temp.tile_host_steps (
    step_id uuid PRIMARY KEY
  ) ON COMMIT DROP;
  TRUNCATE pg_temp.tile_host_steps;
  INSERT INTO pg_temp.tile_host_steps (step_id)
  SELECT DISTINCT s.id
  FROM public.project_phases ph
  JOIN public.phase_operations op ON op.phase_id = COALESCE(ph.source_phase_id, ph.id)
  JOIN public.operation_steps s ON s.operation_id = op.id
  WHERE ph.project_id = v_host
    AND s.id <> v_hold_step;

  FOR r IN SELECT item_id, kind, library_id, payload FROM pg_temp.tile_kit_items LOOP
    SELECT COALESCE(
      (SELECT core_item_id FROM public.tool_variations WHERE id = r.library_id::uuid),
      (SELECT id FROM public.tools WHERE id = r.library_id::uuid),
      (SELECT material_id FROM public.materials_variants WHERE id = r.library_id::uuid),
      (SELECT id FROM public.materials WHERE id = r.library_id::uuid)
    ) INTO v_core;
    IF v_core IS NULL THEN
      RAISE EXCEPTION 'No library class for %', r.item_id;
    END IF;

    FOR v_step IN
      SELECT hs.step_id
      FROM pg_temp.tile_host_steps hs
      JOIN public.operation_steps s ON s.id = hs.step_id
      WHERE EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(s.tools) = 'array' THEN s.tools ELSE '[]'::jsonb END
          || CASE WHEN jsonb_typeof(s.materials) = 'array' THEN s.materials ELSE '[]'::jsonb END
        ) e
        WHERE COALESCE(
          (SELECT core_item_id FROM public.tool_variations WHERE id = (e.value->>'library_id')::uuid),
          (SELECT id FROM public.tools WHERE id = (e.value->>'library_id')::uuid),
          (SELECT material_id FROM public.materials_variants WHERE id = (e.value->>'library_id')::uuid),
          (SELECT id FROM public.materials WHERE id = (e.value->>'library_id')::uuid)
        ) = v_core
      )
    LOOP
      SELECT tools, materials INTO v_tools, v_mats FROM public.operation_steps WHERE id = v_step;
      IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(coalesce(v_tools, '[]'::jsonb) || coalesce(v_mats, '[]'::jsonb)) e
        WHERE e.value->>'library_id' = r.library_id OR e.value->>'id' = r.item_id
      ) THEN
        CONTINUE;
      END IF;

      SELECT count(*) INTO v_class_count
      FROM jsonb_array_elements(coalesce(v_tools, '[]'::jsonb) || coalesce(v_mats, '[]'::jsonb)) e
      WHERE COALESCE(
        (SELECT core_item_id FROM public.tool_variations WHERE id = (e.value->>'library_id')::uuid),
        (SELECT id FROM public.tools WHERE id = (e.value->>'library_id')::uuid),
        (SELECT material_id FROM public.materials_variants WHERE id = (e.value->>'library_id')::uuid),
        (SELECT id FROM public.materials WHERE id = (e.value->>'library_id')::uuid)
      ) = v_core;

      v_item := r.payload - 'parentId';
      IF v_class_count = 1 THEN
        SELECT e.value->>'id' INTO v_parent
        FROM jsonb_array_elements(coalesce(v_tools, '[]'::jsonb) || coalesce(v_mats, '[]'::jsonb)) e
        WHERE COALESCE(
          (SELECT core_item_id FROM public.tool_variations WHERE id = (e.value->>'library_id')::uuid),
          (SELECT id FROM public.tools WHERE id = (e.value->>'library_id')::uuid),
          (SELECT material_id FROM public.materials_variants WHERE id = (e.value->>'library_id')::uuid),
          (SELECT id FROM public.materials WHERE id = (e.value->>'library_id')::uuid)
        ) = v_core
        LIMIT 1;
        IF v_parent IS NULL THEN
          RAISE EXCEPTION 'Class parent missing on step % for %', v_step, r.item_id;
        END IF;
        v_item := v_item || jsonb_build_object('parentId', v_parent);
      END IF;

      IF r.kind = 'material' THEN
        UPDATE public.operation_steps
        SET materials = coalesce(materials, '[]'::jsonb) || jsonb_build_array(v_item),
            updated_at = now()
        WHERE id = v_step;
      ELSE
        UPDATE public.operation_steps
        SET tools = coalesce(tools, '[]'::jsonb) || jsonb_build_array(v_item),
            updated_at = now()
        WHERE id = v_step;
      END IF;
    END LOOP;
  END LOOP;

  CREATE TEMP TABLE IF NOT EXISTS pg_temp.tile_kit_homes (
    item_id text NOT NULL,
    step_id uuid NOT NULL,
    PRIMARY KEY (item_id, step_id)
  ) ON COMMIT DROP;
  TRUNCATE pg_temp.tile_kit_homes;

  INSERT INTO pg_temp.tile_kit_homes (item_id, step_id) VALUES
    ('pp-match-tile-flooring-degreasing-cleaner-1gal', 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010101'),
    ('pp-match-tile-flooring-degreasing-cleaner-32oz', 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010101'),
    ('pp-match-flooring-only-caution-tape-100ft', 'd057c001-1a7e-4c1d-9f03-d057c0010301'),
    ('pp-match-flooring-only-caution-tape-3in-1000ft', 'd057c001-1a7e-4c1d-9f03-d057c0010301'),
    ('pp-match-tile-flooring-extension-cord-50ft', 'd057c001-1a7e-4c1d-9f03-d057c0010304'),
    ('pp-match-tile-flooring-extension-cord-100ft', 'd057c001-1a7e-4c1d-9f03-d057c0010304'),
    ('pp-match-tile-flooring-water-hose-100ft', 'd057c001-1a7e-4c1d-9f03-d057c0010304'),
    ('pp-match-tile-flooring-diamond-drilling-kit', '1adef138-8919-4d07-aeaa-ea957ce3504f'),
    ('pp-match-tile-flooring-diamond-polishing-blocks', '1adef138-8919-4d07-aeaa-ea957ce3504f'),
    ('pp-match-tile-flooring-contour-gauge', '1adef138-8919-4d07-aeaa-ea957ce3504f'),
    ('pp-match-tile-flooring-tile-glass-suction-cup-double-6in', '1adef138-8919-4d07-aeaa-ea957ce3504f'),
    ('pp-match-tile-flooring-portable-work-bench', '1adef138-8919-4d07-aeaa-ea957ce3504f'),
    ('pp-match-flooring-only-jigsaw', '1adef138-8919-4d07-aeaa-ea957ce3504f'),
    ('pp-match-tile-flooring-compass-scribe', '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'),
    ('pp-match-tile-flooring-speed-square-7in', '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'),
    ('pp-match-tile-flooring-speed-square-12in', '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'),
    ('pp-match-tile-flooring-tile-spacer-1-16', '876a00bb-c501-473d-8d47-e88c57fe3b71'),
    ('pp-match-tile-flooring-tile-spacer-1-8', '876a00bb-c501-473d-8d47-e88c57fe3b71'),
    ('pp-match-tile-flooring-tile-spacer-3-16', '876a00bb-c501-473d-8d47-e88c57fe3b71'),
    ('pp-match-tile-flooring-tile-spacer-1-4', '876a00bb-c501-473d-8d47-e88c57fe3b71'),
    ('pp-match-tile-flooring-tile-spacer-3-8', '876a00bb-c501-473d-8d47-e88c57fe3b71'),
    ('pp-match-tile-flooring-wedge-spacer-100pack', '876a00bb-c501-473d-8d47-e88c57fe3b71'),
    ('pp-match-tile-flooring-wax-pencil-1', '876a00bb-c501-473d-8d47-e88c57fe3b71'),
    ('pp-match-tile-flooring-trim-pieces', '876a00bb-c501-473d-8d47-e88c57fe3b71'),
    ('pp-match-flooring-only-tile-leveling-cap-100', '373adcbf-0a8c-42e9-9bcb-a5c100000005'),
    ('pp-match-flooring-only-tile-puck', '373adcbf-0a8c-42e9-9bcb-a5c100000005'),
    ('pp-match-flooring-only-tile-leveling-clips-1-16-100', '373adcbf-0a8c-42e9-9bcb-a5c100000005'),
    ('pp-match-flooring-only-seam-roller', '1fa3c0bd-cf6f-4712-9bc8-121edebe676d'),
    ('pp-match-tile-flooring-timer', 'd6b793a9-f226-458b-ad2e-51e9ac73e875'),
    ('pp-match-tile-flooring-timer', '4738a5a5-8caf-4185-afa6-b8e6711e005b'),
    ('pp-match-tile-flooring-bucket-liner-5pack', 'd6b793a9-f226-458b-ad2e-51e9ac73e875'),
    ('pp-match-tile-flooring-bucket-liner-5pack', '4738a5a5-8caf-4185-afa6-b8e6711e005b'),
    ('pp-match-tile-flooring-bucket-liner-5pack', '52a7055b-0031-4056-9d1c-ac137deb184a'),
    ('pp-match-tile-flooring-bucket-scoop-5gal', 'd6b793a9-f226-458b-ad2e-51e9ac73e875'),
    ('pp-match-tile-flooring-bucket-scoop-5gal', '4738a5a5-8caf-4185-afa6-b8e6711e005b'),
    ('pp-match-tile-flooring-bucket-scoop-5gal', '52a7055b-0031-4056-9d1c-ac137deb184a'),
    ('pp-match-tile-flooring-grout-brush', '52a7055b-0031-4056-9d1c-ac137deb184a'),
    ('pp-match-tile-flooring-grout-brush', '6c1baa26-0fbc-405e-bcf2-e393d7224d7e'),
    ('pp-match-tile-flooring-grout-scraper', '2e6fb34e-4d8e-4e8d-b503-dd8a6589263f'),
    ('pp-match-tile-flooring-cleaning-toothbrush-1', '6c1baa26-0fbc-405e-bcf2-e393d7224d7e'),
    ('pp-match-flooring-only-wet-floor-sign', '52a7055b-0031-4056-9d1c-ac137deb184a'),
    ('pp-match-flooring-only-wet-floor-sign', '373adcbf-0a8c-42e9-9bcb-a5c100000003'),
    ('pp-match-tile-flooring-caulk-removal-tool', '9d9ebf39-3844-4e5c-9b0f-52336a8df204'),
    ('pp-match-tile-flooring-paint-roller-cover-9in-1-4nap', 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010102'),
    ('pp-match-tile-flooring-paint-roller-cover-9in-3-8nap', 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010102'),
    ('pp-match-tile-flooring-paint-roller-cover-9in-1-2nap', 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010102'),
    ('pp-match-tile-flooring-paint-roller-cover-9in-3-4nap', 'e1e1e101-1a7e-4c1d-9f03-e1e1e1010102'),
    ('pp-match-tile-flooring-screwdriver-bit-set', '5068e3a2-862e-4aff-a649-f1422bd55a04'),
    ('pp-match-tile-flooring-screwdriver-bit-set', '52a7055b-0031-4056-9d1c-ac137deb184a'),
    ('pp-match-flooring-only-rotary-hammer', 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040104'),
    ('pp-match-flooring-only-bolt-cutter-24in', 'e4e4e104-1a7e-4c1d-9f03-e4e4e1040103'),
    ('pp-match-flooring-only-circular-saw', 'e2e2e102-1a7e-4c1d-9f03-e2e2e1020101'),
    ('pp-match-flooring-only-reciprocating-saw', 'e2e2e102-1a7e-4c1d-9f03-e2e2e1020101'),
    ('pp-match-tile-flooring-wood-glue-16oz', 'e2e2e102-1a7e-4c1d-9f03-e2e2e1020104'),
    ('pp-match-flooring-only-toilet-lifter-handle', '8267c526-036d-4f5c-9f17-5409ed1f21e4'),
    ('pp-match-flooring-only-pliers-linesman', '8267c526-036d-4f5c-9f17-5409ed1f21e4'),
    ('pp-match-flooring-only-pliers-needle-nose', '8267c526-036d-4f5c-9f17-5409ed1f21e3'),
    ('pp-match-flooring-only-screwdriver-multi-bit-magnetic', '8267c526-036d-4f5c-9f17-5409ed1f21e3'),
    ('pp-match-tile-flooring-non-contact-voltage-tester', 'd15a0001-1a7e-4c1d-9f03-d15a00000002'),
    ('pp-match-flooring-only-appliance-dolly-800lb', 'd15a0001-1a7e-4c1d-9f03-d15a00000003'),
    ('pp-match-flooring-only-trim-puller', '2b5a9d0d-9963-4b33-9b10-6cf83a2e9cf4'),
    ('pp-match-flooring-only-digital-angle-finder', 'b45eb00d-1a7e-4c1d-9f03-b45e00000003'),
    ('pp-match-flooring-only-coping-saw', 'b45eb00d-1a7e-4c1d-9f03-b45e00000003'),
    ('pp-match-flooring-only-miter-saw-12in', 'b45eb00d-1a7e-4c1d-9f03-b45e00000003'),
    ('pp-match-flooring-only-miter-clamp-kit', 'b45eb00d-1a7e-4c1d-9f03-b45e00000003'),
    ('pp-match-flooring-only-jigsaw', 'b45eb00d-1a7e-4c1d-9f03-b45e00000003'),
    ('pp-match-flooring-only-finish-nailer-15ga', 'b45eb00d-1a7e-4c1d-9f03-b45e00000004'),
    ('pp-match-flooring-only-finish-nailer-16ga', 'b45eb00d-1a7e-4c1d-9f03-b45e00000004'),
    ('pp-match-flooring-only-finish-nailer-brad', 'b45eb00d-1a7e-4c1d-9f03-b45e00000004'),
    ('pp-match-flooring-only-finish-nailer-pin', 'b45eb00d-1a7e-4c1d-9f03-b45e00000004'),
    ('pp-match-tile-flooring-wood-glue-16oz', 'b45eb00d-1a7e-4c1d-9f03-b45e00000003');

  FOR r IN
    SELECT h.item_id, h.step_id, i.kind, i.library_id, i.payload
    FROM pg_temp.tile_kit_homes h
    JOIN pg_temp.tile_kit_items i ON i.item_id = h.item_id
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = r.step_id) THEN
      RAISE EXCEPTION 'Home step % is missing for %', r.step_id, r.item_id;
    END IF;
    SELECT tools, materials INTO v_tools, v_mats FROM public.operation_steps WHERE id = r.step_id;
    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements(coalesce(v_tools, '[]'::jsonb) || coalesce(v_mats, '[]'::jsonb)) e
      WHERE e.value->>'library_id' = r.library_id OR e.value->>'id' = r.item_id
    ) THEN
      CONTINUE;
    END IF;
    v_item := r.payload - 'parentId';
    IF r.kind = 'material' THEN
      UPDATE public.operation_steps
      SET materials = coalesce(materials, '[]'::jsonb) || jsonb_build_array(v_item),
          updated_at = now()
      WHERE id = r.step_id;
    ELSE
      UPDATE public.operation_steps
      SET tools = coalesce(tools, '[]'::jsonb) || jsonb_build_array(v_item),
          updated_at = now()
      WHERE id = r.step_id;
    END IF;
  END LOOP;

  FOR r IN
    SELECT i.item_id, i.kind, i.library_id, i.payload
    FROM pg_temp.tile_kit_items i
    WHERE i.item_id IN (
      'pp-match-tile-flooring-dewalt-60v-20v-charger',
      'pp-match-tile-flooring-dewalt-battery-20v-2ah',
      'pp-match-tile-flooring-dewalt-battery-20v-4ah',
      'pp-match-tile-flooring-dewalt-battery-60v-6ah'
    )
  LOOP
    v_placed := false;
    FOR v_step IN
      SELECT hs.step_id
      FROM pg_temp.tile_host_steps hs
      JOIN public.operation_steps s ON s.id = hs.step_id
      WHERE EXISTS (
        SELECT 1
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.tools) = 'array' THEN s.tools ELSE '[]'::jsonb END) e
        WHERE e.value->>'library_id' = '47f4a494-e1af-4563-9a1c-f66fc33d4e59'
      )
    LOOP
      SELECT tools, materials INTO v_tools, v_mats FROM public.operation_steps WHERE id = v_step;
      IF NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(coalesce(v_tools, '[]'::jsonb) || coalesce(v_mats, '[]'::jsonb)) e
        WHERE e.value->>'library_id' = r.library_id OR e.value->>'id' = r.item_id
      ) THEN
        UPDATE public.operation_steps
        SET tools = coalesce(tools, '[]'::jsonb) || jsonb_build_array(r.payload - 'parentId'),
            updated_at = now()
        WHERE id = v_step;
      END IF;
      v_placed := true;
    END LOOP;
    IF NOT v_placed THEN
      RAISE EXCEPTION 'No 20V work-light step for %', r.item_id;
    END IF;
  END LOOP;

  SELECT string_agg(i.item_id, ', ' ORDER BY i.item_id) INTO v_missing
  FROM pg_temp.tile_kit_items i
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_temp.tile_host_steps hs
    JOIN public.operation_steps s ON s.id = hs.step_id
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(s.tools) = 'array' THEN s.tools ELSE '[]'::jsonb END
      || CASE WHEN jsonb_typeof(s.materials) = 'array' THEN s.materials ELSE '[]'::jsonb END
    ) e
    WHERE e.value->>'id' = i.item_id OR e.value->>'library_id' = i.library_id
  );
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Catalog items still have no using step: %', v_missing;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.project_assumptions
    WHERE check_operation_step_id = v_hold_step
  ) OR EXISTS (
    SELECT 1 FROM public.operation_steps
    WHERE repeats_operation_step_id = v_hold_step
  ) THEN
    RAISE EXCEPTION 'Holding step is still referenced';
  END IF;

  DELETE FROM public.project_phases WHERE id = v_hold_phase;

  UPDATE public.projects
  SET phases = public.rebuild_phases_json_from_project_phases_internal(id),
      updated_at = now()
  WHERE id = v_host;

  IF EXISTS (
    SELECT 1
    FROM public.projects p,
         jsonb_array_elements((p.phases #>> '{}')::jsonb) phase
    WHERE p.id = v_host
      AND phase->>'name' = 'Flooring tools and materials'
  ) THEN
    RAISE EXCEPTION 'Holding phase is still on the tile host';
  END IF;

  IF (SELECT plan_end_date FROM public.project_runs WHERE id = 'bb729271-5b92-4635-8537-64c4de8ee4e8')
       IS DISTINCT FROM timestamptz '2027-02-10 02:24:00+00' THEN
    RAISE EXCEPTION 'Preserved run finish changed';
  END IF;
END;
$$;

-- Starting the project locks the schedule baseline. Before that, a later
-- schedule save replaces first_schedule_finish_at.
CREATE OR REPLACE FUNCTION public.preserve_first_schedule_finish_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF OLD.planning_completed_at IS NOT NULL
     AND OLD.first_schedule_finish_at IS NOT NULL THEN
    NEW.first_schedule_finish_at := OLD.first_schedule_finish_at;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF (SELECT plan_end_date FROM public.project_runs WHERE id = 'bb729271-5b92-4635-8537-64c4de8ee4e8')
       IS DISTINCT FROM timestamptz '2027-02-10 02:24:00+00' THEN
    RAISE EXCEPTION 'Preserved run finish changed';
  END IF;
  IF (SELECT planning_completed_at FROM public.project_runs WHERE id = 'bb729271-5b92-4635-8537-64c4de8ee4e8')
       IS DISTINCT FROM timestamptz '2026-12-28 12:41:02.787+00' THEN
    RAISE EXCEPTION 'Preserved run planning lock changed';
  END IF;
END;
$$;



