/**
 * Stage 3: writing the applied risk list for one run.
 *
 * This is where the three layers meet. Stage 1 is what the template authored: PFMEA failure
 * modes for quality, register risks for safety, schedule, and budget. Stage 2 is the rules
 * that move occurrence and detection for this particular user. Stage 3 is the result, written
 * to `project_run_risks` in plain language.
 *
 * Two invariants hold on every re-evaluation:
 *
 * 1. A row the user created is never touched. Those rows have no `template_risk_id` and no
 *    `source`, which is what distinguishes them from derived rows.
 * 2. Only the baseline scoring columns are rewritten. Mitigation progress, notes, and a
 *    `hidden_from_register` choice belong to the user and survive re-evaluation.
 */

import { supabase } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/types';
import { fetchActionPriorityTable, type ActionPriorityTable } from '@/utils/actionPriorityTable';
import {
  evaluateKeyCharacteristic,
  fetchOccurrenceDriverTable,
  resolveKcItemLabel,
  type KeyCharacteristicRow,
  type OccurrenceDriver,
  type RiskItemKind,
  type StepItemSource,
} from '@/utils/keyCharacteristics';
import {
  maxPfmeaOccurrenceForFailureMode,
  maxPfmeaSeverityForFailureMode,
  minPfmeaDetectionScoreForFailureMode,
  scoreOrWorstCase,
} from '@/utils/pfmeaRiskMetrics';
import {
  evaluateProjectRiskLogic,
  loadProjectRiskRules,
  type AppliedRiskItem,
  type ProjectRiskRule,
  type RiskLogicItem,
} from '@/utils/projectRiskLogic';
import { resolveRiskSignals } from '@/utils/riskSignals';
import { parsePhasesJson } from '@/utils/workflowDecisionDetails';
import {
  RISK_DIMENSIONS,
  isRegisterRiskDimension,
  isActionPriority,
  isRiskDimension,
  type ActionPriority,
  type RiskDimension,
} from '@/utils/riskDimensions';
import { rollupRiskComponents, type RiskComponentRollup } from '@/utils/riskProfileRollup';

/** Plain-language text for one applied quality item, built at write time. */
interface QualityTranslation {
  title: string;
  description: string;
}

const TITLE_MAX_LENGTH = 160;

function trimToLength(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 3).trimEnd()}...`;
}

function sentence(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean === '') return '';
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
}

/**
 * Turns a PFMEA line into something a DIYer reads without knowing what a failure mode is.
 * Translation happens here, on write, so no consumer of the risk list ever joins to a
 * `pfmea_*` table and those tables keep their admin-only policies.
 */
function translateQualityItem(input: {
  failureMode: string;
  requirementText: string;
  stepTitle: string | null;
  effectDescriptions: readonly string[];
  rationales: readonly string[];
  handlingActions: readonly string[];
}): QualityTranslation {
  const { failureMode, requirementText, stepTitle, effectDescriptions, rationales, handlingActions } = input;

  const title = stepTitle
    ? trimToLength(`${stepTitle}: may miss ${requirementText}`, TITLE_MAX_LENGTH)
    : trimToLength(`May miss: ${requirementText}`, TITLE_MAX_LENGTH);

  // Most failure modes only restate the requirement as not met, so say it once.
  const parts: string[] = failureMode.includes(requirementText)
    ? [sentence(`Aim for ${requirementText}`)]
    : [sentence(`This might happen: ${failureMode}`), sentence(`Aim for ${requirementText}`)];
  if (effectDescriptions.length > 0) {
    parts.push(sentence(`If it happens, ${effectDescriptions.join(', ')}`));
  }
  for (const rationale of rationales) {
    parts.push(sentence(rationale));
  }
  if (handlingActions.length > 0) {
    parts.push(sentence(`Watch for, confirm, protect, or plan around this: ${handlingActions.join('; ')}`));
  }

  return { title, description: parts.filter((part) => part !== '').join(' ') };
}

/**
 * One thing a Key Characteristic could be about, before the test is applied.
 *
 * Quality contributes one per cause, because the driver and the implicated item are properties
 * of the cause rather than of the failure mode. The register contributes exactly one per risk,
 * since those rows have no cause model.
 */
interface KcCandidateSource {
  occurrenceDriver: string | null;
  isMistakeProofed: boolean;
  itemKind: RiskItemKind | null;
  itemId: string | null;
  /** The cause text for quality, null for the register where the title carries the what. */
  causeDescription: string | null;
}

interface Stage1Load {
  items: RiskLogicItem[];
  /** Per failure mode, the text needed to write the applied row. */
  qualityContext: Map<
    string,
    { failureMode: string; requirementText: string; stepTitle: string | null; effectDescriptions: string[]; handlingActions: string[] }
  >;
  /** Register items keep their authored title, so only the template risk id is needed. */
  registerTitleById: Map<string, string>;
  /** Keyed `${targetKind}:${targetId}`, so the KC pass can join to the applied rows. */
  kcSources: Map<string, KcCandidateSource[]>;
  operationStepIds: string[];
  /** Prevention controls with no strength recorded, so mistake-proofing is unknown. */
  unclassifiedControlStrengthCount: number;
}

/** Map Action Priority onto the legacy free-text level columns still stored on run risks. */
function legacyLevelFromActionPriority(
  actionPriority: ActionPriority | null
): 'low' | 'medium' | 'high' {
  if (actionPriority === 'H') return 'high';
  if (actionPriority === 'L') return 'low';
  if (actionPriority === 'M') return 'medium';
  // No priority yet (table missing): worst-case posture.
  return 'high';
}

/** Step ids in the run's plan, including rework paths that Something Wrong placed there. */
function runPlanStepIds(rawPhases: Json | null): Set<string> {
  const ids = new Set<string>();
  for (const phase of parsePhasesJson(rawPhases)) {
    for (const op of phase.operations || []) {
      for (const step of op.steps || []) ids.add(step.id);
    }
  }
  return ids;
}

/**
 * Rework steps carry their own PFMEA, but they are not part of the plan until a failure places
 * their rework operation in the run, so their items are left out until then.
 */
async function inactiveReworkStepIds(
  stepIds: readonly string[],
  planStepIds: ReadonlySet<string>
): Promise<Set<string>> {
  const inactive = new Set<string>();
  if (stepIds.length === 0) return inactive;
  const { data: steps, error: stepsError } = await supabase
    .from('operation_steps')
    .select('id, operation_id')
    .in('id', [...stepIds]);
  if (stepsError) {
    throw new Error(`Applied risk list could not read operation_steps: ${stepsError.message}`);
  }
  const operationIds = [...new Set((steps ?? []).map((step) => step.operation_id))];
  if (operationIds.length === 0) return inactive;
  const { data: operations, error: operationsError } = await supabase
    .from('phase_operations')
    .select('id, flow_type')
    .in('id', operationIds);
  if (operationsError) {
    throw new Error(`Applied risk list could not read phase_operations: ${operationsError.message}`);
  }
  const reworkOperationIds = new Set(
    (operations ?? []).filter((op) => op.flow_type === 'rework').map((op) => op.id)
  );
  for (const step of steps ?? []) {
    if (reworkOperationIds.has(step.operation_id) && !planStepIds.has(step.id)) {
      inactive.add(step.id);
    }
  }
  return inactive;
}

async function loadStandardFoundationProjectId(): Promise<string> {
  const { data, error } = await supabase.from('projects').select('id').eq('is_standard', true);
  if (error) {
    throw new Error(`Applied risk list could not read the standard foundation: ${error.message}`);
  }
  if (!data || data.length === 0) {
    throw new Error('Standard project foundation not found (is_standard = true).');
  }
  if (data.length > 1) {
    throw new Error(
      `Expected exactly one Standard Project Foundation, found ${data.length}.`
    );
  }
  const id = data[0]?.id;
  if (!id) {
    throw new Error('Standard project foundation not found (is_standard = true).');
  }
  return id;
}

async function loadStage1(
  pfmeaProjectId: string,
  templateRootIdForRisks: string,
  planStepIds: ReadonlySet<string>
): Promise<Stage1Load> {
  const foundationProjectId = await loadStandardFoundationProjectId();
  const registerProjectIds =
    foundationProjectId === templateRootIdForRisks
      ? [templateRootIdForRisks]
      : [foundationProjectId, templateRootIdForRisks];

  const [failureModeResult, requirementResult, registerResult] = await Promise.all([
    supabase
      .from('pfmea_failure_modes')
      .select(
        'id, failure_mode, operation_step_id, requirement_id, severity_score, pfmea_potential_effects(effect_description, severity_score), pfmea_potential_causes(id, cause_description, occurrence_score, occurrence_driver, implicated_item_kind, implicated_item_id), pfmea_controls(control_type, control_strength, cause_id, detection_score, control_description)'
      )
      .eq('project_id', pfmeaProjectId),
    supabase
      .from('pfmea_requirements')
      .select('id, requirement_text')
      .eq('project_id', pfmeaProjectId),
    supabase
      .from('project_risks')
      .select(
        'id, project_id, risk_title, risk_dimension, severity_score, occurrence_score, detection_score, operation_step_id, occurrence_driver, prevention_strength, implicated_item_kind, implicated_item_id'
      )
      .in('project_id', registerProjectIds),
  ]);

  for (const [label, result] of [
    ['pfmea_failure_modes', failureModeResult],
    ['pfmea_requirements', requirementResult],
    ['project_risks', registerResult],
  ] as const) {
    if (result.error) {
      throw new Error(`Applied risk list could not read ${label}: ${result.error.message}`);
    }
  }

  const requirementTextById = new Map(
    (requirementResult.data ?? []).map((row) => [row.id, row.requirement_text])
  );

  const authoredStepIds = Array.from(
    new Set([
      ...(failureModeResult.data ?? []).map((fm) => fm.operation_step_id),
      ...(registerResult.data ?? [])
        .map((risk) => risk.operation_step_id)
        .filter((id): id is string => typeof id === 'string'),
    ])
  );
  const inactiveRework = await inactiveReworkStepIds(authoredStepIds, planStepIds);
  const failureModes = (failureModeResult.data ?? []).filter(
    (fm) => !inactiveRework.has(fm.operation_step_id)
  );

  // Template register rows win title collisions over foundation rows (same rule as run sync).
  const templateRegisterRows = (registerResult.data ?? []).filter(
    (risk) => risk.project_id === templateRootIdForRisks
  );
  const foundationRegisterRows = (registerResult.data ?? []).filter(
    (risk) => risk.project_id === foundationProjectId && risk.project_id !== templateRootIdForRisks
  );
  const templateTitles = new Set(
    templateRegisterRows
      .map((risk) =>
        typeof risk.risk_title === 'string' ? risk.risk_title.trim().toLowerCase() : ''
      )
      .filter((title) => title.length > 0)
  );
  const dedupedFoundationRows = foundationRegisterRows.filter((risk) => {
    const title =
      typeof risk.risk_title === 'string' ? risk.risk_title.trim().toLowerCase() : '';
    return title.length > 0 && !templateTitles.has(title);
  });
  const registerRisks = [...dedupedFoundationRows, ...templateRegisterRows].filter(
    (risk) => risk.operation_step_id === null || !inactiveRework.has(risk.operation_step_id)
  );
  const stepIds = authoredStepIds.filter((id) => !inactiveRework.has(id));

  const stepTitleById = new Map<string, string>();
  if (stepIds.length > 0) {
    const { data, error } = await supabase
      .from('operation_steps')
      .select('id, step_title')
      .in('id', stepIds);
    if (error) {
      throw new Error(`Applied risk list could not read operation_steps: ${error.message}`);
    }
    for (const step of data ?? []) {
      stepTitleById.set(step.id, step.step_title);
    }
  }

  const items: RiskLogicItem[] = [];
  const qualityContext: Stage1Load['qualityContext'] = new Map();
  const kcSources: Stage1Load['kcSources'] = new Map();
  let unclassifiedControlStrengthCount = 0;

  for (const fm of failureModes) {
    const requirementText = requirementTextById.get(fm.requirement_id);
    if (requirementText === undefined) {
      throw new Error(
        `Failure mode ${fm.id} points at requirement ${fm.requirement_id}, which does not exist.`
      );
    }

    const fmLike = {
      id: fm.id,
      operation_step_id: fm.operation_step_id,
      severity_score: fm.severity_score,
      pfmea_potential_effects: fm.pfmea_potential_effects ?? [],
      pfmea_potential_causes: fm.pfmea_potential_causes ?? [],
      pfmea_controls: fm.pfmea_controls ?? [],
    };
    items.push({
      targetKind: 'pfmea_failure_mode',
      targetId: fm.id,
      dimension: 'quality',
      operationStepId: fm.operation_step_id,
      severityScore: maxPfmeaSeverityForFailureMode(fmLike),
      occurrenceScore: maxPfmeaOccurrenceForFailureMode(fmLike),
      detectionScore: minPfmeaDetectionScoreForFailureMode(fmLike),
    });

    qualityContext.set(fm.id, {
      failureMode: fm.failure_mode,
      requirementText,
      stepTitle: stepTitleById.get(fm.operation_step_id) ?? null,
      effectDescriptions: (fm.pfmea_potential_effects ?? [])
        .map((effect) => effect.effect_description)
        .filter((text): text is string => typeof text === 'string' && text.trim() !== ''),
      handlingActions: (fm.pfmea_controls ?? [])
        .filter((control) => control.control_type === 'prevention')
        .map((control) => control.control_description)
        .filter((text): text is string => typeof text === 'string' && text.trim() !== ''),
    });

    const controls = fm.pfmea_controls ?? [];
    for (const control of controls) {
      if (control.control_type === 'prevention' && control.control_strength === null) {
        unclassifiedControlStrengthCount += 1;
      }
    }

    // A cause is mistake-proofed when a prevention control scoped to it removes the
    // opportunity for the error. Controls attached to the failure mode rather than to a cause
    // cover every cause of it, which is how the authoring grid writes a blanket control.
    const mistakeProofedCauseIds = new Set<string>();
    let mistakeProofedWholeFailureMode = false;
    for (const control of controls) {
      if (control.control_type !== 'prevention') continue;
      if (control.control_strength !== 'mistake_proof') continue;
      if (control.cause_id) {
        mistakeProofedCauseIds.add(control.cause_id);
      } else {
        mistakeProofedWholeFailureMode = true;
      }
    }

    kcSources.set(
      `pfmea_failure_mode:${fm.id}`,
      (fm.pfmea_potential_causes ?? []).map((cause) => ({
        occurrenceDriver: cause.occurrence_driver,
        isMistakeProofed: mistakeProofedWholeFailureMode || mistakeProofedCauseIds.has(cause.id),
        itemKind: cause.implicated_item_kind,
        itemId: cause.implicated_item_id,
        causeDescription: cause.cause_description,
      }))
    );
  }

  const registerTitleById = new Map<string, string>();
  for (const risk of registerRisks) {
    // A register risk with no component was authored before the four components existed. It
    // still reaches the run through the existing sync; it just has no priority to apply.
    if (!isRegisterRiskDimension(risk.risk_dimension)) continue;

    registerTitleById.set(risk.id, risk.risk_title);
    items.push({
      targetKind: 'template_risk',
      targetId: risk.id,
      dimension: risk.risk_dimension,
      operationStepId: risk.operation_step_id ?? null,
      severityScore: scoreOrWorstCase(risk.severity_score),
      occurrenceScore: scoreOrWorstCase(risk.occurrence_score),
      detectionScore: scoreOrWorstCase(risk.detection_score),
    });

    kcSources.set(`template_risk:${risk.id}`, [
      {
        occurrenceDriver: risk.occurrence_driver,
        isMistakeProofed: risk.prevention_strength === 'mistake_proof',
        itemKind: risk.implicated_item_kind,
        itemId: risk.implicated_item_id,
        causeDescription: null,
      },
    ]);
  }

  return {
    items,
    qualityContext,
    registerTitleById,
    kcSources,
    operationStepIds: stepIds,
    unclassifiedControlStrengthCount,
  };
}

function auditJson(item: AppliedRiskItem): Json {
  return JSON.parse(
    JSON.stringify({
      evaluatedAt: new Date().toISOString(),
      baselineOccurrence: item.occurrenceScore,
      baselineDetection: item.detectionScore,
      rules: item.audit,
    })
  ) as Json;
}

/** The columns Stage 3 owns. Everything else on the row belongs to the user. */
function appliedScoringFields(item: AppliedRiskItem) {
  return {
    risk_dimension: item.dimension,
    operation_step_id: item.operationStepId,
    severity_score: item.severityScore,
    occurrence_score: item.appliedOccurrenceScore,
    detection_score: item.appliedDetectionScore,
    action_priority: item.actionPriority,
    rpn: item.rpn,
    excluded_by_customization: !item.included,
    applied_rule_audit: auditJson(item),
  };
}

/** Bounded parallel map so Start Project does not open hundreds of PostgREST connections. */
async function mapInChunks<T>(
  items: readonly T[],
  chunkSize: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  const size = Math.max(1, chunkSize);
  for (let i = 0; i < items.length; i += size) {
    const chunk = items.slice(i, i + size);
    await Promise.all(chunk.map((item) => fn(item)));
  }
}

/**
 * Repair rows that still lack likelihood/severity after scoring writes.
 * Uses Action Priority when present; otherwise worst-case high (not invented medium).
 */
async function fillMissingRunRiskLevels(projectRunId: string): Promise<void> {
  const { data, error } = await supabase
    .from('project_run_risks')
    .select('id, severity, likelihood, action_priority')
    .eq('project_run_id', projectRunId)
    .or('severity.is.null,likelihood.is.null');
  if (error) {
    throw new Error(`Applied risk list could not read missing severity rows: ${error.message}`);
  }

  const patches = (data ?? [])
    .map((row) => {
      const level = legacyLevelFromActionPriority(
        isActionPriority(row.action_priority) ? row.action_priority : null
      );
      const patch: { severity?: string; likelihood?: string } = {};
      if (row.severity == null) patch.severity = level;
      if (row.likelihood == null) patch.likelihood = level;
      if (Object.keys(patch).length === 0) return null;
      return { id: row.id as string, patch };
    })
    .filter((row): row is { id: string; patch: { severity?: string; likelihood?: string } } => row != null);

  await mapInChunks(patches, 12, async ({ id, patch }) => {
    const { error: updateError } = await supabase.from('project_run_risks').update(patch).eq('id', id);
    if (updateError) {
      throw new Error(
        `Applied risk list could not default missing severity/likelihood: ${updateError.message}`
      );
    }
  });
}

/**
 * Rebuilds the applied risk list for a run and its per-component profile.
 *
 * Throws on any failure. The caller at run creation deletes the run when this throws, because
 * a run whose risk list is half written would show the user a safer project than they have.
 */
export async function applyProjectRiskLogicToRun(
  projectRunId: string,
  templateRootIdForRisks: string
): Promise<void> {
  const { data: run, error: runError } = await supabase
    .from('project_runs')
    .select('id, user_id, project_id, phases')
    .eq('id', projectRunId)
    .maybeSingle();

  if (runError) {
    throw new Error(`Applied risk list could not read the run: ${runError.message}`);
  }
  if (!run) {
    throw new Error(`Project run ${projectRunId} not found for risk evaluation.`);
  }
  if (!run.project_id) {
    throw new Error(`Project run ${projectRunId} has no template, so its risk cannot be applied.`);
  }

  const stage1 = await loadStage1(
    run.project_id,
    templateRootIdForRisks,
    runPlanStepIds(run.phases)
  );
  if (stage1.items.length === 0) {
    // Nothing scored anywhere in this template. The profile and the KC register still get
    // rebuilt so a stale result from an earlier evaluation cannot linger.
    await fillMissingRunRiskLevels(projectRunId);
    await recomputeProjectRunRiskProfile(projectRunId);
    await clearProjectRunKeyCharacteristics(projectRunId);
    return;
  }

  const [actionPriorityTable, signals, rootRules, versionRules] = await Promise.all([
    fetchActionPriorityTable(),
    resolveRiskSignals({
      userId: run.user_id,
      projectRunId,
      templateProjectId: templateRootIdForRisks,
      operationStepIds: stage1.operationStepIds,
    }),
    loadProjectRiskRules(templateRootIdForRisks),
    run.project_id === templateRootIdForRisks
      ? Promise.resolve<ProjectRiskRule[]>([])
      : loadProjectRiskRules(run.project_id),
  ]);

  const applied = evaluateProjectRiskLogic({
    items: stage1.items,
    rules: [...rootRules, ...versionRules],
    signals,
    actionPriorityTable,
  });

  // Scope choices remove steps from the run. Risks attached only to those steps no longer apply.
  const planStepIds = runPlanStepIds(run.phases);
  const outsidePlanStepIds = Array.from(
    new Set(
      applied
        .map((item) => item.operationStepId)
        .filter((id): id is string => id !== null && !planStepIds.has(id))
    )
  );
  const excludedScopeStepIds = new Set<string>();
  if (outsidePlanStepIds.length > 0) {
    const { data: outsideSteps, error: outsideError } = await supabase
      .from('operation_steps')
      .select('id, phase_operations!inner(project_phases!inner(project_id))')
      .in('id', outsidePlanStepIds);
    if (outsideError) {
      throw new Error(`Applied risk list could not read scoped steps: ${outsideError.message}`);
    }
    const foundationProjectId = await loadStandardFoundationProjectId();
    for (const step of outsideSteps ?? []) {
      const ownerId = step.phase_operations.project_phases.project_id;
      // Revisions copy steps under new ids. Root register risks inherited by a revision
      // have no corresponding id, so only compare steps from this run's own workflow.
      if (ownerId === run.project_id || ownerId === foundationProjectId) {
        excludedScopeStepIds.add(step.id);
      }
    }
  }
  const scopedApplied = applied.map((item) =>
    item.operationStepId !== null && excludedScopeStepIds.has(item.operationStepId)
      ? { ...item, included: false }
      : item
  );

  await writeAppliedRiskItemsBatched(projectRunId, scopedApplied, stage1);

  await fillMissingRunRiskLevels(projectRunId);
  await recomputeProjectRunRiskProfile(projectRunId);
  await recomputeProjectRunKeyCharacteristics(projectRunId, stage1, actionPriorityTable);
}

/**
 * Re-evaluates a run when the caller only has the run id.
 *
 * Stage 2 is not a one-shot at run creation: the user's tools, spaces, and history change, so
 * the picture is rebuilt when they open a risk surface and after a run completes, which is what
 * makes the next run start from what actually happened on this one.
 */
export async function reevaluateProjectRunRiskLogic(projectRunId: string): Promise<void> {
  const { data: run, error: runError } = await supabase
    .from('project_runs')
    .select('project_id')
    .eq('id', projectRunId)
    .maybeSingle();

  if (runError) {
    throw new Error(`Risk re-evaluation could not read the run: ${runError.message}`);
  }
  if (!run?.project_id) {
    throw new Error(`Project run ${projectRunId} has no template to re-evaluate against.`);
  }

  const { data: project, error: projectError } = await supabase
    .from('projects')
    .select('id, parent_project_id')
    .eq('id', run.project_id)
    .maybeSingle();

  if (projectError) {
    throw new Error(`Risk re-evaluation could not read the template: ${projectError.message}`);
  }
  if (!project) {
    throw new Error(`Template ${run.project_id} not found for risk re-evaluation.`);
  }

  // Register risks live on the root template; revisions point at it through parent_project_id.
  const templateRootIdForRisks = project.parent_project_id ?? project.id;
  await applyProjectRiskLogicToRun(projectRunId, templateRootIdForRisks);
}

/**
 * Prefetch run risk rows once, then score with bulk quality inserts + bounded parallel updates.
 * Same fail-closed semantics as the old per-item sequential writes (missing register row throws).
 */
async function writeAppliedRiskItemsBatched(
  projectRunId: string,
  applied: AppliedRiskItem[],
  stage1: Stage1Load
): Promise<void> {
  const { data: existingRows, error: existingError } = await supabase
    .from('project_run_risks')
    .select('id, source, source_template_id, template_risk_id')
    .eq('project_run_id', projectRunId);

  if (existingError) {
    throw new Error(`Applied risk list could not read the run's risks: ${existingError.message}`);
  }

  const registerRowIdByTemplateRiskId = new Map<string, string>();
  const qualityRowIdBySourceTemplateId = new Map<string, string>();
  for (const row of existingRows ?? []) {
    const id = typeof row.id === 'string' ? row.id : null;
    if (!id) continue;
    if (typeof row.template_risk_id === 'string' && row.template_risk_id.length > 0) {
      registerRowIdByTemplateRiskId.set(row.template_risk_id, id);
    }
    if (
      row.source === 'pfmea' &&
      typeof row.source_template_id === 'string' &&
      row.source_template_id.length > 0
    ) {
      qualityRowIdBySourceTemplateId.set(row.source_template_id, id);
    }
  }

  type RowUpdate = { id: string; payload: Record<string, unknown> };
  const updates: RowUpdate[] = [];
  const qualityInserts: Database['public']['Tables']['project_run_risks']['Insert'][] = [];

  for (const item of applied) {
    const legacyLevel = legacyLevelFromActionPriority(item.actionPriority);
    const scoring = appliedScoringFields(item);

    if (item.targetKind === 'pfmea_failure_mode') {
      const context = stage1.qualityContext.get(item.targetId);
      if (!context) {
        throw new Error(`No requirement text was loaded for failure mode ${item.targetId}.`);
      }
      const translation = translateQualityItem({
        failureMode: context.failureMode,
        requirementText: context.requirementText,
        stepTitle: context.stepTitle,
        effectDescriptions: context.effectDescriptions,
        rationales: item.rationales,
        handlingActions: context.handlingActions,
      });
      const payload = {
        risk_title: translation.title,
        risk_description: translation.description,
        likelihood: legacyLevel,
        severity: legacyLevel,
        mitigation_actions:
          context.handlingActions.length > 0
            ? context.handlingActions.map((action) => ({ action, completed: false }))
            : null,
        ...scoring,
      };
      const existingId = qualityRowIdBySourceTemplateId.get(item.targetId);
      if (existingId) {
        updates.push({ id: existingId, payload });
      } else {
        qualityInserts.push({
          project_run_id: projectRunId,
          source: 'pfmea',
          source_template_id: item.targetId,
          ...payload,
        });
      }
      continue;
    }

    const existingId = registerRowIdByTemplateRiskId.get(item.targetId);
    if (!existingId) {
      throw new Error(
        `Template risk ${item.targetId} is scored but has no row on run ${projectRunId}. ` +
          'The template risk sync must run before risk logic is applied.'
      );
    }
    updates.push({
      id: existingId,
      payload: {
        source: 'register',
        source_template_id: item.targetId,
        likelihood: legacyLevel,
        severity: legacyLevel,
        ...scoring,
      },
    });
  }

  if (qualityInserts.length > 0) {
    const { error: insertError } = await supabase.from('project_run_risks').insert(qualityInserts);
    if (insertError) {
      throw new Error(`Applied risk list could not add quality risks: ${insertError.message}`);
    }
  }

  await mapInChunks(updates, 12, async ({ id, payload }) => {
    const { error: updateError } = await supabase.from('project_run_risks').update(payload).eq('id', id);
    if (updateError) {
      throw new Error(`Applied risk list could not score a risk row: ${updateError.message}`);
    }
  });
}

export type RunRiskComponentProfile = RiskComponentRollup;

/**
 * Rebuilds the per-component rollup from whatever is currently on the run, so mitigation
 * progress and hidden steps are reflected without re-running the rules.
 *
 * Unscored items are counted separately rather than being treated as Low, so "no Highs" means
 * the analysis says so, not that nobody scored it.
 */
export async function recomputeProjectRunRiskProfile(
  projectRunId: string
): Promise<RunRiskComponentProfile[]> {
  const { data, error } = await supabase
    .from('project_run_risks')
    .select('risk_dimension, action_priority, excluded_by_customization, hidden_from_register')
    .eq('project_run_id', projectRunId);

  if (error) {
    throw new Error(`Run risk profile could not read the run's risks: ${error.message}`);
  }

  const rollups = rollupRiskComponents(data ?? []);
  const rows = RISK_DIMENSIONS.map((dimension) => rollups[dimension]);

  const { error: upsertError } = await supabase.from('project_run_risk_profile').upsert(
    rows.map((profile) => ({
      project_run_id: projectRunId,
      dimension: profile.dimension,
      worst_action_priority: profile.worstActionPriority,
      high_count: profile.highCount,
      medium_count: profile.mediumCount,
      low_count: profile.lowCount,
      unscored_count: profile.unscoredCount,
      computed_at: new Date().toISOString(),
    })),
    { onConflict: 'project_run_id,dimension' }
  );

  if (upsertError) {
    throw new Error(`Run risk profile could not be saved: ${upsertError.message}`);
  }

  return rows;
}

export async function fetchProjectRunRiskProfile(
  projectRunId: string
): Promise<RunRiskComponentProfile[]> {
  const { data, error } = await supabase
    .from('project_run_risk_profile')
    .select('dimension, worst_action_priority, high_count, medium_count, low_count, unscored_count')
    .eq('project_run_id', projectRunId);

  if (error) {
    throw new Error(`Run risk profile could not be read: ${error.message}`);
  }

  return (data ?? [])
    .filter((row): row is typeof row & { dimension: RiskDimension } =>
      (RISK_DIMENSIONS as readonly string[]).includes(row.dimension)
    )
    .map((row) => ({
      dimension: row.dimension,
      worstActionPriority: isActionPriority(row.worst_action_priority)
        ? row.worst_action_priority
        : null,
      highCount: row.high_count,
      mediumCount: row.medium_count,
      lowCount: row.low_count,
      unscoredCount: row.unscored_count,
      totalCount: row.high_count + row.medium_count + row.low_count + row.unscored_count,
    }));
}

async function clearProjectRunKeyCharacteristics(projectRunId: string): Promise<void> {
  const { error } = await supabase
    .from('project_run_key_characteristics')
    .delete()
    .eq('project_run_id', projectRunId);
  if (error) {
    throw new Error(`Key characteristics could not be cleared: ${error.message}`);
  }
}

/** The step JSON the KC pass needs to turn an item id into a name the user recognizes. */
async function loadStepItemSources(
  stepIds: readonly string[]
): Promise<Map<string, StepItemSource>> {
  if (stepIds.length === 0) return new Map();

  const [stepsResult, instructionsResult] = await Promise.all([
    supabase
      .from('operation_steps')
      .select('id, step_title, outputs, process_variables, materials, tools')
      .in('id', [...stepIds]),
    supabase.from('step_instructions').select('step_id, content').in('step_id', [...stepIds]),
  ]);

  if (stepsResult.error) {
    throw new Error(`Key characteristics could not read operation_steps: ${stepsResult.error.message}`);
  }
  if (instructionsResult.error) {
    throw new Error(
      `Key characteristics could not read step_instructions: ${instructionsResult.error.message}`
    );
  }

  // An instruction section can appear at more than one instruction level, so the sections are
  // pooled per step and the first id match wins. The user sees one name either way.
  const sectionsByStepId = new Map<string, unknown[]>();
  for (const row of instructionsResult.data ?? []) {
    const sections = Array.isArray(row.content) ? row.content : [];
    const existing = sectionsByStepId.get(row.step_id);
    if (existing) {
      existing.push(...sections);
    } else {
      sectionsByStepId.set(row.step_id, [...sections]);
    }
  }

  const sources = new Map<string, StepItemSource>();
  for (const step of stepsResult.data ?? []) {
    sources.set(step.id, {
      stepTitle: step.step_title,
      outputs: step.outputs,
      processVariables: step.process_variables,
      materials: step.materials,
      tools: step.tools,
      instructionSections: sectionsByStepId.get(step.id) ?? [],
    });
  }
  return sources;
}

/** One sentence telling the user what to watch on this item and why it is on the list. */
function attentionReason(source: KcCandidateSource, driver: OccurrenceDriver): string {
  const parts = source.causeDescription
    ? [sentence(source.causeDescription), sentence(driver.description)]
    : [sentence(driver.description)];
  return parts.filter((part) => part !== '').join(' ');
}

/**
 * Rebuilds the run's Key Characteristic register from the applied risk list.
 *
 * The urgency test reads the applied Action Priority on the failure mode or register risk,
 * while the driver and mistake-proofing tests read the cause. So a KC says: this risk needs
 * attention, and this particular cause of it is one the person controls, and nothing makes that
 * error impossible.
 *
 * Rows excluded by a rule or hidden by the user are skipped, matching the rollup: they are not
 * part of this run's work.
 */
export async function recomputeProjectRunKeyCharacteristics(
  projectRunId: string,
  stage1: Stage1Load,
  actionPriorityTable: ActionPriorityTable
): Promise<void> {
  const drivers = await fetchOccurrenceDriverTable();

  const { data: appliedRows, error: appliedError } = await supabase
    .from('project_run_risks')
    .select(
      'id, source, source_template_id, risk_dimension, action_priority, operation_step_id, excluded_by_customization, hidden_from_register'
    )
    .eq('project_run_id', projectRunId)
    .not('source', 'is', null);

  if (appliedError) {
    throw new Error(`Key characteristics could not read the applied risks: ${appliedError.message}`);
  }

  const stepIds = Array.from(
    new Set(
      (appliedRows ?? [])
        .map((row) => row.operation_step_id)
        .filter((id): id is string => typeof id === 'string')
    )
  );
  const stepSources = await loadStepItemSources(stepIds);

  type KcInsert = Database['public']['Tables']['project_run_key_characteristics']['Insert'];
  // Unique on (project_run_risk_id, item_kind, item_id): one failure mode can have several
  // causes that all implicate the same item. The register keeps one row for that pairing.
  const insertsByItemKey = new Map<string, KcInsert>();

  for (const row of appliedRows ?? []) {
    if (row.excluded_by_customization === true || row.hidden_from_register === true) continue;
    if (!isRiskDimension(row.risk_dimension)) continue;
    // A KC has to point at something in the workflow, so a risk with no step cannot be one.
    if (!row.operation_step_id) continue;
    if (!row.source_template_id) continue;

    const targetKind = row.source === 'pfmea' ? 'pfmea_failure_mode' : 'template_risk';
    const sources = stage1.kcSources.get(`${targetKind}:${row.source_template_id}`);
    if (!sources) continue;

    const appliedPriority = isActionPriority(row.action_priority) ? row.action_priority : null;

    for (const source of sources) {
      const verdict = evaluateKeyCharacteristic(
        {
          actionPriority: appliedPriority,
          occurrenceDriver: source.occurrenceDriver,
          isMistakeProofed: source.isMistakeProofed,
        },
        drivers,
        actionPriorityTable
      );
      if (verdict.outcome !== 'key_characteristic') continue;

      // The author marked this as human-variable but never said which item it is about. The
      // step as a whole is the honest answer, not a guessed output.
      const itemKind = source.itemKind ?? 'step';
      const itemId = itemKind === 'step' ? null : source.itemId;
      if (itemKind !== 'step' && itemId === null) {
        throw new Error(
          `A key characteristic on step ${row.operation_step_id} names a ${itemKind} with no id.`
        );
      }

      const stepSource = stepSources.get(row.operation_step_id);
      if (!stepSource) {
        throw new Error(
          `Key characteristics could not load step ${row.operation_step_id} to name its items.`
        );
      }

      const itemKey = `${row.id}:${itemKind}:${itemId ?? ''}`;
      if (insertsByItemKey.has(itemKey)) continue;

      insertsByItemKey.set(itemKey, {
        project_run_id: projectRunId,
        project_run_risk_id: row.id,
        operation_step_id: row.operation_step_id,
        item_kind: itemKind,
        item_id: itemId,
        item_label: resolveKcItemLabel({ kind: itemKind, id: itemId }, stepSource),
        risk_dimension: row.risk_dimension,
        action_priority: verdict.actionPriority,
        occurrence_driver: verdict.driver.driver,
        attention_reason: attentionReason(source, verdict.driver),
      });
    }
  }

  const inserts = Array.from(insertsByItemKey.values());

  // Delete then insert rather than upsert: a classification change can remove an item from the
  // register, and a leftover row would tell the user to watch something the analysis dropped.
  await clearProjectRunKeyCharacteristics(projectRunId);

  if (inserts.length === 0) return;

  const { error: insertError } = await supabase
    .from('project_run_key_characteristics')
    .insert(inserts);
  if (insertError) {
    throw new Error(`Key characteristics could not be saved: ${insertError.message}`);
  }
}

/** The run's Key Characteristic register, worst priority first. */
export async function fetchProjectRunKeyCharacteristics(
  projectRunId: string
): Promise<KeyCharacteristicRow[]> {
  const { data, error } = await supabase
    .from('project_run_key_characteristics')
    .select(
      'id, project_run_risk_id, operation_step_id, item_kind, item_id, item_label, risk_dimension, action_priority, occurrence_driver, attention_reason'
    )
    .eq('project_run_id', projectRunId);

  if (error) {
    throw new Error(`Key characteristics could not be read: ${error.message}`);
  }

  return (data ?? [])
    .filter(
      (row): row is typeof row & { risk_dimension: RiskDimension; action_priority: ActionPriority } =>
        isRiskDimension(row.risk_dimension) && isActionPriority(row.action_priority)
    )
    .map((row) => ({
      id: row.id,
      projectRunRiskId: row.project_run_risk_id,
      operationStepId: row.operation_step_id,
      itemKind: row.item_kind,
      itemId: row.item_id,
      itemLabel: row.item_label,
      dimension: row.risk_dimension,
      actionPriority: row.action_priority,
      occurrenceDriver: row.occurrence_driver,
      attentionReason: row.attention_reason,
    }));
}
