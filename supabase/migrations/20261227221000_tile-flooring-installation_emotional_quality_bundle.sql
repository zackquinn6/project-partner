-- Tile Flooring Installation: emotional-design content on owned phases only.
-- Prerequisites: 20261227220000_emotional_design_schema.sql
-- Does not add, rename, reorder, or delete phases.
-- Does not invent finish photo URLs.
-- ASCII only. Idempotent.

DO $$
DECLARE
  v_project_id uuid := '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid;
  v_prep uuid := '29f8a65e-22a3-42ff-8159-ed3a31bbd012'::uuid;
  v_install uuid := 'b4dfcd6d-edfa-4099-ae7f-2ea443acfbeb'::uuid;
  v_grout uuid := 'bab07c52-f77c-4ad0-94ec-f94da18afc88'::uuid;
  v_owned_count integer;
  v_quality_count integer;
  v_layout uuid := '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'::uuid;
  v_set_tile uuid := '876a00bb-c501-473d-8d47-e88c57fe3b71'::uuid;
  v_inspect uuid := '373adcbf-0a8c-42e9-9bcb-a5c100000001'::uuid;
  v_level text;
  v_step uuid;
  v_content jsonb;
  v_new jsonb;
  v_elem jsonb;
  v_title text;
  v_body text;
  v_prefix text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = v_project_id) THEN
    RAISE EXCEPTION 'Tile Flooring Installation project % not found', v_project_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'operation_steps'
      AND column_name = 'last_chance_to_fix'
  ) THEN
    RAISE EXCEPTION 'Apply 20261227220000_emotional_design_schema.sql before this content bundle';
  END IF;

  SELECT count(*) INTO v_owned_count
  FROM public.project_phases pp
  WHERE pp.id IN (v_prep, v_install, v_grout)
    AND pp.project_id = v_project_id
    AND pp.is_standard IS NOT TRUE
    AND pp.is_linked IS NOT TRUE
    AND pp.source_phase_id IS NULL
    AND pp.source_project_id IS NULL;

  IF v_owned_count <> 3 THEN
    RAISE EXCEPTION 'Expected 3 owned tile phases on host; found %', v_owned_count;
  END IF;

  SELECT count(*) INTO v_quality_count
  FROM public.project_quality_levels
  WHERE project_id = v_project_id
    AND quality_level IN ('good', 'great', 'professional');

  IF v_quality_count <> 3 THEN
    RAISE EXCEPTION 'Expected 3 project_quality_levels rows for tile; found %', v_quality_count;
  END IF;

  -- Quality level copy: finish criteria already used on live QC requirements.
  -- Leave example_image_urls unchanged (placeholders stay until real photos exist).
  UPDATE public.project_quality_levels
  SET
    kickoff_summary = 'Functional floor inside ANSI lippage, coverage, and flatness limits.',
    outcome_summary = 'Lippage within 1/32 in plus measured warpage for joints under 1/4 in (1/16 in plus warpage for wider joints). Coverage at the ANSI floor. Grout joints packed; visible DIY variation stays inside those limits.',
    process_summary = 'Core path: substrate, layout, set, grout, and cure. No leveling-clip system and no extra finish inspection.',
    vs_lower_summary = NULL
  WHERE project_id = v_project_id AND quality_level = 'good';

  UPDATE public.project_quality_levels
  SET
    kickoff_summary = 'Cleaner joints and cuts, with a plastic-mortar inspection before cure.',
    outcome_summary = 'Same ANSI lippage and coverage floor as Good, plus joint width held to the planned spacer and show cuts that do not catch a fingernail past the joint.',
    process_summary = 'Good path plus Inspect set tile before cure while mortar is still plastic.',
    vs_lower_summary = 'Adds the in-process set inspection and tighter joint and cut checks before the floor cures.'
  WHERE project_id = v_project_id AND quality_level = 'great';

  UPDATE public.project_quality_levels
  SET
    kickoff_summary = 'Near-trade plane: clips, raking-light finish check, and sealer when the grout sheet requires it.',
    outcome_summary = 'Lippage held with leveling clips, raking-light plane with no credit-card catch past the limit, joint taper within 1/8 in over 10 ft, and haze cleared.',
    process_summary = 'Great path plus leveling clips, grout sealer when required, and Final finish inspection.',
    vs_lower_summary = 'Adds clips, sealer when the sheet requires it, and a finished-plane inspection after grout.'
  WHERE project_id = v_project_id AND quality_level = 'professional';

  UPDATE public.operation_steps
  SET last_chance_to_fix = true
  WHERE id IN (v_layout, v_set_tile, v_inspect);

  -- allowancesByQuality on owned outputs with a numeric or visual bar.
  -- Good = live industry/requirement floor. Professional = tightest authored bar.
  UPDATE public.operation_steps os
  SET outputs = (
    SELECT coalesce(jsonb_agg(patched.elem ORDER BY patched.ord), '[]'::jsonb)
    FROM (
      SELECT
        e.ord,
        CASE e.elem ->> 'id'
          WHEN 'out-i1b' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Reference lines square within 1/8 in over 10 ft and parallel to the read wall within 1/8 in over 10 ft.',
              'great', 'Reference lines square within 1/8 in over 10 ft; rewrite the start line if the dry-lay shows a cut under the plan minimum.',
              'professional', 'Reference lines square within 1/8 in over 10 ft and parallel to the read wall within 1/8 in over 10 ft, confirmed at the origin before mortar.'
            )
          )
          WHEN 'out-lay-cut' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Every planned perimeter cut on a first-seen wall is at least half a tile in the short dimension, or meets the recorded layout minimum when that minimum is stricter.',
              'great', 'First-seen wall cuts meet the half-tile or stricter plan minimum, verified on the layout sketch before mortar.',
              'professional', 'First-seen wall cuts meet the half-tile or stricter plan minimum, and no show cut is accepted below that minimum.'
            )
          )
          WHEN 'out-ci-flat' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Any tile edge 15 in or longer: variation within 1/8 in in 10 ft and 1/16 in in 2 ft. All edges under 15 in: 1/4 in in 10 ft and 1/16 in in 1 ft.',
              'great', 'Same substrate flatness floor as Good, with max gaps recorded for every bay and change of plane.',
              'professional', 'Same substrate flatness floor as Good; high spots outside that floor are ground before underlayment.'
            )
          )
          WHEN 'out-i4a' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Joint width equals the planned spacer size within +/- 1/16 in, never below 1/16 in.',
              'great', 'Joint width equals the planned spacer size within +/- 1/16 in, checked on 5 joints per 50 sq ft.',
              'professional', 'Joint width equals the planned spacer size within +/- 1/16 in after clips, never below 1/16 in.'
            )
          )
          WHEN 'out-pl-lip' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Lippage within 1/32 in plus measured tile warpage for joints from 1/16 in up to under 1/4 in; within 1/16 in plus warpage for joints 1/4 in or wider. Correct while mortar is plastic.',
              'great', 'Same ANSI lippage floor as Good, checked with fingertip and straightedge every 10-15 tiles while mortar is plastic.',
              'professional', 'Same ANSI lippage floor as Good, with clipped edges flush under tension before mortar skins.'
            )
          )
          WHEN 'out-ts-cov' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Average mortar contact at least 80% on interior dry floors and 95% in wet areas; at least 85% in any square foot; no void over 2 sq in.',
              'great', 'Same ANSI coverage floor as Good, with suspect areas lifted and reset before skin-over.',
              'professional', 'Same ANSI coverage floor as Good, with lift photos logged for each sample.'
            )
          )
          WHEN 'out-qc1a' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Lippage within 1/32 in plus measured warpage for joints under 1/4 in (1/16 in plus warpage for joints 1/4 in or wider). Field flatness matches the substrate limit for the tile size.',
              'great', 'Same lippage and flatness floor as Good, checked on both diagonals and along each wall while mortar is plastic.',
              'professional', 'Same lippage floor as Good; clipped neighbors stay flush under tension and the field matches the substrate flatness limit.'
            )
          )
          WHEN 'out-qc1b' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Lift samples show average contact at least 80% dry / 95% wet, at least 85% in any square foot, no void over 2 sq in, corners supported.',
              'great', 'Same ANSI coverage floor as Good; lift 1 tile per 50 sq ft plus any suspect area and reset below-limit tiles before skin-over.',
              'professional', 'Same ANSI coverage floor as Good; photo and location logged for each lift.'
            )
          )
          WHEN 'out-cl1b' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Lippage between neighbors within 1/32 in plus measured tile warpage for joints under 1/4 in.',
              'great', 'Same lippage floor as Good on shared edges.',
              'professional', 'After tension, lippage between clipped neighbors within 1/32 in plus measured tile warpage for joints under 1/4 in.'
            )
          )
          WHEN 'out-cl1c' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Joint width equals the planned spacer size within +/- 1/16 in.',
              'great', 'Joint width equals the planned spacer size within +/- 1/16 in.',
              'professional', 'After tension, joint width equals the planned spacer size within +/- 1/16 in along clipped edges.'
            )
          )
          WHEN 'out-ff1a' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Finished lippage within 1/32 in plus measured warpage for joints under 1/4 in.',
              'great', 'Finished lippage within the ANSI floor; sampled shared edges checked under light.',
              'professional', 'Finished lippage within 1/32 in plus measured warpage for joints under 1/4 in; no edge catches a credit card under raking light beyond that limit.'
            )
          )
          WHEN 'out-ff1b' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'Joint width taper over any 10 ft run within 1/8 in; show-wall cut chips stay within the grout joint width.',
              'great', 'Joint width measured at start, mid, and end of each first-seen wall; taper within 1/8 in over 10 ft.',
              'professional', 'Joint width taper over any 10 ft run within 1/8 in; show-wall cut edges have no glaze chip that catches a fingernail beyond the grout joint width.'
            )
          )
          WHEN 'out-i2-chip' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'On show edges, glaze chips smaller than the planned grout joint width; no through-crack.',
              'great', 'Show-edge chips stay smaller than the planned joint and do not catch a fingernail beyond that width.',
              'professional', 'Show-edge chips stay smaller than the planned joint; no chip catches a fingernail beyond that width; no through-crack.'
            )
          )
          WHEN 'out-g3a' THEN e.elem || jsonb_build_object(
            'allowancesByQuality', jsonb_build_object(
              'good', 'No cement film under raking light; joint profile depth consistent within +/- 1/16 in across sampled joints.',
              'great', 'White cloth wipe on 3 zones per room shows no transfer; joint profile within +/- 1/16 in.',
              'professional', 'No haze under raking light in sampled zones; joint profile consistent within +/- 1/16 in.'
            )
          )
          ELSE e.elem
        END AS elem
      FROM jsonb_array_elements(os.outputs) WITH ORDINALITY AS e(elem, ord)
    ) patched
  )
  WHERE os.id IN (
    SELECT s.id
    FROM public.operation_steps s
    JOIN public.phase_operations po ON po.id = s.operation_id
    WHERE po.phase_id IN (v_prep, v_install, v_grout)
  )
  AND os.outputs IS NOT NULL
  AND jsonb_typeof(os.outputs) = 'array';

  -- First-win Background on layout, all three instruction levels.
  v_prefix := 'Dry layout is the first reversible win: chalk and dry-lay before mortar, so a bad cut plan can still change. ';

  FOR v_level, v_content IN
    SELECT si.instruction_level, si.content
    FROM public.step_instructions si
    WHERE si.step_id = v_layout
  LOOP
    IF v_content IS NULL OR jsonb_typeof(v_content) <> 'array' THEN
      RAISE EXCEPTION 'Layout instructions for % are missing or not a section array', v_level;
    END IF;

    v_new := '[]'::jsonb;
    FOR v_elem IN SELECT value FROM jsonb_array_elements(v_content)
    LOOP
      v_title := coalesce(v_elem ->> 'title', '');
      v_body := coalesce(v_elem ->> 'content', '');
      IF v_title ILIKE '%Background%' AND position(v_prefix in v_body) = 0 THEN
        v_elem := v_elem || jsonb_build_object('content', v_prefix || v_body);
      END IF;
      v_new := v_new || jsonb_build_array(v_elem);
    END LOOP;

    UPDATE public.step_instructions
    SET content = v_new, updated_at = now()
    WHERE step_id = v_layout
      AND instruction_level = v_level;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM public.step_instructions WHERE step_id = v_layout
  ) THEN
    RAISE EXCEPTION 'Layout step % has no instruction rows', v_layout;
  END IF;

  UPDATE public.projects
  SET phases = public.rebuild_phases_json_from_project_phases_internal(v_project_id)
  WHERE id = v_project_id;
END;
$$;
