-- Tile Flooring Installation: Scope custom-work example starters (Step 10).
-- Inspiration only - not if-necessary ops. ASCII only. No em dashes.

DO $migration$
DECLARE
  v_project_id uuid;
  v_items jsonb;
BEGIN
  SELECT id INTO v_project_id
  FROM public.projects
  WHERE id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid
     OR public_key = 'tile-flooring'
  ORDER BY CASE WHEN id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid THEN 0 ELSE 1 END
  LIMIT 1;

  IF v_project_id IS NULL THEN
    SELECT p.id INTO v_project_id
    FROM public.projects p
    WHERE lower(btrim(p.name)) = 'tile flooring installation'
      AND p.parent_project_id IS NULL
    ORDER BY p.is_current_version DESC NULLS LAST, p.updated_at DESC NULLS LAST
    LIMIT 1;
  END IF;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Tile Flooring Installation root project not found for custom_work_examples.';
  END IF;

  v_items := jsonb_build_array(
    jsonb_build_object(
      'id', 'tile-raised-platform',
      'title', 'Raised tile platform',
      'detail', 'Frame and sheath a raised living-room platform so new tile meets adjacent floor height or defines a tile zone.',
      'display_order', 1
    ),
    jsonb_build_object(
      'id', 'tile-extend-partition-wall',
      'title', 'Extend a partition wall',
      'detail', 'Lengthen or close a wall before tiling to change room boundaries.',
      'display_order', 2
    ),
    jsonb_build_object(
      'id', 'tile-relocate-toilet-rough-in',
      'title', 'Relocate toilet drain and supply',
      'detail', 'Move drain and supply rough-in so the fixture clears the new tile layout.',
      'display_order', 3
    ),
    jsonb_build_object(
      'id', 'tile-recess-in-floor-heat',
      'title', 'Recess substrate for in-floor heat',
      'detail', 'Cut or build down the substrate for a heating mat before thinset and tile.',
      'display_order', 4
    )
  );

  UPDATE public.projects
  SET
    custom_work_examples = v_items,
    updated_at = now()
  WHERE id = v_project_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Failed to update custom_work_examples for project %', v_project_id;
  END IF;

  IF jsonb_array_length(v_items) <> 4 THEN
    RAISE EXCEPTION 'Expected 4 custom_work_examples; got %', jsonb_array_length(v_items);
  END IF;

  RAISE NOTICE 'Tile Flooring custom_work_examples set on project % (% items)',
    v_project_id, jsonb_array_length(v_items);
END
$migration$;
