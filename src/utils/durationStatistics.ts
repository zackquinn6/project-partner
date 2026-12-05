/**
 * P50/P80 statistical planning helpers + strength-of-knowledge (SoK).
 * Used by the Tile flywheel to blend theoretical L/M/H with empirical actuals.
 */

export type SokLevel = 'low' | 'medium' | 'high';

export interface DurationBuckets {
  low: number;
  medium: number;
  high: number;
}

export interface EmpiricalDurationStats {
  sampleSize: number;
  p20: number | null;
  p50: number | null;
  p80: number | null;
  p90: number | null;
}

export interface SokAssessment {
  /** 0-1 continuous weight toward empirical */
  weight: number;
  level: SokLevel;
  sampleSize: number;
}

export interface BlendedDurationPlan {
  buckets: DurationBuckets;
  p50: number;
  p80: number;
  /** Hours to add on top of P50 (steady tempo) for P80 protection */
  percentileContingencyHours: number;
  sok: SokAssessment;
  /** Confidence 0-1 for legacy buffer mapping fallback */
  confidence: number;
  usedEmpirical: boolean;
}

/** Quantile from a sorted ascending numeric array (linear interpolation). */
export function quantile(sortedAscending: number[], q: number): number | null {
  if (sortedAscending.length === 0) return null;
  if (sortedAscending.length === 1) return sortedAscending[0];
  const clamped = Math.min(1, Math.max(0, q));
  const idx = (sortedAscending.length - 1) * clamped;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAscending[lo];
  const t = idx - lo;
  return sortedAscending[lo] * (1 - t) + sortedAscending[hi] * t;
}

export function computeEmpiricalStats(hours: number[]): EmpiricalDurationStats {
  const cleaned = hours.filter((h) => Number.isFinite(h) && h > 0).sort((a, b) => a - b);
  return {
    sampleSize: cleaned.length,
    p20: quantile(cleaned, 0.2),
    p50: quantile(cleaned, 0.5),
    p80: quantile(cleaned, 0.8),
    p90: quantile(cleaned, 0.9),
  };
}

/**
 * SoK from usable sample size.
 * Little data → low weight on actuals, wide contingency.
 * More data → fade buffers, weight actuals.
 */
export function assessStrengthOfKnowledge(sampleSize: number): SokAssessment {
  const n = Math.max(0, sampleSize);
  if (n <= 0) return { weight: 0, level: 'low', sampleSize: n };
  if (n < 5) return { weight: Math.min(0.25, n / 20), level: 'low', sampleSize: n };
  if (n < 15) return { weight: 0.35 + (n - 5) * 0.035, level: 'medium', sampleSize: n };
  if (n < 30) return { weight: 0.7 + (n - 15) * 0.015, level: 'medium', sampleSize: n };
  return { weight: Math.min(0.95, 0.85 + (n - 30) * 0.002), level: 'high', sampleSize: n };
}

function blendScalar(theoretical: number, empirical: number | null, w: number): number {
  if (empirical == null || !Number.isFinite(empirical) || w <= 0) return theoretical;
  return (1 - w) * theoretical + w * empirical;
}

/** Map SoK to legacy confidence so flat % buffers shrink as knowledge grows. */
export function sokToConfidence(sok: SokAssessment): number {
  if (sok.level === 'high') return 0.92;
  if (sok.level === 'medium') return 0.78;
  if (sok.sampleSize <= 0) return 0.55;
  return 0.62;
}

/**
 * Blend theoretical L/M/H with empirical P20/P50/P80.
 * Living buckets: low≈P20, medium≈P50, high≈P80 as SoK rises.
 */
export function blendDurationPlan(
  theoretical: DurationBuckets,
  empirical: EmpiricalDurationStats | null
): BlendedDurationPlan {
  const sok = assessStrengthOfKnowledge(empirical?.sampleSize ?? 0);
  const w = sok.weight;
  const usedEmpirical = w > 0 && empirical != null && empirical.p50 != null;

  const low = blendScalar(theoretical.low, empirical?.p20 ?? empirical?.p50 ?? null, w);
  const medium = blendScalar(theoretical.medium, empirical?.p50 ?? null, w);
  const high = blendScalar(theoretical.high, empirical?.p80 ?? empirical?.p90 ?? null, w);

  const p50 = medium;
  const p80 = Math.max(high, medium);
  const percentileContingencyHours = usedEmpirical ? Math.max(0, p80 - p50) : 0;

  return {
    buckets: { low, medium, high },
    p50,
    p80,
    percentileContingencyHours,
    sok,
    confidence: sokToConfidence(sok),
    usedEmpirical,
  };
}

export function selectTempoHours(
  buckets: DurationBuckets,
  tempo: 'fast_track' | 'steady' | 'extended' | string
): number {
  if (tempo === 'fast_track') return buckets.low;
  if (tempo === 'extended') return buckets.high;
  return buckets.medium;
}

/** Contingency on top of selected tempo hours: none when already on high/P80 band. */
export function contingencyForTempo(
  plan: BlendedDurationPlan,
  tempo: 'fast_track' | 'steady' | 'extended' | string
): number {
  if (!plan.usedEmpirical) return 0;
  if (tempo === 'extended') return 0;
  if (tempo === 'fast_track') {
    return Math.max(0, plan.p50 - plan.buckets.low) * 0.5;
  }
  return plan.percentileContingencyHours;
}
