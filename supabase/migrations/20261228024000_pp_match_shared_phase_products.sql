-- Restore interior painting step products and keep flooring-only products off the phases backsplash adopts.
-- Apply after 20261228021000_pp_toolio_step_product_match.sql.
-- Re-runnable. ASCII only.

CREATE TEMP TABLE pp_match_paint_keys (term_key text PRIMARY KEY);
INSERT INTO pp_match_paint_keys (term_key) VALUES
  ('automated-paint-roller'),
  ('carpenter-pencils-1'),
  ('carpenter-pencils-6pack'),
  ('carpet-fan-large'),
  ('carpet-fan-medium'),
  ('caulk-acrylic-latex-white-10oz'),
  ('caulk-gun-10oz'),
  ('caulk-gun-29oz'),
  ('caulk-removal-tool'),
  ('contractor-trash-bags-42gal-10'),
  ('degreasing-cleaner-1gal'),
  ('degreasing-cleaner-32oz'),
  ('dewalt-60v-20v-charger'),
  ('dewalt-battery-20v-2ah'),
  ('dewalt-battery-20v-4ah'),
  ('dewalt-battery-60v-6ah'),
  ('drop-cloth-12x15'),
  ('drop-cloth-9x12'),
  ('drywall-mesh-tape-2in'),
  ('drywall-mud-pan'),
  ('drywall-pole-sander'),
  ('drywall-repair-patch-4x4'),
  ('drywall-repair-patch-6x6'),
  ('drywall-sandpaper'),
  ('drywall-saw'),
  ('drywall-taping-knife-12in'),
  ('drywall-taping-knife-6in'),
  ('extension-cord-100ft'),
  ('extension-cord-50ft'),
  ('face-mask-1pack'),
  ('faceplate-screws-white-10pack'),
  ('hammer-framing'),
  ('hammer-light'),
  ('heat-gun'),
  ('inv-ip-addon-drywall-knives-24in'),
  ('joint-compound-1gal'),
  ('joint-compound-3-5gal'),
  ('knee-pads'),
  ('ladder-26ft'),
  ('ladder-ladder-16-ft'),
  ('ladder-ladder-6-ft'),
  ('lead-test-kit-2swab'),
  ('lead-test-kit-8swab'),
  ('mini-paint-roller'),
  ('nitrile-gloves-large-50'),
  ('nitrile-gloves-medium-50'),
  ('nitrile-gloves-one-size-10'),
  ('oscillating-multi-tool'),
  ('paint'),
  ('paint-brush-1in-angle-soft'),
  ('paint-brush-2-5in-angle-soft'),
  ('paint-brush-2in-flat-soft'),
  ('paint-brush-2in-flat-stiff-nylon'),
  ('paint-brush-3in-flat-med-stiff'),
  ('paint-brush-3in-flat-stiff-nylon'),
  ('paint-brush-4in-flat-stiff-nylon'),
  ('paint-bucket-opener-1gal'),
  ('paint-bucket-opener-5gal'),
  ('paint-edge-guard'),
  ('paint-edger-tool'),
  ('paint-mix-sticks-1'),
  ('paint-mixer-paddle-1gal'),
  ('paint-mixer-paddle-5gal'),
  ('paint-pail'),
  ('paint-pail-liner-32oz'),
  ('paint-roller-cover-9in-1-2nap'),
  ('paint-roller-cover-9in-1-4nap'),
  ('paint-roller-cover-9in-3-4nap'),
  ('paint-roller-cover-9in-3-8nap'),
  ('paint-roller-frame'),
  ('paint-roller-stick'),
  ('paint-roller-tray-9in'),
  ('paint-roller-tray-liner-9in'),
  ('paint-scraper'),
  ('paint-sprayer-large'),
  ('paint-sprayer-portable'),
  ('paint-strainer-5gal'),
  ('paint-thinner-eco-gallon'),
  ('paint-thinner-eco-quart'),
  ('painters-multi-tool'),
  ('painters-tape-1-5in'),
  ('painters-tape-1in'),
  ('painters-tape-2in'),
  ('painting-extension-pole'),
  ('permanent-marker-1'),
  ('plastic-bags-1gal-10'),
  ('plastic-sheeting-20x25'),
  ('portable-work-light-compact-20v'),
  ('portable-work-light-large-120v'),
  ('power-drill'),
  ('ppe-ear-plugs-disp-10pack'),
  ('ppe-ear-plugs-disp-1pack'),
  ('ppe-ear-plugs-disp-2pack'),
  ('ppe-gloves-large'),
  ('ppe-gloves-medium'),
  ('ppe-gloves-small'),
  ('ppe-gloves-xl'),
  ('primer'),
  ('putty-knife-1in'),
  ('putty-knife-3in'),
  ('random-orbital-sander-5in'),
  ('respirator-3pack'),
  ('safety-glasses-1pair'),
  ('sanding-pads-5in-120'),
  ('sanding-pads-5in-220'),
  ('sanding-pads-5in-80'),
  ('sanding-sponge-120'),
  ('sanding-sponge-80'),
  ('sanding-sponge-fine'),
  ('screwdriver-multi-bit-magnetic'),
  ('setting-joint-compound-20min-18lb'),
  ('setting-joint-compound-45min-18lb'),
  ('setting-joint-compound-5min-18lb'),
  ('setting-joint-compound-90min-18lb'),
  ('spackling-32oz'),
  ('spackling-8oz'),
  ('sponge-cleaning-1'),
  ('timer'),
  ('utility-knife'),
  ('water-hose-100ft'),
  ('wire-brush-stainless-steel'),
  ('wood-filler-exterior-16oz'),
  ('wood-filler-exterior-32oz'),
  ('wood-filler-interior-32oz');

CREATE TEMP TABLE pp_match_floor_only (term_key text PRIMARY KEY);
INSERT INTO pp_match_floor_only (term_key) VALUES
  ('appliance-dolly-800lb'),
  ('bolt-cutter-24in'),
  ('caution-tape-100ft'),
  ('caution-tape-3in-1000ft'),
  ('circular-saw'),
  ('coping-saw'),
  ('digital-angle-finder'),
  ('finish-nailer-15ga'),
  ('finish-nailer-16ga'),
  ('finish-nailer-brad'),
  ('finish-nailer-pin'),
  ('floor-scraper'),
  ('jigsaw'),
  ('knee-pads'),
  ('miter-clamp-kit'),
  ('miter-saw-12in'),
  ('moisture-meter-pin'),
  ('notched-trowel-v-1-4-3-16'),
  ('paint-roller-frame'),
  ('paint-roller-tray-9in'),
  ('pliers-linesman'),
  ('pliers-needle-nose'),
  ('pry-bar'),
  ('reciprocating-saw'),
  ('rotary-hammer'),
  ('screwdriver-multi-bit-magnetic'),
  ('seam-roller'),
  ('self-leveling-underlayment'),
  ('tile-addon-gauge-rake'),
  ('tile-addon-spiked-shoes'),
  ('tile-leveling-cap-100'),
  ('tile-leveling-clips-1-16-100'),
  ('tile-puck'),
  ('toilet-lifter-handle'),
  ('trim-puller'),
  ('uncoupling-membrane'),
  ('wet-floor-sign');

CREATE OR REPLACE FUNCTION pg_temp.pp_match_library(p_term_key text)
RETURNS TABLE (library_id text, item_name text, category text, kind text)
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.tool_variations v WHERE v.public_key = p_term_key) THEN
    RETURN QUERY
    SELECT v.id::text, v.name, COALESCE(t.category, 'Other'), 'tool'
    FROM public.tool_variations v
    JOIN public.tools t ON t.id = v.core_item_id
    WHERE v.public_key = p_term_key;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.materials_variants v WHERE v.public_key = p_term_key) THEN
    RETURN QUERY
    SELECT v.id::text, v.name, COALESCE(m.category, 'Consumables'), 'material'
    FROM public.materials_variants v
    JOIN public.materials m ON m.id = v.material_id
    WHERE v.public_key = p_term_key;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.tools t WHERE t.public_key = p_term_key) THEN
    RETURN QUERY
    SELECT t.id::text, t.name, COALESCE(t.category, 'Other'), 'tool'
    FROM public.tools t
    WHERE t.public_key = p_term_key;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT m.id::text, m.name, COALESCE(m.category, 'Consumables'), 'material'
  FROM public.materials m
  WHERE m.public_key = p_term_key;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.pp_match_entry(p_term_key text, p_entry_id text)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_lib record;
BEGIN
  SELECT * INTO v_lib FROM pg_temp.pp_match_library(p_term_key);
  IF v_lib.library_id IS NULL THEN
    RAISE EXCEPTION 'No Project Partner library row for %', p_term_key;
  END IF;
  RETURN jsonb_build_object(
    'id', p_entry_id,
    'name', v_lib.item_name,
    'library_id', v_lib.library_id,
    'description', '',
    'category', v_lib.category,
    'alternates', '',
    'quantity', 1
  );
END;
$$;

DO $$
DECLARE
  v_root uuid;
  v_rev uuid;
  v_phase uuid;
  v_op uuid;
  v_step uuid;
  v_step_id uuid;
  v_tools jsonb;
  v_materials jsonb;
  v_entry jsonb;
  v_lib record;
  v_key text;
  v_seen text[];
BEGIN
  SELECT p.id INTO v_root
  FROM public.projects p
  WHERE p.public_key = 'tile-flooring' AND p.parent_project_id IS NULL;
  IF v_root IS NULL THEN
    RAISE EXCEPTION 'Family root tile-flooring not found';
  END IF;
  v_rev := COALESCE(public.vocab_family_current(v_root), v_root);

  SELECT ph.id INTO v_phase
  FROM public.project_phases ph
  WHERE ph.project_id = v_rev
    AND ph.structure_key = 'pp-match-flooring-only';
  IF v_phase IS NULL THEN
    v_phase := gen_random_uuid();
    INSERT INTO public.project_phases (id, project_id, name, structure_key, position_rule, position_value, is_standard, is_linked)
    VALUES (v_phase, v_rev, 'Flooring tools and materials', 'pp-match-flooring-only', 'nth', 90, false, false);
  END IF;

  SELECT op.id INTO v_op
  FROM public.phase_operations op
  WHERE op.phase_id = v_phase AND op.structure_key = 'pp-match-flooring-only-op';
  IF v_op IS NULL THEN
    v_op := gen_random_uuid();
    INSERT INTO public.phase_operations (id, phase_id, operation_name, structure_key, display_order, flow_type)
    VALUES (v_op, v_phase, 'Use the flooring tools and materials', 'pp-match-flooring-only-op', 1, 'prime');
  END IF;

  SELECT s.id INTO v_step
  FROM public.operation_steps s
  WHERE s.operation_id = v_op AND s.structure_key = 'pp-match-flooring-only-step';
  IF v_step IS NULL THEN
    v_step := gen_random_uuid();
    INSERT INTO public.operation_steps (id, operation_id, step_title, structure_key, display_order, flow_type, step_type, number_of_workers, skill_level, tools, materials)
    VALUES (v_step, v_op, 'Use the flooring tools and materials', 'pp-match-flooring-only-step', 1, 'prime', 'prime', 1, 'Intermediate', '[]'::jsonb, '[]'::jsonb);
  END IF;

  FOR v_step_id IN
    SELECT s.id
    FROM public.project_phases ph
    JOIN public.phase_operations op ON op.phase_id = ph.id
    JOIN public.operation_steps s ON s.operation_id = op.id
    WHERE ph.project_id = v_rev
      AND ph.source_phase_id IS NULL
      AND EXISTS (
        SELECT 1
        FROM public.projects back
        JOIN public.project_phases bp ON bp.project_id = COALESCE(public.vocab_family_current(back.id), back.id)
        WHERE back.public_key = 'tile-backsplash'
          AND back.parent_project_id IS NULL
          AND bp.source_phase_id = ph.id
      )
  LOOP
    SELECT COALESCE(s.tools, '[]'::jsonb), COALESCE(s.materials, '[]'::jsonb)
      INTO v_tools, v_materials
    FROM public.operation_steps s WHERE s.id = v_step_id;

    SELECT COALESCE(jsonb_agg(e.value), '[]'::jsonb) INTO v_tools
    FROM jsonb_array_elements(v_tools) e
    LEFT JOIN LATERAL public.vocab_library_term(e.value->>'library_id') lib ON true
    WHERE lib.term_key IS NULL
       OR NOT EXISTS (SELECT 1 FROM pp_match_floor_only f WHERE f.term_key = lib.term_key);

    SELECT COALESCE(jsonb_agg(e.value), '[]'::jsonb) INTO v_materials
    FROM jsonb_array_elements(v_materials) e
    LEFT JOIN LATERAL public.vocab_library_term(e.value->>'library_id') lib ON true
    WHERE lib.term_key IS NULL
       OR NOT EXISTS (SELECT 1 FROM pp_match_floor_only f WHERE f.term_key = lib.term_key);

    UPDATE public.operation_steps SET tools = v_tools, materials = v_materials WHERE id = v_step_id;
  END LOOP;

  SELECT s.id INTO v_step
  FROM public.operation_steps s
  JOIN public.phase_operations op ON op.id = s.operation_id
  WHERE op.phase_id = v_phase AND s.structure_key = 'pp-match-flooring-only-step';

  v_tools := '[]'::jsonb;
  v_materials := '[]'::jsonb;
  FOR v_key IN SELECT term_key FROM pp_match_floor_only ORDER BY term_key LOOP
    SELECT * INTO v_lib FROM pg_temp.pp_match_library(v_key);
    IF v_lib.kind = 'material' THEN
      v_materials := v_materials || jsonb_build_array(pg_temp.pp_match_entry(v_key, 'pp-match-flooring-only-' || v_key));
    ELSE
      v_tools := v_tools || jsonb_build_array(pg_temp.pp_match_entry(v_key, 'pp-match-flooring-only-' || v_key));
    END IF;
  END LOOP;
  UPDATE public.operation_steps SET tools = v_tools, materials = v_materials WHERE id = v_step;

  SELECT p.id INTO v_root
  FROM public.projects p
  WHERE p.public_key = 'interior-painting' AND p.parent_project_id IS NULL;
  IF v_root IS NULL THEN
    RAISE EXCEPTION 'Family root interior-painting not found';
  END IF;
  v_rev := COALESCE(public.vocab_family_current(v_root), v_root);

  SELECT ph.id INTO v_phase
  FROM public.project_phases ph
  WHERE ph.project_id = v_rev
    AND ph.structure_key = '158389cf-7661-4dac-80d5-6544bfa24e1a'
    AND ph.source_phase_id IS NULL;
  IF v_phase IS NULL THEN
    RAISE EXCEPTION 'Interior painting phase 158389cf-7661-4dac-80d5-6544bfa24e1a is missing';
  END IF;

  SELECT op.id INTO v_op
  FROM public.phase_operations op
  WHERE op.phase_id = v_phase AND op.structure_key = 'pp-match-painting-op';
  IF v_op IS NULL THEN
    v_op := gen_random_uuid();
    INSERT INTO public.phase_operations (id, phase_id, operation_name, structure_key, display_order, flow_type)
    VALUES (v_op, v_phase, 'Use the painting tools and materials', 'pp-match-painting-op', 1, 'prime');
  END IF;

  SELECT s.id INTO v_step
  FROM public.operation_steps s
  WHERE s.operation_id = v_op AND s.structure_key = 'pp-match-painting-step';
  IF v_step IS NULL THEN
    v_step := gen_random_uuid();
    INSERT INTO public.operation_steps (id, operation_id, step_title, structure_key, display_order, flow_type, step_type, number_of_workers, skill_level, tools, materials)
    VALUES (v_step, v_op, 'Use the painting tools and materials', 'pp-match-painting-step', 1, 'prime', 'prime', 1, 'Intermediate', '[]'::jsonb, '[]'::jsonb);
  END IF;

  v_tools := '[]'::jsonb;
  v_materials := '[]'::jsonb;
  v_seen := ARRAY[]::text[];
  FOR v_key IN SELECT term_key FROM pp_match_paint_keys ORDER BY term_key LOOP
    IF v_key = ANY (v_seen) THEN
      CONTINUE;
    END IF;
    v_seen := v_seen || v_key;
    SELECT * INTO v_lib FROM pg_temp.pp_match_library(v_key);
    IF v_lib.kind = 'material' THEN
      v_materials := v_materials || jsonb_build_array(pg_temp.pp_match_entry(v_key, 'pp-match-painting-' || v_key));
    ELSE
      v_tools := v_tools || jsonb_build_array(pg_temp.pp_match_entry(v_key, 'pp-match-painting-' || v_key));
    END IF;
  END LOOP;
  UPDATE public.operation_steps SET tools = v_tools, materials = v_materials WHERE id = v_step;
END;
$$;

DO $$
DECLARE
  v_family text;
  v_root uuid;
  v_rev uuid;
BEGIN
  FOREACH v_family IN ARRAY ARRAY['tile-flooring', 'tile-backsplash', 'interior-painting'] LOOP
    SELECT p.id INTO v_root FROM public.projects p WHERE p.public_key = v_family AND p.parent_project_id IS NULL;
    v_rev := COALESCE(public.vocab_family_current(v_root), v_root);
    PERFORM public.vocab_rebuild_family_tools(v_root);
    PERFORM public.vocab_record_structure_gaps(v_family);
    UPDATE public.projects
    SET phases = public.rebuild_phases_json_from_project_phases_internal(v_rev)
    WHERE id = v_rev;
    IF v_rev IS DISTINCT FROM v_root THEN
      UPDATE public.projects
      SET phases = public.rebuild_phases_json_from_project_phases_internal(v_root)
      WHERE id = v_root;
    END IF;
  END LOOP;
END;
$$;

DROP TABLE pp_match_paint_keys;
DROP TABLE pp_match_floor_only;
