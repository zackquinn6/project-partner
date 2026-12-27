import type { Output } from '@/interfaces/Project';
import {
  isQualityGoal,
  qualityGoalLabel,
  type QualityGoal,
} from '@/utils/qualityGoal';

export type AllowancesByQuality = {
  good: string;
  great: string;
  professional: string;
};

export type ResolvedAllowance =
  | { status: 'resolved'; text: string; goal: QualityGoal }
  | { status: 'legacy'; text: string }
  | { status: 'missing'; error: string }
  | { status: 'none' };

function trimText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length > 0 ? text : null;
}

export function parseAllowancesByQuality(
  raw: unknown,
): AllowancesByQuality | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const good = trimText(row.good);
  const great = trimText(row.great);
  const professional = trimText(row.professional);
  if (!good && !great && !professional) return null;
  return {
    good: good ?? '',
    great: great ?? '',
    professional: professional ?? '',
  };
}

export function outputHasAllowancesByQuality(output: Output | null | undefined): boolean {
  return parseAllowancesByQuality(output?.allowancesByQuality) != null;
}

/**
 * Resolve the acceptance bar for one output.
 * Authored allowancesByQuality wins. A quality-goal template that ships that
 * object without the requested goal is a content error.
 * Legacy `allowances` is used only when allowancesByQuality is absent.
 */
export function resolveOutputAllowance(
  output: Output | null | undefined,
  goal: QualityGoal,
  options?: { requireByQuality?: boolean },
): ResolvedAllowance {
  if (!output) {
    return { status: 'none' };
  }
  if (!isQualityGoal(goal)) {
    return {
      status: 'missing',
      error: `Unknown quality goal: ${String(goal)}`,
    };
  }

  const byQuality = parseAllowancesByQuality(output.allowancesByQuality);
  if (byQuality) {
    const text = trimText(byQuality[goal]);
    if (!text) {
      return {
        status: 'missing',
        error: `This output is missing the ${qualityGoalLabel(goal)} allowance.`,
      };
    }
    return { status: 'resolved', text, goal };
  }

  if (options?.requireByQuality) {
    return {
      status: 'missing',
      error: 'This output is missing allowances by quality goal.',
    };
  }

  const legacy = trimText(output.allowances);
  if (legacy) return { status: 'legacy', text: legacy };
  return { status: 'none' };
}

export function allowanceDisplayText(resolved: ResolvedAllowance): string | null {
  if (resolved.status === 'resolved' || resolved.status === 'legacy') {
    return resolved.text;
  }
  return null;
}
