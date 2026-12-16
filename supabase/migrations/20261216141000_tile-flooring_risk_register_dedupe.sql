-- Tile Flooring Installation: dedupe overlapping Step 4 register risks.
-- Keep the more specific / rule-linked row; fold unique mitigation into the survivor; delete the duplicate.
-- Quality stays in PFMEA. ASCII only.

DO $migration$
DECLARE
  v_project_id uuid;
  v_n integer;
  v_keep_silica uuid := '373adcbf-0a8c-42e9-9bcb-a5c2000010a1'::uuid;
  v_drop_silica uuid := '373adcbf-0a8c-42e9-9bcb-a4b400000006'::uuid;
  v_keep_grout uuid := '373adcbf-0a8c-42e9-9bcb-a5c2000010b1'::uuid;
  v_drop_grout uuid := '373adcbf-0a8c-42e9-9bcb-a4b400000004'::uuid;
  v_drop_waste_combo uuid := '373adcbf-0a8c-42e9-9bcb-a5c2000010c3'::uuid;
  v_keep_leveler uuid := '373adcbf-0a8c-42e9-9bcb-a5c2000010d1'::uuid;
  v_drop_leveler uuid := '373adcbf-0a8c-42e9-9bcb-a5c2000010c2'::uuid;
  v_keep_cure uuid := '373adcbf-0a8c-42e9-9bcb-a4b400000013'::uuid;
  v_drop_oos uuid := '373adcbf-0a8c-42e9-9bcb-a4b400000014'::uuid;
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
    RAISE EXCEPTION 'Tile Flooring Installation root project not found for risk dedupe.';
  END IF;

  -- -------------------------------------------------------------------------
  -- Silica: keep reliability row; fold cement-board cause from the early duplicate.
  -- -------------------------------------------------------------------------
  IF EXISTS (
    SELECT 1 FROM public.project_risks r
    WHERE r.project_id = v_project_id AND r.id = v_keep_silica
  ) THEN
    UPDATE public.project_risks r
    SET
      risk_title = 'Dry cutting tile or cement board releasing silica dust',
      risk_description =
        'Dry cutting ceramic, porcelain, stone, or cement panel releases respirable crystalline silica. Wet the cut, score-and-snap cement board when possible, or capture dust before the blade spins dry.',
      mitigation_strategy =
        'Cut wet wherever the cut allows it, score and snap cement panel rather than grinding it, and keep a fitted P100 respirator ready when any dry cut cannot be avoided.',
      mitigation_actions = jsonb_build_array(
        jsonb_build_object(
          'action', 'Confirm the wet saw tank is filled and the blade is wet before the first cut of the day',
          'benefit', 'Stops the primary silica release path at the blade',
          'completed', false
        ),
        jsonb_build_object(
          'action', 'Score and snap cement board rather than cutting it with a blade',
          'benefit', 'Produces almost no airborne dust on panel work',
          'completed', false
        ),
        jsonb_build_object(
          'action', 'If a dry cut is unavoidable, fit a P100 respirator and local exhaust before the cut starts',
          'benefit', 'Limits inhalation when wet cutting is not possible',
          'completed', false
        )
      ),
      recommendation =
        'Do not dry-cut tile or cement board. Wet the blade, score-and-snap panels, or stop until water and PPE are ready.',
      updated_at = now()
    WHERE r.project_id = v_project_id
      AND r.id = v_keep_silica;
  END IF;

  -- -------------------------------------------------------------------------
  -- Grout-before-cure: keep the reliability row (richer actions / budget range).
  -- -------------------------------------------------------------------------
  -- no merge needed; survivor already owns the better copy

  -- -------------------------------------------------------------------------
  -- Flatness / self-leveler: keep the branch-gate row; retarget rules off the late-add duplicate.
  -- -------------------------------------------------------------------------
  UPDATE public.project_risk_rules rul
  SET
    target_id = v_keep_leveler::text,
    rationale = replace(
      replace(rul.rationale, 'add self-leveler after a flatness fail', 'need the Self-Leveler Application branch after a flatness fail'),
      'unplanned self-leveler buy',
      'unplanned Self-Leveler Application branch'
    ),
    updated_at = now()
  WHERE rul.project_id = v_project_id
    AND rul.target_kind = 'template_risk'
    AND rul.target_id = v_drop_leveler::text;

  IF EXISTS (
    SELECT 1 FROM public.project_risks r
    WHERE r.project_id = v_project_id AND r.id = v_keep_leveler
  ) AND EXISTS (
    SELECT 1 FROM public.project_risks r
    WHERE r.project_id = v_project_id AND r.id = v_drop_leveler
  ) THEN
    UPDATE public.project_risks keep
    SET
      budget_impact_low = least(
        coalesce(keep.budget_impact_low, drop_row.budget_impact_low),
        coalesce(drop_row.budget_impact_low, keep.budget_impact_low)
      ),
      budget_impact_high = greatest(
        coalesce(keep.budget_impact_high, drop_row.budget_impact_high),
        coalesce(drop_row.budget_impact_high, keep.budget_impact_high)
      ),
      schedule_impact_low_days = least(
        coalesce(keep.schedule_impact_low_days, drop_row.schedule_impact_low_days),
        coalesce(drop_row.schedule_impact_low_days, keep.schedule_impact_low_days)
      ),
      schedule_impact_high_days = greatest(
        coalesce(keep.schedule_impact_high_days, drop_row.schedule_impact_high_days),
        coalesce(drop_row.schedule_impact_high_days, keep.schedule_impact_high_days)
      ),
      updated_at = now()
    FROM public.project_risks drop_row
    WHERE keep.project_id = v_project_id
      AND keep.id = v_keep_leveler
      AND drop_row.project_id = v_project_id
      AND drop_row.id = v_drop_leveler;
  END IF;

  -- -------------------------------------------------------------------------
  -- Room-out-of-service is a multi-risk outcome; fold soft-cost note into cure windows.
  -- -------------------------------------------------------------------------
  IF EXISTS (
    SELECT 1 FROM public.project_risks r
    WHERE r.project_id = v_project_id AND r.id = v_keep_cure
  ) THEN
    UPDATE public.project_risks r
    SET
      benefit = CASE
        WHEN r.benefit IS NULL OR btrim(r.benefit) = '' THEN
          'Unplanned cure days push a room offline and burn soft cash: figure $0-$250 for extra meals, lodging, or an added rental day while the floor sits.'
        WHEN position('soft cash' in lower(r.benefit)) > 0 THEN r.benefit
        ELSE r.benefit || ' Unplanned cure days also push the room offline and burn soft cash ($0-$250 for meals, lodging, or an added rental day).'
      END,
      budget_impact_low = coalesce(r.budget_impact_low, 0),
      budget_impact_high = coalesce(r.budget_impact_high, 250),
      updated_at = now()
    WHERE r.project_id = v_project_id
      AND r.id = v_keep_cure;
  END IF;

  -- -------------------------------------------------------------------------
  -- Delete duplicates (template rows only). Run copies stay on project_run_risks.
  -- -------------------------------------------------------------------------
  DELETE FROM public.project_risks r
  WHERE r.project_id = v_project_id
    AND r.id IN (
      v_drop_silica,
      v_drop_grout,
      v_drop_waste_combo,
      v_drop_leveler,
      v_drop_oos
    );

  GET DIAGNOSTICS v_n = ROW_COUNT;

  -- Survivors must remain.
  IF NOT EXISTS (
    SELECT 1 FROM public.project_risks r
    WHERE r.project_id = v_project_id AND r.id = v_keep_silica
  ) THEN
    RAISE EXCEPTION 'Expected surviving silica risk % missing after dedupe.', v_keep_silica;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.project_risks r
    WHERE r.project_id = v_project_id AND r.id = v_keep_grout
  ) THEN
    RAISE EXCEPTION 'Expected surviving grout-before-cure risk % missing after dedupe.', v_keep_grout;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.project_risks r
    WHERE r.project_id = v_project_id AND r.id = v_keep_leveler
  ) THEN
    RAISE EXCEPTION 'Expected surviving flatness/leveler risk % missing after dedupe.', v_keep_leveler;
  END IF;
  SELECT count(*)::integer INTO v_n
  FROM public.project_risks r
  WHERE r.project_id = v_project_id
    AND r.id IN (
      '373adcbf-0a8c-42e9-9bcb-a4b400000011'::uuid,
      '373adcbf-0a8c-42e9-9bcb-a4b400000012'::uuid
    );
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'Expected separate waste and dye-lot risks to remain after dropping the combo row (found %).', v_n;
  END IF;

  -- No rules may still point at deleted template risks.
  IF EXISTS (
    SELECT 1
    FROM public.project_risk_rules rul
    WHERE rul.project_id = v_project_id
      AND rul.target_kind = 'template_risk'
      AND rul.target_id IN (
        v_drop_silica::text,
        v_drop_grout::text,
        v_drop_waste_combo::text,
        v_drop_leveler::text,
        v_drop_oos::text
      )
  ) THEN
    RAISE EXCEPTION 'project_risk_rules still target a deleted Tile register risk.';
  END IF;

  RAISE NOTICE 'Tile Flooring risk register dedupe removed % duplicate row(s).', v_n;
END
$migration$;
