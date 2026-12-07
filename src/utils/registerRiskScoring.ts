/**
 * Scoring for the parallel register that owns safety, schedule, and budget risk.
 *
 * These risks go through the same Action Priority table as PFMEA quality lines, so a safety
 * risk and a quality failure mode are ranked by one method. Missing severity, occurrence, or
 * detection scores default to 10 (worst case) until the author proves a lower value. A row
 * still needs a component before it can be prioritized.
 */

import {
  resolveActionPriority,
  type ActionPriorityTable,
} from '@/utils/actionPriorityTable';
import type { ActionPriority, RegisterRiskDimension } from '@/utils/riskDimensions';
import { scoreOrWorstCase } from '@/utils/pfmeaRiskMetrics';

export interface RegisterRiskScores {
  riskDimension: RegisterRiskDimension | null;
  severityScore: number | null;
  occurrenceScore: number | null;
  detectionScore: number | null;
}

export interface RegisterRiskPriority {
  actionPriority: ActionPriority | null;
  /** Tie-break ordering inside a priority class only. */
  rpn: number | null;
  /** Why there is no priority, for the authoring UI to show. */
  unscoredReason: 'unclassified' | null;
}

export function registerRiskPriority(
  scores: RegisterRiskScores,
  table: ActionPriorityTable | null
): RegisterRiskPriority {
  const { riskDimension, severityScore, occurrenceScore, detectionScore } = scores;

  if (riskDimension == null) {
    return { actionPriority: null, rpn: null, unscoredReason: 'unclassified' };
  }

  const severity = scoreOrWorstCase(severityScore);
  const occurrence = scoreOrWorstCase(occurrenceScore);
  const detection = scoreOrWorstCase(detectionScore);
  const rpn = Math.round(severity * occurrence * detection);

  if (!table) {
    // The scores are complete (via default-10) but the table has not loaded. RPN is arithmetic
    // and safe to return; priority is not, so it stays null.
    return { actionPriority: null, rpn, unscoredReason: null };
  }

  return {
    actionPriority: resolveActionPriority(table, riskDimension, severity, occurrence, detection),
    rpn,
    unscoredReason: null,
  };
}

export const REGISTER_RISK_UNSCORED_MESSAGE: Record<
  NonNullable<RegisterRiskPriority['unscoredReason']>,
  string
> = {
  unclassified: 'Pick a component before this risk can be prioritized.',
};
