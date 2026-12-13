-- Success Guarantee content: foundation assumptions, Tile Flooring assumptions, and Tile
-- pre-built rework paths. Spec: docs/SUCCESS_GUARANTEE.md. Requires
-- 20261213220000_success_guarantee_schema.sql.
--
-- Rework paths are flow_type = 'rework' operations on Tile owned phases. Each has new steps
-- (with instructions, outputs, tools, materials, process variables, time, PFMEA) and loop-back
-- steps that re-run an existing step by reference. Triggers link every Tile-owned failure mode
-- to the path that recovers it; failure modes on the rework steps loop back to their own path.
-- Register risks are not authored on rework steps: the run sync copies every template register
-- row onto every run, and rework steps are not in the plan until triggered.
--
-- ASCII only. No em dashes. Idempotent: stable UUIDs, ON CONFLICT, delete-then-insert for
-- PFMEA children and triggers owned by this bundle.

-- ===========================================================================
-- Session helpers (pg_temp, dropped with the session)
-- ===========================================================================
CREATE OR REPLACE FUNCTION pg_temp.rw_library_entry(
  p_kind text, p_key text, p_entry_id text, p_purpose text
)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v jsonb;
BEGIN
  IF p_kind = 'tool' THEN
    SELECT jsonb_build_object(
      'id', p_entry_id, 'name', t.name, 'library_id', t.id, 'description', t.description,
      'category', t.category, 'alternates', t.alternates, 'quantity', 1, 'purpose', p_purpose
    ) INTO v
    FROM public.tools t
    JOIN public.vocab_keys k ON k.public_key = t.public_key AND k.removed_at IS NULL
    WHERE t.public_key = p_key;
  ELSIF p_kind = 'material' THEN
    SELECT jsonb_build_object(
      'id', p_entry_id, 'name', m.name, 'library_id', m.id, 'description', m.description,
      'category', m.category, 'unit', m.unit, 'unit_size', m.unit_size,
      'alternates', m.alternates, 'quantity', 1, 'purpose', p_purpose
    ) INTO v
    FROM public.materials m
    JOIN public.vocab_keys k ON k.public_key = m.public_key AND k.removed_at IS NULL
    WHERE m.public_key = p_key;
  ELSE
    RAISE EXCEPTION 'Unknown library kind %', p_kind;
  END IF;
  IF v IS NULL THEN
    RAISE EXCEPTION 'Library % % not found or removed', p_kind, p_key;
  END IF;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.rw_new_step(
  p_id uuid, p_op uuid, p_title text, p_desc text, p_order integer, p_skill text,
  p_low numeric, p_med numeric, p_high numeric,
  p_outputs jsonb, p_tools jsonb, p_materials jsonb, p_pvars jsonb
)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO public.operation_steps (
    id, operation_id, step_title, description, display_order, flow_type, step_type,
    number_of_workers, skill_level, allow_content_edit,
    time_estimate_low, time_estimate_med, time_estimate_high,
    outputs, tools, materials, process_variables, repeats_operation_step_id
  ) VALUES (
    p_id, p_op, p_title, p_desc, p_order, 'prime', 'prime',
    1, p_skill, false,
    p_low, p_med, p_high,
    p_outputs, p_tools, p_materials, p_pvars, NULL
  )
  ON CONFLICT (id) DO UPDATE SET
    operation_id = EXCLUDED.operation_id,
    step_title = EXCLUDED.step_title,
    description = EXCLUDED.description,
    display_order = EXCLUDED.display_order,
    flow_type = EXCLUDED.flow_type,
    step_type = EXCLUDED.step_type,
    number_of_workers = EXCLUDED.number_of_workers,
    skill_level = EXCLUDED.skill_level,
    allow_content_edit = EXCLUDED.allow_content_edit,
    time_estimate_low = EXCLUDED.time_estimate_low,
    time_estimate_med = EXCLUDED.time_estimate_med,
    time_estimate_high = EXCLUDED.time_estimate_high,
    outputs = EXCLUDED.outputs,
    tools = EXCLUDED.tools,
    materials = EXCLUDED.materials,
    process_variables = EXCLUDED.process_variables,
    repeats_operation_step_id = NULL,
    updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.rw_loop_step(
  p_id uuid, p_op uuid, p_title text, p_desc text, p_order integer, p_repeats uuid
)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.operation_steps WHERE id = p_repeats) THEN
    RAISE EXCEPTION 'Loop-back target step % does not exist', p_repeats;
  END IF;
  INSERT INTO public.operation_steps (
    id, operation_id, step_title, description, display_order, flow_type,
    allow_content_edit, repeats_operation_step_id
  ) VALUES (
    p_id, p_op, p_title, p_desc, p_order, 'prime', false, p_repeats
  )
  ON CONFLICT (id) DO UPDATE SET
    operation_id = EXCLUDED.operation_id,
    step_title = EXCLUDED.step_title,
    description = EXCLUDED.description,
    display_order = EXCLUDED.display_order,
    flow_type = EXCLUDED.flow_type,
    allow_content_edit = EXCLUDED.allow_content_edit,
    repeats_operation_step_id = EXCLUDED.repeats_operation_step_id,
    updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.rw_instr(
  p_step uuid, p_level text, p_prefix text,
  p_bg text, p_ins text, p_er text, p_safety text
)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO public.step_instructions (step_id, instruction_level, content)
  VALUES (
    p_step,
    p_level,
    jsonb_build_array(
      jsonb_build_object('id', p_prefix || '-safe', 'type', 'safety-warning', 'title', 'Safety',
        'content', p_safety, 'severity', 'high', 'width', 'full', 'alignment', 'left', 'display_order', 0),
      jsonb_build_object('id', p_prefix || '-bg', 'type', 'text', 'title', 'Background/Need-to-Know',
        'content', p_bg, 'width', 'full', 'alignment', 'left', 'display_order', 1),
      jsonb_build_object('id', p_prefix || '-ins', 'type', 'text', 'title', 'Instructions',
        'content', p_ins, 'width', 'full', 'alignment', 'left', 'display_order', 2),
      jsonb_build_object('id', p_prefix || '-er', 'type', 'text', 'title', 'Error-Recovery',
        'content', p_er, 'width', 'full', 'alignment', 'left', 'display_order', 3)
    )
  )
  ON CONFLICT (step_id, instruction_level) DO UPDATE SET
    content = EXCLUDED.content,
    updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.rw_pfmea(
  p_project uuid, p_step uuid, p_output text, p_req uuid, p_fm uuid,
  p_req_text text, p_fm_text text, p_sev integer, p_effect text,
  p_cause text, p_occ integer, p_driver text,
  p_prevention text, p_detection text, p_det integer
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_cause uuid;
BEGIN
  DELETE FROM public.pfmea_action_items WHERE failure_mode_id = p_fm;
  DELETE FROM public.pfmea_controls WHERE failure_mode_id = p_fm;
  DELETE FROM public.pfmea_potential_causes WHERE failure_mode_id = p_fm;
  DELETE FROM public.pfmea_potential_effects WHERE failure_mode_id = p_fm;
  DELETE FROM public.pfmea_failure_modes WHERE id = p_fm;
  DELETE FROM public.pfmea_requirements WHERE id = p_req;

  INSERT INTO public.pfmea_requirements (id, project_id, operation_step_id, output_id, requirement_text, display_order)
  VALUES (p_req, p_project, p_step, p_output, p_req_text, 1);

  INSERT INTO public.pfmea_failure_modes (id, project_id, operation_step_id, requirement_id, failure_mode, severity_score)
  VALUES (p_fm, p_project, p_step, p_req, p_fm_text, p_sev);

  INSERT INTO public.pfmea_potential_effects (failure_mode_id, effect_description, severity_score)
  VALUES (p_fm, p_effect, p_sev);

  INSERT INTO public.pfmea_potential_causes (
    failure_mode_id, cause_description, occurrence_score, occurrence_driver,
    implicated_item_kind, implicated_item_id
  ) VALUES (
    p_fm, p_cause, p_occ, p_driver, 'output', p_output
  )
  RETURNING id INTO v_cause;

  INSERT INTO public.pfmea_controls (
    failure_mode_id, cause_id, control_description, control_type, detection_score, control_strength
  ) VALUES
    (p_fm, v_cause, p_prevention, 'prevention', NULL, 'procedural'),
    (p_fm, v_cause, p_detection, 'detection', p_det, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.rw_output(
  p_id text, p_name text, p_desc text, p_type text, p_requirement text, p_checks text,
  p_inputs jsonb, p_effects text, p_must text
)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'id', p_id, 'name', p_name, 'description', p_desc, 'type', p_type,
    'requirement', p_requirement, 'qualityChecks', p_checks, 'keyInputs', p_inputs,
    'potentialEffects', p_effects, 'mustGetRight', p_must
  );
$$;

CREATE OR REPLACE FUNCTION pg_temp.rw_pvar(p_id text, p_name text, p_desc text, p_unit text)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'id', p_id, 'name', p_name, 'type', 'process', 'description', p_desc,
    'unit', p_unit, 'required', true
  );
$$;

-- ===========================================================================
-- Foundation assumptions (every run)
-- ===========================================================================
DO $foundation$
DECLARE
  v_foundation uuid := public.standard_foundation_project_id();
BEGIN
  INSERT INTO public.project_assumptions (
    id, project_id, statement, category, protected_goals, handling, display_order
  ) VALUES
  ('373adcbf-0a8c-42e9-9bcb-a5c700000001'::uuid, v_foundation,
   'The home structure is sound: no active foundation movement, sagging framing, or water intrusion in the work area.',
   'structure', ARRAY['quality', 'schedule'], 'accepted', 1),
  ('373adcbf-0a8c-42e9-9bcb-a5c700000002'::uuid, v_foundation,
   'No natural disaster, fire, flood, or severe storm damages the home during the project.',
   'external_events', ARRAY['quality', 'schedule'], 'accepted', 2),
  ('373adcbf-0a8c-42e9-9bcb-a5c700000003'::uuid, v_foundation,
   'Power and water stay available at the work area on scheduled work days.',
   'utilities', ARRAY['schedule'], 'accepted', 3),
  ('373adcbf-0a8c-42e9-9bcb-a5c700000004'::uuid, v_foundation,
   'The people doing the work can kneel, lift, and work for the session lengths the schedule plans.',
   'user', ARRAY['quality', 'schedule'], 'accepted', 4),
  ('373adcbf-0a8c-42e9-9bcb-a5c700000005'::uuid, v_foundation,
   'The work is done by you and the helpers in the plan, not by hired trades following their own methods.',
   'user', ARRAY['quality', 'schedule'], 'accepted', 5),
  ('373adcbf-0a8c-42e9-9bcb-a5c700000006'::uuid, v_foundation,
   'Materials match the products in the plan and are used before their use-by dates.',
   'materials', ARRAY['quality'], 'accepted', 6),
  ('373adcbf-0a8c-42e9-9bcb-a5c700000007'::uuid, v_foundation,
   'Permits, inspections, and HOA approvals the work needs are in place before the related work starts.',
   'external_events', ARRAY['schedule'], 'accepted', 7),
  ('373adcbf-0a8c-42e9-9bcb-a5c700000008'::uuid, v_foundation,
   'No asbestos, lead paint, or other hazardous material is disturbed beyond what the home-era checks in your plan identified.',
   'structure', ARRAY['schedule'], 'accepted', 8),
  ('373adcbf-0a8c-42e9-9bcb-a5c700000009'::uuid, v_foundation,
   'The home is not sold, vacated, or put under a stop-work order during the project.',
   'external_events', ARRAY['schedule'], 'accepted', 9)
  ON CONFLICT (id) DO UPDATE SET
    project_id = EXCLUDED.project_id,
    statement = EXCLUDED.statement,
    category = EXCLUDED.category,
    protected_goals = EXCLUDED.protected_goals,
    handling = EXCLUDED.handling,
    check_operation_step_id = NULL,
    check_output_id = NULL,
    branch_operation_id = NULL,
    display_order = EXCLUDED.display_order;

  RAISE NOTICE 'Foundation assumptions seeded on project %', v_foundation;
END
$foundation$;

-- ===========================================================================
-- Tile Flooring: assumptions + rework paths
-- ===========================================================================
DO $tile$
DECLARE
  v_tile uuid;
  v_count integer;

  v_phase_prep uuid;
  v_phase_install uuid;
  v_phase_grout uuid;

  -- Existing Tile steps
  v_step_inspect CONSTANT uuid := '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid;
  v_step_layout CONSTANT uuid := '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'::uuid;
  v_step_spread CONSTANT uuid := '4738a5a5-8caf-4185-afa6-b8e6711e005b'::uuid;
  v_step_set CONSTANT uuid := '876a00bb-c501-473d-8d47-e88c57fe3b71'::uuid;
  v_step_cut_tile CONSTANT uuid := '1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid;
  v_step_cut_backer CONSTANT uuid := '90428c0f-db43-4efe-9906-3e1469f9b7ba'::uuid;
  v_step_inspect_set CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000001'::uuid;
  v_step_sealer CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000004'::uuid;
  v_step_clips CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000005'::uuid;
  v_step_final CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid;
  v_step_mem_spread uuid;
  v_step_mem_embed uuid;
  v_step_fasten uuid;
  v_step_tape uuid;
  v_step_prep_grout uuid;
  v_step_cure uuid;
  v_step_pack uuid;

  -- Subfloor Replacement (adopted on Tile) steps and phase
  v_sf_phase_removal CONSTANT uuid := 'e2e2e102-1a7e-4c1d-9f01-e2e2e1020001'::uuid;
  v_sf_step_cut CONSTANT uuid := 'e2e2e102-1a7e-4c1d-9f03-e2e2e1020101'::uuid;
  v_sf_step_joist CONSTANT uuid := 'e2e2e102-1a7e-4c1d-9f03-e2e2e1020102'::uuid;
  v_sf_step_drylay CONSTANT uuid := 'e2e2e102-1a7e-4c1d-9f03-e2e2e1020103'::uuid;
  v_sf_step_glue CONSTANT uuid := 'e2e2e102-1a7e-4c1d-9f03-e2e2e1020104'::uuid;
  v_sf_step_bounce CONSTANT uuid := 'e2e2e102-1a7e-4c1d-9f03-e2e2e1020106'::uuid;

  -- Existing Tile failure modes
  v_fm_ci_flat CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c200000201'::uuid;
  v_fm_ci_moist CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c200000202'::uuid;
  v_fm_tm_cov CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c200000203'::uuid;
  v_fm_mem_bond CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c200000204'::uuid;
  v_fm_fb_plane CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c200000205'::uuid;
  v_fm_tb_seal CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c200000206'::uuid;
  v_fm_lay_cut CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c200000207'::uuid;
  v_fm_ts_cov CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c200000208'::uuid;
  v_fm_ts_class CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c200000209'::uuid;
  v_fm_pl_lip CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c20000020a'::uuid;
  v_fm_pl_ej CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c20000020b'::uuid;
  v_fm_pg_cure CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c20000020c'::uuid;
  v_fm_ag_pack CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c20000020d'::uuid;
  v_fm_ag_ej CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c20000020e'::uuid;
  v_fm_cut_a CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c300000201'::uuid;
  v_fm_cut_b CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c300000202'::uuid;
  v_fm_bk_a CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c300000203'::uuid;
  v_fm_clips_a CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000201'::uuid;
  v_fm_clips_b CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000202'::uuid;
  v_fm_clips_c CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000203'::uuid;
  v_fm_final_a CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000204'::uuid;
  v_fm_final_b CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000205'::uuid;
  v_fm_final_c CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000206'::uuid;

  -- Rework operations
  v_rw_substrate CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c400000001'::uuid;
  v_rw_membrane CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c400000002'::uuid;
  v_rw_backer CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c400000003'::uuid;
  v_rw_layout CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c400000004'::uuid;
  v_rw_reset CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c400000005'::uuid;
  v_rw_early_grout CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c400000006'::uuid;
  v_rw_regrout CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c400000007'::uuid;
  v_rw_replace CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c400000008'::uuid;
  v_rw_soft_subfloor CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c400000009'::uuid;

  -- New rework steps
  v_s01 CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c500000001'::uuid;
  v_s03 CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c500000003'::uuid;
  v_s06 CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c500000006'::uuid;
  v_s10 CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c500000010'::uuid;
  v_s13 CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c500000013'::uuid;
  v_s16 CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c500000016'::uuid;
  v_s20 CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c500000020'::uuid;
  v_s22 CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c500000022'::uuid;
  v_s23 CONSTANT uuid := '373adcbf-0a8c-42e9-9bcb-a5c500000023'::uuid;

  v_sl_branch_op uuid;
  v_sf_branch_op uuid;
  v_uncovered text;

  v_dust_safety CONSTANT text :=
    'Grinding, raking, or breaking out cementitious material makes respirable silica dust. Use a vacuum shroud or shop vac at the source, wear a fitted respirator and safety glasses, and keep others out of the room.';
  v_blade_safety CONSTANT text :=
    'Utility and oscillating blades slip on membrane and mortar. Cut away from your hands and knees, wear cut-resistant gloves, and keep the blade guard on.';
BEGIN
  -- -------------------------------------------------------------------------
  -- Resolve Tile, owned phases, and steps
  -- -------------------------------------------------------------------------
  SELECT p.id INTO v_tile
  FROM public.projects p
  WHERE lower(btrim(p.name)) = 'tile flooring installation'
    AND p.parent_project_id IS NULL
  ORDER BY p.is_current_version DESC NULLS LAST, p.updated_at DESC NULLS LAST
  LIMIT 1;
  IF v_tile IS NULL THEN
    RAISE EXCEPTION 'Tile Flooring Installation root project not found.';
  END IF;

  SELECT pp.id INTO v_phase_prep FROM public.project_phases pp
  WHERE pp.project_id = v_tile AND pp.is_standard IS NOT TRUE AND pp.is_linked IS NOT TRUE
    AND pp.source_phase_id IS NULL AND pp.source_project_id IS NULL
    AND lower(btrim(pp.name)) = 'prepare subfloor';
  SELECT pp.id INTO v_phase_install FROM public.project_phases pp
  WHERE pp.project_id = v_tile AND pp.is_standard IS NOT TRUE AND pp.is_linked IS NOT TRUE
    AND pp.source_phase_id IS NULL AND pp.source_project_id IS NULL
    AND lower(btrim(pp.name)) = 'install';
  SELECT pp.id INTO v_phase_grout FROM public.project_phases pp
  WHERE pp.project_id = v_tile AND pp.is_standard IS NOT TRUE AND pp.is_linked IS NOT TRUE
    AND pp.source_phase_id IS NULL AND pp.source_project_id IS NULL
    AND lower(btrim(pp.name)) IN ('grout & finish', 'grout and finish');
  IF v_phase_prep IS NULL OR v_phase_install IS NULL OR v_phase_grout IS NULL THEN
    RAISE EXCEPTION 'Tile owned phases did not resolve (prep=%, install=%, grout=%).',
      v_phase_prep, v_phase_install, v_phase_grout;
  END IF;

  SELECT os.id INTO v_step_mem_spread FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  WHERE po.phase_id = v_phase_prep AND lower(btrim(os.step_title)) = 'spread mortar for membrane';
  SELECT os.id INTO v_step_mem_embed FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  WHERE po.phase_id = v_phase_prep AND lower(btrim(os.step_title)) = 'embed membrane and detail seams';
  SELECT os.id INTO v_step_fasten FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  WHERE po.phase_id = v_phase_prep AND lower(btrim(os.step_title)) = 'fasten backer to subfloor';
  SELECT os.id INTO v_step_tape FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  WHERE po.phase_id = v_phase_prep AND lower(btrim(os.step_title)) = 'tape or mesh seams and embed';
  SELECT os.id INTO v_step_prep_grout FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  WHERE po.phase_id = v_phase_grout AND lower(btrim(os.step_title)) = 'prepare joints for grout';
  SELECT os.id INTO v_step_cure FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  WHERE po.phase_id = v_phase_grout AND lower(btrim(os.step_title)) = 'cure thinset before grouting';
  SELECT os.id INTO v_step_pack FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  WHERE po.phase_id = v_phase_grout AND lower(btrim(os.step_title)) = 'pack grout and initial clean';

  IF v_step_mem_spread IS NULL OR v_step_mem_embed IS NULL OR v_step_fasten IS NULL
    OR v_step_tape IS NULL OR v_step_prep_grout IS NULL OR v_step_cure IS NULL OR v_step_pack IS NULL THEN
    RAISE EXCEPTION
      'Tile steps did not resolve (mem_spread=%, mem_embed=%, fasten=%, tape=%, prep_grout=%, cure=%, pack=%).',
      v_step_mem_spread, v_step_mem_embed, v_step_fasten, v_step_tape, v_step_prep_grout, v_step_cure, v_step_pack;
  END IF;

  SELECT count(*)::integer INTO v_count FROM public.operation_steps
  WHERE id IN (v_step_inspect, v_step_layout, v_step_spread, v_step_set, v_step_cut_tile,
               v_step_cut_backer, v_step_inspect_set, v_step_sealer, v_step_clips, v_step_final,
               v_sf_step_cut, v_sf_step_joist, v_sf_step_drylay, v_sf_step_glue, v_sf_step_bounce);
  IF v_count <> 15 THEN
    RAISE EXCEPTION 'Expected 15 referenced steps to exist, found %.', v_count;
  END IF;

  -- Branch operations for checked / branched assumptions (adopted companion phases on Tile)
  SELECT po.id INTO v_sl_branch_op
  FROM public.project_phases pp
  JOIN public.projects sp ON sp.id = pp.source_project_id
  JOIN public.phase_operations po ON po.phase_id = pp.source_phase_id
  WHERE pp.project_id = v_tile
    AND pp.is_linked IS TRUE
    AND lower(btrim(sp.name)) = 'self-leveler application'
    AND po.flow_type IS DISTINCT FROM 'rework'
  ORDER BY pp.position_value NULLS LAST, po.display_order
  LIMIT 1;
  IF v_sl_branch_op IS NULL THEN
    RAISE EXCEPTION 'Tile has no adopted Self-Leveler Application operation to branch to.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.project_phases pp
    WHERE pp.project_id = v_tile AND pp.source_phase_id = v_sf_phase_removal
  ) THEN
    RAISE EXCEPTION 'Tile has not adopted the Subfloor Replacement removal phase.';
  END IF;
  SELECT po.id INTO v_sf_branch_op
  FROM public.phase_operations po
  WHERE po.phase_id = v_sf_phase_removal AND po.flow_type IS DISTINCT FROM 'rework'
  ORDER BY po.display_order
  LIMIT 1;
  IF v_sf_branch_op IS NULL THEN
    RAISE EXCEPTION 'Subfloor Replacement removal phase has no operation to branch to.';
  END IF;

  -- -------------------------------------------------------------------------
  -- Tile assumptions
  -- -------------------------------------------------------------------------
  INSERT INTO public.project_assumptions (
    id, project_id, statement, category, protected_goals, handling,
    check_operation_step_id, check_output_id, branch_operation_id, display_order
  ) VALUES
  ('373adcbf-0a8c-42e9-9bcb-a5c600000001'::uuid, v_tile,
   'Subfloor flatness is inside the limit for your tile size, or out-of-flat areas are leveled in the Self-Leveler phases before underlayment.',
   'structure', ARRAY['quality', 'schedule'], 'checked',
   v_step_inspect, 'out-ci-flat', v_sl_branch_op, 1),
  ('373adcbf-0a8c-42e9-9bcb-a5c600000002'::uuid, v_tile,
   'The subfloor is firm and dry, or soft and wet sections are replaced in the Subfloor Replacement phases before underlayment.',
   'structure', ARRAY['quality', 'schedule'], 'checked',
   v_step_inspect, 'out-ci-moist', v_sf_branch_op, 2),
  ('373adcbf-0a8c-42e9-9bcb-a5c600000003'::uuid, v_tile,
   'Joists under the floor are stiff enough for tile (about L/360 for ceramic and porcelain, L/720 for natural stone), or they are repaired in the Subfloor Replacement phases.',
   'structure', ARRAY['quality'], 'branched',
   NULL, NULL, v_sf_branch_op, 3),
  ('373adcbf-0a8c-42e9-9bcb-a5c600000004'::uuid, v_tile,
   'The room stays between 50 and 100 F from mortar placement until the grout has cured.',
   'environment', ARRAY['quality', 'schedule'], 'accepted',
   NULL, NULL, NULL, 4),
  ('373adcbf-0a8c-42e9-9bcb-a5c600000005'::uuid, v_tile,
   'Delivered tile matches the selected size, thickness, and shade lot, with enough overage for cuts and breakage.',
   'materials', ARRAY['quality', 'schedule'], 'accepted',
   NULL, NULL, NULL, 5),
  ('373adcbf-0a8c-42e9-9bcb-a5c600000006'::uuid, v_tile,
   'Nobody walks on newly set tile before the mortar walk-on time on the bag.',
   'user', ARRAY['quality'], 'accepted',
   NULL, NULL, NULL, 6),
  ('373adcbf-0a8c-42e9-9bcb-a5c600000007'::uuid, v_tile,
   'No radiant heat, plumbing, or wiring is embedded where the plan cuts, grinds, or fastens into the floor.',
   'structure', ARRAY['quality', 'schedule'], 'accepted',
   NULL, NULL, NULL, 7),
  ('373adcbf-0a8c-42e9-9bcb-a5c600000008'::uuid, v_tile,
   'Existing flooring and adhesive are fully removed down to the subfloor before Assess substrate starts.',
   'structure', ARRAY['quality', 'schedule'], 'accepted',
   NULL, NULL, NULL, 8)
  ON CONFLICT (id) DO UPDATE SET
    project_id = EXCLUDED.project_id,
    statement = EXCLUDED.statement,
    category = EXCLUDED.category,
    protected_goals = EXCLUDED.protected_goals,
    handling = EXCLUDED.handling,
    check_operation_step_id = EXCLUDED.check_operation_step_id,
    check_output_id = EXCLUDED.check_output_id,
    branch_operation_id = EXCLUDED.branch_operation_id,
    display_order = EXCLUDED.display_order;

  -- -------------------------------------------------------------------------
  -- Rework operations (flow_type = rework; excluded from projects.phases)
  -- -------------------------------------------------------------------------
  INSERT INTO public.phase_operations (id, phase_id, operation_name, operation_description, display_order, flow_type)
  VALUES
  (v_rw_substrate, v_phase_prep, 'Rework: grind substrate high spots',
   'Grind high spots the flatness check missed, then re-inspect the substrate.', 101, 'rework'),
  (v_rw_soft_subfloor, v_phase_prep, 'Rework: replace soft or wet subfloor sections',
   'Cut out and replace soft or wet decking found after inspection, then re-inspect.', 102, 'rework'),
  (v_rw_membrane, v_phase_prep, 'Rework: re-bond the uncoupling membrane',
   'Cut out unbonded membrane and re-spread and re-embed that section.', 103, 'rework'),
  (v_rw_backer, v_phase_prep, 'Rework: re-fasten or reset backer board',
   'Fix rocking, stacked-seam, or untaped backer panels and re-run the backer steps.', 104, 'rework'),
  (v_rw_layout, v_phase_install, 'Rework: correct the layout before setting continues',
   'Lift tile set off the wrong line, re-snap the layout, and re-cut to it.', 101, 'rework'),
  (v_rw_reset, v_phase_install, 'Rework: remove and reset failed tile before grout',
   'Remove tile that failed coverage, lippage, or movement-joint checks and reset it.', 102, 'rework'),
  (v_rw_early_grout, v_phase_grout, 'Rework: restart the cure after early grout',
   'Rake out grout placed before the thinset cured, wait out the cure, and grout again.', 101, 'rework'),
  (v_rw_regrout, v_phase_grout, 'Rework: rake out and re-grout failed joints',
   'Rake out underfilled, cracked, or joint-bridging grout and pack it again.', 102, 'rework'),
  (v_rw_replace, v_phase_grout, 'Rework: replace finished tile and re-grout',
   'Cut out and replace finished tile that fails the final inspection, then cure and grout the repair.', 103, 'rework')
  ON CONFLICT (id) DO UPDATE SET
    phase_id = EXCLUDED.phase_id,
    operation_name = EXCLUDED.operation_name,
    operation_description = EXCLUDED.operation_description,
    display_order = EXCLUDED.display_order,
    flow_type = EXCLUDED.flow_type,
    updated_at = now();

  -- -------------------------------------------------------------------------
  -- R1 Grind substrate high spots
  -- -------------------------------------------------------------------------
  PERFORM pg_temp.rw_new_step(
    v_s01, v_rw_substrate, 'Grind high spots to the flatness limit',
    'Grind marked high spots on concrete, or plane proud panel edges on wood, until a straightedge passes the tile-size limit.',
    1, 'Intermediate', 0.5, 1.0, 2.5,
    jsonb_build_array(pg_temp.rw_output(
      'out-rw-s01-flat', 'High spots within flatness limit',
      'Every marked high spot now passes the straightedge limit for the tile size.',
      'performance-durability',
      'Every marked high spot passes 1/8 in in 10 ft (and 1/16 in in 24 in) for tile with any edge over 15 in, or 1/4 in in 10 ft for smaller tile.',
      'Dimensional / flatness measurement: 10 ft straightedge across each ground area in two directions; shim gauge at the largest gap.',
      jsonb_build_array('Straightedge length', 'Wheel grit', 'Pass count'),
      'High spots left under the field lock lippage and hollow tile into the floor.',
      'Re-check with the straightedge after every pass.')),
    jsonb_build_array(
      pg_temp.rw_library_entry('tool', 'angle-grinder', 'tool-rw-s01-grinder', 'Grind high spots with a diamond cup wheel'),
      pg_temp.rw_library_entry('tool', 'straightedge', 'tool-rw-s01-straightedge', 'Check each spot after every pass'),
      pg_temp.rw_library_entry('tool', 'shop-vac', 'tool-rw-s01-vac', 'Capture dust at the shroud'),
      pg_temp.rw_library_entry('tool', 'safety-glasses', 'tool-rw-s01-glasses', 'Eye protection'),
      pg_temp.rw_library_entry('tool', 'dust-mask-respirator', 'tool-rw-s01-respirator', 'Silica dust protection'),
      pg_temp.rw_library_entry('tool', 'ppe-gloves', 'tool-rw-s01-gloves', 'Hand protection')),
    jsonb_build_array(
      pg_temp.rw_library_entry('material', 'angle-grinder-wheel', 'mat-rw-s01-wheel', 'Diamond cup wheel for concrete')),
    jsonb_build_array(pg_temp.rw_pvar('pv-rw-s01-gap', 'Largest straightedge gap after grinding',
      'Measured with a shim gauge under a 10 ft straightedge.', 'in'))
  );
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000002'::uuid, v_rw_substrate,
    'Repeat: Clean and inspect subfloor',
    'Re-run the substrate inspection over the reworked areas before choosing an underlayment path.',
    2, v_step_inspect);

  -- R9 Replace soft or wet subfloor sections (loop-backs into adopted Subfloor Replacement)
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000031'::uuid, v_rw_soft_subfloor,
    'Repeat: Cut out failed decking', 'Cut the soft or wet section back to joist centers.', 1, v_sf_step_cut);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000032'::uuid, v_rw_soft_subfloor,
    'Repeat: Inspect and repair joists', 'Check and repair framing under the opening.', 2, v_sf_step_joist);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000033'::uuid, v_rw_soft_subfloor,
    'Repeat: Dry-lay replacement panels', 'Dry-lay the replacement panel with staggered joints.', 3, v_sf_step_drylay);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000034'::uuid, v_rw_soft_subfloor,
    'Repeat: Glue and screw panels', 'Glue and screw the replacement panel on every support.', 4, v_sf_step_glue);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000035'::uuid, v_rw_soft_subfloor,
    'Repeat: Bounce-check the repair', 'Prove the repair is stiff and quiet.', 5, v_sf_step_bounce);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000036'::uuid, v_rw_soft_subfloor,
    'Repeat: Clean and inspect subfloor', 'Re-run the substrate inspection over the repair.', 6, v_step_inspect);

  -- -------------------------------------------------------------------------
  -- R2 Re-bond the uncoupling membrane
  -- -------------------------------------------------------------------------
  PERFORM pg_temp.rw_new_step(
    v_s03, v_rw_membrane, 'Cut out unbonded membrane',
    'Cut hollow or unbonded membrane back to a fully bonded edge and scrape the bed clean.',
    1, 'Intermediate', 0.5, 1.0, 2.0,
    jsonb_build_array(pg_temp.rw_output(
      'out-rw-s03-edge', 'Cut-out reaches bonded membrane',
      'Every cut edge is bonded and the exposed substrate is clean.',
      'performance-durability',
      'Every cut edge sounds solid on a tap test every 2 in, and the exposed substrate is free of skinned mortar.',
      'Visual inspection plus tap test: tap the band around the cut every 2 in; scrape until the substrate is sound and clean.',
      jsonb_build_array('Tap test spacing', 'Blade sharpness', 'Scraping'),
      'A hollow band left at the patch edge drums and cracks the grout above it.',
      'Extend the cut until the edge sounds solid.')),
    jsonb_build_array(
      pg_temp.rw_library_entry('tool', 'utility-knife', 'tool-rw-s03-knife', 'Cut membrane along a straightedge'),
      pg_temp.rw_library_entry('tool', 'oscillating-multi-tool', 'tool-rw-s03-osc', 'Scrape skinned mortar off the substrate'),
      pg_temp.rw_library_entry('tool', 'margin-trowel', 'tool-rw-s03-margin', 'Lift membrane and scrape edges'),
      pg_temp.rw_library_entry('tool', 'shop-vac', 'tool-rw-s03-vac', 'Clean the opening'),
      pg_temp.rw_library_entry('tool', 'knee-pads', 'tool-rw-s03-knees', 'Floor work'),
      pg_temp.rw_library_entry('tool', 'ppe-gloves', 'tool-rw-s03-gloves', 'Hand protection'),
      pg_temp.rw_library_entry('tool', 'safety-glasses', 'tool-rw-s03-glasses', 'Eye protection')),
    jsonb_build_array(
      pg_temp.rw_library_entry('material', 'trash-bags', 'mat-rw-s03-bags', 'Bag cut-out membrane and mortar')),
    jsonb_build_array(pg_temp.rw_pvar('pv-rw-s03-area', 'Cut-out area', 'Area of membrane removed.', 'sq ft'))
  );
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000004'::uuid, v_rw_membrane,
    'Repeat: Spread mortar for membrane', 'Re-spread membrane mortar over the cut-out area only.', 2, v_step_mem_spread);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000005'::uuid, v_rw_membrane,
    'Repeat: Embed membrane and detail seams', 'Embed a new membrane piece and overlap the seams to the print.', 3, v_step_mem_embed);

  -- -------------------------------------------------------------------------
  -- R3 Re-fasten or reset backer board
  -- -------------------------------------------------------------------------
  PERFORM pg_temp.rw_new_step(
    v_s06, v_rw_backer, 'Remove or re-fasten failed backer panels',
    'Add fasteners to rocking panels, or pull panels with stacked or open seams so they can be re-cut and reset.',
    1, 'Intermediate', 0.5, 1.5, 3.0,
    jsonb_build_array(pg_temp.rw_output(
      'out-rw-s06-sound', 'Failed panels fixed or removed',
      'Panels left in place are flat and fastened; removed panel areas are clean to the subfloor.',
      'performance-durability',
      'Every panel left in place passes a straightedge check and the printed fastener schedule; every removed area is clean to the subfloor.',
      'Dimensional check: straightedge across each seam in the repair area; count fasteners against the panel print.',
      jsonb_build_array('Fastener schedule', 'Straightedge check', 'Seam stagger'),
      'Panels left rocking or stacked on subfloor seams crack the grout above them.',
      'Recheck every repaired panel with the straightedge.')),
    jsonb_build_array(
      pg_temp.rw_library_entry('tool', 'drill-driver', 'tool-rw-s06-driver', 'Drive or back out backer screws'),
      pg_temp.rw_library_entry('tool', 'pry-bar', 'tool-rw-s06-pry', 'Lift panels that must come out'),
      pg_temp.rw_library_entry('tool', 'utility-knife', 'tool-rw-s06-knife', 'Cut seam tape and mesh'),
      pg_temp.rw_library_entry('tool', 'straightedge', 'tool-rw-s06-straightedge', 'Check seams and panels'),
      pg_temp.rw_library_entry('tool', 'safety-glasses', 'tool-rw-s06-glasses', 'Eye protection'),
      pg_temp.rw_library_entry('tool', 'ppe-gloves', 'tool-rw-s06-gloves', 'Hand protection'),
      pg_temp.rw_library_entry('tool', 'dust-mask-respirator', 'tool-rw-s06-respirator', 'Cement board dust protection')),
    jsonb_build_array(
      pg_temp.rw_library_entry('material', 'backer-board-screws', 'mat-rw-s06-screws', 'Added fasteners for rocking panels')),
    jsonb_build_array(pg_temp.rw_pvar('pv-rw-s06-panels', 'Panels removed', 'Count of panels pulled for re-cut and reset.', 'count'))
  );
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000007'::uuid, v_rw_backer,
    'Repeat: Cut and fit backer panels', 'Re-cut replacement panels with seams staggered off subfloor seams.', 2, v_step_cut_backer);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000008'::uuid, v_rw_backer,
    'Repeat: Fasten backer to subfloor', 'Fasten the reset panels to the printed schedule.', 3, v_step_fasten);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000009'::uuid, v_rw_backer,
    'Repeat: Tape or mesh seams and embed', 'Tape and embed every seam in the repair area.', 4, v_step_tape);

  -- -------------------------------------------------------------------------
  -- R4 Correct the layout before setting continues
  -- -------------------------------------------------------------------------
  PERFORM pg_temp.rw_new_step(
    v_s10, v_rw_layout, 'Lift tile set off the old layout',
    'Lift tile set against the wrong line while the mortar is workable, and scrape the bed and tile backs.',
    1, 'Beginner', 0.25, 0.5, 1.5,
    jsonb_build_array(pg_temp.rw_output(
      'out-rw-s10-clear', 'Off-layout tile lifted and cleaned',
      'Tile set off the old line are up, and backs and bed are clean.',
      'major-aesthetics',
      'Every tile set off the old line is lifted before the mortar skins, and every back and the bed are scraped clean.',
      'Visual inspection: no skinned mortar remains on lifted tile backs or on the bed.',
      jsonb_build_array('Mortar open time', 'Scraping'),
      'Tile reset with skinned mortar on the back sound hollow and crack.',
      'Scrape the back of every lifted tile.')),
    jsonb_build_array(
      pg_temp.rw_library_entry('tool', 'margin-trowel', 'tool-rw-s10-margin', 'Lift tile and scrape mortar'),
      pg_temp.rw_library_entry('tool', 'bucket', 'tool-rw-s10-bucket', 'Water for cleaning tile backs'),
      pg_temp.rw_library_entry('tool', 'sponge', 'tool-rw-s10-sponge', 'Wipe tile backs and faces'),
      pg_temp.rw_library_entry('tool', 'ppe-gloves', 'tool-rw-s10-gloves', 'Hand protection'),
      pg_temp.rw_library_entry('tool', 'knee-pads', 'tool-rw-s10-knees', 'Floor work')),
    '[]'::jsonb,
    jsonb_build_array(pg_temp.rw_pvar('pv-rw-s10-count', 'Tiles lifted', 'Count of tile lifted off the old line.', 'count'))
  );
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000011'::uuid, v_rw_layout,
    'Repeat: Layout and reference lines', 'Re-balance the start line and snap new reference lines.', 2, v_step_layout);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000012'::uuid, v_rw_layout,
    'Repeat: Cut tiles to layout', 'Re-cut perimeter and field pieces to the corrected layout.', 3, v_step_cut_tile);

  -- -------------------------------------------------------------------------
  -- R5 Remove and reset failed tile before grout
  -- -------------------------------------------------------------------------
  PERFORM pg_temp.rw_new_step(
    v_s13, v_rw_reset, 'Remove failed tile and clean the bed',
    'Remove tile that failed coverage, lippage, or movement-joint checks and scrape the bed and tile backs before resetting.',
    1, 'Intermediate', 0.5, 1.0, 2.5,
    jsonb_build_array(pg_temp.rw_output(
      'out-rw-s13-bed', 'Bed clean and flat for reset',
      'Each removed spot is scraped flat and movement joints are open.',
      'performance-durability',
      'Each removed spot is scraped to a flat bed with no ridge over 1/16 in, and movement-joint gaps are open full depth.',
      'Visual plus dimensional: straightedge across each cleaned spot; probe each movement joint to the substrate.',
      jsonb_build_array('Scraping', 'Straightedge check', 'Movement joint layout'),
      'Old ridges left in the bed make the reset tile sit proud.',
      'Scrape until the straightedge lies flat.')),
    jsonb_build_array(
      pg_temp.rw_library_entry('tool', 'margin-trowel', 'tool-rw-s13-margin', 'Scrape the bed and tile backs'),
      pg_temp.rw_library_entry('tool', 'oscillating-multi-tool', 'tool-rw-s13-osc', 'Clear hardened mortar from movement joints'),
      pg_temp.rw_library_entry('tool', 'pry-bar', 'tool-rw-s13-pry', 'Lift tile that has started to set'),
      pg_temp.rw_library_entry('tool', 'shop-vac', 'tool-rw-s13-vac', 'Clean the spot before spreading'),
      pg_temp.rw_library_entry('tool', 'safety-glasses', 'tool-rw-s13-glasses', 'Eye protection'),
      pg_temp.rw_library_entry('tool', 'ppe-gloves', 'tool-rw-s13-gloves', 'Hand protection'),
      pg_temp.rw_library_entry('tool', 'knee-pads', 'tool-rw-s13-knees', 'Floor work'),
      pg_temp.rw_library_entry('tool', 'dust-mask-respirator', 'tool-rw-s13-respirator', 'Dust from scraping set mortar')),
    jsonb_build_array(
      pg_temp.rw_library_entry('material', 'trash-bags', 'mat-rw-s13-bags', 'Bag scraped mortar')),
    jsonb_build_array(pg_temp.rw_pvar('pv-rw-s13-count', 'Tiles removed', 'Count of tile removed for reset.', 'count'))
  );
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000014'::uuid, v_rw_reset,
    'Repeat: Spread mortar and verify coverage', 'Re-spread and lift-check coverage on the reset spots only.', 2, v_step_spread);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000015'::uuid, v_rw_reset,
    'Repeat: Set tile, beat-in, and check plane', 'Reset the tile and check plane against its neighbors.', 3, v_step_set);

  -- -------------------------------------------------------------------------
  -- R6 Restart the cure after early grout
  -- -------------------------------------------------------------------------
  PERFORM pg_temp.rw_new_step(
    v_s16, v_rw_early_grout, 'Rake out grout placed before cure',
    'Rake out grout packed before the thinset cure window closed, without moving tile.',
    1, 'Intermediate', 0.5, 1.5, 3.0,
    jsonb_build_array(pg_temp.rw_output(
      'out-rw-s16-joints', 'Early grout removed',
      'Joints are open to depth and no tile moved during raking.',
      'performance-durability',
      'Joints are open to at least two-thirds of tile thickness, and no tile moves when tapped after raking.',
      'Visual plus dimensional: probe joint depth every 2 ft; tap each tile in the raked area for movement.',
      jsonb_build_array('Mortar cure state', 'Raking tool', 'Depth probe'),
      'Grout left in the joint over green mortar cracks and lets tile shift.',
      'Use the hand grout saw while the mortar is green.')),
    jsonb_build_array(
      pg_temp.rw_library_entry('tool', 'grout-saw', 'tool-rw-s16-saw', 'Rake joints by hand over green mortar'),
      pg_temp.rw_library_entry('tool', 'oscillating-multi-tool', 'tool-rw-s16-osc', 'Rake long runs once the mortar has cured'),
      pg_temp.rw_library_entry('tool', 'shop-vac', 'tool-rw-s16-vac', 'Vacuum raked joints'),
      pg_temp.rw_library_entry('tool', 'safety-glasses', 'tool-rw-s16-glasses', 'Eye protection'),
      pg_temp.rw_library_entry('tool', 'dust-mask-respirator', 'tool-rw-s16-respirator', 'Silica dust protection'),
      pg_temp.rw_library_entry('tool', 'ppe-gloves', 'tool-rw-s16-gloves', 'Hand protection'),
      pg_temp.rw_library_entry('tool', 'knee-pads', 'tool-rw-s16-knees', 'Floor work')),
    '[]'::jsonb,
    jsonb_build_array(pg_temp.rw_pvar('pv-rw-s16-depth', 'Joint depth after raking', 'Probed every 2 ft along raked joints.', 'in'))
  );
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000017'::uuid, v_rw_early_grout,
    'Repeat: Cure thinset before grouting', 'Wait out the full cure window from the bag before grouting again.', 2, v_step_cure);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000018'::uuid, v_rw_early_grout,
    'Repeat: Prepare joints for grout', 'Clean and prepare the raked joints.', 3, v_step_prep_grout);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000019'::uuid, v_rw_early_grout,
    'Repeat: Pack grout and initial clean', 'Pack the raked joints full depth and wash.', 4, v_step_pack);

  -- -------------------------------------------------------------------------
  -- R7 Rake out and re-grout failed joints
  -- -------------------------------------------------------------------------
  PERFORM pg_temp.rw_new_step(
    v_s20, v_rw_regrout, 'Rake out failed grout joints',
    'Remove underfilled, cracked, or joint-bridging grout to depth and clean the joints for re-grouting.',
    1, 'Intermediate', 0.5, 1.5, 3.0,
    jsonb_build_array(pg_temp.rw_output(
      'out-rw-s20-joints', 'Failed joints raked to depth',
      'Failed joints are open to depth and movement joints are clear.',
      'performance-durability',
      'Failed joints are raked to at least two-thirds of tile thickness, and movement joints are cleared full depth.',
      'Visual plus dimensional: probe raked joints every 2 ft; probe each movement joint to the substrate.',
      jsonb_build_array('Raking depth', 'Movement joint layout'),
      'Joints raked too shallow leave new grout as a thin skin that drops out.',
      'Rake to measured depth, not to a clean look.')),
    jsonb_build_array(
      pg_temp.rw_library_entry('tool', 'grout-saw', 'tool-rw-s20-saw', 'Rake short runs and corners'),
      pg_temp.rw_library_entry('tool', 'oscillating-multi-tool', 'tool-rw-s20-osc', 'Rake long runs'),
      pg_temp.rw_library_entry('tool', 'shop-vac', 'tool-rw-s20-vac', 'Vacuum raked joints'),
      pg_temp.rw_library_entry('tool', 'safety-glasses', 'tool-rw-s20-glasses', 'Eye protection'),
      pg_temp.rw_library_entry('tool', 'dust-mask-respirator', 'tool-rw-s20-respirator', 'Silica dust protection'),
      pg_temp.rw_library_entry('tool', 'ppe-gloves', 'tool-rw-s20-gloves', 'Hand protection'),
      pg_temp.rw_library_entry('tool', 'knee-pads', 'tool-rw-s20-knees', 'Floor work')),
    '[]'::jsonb,
    jsonb_build_array(pg_temp.rw_pvar('pv-rw-s20-length', 'Joint length raked', 'Total length of joints raked out.', 'ft'))
  );
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000021'::uuid, v_rw_regrout,
    'Repeat: Pack grout and initial clean', 'Pack the raked joints full depth and wash.', 2, v_step_pack);

  -- -------------------------------------------------------------------------
  -- R8 Replace finished tile and re-grout
  -- -------------------------------------------------------------------------
  PERFORM pg_temp.rw_new_step(
    v_s22, v_rw_replace, 'Cut out grout around the failed tile',
    'Cut the grout around each failed tile to full depth so it comes out without damaging its neighbors.',
    1, 'Intermediate', 0.25, 0.5, 1.0,
    jsonb_build_array(pg_temp.rw_output(
      'out-rw-s22-free', 'Failed tile freed at joints',
      'Grout is out full depth on all four sides of each failed tile.',
      'major-aesthetics',
      'Grout is removed to the joint bottom on all four sides of each failed tile.',
      'Visual inspection: the joint bottom is visible on every side before any prying.',
      jsonb_build_array('Blade reach', 'Joint depth'),
      'Grout left in one joint makes prying chip the neighboring tile.',
      'Check all four sides before prying.')),
    jsonb_build_array(
      pg_temp.rw_library_entry('tool', 'grout-saw', 'tool-rw-s22-saw', 'Cut grout in corners'),
      pg_temp.rw_library_entry('tool', 'oscillating-multi-tool', 'tool-rw-s22-osc', 'Cut grout along each side'),
      pg_temp.rw_library_entry('tool', 'safety-glasses', 'tool-rw-s22-glasses', 'Eye protection'),
      pg_temp.rw_library_entry('tool', 'dust-mask-respirator', 'tool-rw-s22-respirator', 'Silica dust protection'),
      pg_temp.rw_library_entry('tool', 'ppe-gloves', 'tool-rw-s22-gloves', 'Hand protection'),
      pg_temp.rw_library_entry('tool', 'knee-pads', 'tool-rw-s22-knees', 'Floor work')),
    '[]'::jsonb,
    jsonb_build_array(pg_temp.rw_pvar('pv-rw-s22-count', 'Tiles to replace', 'Count of finished tile being replaced.', 'count'))
  );
  PERFORM pg_temp.rw_new_step(
    v_s23, v_rw_replace, 'Break out the failed tile and clean the bed',
    'Break the failed tile out from the center, chisel the old mortar flat, and vacuum before setting a replacement.',
    2, 'Intermediate', 0.5, 1.0, 2.0,
    jsonb_build_array(pg_temp.rw_output(
      'out-rw-s23-bed', 'Bed flat for replacement tile',
      'The opening is chiseled flat and the neighboring edges are intact.',
      'performance-durability',
      'The bed is chiseled flat with no ridge over 1/16 in, and every neighboring tile edge is intact.',
      'Dimensional plus visual: straightedge across the opening; inspect each neighboring edge for chips.',
      jsonb_build_array('Break-out start point', 'Chisel angle'),
      'Prying from an edge chips the neighbor and grows the repair.',
      'Break from the center outward.')),
    jsonb_build_array(
      pg_temp.rw_library_entry('tool', 'hammer', 'tool-rw-s23-hammer', 'Break the tile from the center'),
      pg_temp.rw_library_entry('tool', 'rotary-hammer', 'tool-rw-s23-rotary', 'Chisel-mode removal of the old mortar bed'),
      pg_temp.rw_library_entry('tool', 'pry-bar', 'tool-rw-s23-pry', 'Lift broken pieces away from neighbors'),
      pg_temp.rw_library_entry('tool', 'shop-vac', 'tool-rw-s23-vac', 'Clean the opening'),
      pg_temp.rw_library_entry('tool', 'safety-glasses', 'tool-rw-s23-glasses', 'Eye protection'),
      pg_temp.rw_library_entry('tool', 'dust-mask-respirator', 'tool-rw-s23-respirator', 'Silica dust protection'),
      pg_temp.rw_library_entry('tool', 'ppe-gloves', 'tool-rw-s23-gloves', 'Hand protection'),
      pg_temp.rw_library_entry('tool', 'knee-pads', 'tool-rw-s23-knees', 'Floor work')),
    jsonb_build_array(
      pg_temp.rw_library_entry('material', 'trash-bags', 'mat-rw-s23-bags', 'Bag tile shards and mortar')),
    jsonb_build_array(pg_temp.rw_pvar('pv-rw-s23-count', 'Tiles broken out', 'Count of finished tile removed.', 'count'))
  );
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000024'::uuid, v_rw_replace,
    'Repeat: Spread mortar and verify coverage', 'Back-butter and spread for the replacement tile.', 3, v_step_spread);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000025'::uuid, v_rw_replace,
    'Repeat: Set tile, beat-in, and check plane', 'Set the replacement tile flush with its neighbors.', 4, v_step_set);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000026'::uuid, v_rw_replace,
    'Repeat: Cure thinset before grouting', 'Wait out the cure window for the replacement tile.', 5, v_step_cure);
  PERFORM pg_temp.rw_loop_step('373adcbf-0a8c-42e9-9bcb-a5c500000027'::uuid, v_rw_replace,
    'Repeat: Pack grout and initial clean', 'Grout the replacement tile joints and wash.', 6, v_step_pack);

  -- -------------------------------------------------------------------------
  -- Instructions for new rework steps (3 levels each)
  -- -------------------------------------------------------------------------
  PERFORM pg_temp.rw_instr(v_s01, 'beginner', 'rw01-b',
    'High spots make tile rock and lip. Grinding only the marked spots is faster than leveling the whole floor. Wide humps or lows deeper than about 1/4 in belong in the Self-Leveler phases instead.',
    '1. Put on glasses, gloves, and the respirator. 2. Fit the diamond cup wheel and connect the shop vac to the shroud. 3. Grind one marked spot in slow, overlapping passes. 4. Vacuum and lay the straightedge across the spot in two directions. 5. Repeat until the gap is inside the limit for your tile, then move to the next spot.',
    'If the gap grows instead of shrinking, you are grinding beside the high spot; stop and re-mark it with the straightedge. If a spot needs more than about 1/4 in removed, stop and report the flatness assumption as violated so the Self-Leveler phases are added.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s01, 'intermediate', 'rw01-cs',
    'Flatness limits tighten to 1/8 in in 10 ft (and 1/16 in in 24 in) when any tile edge is over 15 in. Spot grinding fixes isolated highs; it does not fix a floor that is out of plane overall.',
    '1. Re-mark each high spot with the straightedge and a crayon outline. 2. Grind with a diamond cup wheel under a vacuum shroud, keeping the wheel flat and moving. 3. On wood, plane or sand proud panel edges instead of grinding. 4. Vacuum, then check in two directions with the 10 ft straightedge. 5. Record the largest remaining gap.',
    'If grinding exposes aggregate across a wide area, the floor is out of plane rather than humped; stop and use the Self-Leveler phases. If a wood panel edge stays proud after planing, re-fasten it before continuing.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s01, 'advanced', 'rw01-a',
    'Spot grinding is a local correction against the TCNA flatness limit for the tile format. Track the largest residual gap so the re-inspection has a number to accept.',
    '1. Map highs with the straightedge in a grid. 2. Grind with a 7 in diamond cup wheel on a shrouded grinder under HEPA extraction. 3. Feather edges so no new low forms at the boundary. 4. Vacuum and verify in two directions. 5. Record the residual gap as the process variable.',
    'If residual gaps exceed the format limit after two passes, the plane error is global; route to the Self-Leveler phases rather than chasing it with the grinder.',
    v_dust_safety);

  PERFORM pg_temp.rw_instr(v_s03, 'beginner', 'rw03-b',
    'Membrane that is not stuck down sounds hollow and fails under traffic. Removing only the bad section and re-bonding it is much faster than lifting the whole sheet.',
    '1. Tap across the area and mark where it sounds hollow. 2. Lay a straightedge past the hollow area and cut along it with a sharp knife. 3. Lift out the cut piece. 4. Scrape dried mortar off the floor with the margin trowel or oscillating tool. 5. Tap around the cut edge every 2 in and extend the cut anywhere it still sounds hollow. 6. Vacuum the opening.',
    'If the hollow area keeps growing as you cut, the original mortar skinned over a large area; cut back to where tapping sounds solid even if the patch gets bigger. If the floor under the membrane is damp or soft, stop and report the subfloor assumption as violated.',
    v_blade_safety);
  PERFORM pg_temp.rw_instr(v_s03, 'intermediate', 'rw03-cs',
    'Unbonded membrane usually traces to mortar that skinned before embedding. The patch must start at a fully bonded edge or the hollow band simply moves to the patch line.',
    '1. Tap-test and mark the hollow boundary. 2. Cut 2 in outside the boundary along a straightedge. 3. Remove the section and scrape skinned mortar from the substrate. 4. Tap-test the full cut perimeter and extend as needed. 5. Vacuum and wipe the opening with a damp sponge.',
    'If the cut crosses a seam, take the cut to the next full seam so the new piece overlaps per the manufacturer. If skinned mortar will not scrape off, use the oscillating tool with a scraper blade.',
    v_blade_safety);
  PERFORM pg_temp.rw_instr(v_s03, 'advanced', 'rw03-a',
    'Patch edges are the weak line in a membrane repair. Size the cut-out to land on bonded membrane and to keep seam overlaps inside the manufacturer tolerance.',
    '1. Map hollow areas on a tap-test grid. 2. Cut to a rectangle that lands on bonded membrane and on full seams. 3. Mechanically remove skinned mortar down to the substrate profile. 4. Verify perimeter bond and record the cut-out area. 5. Vacuum and damp-wipe.',
    'If coverage failure is widespread, the mortar or open-time practice failed across the floor; plan a larger removal rather than many small patches.',
    v_blade_safety);

  PERFORM pg_temp.rw_instr(v_s06, 'beginner', 'rw06-b',
    'Backer board that rocks, misses screws, or has seams stacked over subfloor seams cracks the grout above it. Fixing it now is far cheaper than after tile is set.',
    '1. Walk the area and mark rocking panels and open or stacked seams. 2. For rocking panels, add screws at the spacing printed on the board and recheck with the straightedge. 3. For stacked or badly cut panels, cut the seam tape, back out the screws, and pry the panel up. 4. Vacuum the area under removed panels.',
    'If added screws do not stop a panel from rocking, the subfloor under it is uneven; pull the panel and check the subfloor. If a panel breaks while prying, replace it with a new panel during the re-cut step.',
    'Cement board dust contains silica. Score and snap instead of power cutting, wear a respirator when breaking panels, and wear glasses and gloves.');
  PERFORM pg_temp.rw_instr(v_s06, 'intermediate', 'rw06-cs',
    'Backer failures come from a stretched fastener schedule, missing straightedge checks, or seams aligned over subfloor seams. The repair restores the printed schedule and the stagger.',
    '1. Straightedge each seam and mark rocking panels. 2. Add fasteners to the printed schedule on rocking panels and recheck. 3. Remove panels whose seams stack on subfloor seams or that stay rocking. 4. Record how many panels were removed.',
    'If fasteners spin without pulling the panel down, they missed framing or the subfloor is thin; move them to solid backing. If many panels rock, the subfloor plane is the cause; re-inspect the substrate.',
    'Cement board dust contains silica. Score and snap instead of power cutting, wear a respirator when breaking panels, and wear glasses and gloves.');
  PERFORM pg_temp.rw_instr(v_s06, 'advanced', 'rw06-a',
    'Restore the manufacturer fastener schedule and joint offset. Repaired panels must pass the same straightedge criterion as new panels.',
    '1. Audit seams and fastener counts against the panel print. 2. Supplement fasteners where panels are flat but under-fastened. 3. Remove panels with stacked seams or residual movement. 4. Record removals for the re-cut step.',
    'If movement persists after supplemental fastening, verify subfloor fastening and deflection before reinstalling any backer.',
    'Cement board dust contains silica. Score and snap instead of power cutting, wear a respirator when breaking panels, and wear glasses and gloves.');

  PERFORM pg_temp.rw_instr(v_s10, 'beginner', 'rw10-b',
    'A wrong start line puts thin slivers at the door or a crooked run across the room. Lifting the few tiles already set is quick while the mortar is still soft.',
    '1. Stop setting as soon as the layout problem shows. 2. Lift each tile set off the old line with the margin trowel. 3. Scrape the mortar off each tile back and drop the tile in a bucket of water to soak off residue. 4. Scrape the mortar off the floor. 5. Wipe the floor and tile backs with a damp sponge.',
    'If the mortar has already skinned or set, these tiles need the remove-and-reset path instead. If a tile chips while lifting, set it aside and cut a replacement in the re-cut step.',
    'Wet mortar is caustic. Wear gloves and wash skin promptly if mortar gets on it.');
  PERFORM pg_temp.rw_instr(v_s10, 'intermediate', 'rw10-cs',
    'Correcting layout before the bed sets keeps the fix to minutes. Every tile reset with skinned mortar on its back risks a hollow bond.',
    '1. Halt setting and mark which tiles follow the old line. 2. Lift them before the mortar skins. 3. Scrape and wash each tile back. 4. Scrape the bed to bare substrate in the affected area. 5. Record the count lifted.',
    'If more than a few rows are set off the line and the mortar is past open time, switch to the remove-and-reset path and plan for chiseling.',
    'Wet mortar is caustic. Wear gloves and wash skin promptly if mortar gets on it.');
  PERFORM pg_temp.rw_instr(v_s10, 'advanced', 'rw10-a',
    'Layout corrections are cheapest inside open time. Clean backs and bed fully so the reset meets the same coverage requirement as first-set tile.',
    '1. Freeze production. 2. Lift off-layout tile inside open time. 3. Clean backs and bed to bare surfaces. 4. Record count for the re-cut step.',
    'If open time has passed, treat the area as cured-bed removal under the reset path.',
    'Wet mortar is caustic. Wear gloves and wash skin promptly if mortar gets on it.');

  PERFORM pg_temp.rw_instr(v_s13, 'beginner', 'rw13-b',
    'Tile with poor coverage, proud edges, or mortar in a movement joint will crack or lip later. Removing it before grout keeps the repair small.',
    '1. Mark each failed tile with tape. 2. Pry each tile up with the pry bar or margin trowel, working from one edge. 3. Scrape the mortar off the floor until a straightedge lies flat across the spot. 4. Scrape and wash the tile back if you will reuse it. 5. Clear any mortar out of movement joints. 6. Vacuum each spot.',
    'If a tile will not lift, the mortar has set; use the oscillating tool around it and chisel carefully. If a neighboring tile loosens, add it to the tiles being reset.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s13, 'intermediate', 'rw13-cs',
    'Before grout, failed tile can usually be lifted from partly cured mortar. The reset only works if the bed is flat and the movement joints are clear full depth.',
    '1. Mark failed tile from the coverage, lippage, or movement-joint check. 2. Lift each tile and remove it from the field. 3. Scrape ridges until the straightedge lies flat. 4. Clear hardened mortar from movement joints with the oscillating tool. 5. Vacuum and record the count removed.',
    'If coverage failed on many tiles, check the trowel notch and mortar class before re-spreading. If tile backs are contaminated, use new tile rather than reusing them.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s13, 'advanced', 'rw13-a',
    'Removal before grout is the last low-cost correction point for coverage, lippage, and movement-joint failures. Restore a flat bed and open joints to sealant depth.',
    '1. Remove failed units. 2. Mechanically flatten the bed to within 1/16 in under a straightedge. 3. Clear EJ171 joints to the substrate. 4. Vacuum and record count.',
    'If failures cluster, diagnose the cause (notch, mix, open time, flatness) before resetting so the repeat set does not fail the same way.',
    v_dust_safety);

  PERFORM pg_temp.rw_instr(v_s16, 'beginner', 'rw16-b',
    'Grout packed before the thinset cures can push tile around and weaken the bond. Raking it out and waiting is the fix.',
    '1. Stop grouting. 2. Rake the grout out of the joints with the hand grout saw, keeping the blade straight down the joint. 3. Vacuum the joints. 4. Tap each tile; mark any that move. 5. Leave the floor alone for the full cure time on the mortar bag.',
    'If a tile moves when tapped, it needs to be reset; report a failure on that tile so the reset path is added. If the grout has hardened, wait for the mortar cure and then use the oscillating tool.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s16, 'intermediate', 'rw16-cs',
    'Early grout pressure shifts tile in green mortar. Hand raking avoids vibration until the bed cures.',
    '1. Halt grouting. 2. Hand-rake joints to two-thirds tile thickness. 3. Vacuum and probe depth every 2 ft. 4. Tap-test tile in the area. 5. Record the raked depth.',
    'If tile shifted, reset those tile before the cure wait. If the joints were partly grouted with a fast-setting product, wait for cure and rake mechanically.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s16, 'advanced', 'rw16-a',
    'Grouting inside the cure window violates the mortar data sheet. Remove grout without loading the green bed and restart the cure clock.',
    '1. Remove grout manually to depth. 2. Verify no unit movement. 3. Record depth. 4. Reset the cure clock from the bag cure time and temperature.',
    'If units moved, convert the affected area to removal and reset before restarting the cure.',
    v_dust_safety);

  PERFORM pg_temp.rw_instr(v_s20, 'beginner', 'rw20-b',
    'Grout that is cracked, low, or bridging a movement joint fails again unless it is removed to depth. New grout needs room to lock in.',
    '1. Mark the failed joints. 2. Rake each joint with the grout saw or oscillating tool until it is about two-thirds of the tile thickness deep. 3. Clear movement joints all the way to the floor. 4. Vacuum the joints. 5. Probe depth with a pencil tip every 2 ft.',
    'If the blade wanders onto the tile edge, slow down and use the hand saw for that joint. If you find hollow tile while raking, report it so the replace path is added.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s20, 'intermediate', 'rw20-cs',
    'Underfilled joints and grout-bridged movement joints both need full-depth removal. Shallow raking leaves a skin that fails like the first fill.',
    '1. Mark failed joints and every bridged movement joint. 2. Rake to two-thirds tile thickness; clear movement joints full depth. 3. Vacuum and probe every 2 ft. 4. Record the length raked.',
    'If grout is very hard, use a carbide oscillating blade and multiple light passes. Keep the blade centered so tile edges do not chip.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s20, 'advanced', 'rw20-a',
    'Joint repair depth governs re-grout durability. EJ171 movement joints must be returned to full depth for sealant, not regrouted.',
    '1. Remove failed grout to two-thirds tile thickness. 2. Clear EJ171 joints to the substrate. 3. Verify depth. 4. Record the length.',
    'If voids under grout reveal coverage problems, investigate adjacent units before regrouting.',
    v_dust_safety);

  PERFORM pg_temp.rw_instr(v_s22, 'beginner', 'rw22-b',
    'Finished tile is locked in by grout on every side. Cutting all the grout out first keeps the neighbors from chipping when the failed tile comes out.',
    '1. Mark each tile to replace. 2. Cut the grout along each side with the oscillating tool, keeping the blade centered in the joint. 3. Clean the corners with the hand grout saw. 4. Look into each joint and confirm you can see the bottom on all four sides.',
    'If you cannot reach a corner, use the hand saw at an angle rather than forcing the power tool. If the blade touches a neighbor edge, slow down and switch to the hand saw.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s22, 'intermediate', 'rw22-cs',
    'Full-depth grout removal isolates the failed tile so impact energy does not travel into neighbors.',
    '1. Mark replacement tile. 2. Cut grout on all sides to the joint bottom. 3. Finish corners by hand. 4. Verify all four joints are open.',
    'If neighbors share a hollow sound, include them now rather than after the replacement is set.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s22, 'advanced', 'rw22-a',
    'Isolate replacement units fully before demolition so the repair footprint stays at the failed units.',
    '1. Remove grout to full depth on all sides. 2. Verify isolation. 3. Record the replacement count.',
    'Extend the footprint before demolition if tap testing finds adjacent hollow units.',
    v_dust_safety);

  PERFORM pg_temp.rw_instr(v_s23, 'beginner', 'rw23-b',
    'Breaking the tile from its center sends the pieces inward, away from the good tile around it.',
    '1. Put on glasses, gloves, and the respirator. 2. Strike the center of the tile with the hammer to crack it. 3. Lift pieces out from the center with the pry bar, never levering against a neighbor. 4. Chisel the old mortar flat with the rotary hammer in chisel mode. 5. Vacuum and check flatness with a straightedge.',
    'If a neighbor edge chips, add that tile to the replacement count before continuing. If the chisel gouges the backer or membrane, stop and repair that layer before setting the new tile.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s23, 'intermediate', 'rw23-cs',
    'Center-out break-out and a flat bed make the replacement sit flush. Leftover ridges are the usual cause of a proud replacement tile.',
    '1. Crack the tile at the center. 2. Remove pieces toward the center. 3. Chisel the bed flat to within 1/16 in. 4. Vacuum and verify with the straightedge. 5. Inspect neighbor edges.',
    'If the bed below is hollow, the failure goes deeper than the tile; check membrane or backer bond before setting.',
    v_dust_safety);
  PERFORM pg_temp.rw_instr(v_s23, 'advanced', 'rw23-a',
    'Controlled demolition preserves adjacent units and the underlayment. Bed flatness must meet the same tolerance as original set.',
    '1. Fracture at center. 2. Extract inward. 3. Mechanically flatten bed to 1/16 in. 4. Verify underlayment integrity and neighbor edges.',
    'If underlayment is damaged, repair it to its original specification before the reset.',
    v_dust_safety);

  -- -------------------------------------------------------------------------
  -- PFMEA on new rework steps (process controls)
  -- -------------------------------------------------------------------------
  PERFORM pg_temp.rw_pfmea(v_tile, v_s01, 'out-rw-s01-flat',
    '373adcbf-0a8c-42e9-9bcb-a5c500000101'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c500000201'::uuid,
    'Every ground spot passes the tile-size straightedge limit.',
    'Ground areas still exceed the flatness limit, or grinding gouges a new low spot.', 7,
    'Lippage and hollow tile return over the reworked area.',
    'Grinding is judged by eye instead of rechecked with the straightedge between passes.', 5, 'attention',
    'Check with the straightedge after every pass and stop when the gap is inside the limit.',
    'Straightedge pass in two directions before the re-inspection step.', 3);
  PERFORM pg_temp.rw_pfmea(v_tile, v_s03, 'out-rw-s03-edge',
    '373adcbf-0a8c-42e9-9bcb-a5c500000103'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c500000203'::uuid,
    'Every membrane cut edge is bonded on a tap test.',
    'The cut stops short of bonded membrane, leaving a hollow band at the patch edge.', 8,
    'The patch edge drums and cracks the grout above it under traffic.',
    'The edge is cut where it looks lifted instead of where tapping proves it bonded.', 5, 'attention',
    'Tap-test the band around the cut and extend the cut until it sounds solid.',
    'Tap test along the full cut perimeter before re-spreading.', 4);
  PERFORM pg_temp.rw_pfmea(v_tile, v_s06, 'out-rw-s06-sound',
    '373adcbf-0a8c-42e9-9bcb-a5c500000106'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c500000206'::uuid,
    'Every repaired backer panel passes the straightedge check and fastener schedule.',
    'A rocking or stacked-seam panel is left in place because re-fastening seemed close enough.', 6,
    'Grout above the seam cracks once the floor is loaded.',
    'Panels are re-fastened without a straightedge recheck.', 5, 'attention',
    'Recheck each repaired panel with the straightedge before moving on.',
    'Straightedge across every seam in the repair area.', 3);
  PERFORM pg_temp.rw_pfmea(v_tile, v_s10, 'out-rw-s10-clear',
    '373adcbf-0a8c-42e9-9bcb-a5c500000110'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c500000210'::uuid,
    'Every lifted tile back and the bed are clean of skinned mortar.',
    'Lifted tile are reset with skinned mortar still on the back.', 7,
    'Reset tile bond poorly and sound hollow.',
    'Mortar is scraped off the bed but not off the tile backs.', 5, 'attention',
    'Scrape and wipe each tile back before it goes back into the stack.',
    'Look at every tile back before re-setting.', 4);
  PERFORM pg_temp.rw_pfmea(v_tile, v_s13, 'out-rw-s13-bed',
    '373adcbf-0a8c-42e9-9bcb-a5c500000113'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c500000213'::uuid,
    'Each removed spot is flat within 1/16 in with movement joints open.',
    'Old mortar ridges are left in the bed, so the reset tile sits proud.', 7,
    'The reset tile lips against its neighbors.',
    'The bed is scraped by feel without a straightedge check.', 5, 'attention',
    'Scrape until a straightedge lies flat across the spot.',
    'Straightedge across each cleaned spot before spreading.', 3);
  PERFORM pg_temp.rw_pfmea(v_tile, v_s16, 'out-rw-s16-joints',
    '373adcbf-0a8c-42e9-9bcb-a5c500000116'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c500000216'::uuid,
    'Joints are raked to depth without moving tile.',
    'Raking chips tile edges or loosens tile still in green mortar.', 7,
    'Chipped edges show after re-grouting and loosened tile sound hollow.',
    'A power tool is used on joints while the mortar is still green.', 5, 'skill',
    'Use the hand grout saw until the bag cure time has passed.',
    'Tap each tile in the raked area for movement.', 4);
  PERFORM pg_temp.rw_pfmea(v_tile, v_s20, 'out-rw-s20-joints',
    '373adcbf-0a8c-42e9-9bcb-a5c500000120'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c500000220'::uuid,
    'Failed joints are raked to two-thirds of tile thickness.',
    'Joints are raked too shallow, so new grout bonds only as a thin skin.', 6,
    'The new grout cracks and drops out like the first.',
    'Raking stops when the surface looks clean instead of at measured depth.', 5, 'attention',
    'Probe depth every 2 ft and keep raking until it reaches two-thirds of tile thickness.',
    'Depth probe along the raked joints.', 3);
  PERFORM pg_temp.rw_pfmea(v_tile, v_s22, 'out-rw-s22-free',
    '373adcbf-0a8c-42e9-9bcb-a5c500000122'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c500000222'::uuid,
    'Grout is out full depth on all four sides of each failed tile.',
    'Grout is left in a joint, so prying the failed tile chips its neighbor.', 6,
    'A second tile needs replacing.',
    'One side is cut shallow because the blade was hard to reach.', 4, 'attention',
    'Check all four joints of each tile for full depth before prying.',
    'Look into each joint for the joint bottom.', 4);
  PERFORM pg_temp.rw_pfmea(v_tile, v_s23, 'out-rw-s23-bed',
    '373adcbf-0a8c-42e9-9bcb-a5c500000123'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c500000223'::uuid,
    'The replacement bed is flat within 1/16 in and neighbors are intact.',
    'Breaking out starts at an edge and chips the neighboring tile.', 6,
    'The repair grows to more tiles.',
    'The tile is pried from its edge instead of broken from the center.', 4, 'skill',
    'Break from the center outward and lift pieces away from neighbors.',
    'Inspect neighbor edges before setting the replacement.', 4);

  -- -------------------------------------------------------------------------
  -- Triggers: explicit failure-mode routing, then step routing for the rest
  -- -------------------------------------------------------------------------
  DELETE FROM public.rework_operation_triggers
  WHERE rework_operation_id IN (
    v_rw_substrate, v_rw_soft_subfloor, v_rw_membrane, v_rw_backer, v_rw_layout,
    v_rw_reset, v_rw_early_grout, v_rw_regrout, v_rw_replace
  );

  INSERT INTO public.rework_operation_triggers (rework_operation_id, trigger_operation_step_id, failure_mode_id)
  SELECT m.op_id, fm.operation_step_id, fm.id
  FROM (VALUES
    (v_rw_substrate, v_fm_ci_flat),
    (v_rw_soft_subfloor, v_fm_ci_moist),
    (v_rw_membrane, v_fm_tm_cov),
    (v_rw_membrane, v_fm_mem_bond),
    (v_rw_backer, v_fm_fb_plane),
    (v_rw_backer, v_fm_tb_seal),
    (v_rw_backer, v_fm_bk_a),
    (v_rw_layout, v_fm_lay_cut),
    (v_rw_layout, v_fm_cut_a),
    (v_rw_layout, v_fm_cut_b),
    (v_rw_reset, v_fm_ts_cov),
    (v_rw_reset, v_fm_ts_class),
    (v_rw_reset, v_fm_pl_lip),
    (v_rw_reset, v_fm_pl_ej),
    (v_rw_reset, v_fm_clips_a),
    (v_rw_reset, v_fm_clips_b),
    (v_rw_reset, v_fm_clips_c),
    (v_rw_early_grout, v_fm_pg_cure),
    (v_rw_regrout, v_fm_ag_pack),
    (v_rw_regrout, v_fm_ag_ej),
    (v_rw_regrout, v_fm_final_c),
    (v_rw_replace, v_fm_final_a),
    (v_rw_replace, v_fm_final_b),
    (v_rw_substrate, '373adcbf-0a8c-42e9-9bcb-a5c500000201'::uuid),
    (v_rw_membrane, '373adcbf-0a8c-42e9-9bcb-a5c500000203'::uuid),
    (v_rw_backer, '373adcbf-0a8c-42e9-9bcb-a5c500000206'::uuid),
    (v_rw_layout, '373adcbf-0a8c-42e9-9bcb-a5c500000210'::uuid),
    (v_rw_reset, '373adcbf-0a8c-42e9-9bcb-a5c500000213'::uuid),
    (v_rw_early_grout, '373adcbf-0a8c-42e9-9bcb-a5c500000216'::uuid),
    (v_rw_regrout, '373adcbf-0a8c-42e9-9bcb-a5c500000220'::uuid),
    (v_rw_replace, '373adcbf-0a8c-42e9-9bcb-a5c500000222'::uuid),
    (v_rw_replace, '373adcbf-0a8c-42e9-9bcb-a5c500000223'::uuid)
  ) AS m(op_id, fm_id)
  JOIN public.pfmea_failure_modes fm ON fm.id = m.fm_id;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 32 THEN
    RAISE EXCEPTION 'Expected 32 explicit rework triggers, inserted % (a referenced failure mode is missing).', v_count;
  END IF;

  -- Any other Tile-owned failure mode routes to the rework path for its step.
  INSERT INTO public.rework_operation_triggers (rework_operation_id, trigger_operation_step_id, failure_mode_id)
  SELECT sm.op_id, fm.operation_step_id, fm.id
  FROM public.pfmea_failure_modes fm
  JOIN (VALUES
    (v_step_inspect, v_rw_substrate),
    (v_step_mem_spread, v_rw_membrane),
    (v_step_mem_embed, v_rw_membrane),
    (v_step_cut_backer, v_rw_backer),
    (v_step_fasten, v_rw_backer),
    (v_step_tape, v_rw_backer),
    (v_step_layout, v_rw_layout),
    (v_step_cut_tile, v_rw_layout),
    (v_step_spread, v_rw_reset),
    (v_step_set, v_rw_reset),
    (v_step_clips, v_rw_reset),
    (v_step_inspect_set, v_rw_reset),
    (v_step_prep_grout, v_rw_early_grout),
    (v_step_cure, v_rw_early_grout),
    (v_step_pack, v_rw_regrout),
    (v_step_sealer, v_rw_regrout),
    (v_step_final, v_rw_replace)
  ) AS sm(step_id, op_id) ON sm.step_id = fm.operation_step_id
  WHERE fm.project_id = v_tile
    AND NOT EXISTS (
      SELECT 1 FROM public.rework_operation_triggers t WHERE t.failure_mode_id = fm.id
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RAISE NOTICE 'Routed % additional Tile failure modes to rework paths by step.', v_count;

  -- -------------------------------------------------------------------------
  -- Audit: new steps complete, loop-backs resolve, readiness gaps reported
  -- -------------------------------------------------------------------------
  SELECT count(*)::integer INTO v_count
  FROM public.operation_steps s
  WHERE s.id IN (v_s01, v_s03, v_s06, v_s10, v_s13, v_s16, v_s20, v_s22, v_s23)
    AND jsonb_array_length(s.outputs) > 0
    AND jsonb_array_length(s.tools) > 0
    AND s.materials IS NOT NULL
    AND jsonb_array_length(s.process_variables) > 0
    AND s.time_estimate_low IS NOT NULL AND s.time_estimate_med IS NOT NULL AND s.time_estimate_high IS NOT NULL
    AND (SELECT count(*) FROM public.step_instructions si WHERE si.step_id = s.id) = 3
    AND EXISTS (SELECT 1 FROM public.pfmea_failure_modes fm WHERE fm.operation_step_id = s.id);
  IF v_count <> 9 THEN
    RAISE EXCEPTION 'Rework content audit: expected 9 complete new steps, found %.', v_count;
  END IF;

  SELECT count(*)::integer INTO v_count
  FROM public.operation_steps s
  JOIN public.phase_operations po ON po.id = s.operation_id
  WHERE po.id IN (v_rw_substrate, v_rw_soft_subfloor, v_rw_membrane, v_rw_backer, v_rw_layout,
                  v_rw_reset, v_rw_early_grout, v_rw_regrout, v_rw_replace)
    AND s.repeats_operation_step_id IS NOT NULL;
  IF v_count <> 23 THEN
    RAISE EXCEPTION 'Rework content audit: expected 23 loop-back steps, found %.', v_count;
  END IF;

  SELECT string_agg(fm.failure_mode, ' | ')
  INTO v_uncovered
  FROM public.pfmea_failure_modes fm
  WHERE fm.project_id = v_tile
    AND EXISTS (
      SELECT 1
      FROM public.pfmea_potential_causes c
      JOIN public.risk_occurrence_drivers d ON d.driver = c.occurrence_driver
      WHERE c.failure_mode_id = fm.id
        AND d.is_human_variable
        AND NOT EXISTS (
          SELECT 1 FROM public.pfmea_controls ct
          WHERE ct.cause_id = c.id AND ct.control_type = 'prevention' AND ct.control_strength = 'mistake_proof'
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.rework_operation_triggers t WHERE t.failure_mode_id = fm.id
    );
  IF v_uncovered IS NOT NULL THEN
    RAISE NOTICE 'Tile is not guarantee-ready yet. Failure modes still without a rework path: %', v_uncovered;
  ELSE
    RAISE NOTICE 'Tile Flooring Installation: every Key Characteristic candidate failure mode has a rework path.';
  END IF;

  UPDATE public.projects
  SET phases = public.rebuild_phases_json_from_project_phases_internal(v_tile),
      updated_at = now()
  WHERE id = v_tile;

  RAISE NOTICE 'Success guarantee Tile content applied for project %.', v_tile;
END
$tile$;
