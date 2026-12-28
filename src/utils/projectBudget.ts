/**
 * Shared project budget math: kickoff goal vs calculated target,
 * material grade tiers, quantity drivers, cost-reduction options,
 * and install-quality alignment (notification only).
 */

import {
  type MaterialRiskLevel,
  resolveScopeScale,
} from '@/utils/materialQuantity';
import {
  type QualityGoal,
  isQualityGoal,
  qualityGoalLabel,
} from '@/utils/qualityGoal';

export type BudgetMaterialTier = 'economy' | 'mid' | 'premium';

export type BudgetLineCategory =
  | 'material'
  | 'labor'
  | 'tools'
  | 'tool-rentals'
  | 'other';

export const BUDGET_MATERIAL_TIER_OPTIONS = [
  { value: 'economy' as const, label: 'Budget grade' },
  { value: 'mid' as const, label: 'Solid midrange' },
  { value: 'premium' as const, label: 'Top quality' },
] as const;

export const DEFAULT_BUDGET_MATERIAL_TIER: BudgetMaterialTier = 'mid';

/** Typical pairing: install quality goal ↔ material grade (suggestions only). */
export const TYPICAL_MATERIAL_TIER_FOR_INSTALL_GOAL: Record<
  QualityGoal,
  BudgetMaterialTier
> = {
  good: 'economy',
  great: 'mid',
  professional: 'premium',
};

export function isBudgetMaterialTier(value: unknown): value is BudgetMaterialTier {
  return value === 'economy' || value === 'mid' || value === 'premium';
}

export function budgetMaterialTierLabel(tier: BudgetMaterialTier): string {
  const found = BUDGET_MATERIAL_TIER_OPTIONS.find((o) => o.value === tier);
  if (!found) {
    throw new Error(`Unknown material tier: ${String(tier)}`);
  }
  return found.label;
}

export function parseKickoffBudgetGoal(
  raw: string | number | null | undefined
): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const str = typeof raw === 'string' ? raw.trim() : String(raw).trim();
  if (!str) return null;
  const cleaned = str.replace(/[^0-9.-]/g, '');
  const n = parseFloat(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

export type BudgetLineCostSnapshot = {
  unit_cost_min: number | null;
  unit_cost_max: number | null;
  unit_cost_economy: number | null;
  unit_cost_mid: number | null;
  unit_cost_premium: number | null;
};

export type ProjectBudgetLineLike = BudgetLineCostSnapshot & {
  id: string;
  line_title: string;
  category: BudgetLineCategory | string;
  selected_quality_tier: BudgetMaterialTier | string;
  selected_unit_cost: number | null;
  quantity: number;
  calculated_amount?: number | null;
  tier_overridden?: boolean | null;
  quantity_overridden?: boolean | null;
  scales_with_project?: boolean | null;
  quantity_per_scaling_unit?: number | null;
  base_quantity?: number | null;
  source_kind?: string | null;
};

export function unitCostForTier(
  line: BudgetLineCostSnapshot,
  tier: BudgetMaterialTier
): number | null {
  if (tier === 'economy') return line.unit_cost_economy;
  if (tier === 'premium') return line.unit_cost_premium;
  return line.unit_cost_mid;
}

export function clampUnitCost(
  cost: number | null,
  min: number | null,
  max: number | null
): number | null {
  if (cost == null || !Number.isFinite(cost)) return null;
  if (min == null || max == null) return cost;
  if (max < min) return cost;
  return Math.min(max, Math.max(min, cost));
}

export function calculateLineAmount(
  unitCost: number | null,
  quantity: number | null
): number | null {
  if (unitCost == null || quantity == null) return null;
  if (!Number.isFinite(unitCost) || !Number.isFinite(quantity)) return null;
  return Math.round(unitCost * quantity * 100) / 100;
}

export function budgetLinesHaveMissingPrices(
  lines: ReadonlyArray<Pick<ProjectBudgetLineLike, 'calculated_amount' | 'selected_unit_cost' | 'quantity'>>
): boolean {
  return lines.some((line) => {
    if (line.selected_unit_cost == null) return true;
    const amount =
      typeof line.calculated_amount === 'number' && Number.isFinite(line.calculated_amount)
        ? line.calculated_amount
        : calculateLineAmount(line.selected_unit_cost, line.quantity);
    return amount == null;
  });
}

export function sumCalculatedTarget(
  lines: ReadonlyArray<Pick<ProjectBudgetLineLike, 'calculated_amount' | 'selected_unit_cost' | 'quantity'>>
): number {
  return lines.reduce((sum, line) => {
    if (typeof line.calculated_amount === 'number' && Number.isFinite(line.calculated_amount)) {
      return sum + line.calculated_amount;
    }
    const amount = calculateLineAmount(line.selected_unit_cost, line.quantity);
    if (amount == null) return sum;
    return sum + amount;
  }, 0);
}

export function budgetSourceLabel(sourceKind: string | null | undefined): string {
  if (sourceKind === 'template') return 'Catalog';
  if (sourceKind === 'user') return 'Added by you';
  if (sourceKind === 'shopping') return 'Shopping list';
  if (sourceKind === 'risk_contingency') return 'Contingency';
  if (sourceKind === 'profile_contingency') return 'Profile contingency';
  throw new Error(`Unknown budget source: ${String(sourceKind)}`);
}

export function catalogEstimateAmount(
  catalogUnitCost: number | null | undefined,
  quantity: number | null | undefined
): number | null {
  if (catalogUnitCost == null || quantity == null) return null;
  return calculateLineAmount(catalogUnitCost, quantity);
}

export function sumActualSpend(
  entries: ReadonlyArray<{ amount?: number | null }>
): number {
  return entries.reduce((sum, entry) => {
    const amount =
      typeof entry.amount === 'number' ? entry.amount : parseFloat(String(entry.amount ?? 0));
    if (!Number.isFinite(amount)) return sum;
    return sum + amount;
  }, 0);
}

export type BudgetPerformanceTotals = {
  /** Calculated plan target (sum of run budget lines). */
  target: number;
  /** Kickoff aspirational goal (de-emphasized). */
  goal: number | null;
  actual: number;
  /** target - actual */
  varianceVsTarget: number;
  variancePercentVsTarget: number;
  /** target - goal when goal set; positive means over kickoff goal */
  overGoalBy: number | null;
};

export function buildBudgetPerformanceTotals(params: {
  lines: ReadonlyArray<Pick<ProjectBudgetLineLike, 'calculated_amount' | 'selected_unit_cost' | 'quantity'>>;
  actualEntries: ReadonlyArray<{ amount?: number | null }>;
  initialBudget?: string | number | null;
}): BudgetPerformanceTotals {
  const target = sumCalculatedTarget(params.lines);
  const goal = parseKickoffBudgetGoal(params.initialBudget);
  const actual = sumActualSpend(params.actualEntries);
  const varianceVsTarget = target - actual;
  const variancePercentVsTarget = target > 0 ? (varianceVsTarget / target) * 100 : 0;
  const overGoalBy = goal != null ? target - goal : null;
  return {
    target,
    goal,
    actual,
    varianceVsTarget,
    variancePercentVsTarget,
    overGoalBy,
  };
}

/** Derive economy/mid/premium from min/max when author only sets the range. */
export function deriveTierFromMinMax(
  min: number,
  max: number
): Pick<
  BudgetLineCostSnapshot,
  'unit_cost_economy' | 'unit_cost_mid' | 'unit_cost_premium'
> {
  const lo = Number.isFinite(min) ? min : 0;
  const hi = Number.isFinite(max) ? max : lo;
  const mid = Math.round(((lo + hi) / 2) * 100) / 100;
  return {
    unit_cost_economy: lo,
    unit_cost_mid: mid,
    unit_cost_premium: hi,
  };
}

export function validateTierCosts(snapshot: BudgetLineCostSnapshot): boolean {
  const { unit_cost_min: min, unit_cost_max: max } = snapshot;
  const { unit_cost_economy: e, unit_cost_mid: m, unit_cost_premium: p } = snapshot;
  return min <= e && e <= m && m <= p && p <= max;
}

export function resolveBudgetLineQuantity(params: {
  scalesWithProject: boolean;
  quantityPerScalingUnit: number;
  baseQuantity: number;
  initialSizing?: string | number | null;
  typicalProjectSize?: number | string | null;
  spaceSizingTotal?: number | null;
  riskLevel?: MaterialRiskLevel | string | null;
  /** When true, apply waste factor from material risk (material lines). */
  applyWaste?: boolean;
}): number {
  if (!params.scalesWithProject) {
    return Math.max(0, params.baseQuantity);
  }

  const fromSpaces =
    typeof params.spaceSizingTotal === 'number' && params.spaceSizingTotal > 0
      ? params.spaceSizingTotal
      : 0;
  const fromInitial =
    typeof params.initialSizing === 'number'
      ? params.initialSizing
      : parseFloat(String(params.initialSizing ?? '').replace(/[^0-9.]/g, '')) || 0;
  const scopeAmount = fromSpaces > 0 ? fromSpaces : fromInitial;

  let qty =
    scopeAmount > 0
      ? scopeAmount * (params.quantityPerScalingUnit > 0 ? params.quantityPerScalingUnit : 1)
      : params.baseQuantity > 0
        ? params.baseQuantity
        : 1;

  return Math.round(qty * 1000) / 1000;
}

export function nextLowerTier(
  tier: BudgetMaterialTier
): BudgetMaterialTier | null {
  if (tier === 'premium') return 'mid';
  if (tier === 'mid') return 'economy';
  return null;
}

export type CostReductionOption = {
  lineId: string;
  lineTitle: string;
  currentUnitCost: number;
  lowerUnitCost: number;
  unitSavings: number;
  quantity: number;
  lineSavings: number;
  nextTier: BudgetMaterialTier | null;
  sizeLabel: string;
};

export function buildCostReductionOptions(params: {
  lines: ReadonlyArray<ProjectBudgetLineLike>;
  overGoalBy: number;
  sizeLabel: string;
  maxOptions?: number;
}): CostReductionOption[] {
  if (params.overGoalBy <= 0) return [];

  const options: CostReductionOption[] = [];

  for (const line of params.lines) {
    if (line.source_kind === 'risk_contingency') continue;
    if (!isBudgetMaterialTier(line.selected_quality_tier)) continue;
    const tier = line.selected_quality_tier;
    const lowerTier = nextLowerTier(tier);
    let lowerUnitCost: number;
    let nextTier: BudgetMaterialTier | null = lowerTier;

    if (lowerTier) {
      lowerUnitCost = unitCostForTier(line, lowerTier);
    } else {
      // Already economy: step toward min if room remains
      lowerUnitCost = line.unit_cost_min;
      nextTier = null;
    }

    lowerUnitCost = clampUnitCost(
      lowerUnitCost,
      line.unit_cost_min,
      line.unit_cost_max
    );
    const current = line.selected_unit_cost;
    if (current == null || lowerUnitCost == null) continue;
    const unitSavings = current - lowerUnitCost;
    if (unitSavings <= 0.001) continue;

    const lineSavings = calculateLineAmount(unitSavings, line.quantity);
    if (lineSavings <= 0) continue;

    options.push({
      lineId: line.id,
      lineTitle: line.line_title,
      currentUnitCost: current,
      lowerUnitCost,
      unitSavings: Math.round(unitSavings * 100) / 100,
      quantity: line.quantity,
      lineSavings: Math.round(lineSavings * 100) / 100,
      nextTier,
      sizeLabel: params.sizeLabel,
    });
  }

  options.sort((a, b) => b.lineSavings - a.lineSavings);
  const limit = params.maxOptions ?? 5;
  return options.slice(0, limit);
}

export function formatCostReductionMessage(option: CostReductionOption): string {
  const unit = option.unitSavings.toFixed(2);
  return `For your ${option.sizeLabel} project, you can select a ${option.lineTitle.toLowerCase()} $${unit} lower.`;
}

export type QualityAlignmentState = {
  installGoal: QualityGoal | null;
  materialTier: BudgetMaterialTier;
  aligned: boolean;
  typicalTier: BudgetMaterialTier | null;
  installLabel: string | null;
  materialLabel: string;
};

export function assessQualityAlignment(params: {
  initialQualityGoal?: string | null;
  materialTier: BudgetMaterialTier;
}): QualityAlignmentState {
  const materialTier = params.materialTier;
  const materialLabel = budgetMaterialTierLabel(materialTier);
  const goal = isQualityGoal(params.initialQualityGoal)
    ? params.initialQualityGoal
    : null;

  if (!goal) {
    return {
      installGoal: null,
      materialTier,
      aligned: true,
      typicalTier: null,
      installLabel: null,
      materialLabel,
    };
  }

  const typicalTier = TYPICAL_MATERIAL_TIER_FOR_INSTALL_GOAL[goal];
  return {
    installGoal: goal,
    materialTier,
    aligned: typicalTier === materialTier,
    typicalTier,
    installLabel: qualityGoalLabel(goal),
    materialLabel,
  };
}

export function projectSizeLabel(params: {
  initialSizing?: string | number | null;
  spaceSizingTotal?: number | null;
  scalingUnit?: string | null;
}): string {
  const fromSpaces =
    typeof params.spaceSizingTotal === 'number' && params.spaceSizingTotal > 0
      ? params.spaceSizingTotal
      : null;
  const fromInitial =
    typeof params.initialSizing === 'number'
      ? params.initialSizing
      : parseFloat(String(params.initialSizing ?? '').replace(/[^0-9.]/g, '')) || null;
  const amount = fromSpaces ?? fromInitial;
  if (amount == null || amount <= 0) return 'this';

  const unit = (params.scalingUnit || '').toLowerCase();
  if (unit.includes('square') || unit.includes('sq')) {
    return `${amount} sqft`;
  }
  if (unit.includes('linear') || unit.includes('lf')) {
    return `${amount} lf`;
  }
  if (unit.includes('cubic')) {
    return `${amount} cu yd`;
  }
  if (unit.includes('room')) {
    return `${amount} rooms`;
  }
  if (unit.includes('item')) {
    return `${amount} items`;
  }
  return String(amount);
}

export function applyTierToLineFields(
  line: BudgetLineCostSnapshot & {
    selected_quality_tier?: string | null;
    tier_overridden?: boolean | null;
  },
  tier: BudgetMaterialTier,
  options: { respectOverrides?: boolean } = {}
): {
  selected_quality_tier: BudgetMaterialTier;
  selected_unit_cost: number;
  calculated_amount: number;
  quantity: number;
} | null {
  if (options.respectOverrides && line.tier_overridden) {
    return null;
  }
  const quantity =
    typeof (line as ProjectBudgetLineLike).quantity === 'number'
      ? (line as ProjectBudgetLineLike).quantity
      : 1;
  const selected_unit_cost = clampUnitCost(
    unitCostForTier(line, tier),
    line.unit_cost_min,
    line.unit_cost_max
  );
  const calculated_amount = calculateLineAmount(selected_unit_cost, quantity);
  if (selected_unit_cost == null || calculated_amount == null) return null;
  return {
    selected_quality_tier: tier,
    selected_unit_cost,
    calculated_amount,
    quantity,
  };
}

export { resolveScopeScale };
export type { MaterialRiskLevel };
