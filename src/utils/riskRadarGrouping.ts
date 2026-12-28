/**
 * Risk Radar list shaping: merge authored duplicates, group by phase, and sort by priority.
 *
 * A register risk and a failure-analysis risk merge only when the template stores that link
 * and both rows sit on the same step. Phase membership comes from the run plan, not from titles.
 */

import { parsePhasesJson } from '@/utils/workflowDecisionDetails';
import { compareByRiskPriority } from '@/utils/riskProfileRollup';
import { isActionPriority, type ActionPriority } from '@/utils/riskDimensions';
import { isStepCompleted } from '@/utils/projectUtils';

export const PROJECT_WIDE_RISK_GROUP_KEY = 'project-wide';

export type RiskRadarTriageLevel = 'high' | 'medium' | 'low';

export interface RiskRadarMitigationAction {
  action: string;
  benefit?: string | null;
  completed?: boolean;
  sourceRiskId?: string;
  sourceActionIndex?: number;
}

export interface RiskRadarGroupableRisk {
  id: string;
  risk: string;
  source?: 'pfmea' | 'register' | null;
  template_risk_id?: string | null;
  operation_step_id?: string | null;
  action_priority?: ActionPriority | null;
  rpn?: number | null;
  severity?: string | null;
  mitigation_actions?: RiskRadarMitigationAction[] | null;
  mitigation?: string | null;
  mitigation_strategy?: string | null;
  budget_impact_low?: number | null;
  budget_impact_high?: number | null;
  budget_impact_dollars?: number | null;
}

export interface RiskRadarPhaseRef {
  id: string;
  name: string;
}

export interface RiskRadarPhaseGroup<T extends RiskRadarGroupableRisk> {
  key: string;
  title: string;
  high: T[];
  medium: T[];
  low: T[];
}

export interface RiskBudgetImpactFields {
  budget_impact_low?: number | string | null;
  budget_impact_high?: number | string | null;
  budget_impact_dollars?: number | string | null;
}

function finiteAmount(value: number | string | null | undefined): number | null {
  if (value == null || value === '') return null;
  const amount = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString()}`;
}

/** Possible expense from the stored low/high range. Null when neither bound is stored. */
export function formatRiskPossibleExpense(risk: RiskBudgetImpactFields): string | null {
  const low = finiteAmount(risk.budget_impact_low);
  const high = finiteAmount(risk.budget_impact_high);
  if (low == null && high == null) return null;
  if (low != null && high != null) {
    if (low === high) return `${formatUsd(low)} possible expense`;
    return `${formatUsd(low)}-${formatUsd(high)} possible expense`;
  }
  if (low != null) return `${formatUsd(low)} possible expense`;
  return `${formatUsd(high!)} possible expense`;
}

/** Upper bound when present, otherwise the stored low bound. Used only for color ranking. */
export function riskBudgetImpactForRanking(risk: RiskBudgetImpactFields): number | null {
  const high = finiteAmount(risk.budget_impact_high);
  if (high != null) return high;
  const low = finiteAmount(risk.budget_impact_low);
  if (low != null) return low;
  return finiteAmount(risk.budget_impact_dollars);
}

export function compareRiskRadarPriority(
  a: RiskRadarGroupableRisk,
  b: RiskRadarGroupableRisk
): number {
  return compareByRiskPriority(
    { action_priority: a.action_priority ?? null, rpn: a.rpn ?? null, title: a.risk || '' },
    { action_priority: b.action_priority ?? null, rpn: b.rpn ?? null, title: b.risk || '' }
  );
}

export function riskRadarTriageLevel(risk: RiskRadarGroupableRisk): RiskRadarTriageLevel {
  if (risk.action_priority != null && isActionPriority(risk.action_priority)) {
    if (risk.action_priority === 'H') return 'high';
    if (risk.action_priority === 'L') return 'low';
    return 'medium';
  }
  const severity = typeof risk.severity === 'string' ? risk.severity.trim().toLowerCase() : '';
  if (severity === 'high' || severity === 'medium' || severity === 'low') return severity;
  throw new Error(`Risk ${risk.id} has no action priority or stored risk level to sort by.`);
}

function stampMitigationSources<T extends RiskRadarGroupableRisk>(risk: T): T {
  if (!Array.isArray(risk.mitigation_actions) || risk.mitigation_actions.length === 0) {
    return risk;
  }
  return {
    ...risk,
    mitigation_actions: risk.mitigation_actions.map((action, index) => ({
      ...action,
      sourceRiskId: action.sourceRiskId ?? risk.id,
      sourceActionIndex: action.sourceActionIndex ?? index,
    })),
  };
}

function actionKey(action: RiskRadarMitigationAction): string {
  return action.action.trim();
}

function mergeMitigationActions(
  primary: RiskRadarMitigationAction[] | null | undefined,
  secondary: RiskRadarMitigationAction[] | null | undefined,
  primaryId: string,
  secondaryId: string
): RiskRadarMitigationAction[] | null {
  const merged: RiskRadarMitigationAction[] = [];
  const seen = new Set<string>();
  const pushFrom = (
    actions: RiskRadarMitigationAction[] | null | undefined,
    sourceRiskId: string
  ) => {
    if (!Array.isArray(actions)) return;
    actions.forEach((action, index) => {
      const key = actionKey(action);
      if (key && seen.has(key)) return;
      if (key) seen.add(key);
      merged.push({
        ...action,
        sourceRiskId,
        sourceActionIndex: index,
      });
    });
  };
  pushFrom(primary, primaryId);
  pushFrom(secondary, secondaryId);
  return merged.length > 0 ? merged : null;
}

function widerBudgetBound(
  left: number | string | null | undefined,
  right: number | string | null | undefined,
  pick: 'low' | 'high'
): number | null {
  const a = finiteAmount(left);
  const b = finiteAmount(right);
  if (a == null) return b;
  if (b == null) return a;
  return pick === 'low' ? Math.min(a, b) : Math.max(a, b);
}

/**
 * Collapses a register row and a failure-analysis row into one display row when the template
 * authored that pair. Handling actions from both rows are kept.
 */
export function mergeAuthoredDuplicateRisks<T extends RiskRadarGroupableRisk>(
  risks: readonly T[],
  duplicateFailureModeIdByTemplateRiskId: ReadonlyMap<string, string>
): T[] {
  if (duplicateFailureModeIdByTemplateRiskId.size === 0) {
    return risks.map((risk) => stampMitigationSources(risk));
  }

  const pfmeaByFailureModeId = new Map<string, T>();
  for (const risk of risks) {
    if (risk.source === 'pfmea' && risk.template_risk_id) {
      pfmeaByFailureModeId.set(risk.template_risk_id, risk);
    }
  }

  const consumedPfmeaIds = new Set<string>();
  const merged: T[] = [];

  for (const risk of risks) {
    if (risk.source === 'pfmea') continue;
    const templateRiskId = risk.template_risk_id;
    const failureModeId =
      templateRiskId != null ? duplicateFailureModeIdByTemplateRiskId.get(templateRiskId) : undefined;
    const pfmea = failureModeId ? pfmeaByFailureModeId.get(failureModeId) : undefined;
    if (
      !pfmea ||
      !risk.operation_step_id ||
      !pfmea.operation_step_id ||
      risk.operation_step_id !== pfmea.operation_step_id
    ) {
      merged.push(stampMitigationSources(risk));
      continue;
    }

    consumedPfmeaIds.add(pfmea.id);
    const low = widerBudgetBound(risk.budget_impact_low, pfmea.budget_impact_low, 'low');
    const high = widerBudgetBound(risk.budget_impact_high, pfmea.budget_impact_high, 'high');
    merged.push({
      ...risk,
      mitigation_actions: mergeMitigationActions(
        risk.mitigation_actions,
        pfmea.mitigation_actions,
        risk.id,
        pfmea.id
      ),
      mitigation_strategy:
        typeof risk.mitigation_strategy === 'string' && risk.mitigation_strategy.trim() !== ''
          ? risk.mitigation_strategy
          : typeof pfmea.mitigation_strategy === 'string' && pfmea.mitigation_strategy.trim() !== ''
            ? pfmea.mitigation_strategy
            : null,
      budget_impact_low: low,
      budget_impact_high: high,
    });
  }

  for (const risk of risks) {
    if (risk.source === 'pfmea' && !consumedPfmeaIds.has(risk.id)) {
      merged.push(stampMitigationSources(risk));
    }
  }

  return merged;
}

export function indexRunPhaseSteps(rawPhases: unknown): {
  phases: RiskRadarPhaseRef[];
  phaseIdByStepId: Map<string, string>;
} {
  const phases: RiskRadarPhaseRef[] = [];
  const phaseIdByStepId = new Map<string, string>();
  for (const phase of parsePhasesJson(rawPhases)) {
    if (!phase?.id || typeof phase.name !== 'string' || phase.name.trim() === '') {
      throw new Error('A run phase is missing an id or name, so risks cannot be grouped.');
    }
    phases.push({ id: phase.id, name: phase.name });
    for (const operation of phase.operations || []) {
      for (const step of operation.steps || []) {
        if (step?.id) phaseIdByStepId.set(step.id, phase.id);
      }
    }
  }
  return { phases, phaseIdByStepId };
}

export function resolveCurrentRiskRadarPhaseId(input: {
  phases: readonly RiskRadarPhaseRef[];
  phaseIdByStepId: ReadonlyMap<string, string>;
  currentPhaseId?: string | null;
  currentStepId?: string | null;
  completedSteps: readonly string[];
  rawPhases: unknown;
}): string | null {
  const phaseIds = new Set(input.phases.map((phase) => phase.id));
  if (input.currentPhaseId && phaseIds.has(input.currentPhaseId)) {
    return input.currentPhaseId;
  }
  if (input.currentStepId) {
    const fromStep = input.phaseIdByStepId.get(input.currentStepId);
    if (fromStep) return fromStep;
  }

  const completed = new Set(input.completedSteps);
  for (const phase of parsePhasesJson(input.rawPhases)) {
    for (const operation of phase.operations || []) {
      for (const step of operation.steps || []) {
        if (!step?.id) continue;
        if (!isStepCompleted(completed, step.id)) {
          return phase.id;
        }
      }
    }
  }
  return null;
}

function sortPhaseGroups<T extends RiskRadarGroupableRisk>(
  groups: RiskRadarPhaseGroup<T>[],
  currentPhaseId: string | null
): RiskRadarPhaseGroup<T>[] {
  const current = currentPhaseId
    ? groups.filter((group) => group.key === currentPhaseId)
    : [];
  const projectWide = groups.filter((group) => group.key === PROJECT_WIDE_RISK_GROUP_KEY);
  const rest = groups.filter(
    (group) => group.key !== currentPhaseId && group.key !== PROJECT_WIDE_RISK_GROUP_KEY
  );
  return [...current, ...projectWide, ...rest];
}

export function groupRisksByPhase<T extends RiskRadarGroupableRisk>(
  risks: readonly T[],
  phases: readonly RiskRadarPhaseRef[],
  phaseIdByStepId: ReadonlyMap<string, string>,
  currentPhaseId: string | null
): RiskRadarPhaseGroup<T>[] {
  const phaseNameById = new Map(phases.map((phase) => [phase.id, phase.name]));
  const buckets = new Map<string, T[]>();

  const bucketFor = (key: string): T[] => {
    const existing = buckets.get(key);
    if (existing) return existing;
    const created: T[] = [];
    buckets.set(key, created);
    return created;
  };

  for (const risk of risks) {
    if (!risk.operation_step_id) {
      bucketFor(PROJECT_WIDE_RISK_GROUP_KEY).push(risk);
      continue;
    }
    const phaseId = phaseIdByStepId.get(risk.operation_step_id);
    if (!phaseId) {
      throw new Error(
        `Risk ${risk.id} is tied to step ${risk.operation_step_id}, which is not on this run's plan.`
      );
    }
    bucketFor(phaseId).push(risk);
  }

  const orderedKeys = [
    ...phases.map((phase) => phase.id),
    PROJECT_WIDE_RISK_GROUP_KEY,
  ];
  const groups: RiskRadarPhaseGroup<T>[] = [];
  for (const key of orderedKeys) {
    const rows = buckets.get(key);
    if (!rows || rows.length === 0) continue;
    const sorted = [...rows].sort(compareRiskRadarPriority);
    const title =
      key === PROJECT_WIDE_RISK_GROUP_KEY
        ? 'Project-wide'
        : phaseNameById.get(key);
    if (!title) {
      throw new Error(`Phase ${key} has risks but no name.`);
    }
    groups.push({
      key,
      title,
      high: sorted.filter((risk) => riskRadarTriageLevel(risk) === 'high'),
      medium: sorted.filter((risk) => riskRadarTriageLevel(risk) === 'medium'),
      low: sorted.filter((risk) => riskRadarTriageLevel(risk) === 'low'),
    });
  }

  for (const key of buckets.keys()) {
    if (!orderedKeys.includes(key)) {
      throw new Error(`Risk group ${key} is not a run phase or the project-wide group.`);
    }
  }

  return sortPhaseGroups(groups, currentPhaseId);
}
