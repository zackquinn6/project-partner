-- Tile Flooring Installation: fill blank Step 4 register fields (safety / schedule / budget).
-- Quality failure modes stay in PFMEA. Does not invent Key Characteristic classifications.
--
-- Gaps filled (from live dump / prior seeds):
-- - impact mirrored from severity (legacy twin; UI triage uses severity)
-- - schedule/budget impact ranges on early safety rows that were left null on purpose
--   in 20260917110800 (later reliability rows already quantified; Step 4 copy rules
--   require $ / day ranges when known)
-- - budget ranges on cure / room-out-of-service schedule rows
-- - mitigation_cost where null (cost to mitigate, not consequence $)
--
-- Research anchors (DIY tile / OSHA silica wet-cut guidance; typical US urgent-care vs ER
-- cash ranges; common PPE and household soft costs for a bathroom/hallway job):
-- - Respirable silica: wet cut + P100 when dry; stoppage + PPE/cleanup often $50-$400
-- - Wet-saw fingertip injuries are documented; ER-class care commonly $1,500-$3,000
-- - Urgent care for burns/sprains often ~$120-$260 self-pay before extras
-- - Extra tile / dye-lot / leveler / rental overages already authored on peer rows

DO $migration$
DECLARE
  v_project_id uuid;
  v_updated integer := 0;
  v_n integer;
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
    RAISE EXCEPTION 'Tile Flooring Installation root project not found for risk blank fill.';
  END IF;

  -- Legacy impact column: keep in sync with severity when blank.
  UPDATE public.project_risks r
  SET
    impact = lower(btrim(r.severity)),
    updated_at = now()
  WHERE r.project_id = v_project_id
    AND r.risk_dimension IN ('safety', 'schedule', 'budget')
    AND (r.impact IS NULL OR btrim(r.impact) = '')
    AND r.severity IS NOT NULL
    AND lower(btrim(r.severity)) IN ('low', 'medium', 'high');

  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_updated := v_updated + v_n;

  -- Per-row quantified blanks. Only fill null numeric fields; never overwrite authored values.
  UPDATE public.project_risks r
  SET
    schedule_impact_low_days = coalesce(r.schedule_impact_low_days, v.sched_lo),
    schedule_impact_high_days = coalesce(r.schedule_impact_high_days, v.sched_hi),
    budget_impact_low = coalesce(r.budget_impact_low, v.bud_lo),
    budget_impact_high = coalesce(r.budget_impact_high, v.bud_hi),
    mitigation_cost = coalesce(r.mitigation_cost, v.mit_cost),
    benefit = CASE
      WHEN v.benefit_append IS NULL THEN r.benefit
      WHEN r.benefit IS NULL OR btrim(r.benefit) = '' THEN v.benefit_append
      WHEN position(v.benefit_append in r.benefit) > 0 THEN r.benefit
      ELSE r.benefit || ' ' || v.benefit_append
    END,
    updated_at = now()
  FROM (VALUES
    -- Early safety rows (ids from 20260917110800): align with reliability quantification.
    -- Early silica duplicate (a4b400000006) is removed in the dedupe migration.
    (
      '373adcbf-0a8c-42e9-9bcb-a4b400000007'::uuid,
      1::numeric, 14::numeric, 500::numeric, 3000::numeric, 0::numeric,
      'A blade injury commonly stops the job 1-14 days and lands in the $500-$3,000 urgent-care to ER range before any follow-up.'::text
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a4b400000008'::uuid,
      0, 7, 50, 400, 15,
      'A cement burn can idle work 0-7 days and cost about $50-$400 in clinic care and lost gloves/pads.'
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a4b400000009'::uuid,
      1, 14, 75, 800, 40,
      'A strained back or knee often adds 1-14 calendar days and about $75-$800 in pads, braces, or follow-up care.'
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a4b400000010'::uuid,
      0, 7, 100, 2000, 25,
      'A slip with tile in hand can add 0-7 days and about $100-$2,000 when broken stock and medical care stack.'
    ),
    -- Budget / schedule rows missing mitigation_cost or one impact range.
    (
      '373adcbf-0a8c-42e9-9bcb-a4b400000011'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a4b400000012'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a4b400000013'::uuid,
      NULL, NULL, 0, 250, 0,
      'Unplanned cure days also burn soft cash: figure $0-$250 for extra meals, lodging, or an added rental day while the floor sits.'
    ),
    -- Room-out-of-service (a4b400000014) is removed in the dedupe migration (multi-risk outcome).
    (
      '373adcbf-0a8c-42e9-9bcb-a4b400000015'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    (
      '17d12004-0a1c-4f81-a85b-83b370ab5718'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    -- Reliability register rows: mitigation_cost only (impacts already seeded).
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010a1'::uuid,
      NULL, NULL, NULL, NULL, 45,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010a2'::uuid,
      NULL, NULL, NULL, NULL, 40,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010a3'::uuid,
      NULL, NULL, NULL, NULL, 35,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010b1'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010b2'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010b3'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010b4'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010c1'::uuid,
      NULL, NULL, NULL, NULL, 40,
      NULL
    ),
    -- a5c2000010c2 / a5c2000010c3 removed in the dedupe migration.
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010e1'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010d1'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010d2'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    ),
    (
      '373adcbf-0a8c-42e9-9bcb-a5c2000010d3'::uuid,
      NULL, NULL, NULL, NULL, 0,
      NULL
    )
  ) AS v(
    id, sched_lo, sched_hi, bud_lo, bud_hi, mit_cost, benefit_append
  )
  WHERE r.project_id = v_project_id
    AND r.id = v.id
    AND (
      (v.sched_lo IS NOT NULL AND r.schedule_impact_low_days IS NULL)
      OR (v.sched_hi IS NOT NULL AND r.schedule_impact_high_days IS NULL)
      OR (v.bud_lo IS NOT NULL AND r.budget_impact_low IS NULL)
      OR (v.bud_hi IS NOT NULL AND r.budget_impact_high IS NULL)
      OR (v.mit_cost IS NOT NULL AND r.mitigation_cost IS NULL)
      OR (
        v.benefit_append IS NOT NULL
        AND (
          r.benefit IS NULL
          OR btrim(r.benefit) = ''
          OR position(v.benefit_append in r.benefit) = 0
        )
      )
    );

  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_updated := v_updated + v_n;

  -- Verify the blank classes this migration owns are gone on surviving rows.
  IF EXISTS (
    SELECT 1
    FROM public.project_risks r
    WHERE r.project_id = v_project_id
      AND r.id IN (
        '373adcbf-0a8c-42e9-9bcb-a4b400000007'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a4b400000008'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a4b400000009'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a4b400000010'::uuid
      )
      AND (
        r.schedule_impact_low_days IS NULL
        OR r.schedule_impact_high_days IS NULL
        OR r.budget_impact_low IS NULL
        OR r.budget_impact_high IS NULL
      )
  ) THEN
    RAISE EXCEPTION 'Tile safety risks 7-10 still missing schedule or budget impact ranges.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.project_risks r
    WHERE r.project_id = v_project_id
      AND r.id = '373adcbf-0a8c-42e9-9bcb-a4b400000013'::uuid
      AND (r.budget_impact_low IS NULL OR r.budget_impact_high IS NULL)
  ) THEN
    RAISE EXCEPTION 'Tile cure-window schedule risk still missing budget impact ranges.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.project_risks r
    WHERE r.project_id = v_project_id
      AND r.risk_dimension IN ('safety', 'schedule', 'budget')
      AND (r.impact IS NULL OR btrim(r.impact) = '')
      AND r.severity IS NOT NULL
      AND lower(btrim(r.severity)) IN ('low', 'medium', 'high')
  ) THEN
    RAISE EXCEPTION 'Tile register still has blank impact where severity is set.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.project_risks r
    WHERE r.project_id = v_project_id
      AND r.id IN (
        '373adcbf-0a8c-42e9-9bcb-a4b400000008'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a4b400000009'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a4b400000010'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a4b400000011'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a4b400000012'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a4b400000013'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a4b400000015'::uuid,
        '17d12004-0a1c-4f81-a85b-83b370ab5718'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010a1'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010a2'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010a3'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010b1'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010b2'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010b3'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010b4'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010c1'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010e1'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010d1'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010d2'::uuid,
        '373adcbf-0a8c-42e9-9bcb-a5c2000010d3'::uuid
      )
      AND r.mitigation_cost IS NULL
  ) THEN
    RAISE EXCEPTION 'Tile register still has null mitigation_cost on rows this migration owns.';
  END IF;

  RAISE NOTICE 'Tile Flooring risk register blanks filled (statement touches ≈ %).', v_updated;
END
$migration$;
