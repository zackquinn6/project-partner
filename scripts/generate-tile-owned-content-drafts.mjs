/**
 * Generate Tile Flooring Installation owned-content draft migrations from live dumps,
 * then (optionally) concatenate into a ship bundle.
 *
 * Usage:
 *   node scripts/generate-tile-owned-content-drafts.mjs
 *   node scripts/generate-tile-owned-content-drafts.mjs --bundle
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DUMP_DIR = path.join(
  process.env.USERPROFILE || '',
  '.cursor/projects/c-Users-zackq-cursor-project-partner/agent-tools'
);
const OUT_DIR = path.join(ROOT, 'supabase/migrations');
const PROJECT_ID = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0';
const TS = '202612071800';

const doBundle = process.argv.includes('--bundle');

function readDump(name) {
  const raw = fs.readFileSync(path.join(DUMP_DIR, name), 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  const row = parsed.rows?.[0];
  if (!row) throw new Error(`No rows in ${name}`);
  return row.data;
}

function sqlStr(value) {
  if (value === null || value === undefined) return 'NULL';
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlJson(value) {
  if (value === null || value === undefined) return 'NULL';
  return `${sqlStr(JSON.stringify(value))}::jsonb`;
}

function sqlNum(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return 'NULL';
  return String(Number(value));
}

function sqlBool(value) {
  if (value === null || value === undefined) return 'NULL';
  return value ? 'true' : 'false';
}

function projectResolveBlock() {
  return `
  SELECT id INTO v_project_id
  FROM public.projects
  WHERE id = '${PROJECT_ID}'::uuid
     OR public_key = 'tile-flooring'
  ORDER BY CASE WHEN id = '${PROJECT_ID}'::uuid THEN 0 ELSE 1 END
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
    RAISE EXCEPTION 'Tile Flooring Installation root project not found.';
  END IF;
`.trim();
}

function ownedPhaseCte(alias = 'pp') {
  return `${alias}.project_id = v_project_id
    AND coalesce(${alias}.is_standard, false) IS NOT TRUE
    AND coalesce(${alias}.is_linked, false) IS NOT TRUE
    AND ${alias}.source_phase_id IS NULL
    AND ${alias}.source_project_id IS NULL`;
}

function writeDraft(suffix, body) {
  const file = path.join(OUT_DIR, `${TS}${suffix}.sql`);
  fs.writeFileSync(file, body.replace(/\r\n/g, '\n'), 'utf8');
  console.log('wrote', path.relative(ROOT, file), `(${fs.statSync(file).size} bytes)`);
  return file;
}

const steps = readDump('tile_dump_steps.json');
const instructions = readDump('tile_dump_instructions.json');
const risks = readDump('tile_dump_risks.json');
const quality = readDump('tile_dump_quality.json');
const ops = readDump('tile_dump_ops.json');
const catalog = readDump('tile_dump_catalog.json');
const pfmeaReq = readDump('tile_dump_pfmea_req.json');
const pfmeaFm = readDump('tile_dump_pfmea_fm.json');
const pfmeaEffects = readDump('tile_dump_pfmea_effects.json');
const pfmeaCauses = readDump('tile_dump_pfmea_causes.json');
const pfmeaControls = readDump('tile_dump_pfmea_controls.json');
const pfmeaActions = readDump('tile_dump_pfmea_actions.json');

const isBacker = (s) => String(s.operation_name || '').toLowerCase().includes('cement backer');
const gate = (s) => String(s.min_quality_goal || '').toLowerCase();

function pathAgg(filter) {
  let scaled = { l: 0, m: 0, h: 0 };
  let cure = { l: 0, m: 0, h: 0 };
  for (const s of steps.filter(filter)) {
    const st = s.step_type;
    const w = Number(s.number_of_workers || 0);
    const l = Number(s.time_estimate_low);
    const m = Number(s.time_estimate_med);
    const h = Number(s.time_estimate_high);
    if (st === 'scaled' || st === 'quality_control_scaled') {
      scaled.l += l;
      scaled.m += m;
      scaled.h += h;
    } else if ((st === 'prime' || st === 'quality_control_non_scaled') && w === 0) {
      cure.l += l;
      cure.m += m;
      cure.h += h;
    }
  }
  return { scaled, cure };
}

// Calibrate membrane Good-path med labor at 50 sq ft into the 14-18h research band.
const goodBefore = pathAgg((s) => !isBacker(s) && !['great', 'professional'].includes(gate(s)));
const targetLabor50 = 15.0;
const scaleFactor =
  goodBefore.scaled.m > 0 ? targetLabor50 / (goodBefore.scaled.m * 50) : 1;
const calibrated = steps.map((s) => {
  const next = { ...s };
  if (s.step_type === 'scaled' || s.step_type === 'quality_control_scaled') {
    // Round to 4 decimals to keep SQL tidy while preserving relative weights.
    next.time_estimate_low = Number((Number(s.time_estimate_low) * scaleFactor).toFixed(4));
    next.time_estimate_med = Number((Number(s.time_estimate_med) * scaleFactor).toFixed(4));
    next.time_estimate_high = Number((Number(s.time_estimate_high) * scaleFactor).toFixed(4));
  }
  return next;
});

const goodAfter = (() => {
  let scaled = { l: 0, m: 0, h: 0 };
  for (const s of calibrated.filter((x) => !isBacker(x) && !['great', 'professional'].includes(gate(x)))) {
    if (s.step_type === 'scaled' || s.step_type === 'quality_control_scaled') {
      scaled.l += Number(s.time_estimate_low);
      scaled.m += Number(s.time_estimate_med);
      scaled.h += Number(s.time_estimate_high);
    }
  }
  return scaled;
})();

const typicalSize = 50;
const estimatedTimePerUnit = `${goodAfter.m.toFixed(2)} hours`;
const estimatedTotal = `${(goodAfter.m * typicalSize).toFixed(0)} hours active labor (about 3 calendar days with cure waits)`;

console.log('Duration calibration:', {
  scaleFactor: Number(scaleFactor.toFixed(4)),
  goodScaledMedBefore: Number(goodBefore.scaled.m.toFixed(4)),
  goodLabor50Before: Number((goodBefore.scaled.m * 50).toFixed(2)),
  goodScaledMedAfter: Number(goodAfter.m.toFixed(4)),
  goodLabor50After: Number((goodAfter.m * 50).toFixed(2)),
  typicalSize,
  estimatedTimePerUnit,
  estimatedTotal,
});

// ---------------------------------------------------------------------------
// Step 1 structure
// ---------------------------------------------------------------------------
{
  const opValues = ops
    .map(
      (o) =>
        `    (${sqlStr(o.phase_name)}, ${sqlStr(o.operation_name)}, ${sqlStr(o.operation_description)}, ${sqlNum(o.display_order)}, ${sqlStr(o.op_flow || o.flow_type)}, ${o.estimated_time == null ? 'NULL' : sqlStr(o.estimated_time)}, ${sqlStr(o.op_id)}::uuid)`
    )
    .join(',\n');

  const stepValues = calibrated
    .map(
      (s) =>
        `    (${sqlStr(s.step_id)}::uuid, ${sqlStr(s.operation_name)}, ${sqlStr(s.step_title)}, ${sqlStr(s.description)}, ${sqlNum(s.display_order)}, ${sqlStr(s.flow_type)}, ${sqlStr(s.step_type)}, ${sqlNum(s.number_of_workers)}, ${sqlStr(s.skill_level)}, ${s.min_quality_goal == null ? 'NULL' : sqlStr(s.min_quality_goal)}, ${sqlBool(s.allow_content_edit)})`
    )
    .join(',\n');

  const body = `-- Step 1 (structure): Tile Flooring Installation owned phases only.
-- Idempotent rematerialization of live owned ops/steps. Does not add/rename/delete phases.

DO $migration$
DECLARE
  v_project_id uuid;
  v_phase_id uuid;
  v_op_id uuid;
  v_count integer;
  r record;
BEGIN
  ${projectResolveBlock()}

  SELECT count(*)::integer INTO v_count
  FROM public.project_phases pp
  WHERE ${ownedPhaseCte('pp')};

  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Tile Flooring Installation: expected 3 owned phases, found %.', v_count;
  END IF;

  -- Ensure Assess substrate / underlayment alternate ops exist with stable ids where known.
  FOR r IN
    SELECT * FROM (VALUES
${opValues}
    ) AS v(phase_name, operation_name, operation_description, display_order, flow_type, estimated_time, op_id)
  LOOP
    SELECT pp.id INTO v_phase_id
    FROM public.project_phases pp
    WHERE ${ownedPhaseCte('pp')}
      AND lower(btrim(pp.name)) = lower(btrim(r.phase_name));

    IF v_phase_id IS NULL THEN
      RAISE EXCEPTION 'Owned phase % missing.', r.phase_name;
    END IF;

    INSERT INTO public.phase_operations (
      id, phase_id, operation_name, operation_description, display_order, flow_type, estimated_time
    ) VALUES (
      r.op_id, v_phase_id, r.operation_name, r.operation_description, r.display_order, r.flow_type, r.estimated_time
    )
    ON CONFLICT (id) DO UPDATE SET
      phase_id = EXCLUDED.phase_id,
      operation_name = EXCLUDED.operation_name,
      operation_description = EXCLUDED.operation_description,
      display_order = EXCLUDED.display_order,
      flow_type = EXCLUDED.flow_type,
      estimated_time = EXCLUDED.estimated_time,
      updated_at = now();
  END LOOP;

  FOR r IN
    SELECT * FROM (VALUES
${stepValues}
    ) AS v(step_id, operation_name, step_title, description, display_order, flow_type, step_type, number_of_workers, skill_level, min_quality_goal, allow_content_edit)
  LOOP
    SELECT po.id INTO v_op_id
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE ${ownedPhaseCte('pp')}
      AND lower(btrim(po.operation_name)) = lower(btrim(r.operation_name))
    LIMIT 1;

    IF v_op_id IS NULL THEN
      RAISE EXCEPTION 'Owned operation % missing for step %.', r.operation_name, r.step_title;
    END IF;

    INSERT INTO public.operation_steps (
      id, operation_id, step_title, description, display_order,
      flow_type, step_type, number_of_workers, skill_level, min_quality_goal, allow_content_edit
    ) VALUES (
      r.step_id, v_op_id, r.step_title, r.description, r.display_order,
      r.flow_type, r.step_type, r.number_of_workers, r.skill_level, r.min_quality_goal, r.allow_content_edit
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
      min_quality_goal = EXCLUDED.min_quality_goal,
      allow_content_edit = EXCLUDED.allow_content_edit,
      updated_at = now();
  END LOOP;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.projects
  SET phases = public.rebuild_phases_json_from_project_phases_internal(v_project_id),
      updated_at = now()
  WHERE id = v_project_id;

  RAISE NOTICE 'Tile Flooring step 1 structure upserted for project % (% owned steps).', v_project_id, ${calibrated.length};
END
$migration$;
`;
  writeDraft('00_tile-flooring_step1_structure', body);
}

// ---------------------------------------------------------------------------
// Step 2 instructions
// ---------------------------------------------------------------------------
{
  const values = instructions
    .map(
      (i) =>
        `    (${sqlStr(i.step_id)}::uuid, ${sqlStr(i.instruction_level)}, ${sqlJson(i.content)})`
    )
    .join(',\n');

  const body = `-- Step 2 (instructions): Tile Flooring Installation owned steps.

DO $migration$
DECLARE
  v_project_id uuid;
  v_count integer;
  r record;
BEGIN
  ${projectResolveBlock()}

  FOR r IN
    SELECT * FROM (VALUES
${values}
    ) AS v(step_id, instruction_level, content)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM public.operation_steps os
      JOIN public.phase_operations po ON po.id = os.operation_id
      JOIN public.project_phases pp ON pp.id = po.phase_id
      WHERE os.id = r.step_id AND ${ownedPhaseCte('pp')}
    ) THEN
      RAISE EXCEPTION 'Instruction target step % is not an owned tile step.', r.step_id;
    END IF;

    INSERT INTO public.step_instructions (step_id, instruction_level, content)
    VALUES (r.step_id, r.instruction_level, r.content)
    ON CONFLICT (step_id, instruction_level) DO UPDATE SET
      content = EXCLUDED.content,
      updated_at = now();
  END LOOP;

  SELECT count(*)::integer INTO v_count
  FROM public.step_instructions si
  JOIN public.operation_steps os ON os.id = si.step_id
  JOIN public.phase_operations po ON po.id = os.operation_id
  JOIN public.project_phases pp ON pp.id = po.phase_id
  WHERE ${ownedPhaseCte('pp')}
    AND si.instruction_level IN ('beginner', 'intermediate', 'advanced');

  IF v_count < ${calibrated.length * 3} THEN
    RAISE EXCEPTION 'Expected at least % owned instruction rows, found %.', ${calibrated.length * 3}, v_count;
  END IF;

  RAISE NOTICE 'Tile Flooring step 2 instructions upserted (% rows).', v_count;
END
$migration$;
`;
  writeDraft('01_tile-flooring_step2_instructions', body);
}

// ---------------------------------------------------------------------------
// Step 3 outputs
// ---------------------------------------------------------------------------
{
  const values = calibrated
    .map((s) => `    (${sqlStr(s.step_id)}::uuid, ${sqlJson(s.outputs)})`)
    .join(',\n');

  const body = `-- Step 3 (outputs): Tile Flooring Installation owned steps.

DO $migration$
DECLARE
  v_project_id uuid;
  v_updated integer := 0;
  r record;
BEGIN
  ${projectResolveBlock()}

  FOR r IN
    SELECT * FROM (VALUES
${values}
    ) AS v(step_id, outputs)
  LOOP
    UPDATE public.operation_steps os
    SET outputs = r.outputs, updated_at = now()
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE os.id = r.step_id
      AND os.operation_id = po.id
      AND ${ownedPhaseCte('pp')};

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Output update missed owned step %.', r.step_id;
    END IF;
    v_updated := v_updated + 1;
  END LOOP;

  IF v_updated <> ${calibrated.length} THEN
    RAISE EXCEPTION 'Expected ${calibrated.length} output updates, got %.', v_updated;
  END IF;

  RAISE NOTICE 'Tile Flooring step 3 outputs upserted for % steps.', v_updated;
END
$migration$;
`;
  writeDraft('02_tile-flooring_step3_outputs', body);
}

// ---------------------------------------------------------------------------
// Step 5 tools
// ---------------------------------------------------------------------------
{
  const values = calibrated
    .map((s) => `    (${sqlStr(s.step_id)}::uuid, ${sqlJson(s.tools)})`)
    .join(',\n');

  const body = `-- Step 5 (tools): Tile Flooring Installation owned steps.
-- Tools arrays are library-backed from the live template; bootstrap is not re-run here.

DO $migration$
DECLARE
  v_project_id uuid;
  v_updated integer := 0;
  r record;
BEGIN
  ${projectResolveBlock()}

  FOR r IN
    SELECT * FROM (VALUES
${values}
    ) AS v(step_id, tools)
  LOOP
    UPDATE public.operation_steps os
    SET tools = r.tools, updated_at = now()
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE os.id = r.step_id
      AND os.operation_id = po.id
      AND ${ownedPhaseCte('pp')};

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Tools update missed owned step %.', r.step_id;
    END IF;
    v_updated := v_updated + 1;
  END LOOP;

  IF v_updated <> ${calibrated.length} THEN
    RAISE EXCEPTION 'Expected ${calibrated.length} tools updates, got %.', v_updated;
  END IF;

  RAISE NOTICE 'Tile Flooring step 5 tools upserted for % steps.', v_updated;
END
$migration$;
`;
  writeDraft('03_tile-flooring_step5_tools', body);
}

// ---------------------------------------------------------------------------
// Step 6 materials
// ---------------------------------------------------------------------------
{
  const values = calibrated
    .map((s) => `    (${sqlStr(s.step_id)}::uuid, ${sqlJson(s.materials)})`)
    .join(',\n');

  const body = `-- Step 6 (materials): Tile Flooring Installation owned steps.

DO $migration$
DECLARE
  v_project_id uuid;
  v_updated integer := 0;
  r record;
BEGIN
  ${projectResolveBlock()}

  FOR r IN
    SELECT * FROM (VALUES
${values}
    ) AS v(step_id, materials)
  LOOP
    UPDATE public.operation_steps os
    SET materials = r.materials, updated_at = now()
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE os.id = r.step_id
      AND os.operation_id = po.id
      AND ${ownedPhaseCte('pp')};

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Materials update missed owned step %.', r.step_id;
    END IF;
    v_updated := v_updated + 1;
  END LOOP;

  IF v_updated <> ${calibrated.length} THEN
    RAISE EXCEPTION 'Expected ${calibrated.length} materials updates, got %.', v_updated;
  END IF;

  RAISE NOTICE 'Tile Flooring step 6 materials upserted for % steps.', v_updated;
END
$migration$;
`;
  writeDraft('04_tile-flooring_step6_materials', body);
}

// ---------------------------------------------------------------------------
// Step 7 process variables
// ---------------------------------------------------------------------------
{
  const values = calibrated
    .map((s) => `    (${sqlStr(s.step_id)}::uuid, ${sqlJson(s.process_variables)})`)
    .join(',\n');

  const body = `-- Step 7 (process variables): Tile Flooring Installation owned steps.

DO $migration$
DECLARE
  v_project_id uuid;
  v_updated integer := 0;
  r record;
BEGIN
  ${projectResolveBlock()}

  FOR r IN
    SELECT * FROM (VALUES
${values}
    ) AS v(step_id, process_variables)
  LOOP
    UPDATE public.operation_steps os
    SET process_variables = r.process_variables, updated_at = now()
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE os.id = r.step_id
      AND os.operation_id = po.id
      AND ${ownedPhaseCte('pp')};

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Process variable update missed owned step %.', r.step_id;
    END IF;
    v_updated := v_updated + 1;
  END LOOP;

  IF v_updated <> ${calibrated.length} THEN
    RAISE EXCEPTION 'Expected ${calibrated.length} process variable updates, got %.', v_updated;
  END IF;

  RAISE NOTICE 'Tile Flooring step 7 process variables upserted for % steps.', v_updated;
END
$migration$;
`;
  writeDraft('05_tile-flooring_step7_process_variables', body);
}

// ---------------------------------------------------------------------------
// Step 8 time estimates + aggregate validation
// ---------------------------------------------------------------------------
{
  const values = calibrated
    .map(
      (s) =>
        `    (${sqlStr(s.step_id)}::uuid, ${sqlNum(s.time_estimate_low)}, ${sqlNum(s.time_estimate_med)}, ${sqlNum(s.time_estimate_high)}, ${sqlStr(s.step_type)}, ${sqlNum(s.number_of_workers)}, ${s.min_quality_goal == null ? 'NULL' : sqlStr(s.min_quality_goal)}, ${sqlStr(s.operation_name)})`
    )
    .join(',\n');

  const body = `-- Step 8 (time estimates): Tile Flooring Installation owned steps.
-- Scaled / quality_control_scaled store hours per sq ft. Prime cure waits store elapsed hours
-- with number_of_workers = 0 (calendar, not active labor).
--
-- Research anchors:
-- - DIY rectangular ~50 sq ft membrane Good path: about 14-18h active labor in a weekend
--   (excludes overnight thinset/grout cures).
-- - Enhancement guide install rates: mortar ~3-12 min/10 sq ft; set ~0.08-0.25 h/sq ft by
--   tile size; wet-saw cuts 2-5 min/tile; beginner often 2-3x pro.
-- Rates below are calibrated so membrane Good-path med labor at 50 sq ft lands near 15h.

DO $migration$
DECLARE
  v_project_id uuid;
  v_updated integer := 0;
  v_scaled_med numeric := 0;
  v_scaled_low numeric := 0;
  v_scaled_high numeric := 0;
  v_cure_med numeric := 0;
  v_labor_50 numeric;
  v_labor_typical numeric;
  v_typical numeric;
  r record;
BEGIN
  ${projectResolveBlock()}

  FOR r IN
    SELECT * FROM (VALUES
${values}
    ) AS v(step_id, low, med, high, step_type, workers, min_quality_goal, operation_name)
  LOOP
    IF r.low IS NULL OR r.med IS NULL OR r.high IS NULL OR r.low > r.med OR r.med > r.high THEN
      RAISE EXCEPTION 'Invalid time ordering on step %.', r.step_id;
    END IF;

    UPDATE public.operation_steps os
    SET
      time_estimate_low = r.low,
      time_estimate_med = r.med,
      time_estimate_high = r.high,
      updated_at = now()
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE os.id = r.step_id
      AND os.operation_id = po.id
      AND ${ownedPhaseCte('pp')};

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Time estimate update missed owned step %.', r.step_id;
    END IF;
    v_updated := v_updated + 1;
  END LOOP;

  IF v_updated <> ${calibrated.length} THEN
    RAISE EXCEPTION 'Expected ${calibrated.length} time updates, got %.', v_updated;
  END IF;

  -- Aggregate: membrane Good path (exclude cement-backer alternate and Great/Professional gates).
  SELECT
    coalesce(sum(CASE WHEN os.step_type IN ('scaled', 'quality_control_scaled') THEN os.time_estimate_low END), 0),
    coalesce(sum(CASE WHEN os.step_type IN ('scaled', 'quality_control_scaled') THEN os.time_estimate_med END), 0),
    coalesce(sum(CASE WHEN os.step_type IN ('scaled', 'quality_control_scaled') THEN os.time_estimate_high END), 0),
    coalesce(sum(CASE WHEN os.step_type IN ('prime', 'quality_control_non_scaled') AND coalesce(os.number_of_workers, 0) = 0 THEN os.time_estimate_med END), 0)
  INTO v_scaled_low, v_scaled_med, v_scaled_high, v_cure_med
  FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  JOIN public.project_phases pp ON pp.id = po.phase_id
  WHERE ${ownedPhaseCte('pp')}
    AND lower(po.operation_name) NOT LIKE '%cement backer%'
    AND coalesce(os.min_quality_goal, '') NOT IN ('great', 'professional');

  v_labor_50 := v_scaled_med * 50;
  IF v_labor_50 < 14 OR v_labor_50 > 18 THEN
    RAISE EXCEPTION
      'Membrane Good-path med labor at 50 sq ft is %h (scaled med % h/sqft); expected 14-18h active labor research band.',
      round(v_labor_50, 2), round(v_scaled_med, 4);
  END IF;

  UPDATE public.projects
  SET
    scaling_unit = 'per square feet',
    typical_project_size = ${typicalSize},
    estimated_time = ${sqlStr(estimatedTimePerUnit)},
    estimated_total_time = ${sqlStr(estimatedTotal)},
    phases = public.rebuild_phases_json_from_project_phases_internal(v_project_id),
    updated_at = now()
  WHERE id = v_project_id
  RETURNING typical_project_size INTO v_typical;

  v_labor_typical := v_scaled_med * v_typical;

  RAISE NOTICE 'Tile Flooring step 8 times applied. scaled_med=% h/sqft; labor50=%h; labor_typical(%)=%h; cure_med=%h calendar.',
    round(v_scaled_med, 4), round(v_labor_50, 2), v_typical, round(v_labor_typical, 2), round(v_cure_med, 1);
END
$migration$;
`;
  writeDraft('06_tile-flooring_step8_time_estimates', body);
}

// ---------------------------------------------------------------------------
// Step 4 project risks
// ---------------------------------------------------------------------------
{
  // Keep a stable subset of columns that exist on project_risks.
  const riskCols = [
    'id',
    'risk_title',
    'risk_description',
    'likelihood',
    'severity',
    'impact',
    'schedule_impact_low_days',
    'schedule_impact_high_days',
    'budget_impact_low',
    'budget_impact_high',
    'mitigation_strategy',
    'mitigation_actions',
    'mitigation_cost',
    'mitigation_effort_level',
    'recommendation',
    'benefit',
    'display_order',
    'risk_dimension',
    'severity_score',
    'occurrence_score',
    'detection_score',
    'occurrence_driver',
    'prevention_strength',
    'operation_step_id',
    'implicated_item_kind',
    'implicated_item_id',
  ];

  const values = risks
    .map((r) => {
      const id = r.id;
      const parts = riskCols.map((c) => {
        if (c === 'id') return `${sqlStr(id)}::uuid`;
        if (c === 'operation_step_id') {
          return r.operation_step_id ? `${sqlStr(r.operation_step_id)}::uuid` : 'NULL';
        }
        if (c === 'mitigation_actions') return sqlJson(r.mitigation_actions);
        if (
          [
            'schedule_impact_low_days',
            'schedule_impact_high_days',
            'budget_impact_low',
            'budget_impact_high',
            'display_order',
            'severity_score',
            'occurrence_score',
            'detection_score',
            'mitigation_cost',
          ].includes(c)
        ) {
          return sqlNum(r[c]);
        }
        return r[c] == null ? 'NULL' : sqlStr(r[c]);
      });
      return `    (${parts.join(', ')})`;
    })
    .join(',\n');

  const body = `-- Step 4 (project risks): Tile Flooring Installation.
-- Safety / schedule / budget register only. Quality stays in PFMEA.

DO $migration$
DECLARE
  v_project_id uuid;
  v_count integer;
  r record;
BEGIN
  ${projectResolveBlock()}

  FOR r IN
    SELECT * FROM (VALUES
${values}
    ) AS v(
      id, risk_title, risk_description, likelihood, severity, impact,
      schedule_impact_low_days, schedule_impact_high_days, budget_impact_low, budget_impact_high,
      mitigation_strategy, mitigation_actions, mitigation_cost, mitigation_effort_level,
      recommendation, benefit, display_order, risk_dimension,
      severity_score, occurrence_score, detection_score, occurrence_driver, prevention_strength,
      operation_step_id, implicated_item_kind, implicated_item_id
    )
  LOOP
    IF r.risk_dimension IS NULL OR r.severity_score IS NULL OR r.occurrence_score IS NULL OR r.detection_score IS NULL THEN
      RAISE EXCEPTION 'Risk % is missing component or scores.', r.risk_title;
    END IF;

    INSERT INTO public.project_risks (
      id, project_id, risk_title, risk_description, likelihood, severity, impact,
      schedule_impact_low_days, schedule_impact_high_days, budget_impact_low, budget_impact_high,
      mitigation_strategy, mitigation_actions, mitigation_cost, mitigation_effort_level,
      recommendation, benefit, display_order, risk_dimension,
      severity_score, occurrence_score, detection_score, occurrence_driver, prevention_strength,
      operation_step_id, implicated_item_kind, implicated_item_id
    ) VALUES (
      r.id, v_project_id, r.risk_title, r.risk_description, r.likelihood, r.severity, r.impact,
      r.schedule_impact_low_days, r.schedule_impact_high_days, r.budget_impact_low, r.budget_impact_high,
      r.mitigation_strategy, r.mitigation_actions, r.mitigation_cost, r.mitigation_effort_level,
      r.recommendation, r.benefit, r.display_order, r.risk_dimension,
      r.severity_score, r.occurrence_score, r.detection_score, r.occurrence_driver, r.prevention_strength,
      r.operation_step_id, r.implicated_item_kind::public.risk_item_kind, r.implicated_item_id
    )
    ON CONFLICT (id) DO UPDATE SET
      project_id = EXCLUDED.project_id,
      risk_title = EXCLUDED.risk_title,
      risk_description = EXCLUDED.risk_description,
      likelihood = EXCLUDED.likelihood,
      severity = EXCLUDED.severity,
      impact = EXCLUDED.impact,
      schedule_impact_low_days = EXCLUDED.schedule_impact_low_days,
      schedule_impact_high_days = EXCLUDED.schedule_impact_high_days,
      budget_impact_low = EXCLUDED.budget_impact_low,
      budget_impact_high = EXCLUDED.budget_impact_high,
      mitigation_strategy = EXCLUDED.mitigation_strategy,
      mitigation_actions = EXCLUDED.mitigation_actions,
      mitigation_cost = EXCLUDED.mitigation_cost,
      mitigation_effort_level = EXCLUDED.mitigation_effort_level,
      recommendation = EXCLUDED.recommendation,
      benefit = EXCLUDED.benefit,
      display_order = EXCLUDED.display_order,
      risk_dimension = EXCLUDED.risk_dimension,
      severity_score = EXCLUDED.severity_score,
      occurrence_score = EXCLUDED.occurrence_score,
      detection_score = EXCLUDED.detection_score,
      occurrence_driver = EXCLUDED.occurrence_driver,
      prevention_strength = EXCLUDED.prevention_strength,
      operation_step_id = EXCLUDED.operation_step_id,
      implicated_item_kind = EXCLUDED.implicated_item_kind,
      implicated_item_id = EXCLUDED.implicated_item_id,
      updated_at = now();
  END LOOP;

  SELECT count(*)::integer INTO v_count
  FROM public.project_risks
  WHERE project_id = v_project_id;

  IF v_count < ${risks.length} THEN
    RAISE EXCEPTION 'Expected at least % project risks, found %.', ${risks.length}, v_count;
  END IF;

  RAISE NOTICE 'Tile Flooring step 4 risks upserted (% rows).', ${risks.length};
END
$migration$;
`;
  writeDraft('07_tile-flooring_step4_project_risks', body);
}

// ---------------------------------------------------------------------------
// Step 9 PFMEA
// ---------------------------------------------------------------------------
{
  const reqValues = pfmeaReq
    .map(
      (r) =>
        `    (${sqlStr(r.id)}::uuid, ${sqlStr(r.operation_step_id)}::uuid, ${r.output_id == null ? 'NULL' : sqlStr(r.output_id)}, ${sqlStr(r.requirement_text)}, ${sqlNum(r.display_order)})`
    )
    .join(',\n');
  const fmValues = pfmeaFm
    .map(
      (r) =>
        `    (${sqlStr(r.id)}::uuid, ${sqlStr(r.operation_step_id)}::uuid, ${sqlStr(r.requirement_id)}::uuid, ${sqlStr(r.failure_mode)}, ${sqlNum(r.severity_score)})`
    )
    .join(',\n');
  const effectValues = pfmeaEffects
    .map(
      (r) =>
        `    (${sqlStr(r.id)}::uuid, ${sqlStr(r.failure_mode_id)}::uuid, ${sqlStr(r.effect_description)}, ${sqlNum(r.severity_score)})`
    )
    .join(',\n');
  const causeValues = pfmeaCauses
    .map(
      (r) =>
        `    (${sqlStr(r.id)}::uuid, ${sqlStr(r.failure_mode_id)}::uuid, ${sqlStr(r.cause_description)}, ${sqlNum(r.occurrence_score)}, ${r.occurrence_driver == null ? 'NULL' : sqlStr(r.occurrence_driver)}, ${r.implicated_item_kind == null ? 'NULL' : sqlStr(r.implicated_item_kind)}, ${r.implicated_item_id == null ? 'NULL' : sqlStr(r.implicated_item_id)})`
    )
    .join(',\n');
  const controlValues = pfmeaControls
    .map(
      (r) =>
        `    (${sqlStr(r.id)}::uuid, ${sqlStr(r.failure_mode_id)}::uuid, ${r.cause_id ? `${sqlStr(r.cause_id)}::uuid` : 'NULL'}, ${sqlStr(r.control_type)}, ${sqlStr(r.control_description)}, ${sqlNum(r.detection_score)}, ${r.control_strength == null ? 'NULL' : sqlStr(r.control_strength)})`
    )
    .join(',\n');
  const actionValues = pfmeaActions
    .map(
      (r) =>
        `    (${sqlStr(r.id)}::uuid, ${sqlStr(r.failure_mode_id)}::uuid, ${sqlStr(r.recommended_action)}, ${r.responsible_person == null ? 'NULL' : sqlStr(r.responsible_person)}, ${r.target_completion_date == null ? 'NULL' : sqlStr(r.target_completion_date)}, ${r.status == null ? 'NULL' : sqlStr(r.status)}, ${r.completion_notes == null ? 'NULL' : sqlStr(r.completion_notes)})`
    )
    .join(',\n');

  const body = `-- Step 9 (PFMEA): Tile Flooring Installation owned steps.

DO $migration$
DECLARE
  v_project_id uuid;
  v_count integer;
  r record;
BEGIN
  ${projectResolveBlock()}

  FOR r IN SELECT * FROM (VALUES
${reqValues}
  ) AS v(id, operation_step_id, output_id, requirement_text, display_order)
  LOOP
    INSERT INTO public.pfmea_requirements (
      id, project_id, operation_step_id, output_id, requirement_text, display_order
    ) VALUES (
      r.id, v_project_id, r.operation_step_id, r.output_id, r.requirement_text, r.display_order
    )
    ON CONFLICT (id) DO UPDATE SET
      project_id = EXCLUDED.project_id,
      operation_step_id = EXCLUDED.operation_step_id,
      output_id = EXCLUDED.output_id,
      requirement_text = EXCLUDED.requirement_text,
      display_order = EXCLUDED.display_order,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
${fmValues}
  ) AS v(id, operation_step_id, requirement_id, failure_mode, severity_score)
  LOOP
    INSERT INTO public.pfmea_failure_modes (
      id, project_id, operation_step_id, requirement_id, failure_mode, severity_score
    ) VALUES (
      r.id, v_project_id, r.operation_step_id, r.requirement_id, r.failure_mode, r.severity_score
    )
    ON CONFLICT (id) DO UPDATE SET
      project_id = EXCLUDED.project_id,
      operation_step_id = EXCLUDED.operation_step_id,
      requirement_id = EXCLUDED.requirement_id,
      failure_mode = EXCLUDED.failure_mode,
      severity_score = EXCLUDED.severity_score,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
${effectValues}
  ) AS v(id, failure_mode_id, effect_description, severity_score)
  LOOP
    INSERT INTO public.pfmea_potential_effects (
      id, failure_mode_id, effect_description, severity_score
    ) VALUES (
      r.id, r.failure_mode_id, r.effect_description, r.severity_score
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      effect_description = EXCLUDED.effect_description,
      severity_score = EXCLUDED.severity_score,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
${causeValues}
  ) AS v(id, failure_mode_id, cause_description, occurrence_score, occurrence_driver, implicated_item_kind, implicated_item_id)
  LOOP
    INSERT INTO public.pfmea_potential_causes (
      id, failure_mode_id, cause_description, occurrence_score, occurrence_driver, implicated_item_kind, implicated_item_id
    ) VALUES (
      r.id, r.failure_mode_id, r.cause_description, r.occurrence_score, r.occurrence_driver,
      r.implicated_item_kind::public.risk_item_kind, r.implicated_item_id
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      cause_description = EXCLUDED.cause_description,
      occurrence_score = EXCLUDED.occurrence_score,
      occurrence_driver = EXCLUDED.occurrence_driver,
      implicated_item_kind = EXCLUDED.implicated_item_kind,
      implicated_item_id = EXCLUDED.implicated_item_id,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
${controlValues}
  ) AS v(id, failure_mode_id, cause_id, control_type, control_description, detection_score, control_strength)
  LOOP
    INSERT INTO public.pfmea_controls (
      id, failure_mode_id, cause_id, control_type, control_description, detection_score, control_strength
    ) VALUES (
      r.id, r.failure_mode_id, r.cause_id, r.control_type, r.control_description, r.detection_score, r.control_strength
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      cause_id = EXCLUDED.cause_id,
      control_type = EXCLUDED.control_type,
      control_description = EXCLUDED.control_description,
      detection_score = EXCLUDED.detection_score,
      control_strength = EXCLUDED.control_strength,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
${actionValues}
  ) AS v(id, failure_mode_id, recommended_action, responsible_person, target_completion_date, status, completion_notes)
  LOOP
    INSERT INTO public.pfmea_action_items (
      id, failure_mode_id, recommended_action, responsible_person, target_completion_date, status, completion_notes
    ) VALUES (
      r.id, r.failure_mode_id, r.recommended_action, r.responsible_person, r.target_completion_date, r.status, r.completion_notes
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      recommended_action = EXCLUDED.recommended_action,
      responsible_person = EXCLUDED.responsible_person,
      target_completion_date = EXCLUDED.target_completion_date,
      status = EXCLUDED.status,
      completion_notes = EXCLUDED.completion_notes,
      updated_at = now();
  END LOOP;

  SELECT count(DISTINCT os.id)::integer INTO v_count
  FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  JOIN public.project_phases pp ON pp.id = po.phase_id
  WHERE ${ownedPhaseCte('pp')}
    AND EXISTS (
      SELECT 1 FROM public.pfmea_requirements req
      WHERE req.operation_step_id = os.id AND req.project_id = v_project_id
    );

  IF v_count < ${calibrated.length} THEN
    RAISE EXCEPTION 'PFMEA requirements missing on % of % owned steps.', ${calibrated.length} - v_count, ${calibrated.length};
  END IF;

  RAISE NOTICE 'Tile Flooring step 9 PFMEA upserted; % owned steps have requirements.', v_count;
END
$migration$;
`;
  writeDraft('08_tile-flooring_step9_pfmea', body);
}

// ---------------------------------------------------------------------------
// Step 11 quality goals
// ---------------------------------------------------------------------------
{
  const values = quality
    .map(
      (q) =>
        `    (${sqlStr(q.id)}::uuid, ${sqlStr(q.quality_level)}, ${q.kickoff_summary == null ? 'NULL' : sqlStr(q.kickoff_summary)}, ${q.outcome_summary == null ? 'NULL' : sqlStr(q.outcome_summary)}, ${q.process_summary == null ? 'NULL' : sqlStr(q.process_summary)}, ${q.vs_lower_summary == null ? 'NULL' : sqlStr(q.vs_lower_summary)}, ${sqlJson(q.example_image_urls)})`
    )
    .join(',\n');

  const body = `-- Step 11 (quality goals): Tile Flooring Installation.

DO $migration$
DECLARE
  v_project_id uuid;
  v_count integer;
  r record;
BEGIN
  ${projectResolveBlock()}

  FOR r IN SELECT * FROM (VALUES
${values}
  ) AS v(id, quality_level, kickoff_summary, outcome_summary, process_summary, vs_lower_summary, example_image_urls)
  LOOP
    INSERT INTO public.project_quality_levels (
      id, project_id, quality_level, kickoff_summary, outcome_summary, process_summary, vs_lower_summary, example_image_urls
    ) VALUES (
      r.id, v_project_id, r.quality_level, r.kickoff_summary, r.outcome_summary, r.process_summary, r.vs_lower_summary, r.example_image_urls
    )
    ON CONFLICT (id) DO UPDATE SET
      project_id = EXCLUDED.project_id,
      quality_level = EXCLUDED.quality_level,
      kickoff_summary = EXCLUDED.kickoff_summary,
      outcome_summary = EXCLUDED.outcome_summary,
      process_summary = EXCLUDED.process_summary,
      vs_lower_summary = EXCLUDED.vs_lower_summary,
      example_image_urls = EXCLUDED.example_image_urls,
      updated_at = now();
  END LOOP;

  SELECT count(*)::integer INTO v_count
  FROM public.project_quality_levels
  WHERE project_id = v_project_id;

  IF v_count < 3 THEN
    RAISE EXCEPTION 'Expected 3 quality levels, found %.', v_count;
  END IF;

  RAISE NOTICE 'Tile Flooring step 11 quality goals upserted (% rows).', v_count;
END
$migration$;
`;
  writeDraft('09_tile-flooring_step11_quality_goals', body);
}

// ---------------------------------------------------------------------------
// Step 10 catalog + schedule prerequisites
// ---------------------------------------------------------------------------
{
  const description = catalog.description;
  const challenges = catalog.project_challenges;
  const prereqs = catalog.scheduling_prerequisites;

  const body = `-- Step 10 (catalog copy) + schedule prerequisites: Tile Flooring Installation.

DO $migration$
DECLARE
  v_project_id uuid;
BEGIN
  ${projectResolveBlock()}

  UPDATE public.projects
  SET
    description = ${sqlStr(description)},
    project_challenges = ${sqlStr(challenges)},
    scheduling_prerequisites = ${sqlJson(prereqs)},
    scaling_unit = 'per square feet',
    typical_project_size = ${typicalSize},
    estimated_time = ${sqlStr(estimatedTimePerUnit)},
    estimated_total_time = ${sqlStr(estimatedTotal)},
    updated_at = now()
  WHERE id = v_project_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Catalog update missed project %.', v_project_id;
  END IF;

  RAISE NOTICE 'Tile Flooring step 10 catalog copy and schedule prerequisites updated.';
END
$migration$;
`;
  writeDraft('10_tile-flooring_step10_catalog_copy', body);
}

// ---------------------------------------------------------------------------
// Content audit
// ---------------------------------------------------------------------------
{
  const body = `-- Content audit: Tile Flooring Installation owned steps + duration aggregate.

DO $migration$
DECLARE
  v_project_id uuid;
  v_gaps text[] := ARRAY[]::text[];
  v_row record;
  v_scaled_med numeric;
  v_labor_50 numeric;
BEGIN
  ${projectResolveBlock()}

  FOR v_row IN
    SELECT
      os.step_title,
      os.step_type,
      os.number_of_workers,
      os.skill_level,
      os.description,
      os.time_estimate_low, os.time_estimate_med, os.time_estimate_high,
      jsonb_typeof(os.outputs) AS outputs_type,
      jsonb_typeof(os.tools) AS tools_type,
      jsonb_typeof(os.materials) AS materials_type,
      jsonb_typeof(os.process_variables) AS pv_type,
      coalesce(CASE WHEN jsonb_typeof(os.outputs) = 'array' THEN jsonb_array_length(os.outputs) END, 0) AS outputs_n,
      coalesce(CASE WHEN jsonb_typeof(os.tools) = 'array' THEN jsonb_array_length(os.tools) END, 0) AS tools_n,
      coalesce(CASE WHEN jsonb_typeof(os.process_variables) = 'array' THEN jsonb_array_length(os.process_variables) END, 0) AS pv_n,
      (
        SELECT count(DISTINCT si.instruction_level)
        FROM public.step_instructions si
        WHERE si.step_id = os.id
          AND si.instruction_level IN ('beginner', 'intermediate', 'advanced')
      ) AS levels_n,
      (
        SELECT count(*) FROM public.pfmea_requirements req
        WHERE req.operation_step_id = os.id AND req.project_id = v_project_id
      ) AS pfmea_n
    FROM public.operation_steps os
    JOIN public.phase_operations po ON po.id = os.operation_id
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE ${ownedPhaseCte('pp')}
  LOOP
    IF v_row.levels_n <> 3 THEN
      v_gaps := array_append(v_gaps, format('%s: %s of 3 instruction levels', v_row.step_title, v_row.levels_n));
    END IF;
    IF v_row.outputs_type IS DISTINCT FROM 'array' OR v_row.outputs_n = 0 THEN
      v_gaps := array_append(v_gaps, format('%s: no outputs', v_row.step_title));
    END IF;
    IF v_row.tools_type IS DISTINCT FROM 'array' OR v_row.tools_n = 0 THEN
      v_gaps := array_append(v_gaps, format('%s: no tools', v_row.step_title));
    END IF;
    IF v_row.materials_type IS DISTINCT FROM 'array' THEN
      v_gaps := array_append(v_gaps, format('%s: materials never authored', v_row.step_title));
    END IF;
    IF v_row.pv_type IS DISTINCT FROM 'array' OR v_row.pv_n = 0 THEN
      v_gaps := array_append(v_gaps, format('%s: no process variables', v_row.step_title));
    END IF;
    IF v_row.time_estimate_low IS NULL OR v_row.time_estimate_med IS NULL OR v_row.time_estimate_high IS NULL THEN
      v_gaps := array_append(v_gaps, format('%s: incomplete time estimates', v_row.step_title));
    ELSIF v_row.time_estimate_low > v_row.time_estimate_med OR v_row.time_estimate_med > v_row.time_estimate_high THEN
      v_gaps := array_append(v_gaps, format('%s: time estimates out of order', v_row.step_title));
    END IF;
    IF v_row.step_type IS NULL OR v_row.number_of_workers IS NULL OR v_row.skill_level IS NULL
       OR v_row.description IS NULL OR btrim(v_row.description) = '' THEN
      v_gaps := array_append(v_gaps, format('%s: incomplete structure metadata', v_row.step_title));
    END IF;
    IF v_row.pfmea_n < 1 THEN
      v_gaps := array_append(v_gaps, format('%s: missing PFMEA requirement', v_row.step_title));
    END IF;
  END LOOP;

  FOR v_row IN
    SELECT os.step_title, req.output_id
    FROM public.pfmea_requirements req
    JOIN public.operation_steps os ON os.id = req.operation_step_id
    WHERE req.project_id = v_project_id
      AND req.output_id IS NOT NULL
      AND jsonb_typeof(os.outputs) = 'array'
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(os.outputs) AS o
        WHERE o->>'id' = req.output_id
      )
  LOOP
    v_gaps := array_append(v_gaps, format('%s: PFMEA requirement points at missing output %s', v_row.step_title, v_row.output_id));
  END LOOP;

  SELECT coalesce(sum(os.time_estimate_med), 0) INTO v_scaled_med
  FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  JOIN public.project_phases pp ON pp.id = po.phase_id
  WHERE ${ownedPhaseCte('pp')}
    AND lower(po.operation_name) NOT LIKE '%cement backer%'
    AND coalesce(os.min_quality_goal, '') NOT IN ('great', 'professional')
    AND os.step_type IN ('scaled', 'quality_control_scaled');

  v_labor_50 := v_scaled_med * 50;
  IF v_labor_50 < 14 OR v_labor_50 > 18 THEN
    v_gaps := array_append(v_gaps, format('duration aggregate: membrane Good path at 50 sq ft is %s h (expected 14-18)', round(v_labor_50, 2)));
  ELSE
    RAISE NOTICE 'Duration aggregate OK: membrane Good path med labor at 50 sq ft = % h (scaled med % h/sqft).',
      round(v_labor_50, 2), round(v_scaled_med, 4);
  END IF;

  IF array_length(v_gaps, 1) IS NOT NULL THEN
    RAISE EXCEPTION E'Tile Flooring Installation is not content-complete:\\n  %', array_to_string(v_gaps, E'\\n  ');
  END IF;

  RAISE NOTICE 'Tile Flooring Installation content audit passed for project %.', v_project_id;
END
$migration$;
`;
  writeDraft('11_tile-flooring_content_audit', body);
}

if (doBundle) {
  const draftGlobs = fs
    .readdirSync(OUT_DIR)
    .filter((f) => f.startsWith(TS) && f.includes('tile-flooring_') && !f.includes('_bundle.sql'))
    .sort();

  const parts = draftGlobs.map((f) => {
    const text = fs.readFileSync(path.join(OUT_DIR, f), 'utf8');
    return `-- ##########################################################################\n-- FROM ${f}\n-- ##########################################################################\n\n${text.trim()}\n`;
  });

  const bundleName = `${TS}99_tile-flooring_owned_content_bundle.sql`;
  const bundlePath = path.join(OUT_DIR, bundleName);
  const header = `-- Tile Flooring Installation owned-content bundle.
-- Guide steps covered: 1 structure, 2 instructions, 3 outputs, 5 tools, 6 materials,
-- 7 process variables, 8 time estimates (with 50 sq ft aggregate check), 4 risks,
-- 9 PFMEA, 11 quality goals, 10 catalog/prereqs, closing content audit.
-- ASCII only. No em dashes. Idempotent upserts for project ${PROJECT_ID}.

`;
  fs.writeFileSync(bundlePath, header + parts.join('\n'), 'utf8');
  for (const f of draftGlobs) fs.unlinkSync(path.join(OUT_DIR, f));
  console.log('bundled', path.relative(ROOT, bundlePath), `(${fs.statSync(bundlePath).size} bytes)`);
  console.log('deleted drafts:', draftGlobs.length);
}
