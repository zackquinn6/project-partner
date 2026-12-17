-- Tile Flooring Installation: fix phase order and replace linear schedule chain
-- with a minimal finish-to-start prerequisite DAG (Decision Tree Manager shape).
--
-- Order: Setup Dust Control first among custom work; Teardown last; demo after
-- fixture/baseboard removals; include Subfloor Removal/Installation/Finishing.
-- Deps: parallel removals/installs; caulk before fixture reinstalls; immediate
-- predecessors only (transitive edges omitted).
-- Preserves __decision_tree_config__ and __general_project_decisions__.
-- Idempotent. ASCII only.

DO $$
DECLARE
  v_project_id uuid := '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid;
  v_found uuid;

  -- Phase ids (host rows)
  v_setup uuid := '5d6f78f8-2a36-4048-abfb-c3ef919c0b26'::uuid;
  v_toilet_rem uuid := 'de6cf44d-1993-4b5b-931a-efb003142457'::uuid;
  v_dw_rem uuid := '130a7fb1-8b22-4277-9296-9d1a6abb484f'::uuid;
  v_bb_rem uuid := 'b692a79d-a310-4f6e-87b6-b41232d7d1a8'::uuid;
  v_demo uuid := '373adcbf-0a8c-42e9-9bcb-a1b100000001'::uuid;
  v_sf_rem uuid := '373adcbf-0a8c-42e9-9bcb-a5c300000301'::uuid;
  v_sf_inst uuid := '373adcbf-0a8c-42e9-9bcb-a5c300000302'::uuid;
  v_sf_fin uuid := '373adcbf-0a8c-42e9-9bcb-a5c300000303'::uuid;
  v_seal uuid := '5cdca101-7b8b-470d-89a9-8da5e9702c01'::uuid;
  v_level uuid := '900c3bb5-92f6-4cf3-9d66-6ca8f9d3d6ae'::uuid;
  v_prep uuid := '29f8a65e-22a3-42ff-8159-ed3a31bbd012'::uuid;
  v_install uuid := 'b4dfcd6d-edfa-4099-ae7f-2ea443acfbeb'::uuid;
  v_grout uuid := 'bab07c52-f77c-4ad0-94ec-f94da18afc88'::uuid;
  v_caulk uuid := '1f2cbdad-3448-4b8e-8d54-c31695201503'::uuid;
  v_dw_inst uuid := '2de66a27-6bfb-4bc9-996a-dd2873a05768'::uuid;
  v_toilet_inst uuid := 'be4e712b-77dd-49ab-ab7d-a94c03497eb4'::uuid;
  v_bb_stain uuid := '2ee588fe-f77b-4a5e-85d4-1dfb3aad5200'::uuid;
  v_bb_paint uuid := '592964d7-caa0-449b-956c-19e6e93e87a7'::uuid;
  v_sand uuid := '08367bf7-c835-4f34-bff7-afce04d55414'::uuid;
  v_stain uuid := '12c7cd82-503c-4db0-a42c-0c48330f10d2'::uuid;
  v_paint uuid := 'e9fccd69-5e88-4dfa-9e20-dee783a5c448'::uuid;
  v_teardown uuid := '6f715d2c-5aa2-404a-9897-0e009eb1c65a'::uuid;

  v_existing jsonb;
  v_dt jsonb;
  v_gpd jsonb;
  v_edges jsonb := '{}'::jsonb;
  v_merged jsonb;
  v_key text;
  v_missing text[];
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

  -- Confirm all expected host phases exist
  SELECT array_agg(x.missing)
  INTO v_missing
  FROM (
    SELECT t.name AS missing
    FROM (
      VALUES
        (v_setup, 'Setup Dust Control'),
        (v_toilet_rem, 'Toilet Removal'),
        (v_dw_rem, 'Dishwasher Removal'),
        (v_bb_rem, 'Baseboard Removal'),
        (v_demo, 'Remove Tile Floor'),
        (v_sf_rem, 'Subfloor Removal'),
        (v_sf_inst, 'Subfloor Installation'),
        (v_sf_fin, 'Subfloor Finishing'),
        (v_seal, 'Prepare Floor & Seal'),
        (v_level, 'Apply Self-Leveler'),
        (v_prep, 'Prepare subfloor'),
        (v_install, 'Install'),
        (v_grout, 'Grout & Finish'),
        (v_caulk, 'Caulking Application'),
        (v_dw_inst, 'Dishwasher Installation'),
        (v_toilet_inst, 'Toilet Installation'),
        (v_bb_stain, 'Baseboard Installation: Stain-grade'),
        (v_bb_paint, 'Baseboard Installation: Paint-grade'),
        (v_sand, 'Sanding & Filling'),
        (v_stain, 'Staining & Finishing'),
        (v_paint, 'Wood Trim Interior Painting'),
        (v_teardown, 'Teardown Dust Control')
    ) AS t(id, name)
    LEFT JOIN public.project_phases pp
      ON pp.id = t.id AND pp.project_id = v_project_id
    WHERE pp.id IS NULL
  ) x;

  IF v_missing IS NOT NULL AND coalesce(array_length(v_missing, 1), 0) > 0 THEN
    RAISE EXCEPTION
      'Tile host missing phases: %',
      array_to_string(v_missing, ', ');
  END IF;

  -- Pass 1: move to high temp positions to avoid collisions
  UPDATE public.project_phases pp
  SET
    position_rule = 'nth',
    position_value = CASE pp.id
      WHEN v_setup THEN 1004
      WHEN v_toilet_rem THEN 1005
      WHEN v_dw_rem THEN 1006
      WHEN v_bb_rem THEN 1007
      WHEN v_demo THEN 1008
      WHEN v_sf_rem THEN 1009
      WHEN v_sf_inst THEN 1010
      WHEN v_sf_fin THEN 1011
      WHEN v_seal THEN 1012
      WHEN v_level THEN 1013
      WHEN v_prep THEN 1014
      WHEN v_install THEN 1015
      WHEN v_grout THEN 1016
      WHEN v_caulk THEN 1017
      WHEN v_dw_inst THEN 1018
      WHEN v_toilet_inst THEN 1019
      WHEN v_bb_stain THEN 1020
      WHEN v_bb_paint THEN 1021
      WHEN v_sand THEN 1022
      WHEN v_stain THEN 1023
      WHEN v_paint THEN 1024
      WHEN v_teardown THEN 1025
      ELSE pp.position_value
    END,
    updated_at = now()
  WHERE pp.project_id = v_project_id
    AND pp.id IN (
      v_setup, v_toilet_rem, v_dw_rem, v_bb_rem, v_demo,
      v_sf_rem, v_sf_inst, v_sf_fin, v_seal, v_level,
      v_prep, v_install, v_grout, v_caulk, v_dw_inst, v_toilet_inst,
      v_bb_stain, v_bb_paint, v_sand, v_stain, v_paint, v_teardown
    );

  -- Pass 2: final positions (foundation slots 1-3 reserved)
  UPDATE public.project_phases pp
  SET
    position_rule = 'nth',
    position_value = CASE pp.id
      WHEN v_setup THEN 4
      WHEN v_toilet_rem THEN 5
      WHEN v_dw_rem THEN 6
      WHEN v_bb_rem THEN 7
      WHEN v_demo THEN 8
      WHEN v_sf_rem THEN 9
      WHEN v_sf_inst THEN 10
      WHEN v_sf_fin THEN 11
      WHEN v_seal THEN 12
      WHEN v_level THEN 13
      WHEN v_prep THEN 14
      WHEN v_install THEN 15
      WHEN v_grout THEN 16
      WHEN v_caulk THEN 17
      WHEN v_dw_inst THEN 18
      WHEN v_toilet_inst THEN 19
      WHEN v_bb_stain THEN 20
      WHEN v_bb_paint THEN 21
      WHEN v_sand THEN 22
      WHEN v_stain THEN 23
      WHEN v_paint THEN 24
      WHEN v_teardown THEN 25
      ELSE pp.position_value
    END,
    updated_at = now()
  WHERE pp.project_id = v_project_id
    AND pp.id IN (
      v_setup, v_toilet_rem, v_dw_rem, v_bb_rem, v_demo,
      v_sf_rem, v_sf_inst, v_sf_fin, v_seal, v_level,
      v_prep, v_install, v_grout, v_caulk, v_dw_inst, v_toilet_inst,
      v_bb_stain, v_bb_paint, v_sand, v_stain, v_paint, v_teardown
    );

  -- Minimal FS predecessor map (key = later work)
  v_edges := jsonb_build_object(
    v_toilet_rem::text, jsonb_build_array(v_setup::text),
    v_dw_rem::text, jsonb_build_array(v_setup::text),
    v_bb_rem::text, jsonb_build_array(v_setup::text),
    v_demo::text, jsonb_build_array(v_toilet_rem::text, v_dw_rem::text, v_bb_rem::text),
    v_sf_rem::text, jsonb_build_array(v_demo::text),
    v_sf_inst::text, jsonb_build_array(v_sf_rem::text),
    v_sf_fin::text, jsonb_build_array(v_sf_inst::text),
    v_seal::text, jsonb_build_array(v_sf_fin::text),
    v_level::text, jsonb_build_array(v_seal::text),
    v_prep::text, jsonb_build_array(v_level::text),
    v_install::text, jsonb_build_array(v_prep::text),
    v_grout::text, jsonb_build_array(v_install::text),
    v_caulk::text, jsonb_build_array(v_grout::text),
    v_dw_inst::text, jsonb_build_array(v_caulk::text),
    v_toilet_inst::text, jsonb_build_array(v_caulk::text),
    v_bb_stain::text, jsonb_build_array(v_caulk::text),
    v_bb_paint::text, jsonb_build_array(v_caulk::text),
    v_sand::text, jsonb_build_array(v_bb_stain::text),
    v_stain::text, jsonb_build_array(v_sand::text),
    v_paint::text, jsonb_build_array(v_bb_paint::text),
    v_teardown::text, jsonb_build_array(
      v_stain::text, v_paint::text, v_dw_inst::text, v_toilet_inst::text
    )
  );

  SELECT COALESCE(p.scheduling_prerequisites, '{}'::jsonb)
  INTO v_existing
  FROM public.projects p
  WHERE p.id = v_project_id;

  v_dt := v_existing -> '__decision_tree_config__';
  v_gpd := v_existing -> '__general_project_decisions__';

  -- Drop prior string[] edges; keep non-array / reserved values then overlay DAG
  v_merged := '{}'::jsonb;
  FOR v_key IN SELECT jsonb_object_keys(v_existing)
  LOOP
    IF v_key IN ('__decision_tree_config__', '__general_project_decisions__') THEN
      CONTINUE;
    END IF;
    IF jsonb_typeof(v_existing -> v_key) = 'array' THEN
      CONTINUE;
    END IF;
    v_merged := v_merged || jsonb_build_object(v_key, v_existing -> v_key);
  END LOOP;

  v_merged := v_merged || v_edges;
  IF v_dt IS NOT NULL THEN
    v_merged := jsonb_set(v_merged, '{__decision_tree_config__}', v_dt, true);
  END IF;
  IF v_gpd IS NOT NULL THEN
    v_merged := jsonb_set(v_merged, '{__general_project_decisions__}', v_gpd, true);
  END IF;

  UPDATE public.projects
  SET
    scheduling_prerequisites = v_merged,
    phases = public.rebuild_phases_json_from_project_phases_internal(v_project_id),
    updated_at = now()
  WHERE id = v_project_id;

  RAISE NOTICE
    'Tile Flooring phase order + minimal prereq DAG applied (project %)',
    v_project_id;
END;
$$;
