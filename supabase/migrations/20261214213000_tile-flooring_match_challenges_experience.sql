-- Tile Flooring Installation: Match challenges rewritten for lived experience.
-- Voice: Toolio brand guide (Modern, Calm, Professional, Empowering) + copy voice
-- (concrete nouns, real numbers, sensory detail; no simply/easy/just; no em dashes).
-- ASCII only. Idempotent UPDATE.

DO $migration$
DECLARE
  v_project_id uuid;
  v_summary text :=
    'Expect sore backs and knees, thinset tracked through the house, slow precise cuts, and lippage you fight while mortar is wet. Hollows and cracks can show months later.';
  v_items jsonb := $json$[
    {
      "id": "hauling-and-kneeling",
      "title": "Back aching after the third box of tile",
      "detail": "A typical bathroom or hallway means dozens of 50 lb thinset bags and stacked boxes walked in from the truck, then up stairs or around corners. Once the field starts, most of the day is spent on knees setting and beating tile into place. Knee pads help; the lower back still complains after a full afternoon of lift, kneel, stand, and repeat. Plan rest breaks and a clear path so boxes move once, not three times.",
      "display_order": 1
    },
    {
      "id": "thinset-mess",
      "title": "Thinset footprints across the hallway carpet",
      "detail": "Fresh thinset (tile mortar) sticks to boots, gloves, and bucket rims. One unmarked step off the drop cloth puts gray mud on finished floors, baseboards, or carpet in another room. Open time means you work fast, so cleanup often waits until the field is set. Tape off exits, keep a wipe station at the doorway, and change footwear before leaving the room. Dried thinset on fabric or carpet is much harder to remove than wet smear.",
      "display_order": 2
    },
    {
      "id": "wet-saw-cuts",
      "title": "Fifteen minutes on the wet saw for one jamb cut",
      "detail": "Door jambs, vents, and odd wall returns need measured cuts, not full-field squares. Marking, clamping, slow feed on the wet saw, and a dry-fit check often take 15 min or more for a single piece. Porcelain chips or cracks mid-cut and that tile is scrap. Fresh cut edges stay sharp; a stack that shifts can catch a glove or shin. Budget extra tile, keep hands behind the fence, and dry-fit before mortar goes down.",
      "display_order": 3
    },
    {
      "id": "lippage-alignment",
      "title": "Neighboring edges that catch light at the doorway",
      "detail": "Lippage is when one tile sits higher than its neighbor. Under hallway light or at an entry, a 1/16 in step shows for years. Holding joint width, beating tile to a plane, and checking with a straightedge while mortar is still workable is slow, repetitive work across the whole field. Leveling clips help on large tile; they still need attention tile by tile. Fixing lippage after cure means cutting tile out and resetting that area.",
      "display_order": 4
    },
    {
      "id": "delayed-hollows",
      "title": "A hollow tile that cracks under a chair months later",
      "detail": "Thin mortar coverage or a void under a corner can pass a walk-through and fail later under a table leg or rolling chair. The floor sounds hollow when tapped, then a corner cracks or a grout line opens. Catching coverage while mortar is wet (lift a tile, read the contact pattern) prevents most of it. Missed movement joints or a soft subfloor show up the same way: not on install day, but after seasons of house movement. Repair means replacing tile and matching dye lots that may no longer exist.",
      "display_order": 5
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
    RAISE EXCEPTION 'Tile Flooring Installation project not found for match challenges rewrite.';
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
    RAISE EXCEPTION 'Match challenges rewrite missed project %.', v_project_id;
  END IF;

  RAISE NOTICE 'Tile Flooring experiential match challenges updated for %.', v_project_id;
END
$migration$;
