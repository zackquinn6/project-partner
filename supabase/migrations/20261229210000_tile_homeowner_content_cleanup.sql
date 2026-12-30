-- Homeowner-facing content cleanup found in the mobile walkthrough.
-- Content only: no tables, columns, policies, or project runs are changed.
-- One DO block, so any failed check rolls back every change.
-- Existing project runs keep their own snapshot. New runs get the corrected content.

DO $$
DECLARE
  v_tile constant uuid := '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0';
  v_set_tile_step constant uuid := '876a00bb-c501-473d-8d47-e88c57fe3b71';
  v_spacer_primary constant text := 'pp-match-tile-flooring-tile-spacer-1-8';
  v_spacer_alternates constant text[] := ARRAY[
    'pp-match-tile-flooring-tile-spacer-1-16',
    'pp-match-tile-flooring-tile-spacer-3-16',
    'pp-match-tile-flooring-tile-spacer-1-4',
    'pp-match-tile-flooring-tile-spacer-3-8'
  ];
  v_project_ids uuid[];
  v_count integer;
  v_phases_before integer;
  v_phases_after integer;
  v_steps_before integer;
  v_steps_after integer;
BEGIN
  -- 1. Phase descriptions shown to homeowners in Scope.
  SELECT array_agg(DISTINCT project_id)
  INTO v_project_ids
  FROM public.project_phases
  WHERE description = 'Phase description'
     OR description LIKE 'Linked from %';

  IF v_project_ids IS NULL OR NOT (v_tile = ANY (v_project_ids)) THEN
    RAISE EXCEPTION 'Expected placeholder phase descriptions on the tile project';
  END IF;

  -- "Phase description" was never authored text. NULL states that honestly.
  UPDATE public.project_phases
  SET description = NULL
  WHERE description = 'Phase description';

  -- Authoring notes, reworded for a homeowner with the same meaning.
  UPDATE public.project_phases
  SET description = CASE
    WHEN description LIKE 'Linked from Tile Flooring Demolition %'
      THEN 'Remove the existing tile floor before preparing the subfloor.'
    WHEN description LIKE 'Linked from Subfloor Replacement - cut out %'
      THEN 'Cut out failed subfloor and repair joists when the floor check finds soft or bouncing areas.'
    WHEN description LIKE 'Linked from Subfloor Replacement - glue and screw %'
      THEN 'Glue and screw down new subfloor panels after the structural repair.'
    WHEN description LIKE 'Linked from Subfloor Replacement - flush seams %'
      THEN 'Level the panel seams and check for bounce before tile prep continues.'
    WHEN description LIKE 'Linked from Baseboard & Trim Installation %'
      THEN 'Install baseboard that will be painted.'
  END
  WHERE description LIKE 'Linked from %';

  -- A note this migration does not know would have become NULL above.
  SELECT count(*) INTO v_count
  FROM public.project_phases
  WHERE id IN (
    '373adcbf-0a8c-42e9-9bcb-a1b100000001',
    '373adcbf-0a8c-42e9-9bcb-a5c300000301',
    '373adcbf-0a8c-42e9-9bcb-a5c300000302',
    '373adcbf-0a8c-42e9-9bcb-a5c300000303',
    '592964d7-caa0-449b-956c-19e6e93e87a7'
  )
  AND description IS NOT NULL
  AND description NOT LIKE 'Linked from %';
  IF v_count <> 5 THEN
    RAISE EXCEPTION 'Expected 5 reworded tile phase descriptions, found %', v_count;
  END IF;

  -- Copy the corrected descriptions into each project's published phases JSON.
  UPDATE public.projects p
  SET phases = (
        SELECT jsonb_agg(
          CASE
            WHEN ph.id IS NULL THEN x.phase
            WHEN ph.description IS NULL THEN jsonb_set(x.phase, '{description}', 'null'::jsonb)
            ELSE jsonb_set(x.phase, '{description}', to_jsonb(ph.description))
          END
          ORDER BY x.ord
        )
        FROM jsonb_array_elements(p.phases) WITH ORDINALITY AS x(phase, ord)
        LEFT JOIN public.project_phases ph
          ON ph.project_id = p.id
         AND ph.id::text = x.phase->>'id'
      ),
      updated_at = now()
  WHERE p.id = ANY (v_project_ids);

  SELECT count(*) INTO v_count
  FROM public.projects p
  CROSS JOIN LATERAL jsonb_array_elements(p.phases) AS x(phase)
  WHERE p.id = ANY (v_project_ids)
    AND (x.phase->>'description' = 'Phase description'
         OR x.phase->>'description' LIKE 'Linked from %');
  IF v_count <> 0 THEN
    RAISE EXCEPTION '% published phases still show placeholder text', v_count;
  END IF;

  -- 2. Tile spacers: one size to buy, the other sizes offered as alternatives.
  --    1/8 in matches the leveling clip that is already the main item on this step.
  SELECT count(*) INTO v_count
  FROM public.operation_steps s
  CROSS JOIN LATERAL jsonb_array_elements(s.materials) AS m(item)
  WHERE s.id = v_set_tile_step
    AND (m.item->>'id' = v_spacer_primary OR m.item->>'id' = ANY (v_spacer_alternates));
  IF v_count <> 5 THEN
    RAISE EXCEPTION 'Expected 5 tile spacer sizes on the set tile step, found %', v_count;
  END IF;

  UPDATE public.operation_steps s
  SET materials = (
        SELECT jsonb_agg(
          CASE
            WHEN m.item->>'id' = ANY (v_spacer_alternates)
              THEN m.item || jsonb_build_object('parentId', v_spacer_primary)
            ELSE m.item
          END
          ORDER BY m.ord
        )
        FROM jsonb_array_elements(s.materials) WITH ORDINALITY AS m(item, ord)
      ),
      updated_at = now()
  WHERE s.id = v_set_tile_step;

  -- 3. Kickoff challenge: remove the wrong bag count and the bathroom reference.
  UPDATE public.projects p
  SET project_challenge_items = (
        SELECT jsonb_agg(
          CASE
            WHEN c.item->>'id' = 'hauling-and-kneeling'
              THEN jsonb_set(
                c.item,
                '{detail}',
                to_jsonb(replace(
                  c.item->>'detail',
                  'A typical bathroom or hallway means dozens of 50 lb thinset bags and stacked boxes walked in',
                  'Tile work means 50 lb thinset bags and heavy boxes of tile walked in'
                ))
              )
            ELSE c.item
          END
          ORDER BY c.ord
        )
        FROM jsonb_array_elements(p.project_challenge_items) WITH ORDINALITY AS c(item, ord)
      ),
      updated_at = now()
  WHERE p.id = v_tile;

  IF NOT EXISTS (
    SELECT 1
    FROM public.projects p
    CROSS JOIN LATERAL jsonb_array_elements(p.project_challenge_items) AS c(item)
    WHERE p.id = v_tile
      AND c.item->>'id' = 'hauling-and-kneeling'
      AND c.item->>'detail' LIKE 'Tile work means 50 lb thinset bags%'
  ) THEN
    RAISE EXCEPTION 'Thinset challenge text was not updated';
  END IF;

  -- 4. Publish the spacer change to the tile project and prove nothing was dropped.
  SELECT count(DISTINCT x.phase->>'id'), count(st.step)
  INTO v_phases_before, v_steps_before
  FROM public.projects p
  CROSS JOIN LATERAL jsonb_array_elements(p.phases) AS x(phase)
  LEFT JOIN LATERAL jsonb_array_elements(x.phase->'operations') AS o(op) ON true
  LEFT JOIN LATERAL jsonb_array_elements(o.op->'steps') AS st(step) ON true
  WHERE p.id = v_tile;

  UPDATE public.projects
  SET phases = public.rebuild_phases_json_from_project_phases_internal(id),
      updated_at = now()
  WHERE id = v_tile;

  SELECT count(DISTINCT x.phase->>'id'), count(st.step)
  INTO v_phases_after, v_steps_after
  FROM public.projects p
  CROSS JOIN LATERAL jsonb_array_elements(p.phases) AS x(phase)
  LEFT JOIN LATERAL jsonb_array_elements(x.phase->'operations') AS o(op) ON true
  LEFT JOIN LATERAL jsonb_array_elements(o.op->'steps') AS st(step) ON true
  WHERE p.id = v_tile;

  IF v_phases_after <> v_phases_before OR v_steps_after <> v_steps_before THEN
    RAISE EXCEPTION 'Tile project changed shape: phases % to %, steps % to %',
      v_phases_before, v_phases_after, v_steps_before, v_steps_after;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.projects p
  CROSS JOIN LATERAL jsonb_array_elements(p.phases) AS x(phase)
  CROSS JOIN LATERAL jsonb_array_elements(x.phase->'operations') AS o(op)
  CROSS JOIN LATERAL jsonb_array_elements(o.op->'steps') AS st(step)
  CROSS JOIN LATERAL jsonb_array_elements(st.step->'materials') AS m(item)
  WHERE p.id = v_tile
    AND st.step->>'id' = v_set_tile_step::text
    AND m.item->>'parentId' = v_spacer_primary;
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'Expected 4 spacer alternatives in the published project, found %', v_count;
  END IF;
END;
$$;
