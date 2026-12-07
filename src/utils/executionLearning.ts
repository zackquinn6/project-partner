/**
 * Execution learning: duration stats (P50/P80/SoK), schedule snapshots, actuarial proposals.
 * Owned by Project Management for all catalog projects.
 */

import { supabase } from '@/integrations/supabase/client';
import type { Project, Phase } from '@/interfaces/Project';
import type { Json } from '@/integrations/supabase/types';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import {
  assessStrengthOfKnowledge,
  blendDurationPlan,
  computeEmpiricalStats,
  contingencyForTempo,
  selectTempoHours,
  type BlendedDurationPlan,
  type DurationBuckets,
  type EmpiricalDurationStats,
} from '@/utils/durationStatistics';
import { isExecutionLearningEnabled, isExecutionLearningProject } from '@/utils/executionLearningScope';

export interface StepDurationStatRow {
  template_step_id: string;
  template_project_id: string;
  sample_size: number;
  p20_hours: number | null;
  p50_hours: number | null;
  p80_hours: number | null;
  p90_hours: number | null;
  sok_level: string;
  sok_weight: number;
  rework_count: number;
  stuck_count: number;
  completion_count: number;
  proposed_low: number | null;
  proposed_medium: number | null;
  proposed_high: number | null;
}

export interface StepEstimateSnapshot {
  stepId: string;
  taskId: string;
  theoretical: DurationBuckets;
  blended: BlendedDurationPlan;
  selectedHours: number;
  contingencyHours: number;
  tempo: string;
}

export type LearningProposalRow = {
  id: string;
  template_project_id: string;
  template_step_id: string;
  proposal_kind: string;
  payload: Record<string, unknown>;
  sok_level: string;
  sample_size: number;
  status: string;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
};

type StatsMap = Map<string, EmpiricalDurationStats & { row?: StepDurationStatRow }>;

export async function loadStepDurationStats(templateProjectId: string): Promise<StatsMap> {
  const { data, error } = await supabase
    .from('step_duration_stats')
    .select('*')
    .eq('template_project_id', templateProjectId);

  if (error) {
    console.warn('step_duration_stats load failed:', error.message);
    return new Map();
  }

  const map: StatsMap = new Map();
  for (const raw of data || []) {
    map.set(raw.template_step_id, {
      sampleSize: raw.sample_size,
      p20: raw.p20_hours,
      p50: raw.p50_hours,
      p80: raw.p80_hours,
      p90: raw.p90_hours,
      row: raw as StepDurationStatRow,
    });
  }
  return map;
}

/** @deprecated Use loadStepDurationStats */
export const loadTileStepStats = loadStepDurationStats;

export function blendStepDuration(
  theoretical: DurationBuckets,
  statsMap: StatsMap | null | undefined,
  stepId: string | undefined,
  tempo: string
): {
  plan: BlendedDurationPlan;
  selectedHours: number;
  contingencyHours: number;
} {
  const empirical = stepId && statsMap ? statsMap.get(stepId) ?? null : null;
  const plan = blendDurationPlan(theoretical, empirical);
  const selectedHours = selectTempoHours(plan.buckets, tempo);
  const contingencyHours = contingencyForTempo(plan, tempo);
  return { plan, selectedHours, contingencyHours };
}

export async function recordScheduleEstimateSnapshot(params: {
  projectRun: ProjectRun;
  project: Project;
  tempo: string;
  estimates: StepEstimateSnapshot[];
  source: 'manual' | 'auto_regen' | 'slip';
}): Promise<void> {
  if (!isExecutionLearningEnabled(params.projectRun, params.project)) return;
  if (params.estimates.length === 0) return;

  const { data: authData } = await supabase.auth.getUser();
  const userId = authData.user?.id;
  if (!userId) return;

  const payload = {
    project_run_id: params.projectRun.id,
    template_project_id: params.projectRun.projectId || params.project.id,
    user_id: userId,
    source: params.source,
    schedule_tempo: params.tempo,
    estimates: params.estimates.map((e) => ({
      step_id: e.stepId,
      task_id: e.taskId,
      theoretical: e.theoretical,
      selected_hours: e.selectedHours,
      contingency_hours: e.contingencyHours,
      p50: e.blended.p50,
      p80: e.blended.p80,
      sok_level: e.blended.sok.level,
      sok_weight: e.blended.sok.weight,
      sample_size: e.blended.sok.sampleSize,
      used_empirical: e.blended.usedEmpirical,
      buckets: e.blended.buckets,
      confidence: e.blended.confidence,
    })),
  };

  const { error } = await supabase.from('schedule_estimate_snapshots').insert(payload as never);
  if (error) {
    console.warn('schedule_estimate_snapshots insert failed:', error.message);
  }
}

export async function recordStepActualFromRuntime(params: {
  projectRun: ProjectRun;
  project: Project | null;
  stepId: string;
  canonicalStepId: string;
  startedAt: string;
  endedAt: string;
  scaleValue?: number | null;
}): Promise<void> {
  if (!isExecutionLearningEnabled(params.projectRun, params.project)) return;

  const start = new Date(params.startedAt).getTime();
  const end = new Date(params.endedAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return;

  const hours = (end - start) / (1000 * 60 * 60);
  if (hours <= 0 || hours > 72) return;

  const scale = params.scaleValue != null && params.scaleValue > 0 ? params.scaleValue : 1;
  const normalizedHours = hours / scale;

  const templateProjectId = params.projectRun.projectId || params.project?.id;
  if (!templateProjectId) return;

  const { data: authData } = await supabase.auth.getUser();
  const userId = authData.user?.id;
  if (!userId) return;

  const { error } = await supabase.from('step_duration_actuals').insert({
    project_run_id: params.projectRun.id,
    template_project_id: templateProjectId,
    template_step_id: params.canonicalStepId || params.stepId,
    user_id: userId,
    actual_hours: hours,
    normalized_hours: normalizedHours,
    scale_value: scale,
  });

  if (error) {
    console.warn('step_duration_actuals insert failed:', error.message);
    return;
  }

  await refreshStepDurationStats(templateProjectId, params.canonicalStepId || params.stepId);
}

/** @deprecated Use recordStepActualFromRuntime */
export const recordTileStepActualFromRuntime = recordStepActualFromRuntime;
/** @deprecated Use recordScheduleEstimateSnapshot */
export const recordTileScheduleEstimateSnapshot = recordScheduleEstimateSnapshot;

export async function refreshStepDurationStats(
  templateProjectId: string,
  templateStepId: string
): Promise<void> {
  const { data: actuals, error } = await supabase
    .from('step_duration_actuals')
    .select('normalized_hours')
    .eq('template_project_id', templateProjectId)
    .eq('template_step_id', templateStepId);

  if (error) {
    console.warn('refreshStepDurationStats actuals failed:', error.message);
    return;
  }

  const hours = (actuals || []).map((r) => r.normalized_hours);
  const stats = computeEmpiricalStats(hours);
  const sok = assessStrengthOfKnowledge(stats.sampleSize);

  const [reworkRes, stuckRes] = await Promise.all([
    supabase
      .from('rework_events')
      .select('id', { count: 'exact', head: true })
      .eq('template_project_id', templateProjectId)
      .eq('step_id', templateStepId),
    supabase
      .from('stuck_events')
      .select('id', { count: 'exact', head: true })
      .eq('template_project_id', templateProjectId)
      .eq('step_id', templateStepId),
  ]);

  const row = {
    template_project_id: templateProjectId,
    template_step_id: templateStepId,
    sample_size: stats.sampleSize,
    p20_hours: stats.p20,
    p50_hours: stats.p50,
    p80_hours: stats.p80,
    p90_hours: stats.p90,
    sok_level: sok.level,
    sok_weight: sok.weight,
    rework_count: reworkRes.count ?? 0,
    stuck_count: stuckRes.count ?? 0,
    completion_count: stats.sampleSize,
    proposed_low: stats.p20,
    proposed_medium: stats.p50,
    proposed_high: stats.p80,
    updated_at: new Date().toISOString(),
  };

  const { error: upsertError } = await supabase
    .from('step_duration_stats')
    .upsert(row, { onConflict: 'template_project_id,template_step_id' });

  if (upsertError) {
    console.warn('step_duration_stats upsert failed:', upsertError.message);
    return;
  }

  await maybeCreateLearningProposals(templateProjectId, templateStepId, row);
}

async function maybeCreateLearningProposals(
  templateProjectId: string,
  templateStepId: string,
  stats: {
    sample_size: number;
    sok_level: string;
    proposed_low: number | null;
    proposed_medium: number | null;
    proposed_high: number | null;
    rework_count: number;
    stuck_count: number;
    completion_count: number;
  }
): Promise<void> {
  if (stats.sample_size < 5) return;

  if (
    stats.proposed_low != null &&
    stats.proposed_medium != null &&
    stats.proposed_high != null
  ) {
    await upsertOpenProposal({
      template_project_id: templateProjectId,
      template_step_id: templateStepId,
      proposal_kind: 'duration_buckets',
      payload: {
        proposed_low: stats.proposed_low,
        proposed_medium: stats.proposed_medium,
        proposed_high: stats.proposed_high,
        sample_size: stats.sample_size,
        sok_level: stats.sok_level,
      },
      sok_level: stats.sok_level,
      sample_size: stats.sample_size,
    });
  }

  const eligible = Math.max(stats.completion_count, 1);
  const reworkRate = stats.rework_count / eligible;
  if (stats.sample_size >= 10 && reworkRate > 0.05) {
    const proposedOccurrence = reworkRate >= 0.3 ? 8 : reworkRate >= 0.15 ? 6 : 4;
    await upsertOpenProposal({
      template_project_id: templateProjectId,
      template_step_id: templateStepId,
      proposal_kind: 'occurrence',
      payload: {
        rework_count: stats.rework_count,
        stuck_count: stats.stuck_count,
        completion_count: stats.completion_count,
        rework_rate: reworkRate,
        proposed_occurrence_score: proposedOccurrence,
      },
      sok_level: stats.sok_level,
      sample_size: stats.sample_size,
    });
  }
}

async function upsertOpenProposal(params: {
  template_project_id: string;
  template_step_id: string;
  proposal_kind: string;
  payload: Record<string, unknown>;
  sok_level: string;
  sample_size: number;
}): Promise<void> {
  const { data: existing } = await supabase
    .from('learning_proposals')
    .select('id')
    .eq('template_project_id', params.template_project_id)
    .eq('template_step_id', params.template_step_id)
    .eq('proposal_kind', params.proposal_kind)
    .eq('status', 'open')
    .maybeSingle();

  if (existing?.id) {
    await supabase
      .from('learning_proposals')
      .update({
        payload: params.payload as Json,
        sok_level: params.sok_level,
        sample_size: params.sample_size,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id);
    return;
  }

  await supabase.from('learning_proposals').insert({
    template_project_id: params.template_project_id,
    template_step_id: params.template_step_id,
    proposal_kind: params.proposal_kind,
    payload: params.payload as Json,
    sok_level: params.sok_level,
    sample_size: params.sample_size,
    status: 'open',
  });
}

export async function listLearningProposals(templateProjectId?: string) {
  let q = supabase.from('learning_proposals').select('*').order('updated_at', { ascending: false });
  if (templateProjectId) q = q.eq('template_project_id', templateProjectId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data || []) as LearningProposalRow[];
}

export async function decideLearningProposal(
  proposalId: string,
  decision: 'accepted' | 'rejected',
  decidedBy: string
): Promise<void> {
  const { error } = await supabase
    .from('learning_proposals')
    .update({
      status: decision,
      decided_by: decidedBy,
      decided_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', proposalId);
  if (error) throw new Error(error.message);
}

/**
 * Accept an occurrence proposal: set proposed score on the lowest-scored (or first unscored)
 * cause for that operation step, then mark proposal accepted.
 */
export async function acceptOccurrenceProposal(
  proposal: LearningProposalRow,
  decidedBy: string
): Promise<void> {
  const scoreRaw = proposal.payload?.proposed_occurrence_score;
  const score = typeof scoreRaw === 'number' ? scoreRaw : Number(scoreRaw);
  if (!Number.isFinite(score) || score < 1 || score > 10) {
    throw new Error('Occurrence proposal is missing a valid proposed_occurrence_score');
  }

  const { data: modes, error: modesError } = await supabase
    .from('pfmea_failure_modes')
    .select('id, pfmea_potential_causes(id, occurrence_score)')
    .eq('project_id', proposal.template_project_id)
    .eq('operation_step_id', proposal.template_step_id);

  if (modesError) throw new Error(modesError.message);

  type Cause = { id: string; occurrence_score: number | null };
  const causes: Cause[] = [];
  for (const mode of modes || []) {
    const list = (mode as { pfmea_potential_causes?: Cause[] | Cause | null }).pfmea_potential_causes;
    if (Array.isArray(list)) causes.push(...list);
    else if (list) causes.push(list);
  }

  if (causes.length === 0) {
    throw new Error('No PFMEA causes on this step to apply the occurrence score');
  }

  const unscored = causes.find((c) => c.occurrence_score == null);
  const target =
    unscored ??
    causes.reduce((best, c) =>
      (c.occurrence_score ?? 99) < (best.occurrence_score ?? 99) ? c : best
    );

  const { error: updateError } = await supabase
    .from('pfmea_potential_causes')
    .update({ occurrence_score: Math.round(score) })
    .eq('id', target.id);
  if (updateError) throw new Error(updateError.message);

  await decideLearningProposal(proposal.id, 'accepted', decidedBy);
}

/**
 * Accept a duration_buckets proposal: write L/M/H onto the step in project.phases JSON.
 */
export async function acceptDurationBucketsProposal(
  proposal: LearningProposalRow,
  decidedBy: string
): Promise<void> {
  const low = Number(proposal.payload?.proposed_low);
  const medium = Number(proposal.payload?.proposed_medium);
  const high = Number(proposal.payload?.proposed_high);
  if (![low, medium, high].every((n) => Number.isFinite(n) && n >= 0)) {
    throw new Error('Duration proposal is missing valid proposed_low/medium/high');
  }

  const { data: project, error: loadError } = await supabase
    .from('projects')
    .select('id, phases')
    .eq('id', proposal.template_project_id)
    .single();
  if (loadError || !project) throw new Error(loadError?.message ?? 'Project not found');

  const phases = (project.phases as unknown as Phase[]) || [];
  let found = false;
  const nextPhases = phases.map((phase) => ({
    ...phase,
    operations: (phase.operations || []).map((op) => ({
      ...op,
      steps: (op.steps || []).map((step) => {
        if (step.id !== proposal.template_step_id) return step;
        found = true;
        return {
          ...step,
          timeEstimation: {
            ...(step.timeEstimation || {}),
            variableTime: { low, medium, high },
          },
        };
      }),
    })),
  }));

  if (!found) {
    throw new Error('Template step not found on this project revision');
  }

  const { error: saveError } = await supabase
    .from('projects')
    .update({ phases: nextPhases as never, updated_at: new Date().toISOString() })
    .eq('id', proposal.template_project_id);
  if (saveError) throw new Error(saveError.message);

  await decideLearningProposal(proposal.id, 'accepted', decidedBy);
}

export async function loadStepDurationHealth(templateProjectId: string): Promise<StepDurationStatRow[]> {
  const { data, error } = await supabase
    .from('step_duration_stats')
    .select('*')
    .eq('template_project_id', templateProjectId)
    .order('sample_size', { ascending: false });
  if (error) throw new Error(error.message);
  return (data as StepDurationStatRow[]) || [];
}

/** @deprecated */
export const loadTileFlywheelHealth = loadStepDurationHealth;
/** @deprecated */
export const listTileLearningProposals = listLearningProposals;
/** @deprecated */
export const decideTileLearningProposal = decideLearningProposal;

export function auditDurationPriors(project: Project): {
  totalSteps: number;
  missingTimeEstimation: string[];
  zeroBandSteps: string[];
  ok: boolean;
} {
  if (!isExecutionLearningProject(project)) {
    return { totalSteps: 0, missingTimeEstimation: [], zeroBandSteps: [], ok: true };
  }

  const missingTimeEstimation: string[] = [];
  const zeroBandSteps: string[] = [];
  let totalSteps = 0;

  for (const phase of project.phases || []) {
    for (const op of phase.operations || []) {
      for (const step of op.steps || []) {
        totalSteps += 1;
        const vt = step.timeEstimation?.variableTime;
        const label = `${phase.name} / ${op.name} / ${step.step}`;
        if (!vt) {
          missingTimeEstimation.push(label);
          continue;
        }
        if ((vt.low || 0) <= 0 && (vt.medium || 0) <= 0 && (vt.high || 0) <= 0) {
          zeroBandSteps.push(label);
        }
      }
    }
  }

  return {
    totalSteps,
    missingTimeEstimation,
    zeroBandSteps,
    ok: missingTimeEstimation.length === 0 && zeroBandSteps.length === 0,
  };
}

/** @deprecated */
export const auditTileDurationPriors = auditDurationPriors;

export function publishEvidenceGate(stats: StepDurationStatRow[]): {
  blocked: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  const highSokOpenDrift = stats.filter(
    (s) => s.sok_level === 'high' && s.sample_size >= 30 && s.proposed_medium != null
  );
  if (highSokOpenDrift.length > 0) {
    reasons.push(
      `${highSokOpenDrift.length} step(s) have high SoK empirical bands - review duration proposals in Project Management → Learning before publish.`
    );
  }
  return { blocked: false, reasons };
}

/** @deprecated */
export const tilePublishEvidenceGate = publishEvidenceGate;
