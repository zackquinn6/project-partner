-- Tile Flooring Installation: Match challenge bullets + short project_challenges summary.
-- Guide Step 10. ASCII only. No em dashes. Idempotent UPDATE.

DO $migration$
DECLARE
  v_project_id uuid;
  v_summary text :=
    'Hard parts: substrate flatness/structure, large-tile mortar coverage, EJ171 joints left open, and visible layout/lippage. Out-of-flat decks need Self-Leveler or Subfloor Replacement first.';
  v_items jsonb := $json$[
    {
      "id": "substrate-flatness-structure",
      "title": "Substrate flatness and structure",
      "detail": "Tile only finishes as flat and stable as the deck under it. Check cleanliness, firmness, deflection readiness, and flatness for the tile size before underlayment. Out-of-flat or failed decks need Self-Leveler Application or Subfloor Replacement first - those are separate catalog projects, not steps inside this one. You are ready when the substrate passes those checks or the linked prep project is complete.",
      "display_order": 1
    },
    {
      "id": "mortar-coverage-large-tile",
      "title": "Mortar coverage on large tile",
      "detail": "Large tile needs the right notch, open time, and contact area so the back is supported. Thin or skinned mortar leaves hollows that crack under furniture or foot traffic. Plan to key and comb mortar, lift sample tiles to prove coverage, and work in areas you can set before the mortar skins. You are ready when you can match trowel size to the tile and verify coverage as you go.",
      "display_order": 2
    },
    {
      "id": "movement-joints-ej171",
      "title": "Movement joints left open (EJ171)",
      "detail": "Floors move with wood, slab cure, and temperature. Soft joints at perimeters and across large fields (EJ171-style) keep that movement out of the grout and tile. Filling those gaps with thinset or grout is a common failure that shows up later as cracked joints or tenting. You are ready when layout marks soft joints and set/grout keep them clear for sealant.",
      "display_order": 3
    },
    {
      "id": "layout-lippage-cuts",
      "title": "Layout, lippage, and visible cuts",
      "detail": "Start lines, joint width, and plane control decide what anyone sees at entries and walls. Lippage (uneven neighboring edges) catches light and can trip; sliver cuts and uneven borders stay visible after grout. Dry-fit layout, control plane while mortar is workable, and accept that correction after cure is hard. You are ready when you can hold layout square and check lippage before the field sets up.",
      "display_order": 4
    }
  ]$json$;
BEGIN
  SELECT id INTO v_project_id
  FROM public.projects
  WHERE id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid
     OR public_key = 'tile-flooring'
  ORDER BY CASE WHEN id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid THEN 0 ELSE 1 END
  LIMIT 1;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Tile Flooring Installation project not found for match challenges seed.';
  END IF;

  IF char_length(v_summary) > 200 THEN
    RAISE EXCEPTION 'project_challenges summary exceeds 200 chars (%).', char_length(v_summary);
  END IF;

  UPDATE public.projects
  SET
    project_challenges = v_summary,
    project_challenge_items = v_items,
    updated_at = now()
  WHERE id = v_project_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match challenges update missed project %.', v_project_id;
  END IF;

  RAISE NOTICE 'Tile Flooring match challenge items seeded for %.', v_project_id;
END
$migration$;
