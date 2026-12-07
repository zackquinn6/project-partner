/**
 * PFMEA scoring. The single source of truth for both the authoring grid and every consumer.
 *
 * Severity, occurrence, and detection default to 10 (worst case) until an author sets a
 * lower value. Missing/null scores are not a separate "unscored / do not prioritize" state.
 *
 * Priority comes from the Action Priority table in pfmea_action_priority_rules, retuned so
 * severity leads, occurrence weighs second, and detection cannot buy down either. RPN is
 * retained only to order lines inside one priority class.
 */

import {
  resolveActionPriority,
  type ActionPriorityTable,
} from '@/utils/actionPriorityTable';
import {
  worstActionPriority,
  type ActionPriority,
  type RiskDimension,
} from '@/utils/riskDimensions';

/** Worst-case score on the 1-10 scale until the author proves otherwise. */
export const WORST_CASE_RISK_SCORE = 10;

/** Treat a missing score as worst case (10). */
export function scoreOrWorstCase(score: number | null | undefined): number {
  return score == null ? WORST_CASE_RISK_SCORE : score;
}

export interface PfmeaControlLike {
  control_type: string;
  cause_id?: string | null;
  detection_score?: number | null;
}

export interface PfmeaCauseLike {
  id: string;
  occurrence_score: number | null;
}

export interface PfmeaEffectLike {
  severity_score: number | null;
}

export interface PfmeaFailureModeLike {
  id: string;
  operation_step_id: string;
  severity_score: number | null;
  pfmea_potential_effects: PfmeaEffectLike[];
  pfmea_potential_causes: PfmeaCauseLike[];
  pfmea_controls: PfmeaControlLike[];
}

/**
 * Highest severity across the failure mode's effects (null effect scores count as 10),
 * falling back to the failure mode's own severity column (also defaulting to 10) when no
 * effects are listed.
 */
export function maxPfmeaSeverityForFailureMode(fm: PfmeaFailureModeLike): number {
  const effects = fm.pfmea_potential_effects ?? [];
  if (effects.length > 0) {
    return Math.max(...effects.map((e) => scoreOrWorstCase(e.severity_score)));
  }
  return scoreOrWorstCase(fm.severity_score);
}

/**
 * Best (lowest) detection score among detection controls. Missing detection scores and a
 * line with no detection controls both read as 10: detection has not been proven.
 */
export function minPfmeaDetectionScoreForFailureMode(fm: PfmeaFailureModeLike): number {
  const detection = (fm.pfmea_controls ?? []).filter((c) => c.control_type === 'detection');
  if (detection.length === 0) return WORST_CASE_RISK_SCORE;
  return Math.min(...detection.map((c) => scoreOrWorstCase(c.detection_score)));
}

/**
 * Worst (highest) occurrence across causes. No causes, or a null cause score, reads as 10.
 */
export function maxPfmeaOccurrenceForFailureMode(fm: PfmeaFailureModeLike): number {
  const causes = fm.pfmea_potential_causes ?? [];
  if (causes.length === 0) return WORST_CASE_RISK_SCORE;
  return Math.max(...causes.map((c) => scoreOrWorstCase(c.occurrence_score)));
}

/** One grid line: a failure mode paired with one of its causes, or the bare failure mode. */
export interface PfmeaLine {
  failureMode: PfmeaFailureModeLike;
  cause: PfmeaCauseLike | null;
  severity: number;
  occurrence: number;
  detection: number;
}

export function pfmeaLinesForFailureMode(fm: PfmeaFailureModeLike): PfmeaLine[] {
  const severity = maxPfmeaSeverityForFailureMode(fm);
  const detection = minPfmeaDetectionScoreForFailureMode(fm);
  const causes = fm.pfmea_potential_causes ?? [];

  if (causes.length === 0) {
    return [
      {
        failureMode: fm,
        cause: null,
        severity,
        occurrence: WORST_CASE_RISK_SCORE,
        detection,
      },
    ];
  }
  return causes.map((cause) => ({
    failureMode: fm,
    cause,
    severity,
    occurrence: scoreOrWorstCase(cause.occurrence_score),
    detection,
  }));
}

/**
 * Risk priority number for one line. Ordering aid only. Never a priority driver.
 */
export function calculateRPN(fm: PfmeaFailureModeLike, cause: PfmeaCauseLike | null): number {
  const severity = maxPfmeaSeverityForFailureMode(fm);
  const occurrence = cause
    ? scoreOrWorstCase(cause.occurrence_score)
    : maxPfmeaOccurrenceForFailureMode(fm);
  const detection = minPfmeaDetectionScoreForFailureMode(fm);
  return Math.round(severity * occurrence * detection);
}

export function lineRPN(line: PfmeaLine): number {
  return Math.round(line.severity * line.occurrence * line.detection);
}

export function lineActionPriority(
  line: PfmeaLine,
  table: ActionPriorityTable,
  dimension: RiskDimension
): ActionPriority {
  return resolveActionPriority(table, dimension, line.severity, line.occurrence, line.detection);
}

/**
 * The failure mode's priority is the worst of its lines, because a single frequent cause is
 * enough to require action. Averaging occurrence across causes would let rare causes dilute a
 * frequent one out of the action list.
 */
export function calculateActionPriority(
  fm: PfmeaFailureModeLike,
  table: ActionPriorityTable,
  dimension: RiskDimension
): ActionPriority {
  const priorities = pfmeaLinesForFailureMode(fm).map((line) =>
    lineActionPriority(line, table, dimension)
  );
  const worst = worstActionPriority(priorities);
  if (worst == null) {
    // Every line is fully scored under default-10; table resolution always returns H/M/L.
    return 'H';
  }
  return worst;
}

/** Highest RPN across the failure mode's lines. */
export function maxRpnForFailureMode(fm: PfmeaFailureModeLike): number {
  const values = pfmeaLinesForFailureMode(fm).map(lineRPN);
  return Math.max(...values);
}

/**
 * Where the failure mode's controls sit on the prevention/detection split.
 *
 * First-pass success needs a prevention control scoped to the cause. A failure mode whose
 * only controls are detection type plans to catch the defect after producing it, which for a
 * DIYer is rework, not success. pfmea_controls already carries control_type and the cause
 * link, so this is a read rather than new data.
 */
export interface PreventionCoverage {
  hasPreventionControl: boolean;
  hasDetectionControl: boolean;
  /** Causes with no prevention control scoped to them. */
  causeIdsWithoutPrevention: string[];
  /** Controls exist, but every one of them only catches the failure after the fact. */
  isDetectionOnly: boolean;
  /** Nothing is authored either way. */
  hasNoControls: boolean;
}

export function preventionCoverageForFailureMode(fm: PfmeaFailureModeLike): PreventionCoverage {
  const controls = fm.pfmea_controls ?? [];
  const prevention = controls.filter((c) => c.control_type === 'prevention');
  const detection = controls.filter((c) => c.control_type === 'detection');
  const preventionCauseIds = new Set(
    prevention.map((c) => c.cause_id).filter((id): id is string => typeof id === 'string')
  );

  return {
    hasPreventionControl: prevention.length > 0,
    hasDetectionControl: detection.length > 0,
    causeIdsWithoutPrevention: (fm.pfmea_potential_causes ?? [])
      .filter((cause) => !preventionCauseIds.has(cause.id))
      .map((cause) => cause.id),
    isDetectionOnly: prevention.length === 0 && detection.length > 0,
    hasNoControls: controls.length === 0,
  };
}

/** True when the failure mode has no prevention control the user could act on. */
export function hasPreventionControlGap(fm: PfmeaFailureModeLike): boolean {
  const coverage = preventionCoverageForFailureMode(fm);
  return coverage.hasNoControls || coverage.isDetectionOnly || coverage.causeIdsWithoutPrevention.length > 0;
}

export interface PfmeaAggregateMetrics {
  maxRpn: number | null;
  lineCount: number;
  uniqueRpnCount: number;
  high: number;
  medium: number;
  low: number;
  failureModeCount: number;
  /** Failure modes with no prevention control to act on. */
  preventionGapCount: number;
}

export function aggregatePfmeaMetrics(
  failureModes: PfmeaFailureModeLike[],
  table: ActionPriorityTable,
  dimension: RiskDimension = 'quality'
): PfmeaAggregateMetrics {
  const rpnValues = new Set<number>();
  let maxRpn: number | null = null;
  let lineCount = 0;
  let high = 0;
  let medium = 0;
  let low = 0;
  let preventionGapCount = 0;

  for (const fm of failureModes) {
    const ap = calculateActionPriority(fm, table, dimension);
    if (ap === 'H') high += 1;
    else if (ap === 'M') medium += 1;
    else low += 1;

    if (hasPreventionControlGap(fm)) preventionGapCount += 1;

    for (const line of pfmeaLinesForFailureMode(fm)) {
      lineCount += 1;
      const rpn = lineRPN(line);
      rpnValues.add(rpn);
      maxRpn = maxRpn == null ? rpn : Math.max(maxRpn, rpn);
    }
  }

  return {
    maxRpn,
    lineCount,
    uniqueRpnCount: rpnValues.size,
    high,
    medium,
    low,
    failureModeCount: failureModes.length,
    preventionGapCount,
  };
}
