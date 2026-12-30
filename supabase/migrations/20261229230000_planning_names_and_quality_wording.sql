-- Homeowner wording found in the mobile walkthrough.
-- Content only: no tables, columns, policies, or project runs are changed.
-- One DO block, so any failed check rolls back every change.
-- Existing project runs keep their own snapshot. New runs get the corrected content.

DO $$
DECLARE
  v_plan_step constant uuid := '3507cbe6-b731-43ad-914c-e6235189818e';
  v_tile constant uuid := '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0';
  v_count integer;
BEGIN
  -- 1. Build Your Plan names the tools as they appear in Planning Studio.
  UPDATE public.step_instructions
  SET content = replace(replace(replace(replace(replace(replace(replace(replace(replace(
        content::text,
        'Project Customizer (scope and decisions)', 'Scope (rooms and decisions)'),
        'Project Customizer', 'Scope'),
        'customizer scope', 'Scope'),
        'customizer decisions', 'Scope decisions'),
        'Customizer', 'Scope'),
        'Project Scheduler', 'Schedule'),
        'Scheduler', 'Schedule'),
        'Project Budgeting', 'Budget'),
        'Budgeting', 'Budget')::jsonb,
      updated_at = now()
  WHERE step_id = v_plan_step;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Expected 3 Build Your Plan instruction levels, found %', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.step_instructions
  WHERE step_id = v_plan_step
    AND content::text ~* 'customizer|scheduler|budgeting';
  IF v_count <> 0 THEN
    RAISE EXCEPTION '% Build Your Plan instructions still use old tool names', v_count;
  END IF;

  -- 2. Tile quality goals in plain words. Every limit keeps its number.
  UPDATE public.project_quality_levels
  SET kickoff_summary = 'Flat, solid floor that meets the industry limits for tile edge height and mortar coverage.',
      outcome_summary = 'Neighboring tile edges sit within 1/32 in of each other, plus the measured warp of the tile, for joints under 1/4 in (1/16 in plus warp for wider joints). Mortar coverage meets the industry minimum. Grout joints are full; visible DIY variation stays inside those limits.',
      updated_at = now()
  WHERE project_id = v_tile AND quality_level = 'good';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected 1 Good tile quality level, found %', v_count;
  END IF;

  UPDATE public.project_quality_levels
  SET kickoff_summary = 'Cleaner joints and cuts, with a check of the set tile while it can still be adjusted.',
      outcome_summary = 'Same edge height and mortar coverage limits as Good, plus joint width held to the planned spacer and visible cuts that do not catch a fingernail past the joint.',
      process_summary = 'Good path plus Inspect set tile before cure, while the mortar is still soft enough to adjust.',
      updated_at = now()
  WHERE project_id = v_tile AND quality_level = 'great';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected 1 Great tile quality level, found %', v_count;
  END IF;

  UPDATE public.project_quality_levels
  SET kickoff_summary = 'Close to a professional finish: leveling clips, a final check under low-angle light, and sealer when the grout instructions require it.',
      outcome_summary = 'Tile edges held level with clips. Under low-angle light, no edge catches a credit card past the limit, joint taper stays within 1/8 in over 10 ft, and grout haze is cleared.',
      updated_at = now()
  WHERE project_id = v_tile AND quality_level = 'professional';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected 1 Professional tile quality level, found %', v_count;
  END IF;
END;
$$;
